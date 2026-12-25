import { useEffect, useState } from 'react';
import { call } from './api.js';
import Player from './Player.jsx';
import GoogleAuth from './GoogleAuth.jsx';
import './landing.css';

const ABOUT = [
  'NollyMovies is an online home for Nollywood, bringing the drama, laughter, romance and suspense of Nigerian cinema to your fingertips. Whether you are a lifelong fan or discovering these stories for the first time, it is an easy place to find something to watch and settle in.',

  'Our collection covers action, comedy, drama, thriller and fantasy titles, with a special spotlight on Chidi Dike. From village tales and family battles to city romances and crime stories, there is something for many tastes and moods.',

  'Finding a movie is simple. Search by title, filter by genre, or explore collections such as Just Added and Trending Movies. The changing banner puts featured films up front.',

  'Videos play right here on the page, with full screen available from the player. Picture quality adjusts to your internet connection where the video supports it.',

  'NollyMovies works on laptops, tablets and smartphones through your web browser, with nothing to install. Your place in a movie is saved on your device, so you can carry on where you stopped.',

  'Movies are better when you can talk about them. Sign in with your Google account to leave comments, share your thoughts and see what other viewers are saying.',

  'NollyMovies brings Nollywood favourites, simple browsing, continue watching and lively conversation together in one place. Welcome to NollyMovies, where Nigerian stories come to life.'
];

const PAGES = {
  about: [
    'About NollyMovies',
    'Your home for Nollywood',
    [
      [
        'What is NollyMovies?',
        'A place to discover and watch Nollywood movies, with a special spotlight on Chidi Dike.'
      ],
      [
        'Which devices work?',
        'Phones, tablets and computers with a modern web browser.'
      ]
    ]
  ],

  faq: [
    'Frequently Asked Questions',
    'Answers to common questions about NollyMovies',
    [
      [
        'Is it legal to watch movies on NollyMovies?',
        'We aim to show only films from official channels or used with permission. Rights owners can ask us to remove a film.'
      ],
      [
        "I can't find my favourite movie. What can I do?",
        'Try a shorter title in the search box. New movies are added from time to time.'
      ],
      [
        'Do I need an account?',
        'You can browse and watch YouTube movies without an account. Sign in with Google to participate in website comments.'
      ],
      [
        'How do I change the video quality?',
        'The player adjusts to your connection. Where available, the settings icon on the player offers quality options.'
      ]
    ]
  ],

  terms: [
    'Terms of Service',
    'The rules for using NollyMovies',
    [
      [
        'Personal use',
        'The site is for personal, non-commercial viewing.'
      ],
      [
        'Accounts and comments',
        'Protect your Google account and be respectful. Abusive or spam content may be removed.'
      ],
      [
        'Third-party videos',
        'Videos from YouTube and other platforms are also subject to their terms.'
      ]
    ]
  ],

  policy: [
    'Privacy Policy',
    'How your information is handled',
    [
      [
        'What we store',
        'We store your name, email address, Google account identifier and website comments. Legacy accounts may retain a hashed password, but password sign-in is disabled.'
      ],
      [
        'Google authentication',
        'Google verifies your identity when you sign in. We do not receive your Google password.'
      ],
      [
        'Security verification',
        'Cloudflare Turnstile is used to help prevent automated and abusive sign-in attempts.'
      ],
      [
        'On your device',
        'Your sign-in session, watchlist and watch progress are saved in your browser.'
      ],
      [
        'Third parties',
        'Google, Cloudflare and video providers may process information when you use their services. Their own privacy policies apply.'
      ]
    ]
  ],

  contact: [
    'Contact',
    'Get in touch',
    [
      [
        'Copyright concerns',
        'If you own a film shown here and want it removed, contact the site owner.'
      ],
      [
        'Feedback',
        'Share your thoughts in the comments under any movie.'
      ]
    ]
  ]
};

const LINKS = [
  ['about', 'About'],
  ['faq', 'FAQs'],
  ['terms', 'Terms of Service'],
  ['policy', 'Privacy Policy'],
  ['contact', 'Contact']
];

const Logo = () => (
  <a className="lp-logo" href="/">NOLLYMOVIES</a>
);

const Icon = ({ d }) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  >
    <path d={d} />
  </svg>
);

