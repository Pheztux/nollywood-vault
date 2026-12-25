import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';
import './assistant.css';

const modes = [
  ['search','🧠','Smart search'],
  ['mood','🎨','Mood match'],
  ['compare','📊','Compare movies']
];

const suggestions = {
  search:[
    '🎬 What should I watch tonight?',
    "🔥 What's trending right now?",
    '💕 Best movies for date night',
    '😂 I need something funny',
    '⭐ Show me Chidi Dike movies',
    '🍿 Surprise me'
  ],
  mood:[
    '💕 Something romantic',
    '😂 Something funny',
    '🥺 Something emotional',
    '😱 Something suspenseful',
    '😌 Something relaxing',
    '🔥 Action movies'
  ]
};

const genreMap = [
  ['Romance',/romance|romantic|date night|love story/],
  ['Comedy',/funny|comedy|laugh|happy/],
  ['Drama',/drama|emotional|sad/],
  ['Thriller',/thriller|suspense|mystery/],
  ['Action',/action|fight/],
  ['Family',/family|relaxing/],
  ['Horror',/horror|scary/],
  ['Crime',/crime|detective/],
  ['Fantasy',/fantasy|magic/],
  ['Adventure',/adventure/]
];

const stop = new Set([
  'show','me','movie','movies','film','films','a',
  'an','the','of','to','for','with','what','should',
  'watch','some','find','please','about','want',
  'like','give','best','something','i','now','and'
]);

const normal = v => String(v || '').toLowerCase();

const words = v => normal(v)
  .replace(/[^\p{L}\p{N}\s]/gu,' ')
  .split(/\s+/)
  .filter(w => w.length > 1 && !stop.has(w));

const title = m =>
  String(m.title || 'Untitled movie').split('|')[0].trim();

function synopsis(m) {
  const value = String(
    m.curated_synopsis || m.synopsis || ''
  )
    .replace(/https?:\S+|#\w+/g,'')
    .split('\n')
    .filter(s => !/subscribe|follow us|copyright/i.test(s))
    .join(' ')
    .replace(/\s+/g,' ')
    .trim();

  return value.length > 650
    ? value.slice(0,650).replace(/\s+\S*$/,'')+'…'
    : value || 'No plot synopsis available.';
}

function localIntent(question) {
  const q = normal(question);

  const genres = genreMap
    .filter(([,regex]) => regex.test(q))
    .map(([genre]) => genre);

  let intent = 'search';

  if (/surprise|random|something different/.test(q)) {
    intent = 'random';
  } else if (/more like|similar/.test(q)) {
    intent = 'similar';
  } else if (/trending|popular/.test(q)) {
    intent = 'trending';
  } else if (genres.length) {
    intent = 'mood';
  } else if (/tonight|recommend|what should i watch/.test(q)) {
    intent = 'recommend';
  }

  return {
    intent,
    genres,
    keywords:intent === 'search' ? words(q) : []
  };
}

function recommend(
  movies,trending,collections,intent,previous,reference
) {
  const rank = new Map(
    trending.map((t,i) => [Number(t.movie_id),100-i])
  );

  const popularity = m => rank.get(Number(m.id)) || 0;

  const ranked = [...movies].sort(
    (a,b) => popularity(b)-popularity(a)
  );

  if (intent.intent === 'trending') {
    return ranked.filter(m => popularity(m)).slice(0,5);
  }

  if (intent.intent === 'random') {
    const seen = new Set(previous.map(m => m.id));
    const pool = movies.filter(m => !seen.has(m.id));

    for (let i=pool.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]] = [pool[j],pool[i]];
    }

    return pool.slice(0,5);
  }

  if (
    intent.intent === 'recommend' &&
    !intent.genres?.length &&
    !intent.keywords?.length
  ) {
    const chosen = [];
    const genres = new Set();

    for (const m of ranked) {
      if (!genres.has(m.genre)) {
        chosen.push(m);
        genres.add(m.genre);
      }

      if (chosen.length === 5) break;
    }

    for (const m of ranked) {
      if (chosen.length === 5) break;

      if (!chosen.some(x => x.id === m.id)) {
        chosen.push(m);
      }
    }

    return chosen;
  }

  const similarTo = reference ? [reference] : previous;

  const genres = intent.intent === 'similar'
    ? similarTo.map(m => m.genre)
    : intent.genres || [];

  const keywords = (intent.keywords || []).flatMap(words);

  const collectionNames = new Map(
    collections.map(c => [c.id,c.name])
  );

  return movies.map(movie => {
    let score = 0;

    if (
      intent.intent === 'similar' &&
      similarTo.some(m => m.id === movie.id)
    ) return {movie,score:0};

    const cast = normal(
      (movie.cast_members || []).map(p => p.name).join(' ')
    );

    const groups = normal(
      (movie.collection_ids || [])
        .map(id => collectionNames.get(id))
        .join(' ')
    );

    if (genres.some(g => normal(g) === normal(movie.genre))) {
      score += 25;
    }

    for (const word of keywords) {
      if (normal(movie.title).includes(word)) score += 8;
      if (cast.includes(word)) score += 10;
      if (groups.includes(word)) score += 9;
      if (normal(movie.channel_name).includes(word)) score += 5;
      if (normal(movie.synopsis).includes(word)) score += 2;
    }

    if (
      movie.is_chidi_dike &&
      keywords.includes('chidi') &&
      keywords.includes('dike')
    ) score += 35;

    if (intent.intent === 'similar') {
      for (const old of similarTo) {
        score += (movie.collection_ids || []).filter(
          id => (old.collection_ids || []).includes(id)
        ).length*5;
      }
    }

    return {movie,score};
  })
    .filter(x => x.score > 0)
    .sort((a,b) =>
      b.score-a.score ||
      popularity(b.movie)-popularity(a.movie)
    )
    .slice(0,5)
    .map(x => x.movie);
}

