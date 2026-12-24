const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

const h = fn => (req, res) => fn(req, res).catch(e => res.status(500).json({ error: e.message }));
const sql = async (q, p) => (await pool.query(q, p)).rows;
const sign = u => ({ token: jwt.sign(u, process.env.JWT_SECRET, { expiresIn: '7d' }), user: u });

const auth = (req, res, next) => {
  try { req.user = jwt.verify(req.headers.authorization.split(' ')[1], process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Please log in on the main site first' }); }
};
const admin = async (req, res, next) => {
  try {
    const [u] = await sql('SELECT email FROM users WHERE id=$1', [req.user.id]);
    if (u && u.email === process.env.ADMIN_EMAIL) return next();
    res.status(403).json({ error: 'Admin only' });
  } catch (e) { res.status(500).json({ error: e.message }); }
};

app.get('/', (req, res) => res.json({ ok: true, msg: 'Nollywood Vault API is running' }));

app.get('/api/movies', h(async (req, res) => {
  const { search = '', genre = 'All' } = req.query;
  res.json(await sql("SELECT * FROM movies WHERE title ILIKE $1 AND ($2='All' OR genre=$2) ORDER BY id DESC", [`%${search}%`, genre]));
}));
app.get('/api/movies/trending', h(async (req, res) => res.json(await sql('SELECT * FROM movies WHERE is_trending=true ORDER BY trending_score DESC, id DESC LIMIT 10'))));
app.get('/api/movies/:id', h(async (req, res) => res.json((await sql('SELECT * FROM movies WHERE id=$1', [req.params.id]))[0])));

app.post('/api/auth/register', h(async (req, res) => {
  const { name, email, password } = req.body;
  const [u] = await sql('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id,name,email', [name, email, await bcrypt.hash(password, 10)]);
  u ? res.json(sign(u)) : res.status(400).json({ error: 'Email already registered' });
}));
app.post('/api/auth/login', h(async (req, res) => {
  const [u] = await sql('SELECT * FROM users WHERE email=$1', [req.body.email]);
  if (!u || !(await bcrypt.compare(req.body.password, u.password_hash))) return res.status(400).json({ error: 'Wrong email or password' });
  res.json(sign({ id: u.id, name: u.name, email: u.email }));
}));
app.get('/api/auth/me', auth, h(async (req, res) => res.json((await sql('SELECT id,name,email FROM users WHERE id=$1', [req.user.id]))[0])));

app.get('/api/watchlist', auth, h(async (req, res) => res.json(await sql('SELECT m.* FROM movies m JOIN watchlist w ON w.movie_id=m.id WHERE w.user_id=$1', [req.user.id]))));
app.post('/api/watchlist', auth, h(async (req, res) => { await sql('INSERT INTO watchlist(user_id,movie_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.user.id, req.body.movieId]); res.json({ ok: true }); }));
app.delete('/api/watchlist/:id', auth, h(async (req, res) => { await sql('DELETE FROM watchlist WHERE user_id=$1 AND movie_id=$2', [req.user.id, req.params.id]); res.json({ ok: true }); }));

app.get('/api/movies/:id/reviews', h(async (req, res) => res.json(await sql('SELECT r.*,u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.movie_id=$1 ORDER BY r.id DESC', [req.params.id]))));
app.post('/api/movies/:id/reviews', auth, h(async (req, res) => { await sql('INSERT INTO reviews(user_id,movie_id,rating,comment) VALUES($1,$2,$3,$4)', [req.user.id, req.params.id, req.body.rating, req.body.comment]); res.json({ ok: true }); }));

app.get('/api/admin/youtube', auth, admin, h(async (req, res) => {
  const params = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', videoDuration: 'long', maxResults: '24', q: req.query.q, key: process.env.YOUTUBE_API_KEY });
  const data = await (await fetch('https://www.googleapis.com/youtube/v3/search?' + params)).json();
  if (data.error) return res.status(400).json({ error: data.error.message });
  const clean = t => t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  res.json(data.items.map(i => ({ id: i.id.videoId, title: clean(i.snippet.title), channel: i.snippet.channelTitle, year: Number(i.snippet.publishedAt.slice(0, 4)), poster: i.snippet.thumbnails.high.url })));
}));

app.post('/api/movies', auth, admin, h(async (req, res) => {
  const b = req.body;
  const found = await sql('SELECT id FROM movies WHERE video_url=$1', [b.video_url]);
  if (!found.length) await sql('INSERT INTO movies(title,year,genre,director,cast_text,synopsis,poster,video_url,is_chidi_dike,is_trending,trending_score) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,50)',
    [b.title, b.year, b.genre, b.director || '', b.cast_text || '', b.synopsis || '', b.poster, b.video_url, !!b.isChidiDike]);
  res.json({ ok: true });
}));
app.delete('/api/movies/:id', auth, admin, h(async (req, res) => { await sql('DELETE FROM movies WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));

app.listen(process.env.PORT || 5000, () => console.log('API running'));
