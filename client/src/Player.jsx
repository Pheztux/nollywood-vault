import { useEffect, useRef, useState } from 'react';

const LIMIT = 30;

export default function Player({ url, loggedIn, onSignup }) {
  const box = useRef(null);
  const player = useRef(null);
  const logged = useRef(loggedIn);
  const [locked, setLocked] = useState(false);
  const id = url?.match(/(?:youtu\.be\/|v=)([\w-]{11})/)?.[1];
  logged.current = loggedIn;

  useEffect(() => {
    if (!id) return;
    let timer, stopped = false;
    const start = () => {
      if (stopped) return;
      const el = document.createElement('div');
      box.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        videoId: id, width: '100%', height: '100%',
        playerVars: { autoplay: 1, rel: 0, playsinline: 1 }
      });
      timer = setInterval(() => {
        const p = player.current;
        if (!logged.current && p?.getCurrentTime && p.getCurrentTime() >= LIMIT) {
          p.pauseVideo();
          if (document.fullscreenElement) document.exitFullscreen();
          setLocked(true);
        }
      }, 500);
    };
    if (window.YT?.Player) start();
    else {
      window.onYouTubeIframeAPIReady = start;
      if (!document.getElementById('yt-api')) {
        const s = document.createElement('script');
        s.id = 'yt-api';
        s.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(s);
      }
    }
    return () => {
      stopped = true;
      clearInterval(timer);
      player.current?.destroy?.();
      if (box.current) box.current.innerHTML = '';
    };
  }, [id]);

  useEffect(() => {
    if (loggedIn && locked) { setLocked(false); player.current?.playVideo(); }
  }, [loggedIn]);

  if (!id) return <div className="player empty">Coming soon</div>;
  return (
    <div className="player">
      <div ref={box} className="frame" />
      {locked && (
        <div className="lock">
          <h3>Enjoying the movie?</h3>
          <p>Sign up free to continue watching.</p>
          <button className="btn primary" onClick={onSignup}>Sign Up to Continue</button>
        </div>
      )}
    </div>
  );
}
