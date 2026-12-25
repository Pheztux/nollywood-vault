import { useEffect, useRef, useState } from 'react';
import { playbackTracker, track } from './analytics.js';

const GUEST_LIMIT = 60;

export default function Player({
  url,
  movieId,
  loggedIn,
  onSignup
}) {
  const box = useRef(null);
  const video = useRef(null);
  const player = useRef(null);
  const tracker = useRef(null);
  const logged = useRef(loggedIn);

  const guestSeconds = useRef(0);
  const lastSample = useRef(null);
  const invited = useRef(false);

  const [locked, setLocked] = useState(false);
  const [invitation, setInvitation] = useState(false);
  const [error, setError] = useState('');

  const id = url?.match(
    /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
  )?.[1];

  const file =
    !id &&
    /\.(mp4|webm|m3u8)(\?|$)/i.test(url || '');

  const key = 'pos:' + url;
  const guestKey = 'nm-guest:' + url;

  const saved = Math.max(
    0,
    Math.floor(Number(localStorage.getItem(key)) || 0)
  );

  logged.current = loggedIn;

  function lockDirect(pause) {
    pause();
    setLocked(true);

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function measureGuest(time, playing, pause) {
    if (logged.current || !playing) {
      lastSample.current = null;
      return;
    }

    const now = performance.now();
    const previous = lastSample.current;

    if (previous) {
      const elapsed = (now - previous.now) / 1000;
      const delta = time - previous.position;

      if (
        elapsed > 0 &&
        elapsed < 10 &&
        delta > 0 &&
        delta <= elapsed * 3 + 0.5
      ) {
        guestSeconds.current += Math.min(elapsed, delta);
      }
    }

    lastSample.current = {
      now,
      position: time
    };

    if (file) {
      try {
        sessionStorage.setItem(
          guestKey,
          String(guestSeconds.current)
        );
      } catch {}
    }

    if (guestSeconds.current >= GUEST_LIMIT) {
      if (file) {
        lockDirect(pause);
      } else if (!invited.current) {
        invited.current = true;
        setInvitation(true);
      }
    }
  }

  function update(time, duration, playing, pause) {
    if (!Number.isFinite(time)) return;

    tracker.current?.sample(time, playing);

    if (duration && duration - time < 60) {
      localStorage.removeItem(key);
    } else if (time > 5) {
      localStorage.setItem(key, time);
    }

    measureGuest(time, playing, pause);
  }

  function pauseTracking() {
    lastSample.current = null;
    tracker.current?.sample(0, false);
    tracker.current?.flush();
  }

  useEffect(() => {
    setLocked(false);
    setInvitation(false);
    setError('');

    guestSeconds.current = 0;
    lastSample.current = null;
    invited.current = false;

    if (file) {
      try {
        guestSeconds.current =
          Number(sessionStorage.getItem(guestKey)) || 0;
      } catch {}

      if (
        !logged.current &&
        guestSeconds.current >= GUEST_LIMIT
      ) {
        setLocked(true);
      }
    }

    const t = playbackTracker(movieId, url);

    tracker.current = t;

    if (!movieId) {
      track('movie_click', {
        video_url: url
      });
    }

    const flush = () => t.flush();

    window.addEventListener('pagehide', flush);

    let timer;
    let stopped = false;

    const start = () => {
      if (
        stopped ||
        !box.current ||
        player.current
      ) return;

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
          controls: 1,
          fs: 1,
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
              lastSample.current = null;
              t.sample(0, false);
              t.flush();
            }
          },

          onError: () => {
            setError(
              'This movie is currently unavailable for embedded playback.'
            );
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
          const script =
            document.createElement('script');

          script.id = 'yt-api';
          script.src =
            'https://www.youtube.com/iframe_api';

          document.body.appendChild(script);
        }
      }
    }

    return () => {
      stopped = true;

      t.flush();
      clearInterval(timer);

      window.removeEventListener(
        'pagehide',
        flush
      );

      player.current?.destroy?.();
      player.current = null;
      tracker.current = null;

      if (box.current) {
        box.current.innerHTML = '';
      }
    };
  }, [url, movieId]);

  useEffect(() => {
    if (loggedIn) {
      setInvitation(false);
      lastSample.current = null;

      if (locked) {
        setLocked(false);

        if (file) {
          video.current?.play()?.catch(() => {});
        }
      }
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
    <div className="nm-player-wrapper">

      <div className="player">

        {file ? (
          <video
            ref={video}
            className="frame"
            src={url}
            controls
            autoPlay={!locked}
            playsInline

            onLoadedMetadata={e => {
              e.target.currentTime = Math.min(
                saved,
                e.target.duration || saved
              );

              if (
                !logged.current &&
                guestSeconds.current >= GUEST_LIMIT
              ) {
                lockDirect(() => e.target.pause());
              }
            }}

            onPlay={e => {
              if (
                !logged.current &&
                guestSeconds.current >= GUEST_LIMIT
              ) {
                lockDirect(() => e.target.pause());
              }
            }}

            onTimeUpdate={e => update(
              e.target.currentTime,
              e.target.duration,
              !e.target.paused &&
              !e.target.seeking,
              () => e.target.pause()
            )}

            onPause={pauseTracking}

            onSeeking={pauseTracking}

            onEnded={pauseTracking}

            onError={() => {
              setError('Unable to load this video.');
            }}
          />
        ) : (
          <div ref={box} className="frame" />
        )}

        {locked && file && !loggedIn && (
          <div className="lock">

            <div className="nm-guest-card">

              <div className="nm-logo">
                NOLLYMOVIES
              </div>

              <h2>Enjoying the movie?</h2>

              <p>
                Your free preview has ended.
                Sign in to continue watching.
              </p>

              <button
                className="nm-guest-google"
                onClick={onSignup}
              >
                <span className="nm-google-g">G</span>
                Continue with Google
              </button>

              <small>
                Free account · No subscription required
              </small>

            </div>
          </div>
        )}

      </div>

      {error && (
        <p className="nm-player-error">
          {error}
        </p>
      )}

      {id && invitation && !loggedIn && (
        <div className="nm-guest-invite">

          <button
            className="nm-guest-close"
            aria-label="Dismiss invitation"
            onClick={() => setInvitation(false)}
          >
            ×
          </button>

          <div className="nm-logo">
            NOLLYMOVIES
          </div>

          <h3>Enjoying the movie?</h3>

          <p>
            Join NollyMovies for free and enjoy
            more features.
          </p>

          <div className="nm-guest-benefits">
            <span>✓ Join movie discussions</span>
            <span>✓ Request your favourite movies</span>
            <span>✓ Become part of our community</span>
          </div>

          <button
            className="nm-guest-google"
            onClick={onSignup}
          >
            <span className="nm-google-g">G</span>
            Continue with Google
          </button>

          <button
            className="nm-guest-later"
            onClick={() => setInvitation(false)}
          >
            Maybe later
          </button>

          <small>
            100% free · No password required
          </small>

        </div>
      )}

      {id && (
        <div className="nm-quality-hint">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v6M12 7v1" />
          </svg>

          Slow internet? Use the settings icon
          in the video player to change the quality.
        </div>
      )}

    </div>
  );
}
