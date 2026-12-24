import { useEffect, useRef, useState } from 'react';

const LIMIT = 60;

export default function Player({
  url,
  loggedIn,
  onSignup
}) {
  const box = useRef(null);
  const video = useRef(null);
  const player = useRef(null);
  const logged = useRef(loggedIn);
  const [locked, setLocked] = useState(false);

  const id = url?.match(
    /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
  )?.[1];

  const file =
    !id && /\.(mp4|webm|m3u8)(\?|$)/i.test(url || '');

  const key = 'pos:' + url;

  const saved = Math.max(
    0,
    Math.floor(Number(localStorage.getItem(key)) || 0)
  );

  logged.current = loggedIn;

  const track = (time, duration, pause) => {
    if (!Number.isFinite(time)) return;

    if (duration && duration - time < 60) {
      localStorage.removeItem(key);

    } else if (time > 5) {
      localStorage.setItem(key, time);
    }

    // Only directly hosted, authorised video files
    // may use the website's sign-in restriction.

    if (file && !logged.current && time >= LIMIT) {
      pause();

      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }

      setLocked(true);
    }
  };

  useEffect(() => {
    setLocked(false);

    if (!id) return;

    let timer;
    let stopped = false;

    const start = () => {
      if (stopped || !box.current) return;

      const el = document.createElement('div');
      box.current.appendChild(el);

      player.current = new window.YT.Player(el, {
        videoId: id,
        width: '100%',
        height: '100%',

        playerVars: {
          autoplay: 1,
          rel: 0,
          playsinline: 1,
          start: saved,
          origin: window.location.origin
        },

        events: {
          onReady: () => {
            if (stopped) return;

            timer = setInterval(() => {
              const p = player.current;

              if (
                p?.getCurrentTime &&
                p?.getDuration
              ) {
                track(
                  p.getCurrentTime(),
                  p.getDuration(),
                  () => p.pauseVideo()
                );
              }
            }, 1000);
          }
        }
      });
    };

    if (window.YT?.Player) {
      start();

    } else {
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
      player.current = null;

      if (box.current) box.current.innerHTML = '';
    };
  }, [url]);

  useEffect(() => {
    if (!loggedIn || !locked) return;

    setLocked(false);

    if (file) {
      video.current?.play()?.catch(() => {});
    }
  }, [loggedIn, locked, file]);

  if (!id && !file) {
    return (
      <div className="player empty">
        Video unavailable
      </div>
    );
  }

  return (
    <div className="player">
      {file ? (
        <video
          ref={video}
          className="frame"
          src={url}
          controls
          autoPlay
          playsInline
          controlsList="nodownload"
          onLoadedMetadata={e => {
            e.target.currentTime = Math.min(
              saved,
              e.target.duration || saved
            );
          }}
          onTimeUpdate={e => track(
            e.target.currentTime,
            e.target.duration,
            () => e.target.pause()
          )}
        />
      ) : (
        <div ref={box} className="frame" />
      )}

      {locked && file && (
        <div className="lock">
          <h3>Enjoying the movie?</h3>

          <p>Sign in to continue watching. It's free.</p>

          <button
            className="btn primary"
            onClick={onSignup}
          >
            Continue with Google
          </button>
        </div>
      )}
    </div>
  );
}
