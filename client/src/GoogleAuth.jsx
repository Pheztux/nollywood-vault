import { useEffect, useRef, useState } from 'react';
import { call } from './api.js';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;

let googlePromise;
let turnstilePromise;

function loadGoogle() {
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }

  if (googlePromise) return googlePromise;

  googlePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');

    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;

    script.onload = resolve;

    script.onerror = () => {
      script.remove();
      googlePromise = null;
      reject(new Error('Unable to load Google Sign-in'));
    };

    document.head.appendChild(script);
  });

  return googlePromise;
}

function loadTurnstile() {
  if (window.turnstile?.render) {
    return Promise.resolve();
  }

  if (turnstilePromise) return turnstilePromise;

  turnstilePromise = new Promise((resolve, reject) => {
    window.nollyTurnstileLoaded = () => {
      resolve();
    };

    const script = document.createElement('script');

    script.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js' +
      '?onload=nollyTurnstileLoaded&render=explicit';

    script.async = true;

    script.onerror = () => {
      script.remove();
      turnstilePromise = null;

      reject(
        new Error('Unable to load Cloudflare security check')
      );
    };

    document.head.appendChild(script);
  });

  return turnstilePromise;
}

export default function GoogleAuth({ onClose, onDone }) {
  const captchaBox = useRef(null);
  const googleBox = useRef(null);
  const widget = useRef(null);
  const token = useRef('');
  const busy = useRef(false);
  const done = useRef(onDone);
  const mounted = useRef(false);

  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  done.current = onDone;

  const reset = () => {
    token.current = '';
    setReady(false);

    if (widget.current !== null) {
      window.turnstile?.reset(widget.current);
    }
  };

  useEffect(() => {
    mounted.current = true;
    let active = true;

    if (!CLIENT_ID || !SITE_KEY) {
      setError('Authentication environment variables are missing.');
      setLoading(false);

      return () => {
        mounted.current = false;
      };
    }

    Promise.all([
      loadGoogle(),
      loadTurnstile()
    ])
      .then(() => {
        if (!active || !captchaBox.current) return;

        widget.current = window.turnstile.render(
          captchaBox.current,
          {
            sitekey: SITE_KEY,
            theme: 'dark',
            action: 'google_login',

            callback: value => {
              token.current = value;
              setReady(true);
              setError('');
            },

            'expired-callback': () => {
              token.current = '';
              setReady(false);
            },

            'error-callback': () => {
              token.current = '';
              setReady(false);
              setError(
                'Security verification failed. Please retry.'
              );
            }
          }
        );

        setLoading(false);
      })
      .catch(err => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      mounted.current = false;

      if (widget.current !== null) {
        window.turnstile?.remove(widget.current);
        widget.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!ready || !googleBox.current) return;

    const el = googleBox.current;

    el.innerHTML = '';

    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      auto_select: false,
      ux_mode: 'popup',

      callback: async response => {
        if (!mounted.current || busy.current) return;

        if (!token.current) {
          setError('Complete the security check first.');
          return;
        }

        busy.current = true;

        setWorking(true);
        setError('');

        try {
          const data = await call(
            '/auth/google',
            'POST',
            {
              credential: response.credential,
              captchaToken: token.current
            }
          );

          if (!mounted.current) return;

          localStorage.setItem('token', data.token);

          done.current(data.user);

        } catch (err) {
          if (mounted.current) {
            reset();
            setError(err.message);
          }

        } finally {
          busy.current = false;

          if (mounted.current) {
            setWorking(false);
          }
        }
      }
    });

    window.google.accounts.id.renderButton(el, {
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'pill',
      logo_alignment: 'left',
      width: Math.min(300, window.innerWidth - 90)
    });

    return () => {
      el.innerHTML = '';
    };
  }, [ready]);

  return (
    <div className="overlay top">
      <div className="modal nm-google-auth">

        <button
          className="close"
          aria-label="Close"
          onClick={onClose}
        >
          ×
        </button>

        <div
          className="nm-logo"
          style={{ marginBottom: 22 }}
        >
          NOLLYMOVIES
        </div>

        <h2>Welcome to NollyMovies</h2>

        <p>
          Sign in securely with your Google account.
          No password required.
        </p>

        {loading && (
          <p>Loading security verification…</p>
        )}

        <div
          className="nm-captcha"
          ref={captchaBox}
        />

        {!loading && !ready && !error && (
          <p>Complete the security check to continue.</p>
        )}

        {ready && (
          <div
            className="nm-google-button"
            ref={googleBox}
            style={{
              pointerEvents: working ? 'none' : 'auto',
              opacity: working ? 0.5 : 1
            }}
          />
        )}

        {working && <p>Signing you in…</p>}

        {error && (
          <>
            <p style={{ color: '#ff7777' }}>
              {error}
            </p>

            {widget.current !== null && (
              <button
                className="btn"
                onClick={reset}
              >
                Retry security check
              </button>
            )}
          </>
        )}

        <small style={{ color: '#888' }}>
          Protected by Google and Cloudflare Turnstile.
        </small>

        <p style={{ marginTop: 18, fontSize: 12 }}>
          <a href="/?page=terms">Terms of Service</a>
          {' · '}
          <a href="/?page=policy">Privacy Policy</a>
        </p>
      </div>
    </div>
  );
}
