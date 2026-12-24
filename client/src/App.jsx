import { useEffect, useState, useRef } from 'react';
import { API, headers } from './api';
import Player from './Player';

export default function App() {
  const [movies, setMovies] = useState([]);
  const [trending, setTrending] = useState([]);
  const [chidi, setChidi] = useState({ profile: { name: 'Chidi Dike', bio: 'Loading spotlight...', photo: 'https://images.unsplash.com/photo-1531384441138-2736e62e0919?w=600', stats: { movies: 120, yearsActive: 28, fans: '5M+' } }, movies: [] });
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
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [previewEnded, setPreviewEnded] = useState(false);
  const videoRef = useRef(null);

  const load = async (g = genre, s = search) => {
    try { const m = await fetch(`${API}/movies?search=${s}&genre=${g}`).then(r => r.json()); setMovies(Array.isArray(m) ? m : []); } catch { setMovies([]); }
    try { const t = await fetch(`${API}/movies/trending`).then(r => r.json()); setTrending(Array.isArray(t) ? t : []); } catch { setTrending([]); }
    try { const c = await fetch(`${API}/chidi-dike`).then(r => r.json()); if (c && c.profile) setChidi(c); } catch {}
    if (localStorage.getItem('token')) {
      try { const wl = await fetch(`${API}/watchlist`, { headers: headers() }).then(r => r.json()); setWatchlist(Array.isArray(wl) ? wl : []); } catch { setWatchlist([]); }
    }
  };

  useEffect(() => { load('All',''); if (localStorage.getItem('token')) fetch(`${API}/auth/me`, { headers: headers() }).then(r => r.json()).then(d => { if (d && d.id) setUser(d); }).catch(() => {}); }, []);
  useEffect(() => { if (trending.length < 2) return; const id = setInterval(() => setFeaturedIndex(i => (i + 1) % trending.length), 6000); return () => clearInterval(id); }, [trending]);
  useEffect(() => { if (selected) fetch(`${API}/movies/${selected.id}/reviews`).then(r => r.json()).then(d => setReviews(Array.isArray(d) ? d : [])).catch(() => setReviews([])); }, [selected]);
  useEffect(() => { setPreviewEnded(false); }, [selected]);
  useEffect(() => { if (user) setPreviewEnded(false); }, [user]);

  const open = async (id) => { try { setSelected(await fetch(`${API}/movies/${id}`).then(r => r.json())); } catch {} };
  const handleTimeUpdate = () => { if (!user && videoRef.current && videoRef.current.currentTime >= 15) { videoRef.current.pause(); setPreviewEnded(true); } };
  const toggleWL = async (id) => { if (!user) return setShowAuth(true); const inWL = watchlist.some(w => w.id === id); if (inWL) await fetch(`${API}/watchlist/${id}`, { method: 'DELETE', headers: headers() }); else await fetch(`${API}/watchlist`, { method: 'POST', headers: headers(), body: JSON.stringify({ movieId: id }) }); load(); };
  const doAuth = async (e) => { e.preventDefault(); const url = authMode === 'login' ? '/auth/login' : '/auth/register'; const d = await fetch(API + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(authForm) }).then(r => r.json()); if (d.token) { localStorage.setItem('token', d.token); setUser(d.user); setShowAuth(false); load(); } else alert(d.error || 'Error'); };
  const submitReview = async () => { if (!user) return setShowAuth(true); await fetch(`${API}/movies/${selected.id}/reviews`, { method: 'POST', headers: headers(), body: JSON.stringify(reviewForm) }); setSelected(await fetch(`${API}/movies/${selected.id}`).then(r => r.json())); setReviews(await fetch(`${API}/movies/${selected.id}/reviews`).then(r => r.json())); };
  const addMovie = async (e) => { e.preventDefault(); let url = movieForm.video_url; if (videoFile) { const fd = new FormData(); fd.append('video', videoFile); const up = await fetch(`${API}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, body: fd }).then(r => r.json()); url = up.url; } await fetch(`${API}/movies`, { method: 'POST', headers: headers(), body: JSON.stringify({ ...movieForm, video_url: url }) }); setShowAdd(false); load(); };
  const handleGenre = (g) => { setGenre(g); load(g, search); };

  const card = (m, rank) => (
    <div key={m.id} className="card" onClick={() => open(m.id)}>
      <div className="card-img-wrap">
        <img src={m.poster || 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500'} alt={m.title} />
        <span className="rating-badge">★ {m.rating}</span>
        {m.is_chidi_dike && <span className="chidi-badge">⭐ CHIDI DIKE</span>}
        {rank !== undefined && <span className="rank">{rank + 1}</span>}
        <div className="play-icon">▶</div>
      </div>
      <div className="card-body">
        <h3>{m.title}</h3><p>{m.year} • {m.genre} • {m.duration}</p><p className="rating">★ {m.rating} • {Number(m.votes || 0).toLocaleString()} watched</p>
        <button onClick={(e) => { e.stopPropagation(); toggleWL(m.id); }}>{watchlist.some(w => w.id === m.id) ? '❤️ In Watchlist' : '+ Watchlist'}</button>
      </div>
    </div>
  );

  const featured = trending[featuredIndex] || movies[0];
  const recent = [...movies].sort((a,b) => b.year - a.year).slice(0,10);
  const mostWatched = [...movies].sort((a,b) => b.votes - a.votes).slice(0,10);
  const chidiMovies = movies.filter(m => m.is_chidi_dike);
  const genres = ['All','Action','Comedy','Drama','Thriller','Crime','Fantasy'];
  const grid = showWL ? watchlist : movies;

  return (
    <div>
      <header>
        <div className="logo">🎬 NOLLYWOOD<span>VAULT</span></div>
        <nav>
          <a href="#trending">Trending</a><a href="#recent">Recent</a><a href="#chidi">Chidi Dike</a><a href="#movies">All Movies</a>
          {user ? <><span>Hi {user.name}</span><button className="btn" onClick={() => { localStorage.removeItem('token'); setUser(null); }}>Logout</button></> : <button className="btn" onClick={() => setShowAuth(true)}>Login / Register</button>}
          <button className="btn" onClick={() => setShowWL(!showWL)}>❤️ Watchlist ({watchlist.length})</button>
          {user && <button className="btn" onClick={() => setShowAdd(true)}>+ Add Movie</button>}
        </nav>
      </header>

      {featured && (
        <section className="hero" style={{padding:0}}>
          <div className="hero-bg"><img src={featured.poster} alt="" /></div>
          <div className="hero-gradient"></div>
          <div className="hero-content">
            <span className="badge">🔥 #{featuredIndex+1} TRENDING IN NIGERIA</span>
            <h1 className="hero-title">{featured.title} <em>({featured.year})</em></h1>
            <p className="hero-meta">★ {featured.rating} • {featured.genre} • {featured.duration} {featured.is_chidi_dike ? '• ⭐ Chidi Dike' : ''}</p>
            <p className="hero-desc">{featured.synopsis}</p>
            <div className="hero-actions">
              <button className="btn-gold" onClick={() => open(featured.id)}>▶ Play Now {user ? '' : '(15s Preview)'}</button>
              <button className="btn-ghost" onClick={() => toggleWL(featured.id)}>{watchlist.some(w => w.id === featured.id) ? '❤️ In Watchlist' : '+ Watchlist'}</button>
              <button className="btn-ghost" onClick={() => open(featured.id)}>More Info</button>
            </div>
            <div className="search-bar">
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search Chidi Dike, Eze, Jagun..." />
              <button className="btn-gold" onClick={() => load(genre, search)}>Search</button>
            </div>
            <div className="pills">{genres.map(g => <button key={g} className={genre===g?'pill active':'pill'} onClick={() => handleGenre(g)}>{g}</button>)}</div>
            {trending.length > 1 && <div className="dots">{trending.slice(0,5).map((_,i) => <span key={i} className={i===featuredIndex?'dot active':'dot'} onClick={() => setFeaturedIndex(i)} />)}</div>}
          </div>
        </section>
      )}

      <section id="trending"><div className="section-head"><h2>🔥 Trending Now</h2><span>Top picks this week</span></div><div className="movie-row">{trending.map((m,i) => card(m,i))}</div></section>

      <section id="chidi" className="chidi-spotlight">
        <div className="chidi-card">
          <img src={chidi.profile?.photo} alt="Chidi Dike" />
          <div style={{flex:1}}><span className="badge">⭐ SPOTLIGHT OF THE WEEK</span><h1 style={{fontSize:38,margin:'10px 0'}}>{chidi.profile?.name}</h1><p style={{color:'#ddd',lineHeight:1.6}}>{chidi.profile?.bio}</p>
          <div className="stats"><div><b>{chidi.profile?.stats?.movies || 120}</b><br/>Movies</div><div><b>{chidi.profile?.stats?.yearsActive || 28}</b><br/>Years Active</div><div><b>{chidi.profile?.stats?.awards || 14}</b><br/>Awards</div><div><b>{chidi.profile?.stats?.fans || '5M+'}</b><br/>Fans</div></div></div>
        </div>
        <h2 style={{marginTop:26}}>⭐ Chidi Dike Collection</h2>
        <div className="movie-row">{(chidiMovies.length ? chidiMovies : (chidi.movies || [])).map(m => card(m))}</div>
      </section>

      <section id="recent"><div className="section-head"><h2>🆕 Recent Releases</h2><span>Fresh from Nollywood</span></div><div className="movie-row">{recent.map(m => card(m))}</div></section>
      <section><div className="section-head"><h2>👁️ Most Watched</h2><span>By votes & views</span></div><div className="movie-row">{mostWatched.map(m => card(m))}</div></section>

      {['Action','Comedy','Drama','Thriller'].map(g => {
        const list = movies.filter(m => m.genre === g);
        if (!list.length) return null;
        return <section key={g}><div className="section-head"><h2>🎭 {g}</h2><button className="btn" onClick={() => handleGenre(g)}>View All</button></div><div className="movie-row">{list.map(m => card(m))}</div></section>;
      })}

      <section id="movies"><div className="section-head"><h2>{showWL ? '❤️ My Watchlist' : '🎞️ All Movies'}</h2><span>{grid.length} titles</span></div><div className="movie-grid">{grid.map(m => card(m))}</div>{!grid.length && <p style={{color:'#aaa'}}>No movies found. Try another search.</p>}</section>

      {selected && (
        <div className="modal"><div className="modal-box">
          <button className="close" onClick={() => setSelected(null)}>×</button>
          <div className="video-wrap">
            <video ref={videoRef} key={selected.id} controls playsInline preload="metadata" poster={selected.poster} src={selected.video_url} onTimeUpdate={handleTimeUpdate} />
            {!user && !previewEnded && <span className="preview-badge">FREE PREVIEW • First 15 seconds</span>}
            {previewEnded && (
              <div className="preview-overlay">
                <h2>🔒 Preview Ended</h2><p style={{color:'#ccc'}}>Sign in to continue watching {selected.title} in full.</p>
                <button className="btn-gold" onClick={() => setShowAuth(true)}>Login / Register to Continue</button>
                <button className="btn-ghost" onClick={() => { setPreviewEnded(false); if(videoRef.current){ videoRef.current.currentTime=0; videoRef.current.play(); } }}>↺ Replay Preview</button>
              </div>
            )}
          </div>
          <h2>{selected.title} ({selected.year})</h2>
          <p style={{color:'#f5c518',fontWeight:700,margin:'8px 0'}}>★ {selected.rating} • {selected.genre} • {selected.duration} • Dir: {selected.director}</p>
          <p style={{color:'#ccc',lineHeight:1.6}}>{selected.synopsis}</p>
          <p style={{marginTop:10}}><b>Cast:</b> {selected.cast_text}</p>
          <p style={{marginTop:8}}><a href={selected.video_url} target="_blank" rel="noreferrer" style={{color:'#00a651',fontWeight:700}}>If video doesn't play, click here to open in new tab ↗</a></p>
          <h3 style={{marginTop:22}}>Reviews</h3>
          {reviews.map(r => <p key={r.id} className="review"><b>{r.name}</b> ★{r.rating} - {r.comment}</p>)}
          {!reviews.length && <p style={{color:'#888'}}>No reviews yet. Be the first!</p>}
          <input placeholder="Rating /10" type="number" min="1" max="10" onChange={e => setReviewForm({...reviewForm, rating:e.target.value})} />
          <input placeholder="Your review" onChange={e => setReviewForm({...reviewForm, comment:e.target.value})} />
          <button className="btn" onClick={submitReview}>Post Review</button>
        </div></div>
      )}

      {showAuth && <div className="modal"><div className="modal-box"><button className="close" onClick={() => setShowAuth(false)}>×</button><h2>{authMode==='login'?'Welcome Back':'Create Account'}</h2><p style={{color:'#aaa',margin:'8px 0 14px'}}>Login to watch full movies, save watchlist and post reviews.</p><form onSubmit={doAuth}>{authMode==='register' && <input placeholder="Full Name" required onChange={e => setAuthForm({...authForm,name:e.target.value})} />}<input placeholder="Email" required onChange={e => setAuthForm({...authForm,email:e.target.value})} /><input type="password" placeholder="Password" required onChange={e => setAuthForm({...authForm,password:e.target.value})} /><button className="btn-gold" style={{width:'100%',marginTop:10}}>{authMode==='login'?'Login':'Create Account'}</button></form><button className="btn-ghost" style={{width:'100%',marginTop:10}} onClick={() => setAuthMode(authMode==='login'?'register':'login')}>Switch to {authMode==='login'?'Register':'Login'}</button></div></div>}

      {showAdd && <div className="modal"><div className="modal-box"><button className="close" onClick={() => setShowAdd(false)}>×</button><h2>Add Movie</h2><form onSubmit={addMovie}><input placeholder="Title" required onChange={e => setMovieForm({...movieForm,title:e.target.value})} /><input placeholder="Poster URL" onChange={e => setMovieForm({...movieForm,poster:e.target.value})} /><input placeholder="Video URL (or upload below)" onChange={e => setMovieForm({...movieForm,video_url:e.target.value})} /><input type="file" accept="video/*" onChange={e => setVideoFile(e.target.files[0])} /><input placeholder="Director" onChange={e => setMovieForm({...movieForm,director:e.target.value})} /><input placeholder="Cast" onChange={e => setMovieForm({...movieForm,cast_text:e.target.value})} /><textarea placeholder="Synopsis" onChange={e => setMovieForm({...movieForm,synopsis:e.target.value})} /><label style={{display:'flex',gap:8,alignItems:'center',margin:'8px 0'}}><input type="checkbox" style={{width:'auto'}} onChange={e => setMovieForm({...movieForm,isChidiDike:e.target.checked})} /> Chidi Dike Movie</label><button className="btn-gold" style={{width:'100%'}}>Add Movie</button></form></div></div>}

      <footer>© 2025 Nollywood Vault • Made with ❤️ in Nigeria • Chidi Dike Spotlight</footer>
    </div>
  );
}
