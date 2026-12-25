
import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';
import './assistant.css';

const CONSENT = 'nm-smart-chat';

const list = value => Array.isArray(value) ? value : [];

const normal = value => String(value || '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const title = m => String(
  m?.title || 'Untitled movie'
).split('|')[0].trim();

const number = value =>
  new Intl.NumberFormat('en').format(Number(value));

const compact = value =>
  new Intl.NumberFormat('en', {
    notation:'compact',
    maximumFractionDigits:1
  }).format(Number(value));

const genres = [
  ['Romance', /romance|romantic|love|date night/],
  ['Comedy', /comedy|funny|laugh|humou?r/],
  ['Drama', /drama|emotional|heartbreak/],
  ['Thriller', /thriller|suspense|mystery/],
  ['Action', /action|fight/],
  ['Family', /family|children/],
  ['Crime', /crime|detective/],
  ['Horror', /horror|scary/],
  ['Fantasy', /fantasy|magic/],
  ['Adventure', /adventure/]
];

const knownActors = [
  'Chidi Dike',
  'Ruth Kadiri',
  'Maurice Sam',
  'Bimbo Ademoye',
  'Omoni Oboli',
  'Sonia Uche',
  'Clinton Joshua',
  'Uche Montana',
  'Funke Akindele',
  'Timini Egbuson',
  'Destiny Etiko',
  'Frederick Leonard',
  'Mercy Johnson',
  'Ebube Obio',
  'Eronini Osinachim'
];

const suggestions = [
  '🎬 What should I watch tonight?',
  '🔥 What is trending?',
  '💕 Recommend a romantic movie',
  '😂 I need something funny',
  '⭐ Chidi Dike movies',
  '🍿 Surprise me'
];

const stop = new Set([
  'show','me','movie','movies','film','films',
  'the','a','an','with','from','for','and','of',
  'please','want','watch','can','you','find',
  'recommend','i','some','about','nollywood',
  'something','best','give','to'
]);

