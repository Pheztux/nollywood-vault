
import { useEffect, useRef, useState } from 'react';
import { playbackTracker, track } from './analytics.js';
import './player-upgrade.css';

const GUEST_LIMIT = 60;

const benefits = [
  'Create your personal watchlist',
  'Continue watching where you stopped',
  'Comment and join movie discussions',
  'Request your favourite movies',
  'Discover personalised recommendations',
  'Receive movie request notifications'
];

function read(storage, key) {
  try {
    return Math.max(0, Number(storage.getItem(key)) || 0);
  } catch {
    return 0;
  }
}

function write(storage, key, value) {
  try {
    storage.setItem(key, String(value));
  } catch {}
}

let youtubeLoading;

function loadYouTube() {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (!youtubeLoading) {
    youtubeLoading = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;

      const timeout = setTimeout(() => {
        reject(new Error('YouTube player unavailable'));
      }, 20000);

      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        try {
          previous?.();
        } catch {}
        resolve(window.YT);
      };

      if (!document.getElementById('yt-api')) {
        const script = document.createElement('script');
        script.id = 'yt-api';
        script.src = 'https://www.youtube.com/iframe_api';
        script.onerror = () => {
          clearTimeout(timeout);
          script.remove();
          reject(new Error('Unable to load YouTube'));
        };
        document.body.appendChild(script);
      }
    }).catch(error => {
      youtubeLoading = null;
      throw error;
    });
  }

  return youtubeLoading;
}

