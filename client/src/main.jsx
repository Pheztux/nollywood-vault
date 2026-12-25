import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';

import './style.css';

import App from './App.jsx';
import Admin from './Admin.jsx';
import Landing from './Landing.jsx';
import GoogleAuth from './GoogleAuth.jsx';
import MovieAssistant from './MovieAssistant.jsx';
import AdminExports from './AdminExports.jsx';

import { call } from './api.js';

import {
  consentChoice,
  setConsent,
  track
} from './analytics.js';

import './refinements.css';
import './features.css';
import './layout-upgrade.css';
import './admin-exports.css';

class Catch extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    return this.state.error ? (
      <div style={{
        padding: 30,
        textAlign: 'center'
      }}>
        <h2>Something went wrong</h2>

        <p style={{ margin: 20 }}>
          Please refresh the page and try again.
        </p>

        <button
          className="btn primary"
          onClick={() => location.reload()}
        >
          Refresh
        </button>
      </div>
    ) : this.props.children;
  }
}

function AdminGate() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signIn, setSignIn] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem('token')) {
      setLoading(false);
      setSignIn(true);
      return;
    }

    call('/me')
      .then(setUser)
      .catch(() => {
        localStorage.removeItem('token');
        setSignIn(true);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="loading">
        Checking access…
      </div>
    );
  }

  if (user?.admin) {
    return (
      <>
        <Admin />
        <AdminExports />
      </>
    );
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'grid',
      placeContent: 'center',
      textAlign: 'center',
      gap: 20,
      padding: 25
    }}>
      <div className="nm-logo">
        NOLLYMOVIES
      </div>

      <h2>Administrator access</h2>

      <p>
        {user
          ? 'This account does not have administrator access.'
          : 'Sign in with your administrator Google account.'}
      </p>

      <button
        className="btn primary"
        onClick={() => {
          localStorage.removeItem('token');
          setUser(null);
          setSignIn(true);
        }}
      >
        Continue with Google
      </button>

      <a href="/?browse">Return to movies</a>

      {signIn && (
        <GoogleAuth
          onClose={() => setSignIn(false)}
          onDone={u => {
            setUser(u);
            setSignIn(false);
          }}
        />
      )}
    </div>
  );
}

function PrivacyControls() {
  const [open, setOpen] = useState(
    () => consentChoice() === null
  );

  const choose = value => {
    const previous = consentChoice();

    setConsent(value);
    setOpen(false);

    if (value && previous !== 'yes') {
      const path = location.pathname.match(
        /^\/movie\/(\d+)\/?$/
      );

      const id = Number(
        path?.[1] ||
        new URLSearchParams(
          location.search
        ).get('movie')
      ) || null;

      track('page_view', { movie_id: id });

      if (id) {
        track('movie_click', { movie_id: id });
      }
    }
  };

  return (
    <>
      <button
        className="nm-privacy-settings"
        onClick={() => setOpen(true)}
      >
        Privacy and analytics preferences
      </button>

      {open && (
        <div className="nm-privacy-banner">

          <h3>Your privacy choices</h3>

          <p>
            Optional analytics help us understand which
            movies people enjoy. We record page visits,
            playback activity, approximate location,
            device type and a temporary pseudonymous
            IP identifier.
          </p>

          <p>
            We do not store full IP addresses in our
            analytics database. Analytics are retained
            for up to 90 days. You can decline without
            losing access to movies.
          </p>

          <div className="nm-privacy-buttons">

            <button
              className="btn primary"
              onClick={() => choose(true)}
            >
              Accept analytics
            </button>

            <button
              className="btn"
              onClick={() => choose(false)}
            >
              Decline analytics
            </button>

            <a
              className="btn"
              href="/?page=policy"
            >
              Privacy policy
            </a>

          </div>
        </div>
      )}
    </>
  );
}

function LandingScreen() {
  useEffect(() => {
    track('page_view');

    const page = new URLSearchParams(
      location.search
    ).get('page');

    if (!page) {
      call('/settings').then(s => {
        document.title =
          s.seo_title || 'NollyMovies';

        for (const [name, value] of [
          ['description', s.seo_description],
          ['keywords', s.seo_keywords]
        ]) {
          let el = document.head.querySelector(
            `meta[name="${name}"]`
          );

          if (!el) {
            el = document.createElement('meta');
            el.name = name;
            document.head.appendChild(el);
          }

          el.content = value || '';
        }
      }).catch(() => {});
    }
  }, []);

  const policy =
    new URLSearchParams(
      location.search
    ).get('page') === 'policy';

  return (
    <>
      <Landing />

      {policy && (
        <section className="nm-privacy-info">

          <h2>Optional website analytics</h2>

          <p>
            If you consent, NollyMovies records page
            visits, movie selections, playback starts,
            viewing duration, approximate IP-based
            country and city, browser and device type.
          </p>

          <p>
            We use a daily pseudonymous IP identifier
            rather than storing full IP addresses.
            Hosting providers may separately process
            IP addresses according to their policies.
          </p>

          <p>
            Analytics are retained for up to 90 days
            and are not linked to registered user
            identities.
          </p>

          <p>
            You can change your privacy preferences
            at any time. Movie requests are stored
            with your account so the administrator
            can manage them.
          </p>

        </section>
      )}
    </>
  );
}

const params = new URLSearchParams(
  location.search
);

const isAdmin = params.has('admin');

const isBrowse =
  params.has('browse') ||
  /^\/movie\/\d+\/?$/.test(location.pathname);

ReactDOM.createRoot(
  document.getElementById('root')
).render(
  <Catch>
    {isAdmin ? (
      <AdminGate />
    ) : (
      <>
        {isBrowse
          ? <App />
          : <LandingScreen />}

        <PrivacyControls />

        {isBrowse && <MovieAssistant />}
      </>
    )}
  </Catch>
);
