import { useEffect, useRef, useState } from 'react';

const LIMIT = 60;

export default function Player({ url, loggedIn, onSignup }) {
  const box = useRef(null);
  const video = useRef(null);
  const player = useRef(null);
  const logged = useRef(loggedIn);
  const [locked, setLocked] = useState(false);
  const id = url?.match(/(?:youtu\.be\/|v=)([\w-]{11})/)?.[1];
  const file = !id && /\.(mp4|webm|m3u8)(\?|$)/i.test(url || '');
  const key = 'pos:' + url;
  const saved = Math.floor(Number(localStorage.getItem(key)) || 0);
  logged.current = loggedIn;

  const track = (time, duration, pause) => {
    if (duration && duration - time < 60) localStorage.removeItem(key);
    else if (time > 5) localStorage.setItem(key, time);
    if (!logged.current && time >= LIMIT) {
      pause();
      if (document.fullscreenElement) document.exitFullscreen();
      setLocked(true);
    }
  };

  useEffect(() => {
    if (!id) return;
    let timer, stopped = false;
    const start = () => {
      if (stopped) return;
      const el = document.createElement('div');
      box.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        videoId: id, width: '100%', height: '100%',
        playerVars: { autoplay: 1, rel: 0, playsinline: 1, start: saved }
      });
      timer = setInterval(() => {
        const p = player.current;
        if (p?.getCurrentTime) track(p.getCurrentTime(), p.getDuration(), () => p.pauseVideo());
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
  }, [url]);

  useEffect(() => {
    if (!loggedIn || !locked) return;
    setLocked(false);
    if (file) video.current?.play();
    else player.current?.playVideo();
  }, [loggedIn]);

  if (!id && !file) return <div className="player empty">Coming soon</div>;
  return (
    <div className="player">
      {file
        ? <video ref={video} className="frame" src={url} controls autoPlay playsInline controlsList="nodownload"
            onLoadedMetadata={e => (e.target.currentTime = saved)}
            onTimeUpdate={e => track(e.target.currentTime, e.target.duration, () => e.target.pause())} />
        : <div ref={box} className="frame" />}
      {locked && (
        <div className="lock">
          <h3>Enjoying the movie?</h3>
          <p>Sign in to continue watching. It's free.</p>
          <button className="btn primary" onClick={onSignup}>Sign Up / Sign In</button>
        </div>
      )}
    </div>
  );
}
