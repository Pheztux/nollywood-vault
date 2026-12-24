import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';
import Player from './Player.jsx';
import Comments from './Comments.jsx';
import './browse.css';

const GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'];

const tidy = t => (t || '').split(/[|(\[]/)[0]
  .replace(/\b(latest|new|full|nigerian|nollywood|african|movies?|20\d\d)\b/gi, '')
  .replace(/^[-–:,\s]+|[-–:,\s]+$/g, '').replace(/\s{2,}/g, ' ').trim() || t;
const about = m => (m.synopsis || '').replace(/https?:\S+|#\w+/g, '').trim();
const castOf = m => {
  const found = (m.synopsis || '').match(/(?:cast|starring|stars)\s*:\s*([^\n.#]+)/i);
  const names = found ? found[1].split(/,|&|\band\b/).map(n => n.trim()).filter(n => n.length > 2 && n.length < 40) : [];
  if (m.is_chidi_dike && !names.some(n => /chidi dike/i.test(n))) names.unshift('Chidi Dike');
  return names.slice(0, 8);
};

function Art({ m, wide, className }) {
  const id = m.video_url?.match(/(?:youtu\.be\/|v=)([\w-]{11})/)?.[1];
  const own = m.poster && !/ytimg|img\.youtube/.test(m.poster);
  const [small, setSmall] = useState(false);
  const frame = id && `https://i.ytimg.com/vi/${id}/${small ? 'mqdefault' : 'maxresdefault'}.jpg`;
  const src = (wide ? frame || m.poster : own ? m.poster : frame || m.poster);
  return <img className={className} src={src} alt="" loading="lazy"
    onError={() => setSmall(true)} onLoad={e => e.target.naturalWidth <= 120 && setSmall(true)} />;
}

function Scroller({ items, render }) {
  const ref = useRef(null);
  const paused = useRef(false);
  const pos = useRef(0);
  const loop = items.length > 6;
  useEffect(() => {
    const t = setInterval(() => {
      const el = ref.current;
      if (!el || !loop) return;
      if (paused.current) { pos.current = el.scrollLeft; return; }
      pos.current += 0.6;
      if (pos.current >= el.scrollWidth / 2) pos.current -= el.scrollWidth / 2;
      el.scrollLeft = pos.current;
    }, 30);
    return () => clearInterval(t);
  }, [loop]);
  const stop = () => (paused.current = true);
  const go = () => (paused.current = false);
  return (
    <div className="nm-track" ref={ref} onMouseEnter={stop} onMouseLeave={go} onTouchStart={stop} onTouchEnd={go}>
      {(loop ? [...items, ...items] : items).map((m, i) => render(m, `${m.id}-${i}`))}
    </div>
  );
}

const readId = () => Number(new URLSearchParams(window.location.search).get('movie')) || null;

export default function App() {
  const [movies, setMovies] = useState(null);
  const [user, setUser] = useState(null);
  const [id, setId] = useState(readId);
  const [playing, setPlaying] = useState(false);
  const [slide, setSlide] = useState(0);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('All');
  const [filters, setFilters] = useState(false);
  const [menu, setMenu] = useState(false);
  const [solid, setSolid] = useState(false);
  const [list, setList] = useState(() => JSON.parse(localStorage.getItem('mylist') || '[]'));
  const [note, setNote] = useState('');
  const [mode, setMode] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    call('/movies').then(setMovies).catch(() => setMovies([]));
    if (localStorage.getItem('token')) call('/me').then(setUser).catch(() => localStorage.removeItem('token'));
    const timer = setInterval(() => setSlide(s => s + 1), 6000);
    const onScroll = () => setSolid(window.scrollY > 40);
    const onBack = () => { setId(readId()); setPlaying(false); };
    window.addEventListener('scroll', onScroll);
    window.addEventListener('popstate', onBack);
    return () => {
      clearInterval(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onBack);
    };
  }, []);

  const all = movies || [];
  const current = all.find(m => m.id === id);
  const popular = [...all].sort((a, b) => (b.trending_score || 0) - (a.trending_score || 0));
  const featured = [...all.filter(m => m.is_chidi_dike), ...all.filter(m => !m.is_chidi_dike)].slice(0, 8);
  const hero = featured[slide % (featured.length || 1)];

  const play = m => { setPlaying(true); call(`/movies/${m.id}/play`, 'POST').catch(() => {}); };
  const go = (m, autoplay) => {
    window.history.pushState({}, '', m ? `/?browse&movie=${m.id}` : '/?browse');
    setId(m ? m.id : null); setPlaying(false); setNote(''); setMenu(false);
    window.scrollTo(0, 0);
    if (m && autoplay) play(m);
  };
  const home = () => { setQuery(''); setGenre('All'); go(null); };
  const toggle = (e, m) => {
    e.stopPropagation();
    const next = list.includes(m.id) ? list.filter(x => x !== m.id) : [...list, m.id];
    setList(next);
    localStorage.setItem('mylist', JSON.stringify(next));
  };
  const share = async m => {
    const url = `${window.location.origin}/?browse&movie=${m.id}`;
    try {
      if (navigator.share) await navigator.share({ title: tidy(m.title), url });
      else { await navigator.clipboard.writeText(url); setNote('Link copied'); }
    } catch { setNote(url); }
  };
  const logout = () => { localStorage.removeItem('token'); setUser(null); setMenu(false); };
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
  const field = key => ({ value: form[key], required: true, onChange: e => setForm({ ...form, [key]: e.target.value }) });

  const card = (m, key) => (
    <div className="nm-card" key={key || m.id} onClick={() => go(m)}>
      <Art m={m} />
      {!(m.poster && !/ytimg|img\.youtube/.test(m.poster)) && <span className="nm-name">{tidy(m.title)}</span>}
      <button aria-label="Watchlist" className={'nm-mark' + (list.includes(m.id) ? ' on' : '')}
        onClick={e => toggle(e, m)}>{list.includes(m.id) ? '✓' : '+'}</button>
      {m.year && <span className="nm-year">{m.year}</span>}
    </div>
  );

  const searching = query || genre !== 'All';
  const results = all.filter(m =>
    m.title.toLowerCase().includes(query.toLowerCase()) && (genre === 'All' || m.genre === genre));
  const rows = [
    ['Chidi Dike Movies', all.filter(m => m.is_chidi_dike), '#ff7a1a'],
    ['Trending Movies', popular.slice(0, 20), '#3b9dff'],
    ['Just Added', all.slice(0, 20), '#b46bff'],
    ['My Watchlist', all.filter(m => list.includes(m.id)), '#2fd47a'],
    ...GENRES.map(g => [`${g} Movies`, all.filter(m => m.genre === g), '#f5c518'])
  ];
  const related = current ? popular
    .filter(m => m.id !== current.id)
    .sort((a, b) => (b.genre === current.genre) - (a.genre === current.genre))
    .slice(0, 12) : [];

  return (
    <div className="nm">
      <div className={'nm-top' + (solid ? ' solid' : '')}>
        {current
          ? <button className="nm-arrow" aria-label="Back" onClick={home}>←</button>
          : <button className="nm-logo" onClick={home}>NOLLYMOVIES</button>}
        {!current && (
          <div className="nm-search">
            <button onClick={() => setFilters(!filters)}>▽ Filter</button>
            <input placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
        )}
        <div className="nm-actions">
          <button aria-label="Menu" onClick={() => setMenu(!menu)}>☰</button>
          <button aria-label="Account" onClick={() => (user ? setMenu(!menu) : setMode('login'))}>👤</button>
          {menu && (
            <div className="nm-menu">
              {user && <b>Hi, {user.name}</b>}
              <button onClick={home}>Movies</button>
              <a href="/">Welcome page</a>
              <a href="/?page=faq">FAQs</a>
              {user?.admin && <a href="/?admin">Admin</a>}
              {user && <button onClick={logout}>Logout</button>}
            </div>
          )}
        </div>
      </div>

      {!movies && <div className="loading">Loading movies… first visit can take a minute.</div>}

      {current ? (
        <div key={current.id}>
          <div className="nm-detail">
            <Art m={current} wide className="nm-back" />
            <div className="nm-shade" />
            {card(current)}
            <div className="nm-text">
              <h1>{tidy(current.title)}</h1>
              <div className="nm-meta"><span>Movie</span><span>{current.year}</span></div>
              <div className="nm-tags">
                <span>{current.genre}</span>
                {current.is_chidi_dike && <span>Chidi Dike</span>}
              </div>
              <p className="nm-desc">{about(current)}</p>
              <div className="nm-btns">
                <button className="nm-btn white" onClick={() => play(current)}>▶ Play</button>
                <button className="nm-btn" onClick={e => toggle(e, current)}>
                  {list.includes(current.id) ? '✓ In Watchlist' : '+ Watchlist'}
                </button>
                <button className="nm-btn" onClick={() => share(current)}>Share</button>
              </div>
              {note && <p>{note}</p>}
            </div>
          </div>
          {castOf(current).length > 0 && (
            <div className="nm-block">
              <h2>Cast</h2>
              <div className="nm-cast">
                {castOf(current).map(n => <div className="nm-person" key={n}><i>{n[0]}</i>{n}</div>)}
              </div>
            </div>
          )}
          <div className="nm-block">
            <Comments movieId={current.id} user={user} onSignIn={() => setMode('login')} />
          </div>
          <div className="nm-section">
            <h2>You may also like</h2>
            <div className="nm-grid">{related.map(m => card(m))}</div>
          </div>
        </div>
      ) : searching || filters ? (
        <>
          <div className="nm-chips">
            {['All', ...GENRES].map(g => (
              <button key={g} className={g === genre ? 'on' : ''} onClick={() => setGenre(g)}>{g}</button>
            ))}
          </div>
          <div className="nm-grid">{results.map(m => card(m))}</div>
          {movies && !results.length && <p className="empty-msg">No movies found.</p>}
        </>
      ) : (
        <>
          {hero && (
            <div className="nm-hero">
              <Art key={hero.id} m={hero} wide className="nm-back" />
              <div className="nm-shade" />
              <div className="nm-text" key={'t' + hero.id}>
                <h1>{tidy(hero.title)}</h1>
                <div className="nm-meta"><span>Movie</span><span>{hero.genre}</span><span>{hero.year}</span></div>
                <p className="nm-desc">{about(hero)}</p>
                <div className="nm-btns">
                  <button className="nm-btn white" onClick={() => go(hero, true)}>▶ Play</button>
                  <button className="nm-btn" onClick={() => go(hero)}>ⓘ See More</button>
                </div>
              </div>
              <Scroller items={featured} render={(m, key) => (
                <button className="nm-wide" key={key} onClick={() => go(m)}>
                  <Art m={m} wide />
                  <span>{tidy(m.title)}</span>
                </button>
              )} />
            </div>
          )}
          {rows.map(([title, items, color]) => items.length > 0 && (
            <div className="nm-section" key={title}>
              <h2 style={{ color }}>{title}</h2>
              <Scroller items={items} render={card} />
            </div>
          ))}
        </>
      )}

      <div className="nm-foot">
        <button className="nm-logo" onClick={home}>NOLLYMOVIES</button>
        <div>
          <a href="/?page=terms">Terms of Service</a>
          <a href="/?page=policy">Privacy Policy</a>
          <a href="/?page=faq">FAQs</a>
          <a href="/?page=contact">Contact</a>
        </div>
        <p>This site does not store video files on its server. Videos are linked from third-party services.</p>
      </div>

      {playing && current && (
        <div className="overlay">
          <div className="modal wide">
            <button className="close" onClick={() => setPlaying(false)}>✕</button>
            <Player url={current.video_url} loggedIn={!!user} onSignup={() => setMode('register')} />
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
    </div>
  );
}
