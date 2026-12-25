
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { randomBytes, createHmac } = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const db = require('./db');
const accounts = require('./accounts');

let geoip;

try {
  geoip = require('geoip-lite');
} catch {
  console.warn('IP geolocation unavailable');
}

const app = express();
const google = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const HOST = 'nollywood-vault-client.vercel.app';
const ORIGIN = `https://${HOST}`;

app.set('trust proxy', 1);
app.use(cors({ origin: ORIGIN }));
app.use(express.json({ limit: '1mb' }));

const wrap = fn => (req, res, next) =>
  Promise.resolve()
    .then(() => fn(req, res, next))
    .catch(e => {
      console.error('Request failed:', e.code || e.name);

      res.status(500).json({
        error: 'Something went wrong. Please try again.'
      });
    });

const text = (v, max = 500) =>
  String(v ?? '').trim().slice(0, max);

const integer = v => {
  const n = Number(v);

  return Number.isSafeInteger(n) && n > 0
    ? n
    : null;
};

const safeImage = value => {
  try {
    const u = new URL(value);

    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};

// ========================================
// ADVANCED ACCOUNT MANAGEMENT
// ========================================

const {
  isAdmin,
  publicUser,
  session,
  getUser,
  admin
} = accounts;

const auth = wrap(async (req, res, next) => {
  req.user = await getUser(req);

  if (!req.user) {
    return res.status(401).json({
      error: 'Your session has expired or your account requires attention. Please sign in with Google.'
    });
  }

  next();
});

// Install account management and notification routes
// before the remaining application routes.

accounts.install(app, auth);

async function transaction(fn) {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const result = await fn(client);

    await client.query('COMMIT');

    return result;

  } catch (e) {
    await client.query('ROLLBACK');
    throw e;

  } finally {
    client.release();
  }
}

app.get('/', (req, res) =>
  res.send('NollyMovies API running')
);

// ========================================
// GOOGLE AUTHENTICATION
// ========================================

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
      error: 'Security verification failed. Please retry.'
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

  const name = text(
    profile.name || email.split('@')[0],
    100
  );

  const authoritative =
    email.endsWith('@gmail.com') || !!profile.hd;

  const result = await transaction(async client => {
    await client.query(
      'LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE'
    );

    const linked = await client.query(
      'SELECT * FROM users WHERE google_sub=$1',
      [profile.sub]
    );

    if (linked.rows[0]) {
      const old = linked.rows[0];

      if (old.email.toLowerCase() !== email) {
        return {
          error: 'Google email has changed. Contact the administrator.'
        };
      }

      const updated = await client.query(
        `UPDATE users SET
           google_email_authoritative=$1,
           last_active_at=NOW()
         WHERE id=$2 RETURNING *`,
        [authoritative, old.id]
      );

      return { user: updated.rows[0] };
    }

    const existing = await client.query(
      'SELECT * FROM users WHERE lower(email)=$1',
      [email]
    );

    if (existing.rows.length > 1) {
      return {
        error: 'Duplicate accounts found. Contact the administrator.'
      };
    }

    if (existing.rows[0]) {
      const old = existing.rows[0];

      if (old.google_sub || !authoritative) {
        return {
          error: 'This account cannot be linked automatically.'
        };
      }

      const updated = await client.query(
        `UPDATE users SET
           google_sub=$1,
           google_email_authoritative=$2,
           last_active_at=NOW()
         WHERE id=$3 RETURNING *`,
        [
          profile.sub,
          authoritative,
          old.id
        ]
      );

      return { user: updated.rows[0] };
    }

    const password = await bcrypt.hash(
      randomBytes(32).toString('hex'),
      10
    );

    const inserted = await client.query(
      `INSERT INTO users(
         name,
         email,
         password_hash,
         google_sub,
         google_email_authoritative,
         created_at,
         last_active_at
       )
       VALUES($1,$2,$3,$4,$5,NOW(),NOW())
       RETURNING *`,
      [
        name,
        email,
        password,
        profile.sub,
        authoritative
      ]
    );

    return { user: inserted.rows[0] };
  });

  if (result.error) {
    return res.status(409).json({
      error: result.error
    });
  }

  // Check account restrictions and verification status
  // before issuing a new login session.

  const checked = await accounts.finishLogin(
    result.user,
    profile
  );

  if (checked.error) {
    return res.status(403).json({
      error: checked.error
    });
  }

  res.json(session(checked.user));
}));