export default function MovieAssistant() {
  const [open,setOpen] = useState(false);
  const [mode,setMode] = useState('search');
  const [query,setQuery] = useState('');
  const [movies,setMovies] = useState([]);
  const [trending,setTrending] = useState([]);
  const [collections,setCollections] = useState([]);

  const [config,setConfig] = useState({
    enabled:false,
    provider:'Nolly catalogue'
  });

  const [external,setExternal] = useState(false);
  const [messages,setMessages] = useState([]);
  const [previous,setPrevious] = useState([]);
  const [context,setContext] = useState('');
  const [loading,setLoading] = useState(false);
  const [thinking,setThinking] = useState(false);
  const [error,setError] = useState('');

  const [first,setFirst] = useState('');
  const [second,setSecond] = useState('');

  const content = useRef(null);
  const lastQuestion = useRef(null);
  const busy = useRef(false);

  async function load() {
    setLoading(true);
    setError('');

    try {
      const [m,t,c,settings] = await Promise.all([
        call('/movies'),
        call('/trending').catch(() => []),
        call('/collections').catch(() => []),
        call('/assistant/config').catch(() => ({
          enabled:false,
          provider:'Nolly catalogue'
        }))
      ]);

      setMovies(Array.isArray(m) ? m : []);
      setTrending(Array.isArray(t) ? t : []);
      setCollections(Array.isArray(c) ? c : []);
      setConfig(settings);
    } catch {
      setError('Unable to load the movie catalogue.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) load();
  },[open]);

  useEffect(() => {
    if (content.current && lastQuestion.current) {
      content.current.scrollTop +=
        lastQuestion.current.getBoundingClientRect().top -
        content.current.getBoundingClientRect().top - 10;
    }
  },[messages]);

  async function ask(value,reference=null) {
    const question = String(value || '').trim().slice(0,600);

    if (!question || busy.current || loading) return;

    if (/\bcompare\b|box office|audience rating/i.test(question)) {
      setMode('compare');
      setQuery('');
      return;
    }

    busy.current = true;
    setThinking(true);
    setQuery('');
    setError('');

    setMessages(old => [
      ...old,{type:'user',text:question}
    ]);

    let intent = localIntent(question);
    let engine = 'Nolly catalogue';
    let notice = '';

    try {
      if (
        external && config.enabled &&
        localStorage.getItem('token') && !reference
      ) {
        try {
          const result = await call(
            '/assistant/interpret','POST',{
              message:question,
              context,
              externalConsent:true
            }
          );

          intent = result;
          engine = result.provider;
        } catch {
          notice = 'AI unavailable or daily limit reached. Using catalogue search.';
        }
      }

      if (reference) {
        intent = {
          intent:'similar',
          genres:[reference.genre],
          keywords:[]
        };
      }

      const results = recommend(
        movies,trending,collections,intent,previous,reference
      );

      let reply = results.length
        ? `Hey there! Here are ${results.length} movies you might enjoy.`
        : 'I could not find a matching movie. Try another actor, title or genre.';

      if (results.length && intent.intent === 'mood') {
        reply = 'Here are some films that may match your mood. Enjoy!';
      }

      if (results.length && intent.intent === 'similar') {
        reply = 'Here are more movies with similar genres or collections.';
      }

      if (intent.intent === 'trending') {
        reply = results.length
          ? 'These are among the most watched movies on NollyMovies over the past seven days.'
          : 'There is not enough recent viewing activity to rank trending movies yet.';
      }

      setMessages(old => [
        ...old,{
          type:'assistant',
          text:reply,
          results,
          engine,
          notice
        }
      ]);

      setPrevious(results);
      setContext(question);

    } finally {
      busy.current = false;
      setThinking(false);
    }
  }

  async function compare(e) {
    e.preventDefault();

    if (busy.current) return;

    const a = movies.find(m => String(m.id) === first);
    const b = movies.find(m => String(m.id) === second);

    if (!a || !b || a.id === b.id) {
      setError('Select two different movies.');
      return;
    }

    busy.current = true;
    setThinking(true);
    setError('');

    setMessages(old => [
      ...old,{
        type:'user',
        text:`Compare ${title(a)} and ${title(b)}`
      }
    ]);

    try {
      const stats = await call(
        `/assistant/stats?ids=${a.id},${b.id}`
      ).catch(() => []);

      setMessages(old => [
        ...old,{
          type:'assistant',
          text:'Here is a comparison using available catalogue data and recent website viewing statistics.',
          comparison:[a,b],
          stats
        }
      ]);
    } finally {
      busy.current = false;
      setThinking(false);
    }
  }

  function voice() {
    const Speech =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!Speech) {
      setError('Voice search is unavailable in your browser.');
      return;
    }

    const recognition = new Speech();

    recognition.lang = 'en-GB';

    recognition.onresult = e =>
      setQuery(e.results[0][0].transcript);

    recognition.onerror = () =>
      setError('Microphone access failed.');

    try {
      recognition.start();
    } catch {
      setError('Unable to start voice search.');
    }
  }

  function reset() {
    if (thinking) return;

    setMessages([]);
    setPrevious([]);
    setContext('');
    setQuery('');
    setError('');
    setFirst('');
    setSecond('');
  }

  const sorted = [...movies].sort(
    (a,b) => title(a).localeCompare(title(b))
  );

  const lastIndex = messages.reduce(
    (i,m,j) => m.type === 'user' ? j : i,-1
  );

  return (
    <div className="nolly-assistant">

      {open && (
        <section className="nolly-chat">

          <header className="nolly-chat-header">
            <strong>Chat with <span>Nolly AI</span></strong>

            <i className="nolly-online"/>

            <div className="nolly-modes">
              {modes.map(([id,icon,label]) => (
                <button
                  key={id}
                  title={label}
                  aria-label={label}
                  className={mode === id ? 'active' : ''}
                  disabled={thinking}
                  onClick={() => setMode(id)}
                >
                  {icon}
                </button>
              ))}
            </div>

            <button onClick={reset} title="New conversation">↻</button>
            <button onClick={() => setOpen(false)}>×</button>
          </header>

          <div className="nolly-chat-content" ref={content}>

            {!messages.length && (
              <div className="nolly-welcome">
                <h2>
                  {mode === 'mood'
                    ? 'How are you feeling?'
                    : mode === 'compare'
                      ? 'Compare movies'
                      : "What's up!"}
                </h2>

                <p>Your intelligent Nollywood movie companion. 🎬</p>
              </div>
            )}

            {mode === 'compare' ? (
              <form className="nolly-compare-form" onSubmit={compare}>
                {[['First movie',first,setFirst],
                  ['Second movie',second,setSecond]
                ].map(([label,value,set]) => (
                  <label key={label}>
                    {label}

                    <select
                      required
                      value={value}
                      onChange={e => set(e.target.value)}
                    >
                      <option value="">Select movie</option>

                      {sorted.map(m => (
                        <option key={m.id} value={m.id}>
                          {title(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}

                <button
                  className="nolly-primary"
                  disabled={thinking}
                >
                  Compare movies
                </button>
              </form>
            ) : !messages.length && (
              <div className="nolly-suggestions">
                {suggestions[mode].map(s => (
                  <button
                    key={s}
                    disabled={loading || thinking}
                    onClick={() => ask(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {loading && <p>Loading catalogue…</p>}

            {messages.map((msg,i) => (
              <div
                key={i}
                ref={i === lastIndex ? lastQuestion : null}
                className={'nolly-message '+msg.type}
              >
                <div className="nolly-bubble">
                  {msg.type === 'assistant' && (
                    <span className="nolly-star">✦ </span>
                  )}
                  {msg.text}
                </div>

                {msg.results?.map(m => (
                  <article className="nolly-result" key={m.id}>
                    <a href={`/?browse&movie=${m.id}`}>
                      {title(m)} {m.year ? `(${m.year})` : ''}
                    </a>

                    <small className="nolly-genre">
                      Movie · {m.genre}
                    </small>

                    {m.poster && (
                      <img
                        src={m.backdrop || m.poster}
                        loading="lazy"
                        alt=""
                      />
                    )}

                    <p>{synopsis(m)}</p>

                    <div className="nolly-actions">
                      <a href={`/?browse&movie=${m.id}`}>
                        ▶ Watch movie
                      </a>

                      <button onClick={() =>
                        ask(`More movies like ${title(m)}`,m)
                      }>
                        More like this
                      </button>
                    </div>
                  </article>
                ))}

                {msg.comparison && (
                  <div className="nolly-result">
                    <table className="nolly-table">
                      <thead>
                        <tr>
                          <th>Metric</th>
                          {msg.comparison.map(m => (
                            <th key={m.id}>{title(m)}</th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {[
                          ['Year','year'],
                          ['Genre','genre'],
                          ['Playback starts','starts'],
                          ['30-sec watches','watches']
                        ].map(([label,key]) => (
                          <tr key={key}>
                            <td>{label}</td>

                            {msg.comparison.map(m => {
                              const stats = msg.stats?.find(
                                s => Number(s.id) === Number(m.id)
                              );

                              return (
                                <td key={m.id}>
                                  {m[key] ?? stats?.[key] ?? 'Unavailable'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <small>
                      Viewing statistics: last seven days.
                      Box office and critic ratings unavailable.
                    </small>
                  </div>
                )}

                {msg.engine && (
                  <small className="nolly-engine">
                    {msg.engine === 'Nolly catalogue'
                      ? msg.engine
                      : `AI interpretation: ${msg.engine}`}
                  </small>
                )}

                {msg.notice && <small>{msg.notice}</small>}
              </div>
            ))}

            {thinking && (
              <div className="nolly-thinking">
                <i/><i/><i/> Finding movies…
              </div>
            )}

            {!!messages.length && !thinking && mode !== 'compare' && (
              <div className="nolly-followups">
                {[
                  'Show me more like this',
                  'What about Action movies?',
                  'I want something different',
                  'Compare movies'
                ].map(s => (
                  <button key={s} onClick={() => ask(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}

            {error && (
              <p className="nolly-error">{error}</p>
            )}

          </div>

          {mode !== 'compare' && (
            <form
              className="nolly-chat-input"
              onSubmit={e => {
                e.preventDefault();
                ask(query);
              }}
            >
              <input
                maxLength={600}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Type a message or use voice..."
              />

              <button type="button" onClick={voice}>🎙</button>

              <button disabled={!query.trim() || thinking}>
                ➜
              </button>
            </form>
          )}

          <div className="nolly-provider">
            {config.enabled ? (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={external}
                    onChange={e => setExternal(e.target.checked)}
                  />
                  Use {config.provider} AI
                </label>

                <small>
                  External AI requires sign-in and sends your
                  questions to the selected provider.
                  Do not enter personal information.
                </small>
              </>
            ) : (
              <small>
                Powered by the NollyMovies catalogue.
              </small>
            )}
          </div>
        </section>
      )}

      <button
        className="nolly-chat-launcher"
        aria-label="Movie assistant"
        onClick={() => setOpen(!open)}
      >
        {open ? '×' : '♧'}

        {!open && (
          <svg
            width="27"
            height="27"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <rect x="4" y="6" width="16" height="13" rx="4"/>
            <path d="M12 3v3M1 11v4m22-4v4M8 15h8M8 19l-2 3 6-3"/>
            <circle cx="9" cy="11" r="1"/>
            <circle cx="15" cy="11" r="1"/>
          </svg>
        )}
      </button>

    </div>
  );
}
