
import { useEffect, useRef, useState } from 'react';
import { playbackTracker, track } from './analytics.js';

export default function Player({
  url,
  movieId,
  loggedIn,
  onSignup
}) {
  const box = useRef(null);
  const video = useRef(null);
  const player = useRef(null);
  const logged = useRef(loggedIn);
  const tracker = useRef(null);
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

  function update(time, duration, playing, pause) {
    if (!Number.isFinite(time)) return;

    tracker.current?.sample(time, playing);

    if (duration && duration - time < 60) {
      localStorage.removeItem(key);
    } else if (time > 5) {
      localStorage.setItem(key, time);
    }

    if (file && !logged.current && time >= 60) {
      pause();
      setLocked(true);

      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
  }

  useEffect(() => {
    setLocked(false);

    const t = playbackTracker(movieId, url);
    tracker.current = t;

    if (!movieId) {
      track('movie_click', { video_url: url });
    }

    const flush = () => t.flush();

    window.addEventListener('pagehide', flush);

    let timer;
    let stopped = false;

    const start = () => {
      if (stopped || !box.current || player.current) return;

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
          origin: location.origin
        },

        events: {
          onReady: () => {
            if (stopped) return;

            timer = setInterval(() => {
              const p = player.current;

              if (
                p?.getCurrentTime &&
                p?.getDuration &&
                p?.getPlayerState
              ) {
                update(
                  p.getCurrentTime(),
                  p.getDuration(),
                  p.getPlayerState() === 1,
                  () => p.pauseVideo()
                );
              }
            }, 1000);
          },

          onStateChange: e => {
            if (e.data !== 1) {
              t.sample(0, false);
              t.flush();
            }
          }
        }
      });
    };

    if (id) {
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
    }

    return () => {
      stopped = true;
      t.flush();

      clearInterval(timer);
      window.removeEventListener('pagehide', flush);

      player.current?.destroy?.();
      player.current = null;

      if (box.current) box.current.innerHTML = '';
    };
  }, [url, movieId]);

  useEffect(() => {
    if (loggedIn && locked) {
      setLocked(false);

      if (file) {
        video.current?.play()?.catch(() => {});
      }
    }
  }, [loggedIn, locked, file]);

  if (!id && !file) {
    return <div className="player empty">Video unavailable</div>;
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
          onTimeUpdate={e => update(
            e.target.currentTime,
            e.target.duration,
            !e.target.paused && !e.target.seeking,
            () => e.target.pause()
          )}
          onPause={() => {
            tracker.current?.sample(0, false);
            tracker.current?.flush();
          }}
          onSeeking={() => tracker.current?.sample(0, false)}
          onEnded={() => tracker.current?.flush()}
        />
      ) : (
        <div ref={box} className="frame" />
      )}

      {locked && file && (
        <div className="lock">
          <h3>Enjoying the movie?</h3>
          <p>Sign in to continue watching.</p>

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
