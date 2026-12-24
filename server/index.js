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
const isAdmin = email => email.toLowerCase() === (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const session = u => ({
  token: jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '30d' }),
  user: { name: u.name, email: u.email, admin: isAdmin(u.email) }
});

const auth = wrap(async (req, res) => {
  let id;
  try { id = jwt.verify((req.headers.authorization || '').split(' ')[1], process.env.JWT_SECRET).id; }
  catch { return res.status(401).json({ error: 'Please log in again' }); }
  const { rows } = await db.query('SELECT id,name,email FROM users WHERE id=$1', [id]);
  if (!rows[0]) return res.status(401).json({ error: 'Please log in again' });
  req.user = rows[0];
  req.next();
});
const admin = (req, res, next) => isAdmin(req.user.email) ? next() : res.status(403).json({ error: 'Admin only' });
const guard = (...m) => m.map(f => (req, res, next) => { req.next = next; f(req, res, next); });

app.get('/', (req, res) => res.send('NollyMovies API running'));

app.post('/api/register', wrap(async (req, res) => {
  const { name, password } = req.body;
  const email = (req.body.email || '').trim().toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) || (password || '').length < 8)
    return res.status(400).json({ error: 'Enter a name, a valid email and a password of 8+ characters' });
  const found = await db.query('SELECT 1 FROM users WHERE lower(email)=$1', [email]);
  if (found.rows[0]) return res.status(400).json({ error: 'Email already registered. Please log in.' });
  const { rows } = await db.query(
    'INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING *',
    [name, email, await bcrypt.hash(password, 10)]);
  res.json(session(rows[0]));
}));

app.post('/api/login', wrap(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM users WHERE lower(email)=$1',
    [(req.body.email || '').trim().toLowerCase()]);
  if (!rows[0] || !(await bcrypt.compare(req.body.password || '', rows[0].password_hash)))
    return res.status(400).json({ error: 'Wrong email or password' });
  res.json(session(rows[0]));
}));

app.get('/api/me', guard(auth), (req, res) =>
  res.json({ name: req.user.name, email: req.user.email, admin: isAdmin(req.user.email) }));

app.get('/api/movies', wrap(async (req, res) => {
  res.json((await db.query('SELECT * FROM movies ORDER BY id DESC')).rows);
}));

app.post('/api/movies/:id/play', wrap(async (req, res) => {
  await db.query('UPDATE movies SET trending_score=COALESCE(trending_score,0)+1 WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

app.post('/api/movies', guard(auth, admin), wrap(async (req, res) => {
  let added = 0;
  for (const m of req.body.movies || []) {
    const r = await db.query(
      `INSERT INTO movies(title,year,genre,poster,video_url,synopsis,is_chidi_dike,is_trending,trending_score)
       SELECT $1::text,$2::int,$3::text,$4::text,$5::text,$6::text,$7::boolean,true,0
       WHERE NOT EXISTS (SELECT 1 FROM movies WHERE video_url=$5::text)`,
      [m.title, m.year, m.genre, m.poster, m.video_url, m.synopsis, !!m.is_chidi_dike]);
    added += r.rowCount;
  }
  res.json({ added });
}));

app.put('/api/movies/:id', guard(auth, admin), wrap(async (req, res) => {
  const m = req.body;
  await db.query(
    'UPDATE movies SET title=$1,genre=$2,year=$3,synopsis=$4,poster=$5,is_chidi_dike=$6 WHERE id=$7',
    [m.title, m.genre, m.year || null, m.synopsis, m.poster, !!m.is_chidi_dike, req.params.id]);
  res.json({ ok: true });
}));

app.post('/api/movies/delete', guard(auth, admin), wrap(async (req, res) => {
  const ids = (req.body.ids || []).map(Number);
  for (const t of ['watchlist', 'reviews'])
    await db.query(`DELETE FROM ${t} WHERE movie_id = ANY($1::int[])`, [ids]);
  await db.query('DELETE FROM movies WHERE id = ANY($1::int[])', [ids]);
  res.json({ ok: true });
}));

const clean = s => (s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const youtube = async (path, params) => {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?` +
    new URLSearchParams({ ...params, key: process.env.YOUTUBE_API_KEY }));
  return r.json();
};

app.get('/api/admin/youtube', guard(auth, admin), wrap(async (req, res) => {
  const data = await youtube('search', {
    part: 'snippet', q: req.query.q || '', type: 'video', videoEmbeddable: 'true',
    videoDuration: 'long', maxResults: 50, ...(req.query.page && { pageToken: req.query.page })
  });
  if (data.error) return res.status(400).json({ error: data.error.message });
  res.json({
    next: data.nextPageToken || '',
    items: data.items.map(v => ({
      id: v.id.videoId,
      title: clean(v.snippet.title),
      channel: v.snippet.channelTitle,
      year: Number(v.snippet.publishedAt.slice(0, 4)),
      synopsis: clean(v.snippet.description),
      poster: (v.snippet.thumbnails.high || v.snippet.thumbnails.default).url
    }))
  });
}));

app.get('/api/movies/:id/comments', wrap(async (req, res) => {
  const { rows } = await db.query(
    `SELECT u.name, r.comment FROM reviews r JOIN users u ON u.id=r.user_id
     WHERE r.movie_id=$1 ORDER BY r.created_at DESC`, [req.params.id]);
  const m = await db.query('SELECT video_url FROM movies WHERE id=$1', [req.params.id]);
  const vid = (m.rows[0]?.video_url || '').match(/(?:youtu\.be\/|v=)([\w-]{11})/)?.[1];
  let yt = [];
  if (vid && process.env.YOUTUBE_API_KEY) {
    const data = await youtube('commentThreads', {
      part: 'snippet', videoId: vid, maxResults: 15, order: 'relevance', textFormat: 'plainText'
    });
    yt = (data.items || []).map(c => {
      const s = c.snippet.topLevelComment.snippet;
      return { name: s.authorDisplayName, comment: s.textDisplay };
    });
  }
  res.json({ site: rows, youtube: yt });
}));

app.post('/api/movies/:id/comments', guard(auth), wrap(async (req, res) => {
  const comment = (req.body.comment || '').trim().slice(0, 500);
  if (!comment) return res.status(400).json({ error: 'Write something first' });
  const values = [req.user.id, req.params.id, comment];
  const u = await db.query('UPDATE reviews SET comment=$3 WHERE user_id=$1 AND movie_id=$2', values);
  if (!u.rowCount) await db.query('INSERT INTO reviews(user_id,movie_id,rating,comment) VALUES($1,$2,5,$3)', values);
  res.json({ ok: true });
}));

app.listen(process.env.PORT || 5000, () => console.log('Server running'));
