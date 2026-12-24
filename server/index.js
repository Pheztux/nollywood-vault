const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const pool = require('./db');
const { v2: cloudinary } = require('cloudinary');

const app = express();
app.use(cors());
app.use(express.json());

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

const auth = (req, res, next) => {
  try {
    const token = req.headers.authorization.split(' ')[1];
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Login required' }); }
};

app.get('/', (req, res) => res.json({ ok: true, msg: 'Nollywood Vault API is running' }));

app.get('/api/movies', async (req, res) => {
  try {
    let q = 'SELECT * FROM movies WHERE 1=1';
    let p = []; let i = 1;
    if (req.query.search) { q += ` AND title ILIKE $${i++}`; p.push(`%${req.query.search}%`); }
    if (req.query.genre && req.query.genre !== 'All') { q += ` AND genre=$${i++}`; p.push(req.query.genre); }
    if (req.query.chidi === 'true') q += ' AND is_chidi_dike=true';
    if (req.query.trending === 'true') q += ' AND is_trending=true';
    q += ' ORDER BY trending_score DESC';
    res.json((await pool.query(q, p)).rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/movies/trending', async (req, res) => res.json((await pool.query('SELECT * FROM movies WHERE is_trending=true ORDER BY trending_score DESC')).rows));

app.get('/api/chidi-dike', async (req, res) => {
  const m = (await pool.query('SELECT * FROM movies WHERE is_chidi_dike=true ORDER BY year DESC')).rows;
  res.json({ profile: { name: 'Chidi Dike', title: 'Nollywood Legend | Comedy King', bio: 'Chidi Dike is a celebrated Nigerian actor and filmmaker, best known for his iconic role as Eze in Eze Goes to School. With over 25 years in Nollywood, he is revered for his comedic timing and versatility.', photo: 'https://images.unsplash.com/photo-1531384441138-2736e62e0919?w=600', stats: { movies: 120, yearsActive: 28, awards: 14, fans: '5M+' } }, movies: m });
});

app.get('/api/movies/:id', async (req, res) => {
  const r = await pool.query('SELECT * FROM movies WHERE id=$1', [req.params.id]);
  r.rows[0] ? res.json(r.rows[0]) : res.status(404).json({ error: 'Not found' });
});

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body;
  const h = await bcrypt.hash(password, 10);
  const r = await pool.query('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email', [name, email, h]);
  const u = r.rows[0];
  res.json({ token: jwt.sign(u, process.env.JWT_SECRET, { expiresIn: '7d' }), user: u });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const r = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
  if (!r.rows[0]) return res.status(400).json({ error: 'User not found' });
  const u = r.rows[0];
  if (!await bcrypt.compare(password, u.password_hash)) return res.status(400).json({ error: 'Wrong password' });
  const user = { id: u.id, name: u.name, email: u.email };
  res.json({ token: jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '7d' }), user });
});

app.get('/api/auth/me', auth, async (req, res) => res.json((await pool.query('SELECT id,name,email FROM users WHERE id=$1', [req.user.id])).rows[0]));

app.get('/api/watchlist', auth, async (req, res) => res.json((await pool.query('SELECT m.* FROM movies m JOIN watchlist w ON w.movie_id=m.id WHERE w.user_id=$1', [req.user.id])).rows));
app.post('/api/watchlist', auth, async (req, res) => { await pool.query('INSERT INTO watchlist(user_id,movie_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.user.id, req.body.movieId]); res.json({ ok: true }); });
app.delete('/api/watchlist/:movieId', auth, async (req, res) => { await pool.query('DELETE FROM watchlist WHERE user_id=$1 AND movie_id=$2', [req.user.id, req.params.movieId]); res.json({ ok: true }); });

app.get('/api/movies/:id/reviews', async (req, res) => res.json((await pool.query('SELECT r.*,u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.movie_id=$1 ORDER BY r.created_at DESC', [req.params.id])).rows));
app.post('/api/movies/:id/reviews', auth, async (req, res) => { const r = await pool.query('INSERT INTO reviews(user_id,movie_id,rating,comment) VALUES($1,$2,$3,$4) RETURNING *', [req.user.id, req.params.id, req.body.rating, req.body.comment]); res.json(r.rows[0]); });

app.post('/api/movies', auth, async (req, res) => {
  const b = req.body;
  const r = await pool.query('INSERT INTO movies(title,year,genre,duration,rating,votes,director,cast_text,synopsis,poster,video_url,trending_score,is_trending,is_chidi_dike) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *', [b.title, b.year, b.genre, b.duration, b.rating || 0, b.votes || 0, b.director, b.cast_text, b.synopsis, b.poster, b.video_url, b.trendingScore || 50, b.isTrending || false, b.isChidiDike || false]);
  res.json(r.rows[0]);
});

const upload = multer({ storage: multer.memoryStorage() });
app.post('/api/upload', auth, upload.single('video'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No video file' });
  const stream = cloudinary.uploader.upload_stream({ resource_type: 'video' }, (err, result) => err ? res.status(500).json({ error: err.message }) : res.json({ url: result.secure_url }));
  stream.end(req.file.buffer);
});

app.listen(process.env.PORT || 5000, () => console.log('API running'));
