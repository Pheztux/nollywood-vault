
import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';
import './assistant.css';

const CONSENT_KEY = 'nm-smart-chat';

const suggestions = [
  '🎬 What should I watch tonight?',
  '🔥 What is trending right now?',
  '💕 Best movies for date night',
  '😂 I need something funny',
  '⭐ Show me Chidi Dike movies',
  '🍿 Surprise me'
];

const actors = [
  'Chidi Dike',
  'Ruth Kadiri',
  'Maurice Sam',
  'Omoni Oboli',
  'Uchenna Mbunabo',
  'Bimbo Ademoye',
  'Nadia Buari',
  'Sonia Uche',
  'Eronini Osinachim',
  'Clinton Joshua',
  'Daniel Etim Effiong',
  'Bolanle Ninalowo',
  'Frederick Leonard',
  'Destiny Etiko',
  'Ebube Obio',
  'Regina Daniels',
  'Mercy Johnson',
  'Funke Akindele',
  'Timini Egbuson'
];

const genreMap = [
  ['Romance', /romance|romantic|date night|love stor/],
  ['Comedy', /funny|comedy|laugh|hilarious/],
  ['Drama', /drama|emotional|sad|heartbreak/],
  ['Thriller', /thriller|suspense|mystery/],
  ['Action', /action|fight/],
  ['Family', /family|children/],
  ['Horror', /horror|scary/],
  ['Crime', /crime|detective/],
  ['Fantasy', /fantasy|magic/],
  ['Adventure', /adventure/]
];

const stopWords = new Set([
  'show','me','movie','movies','film','films',
  'a','an','the','of','to','for','with','what',
  'should','watch','some','find','please',
  'about','want','like','give','best','something',
  'i','now','and','from','her','his','their',
  'more','can','you','recommend','nollywood',
  'latest','new','tonight','starring','channel'
]);

const normal = value => String(value || '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const array = value =>
  Array.isArray(value) ? value : [];

const title = movie =>
  String(movie.title || 'Untitled movie')
    .split('|')[0].trim();

const words = value => normal(value)
  .split(' ')
  .filter(w => w.length > 1 && !stopWords.has(w));

function getConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY) === 'yes';
  } catch {
    return false;
  }
}

function synopsis(movie) {
  const description = String(
    movie.curated_synopsis || movie.synopsis || ''
  )
    .replace(/https?:\S+|#\w+/g, '')
    .split('\n')
    .filter(line =>
      !/subscribe|copyright|follow us|instagram|facebook/i.test(line)
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return description.length > 320
    ? description.slice(0, 320)
        .replace(/\s+\S*$/, '') + '…'
    : description || 'Discover this movie on NollyMovies.';
}

function compact(value) {
  return new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 1
  }).format(Number(value));
}

function shuffle(items) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function localIntent(question, names, previous) {
  const q = normal(question);

  const actor = names.find(name =>
    q.includes(normal(name))
  ) || (
    /\b(her|his|their)\b/.test(q)
      ? previous?.actor || ''
      : ''
  );

  const genres = genreMap
    .filter(([, pattern]) => pattern.test(q))
    .map(([genre]) => genre);

  let intent = 'search';

  if (/surprise|random|something different/.test(q)) {
    intent = 'random';
  } else if (/more like|similar/.test(q)) {
    intent = 'similar';
  } else if (
    /^(more|show me more|another one|more movies)$/.test(q)
  ) {
    intent = 'more';
  } else if (/trending|popular/.test(q)) {
    intent = 'trending';
  } else if (
    /latest|new releases|recent movies/.test(q)
  ) {
    intent = 'latest';
  } else if (genres.length) {
    intent = 'mood';
  } else if (
    /tonight|recommend|what should i watch/.test(q)
  ) {
    intent = 'recommend';
  }

  return {
    intent,
    actor,
    genres,

    source: /official channel|production channel|channel only/.test(q)
      ? 'channel'
      : /starring|featuring/.test(q)
        ? 'cast'
        : 'all',

    keywords: actor
      ? words(actor)
      : intent === 'search'
        ? words(q)
        : []
  };
}

