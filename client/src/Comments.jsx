import { useEffect, useState } from 'react';
import { call } from './api.js';
import './comments.css';

const COLORS = [
  '#c2410c',
  '#1d4ed8',
  '#7e22ce',
  '#15803d',
  '#be123c',
  '#0f766e'
];

function Comment({ name, comment }) {
  const [open, setOpen] = useState(false);

  const displayName = name || 'Viewer';
  const message = comment || '';

  const letter = displayName
    .replace('@', '')
    .charAt(0)
    .toUpperCase();

  const long =
    message.length > 180 ||
    message.split('\n').length > 3;

  return (
    <div className="comment">

      <div
        className="avatar"
        style={{
          background:
            COLORS[displayName.length % COLORS.length]
        }}
      >
        {letter}
      </div>

      <div className="comment-body">

        <b>{displayName}</b>

        <p className={long && !open ? 'short' : ''}>
          {message}
        </p>

        {long && (
          <button
            className="more"
            onClick={() => setOpen(!open)}
          >
            {open ? 'Show less' : 'Read more'}
          </button>
        )}
      </div>
    </div>
  );
}

export default function Comments({
  movieId,
  user,
  onSignIn
}) {
  const [data, setData] = useState({
    site: [],
    youtube: []
  });

  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [posting, setPosting] = useState(false);

  const load = () =>
    call(`/movies/${movieId}/comments`)
      .then(d => setData({
        site: d.site || [],
        youtube: d.youtube || []
      }))
      .catch(() => {});

  useEffect(() => {
    let active = true;

    setData({ site: [], youtube: [] });
    setText('');
    setError('');

    call(`/movies/${movieId}/comments`)
      .then(d => {
        if (active) {
          setData({
            site: d.site || [],
            youtube: d.youtube || []
          });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [movieId]);

  const samples = [
    ...data.site,
    ...data.youtube.slice(0, 4)
  ];

  const themes = [
    [
      'performances',
      /\b(act(?:ing|or|ress)|performance|cast)\b/i
    ],
    [
      'story',
      /\b(story|plot|ending|storyline)\b/i
    ],
    [
      'romance',
      /\b(romance|romantic|chemistry)\b/i
    ],
    [
      'family relationships',
      /\b(family|mother|father|marriage)\b/i
    ],
    [
      'emotional scenes',
      /\b(emotional|crying|tears|touching)\b/i
    ]
  ]
    .map(([label, pattern]) => [
      label,
      samples.filter(c =>
        pattern.test(c.comment || '')
      ).length
    ])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);

  const post = async e => {
    e.preventDefault();

    if (!text.trim() || posting) return;

    setError('');
    setPosting(true);

    try {
      await call(
        `/movies/${movieId}/comments`,
        'POST',
        { comment: text.trim() }
      );

      setText('');
      await load();

    } catch (err) {
      setError(err.message);

    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="comments">

      <h3>Comments</h3>

      {themes.length > 0 && (
        <div className="nm-audience-note">

          <strong>Viewer discussion</strong>

          <p style={{ marginTop: 6 }}>
            Viewers mention{' '}
            {themes
              .slice(0, 3)
              .map(([label]) => label)
              .join(', ')}.
          </p>

          <small>
            Based on displayed comments,
            not a verified plot summary.
          </small>
        </div>
      )}

      {user ? (
        <form
          className="say"
          onSubmit={post}
        >
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Share your thoughts about this movie"
            maxLength={500}
            required
          />

          <button
            className="btn primary"
            disabled={posting || !text.trim()}
          >
            {posting ? 'Posting…' : 'Post'}
          </button>
        </form>
      ) : (
        <button
          className="btn"
          onClick={onSignIn}
        >
          Sign in to comment
        </button>
      )}

      {error && (
        <p className="error">{error}</p>
      )}

      {data.site.map((c, i) => (
        <Comment
          key={'s' + i}
          {...c}
        />
      ))}

      {data.youtube.length > 0 && (
        <h4>Top comments from YouTube</h4>
      )}

      {data.youtube.slice(0, 4).map((c, i) => (
        <Comment
          key={'y' + i}
          {...c}
        />
      ))}
    </div>
  );
}