app.post(['/api/register', '/api/login'], (req, res) =>
  res.status(410).json({
    error: 'Please use Continue with Google'
  })
);

app.get('/api/me', auth, wrap(async (req, res) => {
  await db.query(
    'UPDATE users SET last_active_at=NOW() WHERE id=$1',
    [req.user.id]
  );

  res.json(publicUser(req.user));
}));

// ========================================
// COLLECTION MANAGEMENT
// ========================================

app.get('/api/collections', wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT * FROM collections
     WHERE is_visible=TRUE
     ORDER BY sort_order,id`
  );

  res.json(rows);
}));

app.get('/api/admin/collections', auth, admin,
  wrap(async (req, res) => {
    const { rows } = await db.query(
      `SELECT c.*,
        COUNT(mc.movie_id)::int AS movie_count
       FROM collections c
       LEFT JOIN movie_collections mc
         ON mc.collection_id=c.id
       GROUP BY c.id
       ORDER BY c.sort_order,c.id`
    );

    res.json(rows);
  })
);

app.post('/api/admin/collections', auth, admin,
  wrap(async (req, res) => {
    const name = text(req.body.name, 100);

    const slug = name.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    if (!name || !slug) {
      return res.status(400).json({
        error: 'Enter a valid collection name'
      });
    }

    const { rows } = await db.query(
      `INSERT INTO collections(
         name,slug,accent_color,sort_order
       )
       VALUES($1,$2,'#ff9d21',100)
       ON CONFLICT DO NOTHING
       RETURNING *`,
      [name, slug]
    );

    if (!rows.length) {
      return res.status(409).json({
        error: 'Collection already exists'
      });
    }

    res.json(rows[0]);
  })
);

app.put('/api/admin/collections/:id', auth, admin,
  wrap(async (req, res) => {
    const c = req.body;

    const accent = /^#[0-9a-f]{6}$/i.test(c.accent_color)
      ? c.accent_color
      : '#ff9d21';

    if (!text(c.name, 100)) {
      return res.status(400).json({
        error: 'Collection name is required'
      });
    }

    await db.query(
      `UPDATE collections SET
         name=$1,
         image_url=$2,
         accent_color=$3,
         sort_order=$4,
         is_visible=$5
       WHERE id=$6`,
      [
        text(c.name, 100),
        safeImage(c.image_url),
        accent,
        Math.trunc(Number(c.sort_order) || 0),
        c.is_visible !== false,
        req.params.id
      ]
    );

    res.json({ ok: true });
  })
);

app.delete('/api/admin/collections/:id', auth, admin,
  wrap(async (req, res) => {
    const c = await db.query(
      'SELECT slug FROM collections WHERE id=$1',
      [req.params.id]
    );

    if (c.rows[0]?.slug === 'chidi-dike') {
      return res.status(400).json({
        error: 'The main Chidi Dike collection cannot be deleted'
      });
    }

    await db.query(
      'DELETE FROM collections WHERE id=$1',
      [req.params.id]
    );

    res.json({ ok: true });
  })
);

async function assignCollections(
  client,
  movieId,
  ids,
  replace
) {
  const valid = [...new Set(
    (Array.isArray(ids) ? ids : [])
      .map(integer)
      .filter(Boolean)
  )].slice(0, 100);

  if (replace) {
    await client.query(
      'DELETE FROM movie_collections WHERE movie_id=$1',
      [movieId]
    );
  }

  await client.query(
    `INSERT INTO movie_collections(
       movie_id,collection_id
     )
     SELECT $1,id FROM collections
     WHERE id=ANY($2::int[])
     ON CONFLICT DO NOTHING`,
    [movieId, valid]
  );

  await client.query(
    `UPDATE movies SET is_chidi_dike=EXISTS(
       SELECT 1 FROM movie_collections mc
       JOIN collections c ON c.id=mc.collection_id
       WHERE mc.movie_id=$1 AND c.slug='chidi-dike'
     )
     WHERE id=$1`,
    [movieId]
  );
}

app.post('/api/admin/assign', auth, admin,
  wrap(async (req, res) => {
    const ids = [...new Set(
      (req.body.movie_ids || [])
        .map(integer)
        .filter(Boolean)
    )].slice(0, 500);

    await transaction(async client => {
      for (const id of ids) {
        await assignCollections(
          client,
          id,
          req.body.collection_ids,
          false
        );
      }
    });

    res.json({ ok: true });
  })
);

// ========================================
// MOVIE CATALOGUE
// ========================================

app.get('/api/movies', wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT m.*,
       COALESCE(
         (
           SELECT array_agg(mc.collection_id)
           FROM movie_collections mc
           WHERE mc.movie_id=m.id
         ),
         ARRAY[]::int[]
       ) AS collection_ids
     FROM movies m
     ORDER BY m.id DESC`
  );

  res.json(rows);
}));

