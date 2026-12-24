const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomBytes } = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const db = require('./db');

const app = express();
const google = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const HOST = 'nollywood-vault-client.vercel.app';

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const wrap = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(e => {
    console.error('Request failed:', e.code || e.name);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

const isAdmin = u =>
  !!u.google_sub &&
  u.google_email_authoritative === true &&
  !!process.env.ADMIN_EMAIL &&
  u.email.toLowerCase() ===
    process.env.ADMIN_EMAIL.trim().toLowerCase();

const publicUser = u => ({
  name: u.name,
  email: u.email,
  admin: isAdmin(u)
});

const session = u => ({
  token: jwt.sign(
    {
      id: u.id,
      googleSub: u.google_sub,
      provider: 'google'
    },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '30d'
    }
  ),
  user: publicUser(u)
});

const auth = wrap(async (req, res, next) => {
  let payload;

  try {
    payload = jwt.verify(
      (req.headers.authorization || '').split(' ')[1],
      process.env.JWT_SECRET,
      { algorithms: ['HS256'] }
    );

    if (
      payload.provider !== 'google' ||
      !payload.googleSub
    ) throw new Error('Invalid session');

  } catch {
    return res.status(401).json({
      error: 'Please sign in with Google'
    });
  }

  const { rows } = await db.query(
    `SELECT id,name,email,google_sub,
     google_email_authoritative
     FROM users WHERE id=$1 AND google_sub=$2`,
    [payload.id, payload.googleSub]
  );

  if (!rows[0]) {
    return res.status(401).json({
      error: 'Please sign in again'
    });
  }

  req.user = rows[0];
  next();
});

const admin = (req, res, next) =>
  isAdmin(req.user)
    ? next()
    : res.status(403).json({ error: 'Admin only' });

app.get('/', (req, res) =>
  res.send('NollyMovies API running')
);

// GOOGLE SIGN-IN AND CAPTCHA

app.post('/api/auth/google', wrap(async (req, res) => {
  const { credential, captchaToken } = req.body;

  if (
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.TURNSTILE_SECRET_KEY ||
    !process.env.JWT_SECRET
  ) {
    return res.status(503).json({
      error: 'Authentication is not configured'
    });
  }

  if (
    typeof credential !== 'string' ||
    credential.length > 12000 ||
    typeof captchaToken !== 'string' ||
    !captchaToken ||
    captchaToken.length > 2048
  ) {
    return res.status(400).json({
      error: 'Complete the security verification first'
    });
  }

  const verification = await fetch(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    {
      method: 'POST',
      body: new URLSearchParams({
        secret: process.env.TURNSTILE_SECRET_KEY,
        response: captchaToken
      }),
      signal: AbortSignal.timeout(10000)
    }
  );

  const captcha = await verification.json();

  if (
    !verification.ok ||
    !captcha.success ||
    captcha.hostname !== HOST ||
    captcha.action !== 'google_login'
  ) {
    return res.status(403).json({
      error: 'Security verification failed. Please try again.'
    });
  }

  let profile;

  try {
    const ticket = await google.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });

    profile = ticket.getPayload();

  } catch {
    return res.status(401).json({
      error: 'Google authentication failed'
    });
  }

  if (
    !profile?.email ||
    !profile?.sub ||
    profile.email_verified !== true
  ) {
    return res.status(403).json({
      error: 'A verified Google email is required'
    });
  }

  const email = profile.email.trim().toLowerCase();
  const name = String(profile.name || email.split('@')[0])
    .slice(0, 100);

  const authoritative =
    email.endsWith('@gmail.com') ||
    !!profile.hd;

  const client = await db.connect();
  let user;

  try {
    await client.query('BEGIN');

    await client.query(
      'LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE'
    );

    const linked = await client.query(
      'SELECT * FROM users WHERE google_sub=$1',
      [profile.sub]
    );

    if (linked.rows[0]) {
      if (linked.rows[0].email.toLowerCase() !== email) {
        await client.query('ROLLBACK');

        return res.status(409).json({
          error: 'Your Google email has changed. Contact the site administrator.'
        });
      }

      const updated = await client.query(
        `UPDATE users
         SET google_email_authoritative=$1
         WHERE id=$2 RETURNING *`,
        [authoritative, linked.rows[0].id]
      );

      user = updated.rows[0];

    } else {
      const existing = await client.query(
        'SELECT * FROM users WHERE lower(email)=$1',
        [email]
      );

      if (existing.rows.length > 1) {
        await client.query('ROLLBACK');

        return res.status(409).json({
          error: 'Duplicate accounts found. Contact the administrator.'
        });
      }

      if (existing.rows[0]) {
        const old = existing.rows[0];

        if (old.google_sub || !authoritative) {
          await client.query('ROLLBACK');

          return res.status(409).json({
            error: 'This account cannot be linked automatically. Contact the administrator.'
          });
        }

        const updated = await client.query(
          `UPDATE users
           SET google_sub=$1,
               google_email_authoritative=$2
           WHERE id=$3 RETURNING *`,
          [profile.sub, authoritative, old.id]
        );

        user = updated.rows[0];

      } else {
        const unusedPassword = await bcrypt.hash(
          randomBytes(32).toString('hex'),
          10
        );

        const inserted = await client.query(
          `INSERT INTO users(
             name,email,password_hash,
             google_sub,google_email_authoritative
           )
           VALUES($1,$2,$3,$4,$5)
           RETURNING *`,
          [
            name,
            email,
            unusedPassword,
            profile.sub,
            authoritative
          ]
        );

        user = inserted.rows[0];
      }
    }

    await client.query('COMMIT');

  } catch (e) {
    await client.query('ROLLBACK');
    throw e;

  } finally {
    client.release();
  }

  res.json(session(user));
}));

