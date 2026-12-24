import { useEffect, useRef, useState } from 'react';

const LIMIT = 30;

export default function Player({ url, loggedIn, onSignup }) {
  const id = (url || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/)?.[1];
  const box = useRef(null);
  const player = useRef(null);
  const logged = useRef(loggedIn);
  logged.current = loggedIn;
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!id) return;
    let timer, closed = false;
    const create = () => {
      if (closed) return;
      const el = document.createElement('div');
      box.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        videoId: id, width: '100%', height: '100%',
        playerVars: { autoplay: 1, rel: 0, playsinline: 1, fs: logged.current ? 1 : 0 }
      });
      timer = setInterval(() => {
        const p = player.current;
        if (!logged.current && p?.getCurrentTime && p.getCurrentTime() >= LIMIT) {
          p.pauseVideo();
          setLocked(true);
        }
      }, 500);
    };
    if (window.YT?.Player) create();
    else {
      window.onYouTubeIframeAPIReady = create;
      if (!document.getElementById('yt-api')) {
        const s = document.createElement('script');
        s.id = 'yt-api';
        s.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(s);
      }
    }
    return () => { closed = true; clearInterval(timer); player.current?.destroy?.(); };
  }, [id]);

  useEffect(() => {
    if (loggedIn && locked) { setLocked(false); player.current?.playVideo(); }
  }, [loggedIn]);

  if (!id) return <p style={{ padding: '60px 0', textAlign: 'center' }}>Trailer coming soon</p>;

  return (
    <div className="video-wrap" style={{ aspectRatio: '16/9' }}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {locked && (
        <div className="preview-overlay">
          <h2>Enjoying the movie?</h2>
          <p>Sign up free to continue watching.</p>
          <button className="btn-gold" onClick={onSignup}>Sign Up to Continue</button>
        </div>
      )}
    </div>
  );
}
