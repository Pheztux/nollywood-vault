import { useEffect, useState } from 'react';
import { API, headers } from './api';
import Player from './Player';

const FALLBACK = 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500';
const emptyMovie = { title: '', year: 2024, genre: 'Drama', duration: '', director: '', cast_text: '', synopsis: '', poster: '', video_url: '', isChidiDike: false };

export default function App() {
  const [movies, setMovies] = useState([]);
  const [trending, setTrending] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [user, setUser] = useState(null);
  const [search, setSearch] = useState('');
  const [genre, setGenre] = useState('All');
  const [selected, setSelected] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [showAdd, setShowAdd] = useState(false);
  const [showWL, setShowWL] = useState(false);
  const [movieForm, setMovieForm] = useState(emptyMovie);
  const [featuredIndex, setFeaturedIndex] = useState(0);

  const getList = async (path, options) => {
    try { const d = await fetch(API + path, options).then(r => r.json()); return Array.isArray(d) ? d : []; }
    catch { return []; }
  };

  const load = async (g = genre, s = search) => {
    setMovies(await getList(`/movies?search=${encodeURIComponent(s)}&genre=${g}`));
    setTrending(await getList('/movies/trending'));
    if (localStorage.getItem('token')) setWatchlist(await getList('/watchlist', { headers: headers() }));
  };

  useEffect(() => {
    load('All', '');
    if (localStorage.getItem('token')) {
      fetch(`${API}/auth/me`, { headers: headers() }).then(r => r.json()).then(d => { if (d && d.id) setUser(d); }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (trending.length < 2) return;
    const timer = setInterval(() => setFeaturedIndex(i => (i + 1) % trending.length), 6000);
    return () => clearInterval(timer);
  }, [trending]);

  useEffect(() => {
    setReviews([]);
    if (selected) getList(`/movies/${selected.id}/reviews`).then(setReviews);
  }, [selected]);

  const open = async (id) => { try { setSelected(await fetch(`${API}/movies/${id}`).then(r => r.json())); } catch {} };
  const signUp = () => { setAuthMode('register'); setShowAuth(true); };
  const inList = (id) => watchlist.some(w => w.id === id);

  const toggleWL = async (id) => {
    if (!user) return signUp();
    if (inList(id)) await fetch(`${API}/watchlist/${id}`, { method: 'DELETE', headers: headers() });
    else await fetch(`${API}/watchlist`, { method: 'POST', headers: headers(), body: JSON.stringify({ movieId: id }) });
    load();
  };

  const doAuth = async (e) => {
    e.preventDefault();
    const path = authMode === 'login' ? '/auth/login' : '/auth/register';
    const d = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(authForm) }).then(r => r.json());
    if (!d.token) return alert(d.error || 'Error');
    localStorage.setItem('token', d.token);
    setUser(d.user);
    setShowAuth(false);
    load();
  };

  const logout = () => { localStorage.removeItem('token'); setUser(null); setWatchlist([]); setShowWL(false); };

  const submitReview = async () => {
    if (!user) return signUp();
    await fetch(`${API}/movies/${selected.id}/reviews`, { method: 'POST', headers: headers(), body: JSON.stringify(reviewForm) });
    setReviews(await getList(`/movies/${selected.id}/reviews`));
  };

  const addMovie = async (e) => {
    e.preventDefault();
    const id = movieForm.video_url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/)?.[1];
    const poster = movieForm.poster || (id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : '');
    await fetch(`${API}/movies`, { method: 'POST', headers: headers(), body: JSON.stringify({ ...movieForm, poster }) });
    setMovieForm(emptyMovie);
    setShowAdd(false);
    load();
  };

  const card = (m, rank) => (
    <div key={m.id} className="card" onClick={() => open(m.id)}>
      <div className="card-img-wrap">
        <img src={m.poster || FALLBACK} alt={m.title} />
        {m.is_chidi_dike && <span className="chidi-badge">⭐ CHIDI DIKE</span>}
        {rank !== undefined && <span className="rank">{rank + 1}</span>}
        <div className="play-icon">▶</div>
      </div>
      <div className="card-body">
        <h3>{m.title}</h3>
        <p className="info">{m.year} • {m.genre}</p>
        <button onClick={(e) => { e.stopPropagation(); toggleWL(m.id); }}>{inList(m.id) ? '❤️ In Watchlist' : '+ Watchlist'}</button>
      </div>
    </div>
  );

  const row = (title, list, id, ranked) => list.length > 0 && (
    <section id={id} key={title}>
      <h2>{title}</h2>
      <div className="movie-row">{list.map((m, i) => card(m, ranked ? i : undefined))}</div>
    </section>
  );

  const featured = trending[featuredIndex] || movies[0];
  const chidiMovies = movies.filter(m => m.is_chidi_dike);
  const recent = [...movies].sort((a, b) => b.year - a.year).slice(0, 10);
  const genres = ['All', 'Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'];
  const grid = showWL ? watchlist : movies;

  return (
    <div>
      <header>
        <div className="logo">🎬 NOLLYWOOD<span>VAULT</span></div>
        <nav>
          <a href="#trending">Trending</a><a href="#chidi">Chidi Dike</a><a href="#recent">Recent</a><a href="#movies">All Movies</a>
          {user ? <><span>Hi {user.name}</span><button className="btn" onClick={logout}>Logout</button></> : <button className="btn" onClick={() => { setAuthMode('login'); setShowAuth(true); }}>Login / Register</button>}
          <button className="btn" onClick={() => setShowWL(!showWL)}>❤️ Watchlist ({watchlist.length})</button>
          {user && <button className="btn" onClick={() => setShowAdd(true)}>+ Add Movie</button>}
        </nav>
      </header>

      {featured && (
        <section className="hero" style={{ padding: 0 }}>
          <div className="hero-bg"><img src={featured.poster || FALLBACK} alt="" /></div>
          <div className="hero-gradient"></div>
          <div className="hero-content">
            <span className="badge">🔥 FEATURED</span>
            <h1 className="hero-title">{featured.title} <em>({featured.year})</em></h1>
            <p className="hero-desc">{featured.synopsis}</p>
            <div className="hero-actions">
              <button className="btn-gold" onClick={() => open(featured.id)}>▶ Play Now</button>
              <button className="btn-ghost" onClick={() => toggleWL(featured.id)}>{inList(featured.id) ? '❤️ In Watchlist' : '+ Watchlist'}</button>
            </div>
            <div className="search-bar">
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search movies..." />
              <button className="btn-gold" onClick={() => { setShowWL(false); load(genre, search); document.getElementById('movies').scrollIntoView(); }}>Search</button>
            </div>
            <div className="pills">{genres.map(g => <button key={g} className={genre === g ? 'pill active' : 'pill'} onClick={() => { setGenre(g); load(g, search); }}>{g}</button>)}</div>
          </div>
        </section>
      )}

      {row('🔥 Trending Now', trending, 'trending', true)}

      <section id="chidi" className="chidi-spotlight">
        <div className="chidi-card">
          <div className="avatar">CD</div>
          <div>
            <span className="badge">⭐ SPOTLIGHT</span>
            <h2 style={{ margin: '10px 0' }}>Chidi Dike</h2>
            <p>Explore our Chidi Dike collection.</p>
          </div>
        </div>
        <div className="movie-row">{chidiMovies.map(m => card(m))}</div>
      </section>

      {row('🆕 Recent Releases', recent, 'recent')}
      {['Action', 'Comedy', 'Drama'].map(g => row(`🎭 ${g}`, movies.filter(m => m.genre === g)))}

      <section id="movies">
        <h2>{showWL ? '❤️ My Watchlist' : '🎞️ All Movies'}</h2>
        <div className="movie-grid">{grid.map(m => card(m))}</div>
        {!grid.length && <p>No movies found.</p>}
      </section>

      {selected && (
        <div className="modal"><div className="modal-box">
          <button className="close" onClick={() => setSelected(null)}>×</button>
          <div style={{ marginTop: 44 }}>
            <Player key={selected.id} url={selected.video_url} loggedIn={!!user} onSignup={signUp} />
          </div>
          <h2>{selected.title} ({selected.year})</h2>
          <p style={{ color: '#f5c518', margin: '8px 0' }}>{selected.genre} {selected.director && `• Dir: ${selected.director}`}</p>
          <p style={{ color: '#ccc', lineHeight: 1.6 }}>{selected.synopsis}</p>
          <p style={{ marginTop: 10 }}><b>Cast:</b> {selected.cast_text}</p>
          <h3 style={{ marginTop: 22 }}>Reviews</h3>
          {reviews.map(r => <p key={r.id} className="review"><b>{r.name}</b> ★{r.rating} - {r.comment}</p>)}
          {!reviews.length && <p style={{ color: '#888' }}>No reviews yet. Be the first!</p>}
          <input placeholder="Rating /10" type="number" min="1" max="10" onChange={e => setReviewForm({ ...reviewForm, rating: e.target.value })} />
          <input placeholder="Your review" onChange={e => setReviewForm({ ...reviewForm, comment: e.target.value })} />
          <button className="btn" onClick={submitReview}>Post Review</button>
        </div></div>
      )}

      {showAuth && (
        <div className="modal"><div className="modal-box">
          <button className="close" onClick={() => setShowAuth(false)}>×</button>
          <h2>{authMode === 'login' ? 'Welcome Back' : 'Create Account'}</h2>
          <form onSubmit={doAuth}>
            {authMode === 'register' && <input placeholder="Full Name" required onChange={e => setAuthForm({ ...authForm, name: e.target.value })} />}
            <input type="email" placeholder="Email" required onChange={e => setAuthForm({ ...authForm, email: e.target.value })} />
            <input type="password" placeholder="Password" required onChange={e => setAuthForm({ ...authForm, password: e.target.value })} />
            <button className="btn-gold" style={{ width: '100%', marginTop: 10 }}>{authMode === 'login' ? 'Login' : 'Create Account'}</button>
          </form>
          <button className="btn-ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>Switch to {authMode === 'login' ? 'Register' : 'Login'}</button>
        </div></div>
      )}

      {showAdd && (
        <div className="modal"><div className="modal-box">
          <button className="close" onClick={() => setShowAdd(false)}>×</button>
          <h2>Add Movie</h2>
          <form onSubmit={addMovie}>
            <input placeholder="Title" required onChange={e => setMovieForm({ ...movieForm, title: e.target.value })} />
            <input placeholder="YouTube link" required onChange={e => setMovieForm({ ...movieForm, video_url: e.target.value })} />
            <input type="number" placeholder="Year" onChange={e => setMovieForm({ ...movieForm, year: e.target.value })} />
            <input placeholder="Genre (Action, Comedy, Drama...)" onChange={e => setMovieForm({ ...movieForm, genre: e.target.value })} />
            <input placeholder="Director" onChange={e => setMovieForm({ ...movieForm, director: e.target.value })} />
            <input placeholder="Cast" onChange={e => setMovieForm({ ...movieForm, cast_text: e.target.value })} />
            <textarea placeholder="Synopsis" onChange={e => setMovieForm({ ...movieForm, synopsis: e.target.value })} />
            <label><input type="checkbox" style={{ width: 'auto' }} onChange={e => setMovieForm({ ...movieForm, isChidiDike: e.target.checked })} /> Chidi Dike Movie</label>
            <button className="btn-gold" style={{ width: '100%' }}>Add Movie</button>
          </form>
        </div></div>
      )}

      <footer>Nollywood Vault • Made in Nigeria</footer>
    </div>
  );
}