// DISABLE OLD PASSWORD AUTHENTICATION

app.post(['/api/register', '/api/login'], (req, res) =>
  res.status(410).json({
    error: 'Please use Continue with Google'
  })
);

app.get('/api/me', auth, (req, res) =>
  res.json(publicUser(req.user))
);

// MOVIE CATALOGUE

app.get('/api/movies', wrap(async (req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM movies ORDER BY id DESC'
  );

  res.json(rows);
}));

app.post('/api/movies/:id/play', wrap(async (req, res) => {
  await db.query(
    `UPDATE movies
     SET trending_score=COALESCE(trending_score,0)+1
     WHERE id=$1`,
    [req.params.id]
  );

  res.json({ ok: true });
}));

app.post('/api/movies', auth, admin, wrap(async (req, res) => {
  let added = 0;

  for (const m of req.body.movies || []) {
    const r = await db.query(
      `INSERT INTO movies(
         title,year,genre,poster,video_url,
         synopsis,is_chidi_dike,is_trending,trending_score
       )
       SELECT $1::text,$2::int,$3::text,$4::text,
              $5::text,$6::text,$7::boolean,true,0
       WHERE NOT EXISTS (
         SELECT 1 FROM movies WHERE video_url=$5::text
       )`,
      [
        m.title,
        m.year,
        m.genre,
        m.poster,
        m.video_url,
        m.synopsis,
        !!m.is_chidi_dike
      ]
    );

    added += r.rowCount;
  }

  res.json({ added });
}));

const safeImage = value => {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
};

const cleanCast = value =>
  (Array.isArray(value) ? value : [])
    .slice(0, 12)
    .map(p => ({
      name: String(p?.name || '').trim().slice(0, 100),
      role: String(p?.role || '').trim().slice(0, 100),
      image: safeImage(p?.image)
    }))
    .filter(p => p.name);