export default function Landing() {
  const page = PAGES[
    new URLSearchParams(window.location.search).get('page')
  ];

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

    if (localStorage.getItem('token')) {
      call('/me')
        .then(setUser)
        .catch(() => localStorage.removeItem('token'));
    }
  }, []);

  const searching = query || genre !== 'All';

  const results = movies.filter(m =>
    m.title.toLowerCase().includes(query.toLowerCase()) &&
    (genre === 'All' || m.genre === genre)
  );

  const logout = () => {
    localStorage.removeItem('token');
    setUser(null);
    setMenu(false);
  };

  return (
    <div className="lp">
      <nav className="lp-icons">
        <button
          aria-label="Menu"
          onClick={() => setMenu(!menu)}
        >
          <Icon d="M3 6h18M3 12h18M3 18h18" />
        </button>

        <button
          aria-label="Account"
          onClick={() =>
            user ? setMenu(!menu) : setAuth(true)
          }
        >
          <Icon d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6" />
        </button>

        {menu && (
          <div className="lp-menu">
            {user && <b>Hi, {user.name}</b>}

            <a href="/?browse">Movies</a>

            {LINKS.map(([key, label]) => (
              <a key={key} href={`/?page=${key}`}>
                {label}
              </a>
            ))}

            {user?.admin && <a href="/?admin">Admin</a>}

            {user ? (
              <button onClick={logout}>Logout</button>
            ) : (
              <button onClick={() => {
                setMenu(false);
                setAuth(true);
              }}>
                Continue with Google
              </button>
            )}
          </div>
        )}
      </nav>

      {page ? (
        <section className="lp-page">
          <Logo />
          <h1>{page[0]}</h1>
          <p>{page[1]}</p>

          {page[2].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      ) : (
        <>
          <section className="lp-top">
            <Logo />

            <h1>Watch Nollywood Movies Online for Free!</h1>

            <div className="lp-search">
              <button onClick={() => setFilters(!filters)}>
                ☰ Filters
              </button>

              <input
                placeholder="Search..."
                value={query}
                onChange={e => setQuery(e.target.value)}
              />

              <span>🔍</span>
            </div>

            {filters && (
              <div className="lp-filters">
                {[
                  'All', 'Action', 'Comedy',
                  'Drama', 'Thriller', 'Fantasy'
                ].map(g => (
                  <button
                    key={g}
                    className={g === genre ? 'on' : ''}
                    onClick={() => setGenre(g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}

            <a className="lp-explore" href="/?browse">
              Explore Now ▶
            </a>
          </section>

          {searching ? (
            <section className="lp-results">
              {results.map(m => (
                <button
                  key={m.id}
                  onClick={() => setCurrent(m)}
                >
                  <img src={m.poster} alt="" />
                  <span>{m.title}</span>
                </button>
              ))}

              {!results.length && <p>No movies found.</p>}
            </section>
          ) : (
            <article className="lp-about">
              <h2>NollyMovies - Watch Nollywood Movies Online for Free!</h2>

              {ABOUT.map((text, i) => (
                <p key={i}>{text}</p>
              ))}
            </article>
          )}
        </>
      )}

      <footer className="lp-footer">
        <Logo />

        <div className="lp-links">
          {LINKS.slice(1).map(([key, label]) => (
            <a key={key} href={`/?page=${key}`}>
              {label}
            </a>
          ))}

          <a href="/?browse">Movies</a>
<a href="/?page=about">About us</a>
<a href="/?page=contact&topic=advertising">
  Advertise with us
</a>
<a href="/?page=contact&topic=partnership">
  Partnerships
</a>
<a href="/?page=contact&topic=copyright">
  Request takedown
</a>
        </div>

        <p className="lp-tag">
          NollyMovies: Nollywood stories, ready when you are.
        </p>

        <p>
          This site does not store video files on its server.
          Videos are linked from third-party services.
        </p>

        <p>
          NollyMovies © {new Date().getFullYear()}.
          All Rights Reserved.
        </p>
      </footer>

      {current && (
        <div className="overlay">
          <div className="modal wide">
            <button
              className="close"
              onClick={() => setCurrent(null)}
            >
              ✕
            </button>

            <Player
              url={current.video_url}
              loggedIn={!!user}
              onSignup={() => setAuth(true)}
            />

            <div className="info">
              <h2>{current.title}</h2>
              <p>{current.curated_synopsis || current.synopsis}</p>
            </div>
          </div>
        </div>
      )}

      {auth && (
        <GoogleAuth
          onClose={() => setAuth(false)}
          onDone={u => {
            setUser(u);
            setAuth(false);
          }}
        />
      )}
    </div>
  );
}
