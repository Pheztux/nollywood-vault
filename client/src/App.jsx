
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from './api.js';
import Player from './Player.jsx';
import Comments from './Comments.jsx';
import './browse.css';

const GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'];

const tidy = t => (t || '').split(/[|(\[]/)[0]
  .replace(/\b(latest|new|full|nigerian|nollywood|african|movies?|20\d\d)\b/gi, '')
  .replace(/^[-–:,\s]+|[-–:,\s]+$/g, '')
  .replace(/\s{2,}/g, ' ').trim() || t;

const about = m => {
  if (m.curated_synopsis?.trim()) {
    return m.curated_synopsis.trim();
  }

  const lines = (m.synopsis || '')
    .replace(/https?:\S+|#\w+/g, '')
    .split(/\n+/)
    .map(x => x.trim())
    .filter(x =>
      x.length > 45 &&
      !/subscribe|copyright|follow us|instagram|facebook|^cast|^starring|^stars|^directed|^produced|^watch more|^latest nollywood/i.test(x)
    );

  const text = lines.join(' ').replace(/\s+/g, ' ').trim();

  if (!text) {
    return `${tidy(m.title)}${m.genre ? ` is listed in ${m.genre}.` : '.'} A plot synopsis has not yet been provided.`;
  }

  return text.length > 520
    ? text.slice(0, 520).replace(/\s+\S*$/, '') + '…'
    : text;
};

const castOf = m => {
  const curated = Array.isArray(m.cast_members)
    ? m.cast_members.filter(
        p => typeof p?.name === 'string' && p.name.trim()
      )
    : [];

  const found = (m.synopsis || '').match(
    /(?:cast|starring|stars)\s*:\s*([^\n.#]+)/i
  );

  const names = found
    ? found[1]
        .split(/,|&|\band\b/)
        .map(n => n.trim())
        .filter(n => n.length > 2 && n.length < 40)
    : [];

  if (
    m.is_chidi_dike &&
    !names.some(n => /chidi dike/i.test(n))
  ) {
    names.unshift('Chidi Dike');
  }

  const people = [...curated];

  names.forEach(name => {
    if (
      !people.some(
        p => p.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      people.push({ name });
    }
  });

  return people.slice(0, 12);
};

const videoId = url =>
  (url || '').match(
    /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
  )?.[1];

const savedPosition = m => {
  try {
    return Math.max(
      0,
      Number(localStorage.getItem('pos:' + m.video_url)) || 0
    );
  } catch {
    return 0;
  }
};

const timeLabel = n =>
  `${Math.floor(n / 3600)
    ? Math.floor(n / 3600) + 'h '
    : ''}${Math.floor(n % 3600 / 60)}m ${Math.floor(n % 60)}s`;

// ========================================
// MOVIE ARTWORK
// ========================================

function Art({ m, wide, className, eager }) {
  const id = videoId(m.video_url);

  const own =
    m.poster && !/ytimg|img\.youtube/.test(m.poster);

  const frames = id
    ? [
        `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
        `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
      ]
    : [];

  const sources = [
    ...new Set(
      (
        wide
          ? [m.backdrop, ...frames, m.poster]
          : [own && m.poster, ...frames, m.poster]
      ).filter(Boolean)
    )
  ];

  const [attempt, setAttempt] = useState(0);

  const next = () =>
    setAttempt(n => Math.min(n + 1, sources.length));

  return sources[attempt] ? (
    <img
      className={className}
      src={sources[attempt]}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      onError={next}
      onLoad={e => {
        if (e.target.naturalWidth <= 120 && id) next();
      }}
    />
  ) : (
    <div
      className={`nm-art-fallback ${className || ''}`}
    />
  );
}

// ========================================
// MOVIE CARD AND FLOATING HOVER PREVIEW
// ========================================

function MovieCard({
  m,
  wide,
  saved,
  listed,
  onOpen,
  onPlay,
  onToggle,
  onRemove
}) {
  const tile = useRef(null);
  const timer = useRef(null);
  const [preview, setPreview] = useState(null);

  const cancel = () => clearTimeout(timer.current);

  const close = () => {
    cancel();

    timer.current = setTimeout(
      () => setPreview(null),
      160
    );
  };

  const show = () => {
    if (
      !window.matchMedia(
        '(hover: hover) and (pointer: fine)'
      ).matches
    ) return;

    cancel();

    timer.current = setTimeout(() => {
      const r = tile.current?.getBoundingClientRect();

      if (!r) return;

      const w = Math.min(
        360,
        window.innerWidth - 24
      );

      const left =
        r.right + w - 16 <= window.innerWidth
          ? r.right - 16
          : Math.max(12, r.left - w + 16);

      setPreview({
        left,
        top: Math.max(
          12,
          Math.min(
            r.top - 8,
            window.innerHeight - 420
          )
        ),
        width: w
      });
    }, 260);
  };

  useEffect(() => {
    const hide = e => {
      if (
        e.type === 'scroll' &&
        e.target !== document &&
        e.target !== window &&
        !e.target.contains?.(tile.current)
      ) return;

      clearTimeout(timer.current);
      setPreview(null);
    };

    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);

    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, []);

  return (
    <div
      ref={tile}
      className={`nm-card${wide ? ' nm-wide' : ''}${preview ? ' previewing' : ''}`}
      onMouseEnter={show}
      onMouseLeave={close}
    >
      <button
        className="nm-card-open"
        aria-label={`Details: ${tidy(m.title)}`}
        onClick={onOpen}
      >
        <Art m={m} wide={wide} />

        <span className="nm-card-reveal">
          <span className="nm-play-circle">▶</span>

          <span className="nm-card-label">
            <b>{tidy(m.title)}</b>

            <small>
              Movie · {m.year || m.genre || 'Nollywood'}
            </small>
          </span>
        </span>
      </button>

      <button
        aria-label={
          listed
            ? 'Remove from watchlist'
            : 'Add to watchlist'
        }
        className={'nm-mark' + (listed ? ' on' : '')}
        onClick={onToggle}
      >
        <svg
          width="18"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 3h12v18l-6-4-6 4z" />

          {listed
            ? <path d="m9 10 2 2 4-4" />
            : <path d="M12 7v6m-3-3h6" />}
        </svg>
      </button>

      {saved > 5 && (
        <>
          <span className="nm-resume-label">
            Resume · {timeLabel(saved)}
          </span>

          <button
            className="nm-remove"
            aria-label="Remove from Continue Watching"
            onClick={onRemove}
          >
            ×
          </button>
        </>
      )}

      {preview && createPortal(
        <div
          className="nm-preview"
          style={preview}
          onMouseEnter={cancel}
          onMouseLeave={close}
        >
          <button
            className="nm-preview-art"
            onClick={onOpen}
            aria-label="Movie details"
          >
            <Art m={m} wide />
            <span>{tidy(m.title)}</span>
          </button>

          <div className="nm-preview-body">
            <small>
              Movie · {m.year || 'Nollywood'}
              {m.genre && ` · ${m.genre}`}
            </small>

            <h3>{tidy(m.title)}</h3>

            <p>{about(m)}</p>

            <div className="nm-btns">
              <button
                className="nm-btn white"
                onClick={onPlay}
              >
                ▷ Watch Now
              </button>

              <button
                className="nm-btn"
                aria-label="Toggle watchlist"
                onClick={onToggle}
              >
                {listed ? '✓' : '+'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// ========================================
// REAL CAST PHOTOGRAPHS
// ========================================

function Person({ person }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="nm-person">
      {person.image && !failed && (
        <img
          src={person.image}
          alt={person.name}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}

      <div>
        <b>{person.name}</b>

        {person.role && (
          <small>{person.role}</small>
        )}
      </div>
    </div>
  );
}

// ========================================
// AUTOMATIC HORIZONTAL MOVIE SCROLLER
// ========================================

function Scroller({ items, render }) {
  const ref = useRef(null);
  const paused = useRef(false);
  const pos = useRef(0);

  const loop = items.length > 6;

  useEffect(() => {
    const t = setInterval(() => {
      const el = ref.current;

      if (!el || !loop) return;

      if (
        paused.current ||
        document.querySelector(
          '.nm-preview, .nm-card:hover, .nm-card:focus-within'
        ) ||
        window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches
      ) {
        pos.current = el.scrollLeft;
        return;
      }

      pos.current += 0.6;

      if (pos.current >= el.scrollWidth / 2) {
        pos.current -= el.scrollWidth / 2;
      }

      el.scrollLeft = pos.current;
    }, 30);

    return () => clearInterval(t);
  }, [loop]);

  const stop = () => (paused.current = true);
  const go = () => (paused.current = false);

  return (
    <div
      className="nm-track"
      ref={ref}
      onMouseEnter={stop}
      onMouseLeave={go}
      onTouchStart={stop}
      onTouchEnd={go}
    >
      {(loop ? [...items, ...items] : items).map(
        (m, i) => render(m, `${m.id}-${i}`)
      )}
    </div>
  );
}

const readId = () =>
  Number(
    new URLSearchParams(
      window.location.search
    ).get('movie')
  ) || null;

// ========================================
// MAIN APPLICATION
// ========================================

export default function App() {
  const [movies, setMovies] = useState(null);
  const [metadata, setMetadata] = useState({});
  const [channel, setChannel] = useState('');
  const [collection, setCollection] = useState('');
  const [, setProgressVersion] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [user, setUser] = useState(null);
  const [id, setId] = useState(readId);
  const [playing, setPlaying] = useState(false);
  const [slide, setSlide] = useState(0);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('All');
  const [filters, setFilters] = useState(false);
  const [menu, setMenu] = useState(false);
  const [solid, setSolid] = useState(false);

  const [list, setList] = useState(() => {
    try {
      const value = JSON.parse(
        localStorage.getItem('mylist') || '[]'
      );

      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  });

  const [note, setNote] = useState('');
  const [mode, setMode] = useState(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: ''
  });

  const [error, setError] = useState('');

  // ========================================
  // LOAD MOVIES AND CHANNEL METADATA
  // ========================================

  useEffect(() => {
    call('/movies')
      .then(setMovies)
      .catch(err => {
        setLoadError(err.message);
        setMovies([]);
      });

    call('/catalogue-meta')
      .then(d => setMetadata(d.movies || {}))
      .catch(() => {});

    if (localStorage.getItem('token')) {
      call('/me')
        .then(setUser)
        .catch(() => localStorage.removeItem('token'));
    }

    const timer = setInterval(() => {
      if (
        !window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches &&
        !document.querySelector(
          '.nm-preview, .nm-hero:focus-within'
        )
      ) {
        setSlide(s => s + 1);
      }
    }, 6000);

    const onScroll = () =>
      setSolid(window.scrollY > 40);

    const onBack = () => {
      setId(readId());
      setPlaying(false);
      setProgressVersion(v => v + 1);
    };

    window.addEventListener('scroll', onScroll);
    window.addEventListener('popstate', onBack);

    return () => {
      clearInterval(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onBack);
    };
  }, []);

  const all = (movies || []).map(m => ({
    ...m,
    ...(metadata[m.id] || {})
  }));

  // ========================================
  // GENUINE NOLLYWOOD CHANNEL ICONS
  // ========================================

  const channels = [
    ...new Map(
      all
        .filter(m => m.channel_id && m.channel_icon)
        .map(m => [
          m.channel_id,
          {
            id: m.channel_id,
            name: m.channel_name,
            icon: m.channel_icon
          }
        ])
    ).values()
  ]
    .sort(
      (a, b) =>
        all.filter(m => m.channel_id === b.id).length -
        all.filter(m => m.channel_id === a.id).length
    )
    .slice(0, 12);

  // Reuse verified actor photos across the catalogue.

  const actorPhotos = new Map();

  all.forEach(m =>
    castOf(m).forEach(p => {
      if (
        p.image &&
        !actorPhotos.has(p.name.toLowerCase())
      ) {
        actorPhotos.set(
          p.name.toLowerCase(),
          p.image
        );
      }
    })
  );

  const castWithPhotos = m =>
    castOf(m).map(p => ({
      ...p,
      image:
        p.image ||
        actorPhotos.get(p.name.toLowerCase())
    }));

  // ========================================
  // CONTINUE WATCHING
  // ========================================

  const resume = all.filter(
    m => savedPosition(m) > 5
  );

  const closePlayer = () => {
    setPlaying(false);
    setProgressVersion(v => v + 1);
  };

  const current = all.find(
    m => Number(m.id) === id
  );

  const popular = [...all].sort(
    (a, b) =>
      (b.trending_score || 0) -
      (a.trending_score || 0)
  );

  const featured = [
    ...all.filter(m => m.is_chidi_dike),
    ...all.filter(m => !m.is_chidi_dike)
  ].slice(0, 8);

  const hero =
    featured[slide % (featured.length || 1)];

  // ========================================
  // NAVIGATION AND PLAYBACK
  // ========================================

  const play = m => {
    setPlaying(true);

    call(`/movies/${m.id}/play`, 'POST')
      .catch(() => {});
  };

  const go = (m, autoplay) => {
    window.history.pushState(
      {},
      '',
      m ? `/?browse&movie=${m.id}` : '/?browse'
    );

    setId(m ? Number(m.id) : null);
    setPlaying(false);
    setNote('');
    setMenu(false);

    window.scrollTo(0, 0);

    if (m && autoplay) play(m);
  };

  const home = () => {
    setQuery('');
    setGenre('All');
    setChannel('');
    setCollection('');
    setFilters(false);
    go(null);
  };

  // ========================================
  // WATCHLIST
  // ========================================

  const toggle = (e, m) => {
    e.stopPropagation();

    const next = list.includes(m.id)
      ? list.filter(x => x !== m.id)
      : [...list, m.id];

    setList(next);

    localStorage.setItem(
      'mylist',
      JSON.stringify(next)
    );
  };

  const share = async m => {
    const url =
      `${window.location.origin}/?browse&movie=${m.id}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: tidy(m.title),
          url
        });
      } else {
        await navigator.clipboard.writeText(url);
        setNote('Link copied');
      }
    } catch {
      setNote(url);
    }
  };

  // ========================================
  // EXISTING AUTHENTICATION
  // ========================================

  const logout = () => {
    localStorage.removeItem('token');
    setUser(null);
    setMenu(false);
  };

  const submit = async e => {
    e.preventDefault();
    setError('');

    try {
      const data = await call(
        mode === 'register' ? '/register' : '/login',
        'POST',
        form
      );

      localStorage.setItem('token', data.token);

      setUser(data.user);
      setMode(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const field = key => ({
    value: form[key],
    required: true,
    onChange: e =>
      setForm({
        ...form,
        [key]: e.target.value
      })
  });

  // ========================================
  // MOVIE COLLECTIONS
  // ========================================

  const card = (
    m,
    key,
    wide = false,
    continuing = false
  ) => (
    <MovieCard
      key={key || m.id}
      m={m}
      wide={wide}
      listed={list.includes(m.id)}
      saved={continuing ? savedPosition(m) : 0}
      onOpen={() => go(m)}
      onPlay={() => go(m, true)}
      onToggle={e => toggle(e, m)}
      onRemove={() => {
        localStorage.removeItem(
          'pos:' + m.video_url
        );

        setProgressVersion(v => v + 1);
      }}
    />
  );

  const rows = [
    [
      'Continue Watching',
      resume,
      '#43d6a1'
    ],
    [
      'Chidi Dike Movies',
      all.filter(m => m.is_chidi_dike),
      '#ff8c39'
    ],
    [
      'Trending Movies',
      popular.slice(0, 20),
      '#5b9dff'
    ],
    [
      'Just Added',
      all.slice(0, 20),
      '#c083ff'
    ],
    [
      'My Watchlist',
      all.filter(m => list.includes(m.id)),
      '#43d6a1'
    ],

    ...channels.map((c, i) => [
      `${c.name} Movies`,
      all.filter(m => m.channel_id === c.id),
      [
        '#ed6262',
        '#f7ae42',
        '#42c6d9',
        '#c083ff'
      ][i % 4]
    ]),

    ...GENRES.map(g => [
      `${g} Movies`,
      all.filter(m => m.genre === g),
      '#f5c518'
    ])
  ];

  const searching =
    query ||
    genre !== 'All' ||
    channel ||
    collection;

  const results = (
    collection
      ? rows.find(r => r[0] === collection)?.[1] || []
      : all
  ).filter(m =>
    [
      m.title,
      m.channel_name,
      ...castOf(m).map(p => p.name)
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase()) &&
    (genre === 'All' || m.genre === genre) &&
    (!channel || m.channel_id === channel)
  );

  // ========================================
  // RELATED MOVIE RECOMMENDATIONS
  // ========================================

  const score = m =>
    (m.genre && m.genre === current.genre ? 3 : 0) +
    (
      m.channel_id &&
      m.channel_id === current.channel_id
        ? 4
        : 0
    ) +
    (
      m.is_chidi_dike &&
      current.is_chidi_dike
        ? 4
        : 0
    ) +
    castOf(m).filter(p =>
      castOf(current).some(
        c =>
          c.name.toLowerCase() ===
          p.name.toLowerCase()
      )
    ).length * 5;

  const related = current
    ? popular
        .filter(m => m.id !== current.id)
        .sort((a, b) => score(b) - score(a))
        .slice(0, 12)
    : [];

  // ========================================
  // WEBSITE INTERFACE
  // ========================================

  return (
    <div className="nm">

      {/* NAVIGATION BAR */}

      <div className={'nm-top' + (solid ? ' solid' : '')}>

        {current ? (
          <button
            className="nm-arrow"
            aria-label="Back"
            onClick={home}
          >
            ←
          </button>
        ) : (
          <button
            className="nm-logo"
            onClick={home}
          >
            NOLLYMOVIES
          </button>
        )}

        {!current && (
          <div className="nm-search">
            <button
              onClick={() => setFilters(!filters)}
            >
              ▽ Filter
            </button>

            <input
              placeholder="Search"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
        )}

        <div className="nm-actions">
          <button
            aria-label="Menu"
            onClick={() => setMenu(!menu)}
          >
            ☰
          </button>

          <button
            aria-label="Account"
            onClick={() =>
              user
                ? setMenu(!menu)
                : setMode('login')
            }
          >
            👤
          </button>

          {menu && (
            <div className="nm-menu">
              {user && <b>Hi, {user.name}</b>}

              <button onClick={home}>
                Movies
              </button>

              <a href="/">Welcome page</a>
              <a href="/?page=faq">FAQs</a>

              {user?.admin && (
                <a href="/?admin">Admin</a>
              )}

              {user && (
                <button onClick={logout}>
                  Logout
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* LOADING STATES */}

      {!movies && (
        <div className="loading">
          Loading movies… first visit can take a minute.
        </div>
      )}

      {movies && id && !current && !loadError && (
        <p
          className="empty-msg"
          style={{ paddingTop: 90 }}
        >
          Movie not found.{' '}

          <button onClick={home}>
            Return to catalogue
          </button>
        </p>
      )}

      {loadError && (
        <p className="loading">
          Unable to load movies. Please refresh.
          {' '}{loadError}
        </p>
      )}

      {/* INDIVIDUAL MOVIE DETAILS PAGE */}

      {current ? (
        <div key={current.id}>

          <div className="nm-detail">
            <Art
              m={current}
              wide
              className="nm-back"
            />

            <div className="nm-shade" />

            <div className="nm-detail-poster">
              <Art m={current} />
            </div>

            <div className="nm-text">
              <h1>{tidy(current.title)}</h1>

              <div className="nm-meta">
                <span>Movie</span>
                <span>{current.year}</span>

                {current.channel_name && (
                  <span>{current.channel_name}</span>
                )}
              </div>

              <div className="nm-tags">
                <span>{current.genre}</span>

                {current.is_chidi_dike && (
                  <span>Chidi Dike</span>
                )}
              </div>

              <p className="nm-desc">
                {about(current)}
              </p>

              <div className="nm-btns">
                <button
                  className="nm-btn white"
                  onClick={() => play(current)}
                >
                  ▶ Play
                </button>

                <button
                  className="nm-btn"
                  onClick={e => toggle(e, current)}
                >
                  {list.includes(current.id)
                    ? '✓ In Watchlist'
                    : '+ Watchlist'}
                </button>

                <button
                  className="nm-btn"
                  onClick={() => share(current)}
                >
                  Share
                </button>
              </div>

              {note && <p>{note}</p>}
            </div>
          </div>

          {/* CAST SECTION */}

          {castOf(current).length > 0 && (
            <div className="nm-block">
              <h2>Cast</h2>

              <div className="nm-cast">
                {castWithPhotos(current).map(p => (
                  <Person
                    key={p.name}
                    person={p}
                  />
                ))}
              </div>
            </div>
          )}

          {/* COMMENTS */}

          <div className="nm-block">
            <Comments
              movieId={current.id}
              user={user}
              onSignIn={() => setMode('login')}
            />
          </div>

          {/* RELATED MOVIES */}

          <div className="nm-section">
            <h2>You may also like</h2>

            <div className="nm-grid">
              {related.map(m => card(m))}
            </div>
          </div>
        </div>

      ) : searching || filters ? (

        /* SEARCH AND COLLECTION RESULTS */

        <>
          <div className="nm-chips">
            {(collection || channel) && (
              <button onClick={home}>
                ← All movies
              </button>
            )}

            {['All', ...GENRES].map(g => (
              <button
                key={g}
                className={g === genre ? 'on' : ''}
                onClick={() => setGenre(g)}
              >
                {g}
              </button>
            ))}
          </div>

          <h2 className="nm-results-title">
            {collection ||
              channels.find(c => c.id === channel)?.name ||
              (
                query
                  ? `Results for “${query}”`
                  : 'Browse movies'
              )}
          </h2>

          <div className="nm-grid">
            {results.map(m =>
              card(
                m,
                null,
                false,
                collection === 'Continue Watching'
              )
            )}
          </div>

          {movies && !results.length && (
            <p className="empty-msg">
              No movies found.
            </p>
          )}
        </>

      ) : (

        /* MAIN CINEMATIC HOMEPAGE */

        <>

          {/* FULL SCREEN HERO BANNER */}

          {hero && (
            <div className="nm-hero">

              <Art
                key={hero.id}
                m={hero}
                wide
                eager
                className="nm-back"
              />

              <div className="nm-shade" />

              <div
                className="nm-text"
                key={'t' + hero.id}
              >
                <h1>{tidy(hero.title)}</h1>

                <div className="nm-meta">
                  <span>Movie</span>
                  <span>{hero.genre}</span>
                  <span>{hero.year}</span>
                </div>

                <p className="nm-desc">
                  {about(hero)}
                </p>

                <div className="nm-btns">
                  <button
                    className="nm-btn white"
                    onClick={() => go(hero, true)}
                  >
                    ▶ Play
                  </button>

                  <button
                    className="nm-btn"
                    onClick={() => go(hero)}
                  >
                    ⓘ See More
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* FEATURED MOVIE THUMBNAILS */}

          {featured.length > 0 && (
            <div className="nm-featured">
              <Scroller
                items={featured}
                render={(m, key) =>
                  card(m, key, true)
                }
              />
            </div>
          )}

          {/* REAL NOLLYWOOD CHANNEL ICONS */}

          {channels.length > 0 && (
            <section className="nm-section nm-channels">

              <h2 style={{ '--accent': '#36c6dc' }}>
                Top Nollywood Channels
              </h2>

              <div className="nm-channel-track">
                {channels.map(c => (
                  <button
                    key={c.id}
                    className="nm-channel"
                    title={c.name}
                    aria-label={c.name}
                    onClick={() => {
                      setChannel(c.id);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <img
                      src={c.icon}
                      alt={c.name}
                      onError={e => {
                        e.currentTarget.parentElement.hidden = true;
                      }}
                    />

                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* MOVIE CATEGORY ROWS */}

          {rows.map(([title, items, color]) =>
            items.length > 0 && (
              <section
                className="nm-section"
                key={title}
              >
                <div className="nm-row-heading">
                  <h2 style={{ '--accent': color }}>
                    {title}
                  </h2>

                  <button
                    onClick={() => {
                      setCollection(title);
                      window.scrollTo(0, 0);
                    }}
                  >
                    View All
                  </button>
                </div>

                <Scroller
                  items={items}
                  render={(m, key) =>
                    card(
                      m,
                      key,
                      false,
                      title === 'Continue Watching'
                    )
                  }
                />
              </section>
            )
          )}
        </>
      )}

      {/* FOOTER */}

      <div className="nm-foot">
        <button
          className="nm-logo"
          onClick={home}
        >
          NOLLYMOVIES
        </button>

        <div>
          <a href="/?page=terms">
            Terms of Service
          </a>

          <a href="/?page=policy">
            Privacy Policy
          </a>

          <a href="/?page=faq">
            FAQs
          </a>

          <a href="/?page=contact">
            Contact
          </a>
        </div>

        <p>
          This site does not store video files on its
          server. Videos are linked from third-party
          services.
        </p>
      </div>

      {/* VIDEO PLAYER */}

      {playing && current && (
        <div className="overlay">
          <div className="modal wide">
            <button
              className="close"
              onClick={closePlayer}
            >
              ✕
            </button>

            <Player
              url={current.video_url}
              loggedIn={!!user}
              onSignup={() => setMode('register')}
            />
          </div>
        </div>
      )}

      {/* SIGN IN AND REGISTRATION */}

      {mode && (
        <div className="overlay top">
          <form
            className="modal auth"
            onSubmit={submit}
          >
            <button
              type="button"
              className="close"
              onClick={() => setMode(null)}
            >
              ✕
            </button>

            <h2>
              {mode === 'register'
                ? 'Create account'
                : 'Welcome back'}
            </h2>

            {mode === 'register' && (
              <input
                placeholder="Name"
                {...field('name')}
              />
            )}

            <input
              type="email"
              placeholder="Email"
              {...field('email')}
            />

            <input
              type="password"
              placeholder="Password"
              minLength={mode === 'register' ? 8 : 1}
              {...field('password')}
            />

            {error && (
              <p className="error">{error}</p>
            )}

            <button className="btn primary">
              {mode === 'register'
                ? 'Sign Up'
                : 'Sign In'}
            </button>

            <button
              type="button"
              className="link"
              onClick={() =>
                setMode(
                  mode === 'register'
                    ? 'login'
                    : 'register'
                )
              }
            >
              {mode === 'register'
                ? 'I already have an account'
                : 'Create a new account'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