function synopsis(m) {
  const text = String(
    m.curated_synopsis || m.synopsis || ''
  )
    .replace(/https?:\S+|#\w+/g,'')
    .split('\n')
    .filter(line =>
      !/subscribe|copyright|follow us|instagram|facebook/i.test(line)
    )
    .join(' ')
    .replace(/\s+/g,' ')
    .trim();

  return text.length > 360
    ? text.slice(0,360).replace(/\s+\S*$/,'')+'…'
    : text;
}

function savedConsent() {
  try {
    return localStorage.getItem(CONSENT) || '';
  } catch {
    return '';
  }
}

function chooseMovies({
  question, movies, collections, trending,
  previous, preference, seen, reference
}) {
  const q = normal(question);

  const groups = new Map(
    collections.map(c => [String(c.id),c.name])
  );

  const popular = new Map(
    trending.map(t => [String(t.movie_id),t])
  );

  const watches = m =>
    Number(popular.get(String(m.id))?.watches || 0);

  const starts = m =>
    Number(popular.get(String(m.id))?.starts || 0);

  const ranking = (a,b) =>
    watches(b)-watches(a) ||
    starts(b)-starts(a) ||
    Number(b.id)-Number(a.id);

  const ranked = [...movies].sort(ranking);

  const actors = [...new Set([
    ...knownActors,
    ...movies.flatMap(m =>
      list(m.cast_members).map(p => p.name)
    )
  ].filter(Boolean))];

  let actor = actors.find(a =>
    q.includes(normal(a))
  ) || '';

  let genre = genres.find(
    ([,pattern]) => pattern.test(q)
  )?.[0] || '';

  const one = /\b(top\s*(1|one)|number one|just one|pick one|best one|single movie)\b/.test(q);

  const more = /^(show me more|more|another one|another movie|more movies|show me another)$/.test(q);

  const why = /^(why|why this movie|why this one|why that one|why do you recommend it)$/.test(q);

  const castQuestion =
    /who stars|who is in it|who acts|who are the actors|^cast$/.test(q);

  const plotQuestion =
    /what is it about|what s it about|tell me about it|storyline|^plot$/.test(q);

  const statsQuestion =
    /how popular|how many views|how many watches|view count/.test(q);

  const similar = Boolean(reference) ||
    /more like|similar/.test(q);

  const random = /surprise|random|something different/.test(q);

  const trend = /trending|most watched|popular/.test(q);

  const latest = /latest|recently added|new releases/.test(q);

  const broad = /tonight|recommend|what should i watch|suggest a movie/.test(q);

  const source = /official channel|production channel|channel only/.test(q)
    ? 'channel'
    : /starring|featuring/.test(q)
      ? 'cast'
      : 'all';

  if (
    one || more || why || castQuestion ||
    plotQuestion || statsQuestion ||
    /\b(her|his|their)\b/.test(q)
  ) {
    actor = actor || preference.actor || '';
    genre = genre || preference.genre || '';
  }

  if (
    (why || castQuestion || plotQuestion || statsQuestion) &&
    previous.length
  ) {
    return {
      items:[previous[0]],
      actor,
      genre,
      reason:'previous recommendation',
      type:castQuestion ? 'cast'
        : plotQuestion ? 'plot'
        : statsQuestion ? 'stats'
        : 'why'
    };
  }

  let pool = ranked;

  if (one && previous.length && !trend) {
    pool = [...previous].sort(ranking);

  } else if (random) {
    pool = [...movies]
      .filter(m => !seen.includes(String(m.id)));

    for (let i=pool.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]] = [pool[j],pool[i]];
    }

  } else if (similar) {
    const base = reference || previous[0];

    if (base) {
      pool = ranked.filter(m =>
        m.id !== base.id && (
          normal(m.genre) === normal(base.genre) ||
          (
            m.channel_id &&
            m.channel_id === base.channel_id
          )
        )
      );
    }

  } else if (actor) {
    const name = normal(actor);

    pool = ranked.filter(m => {

      const cast = normal(
        list(m.cast_members)
          .map(p => p.name).join(' ')
      );

      const channel = normal(m.channel_name);

      const collection = normal(
        list(m.collection_ids)
          .map(id => groups.get(String(id)))
          .join(' ')
      );

      if (source === 'channel') {
        return channel.includes(name);
      }

      if (source === 'cast') {
        return cast.includes(name);
      }

      return [
        cast,
        channel,
        collection,
        normal(m.title),
        normal(m.synopsis)
      ].some(v => v.includes(name)) ||
      (
        name === 'chidi dike' &&
        m.is_chidi_dike
      );
    });

  } else if (
    !genre && !trend && !latest &&
    !broad && !one && !more
  ) {
    const terms = q.split(' ')
      .filter(w => w.length > 1 && !stop.has(w));

    pool = ranked.filter(m => {
      const text = normal([
        m.title,
        m.channel_name,
        m.genre,
        m.synopsis,
        ...list(m.cast_members).map(p => p.name),
        ...list(m.collection_ids)
          .map(id => groups.get(String(id)))
      ].join(' '));

      return terms.length > 0 &&
        terms.every(w => text.includes(w));
    });
  }

  let approximate = false;

  if (genre && !one && !similar && !random) {

    const pattern = genres.find(
      ([name]) => name === genre
    )?.[1];

    const exact = pool.filter(m =>
      pattern?.test(normal(m.genre))
    );

    if (exact.length) {
      pool = exact;

    } else {
      const possible = pool.filter(m =>
        pattern?.test(normal([
          m.title,
          m.curated_synopsis,
          m.synopsis
        ].join(' ')))
      );

      pool = possible;
      approximate = true;
    }
  }

  if (trend) {
    pool = pool.filter(m =>
      watches(m) > 0 || starts(m) > 0
    );
  }

  if (latest) {
    pool = [...pool].sort((a,b) =>
      Number(b.id)-Number(a.id)
    );
  }

  if (more) {
    pool = pool.filter(m =>
      !seen.includes(String(m.id))
    );
  }

  const count = one ? 1 : 3;

  return {
    items:pool.slice(0,count),
    actor,
    genre,
    approximate,
    type:one ? 'top'
      : random ? 'random'
      : trend ? 'trending'
      : latest ? 'latest'
      : 'search',
    reason:one ? 'top pick from matching candidates'
      : approximate ? 'possible theme match'
      : trend ? 'recent website viewing activity'
      : latest ? 'recently added catalogue entries'
      : actor ? 'actor or channel match'
      : genre ? 'genre match'
      : 'catalogue recommendation'
  };
}