app.post('/api/movies/:id/play', wrap(async (req, res) => {
  await db.query(
    `UPDATE movies SET
       trending_score=COALESCE(trending_score,0)+1
     WHERE id=$1`,
    [req.params.id]
  );

  res.json({ ok: true });
}));

app.post('/api/movies', auth, admin,
  wrap(async (req, res) => {
    const movies = Array.isArray(req.body.movies)
      ? req.body.movies.slice(0, 100)
      : [];

    const result = await transaction(async client => {
      await client.query(
        'LOCK TABLE movies IN SHARE ROW EXCLUSIVE MODE'
      );

      let added = 0;
      let existing = 0;

      for (const m of movies) {
        const url = text(m.video_url, 2000);

        if (!text(m.title, 300) || !safeImage(url)) {
          continue;
        }

        const found = await client.query(
          'SELECT id FROM movies WHERE video_url=$1 LIMIT 1',
          [url]
        );

        let id = found.rows[0]?.id;

        if (!id) {
          const inserted = await client.query(
            `INSERT INTO movies(
               title,
               year,
               genre,
               poster,
               video_url,
               synopsis,
               is_chidi_dike,
               is_trending,
               trending_score,
               channel_id,
               channel_name,
               channel_icon
             )
             VALUES(
               $1,$2,$3,$4,$5,$6,false,true,0,$7,$8,$9
             )
             RETURNING id`,
            [
              text(m.title, 300),
              integer(m.year),
              text(m.genre, 50) || 'Drama',
              safeImage(m.poster),
              url,
              text(m.synopsis, 10000),
              text(m.channel_id, 100),
              text(m.channel_name || m.channel, 200),
              safeImage(m.channel_icon)
            ]
          );

          id = inserted.rows[0].id;
          added++;

        } else {
          existing++;
        }

        const ids = Array.isArray(m.collection_ids)
          ? [...m.collection_ids]
          : [];

        if (m.is_chidi_dike) {
          const chidi = await client.query(
            "SELECT id FROM collections WHERE slug='chidi-dike'"
          );

          if (chidi.rows[0]) {
            ids.push(chidi.rows[0].id);
          }
        }

        await assignCollections(
          client,
          id,
          ids,
          false
        );
      }

      return { added, existing };
    });

    res.json(result);
  })
);

const cleanCast = value =>
  (Array.isArray(value) ? value : [])
    .slice(0, 12)
    .map(p => ({
      name: text(p?.name, 100),
      role: text(p?.role, 100),
      image: safeImage(p?.image)
    }))
    .filter(p => p.name);

