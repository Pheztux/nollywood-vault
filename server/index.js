
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const wrap = fn => (req, res) => fn(req, res).catch(e => {
  console.error(e);
  res.status(500).json({ error: 'Something went wrong' });
});

const isAdmin = email =>
  email.toLowerCase() ===
  (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

const session = u => ({
  token: jwt.sign(
    { id: u.id },
    process.env.JWT_SECRET,
    { expiresIn: '30d' }
  ),
  user: {
    name: u.name,
    email: u.email,
    admin: isAdmin(u.email)
  }
});

const auth = wrap(async (req, res) => {
  let id;

  try {
    id = jwt.verify(
      (req.headers.authorization || '').split(' ')[1],
      process.env.JWT_SECRET
    ).id;
  } catch {
    return res.status(401).json({
      error: 'Please log in again'
    });
  }

  const { rows } = await db.query(
    'SELECT id,name,email FROM users WHERE id=$1',
    [id]
  );

  if (!rows[0]) {
    return res.status(401).json({
      error: 'Please log in again'
    });
  }

  req.user = rows[0];
  req.next();
});

const admin = (req, res, next) =>
  isAdmin(req.user.email)
    ? next()
    : res.status(403).json({ error: 'Admin only' });

const guard = (...m) =>
  m.map(f => (req, res, next) => {
    req.next = next;
    f(req, res, next);
  });

app.get('/', (req, res) =>
  res.send('NollyMovies API running')
);

// ========================================
// AUTHENTICATION
// ========================================

app.post('/api/register', wrap(async (req, res) => {
  const { name, password } = req.body;
  const email = (req.body.email || '').trim().toLowerCase();

  if (
    !name ||
    !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) ||
    (password || '').length < 8
  ) {
    return res.status(400).json({
      error: 'Enter a name, a valid email and a password of 8+ characters'
    });
  }

  const found = await db.query(
    'SELECT 1 FROM users WHERE lower(email)=$1',
    [email]
  );

  if (found.rows[0]) {
    return res.status(400).json({
      error: 'Email already registered. Please log in.'
    });
  }

  const { rows } = await db.query(
    `INSERT INTO users(name,email,password_hash)
     VALUES($1,$2,$3) RETURNING *`,
    [name, email, await bcrypt.hash(password, 10)]
  );

  res.json(session(rows[0]));
}));

app.post('/api/login', wrap(async (req, res) => {
  const { rows } = await db.query(
    'SELECT * FROM users WHERE lower(email)=$1',
    [(req.body.email || '').trim().toLowerCase()]
  );

  if (
    !rows[0] ||
    !(await bcrypt.compare(
      req.body.password || '',
      rows[0].password_hash
    ))
  ) {
    return res.status(400).json({
      error: 'Wrong email or password'
    });
  }

  res.json(session(rows[0]));
}));

app.get('/api/me', guard(auth), (req, res) =>
  res.json({
    name: req.user.name,
    email: req.user.email,
    admin: isAdmin(req.user.email)
  })
);

// ========================================
// MOVIE CATALOGUE
// ========================================