function localReply(result, stats, question) {
  const movie = result.items[0];

  if (!movie) {
    return result.genre
      ? `I couldn't find a confirmed ${result.genre.toLowerCase()} match right now. Some movies may not have complete genre information. Would you like to try an actor or another category?`
      : 'I haven’t found a matching film yet. Tell me an actor, a scene you remember or the type of story you enjoy.';
  }

  const metric = stats.find(
    s => Number(s.id) === Number(movie.id)
  );

  if (result.type === 'cast') {
    const names = list(movie.cast_members)
      .map(p => p.name).filter(Boolean);

    return names.length
      ? `${title(movie)} has ${names.join(', ')} listed in its cast.`
      : `The complete cast of ${title(movie)} has not been verified in our catalogue yet.`;
  }

  if (result.type === 'plot') {
    return synopsis(movie) ||
      `We haven't added a detailed synopsis for ${title(movie)} yet.`;
  }

  if (result.type === 'stats') {
    return `Here's the viewing information available for ${title(movie)}. I've kept our website activity separate from its YouTube popularity.`;
  }

  if (result.type === 'top' || result.type === 'why') {
    const reason = metric?.watches > 0
      ? `It recorded ${number(metric.watches)} qualified watches on NollyMovies over the past seven days.`
      : 'Our recent viewing data is limited, so this is a catalogue-based recommendation rather than a verified popularity ranking.';

    return `My pick is ${title(movie)}. ${reason} ${
      result.genre
        ? `It is one of the candidates matching your interest in ${result.genre.toLowerCase()}.`
        : ''
    }`;
  }

  if (result.approximate) {
    return `I found a few films whose descriptions suggest ${result.genre.toLowerCase()} themes. Their genre labels aren't confirmed, but they may be worth exploring.`;
  }

  if (result.actor) {
    return `Great choice! Here are ${result.items.length} films associated with ${result.actor} in our catalogue. Check the individual cast and channel information below.`;
  }

  if (result.type === 'trending') {
    return 'These are among the films receiving recent playback activity on NollyMovies. Want me to narrow them down to one?';
  }

  if (result.genre) {
    return `You're in the mood for ${result.genre.toLowerCase()}! I've found some options for you. Which one catches your interest?`;
  }

  return `I've picked ${result.items.length} films for you. I can also explain my top choice, compare them or help you find something different.`;
}

function MovieResult({movie,stats,onAsk,busy}) {

  const metric = stats.find(
    s => Number(s.id) === Number(movie.id)
  );

  return (
    <article className="nolly-result">

      <a href={`/?browse&movie=${movie.id}`}>
        {title(movie)}
        {movie.year ? ` (${movie.year})` : ''}
      </a>

      {(movie.backdrop || movie.poster) && (
        <img
          src={movie.backdrop || movie.poster}
          alt={title(movie)}
          loading="lazy"
        />
      )}

      <small className="nolly-genre">
        {movie.genre || 'Nollywood'}
      </small>

      {!!movie.channel_name && (
        <small>{movie.channel_name}</small>
      )}

      {metric && (
        <div style={{
          padding:10,
          background:'#141e2e',
          borderRadius:8,
          fontSize:12
        }}>
          <strong>NollyMovies · Last 7 days</strong>
          <p>
            {number(metric.starts)} playback starts
            {' · '}
            {number(metric.watches)} qualified watches
          </p>
        </div>
      )}

      {movie.youtube_views != null && (
        <small style={{color:'#ffbc32'}}>
          ▶ {compact(movie.youtube_views)} YouTube views
        </small>
      )}

      {synopsis(movie) && <p>{synopsis(movie)}</p>}

      {!!list(movie.cast_members).length && (
        <small>
          Cast: {list(movie.cast_members)
            .map(p => p.name).join(', ')}
        </small>
      )}

      <div className="nolly-actions">

        <a href={`/?browse&movie=${movie.id}`}>
          ▶ Watch movie
        </a>

        <button
          disabled={busy}
          onClick={() => onAsk(
            `More like ${title(movie)}`,movie
          )}
        >
          More like this
        </button>

      </div>
    </article>
  );
}

