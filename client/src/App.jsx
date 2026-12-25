
import AdSlot from './integrations/AdSlot.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from './api.js';
import { track } from './analytics.js';
import Player from './Player.jsx';
import Comments from './Comments.jsx';
import GoogleAuth from './GoogleAuth.jsx';
import './browse.css';

const GENRES = [
  'Action','Comedy','Drama','Romance','Thriller',
  'Fantasy','Crime','Family','Adventure','Horror'
];

const smallWords = new Set([
  'a','an','the','and','or','of','in','on','at',
  'to','for','by','with','from'
]);

const acronyms = new Set([
  'TV','HD','UHD','UK','USA','BBC','CEO','VIP'
]);

function tidy(value) {
  const title = String(value || 'Untitled movie')
    .split('|')[0].trim();

  return title.split(/\s+/).map((w,i,words) => {
    if (acronyms.has(w.toUpperCase())) {
      return w.toUpperCase();
    }

    const lower = w.toLowerCase();

    if (
      i > 0 &&
      i < words.length-1 &&
      smallWords.has(lower)
    ) return lower;

    return lower.charAt(0).toUpperCase()+lower.slice(1);
  }).join(' ');
}

function about(m) {
  if (m.curated_synopsis?.trim()) {
    return m.curated_synopsis.trim();
  }

  const text = (m.synopsis || '')
    .replace(/https?:\S+|#\w+/g,'')
    .split(/\n+/)
    .map(s => s.trim())
    .filter(s =>
      s.length > 45 &&
      !/subscribe|copyright|follow us|instagram|facebook|^cast|^starring|^stars|^directed|^produced|^watch more|^latest nollywood/i.test(s)
    )
    .join(' ')
    .replace(/\s+/g,' ')
    .trim();

  if (!text) {
    return 'A plot synopsis has not yet been provided.';
  }

  return text.length > 520
    ? text.slice(0,520).replace(/\s+\S*$/,'')+'…'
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
        .map(s => s.trim())
        .filter(s => s.length > 2 && s.length < 40)
    : [];

  if (m.is_chidi_dike) names.unshift('Chidi Dike');

  for (const name of names) {
    if (!people.some(p =>
      p.name.toLowerCase() === name.toLowerCase()
    )) {
      people.push({name});
    }
  }

  return people.slice(0,12);
}

const videoId = url => (url || '').match(
  /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
)?.[1];

const compact = n => new Intl.NumberFormat('en',{
  notation:'compact',
  maximumFractionDigits:1
}).format(Number(n || 0));

const savedPosition = m => Math.max(
  0,
  Number(localStorage.getItem('pos:'+m.video_url)) || 0
);

const timeLabel = n =>
  `${Math.floor(n/3600)
    ? Math.floor(n/3600)+'h '
    : ''}${Math.floor(n%3600/60)}m`;

function readId() {
  const path = location.pathname.match(/^\/movie\/(\d+)\/?$/);

  return Number(
    path?.[1] ||
    new URLSearchParams(location.search).get('movie')
  ) || null;
}

const movieLink = m =>
  `${location.origin}/movie/${m.id}`;

function setMeta(name,content,property=false) {
  const attr = property ? 'property' : 'name';

  let el = document.head.querySelector(
    `meta[${attr}="${name}"]`
  );

  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr,name);
    document.head.appendChild(el);
  }

  el.content = content || '';
}

function applySEO(title,description,image,keywords,url) {
  document.title = title;

  setMeta('description',description);
  setMeta('keywords',keywords);
  setMeta('og:title',title,true);
  setMeta('og:description',description,true);
  setMeta('og:image',image,true);
  setMeta('og:url',url,true);
  setMeta('twitter:card','summary_large_image');

  let canonical = document.head.querySelector(
    'link[rel="canonical"]'
  );

  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }

  canonical.href = url;
}

// YOUTUBE VIEW COUNTER

function Views({movie}) {
  if (
    movie.youtube_views === null ||
    movie.youtube_views === undefined ||
    movie.youtube_views === ''
  ) return null;

  const count = Number(movie.youtube_views);

  if (!Number.isFinite(count) || count < 0) return null;

  return (
    <div
      className="nm-views"
      title={`${count.toLocaleString()} YouTube views`}
    >
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.8 4.7 12 4.7 12 4.7s-5.8 0-7.6.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.8.5 7.6.5 7.6.5s5.8 0 7.6-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z"/>
      </svg>

      {compact(count)} YouTube views
    </div>
  );
}

