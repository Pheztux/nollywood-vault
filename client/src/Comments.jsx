import { useEffect, useState } from 'react';
import { call } from './api.js';
import './comments.css';

const COLORS = ['#c2410c', '#1d4ed8', '#7e22ce', '#15803d', '#be123c', '#0f766e'];

function Comment({ name, comment }) {
  const [open, setOpen] = useState(false);
  const letter = name.replace('@', '').charAt(0).toUpperCase();
  const long = comment.length > 180 || comment.split('\n').length > 3;
  return (
    <div className="comment">
      <div className="avatar" style={{ background: COLORS[name.length % COLORS.length] }}>{letter}</div>
      <div className="comment-body">
        <b>{name}</b>
        <p className={long && !open ? 'short' : ''}>{comment}</p>
        {long && <button className="more" onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Read more'}</button>}
      </div>
    </div>
  );
}

export default function Comments({ movieId, user, onSignIn }) {
  const [data, setData] = useState({ site: [], youtube: [] });
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const load = () => call(`/movies/${movieId}/comments`).then(setData).catch(() => {});

  useEffect(() => { load(); }, [movieId]);

  const post = async e => {
    e.preventDefault();
    setError('');
    try {
      await call(`/movies/${movieId}/comments`, 'POST', { comment: text });
      setText('');
      load();
    } catch (err) { setError(err.message); }
  };

  return (
    <div className="comments">
      <h3>Comments</h3>
      {user
        ? <form className="say" onSubmit={post}>
            <input value={text} onChange={e => setText(e.target.value)} placeholder="Add a comment" required />
            <button className="btn primary">Post</button>
          </form>
        : <button className="btn" onClick={onSignIn}>Sign in to comment</button>}
      {error && <p className="error">{error}</p>}
      {data.site.map((c, i) => <Comment key={'s' + i} {...c} />)}
      {data.youtube.length > 0 && <h4>Top comments from YouTube</h4>}
      {data.youtube.slice(0, 4).map((c, i) => <Comment key={'y' + i} {...c} />)}
    </div>
  );
}