function searchMovies(
  movies,
  trending,
  collections,
  intent,
  previousResults,
  reference,
  excluded
) {
  const rank = new Map(
    trending.map((item, index) => [
      String(item.movie_id),
      trending.length - index
    ])
  );

  const popularity = movie =>
    rank.get(String(movie.id)) || 0;

  const collectionNames = new Map(
    collections.map(c => [String(c.id), c.name])
  );

  const available = movies.filter(m =>
    !excluded.includes(String(m.id))
  );

  const ranked = [...available].sort((a, b) =>
    popularity(b) - popularity(a)
  );

  if (intent.intent === 'random') {
    return shuffle(available).slice(0, 5);
  }

  if (
    intent.intent === 'trending' &&
    !intent.actor &&
    !intent.genres.length
  ) {
    return ranked.filter(m => popularity(m)).slice(0, 5);
  }

  if (
    intent.intent === 'latest' &&
    !intent.actor &&
    !intent.genres.length
  ) {
    return [...available]
      .sort((a, b) => Number(b.id) - Number(a.id))
      .slice(0, 5);
  }

  if (
    intent.intent === 'recommend' &&
    !intent.actor &&
    !intent.genres.length &&
    !intent.keywords.length
  ) {
    const picked = [];
    const usedGenres = new Set();

    for (const movie of ranked) {
      if (!usedGenres.has(movie.genre)) {
        picked.push(movie);
        usedGenres.add(movie.genre);
      }

      if (picked.length === 5) break;
    }

    for (const movie of ranked) {
      if (picked.length === 5) break;

      if (!picked.some(m => m.id === movie.id)) {
        picked.push(movie);
      }
    }

    return picked;
  }

  const related = reference
    ? [reference]
    : previousResults;

  const wantedGenres = intent.intent === 'similar'
    ? related.map(m => m.genre)
    : intent.genres;

  const keywords = array(intent.keywords).flatMap(words);

  return available.map(movie => {
    const cast = normal(
      array(movie.cast_members)
        .map(p => p.name)
        .join(' ')
    );

    const groups = normal(
      array(movie.collection_ids)
        .map(id => collectionNames.get(String(id)))
        .join(' ')
    );

    const channel = normal(
      movie.channel_name || movie.channel
    );

    const movieTitle = normal(movie.title);

    const description = normal(
      [
        movie.synopsis,
        movie.curated_synopsis,
        movie.seo_keywords,
        movie.tags
      ].flat().join(' ')
    );

    const person = normal(intent.actor);

    let score = 0;

    if (person) {
      const channelMatch = channel.includes(person);
      const castMatch = cast.includes(person);

      if (
        intent.source === 'channel' &&
        !channelMatch
      ) return { movie, score: 0 };

      if (
        intent.source === 'cast' &&
        !castMatch
      ) return { movie, score: 0 };

      if (castMatch) score += 60;
      if (channelMatch) score += 45;
      if (groups.includes(person)) score += 50;
      if (movieTitle.includes(person)) score += 35;
      if (description.includes(person)) score += 20;

      if (
        person === 'chidi dike' &&
        movie.is_chidi_dike
      ) score += 60;

      if (!score) return { movie, score: 0 };

    } else if (keywords.length) {
      const combined = [
        cast, groups, channel,
        movieTitle, description
      ].join(' ');

      if (!keywords.every(word =>
        combined.includes(word)
      )) {
        return { movie, score: 0 };
      }

      for (const word of keywords) {
        if (movieTitle.includes(word)) score += 20;
        if (cast.includes(word)) score += 25;
        if (groups.includes(word)) score += 18;
        if (channel.includes(word)) score += 12;
        if (description.includes(word)) score += 5;
      }
    }

    if (wantedGenres.length) {
      const genreMatches = wantedGenres.some(g =>
        normal(g) === normal(movie.genre)
      );

      if (!genreMatches && intent.intent !== 'similar') {
        return { movie, score: 0 };
      }

      if (genreMatches) score += 30;
    }

    if (intent.intent === 'similar') {
      if (related.some(m => m.id === movie.id)) {
        return { movie, score: 0 };
      }

      for (const other of related) {
        if (
          movie.channel_id &&
          movie.channel_id === other.channel_id
        ) score += 10;

        score += array(movie.collection_ids)
          .filter(id =>
            array(other.collection_ids)
              .map(String)
              .includes(String(id))
          ).length * 15;
      }
    }

    return { movie, score };
  })
    .filter(item => item.score > 0)
    .sort((a, b) =>
      b.score - a.score ||
      (
        intent.intent === 'latest'
          ? Number(b.movie.id) - Number(a.movie.id)
          : popularity(b.movie) - popularity(a.movie)
      )
    )
    .slice(0, 5)
    .map(item => item.movie);
}