function Membership({ locked, onSignup, onDismiss }) {
  return (
    <div className="nm-membership-card">

      {!locked && (
        <button
          className="nm-guest-close"
          aria-label="Dismiss invitation"
          onClick={onDismiss}
        >
          ×
        </button>
      )}

      <div className="nm-membership-logo">
        NOLLYMOVIES
      </div>

      <div className="nm-membership-symbol">
        {locked ? '🔒' : '🎬'}
      </div>

      <h2>
        {locked
          ? 'Your free preview has ended'
          : 'Enjoying the movie?'}
      </h2>

      <p>
        {locked
          ? 'Sign in or create your free account to continue watching.'
          : 'Create your free account and unlock more of NollyMovies.'}
      </p>

      <div className="nm-membership-benefits">
        {benefits.map(benefit => (
          <div key={benefit}>
            <span>✓</span>
            {benefit}
          </div>
        ))}
      </div>

      <button
        className="nm-guest-google"
        onClick={onSignup}
      >
        <span className="nm-google-g">G</span>
        Sign in or register with Google
      </button>

      {!locked && (
        <button
          className="nm-guest-later"
          onClick={onDismiss}
        >
          Maybe later
        </button>
      )}

      <small>
        Free membership · Secure sign-in
      </small>
    </div>
  );
}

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
  const previous = useRef(null);
  const invited = useRef(false);

  const [locked, setLocked] = useState(false);
  const [invitation, setInvitation] = useState(false);
  const [error, setError] = useState('');

  logged.current = loggedIn;

  const id = String(url || '').match(
    /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
  )?.[1];

  const direct =
    !id && /\.(mp4|webm|m3u8)(?:[?#]|$)/i.test(url || '');

  const progressKey = 'pos:' + url;
  const guestKey = 'nm-guest:' + url;

  const saved = useRef(0);

  function pauseTracking() {
    previous.current = null;
    tracker.current?.sample(0, false);
    tracker.current?.flush();
  }

  function lockDirect() {
    video.current?.pause();
    setLocked(true);

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function sample(time, duration, playing) {
    if (!Number.isFinite(time)) return;

    tracker.current?.sample(time, playing);

    if (
      Number.isFinite(duration) &&
      duration > 0 &&
      duration - time < 30
    ) {
      try {
        localStorage.removeItem(progressKey);
      } catch {}
    } else if (time > 5) {
      write(localStorage, progressKey, time);
    }

    if (!playing || logged.current) {
      previous.current = null;
      return;
    }

    const now = performance.now();
    const old = previous.current;

    if (old) {
      const elapsed = (now - old.now) / 1000;
      const delta = time - old.time;

      if (
        elapsed > 0 &&
        elapsed < 10 &&
        delta > 0 &&
        delta <= elapsed * 3 + 0.5
      ) {
        guestSeconds.current += Math.min(elapsed, delta);
      }
    }

    previous.current = { now, time };

    if (direct) {
      write(sessionStorage, guestKey, guestSeconds.current);
    }

    if (guestSeconds.current >= GUEST_LIMIT) {
      if (direct) {
        lockDirect();
      } else if (!invited.current) {
        invited.current = true;
        setInvitation(true);
      }
    }
  }

  useEffect(() => {
    let stopped = false;
    let timer;

    saved.current = read(localStorage, progressKey);

    guestSeconds.current = direct
      ? read(sessionStorage, guestKey)
      : 0;

    previous.current = null;
    invited.current = false;

    setError('');
    setInvitation(false);

    setLocked(
      direct &&
      !logged.current &&
      guestSeconds.current >= GUEST_LIMIT
    );

    const t = playbackTracker(movieId, url);
    tracker.current = t;

    if (!movieId) {
      track('movie_click', { video_url: url });
    }

    const flush = () => t.flush();

    window.addEventListener('pagehide', flush);

    if (id) {
      loadYouTube().then(YT => {
        if (stopped || !box.current) return;

        const element = document.createElement('div');
        box.current.appendChild(element);

        player.current = new YT.Player(element, {
          videoId: id,
          width: '100%',
          height: '100%',

          playerVars: {
            autoplay: 1,
            controls: 1,
            rel: 0,
            playsinline: 1,
            fs: 1,
            start: Math.floor(saved.current),
            origin: location.origin
          },

          events: {
            onReady: () => {
              if (stopped) return;

              timer = setInterval(() => {
                const p = player.current;

                if (!p?.getCurrentTime) return;

                sample(
                  p.getCurrentTime(),
                  p.getDuration(),
                  p.getPlayerState() === 1
                );
              }, 1000);
            },

            onStateChange: e => {
              if (e.data !== 1) pauseTracking();
            },

            onError: () => {
              setError('This movie is unavailable for embedded playback.');
            }
          }
        });
      }).catch(e => {
        if (!stopped) setError(e.message);
      });
    }

    return () => {
      stopped = true;
      clearInterval(timer);
      t.flush();

      window.removeEventListener('pagehide', flush);

      player.current?.destroy?.();
      player.current = null;
      tracker.current = null;

      if (box.current) box.current.innerHTML = '';
    };
  }, [url, movieId]);

  useEffect(() => {
    if (loggedIn) {
      setInvitation(false);

      if (locked) {
        setLocked(false);
        video.current?.play()?.catch(() => {});
      }
    }
  }, [loggedIn, locked]);

  if (!id && !direct) {
    return <div className="player empty">Video unavailable</div>;
  }

  return (
    <div className="nm-player-wrapper">

      <div className="player">

        {direct ? (
          <video
            key={url}
            ref={video}
            className="frame"
            src={url}
            controls={!locked}
            autoPlay={!locked}
            playsInline
            onLoadedMetadata={e => {
              const position = read(localStorage, progressKey);
              const duration = e.target.duration;

              e.target.currentTime = Number.isFinite(duration)
                ? Math.min(position, duration)
                : position;

              if (
                !logged.current &&
                guestSeconds.current >= GUEST_LIMIT
              ) {
                lockDirect();
              }
            }}
            onPlay={() => {
              if (
                !logged.current &&
                guestSeconds.current >= GUEST_LIMIT
              ) {
                lockDirect();
              }
            }}
            onTimeUpdate={e => sample(
              e.target.currentTime,
              e.target.duration,
              !e.target.paused && !e.target.seeking
            )}
            onPause={pauseTracking}
            onSeeking={pauseTracking}
            onEnded={pauseTracking}
            onError={() => setError('Unable to load this video.')}
          />
        ) : (
          <div ref={box} className="frame"/>
        )}

      </div>

      {locked && direct && !loggedIn && (
        <div className="nm-locked-membership">
          <Membership locked onSignup={onSignup}/>
        </div>
      )}

      {id && invitation && !loggedIn && (
        <div className="nm-optional-membership">
          <Membership
            locked={false}
            onSignup={onSignup}
            onDismiss={() => setInvitation(false)}
          />
        </div>
      )}

      {error && (
        <p className="nm-player-error">{error}</p>
      )}

      {id && (
        <p className="nm-quality-hint">
          ⓘ Slow internet? Use the video player's
          quality settings where available.
        </p>
      )}

    </div>
  );
}