app.put('/api/movies/:id', auth, admin, wrap(async (req, res) => {
  const m = req.body;

  await db.query(
    `UPDATE movies SET
       title=$1,
       genre=$2,
       year=$3,
       synopsis=$4,
       poster=$5,
       is_chidi_dike=$6,
       curated_synopsis=COALESCE($7,curated_synopsis),
       backdrop=COALESCE($8,backdrop),
       cast_members=COALESCE($9::jsonb,cast_members)
     WHERE id=$10`,
    [
      m.title,
      m.genre,
      m.year || null,
      m.synopsis,
      m.poster,
      !!m.is_chidi_dike,
      m.curated_synopsis === undefined
        ? null
        : String(m.curated_synopsis || '').slice(0, 2000),
      m.backdrop === undefined
        ? null
        : safeImage(m.backdrop),
      m.cast_members === undefined
        ? null
        : JSON.stringify(cleanCast(m.cast_members)),
      req.params.id
    ]
  );

  res.json({ ok: true });
}));

app.post('/api/movies/delete', auth, admin, wrap(async (req, res) => {
  const ids = (req.body.ids || []).map(Number);

  const client = await db.connect();

  try {
    await client.query('BEGIN');

    for (const t of ['watchlist', 'reviews']) {
      await client.query(
        `DELETE FROM ${t} WHERE movie_id=ANY($1::int[])`,
        [ids]
      );
    }

    await client.query(
      'DELETE FROM movies WHERE id=ANY($1::int[])',
      [ids]
    );

    await client.query('COMMIT');

  } catch (e) {
    await client.query('ROLLBACK');
    throw e;

  } finally {
    client.release();
  }

  res.json({ ok: true });
}));

// YOUTUBE API