export default function MovieAssistant() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('search');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [movies, setMovies] = useState([]);
  const [collections, setCollections] = useState([]);
  const [trending, setTrending] = useState([]);

  const [config, setConfig] = useState({
    enabled: false
  });

  const [smart, setSmart] = useState(getConsent);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');

  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');

  const [signedIn, setSignedIn] = useState(false);

  const busy = useRef(false);
  const lastIntent = useRef(null);
  const previousResults = useRef([]);
  const seen = useRef([]);
  const context = useRef('');
  const content = useRef(null);
  const lastQuestion = useRef(null);

  async function load() {
    setLoading(true);
    setError('');

    setSignedIn(Boolean(
      localStorage.getItem('token')
    ));

    try {
      const [m, c, t, settings] = await Promise.all([
        call('/movies'),
        call('/collections').catch(() => []),
        call('/trending').catch(() => []),
        call('/assistant/config').catch(() => ({
          enabled: false
        }))
      ]);

      if (!Array.isArray(m)) {
        throw new Error('Catalogue unavailable');
      }

      setMovies(m);
      setCollections(array(c));
      setTrending(array(t));
      setConfig(settings);
      setLoading(false);

      call('/catalogue-meta')
        .then(data => {
          setMovies(old => old.map(movie => ({
            ...movie,
            ...(data.movies?.[movie.id] || {})
          })));
        })
        .catch(() => {});

    } catch {
      setError('Unable to load movies. Please try again.');
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) load();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const timer = setInterval(() => {
      setSignedIn(Boolean(
        localStorage.getItem('token')
      ));
    }, 1000);

    return () => clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (!content.current) return;

    if (thinking) {
      content.current.scrollTop =
        content.current.scrollHeight;
    } else if (lastQuestion.current) {
      content.current.scrollTop +=
        lastQuestion.current.getBoundingClientRect().top -
        content.current.getBoundingClientRect().top - 10;
    }
  }, [messages, thinking]);

  function changeSmart(value) {
    setSmart(value);

    try {
      localStorage.setItem(
        CONSENT_KEY,
        value ? 'yes' : 'no'
      );
    } catch {}
  }

  function reply(text, results = [], followups = []) {
    setMessages(old => [
      ...old,
      {
        type: 'assistant',
        text,
        results,
        followups
      }
    ]);
  }

  async function ask(value, reference = null) {
    const question = String(value || '')
      .trim().slice(0, 600);

    if (!question || busy.current || loading) return;

    const q = normal(question);

    setQuery('');
    setError('');

    setMessages(old => [
      ...old,
      { type: 'user', text: question }
    ]);

    if (/^(hi|hello|hey|howdy|good morning|good evening|good afternoon|how are you)$/.test(q)) {
      reply(
        'Hey there! 👋 I’m delighted you stopped by. Tell me what kind of Nollywood movie you are in the mood for today!',
        [],
        [
          'Romantic movies',
          'Something funny',
          'Chidi Dike movies',
          'What is trending?'
        ]
      );

      return;
    }

    if (/^(thanks|thank you|nice|great|cool|okay|ok)$/.test(q)) {
      reply(
        'You’re very welcome! 😊 Ready for another great movie?',
        [],
        ['Surprise me', 'Show me more']
      );

      return;
    }

    if (/^who are you$|what can you do|^help$/.test(q)) {
      reply(
        'I’m Nolly AI, your Nollywood movie companion! I can recommend films, find actors and channels, match your mood and compare movies in our catalogue.',
        [],
        ['Recommend a movie', 'Compare movies']
      );

      return;
    }

    if (/\bcompare\b/.test(q)) {
      setMode('compare');

      reply(
        'Let’s compare! 📊 Choose two movies and I will show you how they differ using the information available on NollyMovies.'
      );

      return;
    }

    if (!movies.length) {
      reply(
        'Our movie catalogue is currently unavailable. Please try again shortly.'
      );

      return;
    }

    busy.current = true;
    setThinking(true);

    try {
      const names = [...new Set([
        ...actors,
        ...movies.flatMap(m =>
          array(m.cast_members)
            .map(p => p.name)
            .filter(Boolean)
        )
      ])].sort((a, b) => b.length - a.length);

      let intent = localIntent(
        question,
        names,
        lastIntent.current
      );

      if (reference) {
        intent = {
          intent: 'similar',
          actor: '',
          source: 'all',
          genres: [reference.genre],
          keywords: []
        };
      }

      const more = intent.intent === 'more';

      if (more) {
        intent = lastIntent.current || {
          intent: 'recommend',
          actor: '',
          source: 'all',
          genres: [],
          keywords: []
        };
      }

      if (
        smart &&
        config.enabled &&
        localStorage.getItem('token') &&
        !reference &&
        !more &&
        !intent.actor
      ) {
        try {
          const ai = await call(
            '/assistant/interpret',
            'POST',
            {
              message: question,
              context: context.current,
              externalConsent: true
            }
          );

          intent = {
            ...intent,
            intent: ai.intent || intent.intent,

            genres: array(ai.genres).length
              ? ai.genres
              : intent.genres,

            keywords: array(ai.keywords).length
              ? ai.keywords
              : intent.keywords
          };

        } catch {
          // Keep catalogue search available when
          // the AI service or quota is unavailable.
        }
      }

      const excluded = more
        ? seen.current
        : intent.intent === 'random'
          ? previousResults.current.map(m => String(m.id))
          : [];

      const results = searchMovies(
        movies,
        trending,
        collections,
        intent,
        previousResults.current,
        reference,
        excluded
      );

      let text = '';
      let followups = [];

      if (!results.length) {
        if (more) {
          text = 'You’ve reached the end of my matching recommendations. How about exploring another genre or actor?';
        } else if (intent.actor) {
          text = `I couldn't find a confirmed match for ${intent.actor} in that selection yet. Would you like to broaden the search or discover something similar?`;
        } else if (intent.intent === 'trending') {
          text = 'There is not enough recent viewing activity to rank trending movies yet. How about some recently added films instead?';
        } else {
          text = `I haven't found an exact match for "${question}" in our catalogue yet. Tell me a little more about the movie, such as an actor, title or genre.`;
        }

        followups = [
          'Latest movies',
          'Romantic movies',
          'Surprise me'
        ];

        if (intent.actor) {
          followups.unshift(
            `Show me ${intent.actor} movies`
          );
        }

      } else if (intent.actor) {
        text = intent.source === 'channel'
          ? `Great choice! 🎬 Here are ${results.length} movies from channels matching ${intent.actor}.`
          : intent.source === 'cast'
            ? `Here are ${results.length} films with ${intent.actor} listed in the cast. Enjoy!`
            : `Excellent choice! ✨ I found ${results.length} movies connected to ${intent.actor} through our cast, collections, titles or channel information.`;

        followups = [
          'Show me more',
          'Her or his official channel',
          `Movies starring ${intent.actor}`,
          'Surprise me'
        ];

      } else if (intent.intent === 'trending') {
        text = '🔥 Looking for something popular? These movies are trending among our viewers.';

        followups = [
          'Show me more',
          'Latest movies',
          'Something funny'
        ];

      } else if (intent.intent === 'latest') {
        text = '🎬 Here are some of the most recently added movies on NollyMovies.';

        followups = ['Show me more', 'Surprise me'];

      } else if (intent.intent === 'similar') {
        text = 'Loved that movie? I found some other films with similar genres, channels or collections.';

        followups = [
          'Show me more',
          'Something different'
        ];

      } else if (intent.intent === 'random') {
        text = '🍿 Time for a little surprise! Here are some movies you might not have discovered yet.';

        followups = [
          'Surprise me again',
          'Something romantic',
          'Something funny'
        ];

      } else if (intent.genres.length) {
        text = `Sounds like you're in the mood for ${intent.genres.join(' or ').toLowerCase()}! I've picked these movies to match.`;

        followups = [
          'Show me more',
          'What about comedy?',
          'Something different'
        ];

      } else {
        text = `I've found ${results.length} movies for you! Take a look and tell me which one catches your interest. 🎬`;

        followups = [
          'Show me more',
          'Compare movies',
          'Surprise me'
        ];
      }

      reply(text, results, followups);

      lastIntent.current = intent;

      previousResults.current = results;

      seen.current = more
        ? [
            ...seen.current,
            ...results.map(m => String(m.id))
          ]
        : results.map(m => String(m.id));

      context.current = question;

    } catch {
      reply(
        'Something interrupted my search. Please try asking me again.'
      );

    } finally {
      busy.current = false;
      setThinking(false);
    }
  }

  async function compare(event) {
    event.preventDefault();

    if (busy.current) return;

    const a = movies.find(m =>
      String(m.id) === first
    );

    const b = movies.find(m =>
      String(m.id) === second
    );

    if (!a || !b || a.id === b.id) {
      setError('Please select two different movies.');
      return;
    }

    busy.current = true;
    setThinking(true);
    setError('');

    setMessages(old => [
      ...old,
      {
        type: 'user',
        text: `Compare ${title(a)} and ${title(b)}`
      }
    ]);

    try {
      const stats = await call(
        `/assistant/stats?ids=${a.id},${b.id}`
      ).catch(() => []);

      setMessages(old => [
        ...old,
        {
          type: 'assistant',
          text: 'Great picks! Here is how these two movies compare.',
          comparison: [a, b],
          stats: array(stats)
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
      setError(
        'Voice search is unavailable in this browser.'
      );
      return;
    }

    const recognition = new Speech();

    recognition.lang = 'en-GB';

    recognition.onresult = event => {
      setQuery(event.results[0][0].transcript);
    };

    recognition.onerror = () => {
      setError('Unable to access your microphone.');
    };

    try {
      recognition.start();
    } catch {
      setError('Unable to start voice search.');
    }
  }

  function reset() {
    if (busy.current) return;

    setMessages([]);
    setQuery('');
    setError('');
    setFirst('');
    setSecond('');
    setMode('search');

    lastIntent.current = null;
    previousResults.current = [];
    context.current = '';
    seen.current = [];
  }

  const lastIndex = messages.reduce(
    (index, message, i) =>
      message.type === 'user' ? i : index,
    -1
  );

  const sorted = [...movies].sort((a, b) =>
    title(a).localeCompare(title(b))
  );

  const modes = [
    ['search', '🧠', 'Smart search'],
    ['mood', '🎨', 'Mood match'],
    ['compare', '📊', 'Compare movies']
  ];

  const moodSuggestions = [
    '💕 Something romantic',
    '😂 Something funny',
    '🥺 Something emotional',
    '😱 Something suspenseful',
    '👪 Family movies',
    '🔥 Action movies'
  ];

  return (
    <div className="nolly-assistant">

      {open && (
        <section className="nolly-chat">

          <header className="nolly-chat-header">

            <strong>
              Chat with <span>Nolly AI</span>
            </strong>

            <i className="nolly-online"/>

            <div className="nolly-modes">
              {modes.map(([id, icon, label]) => (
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

            <button
              title="Chat settings"
              aria-label="Chat settings"
              onClick={() =>
                setSettingsOpen(!settingsOpen)
              }
            >
              ⚙
            </button>

            <button
              title="New conversation"
              aria-label="New conversation"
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

          {settingsOpen && (
            <div
              className="nolly-result"
              style={{margin: 12}}
            >
              <strong>Chat preferences</strong>

              <label style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center'
              }}>
                <input
                  type="checkbox"
                  checked={smart}
                  onChange={e =>
                    changeSmart(e.target.checked)
                  }
                />

                Enhanced smart chat
              </label>

              <small>
                When enabled, signed-in users' questions
                and recent context may be sent to our
                external AI service. Please do not enter
                personal or sensitive information.
              </small>

              {!signedIn && (
                <small>
                  Sign in to use enhanced smart chat.
                  Standard movie search remains free
                  and available.
                </small>
              )}

              <a
                href="/?page=policy"
                style={{fontSize: 12}}
              >
                Privacy policy
              </a>

              <button
                className="nolly-primary"
                onClick={() => setSettingsOpen(false)}
              >
                Done
              </button>
            </div>
          )}

          <div
            className="nolly-chat-content"
            ref={content}
          >

            {!messages.length && (
              <div className="nolly-welcome">

                <h2>
                  {mode === 'mood'
                    ? 'How are you feeling?'
                    : mode === 'compare'
                      ? 'Compare movies'
                      : "What's up!"}
                </h2>

                <p>
                  I'm Nolly AI, your personal Nollywood
                  movie companion. 🎬
                </p>

                <p style={{
                  marginTop: 14,
                  fontSize: 12
                }}>
                  Smart search · Mood match · Recommendations
                </p>

              </div>
            )}

            {!messages.length &&
              mode !== 'compare' && (
              <div className="nolly-suggestions">

                {(mode === 'mood'
                  ? moodSuggestions
                  : suggestions
                ).map(text => (
                  <button
                    key={text}
                    disabled={loading || thinking}
                    onClick={() => ask(text)}
                  >
                    {text}
                  </button>
                ))}

              </div>
            )}

            {mode === 'compare' && (
              <form
                className="nolly-compare-form"
                onSubmit={compare}
              >
                {[
                  ['First movie', first, setFirst],
                  ['Second movie', second, setSecond]
                ].map(([label, value, set]) => (
                  <label key={label}>

                    {label}

                    <select
                      required
                      value={value}
                      onChange={e => set(e.target.value)}
                    >
                      <option value="">
                        Choose a movie
                      </option>

                      {sorted.map(movie => (
                        <option
                          key={movie.id}
                          value={movie.id}
                        >
                          {title(movie)}
                        </option>
                      ))}

                    </select>

                  </label>
                ))}

                <button
                  className="nolly-primary"
                  disabled={thinking || loading}
                >
                  Compare movies
                </button>

              </form>
            )}

            {loading && (
              <p>Getting your movie collection ready…</p>
            )}

            {messages.map((message, index) => (
              <div
                key={index}
                ref={
                  index === lastIndex
                    ? lastQuestion
                    : null
                }
                className={
                  'nolly-message ' + message.type
                }
              >

                <div className="nolly-bubble">

                  {message.type === 'assistant' && (
                    <span className="nolly-star">✦ </span>
                  )}

                  {message.text}

                </div>

                {array(message.results).map(movie => (
                  <article
                    className="nolly-result"
                    key={movie.id}
                  >

                    <a href={`/?browse&movie=${movie.id}`}>
                      {title(movie)}
                      {movie.year
                        ? ` (${movie.year})`
                        : ''}
                    </a>

                    {(movie.backdrop || movie.poster) && (
                      <img
                        src={movie.backdrop || movie.poster}
                        alt={title(movie)}
                        loading="lazy"
                      />
                    )}

                    <small className="nolly-genre">
                      Movie · {movie.genre || 'Nollywood'}
                    </small>

                    {movie.youtube_views != null && (
                      <small style={{color: '#ffbb32'}}>
                        ▶ {compact(movie.youtube_views)}
                        {' '}YouTube views
                      </small>
                    )}

                    {movie.channel_name && (
                      <small>
                        {movie.channel_name}
                      </small>
                    )}

                    <p>{synopsis(movie)}</p>

                    <div className="nolly-actions">

                      <a href={`/?browse&movie=${movie.id}`}>
                        ▶ Watch movie
                      </a>

                      <button
                        disabled={thinking}
                        onClick={() => ask(
                          `More like ${title(movie)}`,
                          movie
                        )}
                      >
                        More like this
                      </button>

                    </div>

                  </article>
                ))}

                {message.comparison && (
                  <div className="nolly-result">

                    <table className="nolly-table">

                      <thead>
                        <tr>
                          <th>Movie</th>

                          {message.comparison.map(movie => (
                            <th key={movie.id}>
                              {title(movie)}
                            </th>
                          ))}

                        </tr>
                      </thead>

                      <tbody>

                        {[
                          ['Year', 'year'],
                          ['Genre', 'genre'],
                          ['YouTube views', 'youtube_views'],
                          ['Playback starts', 'starts'],
                          ['30-sec watches', 'watches']
                        ].map(([label, key]) => (
                          <tr key={key}>
                            <td>{label}</td>

                            {message.comparison.map(movie => {
                              const stats = array(
                                message.stats
                              ).find(s =>
                                Number(s.id) === Number(movie.id)
                              );

                              const value =
                                movie[key] ?? stats?.[key];

                              return (
                                <td key={movie.id}>
                                  {value == null
                                    ? 'Unavailable'
                                    : key === 'youtube_views'
                                      ? compact(value)
                                      : value}
                                </td>
                              );
                            })}

                          </tr>
                        ))}

                      </tbody>

                    </table>

                    <small>
                      Website viewing statistics cover
                      the last seven days.
                    </small>

                    <div className="nolly-actions">
                      {message.comparison.map(movie => (
                        <a
                          key={movie.id}
                          href={`/?browse&movie=${movie.id}`}
                        >
                          Watch {title(movie)}
                        </a>
                      ))}
                    </div>

                  </div>
                )}

                {index === messages.length - 1 &&
                  !thinking &&
                  !!message.followups?.length && (
                  <div className="nolly-followups"
                    style={{marginTop: 12}}>

                    {message.followups.map(text => (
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
                <i/><i/><i/>
                Finding something special for you…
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
              aria-label="Voice search"
              onClick={voice}
            >
              🎙
            </button>

            <button
              aria-label="Send message"
              disabled={
                !query.trim() ||
                thinking ||
                loading
              }
            >
              ➜
            </button>

          </form>

          <div
            className="nolly-provider"
            style={{textAlign: 'center'}}
          >
            <small>
              Nolly AI · Your movie companion
            </small>
          </div>

        </section>
      )}

      <button
        className="nolly-chat-launcher"
        aria-label="Open movie assistant"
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
            <rect
              x="4" y="6"
              width="16" height="13"
              rx="4"
            />

            <path d="M12 3v3M1 11v4m22-4v4M8 15h8M8 19l-2 3 6-3"/>

            <circle cx="9" cy="11" r="1"/>
            <circle cx="15" cy="11" r="1"/>
          </svg>
        )}

      </button>

    </div>
  );
}