// MOVIE ARTWORK

function Art({m,wide,className,eager}) {
  const id = videoId(m.video_url);

  const own = m.poster &&
    !/ytimg|img\.youtube/.test(m.poster);

  const frames = id ? [
    `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
  ] : [];

  const sources = [...new Set(
    (wide
      ? [m.backdrop,...frames,m.poster]
      : [own && m.poster,...frames,m.poster]
    ).filter(Boolean)
  )];

  const [attempt,setAttempt] = useState(0);

  const next = () =>
    setAttempt(n => Math.min(n+1,sources.length));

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
    <div className={`nm-art-fallback ${className || ''}`}/>
  );
}

// MOVIE THUMBNAILS AND HOVER PREVIEWS

function MovieCard({
  m,wide,listed,saved,rank,
  onOpen,onPlay,onToggle,onRemove,onShare
}) {
  const tile = useRef(null);
  const timer = useRef(null);
  const [preview,setPreview] = useState(null);

  const cancel = () => clearTimeout(timer.current);

  const close = () => {
    cancel();
    timer.current = setTimeout(() => setPreview(null),180);
  };

  const show = () => {
    if (!matchMedia(
      '(hover: hover) and (pointer: fine)'
    ).matches) return;

    cancel();

    timer.current = setTimeout(() => {
      const r = tile.current?.getBoundingClientRect();

      if (!r) return;

      const width = Math.min(360,innerWidth-24);

      setPreview({
        width,
        left:r.right+width-16 <= innerWidth
          ? r.right-16
          : Math.max(12,r.left-width+16),
        top:Math.max(
          12,
          Math.min(r.top-8,innerHeight-420)
        )
      });
    },260);
  };

  useEffect(() => {
    const hide = () => {
      cancel();
      setPreview(null);
    };

    const scroll = e => {
      if (e.target?.closest?.('.nm-preview')) return;
      hide();
    };

    window.addEventListener('scroll',scroll,true);
    window.addEventListener('resize',hide);

    return () => {
      cancel();
      window.removeEventListener('scroll',scroll,true);
      window.removeEventListener('resize',hide);
    };
  },[]);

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
      className={
        `nm-card${wide ? ' nm-wide' : ''}`+
        `${rank ? ' nm-ranked' : ''}`+
        `${preview ? ' previewing' : ''}`
      }
      onMouseEnter={show}
      onMouseLeave={close}
    >
      <button
        className="nm-card-open"
        aria-label={`Details: ${tidy(m.title)}`}
        onClick={open}
      >
        <Art m={m} wide={wide}/>

        <span className="nm-card-reveal">
          <span className="nm-play-circle">▶</span>

          <span className="nm-card-label">
            <b>{tidy(m.title)}</b>
            <small>{m.year} · {m.genre}</small>
          </span>
        </span>
      </button>

      <button
        className={'nm-mark'+(listed ? ' on' : '')}
        aria-label={listed
          ? 'Remove from watchlist'
          : 'Add to watchlist'}
        onClick={onToggle}
      >
        <svg
          width="18"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <path d="M6 3h12v18l-6-4-6 4z"/>

          {listed
            ? <path d="m9 10 2 2 4-4"/>
            : <path d="M12 7v6m-3-3h6"/>}
        </svg>
      </button>

      {!!rank && (
        <>
          <span className="nm-rank-number">{rank}</span>

          <div className="nm-rank-caption">
            <b>{tidy(m.title)}</b>
            <small>{m.year} · {m.genre}</small>
          </div>

          {m.is_chidi_dike && (
            <span className="nm-rank-tag">♛ Chidi Dike</span>
          )}

          {m.site_watches !== undefined && (
            <span className="nm-rank-views">
              ▶ {compact(m.site_watches)}
            </span>
          )}
        </>
      )}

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
          <div className="nm-preview-art">
            <button
              onClick={open}
              aria-label="Movie details"
              style={{width:'100%',height:'100%'}}
            >
              <Art m={m} wide/>
              <span>{tidy(m.title)}</span>
            </button>

            <Views movie={m}/>
          </div>

          <div className="nm-preview-body">
            <small>Movie · {m.year} · {m.genre}</small>

            <h3>{tidy(m.title)}</h3>
            <p>{about(m)}</p>

            <div className="nm-btns">
              <button
                className="nm-btn white"
                onClick={play}
              >
                ▷ Watch Now
              </button>

              <button
                className="nm-btn"
                aria-label="Watchlist"
                onClick={onToggle}
              >
                {listed ? '✓' : '+'}
              </button>

              <button
                className="nm-btn"
                aria-label="Share"
                onClick={() => {
                  setPreview(null);
                  onShare();
                }}
              >
                ↗
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// AUTO-SCROLLING MOVIE ROWS

function Scroller({items,render,auto=true}) {
  const ref = useRef(null);
  const paused = useRef(false);
  const pos = useRef(0);

  const loop = auto && items.length > 9;

  useEffect(() => {
    const t = setInterval(() => {
      const el = ref.current;

      if (!el || !loop) return;

      if (
        paused.current ||
        document.querySelector(
          '.nm-preview, .nm-card:hover, .nm-card:focus-within'
        ) ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        pos.current = el.scrollLeft;
        return;
      }

      pos.current += 0.6;

      if (pos.current >= el.scrollWidth/2) {
        pos.current -= el.scrollWidth/2;
      }

      el.scrollLeft = pos.current;
    },30);

    return () => clearInterval(t);
  },[loop]);

  return (
    <div className="nm-scroll-wrap">
      <button
        className="nm-scroll-arrow left"
        aria-label="Scroll left"
        onClick={() => ref.current?.scrollBy({
          left:-ref.current.clientWidth*0.8,
          behavior:'smooth'
        })}
      >
        ‹
      </button>

      <div
        className="nm-track"
        ref={ref}
        onMouseEnter={() => paused.current=true}
        onMouseLeave={() => paused.current=false}
        onTouchStart={() => paused.current=true}
        onTouchEnd={() => paused.current=false}
      >
        {(loop ? [...items,...items] : items)
          .map((m,i) => render(m,`${m.id}-${i}`,i))}
      </div>

      <button
        className="nm-scroll-arrow right"
        aria-label="Scroll right"
        onClick={() => ref.current?.scrollBy({
          left:ref.current.clientWidth*0.8,
          behavior:'smooth'
        })}
      >
        ›
      </button>
    </div>
  );
}

// CAST MEMBERS

function Person({person}) {
  const [failed,setFailed] = useState(false);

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

// MOVIE REQUEST FORM

function RequestMovie({onClose}) {
  const [form,setForm] = useState({
    movie_title:'',
    actors:'',
    youtube_url:'',
    message:''
  });

  const [msg,setMsg] = useState('');
  const [busy,setBusy] = useState(false);
  const [sent,setSent] = useState(false);

  const field = key => ({
    value:form[key],
    onChange:e => setForm({
      ...form,
      [key]:e.target.value
    })
  });

  return (
    <div className="overlay top">
      <form
        className="modal nm-request-form"
        onSubmit={async e => {
          e.preventDefault();

          setBusy(true);
          setMsg('');

          try {
            await call('/requests','POST',form);
            setSent(true);
          } catch (err) {
            setMsg(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <button
          type="button"
          className="close"
          onClick={onClose}
        >
          ×
        </button>

        <h2>Request a movie</h2>

        {sent ? (
          <p>
            Thank you! Your request has been submitted
            for review.
          </p>
        ) : (
          <>
            <p>Can't find your favourite Nollywood movie?</p>

            <input
              placeholder="Movie title"
              required
              maxLength={200}
              {...field('movie_title')}
            />

            <input
              placeholder="Actors (optional)"
              {...field('actors')}
            />

            <input
              type="url"
              placeholder="YouTube link (optional)"
              {...field('youtube_url')}
            />

            <textarea
              placeholder="Additional information"
              rows="4"
              maxLength={500}
              {...field('message')}
            />

            {msg && <p className="error">{msg}</p>}

            <button
              className="btn primary"
              disabled={busy}
            >
              {busy ? 'Submitting…' : 'Submit request'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}

// MOVIE SHARING

function ShareMovie({movie,onClose}) {
  const [message,setMessage] = useState('');

  const url = movieLink(movie);

  return (
    <div className="overlay top">
      <div className="modal nm-request-form">

        <button className="close" onClick={onClose}>
          ×
        </button>

        <h2>Share movie</h2>

        <p>{tidy(movie.title)}</p>

        <input readOnly value={url}/>

        <button
          className="btn primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);

              track('share',{movie_id:movie.id});

              setMessage('Link copied!');
            } catch {
              setMessage('Select and copy the link above.');
            }
          }}
        >
          Copy link
        </button>

        <a
          className="btn nm-whatsapp"
          href={
            'https://wa.me/?text='+
            encodeURIComponent(`${tidy(movie.title)} ${url}`)
          }
          target="_blank"
          rel="noreferrer"
          onClick={() =>
            track('share',{movie_id:movie.id})
          }
        >
          Share on WhatsApp
        </a>

        {navigator.share && (
          <button
            className="btn"
            onClick={async () => {
              try {
                await navigator.share({
                  title:tidy(movie.title),
                  url
                });

                track('share',{movie_id:movie.id});
              } catch {}
            }}
          >
            More sharing options
          </button>
        )}

        {message && <p>{message}</p>}

      </div>
    </div>
  );
}

// MAIN NOLLYMOVIES APPLICATION

export default function App() {
  const [movies,setMovies] = useState(null);
  const [metadata,setMetadata] = useState({});
  const [collections,setCollections] = useState([]);
  const [trending,setTrending] = useState([]);
  const [settings,setSettings] = useState({});
  const [user,setUser] = useState(null);
  const [id,setId] = useState(readId);
  const [playing,setPlaying] = useState(false);
  const [slide,setSlide] = useState(0);
  const [query,setQuery] = useState('');
  const [genre,setGenre] = useState('All');
  const [channel,setChannel] = useState('');
  const [collection,setCollection] = useState('');
  const [filters,setFilters] = useState(false);
  const [menu,setMenu] = useState(false);
  const [solid,setSolid] = useState(false);
  const [signIn,setSignIn] = useState(false);
  const [request,setRequest] = useState(false);

  const [
    requestAfterLogin,
    setRequestAfterLogin
  ] = useState(false);

  const [shareMovie,setShareMovie] = useState(null);
  const [error,setError] = useState('');

  const [,refreshProgress] = useState(0);

  const [list,setList] = useState(() => {
    try {
      const v = JSON.parse(
        localStorage.getItem('mylist') || '[]'
      );

      return Array.isArray(v) ? v : [];

    } catch {
      return [];
    }
  });

  useEffect(() => {
    call('/movies')
      .then(setMovies)
      .catch(e => {
        setError(e.message);
        setMovies([]);
      });

    call('/catalogue-meta')
      .then(d => setMetadata(d.movies || {}))
      .catch(() => {});

    call('/collections')
      .then(setCollections)
      .catch(() => {});

    call('/trending')
      .then(setTrending)
      .catch(() => {});

    call('/settings')
      .then(setSettings)
      .catch(() => {});

    if (localStorage.getItem('token')) {
      call('/me')
        .then(setUser)
        .catch(() => localStorage.removeItem('token'));
    }

    const timer = setInterval(() => {
      if (
        !matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !document.querySelector(
          '.nm-preview, .nm-hero:focus-within'
        )
      ) {
        setSlide(s => s+1);
      }
    },6000);

    const onScroll = () => setSolid(scrollY > 40);

    const onBack = () => {
      setId(readId());
      setPlaying(false);
      refreshProgress(v => v+1);
    };

    window.addEventListener('scroll',onScroll);
    window.addEventListener('popstate',onBack);

    return () => {
      clearInterval(timer);

      window.removeEventListener('scroll',onScroll);
      window.removeEventListener('popstate',onBack);
    };
  },[]);

  useEffect(() => {
    track('page_view',{movie_id:id});

    if (id) {
      track('movie_click',{movie_id:id});
    }
  },[id]);

  const all = (movies || []).map(m => ({
    ...m,
    ...(metadata[m.id] || {})
  }));

  const current = all.find(
    m => Number(m.id) === id
  );

  useEffect(() => {
    if (current) {
      applySEO(
        current.seo_title ||
          `${tidy(current.title)} | NollyMovies`,

        current.seo_description || about(current),

        current.seo_image ||
          current.backdrop ||
          current.poster,

        current.seo_keywords ||
          settings.seo_keywords,

        movieLink(current)
      );

    } else {
      applySEO(
        settings.seo_title ||
          'NollyMovies - Watch Nollywood Movies',

        settings.seo_description ||
          'Discover your favourite Nollywood movies.',

        settings.seo_image,
        settings.seo_keywords,
        location.origin+'/?browse'
      );
    }
  },[id,movies,settings]);

  // OFFICIAL NOLLYWOOD CHANNELS

  const channels = [...new Map(
    all.filter(m => m.channel_id && m.channel_icon)
      .map(m => [
        m.channel_id,
        {
          id:m.channel_id,
          name:m.channel_name,
          icon:m.channel_icon
        }
      ])
  ).values()]
    .sort((a,b) =>
      all.filter(m => m.channel_id === b.id).length-
      all.filter(m => m.channel_id === a.id).length
    )
    .slice(0,12);

  const photos = new Map();

  all.forEach(m => castOf(m).forEach(p => {
    if (p.image) {
      photos.set(p.name.toLowerCase(),p.image);
    }
  }));

  const resume = all.filter(m => savedPosition(m)>5);

  const featured = [
    ...all.filter(m => m.is_chidi_dike),
    ...all.filter(m => !m.is_chidi_dike)
  ].slice(0,8);

  const hero = featured[slide%(featured.length || 1)];

  const ranked = trending
    .map(t => {
      const m = all.find(
        x => Number(x.id) === Number(t.movie_id)
      );

      return m
        ? {...m,site_watches:t.watches}
        : null;
    })
    .filter(Boolean);

  const youtubePopular = [...all]
    .filter(m => m.youtube_views != null)
    .sort((a,b) =>
      Number(b.youtube_views)-Number(a.youtube_views)
    );

  const topMovies = ranked.length
    ? ranked
    : youtubePopular.slice(0,10);

  const topTitle = ranked.length
    ? 'Top 10 Trending Movies'
    : 'Top 10 Popular on YouTube';

  const play = m => {
    setPlaying(true);
  };

  const go = (m,autoplay=false) => {
    history.pushState(
      {},
      '',
      m ? `/movie/${m.id}` : '/?browse'
    );

    setId(m ? Number(m.id) : null);

    setPlaying(!!m && autoplay);
    setMenu(false);

    scrollTo(0,0);
  };

  const home = () => {
    setQuery('');
    setGenre('All');
    setChannel('');
    setCollection('');
    setFilters(false);
    go(null);
  };

  const toggle = (e,m) => {
    e.stopPropagation();

    setList(old => {
      const next = old.includes(m.id)
        ? old.filter(x => x !== m.id)
        : [...old,m.id];

      localStorage.setItem(
        'mylist',
        JSON.stringify(next)
      );

      return next;
    });
  };

  const requestMovie = () => {
    setMenu(false);

    if (user) {
      setRequest(true);
    } else {
      setRequestAfterLogin(true);
      setSignIn(true);
    }
  };

  const card = (m,key,options={}) => (
    <MovieCard
      key={key || m.id}
      m={m}
      wide={options.wide}
      rank={options.rank}
      listed={list.includes(m.id)}
      saved={options.resume ? savedPosition(m) : 0}
      onOpen={() => go(m)}
      onPlay={() => go(m,true)}
      onShare={() => setShareMovie(m)}
      onToggle={e => toggle(e,m)}
      onRemove={() => {
        localStorage.removeItem('pos:'+m.video_url);

        refreshProgress(v => v+1);
      }}
    />
  );

  // COLLECTIONS AND GENRES

  const rows = [
    {
      key:'resume',
      title:'Continue Watching',
      items:resume,
      color:'#43d6a1'
    },
    {
      key:'latest',
      title:'Just Added',
      items:all.slice(0,30),
      color:'#c083ff'
    },

    ...collections.map(c => ({
      key:`collection-${c.id}`,
      title:c.name,
      items:all.filter(m =>
        (m.collection_ids || []).includes(c.id)
      ),
      color:c.accent_color || '#ff9d21'
    })),

    {
      key:'watchlist',
      title:'My Watchlist',
      items:all.filter(m => list.includes(m.id)),
      color:'#43d6a1'
    },

    ...channels.map((c,i) => ({
      key:`channel-${c.id}`,
      title:`${c.name} · Official Channel`,
      items:all.filter(m => m.channel_id === c.id),
      color:[
        '#ed6262',
        '#f7ae42',
        '#42c6d9',
        '#c083ff'
      ][i%4]
    })),

    ...GENRES.map(g => ({
      key:`genre-${g}`,
      title:`${g} Movies`,
      items:all.filter(m => m.genre === g),
      color:'#f5c518'
    }))
  ];

  const searching =
    query ||
    genre !== 'All' ||
    channel ||
    collection ||
    filters;

  const selectedRow = rows.find(
    r => r.key === collection
  );

  const results = (
    collection === 'top'
      ? topMovies
      : selectedRow
        ? selectedRow.items
        : all
  ).filter(m =>
    [
      m.title,
      m.channel_name,
      ...castOf(m).map(p => p.name)
    ].join(' ')
      .toLowerCase()
      .includes(query.toLowerCase()) &&

    (genre === 'All' || m.genre === genre) &&

    (!channel || m.channel_id === channel)
  );

  const relatedScore = m =>
    (m.genre === current.genre ? 3 : 0)+

    (m.channel_id &&
      m.channel_id === current.channel_id ? 4 : 0)+

    (m.collection_ids || []).filter(
      c => (current.collection_ids || []).includes(c)
    ).length*5+

    castOf(m).filter(p =>
      castOf(current).some(c =>
        c.name.toLowerCase() === p.name.toLowerCase()
      )
    ).length*5;

  const related = current
    ? all.filter(m => m.id !== current.id)
        .sort((a,b) => relatedScore(b)-relatedScore(a))
        .slice(0,18)
    : [];

  const selectCollection = key => {
    setCollection(key);
    setChannel('');
    setQuery('');
    setGenre('All');

    scrollTo(0,0);
  };

  const visibleRows = rows.filter(
    r => r.key !== 'resume' && r.items.length > 0
  );

  return (
    <div className="nm">

      {/* NAVIGATION */}

      <div className={'nm-top'+(solid ? ' solid' : '')}>

        {current ? (
          <button
            className="nm-arrow"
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
            aria-label="Request a movie"
            title="Request a movie"
            onClick={requestMovie}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <rect x="3" y="4" width="18" height="16" rx="3"/>
              <path d="M12 8v8m-4-4h8"/>
            </svg>
          </button>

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
                : setSignIn(true)
            }
          >
            <svg
              width="25"
              height="25"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="12" cy="7" r="4"/>
              <path d="M4 22v-3a8 8 0 0 1 16 0v3"/>
            </svg>
          </button>

          {menu && (
            <div className="nm-menu">

              {user && <b>Hi, {user.name}</b>}

              <button onClick={home}>Movies</button>

              <button onClick={requestMovie}>
                Request a movie
              </button>

              <a href="/">Welcome page</a>
              <a href="/?page=faq">FAQs</a>

              {user?.admin && (
                <a href="/?admin">Admin dashboard</a>
              )}

              {user ? (
                <button onClick={() => {
                  localStorage.removeItem('token');

                  setUser(null);
                  setMenu(false);
                }}>
                  Logout
                </button>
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
          Loading movies…
        </div>
      )}

      {error && (
        <p className="loading">
          Unable to load movies. {error}
        </p>
      )}

      {movies && id && !current && !error && (
        <p
          className="empty-msg"
          style={{paddingTop:90}}
        >
          Movie not found.{' '}

          <button onClick={home}>
            Return to catalogue
          </button>
        </p>
      )}

      {/* MOVIE DETAILS PAGE */}

      {current ? (
        <div key={current.id}>

          <div className="nm-detail">

            <Art
              m={current}
              wide
              className="nm-back"
            />

            <div className="nm-shade"/>

            <div className="nm-detail-poster">
              <Art m={current}/>
            </div>

            <div className="nm-text">

              <h1>{tidy(current.title)}</h1>

              <div
                className="nm-meta"
                style={{alignItems:'center'}}
              >
                <span>Movie</span>
                <span>{current.year}</span>

                <Views movie={current}/>
              </div>

              <div className="nm-tags">

                <span>{current.genre}</span>

                {collections.filter(c =>
                  (current.collection_ids || []).includes(c.id)
                ).map(c => (
                  <span key={c.id}>{c.name}</span>
                ))}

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
                  onClick={e => toggle(e,current)}
                >
                  {list.includes(current.id)
                    ? '✓ In Watchlist'
                    : '+ Watchlist'}
                </button>

                <button
                  className="nm-btn"
                  onClick={() => setShareMovie(current)}
                >
                  ↗ Share
                </button>

              </div>

            </div>
          </div>

          {/* ADVERTISEMENT: MOVIE PAGE TOP */}

          <AdSlot placement="movie_top"/>

          {/* MOVIE CAST */}

          {!!castOf(current).length && (
            <div className="nm-block">

              <h2>Cast</h2>

              <div className="nm-cast">
                {castOf(current).map(p => (
                  <Person
                    key={p.name}
                    person={{
                      ...p,
                      image:p.image ||
                        photos.get(p.name.toLowerCase())
                    }}
                  />
                ))}
              </div>

            </div>
          )}

          {/* MOVIE COMMENTS */}

          <div className="nm-block">
            <Comments
              movieId={current.id}
              user={user}
              onSignIn={() => setSignIn(true)}
            />
          </div>

          {/* RELATED MOVIES */}

          <div className="nm-section">

            <h2>You may also like</h2>

            <div className="nm-grid">
              {related.map(m => card(m))}
            </div>

          </div>

          {/* ADVERTISEMENT: MOVIE PAGE BOTTOM */}

          <AdSlot placement="movie_bottom"/>

        </div>

      ) : searching ? (

        /* SEARCH RESULTS */

        <>
          <div className="nm-chips">

            <button onClick={home}>
              ← All movies
            </button>

            {['All',...GENRES].map(g => (
              <button
                key={g}
                className={genre === g ? 'on' : ''}
                onClick={() => setGenre(g)}
              >
                {g}
              </button>
            ))}

          </div>

          <h2 className="nm-results-title">
            {collection === 'top'
              ? topTitle
              : selectedRow?.title ||
                channels.find(c => c.id === channel)?.name ||
                (query
                  ? `Results for “${query}”`
                  : 'Browse movies')}
          </h2>

          <div className="nm-grid">
            {results.map(m => card(m,null,{
              resume:collection === 'resume'
            }))}
          </div>

          {movies && !results.length && (
            <div className="nm-block">

              <p>No movies found.</p>

              <button
                className="btn"
                onClick={requestMovie}
              >
                Request this movie
              </button>

            </div>
          )}

        </>

      ) : (

        /* HOMEPAGE */

        <>

          {/* FULL-WIDTH CINEMATIC BANNER */}

          {hero && (
            <div className="nm-hero">

              <Art
                key={hero.id}
                m={hero}
                wide
                eager
                className="nm-back"
              />

              <div className="nm-shade"/>

              <div className="nm-text" key={hero.id}>

                <h1>{tidy(hero.title)}</h1>

                <div
                  className="nm-meta"
                  style={{alignItems:'center'}}
                >
                  <span>Movie</span>
                  <span>{hero.genre}</span>
                  <span>{hero.year}</span>

                  <Views movie={hero}/>
                </div>

                <p className="nm-desc">
                  {about(hero)}
                </p>

                <div className="nm-btns">

                  <button
                    className="nm-btn white"
                    onClick={() => go(hero,true)}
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

          {/* FEATURED MOVIES */}

          {!!featured.length && (
            <div className="nm-featured">
              <Scroller
                items={featured}
                render={(m,key) =>
                  card(m,key,{wide:true})
                }
              />
            </div>
          )}

          {/* ADVERTISEMENT: HOMEPAGE TOP */}

          <AdSlot placement="home_top"/>

          {/* TOP NOLLYWOOD CHANNELS */}

          {!!channels.length && (
            <section className="nm-section nm-channels">

              <h2 style={{'--accent':'#36c6dc'}}>
                Top Nollywood Channels
              </h2>

              <div className="nm-channel-track">

                {channels.map(c => (
                  <button
                    key={c.id}
                    className="nm-channel"
                    title={c.name}
                    onClick={() => {
                      setChannel(c.id);
                      scrollTo(0,0);
                    }}
                  >
                    <img
                      src={c.icon}
                      alt={c.name}
                      onError={e => {
                        e.currentTarget.parentElement.hidden=true;
                      }}
                    />

                    <span>{c.name}</span>
                  </button>
                ))}

              </div>

            </section>
          )}

          {/* CONTINUE WATCHING */}

          {!!resume.length && (
            <section className="nm-section">

              <div className="nm-row-heading">

                <h2 style={{'--accent':'#43d6a1'}}>
                  Continue Watching
                </h2>

                <button
                  onClick={() => selectCollection('resume')}
                >
                  View All
                </button>

              </div>

              <Scroller
                items={resume}
                render={(m,key) =>
                  card(m,key,{resume:true})
                }
              />

            </section>
          )}

          {/* TOP TEN TRENDING MOVIES */}

          {!!topMovies.length && (
            <section className="nm-section nm-top-ten">

              <div className="nm-row-heading">

                <h2 style={{'--accent':'#ffb21e'}}>
                  ♛ {topTitle}
                </h2>

                <button
                  onClick={() => selectCollection('top')}
                >
                  View All
                </button>

              </div>

              <Scroller
                items={topMovies}
                auto={false}
                render={(m,key,i) =>
                  card(m,key,{rank:i+1})
                }
              />

            </section>
          )}

          {/* MOVIE COLLECTIONS */}

          {visibleRows.map((r,index) => (
            <section
              className="nm-section"
              key={r.key}
            >

              <div className="nm-row-heading">

                <h2 style={{'--accent':r.color}}>
                  {r.title}
                </h2>

                <button
                  onClick={() => selectCollection(r.key)}
                >
                  View All
                </button>

              </div>

              <Scroller
                items={r.items}
                render={(m,key) => card(m,key)}
              />

              {/* ADVERTISEMENT: BETWEEN CATEGORIES */}

              {index === 0 && (
                <AdSlot placement="home_between"/>
              )}

            </section>
          ))}

          {!visibleRows.length && movies && (
            <AdSlot placement="home_between"/>
          )}

          {/* ADVERTISEMENT: HOMEPAGE BOTTOM */}

          <AdSlot placement="home_bottom"/>

          {/* REQUEST MOVIE BANNER */}

          <div className="nm-request-banner">

            <div>
              <h2>Missing your favourite movie?</h2>

              <p>
                Tell us what you would love to watch next.
              </p>
            </div>

            <button
              className="btn primary"
              onClick={requestMovie}
            >
              + Request a movie
            </button>

          </div>

        </>
      )}

      {/* WEBSITE FOOTER */}

      <div className="nm-foot">

        <button
          className="nm-logo"
          onClick={home}
        >
          NOLLYMOVIES
        </button>

        <div>
          <a href="/?page=about">About us</a>
<a href="/?page=terms">Terms of Service</a>
<a href="/?page=policy">Privacy Policy</a>
<a href="/?page=faq">FAQs</a>
<a href="/?page=contact">Contact us</a>
<a href="/?page=contact&topic=advertising">
  Advertise with us
</a>
<a href="/?page=contact&topic=partnership">
  Partnerships
</a>
<a href="/?page=contact&topic=copyright">
  Request takedown
</a>

          <button onClick={requestMovie}>
            Request a movie
          </button>
        </div>

        <p>
          Videos are linked from third-party services.
        </p>

      </div>

      {/* VIDEO PLAYER */}

      {playing && current && (
        <div className="overlay">

          <div className="modal wide">

            <button
              className="close"
              onClick={() => {
                setPlaying(false);

                refreshProgress(v => v+1);
              }}
            >
              ✕
            </button>

            <Player
              url={current.video_url}
              movieId={current.id}
              loggedIn={!!user}
              onSignup={() => setSignIn(true)}
            />

          </div>

        </div>
      )}

      {/* GOOGLE SIGN-IN */}

      {signIn && (
        <GoogleAuth
          onClose={() => {
            setSignIn(false);
            setRequestAfterLogin(false);
          }}
          onDone={u => {
            setUser(u);
            setSignIn(false);

            if (requestAfterLogin) {
              setRequest(true);
              setRequestAfterLogin(false);
            }
          }}
        />
      )}

      {/* MOVIE REQUEST MODAL */}

      {request && (
        <RequestMovie
          onClose={() => setRequest(false)}
        />
      )}

      {/* SHARE MOVIE MODAL */}

      {shareMovie && (
        <ShareMovie
          movie={shareMovie}
          onClose={() => setShareMovie(null)}
        />
      )}

    </div>
  );
}
