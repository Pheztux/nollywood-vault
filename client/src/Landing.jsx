import { useEffect, useState } from 'react';
import { call } from './api.js';
import Player from './Player.jsx';
import './landing.css';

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
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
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
              <p>NollyMovies brings the drama, laughter and suspense of Nollywood to your screen, all in one easy place.</p>
              <p>Browse action, comedy, drama, thriller and fantasy titles, with a special collection for fans of Chidi Dike.</p>
              <p>Watch on your phone, tablet or computer. The player adjusts to your internet connection.</p>
              <p>Create a free account to keep watching and join the conversation in the comments.</p>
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
