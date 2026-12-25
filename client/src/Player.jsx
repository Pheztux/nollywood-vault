import { useEffect, useRef, useState } from 'react';
import { playbackTracker, track } from './analytics.js';
import './player-upgrade.css';

const GUEST_LIMIT = 60;

const benefits = [
  'Save movies to your personal watchlist',
  'Continue watching where you stopped',
  'Comment and join movie discussions',
  'Request your favourite movies',
  'Discover movie recommendations',
  'Receive movie request notifications'
];

function getSaved(storage,key) {
  try {
    return Math.max(0,Number(storage.getItem(key)) || 0);
  } catch {
    return 0;
  }
}

function save(storage,key,value) {
  try {
    storage.setItem(key,String(value));
  } catch {}
}

let ytPromise;

function loadYouTube() {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (!ytPromise) {
    ytPromise = new Promise((resolve,reject) => {
      let script = document.getElementById('yt-api');

      if (!script) {
        script = document.createElement('script');
        script.id = 'yt-api';
        script.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(script);
      }

      const started = Date.now();

      const timer = setInterval(() => {
        if (window.YT?.Player) {
          clearInterval(timer);
          resolve(window.YT);
        } else if (Date.now()-started > 20000) {
          clearInterval(timer);
          reject(new Error('Unable to load YouTube player.'));
        }
      },200);
    }).catch(e => {
      ytPromise = null;
      throw e;
    });
  }

  return ytPromise;
}

function Membership({locked,onSignup,onDismiss}) {
  return (
    <div className="nm-member-dialog">

      {!locked && (
        <button
          className="nm-member-close"
          aria-label="Dismiss"
          onClick={onDismiss}
        >
          ×
        </button>
      )}

      <div className="nm-member-brand">
        NOLLYMOVIES
      </div>

      <div className="nm-member-symbol">
        {locked ? '🔒' : '🎬'}
      </div>

      <h2>
        {locked
          ? 'Sign in to continue watching'
          : 'Enjoy more with NollyMovies'}
      </h2>

      <p>
        {locked
          ? 'Your free preview has ended. Create your free account to continue.'
          : 'Join our Nollywood community for free.'}
      </p>

      <div className="nm-member-benefits">
        {benefits.map(b => (
          <div key={b}>
            <span>✓</span>
            {b}
          </div>
        ))}
      </div>

      <button
        className="nm-member-google"
        onClick={onSignup}
      >
        <b>G</b>
        Continue with Google
      </button>

      {!locked && (
        <button
          className="nm-member-later"
          onClick={onDismiss}
        >
          Maybe later
        </button>
      )}

      <small>
        100% free · Secure sign-in
      </small>

    </div>
  );
}