app.put('/api/movies/:id', auth, admin,
  wrap(async (req, res) => {
    const m = req.body;

    await transaction(async client => {
      await client.query(
        `UPDATE movies SET
           title=$1,
           genre=$2,
           year=$3,
           synopsis=$4,
           poster=$5,
           curated_synopsis=$6,
           backdrop=$7,
           cast_members=$8::jsonb,
           seo_title=$9,
           seo_description=$10,
           seo_keywords=$11,
           seo_image=$12
         WHERE id=$13`,
        [
          text(m.title, 300),
          text(m.genre, 50),
          integer(m.year),
          text(m.synopsis, 10000),
          safeImage(m.poster),
          text(m.curated_synopsis, 2000),
          safeImage(m.backdrop),
          JSON.stringify(cleanCast(m.cast_members)),
          text(m.seo_title, 120),
          text(m.seo_description, 320),
          text(m.seo_keywords, 500),
          safeImage(m.seo_image),
          req.params.id
        ]
      );

      if (Array.isArray(m.collection_ids)) {
        await assignCollections(
          client,
          req.params.id,
          m.collection_ids,
          true
        );
      }
    });

    res.json({ ok: true });
  })
);

app.post('/api/movies/delete', auth, admin,
  wrap(async (req, res) => {
    const ids = (req.body.ids || [])
      .map(integer)
      .filter(Boolean);

    await transaction(async client => {
      for (const table of ['watchlist', 'reviews']) {
        await client.query(
          `DELETE FROM ${table}
           WHERE movie_id=ANY($1::int[])`,
          [ids]
        );
      }

      await client.query(
        'DELETE FROM movies WHERE id=ANY($1::int[])',
        [ids]
      );
    });

    res.json({ ok: true });
  })
);

// ========================================
// YOUTUBE SEARCH AND SOURCE FILTERING
// ========================================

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
    {
      signal: AbortSignal.timeout(15000)
    }
  );

  const data = await r.json();

  if (!r.ok || data.error) {
    throw new Error('YouTube API request failed');
  }

  return data;
};

const videoId = url => (url || '').match(
  /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
)?.[1];

const batches = (values, n = 50) =>
  Array.from(
    { length: Math.ceil(values.length / n) },
    (_, i) => values.slice(i * n, (i + 1) * n)
  );

app.get('/api/admin/youtube/channels', auth, admin,
  wrap(async (req, res) => {
    const q = text(req.query.q, 200);

    if (!q) return res.json([]);

    const data = await youtube('search', {
      part: 'snippet',
      type: 'channel',
      q,
      maxResults: 15
    });

    res.json((data.items || []).map(c => ({
      id: c.id.channelId,
      name: clean(c.snippet.title),

      icon:
        c.snippet.thumbnails?.medium?.url ||
        c.snippet.thumbnails?.default?.url ||
        ''
    })));
  })
);

app.get('/api/admin/youtube', auth, admin,
  wrap(async (req, res) => {
    const channel = text(req.query.channelId, 100);

    if (channel && !/^UC[\w-]{22}$/.test(channel)) {
      return res.status(400).json({
        error: 'Invalid YouTube channel ID'
      });
    }

    const data = await youtube('search', {
      part: 'snippet',
      q: text(req.query.q, 200),
      type: 'video',
      videoEmbeddable: 'true',
      videoDuration: 'long',
      maxResults: 50,

      ...(channel && {
        channelId: channel
      }),

      ...(req.query.page && {
        pageToken: text(req.query.page, 500)
      })
    });

    const channelIds = [...new Set(
      (data.items || [])
        .map(v => v.snippet.channelId)
        .filter(Boolean)
    )];

    const icons = new Map();

    if (channelIds.length) {
      try {
        const details = await youtube('channels', {
          part: 'snippet',
          id: channelIds.join(',')
        });

        for (const c of details.items || []) {
          icons.set(
            c.id,
            c.snippet.thumbnails?.high?.url ||
            c.snippet.thumbnails?.default?.url ||
            ''
          );
        }

      } catch {}
    }

    res.json({
      next: data.nextPageToken || '',

      items: (data.items || []).map(v => ({
        id: v.id.videoId,
        title: clean(v.snippet.title),
        channel: v.snippet.channelTitle,
        channel_id: v.snippet.channelId,
        channel_name: v.snippet.channelTitle,
        channel_icon:
          icons.get(v.snippet.channelId) || '',

        year: Number(
          v.snippet.publishedAt.slice(0, 4)
        ),

        synopsis: clean(v.snippet.description),

        poster:
          v.snippet.thumbnails?.high?.url ||
          v.snippet.thumbnails?.default?.url ||
          ''
      }))
    });
  })
);

