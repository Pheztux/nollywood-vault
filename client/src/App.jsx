import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';
import Player from './Player.jsx';

const GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'];
const COLORS = ['#ff7a1a', '#3b9dff', '#b46bff', '#2fd47a', '#f5c518', '#ff4d6d'];

function Row({ title, list, color, onPick }) {
  const ref = useRef(null);
  const paused = useRef(false);
  const move = dir => {
    const el = ref.current;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 5;
    if (dir > 0 && end) el.scrollTo({ left: 0, behavior: 'smooth' });
    else el.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };
  useEffect(() => {
    const t = setInterval(() => !paused.current && ref.current && move(1), 3500);
    return () => clearInterval(t);
  }, [list.length]);
  if (!list.length) return null;
  return (
    <section className="row">
      <div className="row-head">
        <h2 style={{ color }}>{title}</h2>
        <div><button onClick={() => move(-1)}>←</button><button onClick={() => move(1)}>→</button></div>
      </div>
      <div className="track" ref={ref}
        onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}>
        {list.map(m => <Card key={m.id} m={m} onPick={onPick} />)}
      </div>
    </section>
  );
}

const Card = ({ m, onPick }) => (
  <div className="card" onClick={() => onPick(m)}>
    <img src={m.poster} alt={m.title} loading="lazy" />
    <span className="play">▶</span>
    <p>{m.title}</p>
  </div>
);

export default function App() {
  const [movies, setMovies] = useState(null);
  const [user, setUser] = useState(null);
  const [current, setCurrent] = useState(null);
  const [slide, setSlide] = useState(0);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('All');
  const [mode, setMode] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [comments, setComments] = useState({ site: [], youtube: [] });
  const [text, setText] = useState('');

  useEffect(() => {
    call('/movies').then(setMovies).catch(() => setMovies([]));
    if (localStorage.getItem('token')) call('/me').then(setUser).catch(() => localStorage.removeItem('token'));
  }, []);

  const all = movies || [];
  const featured = all.slice(0, 6);
  const hero = featured[slide % (featured.length || 1)];

  useEffect(() => {
    const t = setInterval(() => setSlide(s => s + 1), 6000);
    return () => clearInterval(t);
  }, []);

  const open = m => {
    setCurrent(m);
    setComments({ site: [], youtube: [] });
    call(`/movies/${m.id}/play`, 'POST').catch(() => {});
    call(`/movies/${m.id}/comments`).then(setComments).catch(() => {});
  };
  const home = () => { setCurrent(null); setQuery(''); setGenre('All'); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const submit = async e => {
    e.preventDefault();
    setError('');
    try {
      const data = await call(mode === 'register' ? '/register' : '/login', 'POST', form);
      localStorage.setItem('token', data.token);
      setUser(data.user);
      setMode(null);
    } catch (err) { setError(err.message); }
  };

  const post = async e => {
    e.preventDefault();
    await call(`/movies/${current.id}/comments`, 'POST', { comment: text });
    setText('');
    setComments(await call(`/movies/${current.id}/comments`));
  };

  const filtering = query || genre !== 'All';
  const results = all.filter(m =>
    m.title.toLowerCase().includes(query.toLowerCase()) && (genre === 'All' || m.genre === genre));
  const rows = [
    ['Chidi Dike', all.filter(m => m.is_chidi_dike)],
    ['Just Added', all.slice(0, 20)],
    ['Most Watched', [...all].sort((a, b) => b.trending_score - a.trending_score).slice(0, 20)],
    ...GENRES.map(g => [g, all.filter(m => m.genre === g)])
  ];
  const field = key => ({ value: form[key], required: true, onChange: e => setForm({ ...form, [key]: e.target.value }) });

  return (
    <>
      <header>
        <button className="logo" onClick={home}>NOLLY<span>MOVIES</span></button>
        <input className="search" placeholder="Search movies" value={query} onChange={e => setQuery(e.target.value)} />
        <div className="account">
          {user?.admin && <a href="/?admin">Admin</a>}
          {user
            ? <button className="btn" onClick={() => { localStorage.removeItem('token'); setUser(null); }}>Logout</button>
            : <button className="btn primary" onClick={() => setMode('login')}>Sign In</button>}
        </div>
      </header>

      {!movies && <div className="loading">Loading movies… first visit can take a minute.</div>}

      {hero && !filtering && (
        <div className="hero" key={hero.id} style={{ backgroundImage: `url(${hero.poster})` }}>
          <div className="hero-text">
            <h1>{hero.title}</h1>
            <p className="meta">{hero.genre} • {hero.year}</p>
            <button className="btn light" onClick={() => open(hero)}>▶ Play</button>
          </div>
          <div className="dots">
            {featured.map((m, i) => (
              <button key={m.id} className={m.id === hero.id ? 'on' : ''} onClick={() => setSlide(i)}>
                <img src={m.poster} alt={m.title} />
              </button>
            ))}
          </div>
        </div>
      )}

      <main>
        <div className="pills">
          {['All', ...GENRES].map(g => (
            <button key={g} className={g === genre ? 'on' : ''} onClick={() => setGenre(g)}>{g}</button>
          ))}
        </div>
        {filtering
          ? <div className="grid">{results.map(m => <Card key={m.id} m={m} onPick={open} />)}</div>
          : rows.map(([title, list], i) => (
              <Row key={title} title={title} list={list} color={COLORS[i % COLORS.length]} onPick={open} />
            ))}
      </main>

      <footer><button className="logo" onClick={home}>NOLLY<span>MOVIES</span></button></footer>

      {current && (
        <div className="overlay">
          <div className="modal wide">
            <button className="close" onClick={() => setCurrent(null)}>✕</button>
            <Player url={current.video_url} loggedIn={!!user} onSignup={() => setMode('register')} />
            <div className="info">
              <h2>{current.title}</h2>
              <p className="meta">{current.genre} • {current.year}</p>
              <p>{current.synopsis}</p>
              <h3>Comments</h3>
              {user
                ? <form className="say" onSubmit={post}>
                    <input value={text} onChange={e => setText(e.target.value)} placeholder="Share your thoughts" required />
                    <button className="btn primary">Post</button>
                  </form>
                : <button className="btn" onClick={() => setMode('login')}>Sign in to comment</button>}
              {comments.site.map((c, i) => <p key={i}><b>{c.name}</b> {c.comment}</p>)}
              {comments.youtube.length > 0 && <h4>Comments from YouTube</h4>}
              {comments.youtube.map((c, i) => <p key={'y' + i}><b>{c.name}</b> {c.comment}</p>)}
            </div>
          </div>
        </div>
      )}

      {mode && (
        <div className="overlay top">
          <form className="modal auth" onSubmit={submit}>
            <button type="button" className="close" onClick={() => setMode(null)}>✕</button>
            <h2>{mode === 'register' ? 'Create account' : 'Welcome back'}</h2>
            {mode === 'register' && <input placeholder="Name" {...field('name')} />}
            <input type="email" placeholder="Email" {...field('email')} />
            <input type="password" placeholder="Password" minLength={mode === 'register' ? 8 : 1} {...field('password')} />
            {error && <p className="error">{error}</p>}
            <button className="btn primary">{mode === 'register' ? 'Sign Up' : 'Sign In'}</button>
            <button type="button" className="link" onClick={() => setMode(mode === 'register' ? 'login' : 'register')}>
              {mode === 'register' ? 'I already have an account' : 'Create a new account'}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