export default function MovieAssistant() {

  const [open,setOpen] = useState(false);
  const [settings,setSettings] = useState(false);
  const [consent,setConsent] = useState(savedConsent);
  const [config,setConfig] = useState({enabled:false});

  const [movies,setMovies] = useState([]);
  const [collections,setCollections] = useState([]);
  const [trending,setTrending] = useState([]);

  const [query,setQuery] = useState('');
  const [messages,setMessages] = useState([]);
  const [loading,setLoading] = useState(false);
  const [thinking,setThinking] = useState(false);
  const [error,setError] = useState('');

  const [compareMode,setCompareMode] = useState(false);
  const [first,setFirst] = useState('');
  const [second,setSecond] = useState('');

  const busy = useRef(false);
  const previous = useRef([]);
  const seen = useRef([]);
  const preference = useRef({actor:'',genre:''});
  const history = useRef([]);
  const scroll = useRef(null);

  useEffect(() => {
    if (!open) return;

    let active = true;

    setLoading(true);
    setError('');

    Promise.all([
      call('/movies'),
      call('/collections').catch(() => []),
      call('/trending').catch(() => []),
      call('/catalogue-meta').catch(() => ({movies:{}})),
      call('/assistant/config').catch(() => ({enabled:false}))
    ]).then(([m,c,t,meta,conf]) => {

      if (!active) return;

      setMovies(list(m).map(movie => ({
        ...movie,
        ...(meta.movies?.[movie.id] || {})
      })));

      setCollections(list(c));
      setTrending(list(t));
      setConfig(conf);

    }).catch(() => {
      if (active) {
        setError('Could not load movies. Reopen the chat to retry.');
      }
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };

  },[open]);

  useEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop =
        scroll.current.scrollHeight;
    }
  },[messages,thinking]);

  function changeConsent(value) {
    setConsent(value);

    try {
      localStorage.setItem(CONSENT,value);
    } catch {}

    setSettings(false);
  }

  function reply(text,items=[],stats=[],followups=[]) {
    setMessages(old => [
      ...old,
      {
        type:'assistant',
        text,
        items,
        stats,
        followups
      }
    ]);
  }

  async function ask(value,reference=null) {
    const question = String(value || '')
      .trim().slice(0,600);

    if (!question || busy.current || loading) return;

    const q = normal(question);

    setQuery('');
    setError('');

    setMessages(old => [
      ...old,{type:'user',text:question}
    ]);

    if (/^(hi|hello|hey|good morning|good evening|how are you)$/.test(q)) {
      reply(
        'Hey! 👋 What are we watching today? A little romance, something hilarious or an emotional Nollywood drama?',
        [],[],
        ['Romance','Comedy','Chidi Dike movies']
      );
      return;
    }

    if (/^(thanks|thank you|great|cool|nice|okay)$/.test(q)) {
      reply(
        'Anytime! 😊 Let me know when you need another movie.',
        [],[],
        ['Surprise me','Show me more']
      );
      return;
    }

    if (/\bcompare\b/.test(q)) {
      setCompareMode(true);
      reply('Choose two films and I’ll compare their available information.');
      return;
    }

    busy.current = true;
    setThinking(true);

    try {
      const result = chooseMovies({
        question,
        movies,
        collections,
        trending,
        previous:previous.current,
        preference:preference.current,
        seen:seen.current,
        reference
      });

      const items = result.items;

      const stats = items.length
        ? await call(
            '/assistant/stats?ids='+
            items.map(m => m.id).join(',')
          ).catch(() => [])
        : [];

      let text = localReply(
        result,list(stats),question
      );

      const factual = [
        'cast','plot','stats','top','why'
      ].includes(result.type);

      if (
        config.enabled &&
        consent === 'yes' &&
        localStorage.getItem('token') &&
        !factual
      ) {
        try {
          const answer = await call(
            '/assistant/chat',
            'POST',
            {
              message:question,
              history:history.current.slice(-5),
              movieIds:items.map(m => m.id),
              selectionReason:result.reason,
              externalConsent:true
            }
          );

          if (answer.reply?.trim()) {
            text = answer.reply;
          }

        } catch {
          // The local assistant remains available.
        }
      }

      const followups = items.length
        ? [
            'What is your top 1 and why?',
            'Who stars in it?',
            'How popular is it?',
            'Show me more',
            'Surprise me'
          ]
        : [
            'Latest movies',
            'Chidi Dike movies',
            'Surprise me'
          ];

      reply(text,items,list(stats),followups);

      if (items.length) {
        previous.current = items;

        seen.current = [...new Set([
          ...seen.current,
          ...items.map(m => String(m.id))
        ])];
      }

      preference.current = {
        actor:result.actor || '',
        genre:result.genre || ''
      };

      history.current = [
        ...history.current,question
      ].slice(-5);

    } catch {
      reply('Something interrupted my search. Try asking me again.');

    } finally {
      busy.current = false;
      setThinking(false);
    }
  }

  async function compare(e) {
    e.preventDefault();

    const a = movies.find(m => String(m.id) === first);
    const b = movies.find(m => String(m.id) === second);

    if (!a || !b || a.id === b.id || busy.current) {
      setError('Select two different movies.');
      return;
    }

    busy.current = true;
    setThinking(true);
    setError('');

    try {
      const stats = await call(
        `/assistant/stats?ids=${a.id},${b.id}`
      ).catch(() => []);

      setMessages(old => [
        ...old,
        {
          type:'assistant',
          text:'Here is a side-by-side comparison using the available catalogue and viewing information.',
          comparison:[a,b],
          stats:list(stats)
        }
      ]);

      setCompareMode(false);

    } finally {
      busy.current = false;
      setThinking(false);
    }
  }

  function reset() {
    if (busy.current) return;

    setMessages([]);
    setQuery('');
    setError('');
    setCompareMode(false);

    previous.current = [];
    seen.current = [];
    history.current = [];
    preference.current = {actor:'',genre:''};
  }

  function voice() {
    const Speech =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!Speech) {
      setError('Voice search is unavailable in this browser.');
      return;
    }

    const recognition = new Speech();

    recognition.lang = 'en-GB';

    recognition.onresult = e =>
      setQuery(e.results[0][0].transcript);

    recognition.onerror = () =>
      setError('Microphone access unavailable.');

    try {
      recognition.start();
    } catch {
      setError('Unable to start voice search.');
    }
  }

  return (
    <div className="nolly-assistant">

      {open && (
        <section className="nolly-chat">

          <header className="nolly-chat-header">

            <strong>Chat with <span>Nolly AI</span></strong>

            <i className="nolly-online"/>

            <button
              title="Compare movies"
              onClick={() => setCompareMode(!compareMode)}
            >
              📊
            </button>

            <button
              title="Chat settings"
              onClick={() => setSettings(!settings)}
            >
              ⚙
            </button>

            <button
              title="New conversation"
              onClick={reset}
            >
              ↻
            </button>

            <button
              aria-label="Close chat"
              onClick={() => setOpen(false)}
            >
              ×
            </button>

          </header>

          {settings && (
            <div className="nolly-result" style={{margin:10}}>

              <strong>Enhanced conversation</strong>

              <p>
                Enable smarter conversations. Your questions
                and recent chat context may be processed by
                our AI service. Avoid entering personal information.
              </p>

              {!localStorage.getItem('token') && (
                <small>
                  Sign in to use enhanced conversation.
                </small>
              )}

              <div className="nolly-actions">

                <button onClick={() => changeConsent('yes')}>
                  Enable
                </button>

                <button onClick={() => changeConsent('no')}>
                  Standard chat
                </button>

              </div>

              <a href="/?page=policy">Privacy information</a>

            </div>
          )}

          <div className="nolly-chat-content" ref={scroll}>

            {!messages.length && (
              <>
                <div className="nolly-welcome">
                  <h2>What's up!</h2>

                  <p>
                    I'm Nolly AI, your personal Nollywood
                    movie companion. 🎬
                  </p>
                </div>

                <div className="nolly-suggestions">
                  {suggestions.map(s => (
                    <button
                      key={s}
                      disabled={loading || thinking}
                      onClick={() => ask(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {config.enabled &&
                  !consent &&
                  !!localStorage.getItem('token') && (
                  <div className="nolly-result">
                    <strong>Want a smarter conversation?</strong>
                    <button
                      className="nolly-primary"
                      onClick={() => setSettings(true)}
                    >
                      Enable enhanced chat
                    </button>
                  </div>
                )}
              </>
            )}

            {compareMode && (
              <form
                className="nolly-compare-form"
                onSubmit={compare}
              >
                {[
                  ['First movie',first,setFirst],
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

                      {movies.map(m => (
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
                  Compare
                </button>
              </form>
            )}

            {loading && <p>Getting your movies ready…</p>}

            {messages.map((m,i) => (
              <div
                key={i}
                className={'nolly-message '+m.type}
              >

                <div
                  className="nolly-bubble"
                  style={{whiteSpace:'pre-wrap'}}
                >
                  {m.type === 'assistant' && (
                    <span className="nolly-star">✦ </span>
                  )}

                  {m.text}
                </div>

                {list(m.items).map(movie => (
                  <MovieResult
                    key={movie.id}
                    movie={movie}
                    stats={list(m.stats)}
                    onAsk={ask}
                    busy={thinking}
                  />
                ))}

                {m.comparison && (
                  <div className="nolly-result">

                    <table className="nolly-table">
                      <thead>
                        <tr>
                          <th>Metric</th>
                          {m.comparison.map(movie => (
                            <th key={movie.id}>
                              {title(movie)}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {[
                          ['Year','year'],
                          ['Genre','genre'],
                          ['YouTube views','youtube_views'],
                          ['Site starts (7d)','starts'],
                          ['Site watches (7d)','watches']
                        ].map(([label,key]) => (
                          <tr key={key}>
                            <td>{label}</td>

                            {m.comparison.map(movie => {

                              const stats = list(m.stats)
                                .find(s =>
                                  Number(s.id) === Number(movie.id)
                                );

                              const value =
                                movie[key] ?? stats?.[key];

                              return (
                                <td key={movie.id}>
                                  {value == null
                                    ? 'Unavailable'
                                    : value}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>

                  </div>
                )}

                {i === messages.length-1 &&
                  !thinking &&
                  !!m.followups?.length && (
                  <div
                    className="nolly-followups"
                    style={{marginTop:12}}
                  >

                    {m.followups.map(text => (
                      <button
                        key={text}
                        onClick={() => ask(text)}
                      >
                        {text}
                      </button>
                    ))}

                  </div>
                )}

              </div>
            ))}

            {thinking && (
              <div className="nolly-thinking">
                <i/><i/><i/> Thinking of a good movie for you…
              </div>
            )}

            {error && (
              <p className="nolly-error">{error}</p>
            )}

          </div>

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
              placeholder="Ask me anything about Nollywood..."
            />

            <button
              type="button"
              title="Voice search"
              onClick={voice}
            >
              🎙
            </button>

            <button
              aria-label="Send"
              disabled={!query.trim() || thinking || loading}
            >
              ➜
            </button>

          </form>

          <div
            className="nolly-provider"
            style={{textAlign:'center'}}
          >
            Nolly AI · Your movie companion
          </div>

        </section>
      )}

      <button
        className="nolly-chat-launcher"
        aria-label="Movie assistant"
        onClick={() => setOpen(!open)}
      >
        {open ? '×' : (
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
