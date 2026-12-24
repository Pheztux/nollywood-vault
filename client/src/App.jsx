import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from './api.js';
import Player from './Player.jsx';
import Comments from './Comments.jsx';
import GoogleAuth from './GoogleAuth.jsx';
import './browse.css';

const GENRES = [
  'Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'
];

const smallWords = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in',
  'on', 'at', 'to', 'for', 'by', 'with', 'from'
]);

function tidy(value) {
  let text = String(value || '')
    .split(/[|(\[]/)[0]
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (text === text.toUpperCase()) {
    text = text.toLowerCase()
      .split(' ')
      .map((w, i, words) =>
        i > 0 &&
        i < words.length - 1 &&
        smallWords.has(w)
          ? w
          : w.charAt(0).toUpperCase() + w.slice(1)
      )
      .join(' ');
  }

  return text || value || 'Untitled movie';
}

function about(m) {
  if (m.curated_synopsis?.trim()) {
    return m.curated_synopsis.trim();
  }

  let text = (m.synopsis || '')
    .replace(/https?:\S+|#\w+/g, '')
    .split(/\n+/)
    .map(x => x.trim())
    .filter(x =>
      x.length > 45 &&
      !/subscribe|copyright|follow us|instagram|facebook|^cast|^starring|^stars|^directed|^produced|^watch more|^latest nollywood/i.test(x)
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) {
    return 'A plot synopsis has not yet been provided.';
  }

  if (text === text.toUpperCase()) {
    text = text.toLowerCase()
      .replace(
        /(^|[.!?]\s+)([a-z])/g,
        (_, a, b) => a + b.toUpperCase()
      )
      .replace(/\bi\b/g, 'I')
      .replace(/\bchidi dike\b/gi, 'Chidi Dike')
      .replace(/\bnollywood\b/gi, 'Nollywood')
      .replace(/\bnigeria\b/gi, 'Nigeria');
  }

  return text.length > 520
    ? text.slice(0, 520).replace(/\s+\S*$/, '') + '…'
    : text;
}

function castOf(m) {
  const people = Array.isArray(m.cast_members)
    ? m.cast_members.filter(p => p?.name)
    : [];

  const found = (m.synopsis || '').match(
    /(?:cast|starring|stars)\s*:\s*([^\n.#]+)/i
  );

  const names = found
    ? found[1].split(/,|&|\band\b/)
        .map(n => n.trim())
        .filter(n => n.length > 2 && n.length < 40)
    : [];

  if (
    m.is_chidi_dike &&
    !names.some(n => /chidi dike/i.test(n))
  ) {
    names.unshift('Chidi Dike');
  }

  const result = [...people];

  names.forEach(name => {
    if (!result.some(
      p => p.name.toLowerCase() === name.toLowerCase()
    )) {
      result.push({ name });
    }
  });

  return result.slice(0, 12);
}

const videoId = url => (url || '').match(
  /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
)?.[1];

const savedPosition = m =>
  Math.max(
    0,
    Number(localStorage.getItem('pos:' + m.video_url)) || 0
  );

const timeLabel = n =>
  `${Math.floor(n / 3600)
    ? Math.floor(n / 3600) + 'h '
    : ''}${Math.floor(n % 3600 / 60)}m ${Math.floor(n % 60)}s`;

// REAL YOUTUBE VIEW COUNTER

function Views({ movie }) {
  const raw = movie.youtube_views;

  if (raw === null || raw === undefined || raw === '') {
    return null;
  }

  const count = Number(raw);

  if (!Number.isFinite(count) || count < 0) return null;

  const formatted = new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 1
  }).format(count);

  return (
    <div
      className="nm-views"
      title={`${count.toLocaleString('en')} YouTube views`}
      aria-label={`${count.toLocaleString('en')} YouTube views`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.8 4.7 12 4.7 12 4.7s-5.8 0-7.6.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.8.5 7.6.5 7.6.5s5.8 0 7.6-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z"/>
      </svg>

      {formatted} YouTube views
    </div>
  );
}

// ARTWORK

function Art({ m, wide, className, eager }) {
  const id = videoId(m.video_url);
  const own = m.poster && !/ytimg|img\.youtube/.test(m.poster);

  const frames = id
    ? [
        `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
        `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
      ]
    : [];

  const sources = [...new Set(
    (wide
      ? [m.backdrop, ...frames, m.poster]
      : [own && m.poster, ...frames, m.poster]
    ).filter(Boolean)
  )];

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
    <div className={`nm-art-fallback ${className || ''}`} />
  );
}

// MOVIE CARDS AND HOVER PREVIEWS

function MovieCard({
  m, wide, saved, listed,
  onOpen, onPlay, onToggle, onRemove
}) {
  const tile = useRef(null);
  const timer = useRef(null);
  const [preview, setPreview] = useState(null);

  const cancel = () => clearTimeout(timer.current);

  const close = () => {
    cancel();
    timer.current = setTimeout(() => setPreview(null), 180);
  };

  const show = () => {
    if (!window.matchMedia(
      '(hover: hover) and (pointer: fine)'
    ).matches) return;

    cancel();

    timer.current = setTimeout(() => {
      const r = tile.current?.getBoundingClientRect();

      if (!r) return;

      const w = Math.min(360, window.innerWidth - 24);

      const left =
        r.right + w - 16 <= window.innerWidth
          ? r.right - 16
          : Math.max(12, r.left - w + 16);

      setPreview({
        left,
        top: Math.max(
          12,
          Math.min(r.top - 8, window.innerHeight - 420)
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

  const open = () => {
    cancel();
    setPreview(null);
    onOpen();
  };

  const play = () => {
    cancel();
    setPreview(null);
    onPlay();
  };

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
        onClick={open}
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
        aria-label={listed
          ? 'Remove from watchlist'
          : 'Add to watchlist'}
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
          <div
            className="nm-preview-art"
            style={{ position: 'relative' }}
          >
            <button
              onClick={open}
              aria-label="Movie details"
              style={{ width: '100%', height: '100%' }}
            >
              <Art m={m} wide />
              <span>{tidy(m.title)}</span>
            </button>

            <Views movie={m} />
          </div>

          <div className="nm-preview-body">
            <small>
              Movie · {m.year || 'Nollywood'}
              {m.genre && ` · ${m.genre}`}
            </small>

            <h3>{tidy(m.title)}</h3>
            <p>{about(m)}</p>

            <div className="nm-btns">
              <button className="nm-btn white" onClick={play}>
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

// CAST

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
        <b>{tidy(person.name)}</b>
        {person.role && <small>{person.role}</small>}
      </div>
    </div>
  );
}

// AUTOMATIC HORIZONTAL SCROLL

function Scroller({ items, render }) {
  const ref = useRef(null);
  const paused = useRef(false);
  const pos = useRef(0);
  const loop = items.length > 9;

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

  return (
    <div
      className="nm-track"
      ref={ref}
      onMouseEnter={() => paused.current = true}
      onMouseLeave={() => paused.current = false}
      onTouchStart={() => paused.current = true}
      onTouchEnd={() => paused.current = false}
    >
      {(loop ? [...items, ...items] : items)
        .map((m, i) => render(m, `${m.id}-${i}`))}
    </div>
  );
}

const readId = () =>
  Number(new URLSearchParams(location.search).get('movie')) || null;

export default function App() {
  const [movies, setMovies] = useState(null);
  const [metadata, setMetadata] = useState({});
  const [channel, setChannel] = useState('');
  const [collection, setCollection] = useState('');
  const [, refreshProgress] = useState(0);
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
  const [signIn, setSignIn] = useState(false);
  const [note, setNote] = useState('');

  const [list, setList] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem('mylist') || '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });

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

    const onScroll = () => setSolid(window.scrollY > 40);

    const onBack = () => {
      setId(readId());
      setPlaying(false);
      refreshProgress(v => v + 1);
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

  const channels = [...new Map(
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
  ).values()]
    .sort((a, b) =>
      all.filter(m => m.channel_id === b.id).length -
      all.filter(m => m.channel_id === a.id).length
    )
    .slice(0, 12);

  const actorPhotos = new Map();

  all.forEach(m => castOf(m).forEach(p => {
    if (p.image && !actorPhotos.has(p.name.toLowerCase())) {
      actorPhotos.set(p.name.toLowerCase(), p.image);
    }
  }));

  const castWithPhotos = m => castOf(m).map(p => ({
    ...p,
    image: p.image || actorPhotos.get(p.name.toLowerCase())
  }));

  const resume = all.filter(m => savedPosition(m) > 5);
  const current = all.find(m => Number(m.id) === id);

  const popular = [...all].sort((a, b) =>
    (b.trending_score || 0) - (a.trending_score || 0)
  );

  const featured = [
    ...all.filter(m => m.is_chidi_dike),
    ...all.filter(m => !m.is_chidi_dike)
  ].slice(0, 8);

  const hero = featured[slide % (featured.length || 1)];

  const play = m => {
    setPlaying(true);
    call(`/movies/${m.id}/play`, 'POST').catch(() => {});
  };

  const go = (m, autoplay) => {
    history.pushState(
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

  const toggle = (e, m) => {
    e.stopPropagation();

    const next = list.includes(m.id)
      ? list.filter(x => x !== m.id)
      : [...list, m.id];

    setList(next);
    localStorage.setItem('mylist', JSON.stringify(next));
  };

  const share = async m => {
    const url = `${location.origin}/?browse&movie=${m.id}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: tidy(m.title), url });
      } else {
        await navigator.clipboard.writeText(url);
        setNote('Link copied');
      }
    } catch {
      setNote(url);
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    setUser(null);
    setMenu(false);
  };

  const card = (m, key, wide = false, continuing = false) => (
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
        localStorage.removeItem('pos:' + m.video_url);
        refreshProgress(v => v + 1);
      }}
    />
  );

  const rows = [
    ['Continue Watching', resume, '#43d6a1'],
    ['Chidi Dike Movies', all.filter(m => m.is_chidi_dike), '#ff8c39'],
    ['Trending Movies', popular.slice(0, 20), '#5b9dff'],
    ['Just Added', all.slice(0, 20), '#c083ff'],
    ['My Watchlist', all.filter(m => list.includes(m.id)), '#43d6a1'],

    ...channels.map((c, i) => [
      `${c.name} Movies`,
      all.filter(m => m.channel_id === c.id),
      ['#ed6262', '#f7ae42', '#42c6d9', '#c083ff'][i % 4]
    ]),

    ...GENRES.map(g => [
      `${g} Movies`,
      all.filter(m => m.genre === g),
      '#f5c518'
    ])
  ];

  const searching =
    query || genre !== 'All' || channel || collection;

  const results = (
    collection
      ? rows.find(r => r[0] === collection)?.[1] || []
      : all
  ).filter(m =>
    [
      m.title,
      m.channel_name,
      ...castOf(m).map(p => p.name)
    ].join(' ').toLowerCase().includes(query.toLowerCase()) &&
    (genre === 'All' || m.genre === genre) &&
    (!channel || m.channel_id === channel)
  );

  const score = m =>
    (m.genre && m.genre === current.genre ? 3 : 0) +
    (m.channel_id && m.channel_id === current.channel_id ? 4 : 0) +
    (m.is_chidi_dike && current.is_chidi_dike ? 4 : 0) +
    castOf(m).filter(p =>
      castOf(current).some(c =>
        c.name.toLowerCase() === p.name.toLowerCase()
      )
    ).length * 5;

  const related = current
    ? popular.filter(m => m.id !== current.id)
        .sort((a, b) => score(b) - score(a))
        .slice(0, 18)
    : [];

  return (
    <div className="nm">

      <div className={'nm-top' + (solid ? ' solid' : '')}>
        {current ? (
          <button className="nm-arrow" onClick={home}>
            ←
          </button>
        ) : (
          <button className="nm-logo" onClick={home}>
            NOLLYMOVIES
          </button>
        )}

        {!current && (
          <div className="nm-search">
            <button onClick={() => setFilters(!filters)}>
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
              user ? setMenu(!menu) : setSignIn(true)
            }
          >
            <svg
              width="25"
              height="25"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <circle cx="12" cy="7" r="4" />
              <path d="M4 22v-3a8 8 0 0 1 16 0v3" />
            </svg>
          </button>

          {menu && (
            <div className="nm-menu">
              {user && <b>Hi, {user.name}</b>}

              <button onClick={home}>Movies</button>
              <a href="/">Welcome page</a>
              <a href="/?page=faq">FAQs</a>

              {user?.admin && <a href="/?admin">Admin</a>}

              {user ? (
                <button onClick={logout}>Logout</button>
              ) : (
                <button onClick={() => {
                  setMenu(false);
                  setSignIn(true);
                }}>
                  Continue with Google
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {!movies && (
        <div className="loading">
          Loading movies… first visit can take a minute.
        </div>
      )}

      {loadError && (
        <p className="loading">
          Unable to load movies. Please refresh. {loadError}
        </p>
      )}

      {movies && id && !current && !loadError && (
        <p className="empty-msg" style={{ paddingTop: 90 }}>
          Movie not found.{' '}
          <button onClick={home}>Return to catalogue</button>
        </p>
      )}

      {current ? (
        <div key={current.id}>
          <div className="nm-detail">
            <Art m={current} wide className="nm-back" />
            <div className="nm-shade" />

            <div className="nm-detail-poster">
              <Art m={current} />
            </div>

            <div className="nm-text">
              <h1>{tidy(current.title)}</h1>

              <div className="nm-meta" style={{ alignItems: 'center' }}>
                <span>Movie</span>
                <span>{current.year}</span>
                <Views movie={current} />
              </div>

              <div className="nm-tags">
                {current.genre && <span>{current.genre}</span>}
                {current.is_chidi_dike && <span>Chidi Dike</span>}
                {current.channel_name && (
                  <span>{current.channel_name}</span>
                )}
              </div>

              <p className="nm-desc">{about(current)}</p>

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

          {castOf(current).length > 0 && (
            <div className="nm-block">
              <h2>Cast</h2>

              <div className="nm-cast">
                {castWithPhotos(current).map(p => (
                  <Person key={p.name} person={p} />
                ))}
              </div>
            </div>
          )}

          <div className="nm-block">
            <Comments
              movieId={current.id}
              user={user}
              onSignIn={() => setSignIn(true)}
            />
          </div>

          <div className="nm-section">
            <h2>You may also like</h2>

            <div className="nm-grid">
              {related.map(m => card(m))}
            </div>
          </div>
        </div>

      ) : searching || filters ? (
        <>
          <div className="nm-chips">
            {(collection || channel) && (
              <button onClick={home}>← All movies</button>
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
              (query ? `Results for “${query}”` : 'Browse movies')}
          </h2>

          <div className="nm-grid">
            {results.map(m =>
              card(m, null, false, collection === 'Continue Watching')
            )}
          </div>

          {movies && !results.length && (
            <p className="empty-msg">No movies found.</p>
          )}
        </>

      ) : (
        <>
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

              <div className="nm-text" key={'t' + hero.id}>
                <h1>{tidy(hero.title)}</h1>

                <div
                  className="nm-meta"
                  style={{ alignItems: 'center' }}
                >
                  <span>Movie</span>
                  <span>{hero.genre}</span>
                  <span>{hero.year}</span>
                  <Views movie={hero} />
                </div>

                <p className="nm-desc">{about(hero)}</p>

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

          {featured.length > 0 && (
            <div className="nm-featured">
              <Scroller
                items={featured}
                render={(m, key) => card(m, key, true)}
              />
            </div>
          )}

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

          {rows.map(([title, items, color]) =>
            items.length > 0 && (
              <section className="nm-section" key={title}>
                <div className="nm-row-heading">
                  <h2 style={{ '--accent': color }}>{title}</h2>

                  <button onClick={() => {
                    setCollection(title);
                    window.scrollTo(0, 0);
                  }}>
                    View All
                  </button>
                </div>

                <Scroller
                  items={items}
                  render={(m, key) =>
                    card(m, key, false, title === 'Continue Watching')
                  }
                />
              </section>
            )
          )}
        </>
      )}

      <div className="nm-foot">
        <button className="nm-logo" onClick={home}>
          NOLLYMOVIES
        </button>

        <div>
          <a href="/?page=terms">Terms of Service</a>
          <a href="/?page=policy">Privacy Policy</a>
          <a href="/?page=faq">FAQs</a>
          <a href="/?page=contact">Contact</a>
        </div>

        <p>
          This site does not store video files on its server.
          Videos are linked from third-party services.
        </p>
      </div>

      {playing && current && (
        <div className="overlay">
          <div className="modal wide">
            <button
              className="close"
              onClick={() => {
                setPlaying(false);
                refreshProgress(v => v + 1);
              }}
            >
              ✕
            </button>

            <Player
              url={current.video_url}
              loggedIn={!!user}
              onSignup={() => setSignIn(true)}
            />
          </div>
        </div>
      )}

      {signIn && (
        <GoogleAuth
          onClose={() => setSignIn(false)}
          onDone={u => {
            setUser(u);
            setSignIn(false);
          }}
        />
      )}
    </div>
  );
}
