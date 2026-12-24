import { useEffect, useState } from 'react';
import { API, headers } from './api';

export default function App() {
  const [movies, setMovies] = useState([]);
  const [trending, setTrending] = useState([]);
  const [chidi, setChidi] = useState({ profile: { name: 'Chidi Dike', bio: 'Loading Chidi Dike spotlight...', photo: 'https://images.unsplash.com/photo-1531384441138-2736e62e0919?w=600', stats: { movies: 120, yearsActive: 28, fans: '5M+' } }, movies: [] });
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
  const [movieForm, setMovieForm] = useState({ title: '', year: 2024, genre: 'Drama', duration: '2h 00m', director: '', cast_text: '', synopsis: '', poster: '', video_url: '', isChidiDike: false });
  const [videoFile, setVideoFile] = useState(null);

  const load = async () => {
    try { const m = await fetch(`${API}/movies?search=${search}&genre=${genre}`).then(r => r.json()); setMovies(Array.isArray(m) ? m : []); } catch { setMovies([]); }
    try { const t = await fetch(`${API}/movies/trending`).then(r => r.json()); setTrending(Array.isArray(t) ? t : []); } catch { setTrending([]); }
    try { const c = await fetch(`${API}/chidi-dike`).then(r => r.json()); if (c && c.profile && Array.isArray(c.movies)) setChidi(c); } catch {}
    if (localStorage.getItem('token')) {
      try { const wl = await fetch(`${API}/watchlist`, { headers: headers() }).then(r => r.json()); setWatchlist(Array.isArray(wl) ? wl : []); } catch { setWatchlist([]); }
    }
  };

  useEffect(() => {
    load();
    if (localStorage.getItem('token')) {
      fetch(`${API}/auth/me`, { headers: headers() }).then(r => r.json()).then(d => { if (d && d.id) setUser(d); }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (selected) fetch(`${API}/movies/${selected.id}/reviews`).then(r => r.json()).then(d => setReviews(Array.isArray(d) ? d : [])).catch(() => setReviews([]));
  }, [selected]);

  const open = async (id) => { try { setSelected(await fetch(`${API}/movies/${id}`).then(r => r.json())); } catch {} };

  const toggleWL = async (id) => {
    if (!user) return setShowAuth(true);
    const inWL = watchlist.some(w => w.id === id);
    if (inWL) await fetch(`${API}/watchlist/${id}`, { method: 'DELETE', headers: headers() });
    else await fetch(`${API}/watchlist`, { method: 'POST', headers: headers(), body: JSON.stringify({ movieId: id }) });
    load();
  };

  const doAuth = async (e) => {
    e.preventDefault();
    const url = authMode === 'login' ? '/auth/login' : '/auth/register';
    const d = await fetch(API + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(authForm) }).then(r => r.json());
    if (d.token) { localStorage.setItem('token', d.token); setUser(d.user); setShowAuth(false); load(); } else alert(d.error || 'Error');
  };

  const submitReview = async () => {
    if (!user) return setShowAuth(true);
    await fetch(`${API}/movies/${selected.id}/reviews`, { method: 'POST', headers: headers(), body: JSON.stringify(reviewForm) });
    setSelected(await fetch(`${API}/movies/${selected.id}`).then(r => r.json()));
    setReviews(await fetch(`${API}/movies/${selected.id}/reviews`).then(r => r.json()));
  };

  const addMovie = async (e) => {
    e.preventDefault();
    let url = movieForm.video_url;
    if (videoFile) {
      const fd = new FormData(); fd.append('video', videoFile);
      const up = await fetch(`${API}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, body: fd }).then(r => r.json());
      url = up.url;
    }
    await fetch(`${API}/movies`, { method: 'POST', headers: headers(), body: JSON.stringify({ ...movieForm, video_url: url }) });
    setShowAdd(false); load();
  };

  const card = (m) => (
    <div key={m.id} className="card" onClick={() => open(m.id)}>
      <img src={m.poster || 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500'} />
      <div className="card-body">
        <h3>{m.title} {m.is_chidi_dike ? '⭐' : ''}</h3>
        <p>{m.year} • {m.genre}</p>
        <p className="rating">★ {m.rating}</p>
        <button onClick={(e) => { e.stopPropagation(); toggleWL(m.id); }}>{watchlist.some(w => w.id === m.id) ? '❤️ In Watchlist' : '+ Watchlist'}</button>
      </div>
    </div>
  );

  const grid = showWL ? watchlist : movies;

  return (
    <div>
      <header>
        <div className="logo">🎬 NOLLYWOOD<span>VAULT</span></div>
        <nav>
          <a href="#trending">Trending</a><a href="#chidi">Chidi Dike</a><a href="#movies">Movies</a>
          {user ? <><span>Hi {user.name}</span><button onClick={() => { localStorage.removeItem('token'); setUser(null); }}>Logout</button></> : <button onClick={() => setShowAuth(true)}>Login / Register</button>}
          <button onClick={() => setShowWL(!showWL)}>❤️ Watchlist ({watchlist.length})</button>
          {user && <button onClick={() => setShowAdd(true)}>+ Add Movie</button>}
        </nav>
      </header>

      <section className="hero">
        <h1>Trending Nollywood <em>Movies</em></h1>
        <p>Watch, review and save your favourite films. Spotlight on Chidi Dike.</p>
        <div className="search-bar">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search Chidi Dike, Eze..." />
          <select value={genre} onChange={e => setGenre(e.target.value)}><option>All</option><option>Action</option><option>Comedy</option><option>Drama</option><option>Thriller</option></select>
          <button onClick={load}>Search</button>
        </div>
      </section>

      <section id="chidi" className="chidi-spotlight">
        <div className="chidi-card">
          <img src={chidi.profile?.photo} />
          <div><span className="badge">⭐ SPOTLIGHT</span><h1>{chidi.profile?.name}</h1><p>{chidi.profile?.bio}</p>
          <div className="stats"><div><b>{chidi.profile?.stats?.movies}</b><br/>Movies</div><div><b>{chidi.profile?.stats?.yearsActive}</b><br/>Years</div><div><b>{chidi.profile?.stats?.fans}</b><br/>Fans</div></div></div>
        </div>
        <h2>⭐ Chidi Dike Filmography</h2>
        <div className="movie-row">{(chidi.movies || []).map(card)}</div>
      </section>

      <section id="trending"><h2>🔥 Trending Now</h2><div className="movie-row">{trending.map(card)}</div></section>
      <section id="movies"><h2>{showWL ? '❤️ My Watchlist' : '🎞️ All Movies'}</h2><div className="movie-grid">{grid.map(card)}</div></section>

      {selected && <div className="modal"><div className="modal-box"><button className="close" onClick={() => setSelected(null)}>×</button>{selected.video_url && <video controls src={selected.video_url} style={{ width: '100%', borderRadius: 10 }} />}<h2>{selected.title} ({selected.year})</h2><p>★ {selected.rating} • {selected.genre} • {selected.duration} • {selected.director}</p><p>{selected.synopsis}</p><p><b>Cast:</b> {selected.cast_text}</p><h3>Reviews</h3>{reviews.map(r => <p key={r.id} className="review"><b>{r.name}</b> ★{r.rating} - {r.comment}</p>)}<input placeholder="Rating /10" type="number" onChange={e => setReviewForm({ ...reviewForm, rating: e.target.value })} /><input placeholder="Your review" onChange={e => setReviewForm({ ...reviewForm, comment: e.target.value })} /><button onClick={submitReview}>Post Review</button></div></div>}

      {showAuth && <div className="modal"><div className="modal-box"><button className="close" onClick={() => setShowAuth(false)}>×</button><h2>{authMode === 'login' ? 'Login' : 'Register'}</h2><form onSubmit={doAuth}>{authMode === 'register' && <input placeholder="Name" required onChange={e => setAuthForm({ ...authForm, name: e.target.value })} />}<input placeholder="Email" required onChange={e => setAuthForm({ ...authForm, email: e.target.value })} /><input type="password" placeholder="Password" required onChange={e => setAuthForm({ ...authForm, password: e.target.value })} /><button>{authMode === 'login' ? 'Login' : 'Create Account'}</button></form><button onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>Switch to {authMode === 'login' ? 'Register' : 'Login'}</button></div></div>}

      {showAdd && <div className="modal"><div className="modal-box"><button className="close" onClick={() => setShowAdd(false)}>×</button><h2>Add Movie</h2><form onSubmit={addMovie}><input placeholder="Title" required onChange={e => setMovieForm({ ...movieForm, title: e.target.value })} /><input placeholder="Poster URL" onChange={e => setMovieForm({ ...movieForm, poster: e.target.value })} /><input placeholder="Video URL (or upload below)" onChange={e => setMovieForm({ ...movieForm, video_url: e.target.value })} /><input type="file" accept="video/*" onChange={e => setVideoFile(e.target.files[0])} /><input placeholder="Director" onChange={e => setMovieForm({ ...movieForm, director: e.target.value })} /><input placeholder="Cast" onChange={e => setMovieForm({ ...movieForm, cast_text: e.target.value })} /><textarea placeholder="Synopsis" onChange={e => setMovieForm({ ...movieForm, synopsis: e.target.value })} /><label><input type="checkbox" onChange={e => setMovieForm({ ...movieForm, isChidiDike: e.target.checked })} /> Chidi Dike Movie</label><button>Add Movie</button></form></div></div>}

      <footer>© 2025 Nollywood Vault • Made in Nigeria</footer>
    </div>
  );
}
