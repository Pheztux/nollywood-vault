import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import './style.css';
import App from './App.jsx';
import Admin from './Admin.jsx';
import Landing from './Landing.jsx';
import GoogleAuth from './GoogleAuth.jsx';
import { call } from './api.js';
import './refinements.css';

class Catch extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    return this.state.error ? (
      <div style={{ padding: 30, textAlign: 'center' }}>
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
    return <div className="loading">Checking access…</div>;
  }

  if (user?.admin) return <Admin />;

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeContent: 'center',
        textAlign: 'center',
        gap: 20,
        padding: 25
      }}
    >
      <div className="nm-logo">NOLLYMOVIES</div>

      <h2>Administrator access</h2>

      <p>
        {user
          ? 'This Google account does not have administrator access.'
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

const params = new URLSearchParams(location.search);

const Screen = params.has('admin')
  ? AdminGate
  : params.has('browse')
    ? App
    : Landing;

ReactDOM.createRoot(
  document.getElementById('root')
).render(
  <Catch>
    <Screen />
  </Catch>
);