app.get('/api/movies', wrap(async (req, res) => {
  res.json(
    (await db.query(
      'SELECT * FROM movies ORDER BY id DESC'
    )).rows
  );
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

// ========================================
// ADD MOVIES
// ========================================

app.post('/api/movies', guard(auth, admin), wrap(async (req, res) => {
  let added = 0;

  for (const m of req.body.movies || []) {
    const r = await db.query(
      `INSERT INTO movies(
        title,
        year,
        genre,
        poster,
        video_url,
        synopsis,
        is_chidi_dike,
        is_trending,
        trending_score
      )
      SELECT
        $1::text,
        $2::int,
        $3::text,
        $4::text,
        $5::text,
        $6::text,
        $7::boolean,
        true,
        0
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

// ========================================
// EDIT MOVIES
// ========================================

app.put('/api/movies/:id', guard(auth, admin), wrap(async (req, res) => {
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

// ========================================
// DELETE MOVIES
// ========================================

app.post('/api/movies/delete', guard(auth, admin), wrap(async (req, res) => {
  const ids = (req.body.ids || []).map(Number);

  for (const t of ['watchlist', 'reviews']) {
    await db.query(
      `DELETE FROM ${t} WHERE movie_id = ANY($1::int[])`,
      [ids]
    );
  }

  await db.query(
    'DELETE FROM movies WHERE id = ANY($1::int[])',
    [ids]
  );

  res.json({ ok: true });
}));

// ========================================
// IMAGE AND CAST HELPERS
// ========================================

const safeImage = value => {
  try {
    const url = new URL(String(value || ''));

    return url.protocol === 'https:'
      ? url.href
      : '';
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

const clean = s =>
  (s || '')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');

// ========================================
// YOUTUBE API
// ========================================

const youtube = async (path, params) => {
  const r = await fetch(
    `https://www.googleapis.com/youtube/v3/${path}?` +
    new URLSearchParams({
      ...params,
      key: process.env.YOUTUBE_API_KEY
    })
  );

  return r.json();
};

const videoId = url =>
  (url || '').match(
    /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
  )?.[1];

const batches = (values, n = 50) =>
  Array.from(
    { length: Math.ceil(values.length / n) },
    (_, i) => values.slice(i * n, (i + 1) * n)
  );

// ========================================
// REAL NOLLYWOOD CHANNEL ICONS
// ========================================

// Metadata is retrieved directly from YouTube.
// No generated logos or text-based icons.
// Cache reduces repeated YouTube API requests.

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
        const ids = [
          ...new Set(
            rows
              .map(m => videoId(m.video_url))
              .filter(Boolean)
          )
        ];

        const videos = new Map();
        const channels = new Map();

        // Identify the original YouTube channels.

        for (const batch of batches(ids)) {
          const data = await youtube('videos', {
            part: 'snippet',
            id: batch.join(',')
          });

          if (data.error) {
            throw new Error(data.error.message);
          }

          for (const v of data.items || []) {
            videos.set(v.id, v.snippet);
          }
        }

        // Retrieve unique channel IDs.

        const channelIds = [
          ...new Set(
            [...videos.values()]
              .map(v => v.channelId)
              .filter(Boolean)
          )
        ];

        // Retrieve genuine channel profile images.

        for (const batch of batches(channelIds)) {
          const data = await youtube('channels', {
            part: 'snippet',
            id: batch.join(',')
          });

          if (data.error) {
            throw new Error(data.error.message);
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

            channel_name:
              c?.title || v.channelTitle,

            channel_icon:
              c?.thumbnails?.high?.url ||
              c?.thumbnails?.medium?.url ||
              c?.thumbnails?.default?.url ||
              ''
          };
        }

        // Cache successful requests for six hours.

        catalogueCache = {
          signature,
          until: Date.now() + 6 * 60 * 60 * 1000,
          movies
        };

      } catch (e) {
        console.error(
          'Channel metadata unavailable:',
          e.message
        );

        // Retry failed requests after ten minutes.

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

  res.json({
    movies: await cataloguePending
  });
}));

// ========================================
// ADMIN YOUTUBE SEARCH
// ========================================

app.get('/api/admin/youtube', guard(auth, admin), wrap(async (req, res) => {
  const data = await youtube('search', {
    part: 'snippet',
    q: req.query.q || '',
    type: 'video',
    videoEmbeddable: 'true',
    videoDuration: 'long',
    maxResults: 50,

    ...(req.query.page && {
      pageToken: req.query.page
    })
  });

  if (data.error) {
    return res.status(400).json({
      error: data.error.message
    });
  }

  res.json({
    next: data.nextPageToken || '',

    items: data.items.map(v => ({
      id: v.id.videoId,
      title: clean(v.snippet.title),
      channel: v.snippet.channelTitle,
      year: Number(
        v.snippet.publishedAt.slice(0, 4)
      ),
      synopsis: clean(v.snippet.description),
      poster: (
        v.snippet.thumbnails.high ||
        v.snippet.thumbnails.default
      ).url
    }))
  });
}));

// ========================================
// MOVIE COMMENTS
// ========================================

app.get('/api/movies/:id/comments', wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT u.name, r.comment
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

  const vid = (
    m.rows[0]?.video_url || ''
  ).match(
    /(?:youtu\.be\/|v=)([\w-]{11})/
  )?.[1];

  let yt = [];

  if (vid && process.env.YOUTUBE_API_KEY) {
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
  }

  res.json({
    site: rows,
    youtube: yt
  });
}));

// ========================================
// POST WEBSITE COMMENTS
// ========================================

app.post('/api/movies/:id/comments', guard(auth), wrap(async (req, res) => {
  const comment = (req.body.comment || '')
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
    `UPDATE reviews
     SET comment=$3
     WHERE user_id=$1 AND movie_id=$2`,
    values
  );

  if (!u.rowCount) {
    await db.query(
      `INSERT INTO reviews(
        user_id,
        movie_id,
        rating,
        comment
      )
      VALUES($1,$2,5,$3)`,
      values
    );
  }

  res.json({ ok: true });
}));

// ========================================
// START SERVER
// ========================================

app.listen(
  process.env.PORT || 5000,
  () => console.log('Server running')
);
