import AudienceTracker from './AudienceTracker.jsx';
import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';

import './style.css';

import App from './App.jsx';
import Admin from './Admin.jsx';
import Landing from './Landing.jsx';
import PublicPages from './PublicPages.jsx';
import GoogleAuth from './GoogleAuth.jsx';
import MovieAssistant from './MovieAssistant.jsx';
import AdminExports from './AdminExports.jsx';
import AccountNotifications from './AccountNotifications.jsx';

import { call, API } from './api.js';

import {
  consentChoice,
  setConsent,
  track
} from './analytics.js';

import './refinements.css';
import './features.css';
import './layout-upgrade.css';
import './admin-exports.css';
import './account-tools.css';

class Catch extends React.Component {
  state = { error:null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    return this.state.error ? (
      <div style={{
        padding:30,
        textAlign:'center'
      }}>
        <h2>Something went wrong</h2>

        <p style={{margin:20}}>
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
  const [user,setUser] = useState(null);
  const [loading,setLoading] = useState(true);
  const [signIn,setSignIn] = useState(false);
  const [error,setError] = useState('');

  useEffect(() => {
    let active = true;

    async function checkAccess() {
      const token = localStorage.getItem('token');

      if (!token) {
        if (active) {
          setLoading(false);
          setSignIn(true);
        }

        return;
      }

      try {
        const response = await fetch(API+'/me',{
          headers:{
            Authorization:`Bearer ${token}`
          },
          cache:'no-store'
        });

        if (!active) return;

        if (response.status === 401) {
          localStorage.removeItem('token');
          setSignIn(true);
          return;
        }

        if (!response.ok) {
          throw new Error(
            'Unable to verify administrator access.'
          );
        }

        setUser(await response.json());

      } catch (err) {
        if (active) {
          setError(
            err.message || 'Unable to connect to the server.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    checkAccess();

    return () => {
      active = false;
    };
  },[]);

  if (loading) {
    return <div className="loading">Checking access…</div>;
  }

  const staff = [
    'moderator','editor','admin','superadmin'
  ];

  if (user?.admin && staff.includes(user.role)) {
    return (
      <>
        <Admin user={user}/>

        {['admin','superadmin'].includes(user.role) && (
          <AdminExports/>
        )}

        <AccountNotifications/>
      </>
    );
  }

  return (
    <div style={{
      minHeight:'100vh',
      display:'grid',
      placeContent:'center',
      textAlign:'center',
      gap:20,
      padding:25
    }}>
      <div className="nm-logo">NOLLYMOVIES</div>

      <h2>Administrator access</h2>

      <p>
        {user
          ? 'This account does not have administrator access.'
          : 'Sign in with your administrator Google account.'}
      </p>

      {error && (
        <p style={{color:'#ff8585'}}>{error}</p>
      )}

      <button
        className="btn primary"
        onClick={() => {
          localStorage.removeItem('token');
          setUser(null);
          setError('');
          setSignIn(true);
        }}
      >
        Continue with Google
      </button>

      {error && (
        <button
          className="btn"
          onClick={() => location.reload()}
        >
          Retry connection
        </button>
      )}

      <a href="/?browse">Return to movies</a>

      {signIn && (
        <GoogleAuth
          onClose={() => setSignIn(false)}
          onDone={u => {
            setUser(u);
            setSignIn(false);
            setError('');
          }}
        />
      )}
    </div>
  );
}

function PrivacyControls() {
  const [open,setOpen] = useState(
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
        new URLSearchParams(location.search).get('movie')
      ) || null;

      track('page_view',{movie_id:id});

      if (id) {
        track('movie_click',{movie_id:id});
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

            <a className="btn" href="/?page=policy">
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
        document.title = s.seo_title || 'NollyMovies';

        for (const [name,value] of [
          ['description',s.seo_description],
          ['keywords',s.seo_keywords]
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
  },[]);

  const policy =
    new URLSearchParams(location.search).get('page') === 'policy';

  return (
    <>
      <Landing/>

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
            Analytics are retained for up to 90 days,
            subject to the operation of our retention
            cleanup, and are not linked to registered
            user identities.
          </p>

          <p>
            You can change your privacy preferences
            at any time. Movie requests are stored
            with your account so the administrator
            can manage them.
          </p>

          <h2 style={{marginTop:25}}>
            Account security and administration
          </h2>

          <p>
            We maintain account status, privileges,
            registration dates, login activity and
            verification information to operate
            and protect NollyMovies.
          </p>

          <p>
            Administrators may restrict accounts
            for abuse, security concerns or violations
            of our website terms.
          </p>

          <p>
            Account-management actions are recorded
            in an administrator audit log.
          </p>

          <h2 style={{marginTop:25}}>
            Notifications and emails
          </h2>

          <p>
            Registered users may receive notifications
            about movie requests, account verification,
            account security and administrative updates.
          </p>

          <p>
            Where email delivery is enabled, an email
            service provider may process your email
            address and related account messages to
            deliver invitations, verification and
            recovery emails.
          </p>

          <p>
            You can sign out of all devices from
            your account notification panel.
          </p>

        </section>
      )}
    </>
  );
}

const params = new URLSearchParams(location.search);

const isAdmin = params.has('admin');

const isBrowse =
  params.has('browse') ||
  params.has('movie') ||
  /^\/movie\/\d+\/?$/.test(location.pathname);

ReactDOM.createRoot(
  document.getElementById('root')
).render(
  <Catch>
    {isAdmin ? (
      <AdminGate/>
    ) : (
      <>
        {params.has('page')
  ? <PublicPages/>
  : isBrowse
    ? <App/>
    : <LandingScreen/>
}

        <PrivacyControls/>
        <AudienceTracker/>

        <AccountNotifications/>

        {isBrowse && <MovieAssistant/>}
      </>
    )}
  </Catch>
);