// ========================================
// CHANNEL ICONS AND YOUTUBE VIEW COUNTS
// ========================================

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
     FROM movies
     ORDER BY id DESC
     LIMIT 1000`
  );

  const signature = rows
    .map(m => `${m.id}:${m.video_url}`)
    .join('|');

  if (
    catalogueCache.signature === signature &&
    Date.now() < catalogueCache.until
  ) {
    return res.json({
      movies: catalogueCache.movies
    });
  }

  if (!cataloguePending) {
    cataloguePending = (async () => {
      try {
        const ids = [...new Set(
          rows
            .map(m => videoId(m.video_url))
            .filter(Boolean)
        )];

        const videos = new Map();
        const channels = new Map();

        for (const batch of batches(ids)) {
          const data = await youtube('videos', {
            part: 'snippet,statistics',
            id: batch.join(',')
          });

          for (const v of data.items || []) {
            videos.set(v.id, {
              ...v.snippet,
              views: v.statistics?.viewCount ?? null
            });
          }
        }

        const channelIds = [...new Set(
          [...videos.values()]
            .map(v => v.channelId)
            .filter(Boolean)
        )];

        for (const batch of batches(channelIds)) {
          const data = await youtube('channels', {
            part: 'snippet',
            id: batch.join(',')
          });

          for (const c of data.items || []) {
            channels.set(c.id, c.snippet);
          }
        }

        const movies = {};

        for (const m of rows) {
          const v = videos.get(
            videoId(m.video_url)
          );

          if (!v) continue;

          const c = channels.get(v.channelId);

          movies[m.id] = {
            channel_id: v.channelId,

            channel_name:
              c?.title || v.channelTitle,

            channel_icon:
              c?.thumbnails?.high?.url ||
              c?.thumbnails?.medium?.url ||
              c?.thumbnails?.default?.url ||
              '',

            youtube_views: v.views
          };
        }

        catalogueCache = {
          signature,
          until: Date.now() + 21600000,
          movies
        };

      } catch {
        catalogueCache = {
          signature,
          until: Date.now() + 600000,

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

  res.json({
    movies: await cataloguePending
  });
}));

// ========================================
// COMMENTS
// ========================================

app.get('/api/movies/:id/comments',
  wrap(async (req, res) => {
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
          const s =
            c.snippet.topLevelComment.snippet;

          return {
            name: s.authorDisplayName,
            comment: s.textDisplay
          };
        });

      } catch {}
    }

    res.json({
      site: rows,
      youtube: yt
    });
  })
);

app.post('/api/movies/:id/comments', auth,
  wrap(async (req, res) => {
    const comment = text(req.body.comment, 500);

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
        `INSERT INTO reviews(
           user_id,movie_id,rating,comment
         )
         VALUES($1,$2,5,$3)`,
        values
      );
    }

    res.json({ ok: true });
  })
);

// ========================================
// WEBSITE ANALYTICS
// ========================================

const uuid = v =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const eventTypes = new Set([
  'page_view',
  'movie_click',
  'play_start',
  'qualified_watch',
  'watch_time',
  'share'
]);

const limits = new Map();

function rateLimit(key, max, windowMs) {
  const now = Date.now();

  if (limits.size > 10000) {
    for (const [k, v] of limits) {
      if (v.until < now) {
        limits.delete(k);
      }
    }

    if (limits.size > 10000) return false;
  }

  let record = limits.get(key);

  if (!record || record.until < now) {
    record = {
      count: 0,
      until: now + windowMs
    };

    limits.set(key, record);
  }

  record.count++;

  return record.count <= max;
}

let lastCleanup = 0;

app.post('/api/analytics', wrap(async (req, res) => {
  const e = req.body;

  if (
    e.consent !== true ||
    !uuid(e.event_id) ||
    !uuid(e.session_id) ||
    !eventTypes.has(e.event_type)
  ) {
    return res.status(400).json({
      error: 'Invalid analytics event'
    });
  }

  const playbackEvent = [
    'play_start',
    'qualified_watch',
    'watch_time'
  ].includes(e.event_type);

  if (playbackEvent && !uuid(e.playback_id)) {
    return res.status(400).json({
      error: 'Invalid playback identifier'
    });
  }

  const ip = req.ip || '';

  const visitorKey = createHmac(
    'sha256',
    process.env.JWT_SECRET
  )
    .update(
      new Date().toISOString().slice(0, 10) +
      ':' + ip
    )
    .digest('hex');

  if (!rateLimit(
    `analytics:${visitorKey}:${e.session_id}`,
    120,
    60000
  )) {
    return res.status(429).json({
      error: 'Too many requests'
    });
  }

  let movieId = integer(e.movie_id);

  if (!movieId && e.video_url) {
    const m = await db.query(
      'SELECT id FROM movies WHERE video_url=$1 LIMIT 1',
      [text(e.video_url, 2000)]
    );

    movieId = m.rows[0]?.id || null;
  }

  if (e.event_type !== 'page_view' && !movieId) {
    return res.status(400).json({
      error: 'Movie required'
    });
  }

  if (
    playbackEvent &&
    e.event_type !== 'play_start'
  ) {
    const started = await db.query(
      `SELECT 1 FROM analytics_events
       WHERE playback_id=$1
       AND session_id=$2
       AND movie_id=$3
       AND event_type='play_start'`,
      [
        e.playback_id,
        e.session_id,
        movieId
      ]
    );

    if (!started.rows.length) {
      return res.status(409).json({
        error: 'Playback start missing'
      });
    }
  }

  const ua = req.get('user-agent') || '';

  const device =
    /iPad|Tablet/i.test(ua)
      ? 'Tablet'
      : /Android|iPhone|Mobile/i.test(ua)
        ? 'Mobile'
        : 'Desktop';

  const browser =
    /Edg\//.test(ua)
      ? 'Edge'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Other';

  let location;

  try {
    location = geoip?.lookup(ip);
  } catch {}

  const seconds =
    e.event_type === 'watch_time'
      ? Math.max(
          0,
          Math.min(
            60,
            Math.floor(
              Number(e.watch_seconds) || 0
            )
          )
        )
      : 0;

  await db.query(
    `INSERT INTO analytics_events(
       event_id,
       session_id,
       playback_id,
       movie_id,
       event_type,
       watch_seconds,
       country,
       city,
       device,
       browser,
       visitor_key
     )
     VALUES(
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
     )
     ON CONFLICT DO NOTHING`,
    [
      e.event_id,
      e.session_id,
      playbackEvent ? e.playback_id : null,
      movieId,
      e.event_type,
      seconds,
      location?.country || 'Unknown',
      location?.city || '',
      device,
      browser,
      visitorKey
    ]
  );

  if (Date.now() - lastCleanup > 86400000) {
    lastCleanup = Date.now();

    db.query(
      `DELETE FROM analytics_events
       WHERE created_at < NOW() - INTERVAL '90 days'`
    ).catch(() => {
      lastCleanup = 0;
    });
  }

  res.json({ ok: true });
}));

// ========================================
// ADMIN ANALYTICS DASHBOARD
// ========================================

app.get('/api/admin/analytics', auth, admin,
  wrap(async (req, res) => {
    const days = [1, 7, 30, 90].includes(
      Number(req.query.days)
    )
      ? Number(req.query.days)
      : 30;

    const since =
      `NOW() - ($1::int * INTERVAL '1 day')`;

    const [
      overview,
      daily,
      movies,
      countries,
      devices,
      browsers,
      users,
      requests
    ] = await Promise.all([

      db.query(
        `SELECT
           COUNT(DISTINCT session_id)::int AS sessions,
           COUNT(DISTINCT visitor_key)::int AS visitor_days,

           COUNT(*) FILTER(
             WHERE event_type='page_view'
           )::int AS page_views,

           COUNT(*) FILTER(
             WHERE event_type='movie_click'
           )::int AS clicks,

           COUNT(*) FILTER(
             WHERE event_type='play_start'
           )::int AS starts,

           COUNT(*) FILTER(
             WHERE event_type='qualified_watch'
           )::int AS watches,

           COALESCE(SUM(watch_seconds),0)::bigint AS seconds

         FROM analytics_events
         WHERE created_at >= ${since}`,
        [days]
      ),

      db.query(
        `SELECT
           TO_CHAR(
             created_at AT TIME ZONE 'UTC',
             'YYYY-MM-DD'
           ) AS day,

           COUNT(*) FILTER(
             WHERE event_type='movie_click'
           )::int AS clicks,

           COUNT(*) FILTER(
             WHERE event_type='play_start'
           )::int AS starts,

           COUNT(*) FILTER(
             WHERE event_type='qualified_watch'
           )::int AS watches

         FROM analytics_events
         WHERE created_at >= ${since}
         GROUP BY day
         ORDER BY day`,
        [days]
      ),

      db.query(
        `WITH e AS (
           SELECT *
           FROM analytics_events
           WHERE created_at >= ${since}
         )

         SELECT m.id,m.title,m.poster,

           COUNT(e.id) FILTER(
             WHERE e.event_type='movie_click'
           )::int AS clicks,

           COUNT(e.id) FILTER(
             WHERE e.event_type='play_start'
           )::int AS starts,

           COUNT(e.id) FILTER(
             WHERE e.event_type='qualified_watch'
           )::int AS watches,

           COALESCE(
             SUM(e.watch_seconds),0
           )::bigint AS seconds,

           COUNT(DISTINCT e.session_id) FILTER(
             WHERE e.event_type='movie_click'
             AND NOT EXISTS(
               SELECT 1 FROM e p
               WHERE p.movie_id=m.id
               AND p.session_id=e.session_id
               AND p.event_type='play_start'
             )
           )::int AS click_without_play

         FROM movies m
         LEFT JOIN e ON e.movie_id=m.id
         GROUP BY m.id
         ORDER BY watches DESC,starts DESC,clicks DESC`,
        [days]
      ),

      db.query(
        `SELECT
           country,
           city,
           COUNT(DISTINCT session_id)::int AS sessions

         FROM analytics_events
         WHERE created_at >= ${since}
         GROUP BY country,city
         ORDER BY sessions DESC
         LIMIT 50`,
        [days]
      ),

      db.query(
        `SELECT
           device,
           COUNT(DISTINCT session_id)::int AS sessions

         FROM analytics_events
         WHERE created_at >= ${since}
         GROUP BY device
         ORDER BY sessions DESC`,
        [days]
      ),

      db.query(
        `SELECT
           browser,
           COUNT(DISTINCT session_id)::int AS sessions

         FROM analytics_events
         WHERE created_at >= ${since}
         GROUP BY browser
         ORDER BY sessions DESC`,
        [days]
      ),

      db.query(
        'SELECT COUNT(*)::int AS total FROM users'
      ),

      db.query(
        `SELECT COUNT(*)::int AS total
         FROM movie_requests
         WHERE status='pending'`
      )
    ]);

    res.json({
      overview: {
        ...overview.rows[0],
        users: users.rows[0].total,
        requests: requests.rows[0].total
      },

      daily: daily.rows,
      movies: movies.rows,
      countries: countries.rows,
      devices: devices.rows,
      browsers: browsers.rows
    });
  })
);

// User management routes are now handled by accounts.js.

// ========================================
// TOP 10 TRENDING MOVIES
// ========================================

app.get('/api/trending', wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT
       movie_id,

       COUNT(*) FILTER(
         WHERE event_type='qualified_watch'
       )::int AS watches,

       COUNT(*) FILTER(
         WHERE event_type='play_start'
       )::int AS starts

     FROM analytics_events

     WHERE movie_id IS NOT NULL
     AND created_at >= NOW() - INTERVAL '7 days'
     AND event_type IN (
       'qualified_watch',
       'play_start'
     )

     GROUP BY movie_id
     ORDER BY watches DESC,starts DESC,movie_id
     LIMIT 10`
  );

  res.json(rows);
}));

