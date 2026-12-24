import { useEffect, useState } from 'react';
import { call } from './api.js';
import Player from './Player.jsx';
import './landing.css';

const ABOUT = [
  'NollyMovies is an online home for Nollywood, bringing the drama, laughter, romance and suspense of Nigerian cinema to your fingertips. Whether you are a lifelong fan or discovering these stories for the first time, it is an easy place to find something to watch and settle in.',
  'Our collection covers action, comedy, drama, thriller and fantasy titles, with a special spotlight on Chidi Dike. From village tales and family battles to city romances and crime stories, there is something for many tastes and moods. New titles are added to the collection over time, so it is worth coming back to see what has arrived.',
  'Finding a movie is simple. Search by title, filter by genre, or scroll through rows such as Just Added and Most Watched. The changing banner puts featured films up front, and a single click opens the player, so you spend less time looking and more time watching.',
  'Videos play right here on the page, with full screen available from the player. Picture quality adjusts to your internet connection where the video supports it, helping playback stay smooth whether you are on home broadband or mobile data. Many titles can be enjoyed in high definition when the original upload offers it.',
  'NollyMovies works on laptops, tablets and smartphones through your web browser, with nothing to install. Your place in a movie is saved on your device, so when you return on the same device and browser, you can carry on where you stopped instead of hunting for the scene you were watching.',
  'Movies are better when you can talk about them. Create a free account to leave comments, share what you thought of a performance or an ending, and see what other viewers are saying. Selected comments from the original video are also shown beneath many titles.',
  'In short, NollyMovies brings Nollywood favourites, simple browsing, continue watching and lively conversation together in one place. Get your snacks ready, press Explore Now and enjoy the show. Welcome to NollyMovies, where Nigerian stories come to life.'
];

const PAGES = {
  about: ['About NollyMovies', 'Your home for Nollywood', [
    ['What is NollyMovies?', 'A place to discover and watch Nollywood movies, with a special spotlight on Chidi Dike.'],
    ['Which devices work?', 'Phones, tablets and computers with a modern web browser.']]],
  faq: ['Frequently Asked Questions', 'Answers to common questions about NollyMovies', [
    ['Is it legal to watch movies on NollyMovies?', 'We aim to show only films from official channels or used with permission. Rights owners can ask us to remove a film.'],
    ['I can\'t find my favourite movie. What can I do?', 'Try a shorter title in the search box. New movies are added from time to time.'],
    ['Do I need an account?', 'You can start watching without one. After a short while you will be asked to sign in, free of charge.'],
    ['How do I change the video quality?', 'The player adjusts to your connection. Where available, the settings icon on the player offers quality options.']]],
  terms: ['Terms of Service', 'The rules for using NollyMovies', [
    ['Personal use', 'The site is for personal, non-commercial viewing.'],
    ['Accounts and comments', 'Keep your password safe and be respectful. Abusive or spam content may be removed.'],
    ['Third-party videos', 'Videos from YouTube and other platforms are also subject to their terms.']]],
  policy: ['Privacy Policy', 'How your information is handled', [
    ['What we store', 'Your name, email address, a protected (hashed) password and your comments.'],
    ['On your device', 'Your sign-in and watch progress are saved in your browser.'],
    ['Third parties', 'Video providers such as YouTube may collect data when their videos play. We do not sell your information.']]],
  contact: ['Contact', 'Get in touch', [
    ['Copyright concerns', 'If you own a film shown here and want it removed, contact the site owner and we will act promptly.'],
    ['Feedback', 'Share your thoughts in the comments under any movie.']]]
};
const LINKS = [['about', 'About'], ['faq', 'FAQs'], ['terms', 'Terms of Service'], ['policy', 'Privacy Policy'], ['contact', 'Contact']];

const Logo = () => <a className="lp-logo" href="/">NOLLYMOVIES</a>;
const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d={d} />
  </svg>
);

function Auth({ onClose, onDone }) {
  const [signup, setSignup] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const field = key => ({ value: form[key], required: true, onChange: e => setForm({ ...form, [key]: e.target.value }) });
  const submit = async e => {
    e.preventDefault();
    setError('');
    try {
      const data = await call(signup ? '/register' : '/login', 'POST', form);
      localStorage.setItem('token', data.token);
      onDone(data.user);
    } catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay top">
      <form className="modal auth lp-auth" onSubmit={submit}>
        <button type="button" className="close" onClick={onClose}>✕</button>
        <h2>{signup ? 'Create account' : 'Welcome back'}</h2>
        <p>{signup ? 'Join NollyMovies free' : 'Sign in to access your account'}</p>
        {signup && <label>Name<input placeholder="Your name" {...field('name')} /></label>}
        <label>Email<input type="email" placeholder="you@example.com" {...field('email')} /></label>
        <label>Password
          <span className="lp-pass">
            <input type={show ? 'text' : 'password'} minLength={signup ? 8 : 1} {...field('password')} />
            <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="lp-submit">{signup ? 'Sign up' : 'Sign in'}</button>
        <p>{signup ? 'Already have an account? ' : "Don't have an account? "}
          <button type="button" className="lp-switch" onClick={() => setSignup(!signup)}>{signup ? 'Sign in' : 'Sign up'}</button>
        </p>
      </form>
    </div>
  );
}