const clean = s => (s || '')
  .replace(/&amp;/g, '&')
  .replace(/&#39;/g, "'")
  .replace(/&quot;/g, '"');

const youtube = async (path, params) => {
  const r = await fetch(
    `https://www.googleapis.com/youtube/v3/${path}?` +
    new URLSearchParams({
      ...params,
      key: process.env.YOUTUBE_API_KEY
    }),
    { signal: AbortSignal.timeout(15000) }
  );

  return r.json();
};

const videoId = url => (url || '').match(
  /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
)?.[1];

const batches = (values, n = 50) =>
  Array.from(
    { length: Math.ceil(values.length / n) },
    (_, i) => values.slice(i * n, (i + 1) * n)
  );

// REAL CHANNEL ICONS AND YOUTUBE VIEW COUNTS

let catalogueCache = {
  signature: '',
  until: 0,
  movies: {}
};

let cataloguePending = null;

app.get('/api/catalogue-meta', wrap(async (req, res) => {
  if (!process.env.YOUTUBE_API_KEY) {
    return res.json({ movies: {} });
  }

  const { rows } = await db.query(
    `SELECT id,video_url
     FROM movies ORDER BY id DESC LIMIT 1000`
  );

  const signature = rows
    .map(m => `${m.id}:${m.video_url}`)
    .join('|');

  if (
    catalogueCache.signature === signature &&
    Date.now() < catalogueCache.until
  ) {
    return res.json({ movies: catalogueCache.movies });
  }

  if (!cataloguePending) {
    cataloguePending = (async () => {
      try {
        const ids = [
          ...new Set(
            rows.map(m => videoId(m.video_url)).filter(Boolean)
          )
        ];

        const videos = new Map();
        const channels = new Map();

        for (const batch of batches(ids)) {
          const data = await youtube('videos', {
            part: 'snippet,statistics',
            id: batch.join(',')
          });

          if (data.error) {
            throw new Error('YouTube video metadata unavailable');
          }

          for (const v of data.items || []) {
            videos.set(v.id, {
              ...v.snippet,
              viewCount: v.statistics?.viewCount ?? null
            });
          }
        }

        const channelIds = [
          ...new Set(
            [...videos.values()]
              .map(v => v.channelId)
              .filter(Boolean)
          )
        ];

        for (const batch of batches(channelIds)) {
          const data = await youtube('channels', {
            part: 'snippet',
            id: batch.join(',')
          });

          if (data.error) {
            throw new Error('YouTube channel metadata unavailable');
          }

          for (const c of data.items || []) {
            channels.set(c.id, c.snippet);
          }
        }

        const movies = {};

        for (const m of rows) {
          const v = videos.get(videoId(m.video_url));

          if (!v) continue;

          const c = channels.get(v.channelId);

          movies[m.id] = {
            channel_id: v.channelId,
            channel_name: c?.title || v.channelTitle,
            channel_icon:
              c?.thumbnails?.high?.url ||
              c?.thumbnails?.medium?.url ||
              c?.thumbnails?.default?.url ||
              '',
            youtube_views: v.viewCount
          };
        }

        catalogueCache = {
          signature,
          until: Date.now() + 6 * 60 * 60 * 1000,
          movies
        };

      } catch (e) {
        console.error('Catalogue metadata unavailable');

        catalogueCache = {
          signature,
          until: Date.now() + 10 * 60 * 1000,
          movies:
            catalogueCache.signature === signature
              ? catalogueCache.movies
              : {}
        };
      }

      return catalogueCache.movies;

    })().finally(() => {
      cataloguePending = null;
    });
  }

  res.json({ movies: await cataloguePending });
}));

// ADMIN YOUTUBE SEARCH

app.get('/api/admin/youtube', auth, admin, wrap(async (req, res) => {
  const data = await youtube('search', {
    part: 'snippet',
    q: req.query.q || '',
    type: 'video',
    videoEmbeddable: 'true',
    videoDuration: 'long',
    maxResults: 50,
    ...(req.query.page && { pageToken: req.query.page })
  });

  if (data.error) {
    return res.status(400).json({
      error: data.error.message
    });
  }

  res.json({
    next: data.nextPageToken || '',
    items: (data.items || []).map(v => ({
      id: v.id.videoId,
      title: clean(v.snippet.title),
      channel: v.snippet.channelTitle,
      year: Number(v.snippet.publishedAt.slice(0, 4)),
      synopsis: clean(v.snippet.description),
      poster: (
        v.snippet.thumbnails.high ||
        v.snippet.thumbnails.default
      ).url
    }))
  });
}));

// COMMENTS

app.get('/api/movies/:id/comments', wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT u.name,r.comment
     FROM reviews r
     JOIN users u ON u.id=r.user_id
     WHERE r.movie_id=$1
     ORDER BY r.created_at DESC`,
    [req.params.id]
  );

  const m = await db.query(
    'SELECT video_url FROM movies WHERE id=$1',
    [req.params.id]
  );

  const vid = videoId(m.rows[0]?.video_url);
  let yt = [];

  if (vid && process.env.YOUTUBE_API_KEY) {
    try {
      const data = await youtube('commentThreads', {
        part: 'snippet',
        videoId: vid,
        maxResults: 15,
        order: 'relevance',
        textFormat: 'plainText'
      });

      yt = (data.items || []).map(c => {
        const s = c.snippet.topLevelComment.snippet;

        return {
          name: s.authorDisplayName,
          comment: s.textDisplay
        };
      });

    } catch {
      console.error('YouTube comments unavailable');
    }
  }

  res.json({ site: rows, youtube: yt });
}));

app.post('/api/movies/:id/comments', auth, wrap(async (req, res) => {
  const comment = String(req.body.comment || '')
    .trim()
    .slice(0, 500);

  if (!comment) {
    return res.status(400).json({
      error: 'Write something first'
    });
  }

  const values = [
    req.user.id,
    req.params.id,
    comment
  ];

  const u = await db.query(
    `UPDATE reviews SET comment=$3
     WHERE user_id=$1 AND movie_id=$2`,
    values
  );

  if (!u.rowCount) {
    await db.query(
      `INSERT INTO reviews(user_id,movie_id,rating,comment)
       VALUES($1,$2,5,$3)`,
      values
    );
  }

  res.json({ ok: true });
}));

app.listen(
  process.env.PORT || 5000,
  () => console.log('NollyMovies server running')
);