// ========================================
// MOVIE REQUESTS
// ========================================

app.post('/api/requests', auth,
  wrap(async (req, res) => {

    // VIP members receive a higher request allowance.

    const dailyLimit =
      publicUser(req.user).role === 'vip'
        ? 15
        : 5;

    if (!rateLimit(
      `requests:${req.user.id}`,
      dailyLimit,
      86400000
    )) {
      return res.status(429).json({
        error: 'Daily movie request limit reached'
      });
    }

    const title = text(
      req.body.movie_title,
      200
    );

    if (!title) {
      return res.status(400).json({
        error: 'Enter the movie title'
      });
    }

    await db.query(
      `INSERT INTO movie_requests(
         user_id,
         movie_title,
         actors,
         youtube_url,
         message
       )
       VALUES($1,$2,$3,$4,$5)`,
      [
        req.user.id,
        title,
        text(req.body.actors, 300),
        safeImage(req.body.youtube_url),
        text(req.body.message, 500)
      ]
    );

    res.json({ ok: true });
  })
);

app.get('/api/admin/requests', auth, admin,
  wrap(async (req, res) => {
    const { rows } = await db.query(
      `SELECT r.*,u.name AS requester
       FROM movie_requests r
       LEFT JOIN users u ON u.id=r.user_id
       ORDER BY r.created_at DESC
       LIMIT 1000`
    );

    res.json(rows);
  })
);