export default function Player({
  url,movieId,loggedIn,onSignup
}) {
  const box = useRef(null);
  const video = useRef(null);
  const player = useRef(null);
  const tracker = useRef(null);
  const logged = useRef(loggedIn);

  const watched = useRef(0);
  const last = useRef(null);
  const prompted = useRef(false);

  const [locked,setLocked] = useState(false);
  const [invite,setInvite] = useState(false);
  const [error,setError] = useState('');

  logged.current = loggedIn;

  const id = String(url || '').match(
    /(?:youtu\.be\/|[?&]v=|youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/)([\w-]{11})/
  )?.[1];

  const direct =
    !id && /\.(mp4|webm|m3u8)(?:[?#]|$)/i.test(url || '');

  const progressKey = 'pos:'+url;
  const guestKey = 'nm-guest:'+url;

  function exitFullscreen() {
    try {
      if (video.current?.webkitDisplayingFullscreen) {
        video.current.webkitExitFullscreen?.();
      }

      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {}
  }

  function lock() {
    video.current?.pause();
    setLocked(true);
    exitFullscreen();
  }

  function stopSample() {
    last.current = null;
    tracker.current?.sample(0,false);
    tracker.current?.flush();
  }

  function sample(time,duration,playing) {
    if (!Number.isFinite(time)) return;

    tracker.current?.sample(time,playing);

    if (
      Number.isFinite(duration) &&
      duration > 0 &&
      duration-time < 30
    ) {
      localStorage.removeItem(progressKey);
    } else if (time > 5) {
      save(localStorage,progressKey,time);
    }

    if (logged.current || !playing) {
      last.current = null;
      return;
    }

    const now = performance.now();

    if (last.current) {
      const elapsed = (now-last.current.now)/1000;
      const delta = time-last.current.time;

      if (
        elapsed > 0 &&
        elapsed < 10 &&
        delta > 0 &&
        delta <= elapsed*3+0.5
      ) {
        watched.current += Math.min(elapsed,delta);
      }
    }

    last.current = {now,time};

    if (direct) {
      save(sessionStorage,guestKey,watched.current);
    }

    if (watched.current >= GUEST_LIMIT) {
      if (direct) {
        lock();
      } else if (!prompted.current) {
        prompted.current = true;
        setInvite(true);
      }
    }
  }

  useEffect(() => {
    let cancelled = false;
    let timer;

    const saved = getSaved(localStorage,progressKey);

    watched.current = direct
      ? getSaved(sessionStorage,guestKey)
      : 0;

    last.current = null;
    prompted.current = false;

    setError('');
    setInvite(false);
    setLocked(
      direct &&
      !logged.current &&
      watched.current >= GUEST_LIMIT
    );

    const t = playbackTracker(movieId,url);
    tracker.current = t;

    if (!movieId) {
      track('movie_click',{video_url:url});
    }

    const flush = () => t.flush();

    window.addEventListener('pagehide',flush);

    if (id) {
      loadYouTube().then(YT => {
        if (cancelled || !box.current) return;

        const node = document.createElement('div');
        box.current.appendChild(node);

        player.current = new YT.Player(node,{
          videoId:id,
          width:'100%',
          height:'100%',

          playerVars:{
            autoplay:1,
            controls:1,
            rel:0,
            playsinline:1,
            fs:1,
            start:Math.floor(saved),
            origin:location.origin
          },

          events:{
            onReady:() => {
              if (cancelled) return;

              timer = setInterval(() => {
                const p = player.current;

                if (!p?.getCurrentTime) return;

                sample(
                  p.getCurrentTime(),
                  p.getDuration(),
                  p.getPlayerState() === 1
                );
              },1000);
            },

            onStateChange:e => {
              if (e.data !== 1) stopSample();
            },

            onError:() => setError(
              'This movie is unavailable for embedded playback.'
            )
          }
        });
      }).catch(e => {
        if (!cancelled) setError(e.message);
      });
    }

    return () => {
      cancelled = true;
      clearInterval(timer);
      t.flush();

      window.removeEventListener('pagehide',flush);

      player.current?.destroy?.();
      player.current = null;
      tracker.current = null;

      if (box.current) box.current.innerHTML = '';
    };
  },[url,movieId]);

  useEffect(() => {
    if (loggedIn) {
      setInvite(false);

      if (locked) {
        setLocked(false);
        video.current?.play()?.catch(() => {});
      }
    }
  },[loggedIn,locked]);

  if (!id && !direct) {
    return <div className="player empty">Video unavailable</div>;
  }

  return (
    <div className="nm-player-wrapper">

      <div className="player nm-player-stage">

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
              const position = getSaved(
                localStorage,progressKey
              );

              e.target.currentTime =
                Number.isFinite(e.target.duration)
                  ? Math.min(position,e.target.duration)
                  : position;

              if (
                !logged.current &&
                watched.current >= GUEST_LIMIT
              ) lock();
            }}
            onPlay={() => {
              if (
                !logged.current &&
                watched.current >= GUEST_LIMIT
              ) lock();
            }}
            onTimeUpdate={e => sample(
              e.target.currentTime,
              e.target.duration,
              !e.target.paused && !e.target.seeking
            )}
            onPause={stopSample}
            onSeeking={stopSample}
            onEnded={stopSample}
            onError={() => setError('Unable to load video.')}
          />
        ) : (
          <div className="frame" ref={box}/>
        )}

        {direct && locked && !loggedIn && (
          <div
            className="nm-member-overlay"
            role="dialog"
            aria-label="Sign in to continue watching"
          >
            <Membership
              locked
              onSignup={() => {
                exitFullscreen();
                onSignup();
              }}
            />
          </div>
        )}

      </div>

      {id && invite && !loggedIn && (
        <div className="nm-member-invitation">
          <Membership
            locked={false}
            onSignup={onSignup}
            onDismiss={() => setInvite(false)}
          />
        </div>
      )}

      {error && (
        <p className="nm-player-error">{error}</p>
      )}

    </div>
  );
}
