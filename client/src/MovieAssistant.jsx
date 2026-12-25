import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';
import './assistant.css';

const suggestions = [
  'What should I watch tonight?',
  "What's trending now?",
  'Best movies for date night',
  'I need something funny',
  'Show me Chidi Dike movies',
  'Surprise me'
];

const stopWords = new Set([
  'show', 'me', 'movies', 'movie', 'with',
  'what', 'should', 'watch', 'the', 'a',
  'an', 'some', 'find', 'please', 'about',
  'want', 'like', 'give', 'best', 'i'
]);

function findMovies(query, movies, trending) {
  const q = query.toLowerCase();

  const ranked = trending
    .map(t => movies.find(
      m => Number(m.id) === Number(t.movie_id)
    ))
    .filter(Boolean);

  const popular = [
    ...ranked,
    ...movies.filter(
      m => !ranked.some(r => r.id === m.id)
    )
  ];

  if (/surprise|random/.test(q)) {
    const shuffled = [...movies];

    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));

      [shuffled[i], shuffled[j]] =
        [shuffled[j], shuffled[i]];
    }

    return shuffled.slice(0, 5);
  }

  if (/trending|popular|tonight|recommend/.test(q)) {
    return popular.slice(0, 5);
  }

  const genres = [
    ['romance', /romantic|romance|date night|love story/],
    ['comedy', /funny|comedy|laugh/],
    ['action', /action|fight|adventure/],
    ['thriller', /thriller|suspense|mystery/],
    ['horror', /scary|horror/],
    ['family', /family|children/],
    ['crime', /crime|detective/],
    ['drama', /drama|emotional|sad/],
    ['fantasy', /fantasy|magic/]
  ];

  const mood = genres.find(
    ([, pattern]) => pattern.test(q)
  )?.[0];

  const words = q
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !stopWords.has(w));

  return movies
    .map(m => {
      const title = (m.title || '').toLowerCase();
      const genre = (m.genre || '').toLowerCase();

      const cast = (m.cast_members || [])
        .map(p => p.name)
        .join(' ')
        .toLowerCase();

      const description = (
        m.curated_synopsis ||
        m.synopsis ||
        ''
      ).toLowerCase();

      const channel = (
        m.channel_name || ''
      ).toLowerCase();

      let score = 0;

      if (mood && genre === mood) score += 20;

      if (
        /chidi dike/.test(q) &&
        m.is_chidi_dike
      ) {
        score += 30;
      }

      for (const word of words) {
        if (title.includes(word)) score += 5;
        if (cast.includes(word)) score += 7;
        if (channel.includes(word)) score += 4;
        if (description.includes(word)) score += 2;
        if (genre === word) score += 5;
      }

      return { movie: m, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(x => x.movie);
}

export default function MovieAssistant() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [movies, setMovies] = useState(null);
  const [trending, setTrending] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const bottom = useRef(null);

  useEffect(() => {
    if (!open || movies !== null) return;

    let active = true;

    setLoading(true);
    setError('');

    Promise.all([
      call('/movies'),
      call('/trending').catch(() => [])
    ])
      .then(([m, t]) => {
        if (!active) return;

        setMovies(m);
        setTrending(t);
      })
      .catch(() => {
        if (active) {
          setError('Unable to load the movie catalogue.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, movies]);

  useEffect(() => {
    bottom.current?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth'
    });
  }, [messages]);

  function ask(value) {
    const text = value.trim();

    if (!text || !movies || loading) return;

    const results = findMovies(
      text,
      movies,
      trending
    );

    const reply = results.length
      ? 'Here are some movies from our catalogue that match your request.'
      : 'I could not find a matching movie. Try another actor, title or genre.';

    setMessages(old => [
      ...old,
      {
        type: 'user',
        text
      },
      {
        type: 'assistant',
        text: reply,
        movies: results
      }
    ]);

    setQuery('');
  }

  function voice() {
    const Speech =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!Speech) {
      setError(
        'Voice search is not supported by your browser.'
      );
      return;
    }

    const recognition = new Speech();

    recognition.lang = 'en-GB';
    recognition.interimResults = false;

    recognition.onresult = e => {
      setQuery(e.results[0][0].transcript);
    };

    recognition.onerror = () => {
      setError('Voice search could not start.');
    };

    try {
      recognition.start();
    } catch {
      setError('Unable to access voice search.');
    }
  }

  return (
    <div className="nolly-assistant">

      {open && (
        <section
          className="nolly-chat"
          aria-label="Movie assistant"
        >
          <header className="nolly-chat-header">
            <strong>
              Chat with <span>Nolly</span>
            </strong>

            <i className="nolly-online" />

            <button
              title="New conversation"
              aria-label="New conversation"
              onClick={() => {
                setMessages([]);
                setError('');
              }}
            >
              ↻
            </button>

            <button
              aria-label="Close movie assistant"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>

          <div className="nolly-chat-content">

            {!messages.length && (
              <>
                <div className="nolly-welcome">
                  <h2>What's up! 👋</h2>

                  <p>
                    I'm Nolly, your Nollywood
                    movie companion.
                  </p>

                  <div className="nolly-chat-tags">
                    <span>Smart Search</span>
                    <span>Mood Match</span>
                    <span>Recommendations</span>
                  </div>
                </div>

                <div className="nolly-suggestions">
                  {suggestions.map((s, i) => (
                    <button
                      key={s}
                      disabled={!movies || loading}
                      onClick={() => ask(s)}
                    >
                      <span>
                        {['🎬','🔥','💕','😂','⭐','🍿'][i]}
                      </span>

                      {s}
                    </button>
                  ))}
                </div>
              </>
            )}

            {loading && (
              <p className="nolly-chat-status">
                Loading movie catalogue...
              </p>
            )}

            {messages.map((msg, i) => (
              <div
                key={i}
                className={'nolly-message ' + msg.type}
              >
                <p>{msg.text}</p>

                {msg.movies?.map(m => (
                  <a
                    className="nolly-chat-movie"
                    key={m.id}
                    href={`/?browse&movie=${m.id}`}
                  >
                    {m.poster && (
                      <img
                        src={m.poster}
                        alt=""
                        loading="lazy"
                      />
                    )}

                    <div>
                      <strong>{m.title}</strong>

                      <small>
                        {m.genre} · {m.year}
                      </small>
                    </div>

                    <span>▶</span>
                  </a>
                ))}
              </div>
            ))}

            {error && (
              <p className="nolly-chat-error">
                {error}
              </p>
            )}

            <div ref={bottom} />
          </div>

          <form
            className="nolly-chat-input"
            onSubmit={e => {
              e.preventDefault();
              ask(query);
            }}
          >
            <input
              value={query}
              placeholder="Ask about a movie..."
              onChange={e => setQuery(e.target.value)}
            />

            <button
              type="button"
              aria-label="Voice search"
              onClick={voice}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              >
                <rect x="9" y="2" width="6"
                  height="13" rx="3" />
                <path d="M5 10v2a7 7 0 0 0 14 0v-2
                  M12 19v3m-4 0h8" />
              </svg>
            </button>

            <button
              aria-label="Send"
              disabled={!query.trim() || !movies}
            >
              ➜
            </button>
          </form>

          <small className="nolly-chat-disclaimer">
            Recommendations from the NollyMovies catalogue.
          </small>

        </section>
      )}

      <button
        className="nolly-chat-launcher"
        aria-label={open
          ? 'Close movie assistant'
          : 'Open movie assistant'}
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
            strokeLinecap="round"
          >
            <rect x="4" y="6" width="16"
              height="13" rx="4"/>
            <path d="M12 3v3M1 11v4m22-4v4
              M8 15h8M8 19l-2 3 6-3"/>
            <circle cx="9" cy="11" r="1"/>
            <circle cx="15" cy="11" r="1"/>
          </svg>
        )}
      </button>

    </div>
  );
}