// Request status updates and automatic notifications
// are now handled by accounts.js.
// Do not duplicate those routes here.

// ========================================
// SEO AND WEBSITE SETTINGS
// ========================================

const settingKeys = [
  'site_name',
  'seo_title',
  'seo_description',
  'seo_keywords',
  'seo_image'
];

app.get('/api/settings', wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT setting_key,setting_value
     FROM site_settings
     WHERE setting_key=ANY($1::text[])`,
    [settingKeys]
  );

  res.json(
    Object.fromEntries(
      rows.map(r => [
        r.setting_key,
        r.setting_value
      ])
    )
  );
}));

app.put('/api/admin/settings', auth, admin,
  wrap(async (req, res) => {
    for (const key of settingKeys) {
      if (req.body[key] === undefined) {
        continue;
      }

      const value = key === 'seo_image'
        ? safeImage(req.body[key])
        : text(req.body[key], 500);

      await db.query(
        `INSERT INTO site_settings(
           setting_key,
           setting_value
         )
         VALUES($1,$2)

         ON CONFLICT(setting_key)
         DO UPDATE SET
           setting_value=EXCLUDED.setting_value,
           updated_at=NOW()`,
        [key, value]
      );
    }

    res.json({ ok: true });
  })
);

app.get('/api/seo/movie/:id',
  wrap(async (req, res) => {
    const { rows } = await db.query(
      `SELECT
         id,
         title,
         synopsis,
         curated_synopsis,
         poster,
         backdrop,
         seo_title,
         seo_description,
         seo_keywords,
         seo_image

       FROM movies
       WHERE id=$1`,
      [req.params.id]
    );

    const m = rows[0];

    if (!m) {
      return res.status(404).json({
        error: 'Movie not found'
      });
    }

    res.json({
      title: m.seo_title || m.title,

      description: text(
        m.seo_description ||
        m.curated_synopsis ||
        m.synopsis,
        320
      ),

      image:
        m.seo_image ||
        m.backdrop ||
        m.poster,

      keywords: m.seo_keywords || ''
    });
  })
);

// ========================================
// START SERVER
// ========================================

app.listen(
  process.env.PORT || 5000,
  () => console.log('NollyMovies server running')
);