export default function Landing() {
  const page = PAGES[new URLSearchParams(window.location.search).get('page')];
  const [movies, setMovies] = useState([]);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('All');
  const [filters, setFilters] = useState(false);
  const [menu, setMenu] = useState(false);
  const [auth, setAuth] = useState(false);
  const [user, setUser] = useState(null);
  const [current, setCurrent] = useState(null);

  useEffect(() => {
    call('/movies').then(setMovies).catch(() => {});
    if (localStorage.getItem('token')) call('/me').then(setUser).catch(() => localStorage.removeItem('token'));
  }, []);

  const searching = query || genre !== 'All';
  const results = movies.filter(m =>
    m.title.toLowerCase().includes(query.toLowerCase()) && (genre === 'All' || m.genre === genre));
  const logout = () => { localStorage.removeItem('token'); setUser(null); setMenu(false); };

  return (
    <div className="lp">
      <nav className="lp-icons">
        <button aria-label="Menu" onClick={() => setMenu(!menu)}><Icon d="M3 6h18M3 12h18M3 18h18" /></button>
        <button aria-label="Account" onClick={() => (user ? setMenu(!menu) : setAuth(true))}>
          <Icon d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6" />
        </button>
        {menu && (
          <div className="lp-menu">
            {user && <b>Hi, {user.name}</b>}
            <a href="/?browse">Movies</a>
            {LINKS.map(([key, label]) => <a key={key} href={`/?page=${key}`}>{label}</a>)}
            {user?.admin && <a href="/?admin">Admin</a>}
            {user && <button onClick={logout}>Logout</button>}
          </div>
        )}
      </nav>

      {page ? (
        <section className="lp-page">
          <Logo />
          <h1>{page[0]}</h1>
          <p>{page[1]}</p>
          {page[2].map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </section>
      ) : (
        <>
          <section className="lp-top">
            <Logo />
            <h1>Watch Nollywood Movies Online for Free!</h1>
            <div className="lp-search">
              <button onClick={() => setFilters(!filters)}>☰ Filters</button>
              <input placeholder="Search..." value={query} onChange={e => setQuery(e.target.value)} />
              <span>🔍</span>
            </div>
            {filters && (
              <div className="lp-filters">
                {['All', 'Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'].map(g => (
                  <button key={g} className={g === genre ? 'on' : ''} onClick={() => setGenre(g)}>{g}</button>
                ))}
              </div>
            )}
            <a className="lp-explore" href="/?browse">Explore Now ▶</a>
          </section>

          {searching ? (
            <section className="lp-results">
              {results.map(m => (
                <button key={m.id} onClick={() => setCurrent(m)}>
                  <img src={m.poster} alt="" />
                  <span>{m.title}</span>
                </button>
              ))}
              {!results.length && <p>No movies found.</p>}
            </section>
          ) : (
            <article className="lp-about">
              <h2>NollyMovies - Watch Nollywood Movies Online for Free!</h2>
              {ABOUT.map((text, i) => <p key={i}>{text}</p>)}
            </article>
          )}
        </>
      )}

      <footer className="lp-footer">
        <Logo />
        <div className="lp-links">
          {LINKS.slice(1).map(([key, label]) => <a key={key} href={`/?page=${key}`}>{label}</a>)}
          <a href="/?browse">Movies</a>
        </div>
        <p className="lp-tag">NollyMovies: Nollywood stories, ready when you are.</p>
        <p>This site does not store video files on its server. Videos are linked from third-party services.</p>
        <p>NollyMovies © {new Date().getFullYear()}. All Rights Reserved.</p>
      </footer>

      {current && (
        <div className="overlay">
          <div className="modal wide">
            <button className="close" onClick={() => setCurrent(null)}>✕</button>
            <Player url={current.video_url} loggedIn={!!user} onSignup={() => setAuth(true)} />
            <div className="info"><h2>{current.title}</h2><p>{current.synopsis}</p></div>
          </div>
        </div>
      )}
      {auth && <Auth onClose={() => setAuth(false)} onDone={u => { setUser(u); setAuth(false); }} />}
    </div>
  );
}
