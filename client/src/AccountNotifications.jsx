
import { useEffect, useState } from 'react';
import { call, API, headers } from './api.js';
import GoogleAuth from './GoogleAuth.jsx';
import './account-tools.css';

export default function AccountNotifications() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [message, setMessage] = useState('');

  const [reauth, setReauth] = useState(
    () => new URLSearchParams(
      location.search
    ).has('reauth')
  );

  const [verifyToken, setVerifyToken] = useState(
    () => new URLSearchParams(
      location.hash.slice(1)
    ).get('verify') || ''
  );

  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (verifyToken) {
      history.replaceState(
        {},
        '',
        location.pathname + location.search
      );
    }
  }, []);

  async function refresh() {
    const token = localStorage.getItem('token');

    if (!token) {
      setUser(null);
      setItems([]);
      setUnread(0);
      return;
    }

    try {
      const response = await fetch(
        API + '/notifications',
        { headers: headers() }
      );

      if (localStorage.getItem('token') !== token) {
        return;
      }

      if (response.status === 401) {
        localStorage.removeItem('token');
        location.reload();
        return;
      }

      if (!response.ok) return;

      const result = await response.json();

      setItems(result.items || []);
      setUnread(result.unread || 0);

      const account = await call('/me');

      if (localStorage.getItem('token') === token) {
        setUser(account);
      }

    } catch {
      // Temporary network failures do not sign users out.
    }
  }

  useEffect(() => {
    refresh();

    const timer = setInterval(refresh, 30000);

    window.addEventListener('focus', refresh);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  async function markRead() {
    try {
      await call('/notifications/read', 'POST');
      await refresh();
    } catch (e) {
      setMessage(e.message);
    }
  }

  async function resetSessions() {
    if (!confirm(
      'Sign out of NollyMovies on all devices?'
    )) return;

    try {
      await call(
        '/account/reset-sessions',
        'POST'
      );

      localStorage.removeItem('token');
      location.reload();

    } catch (e) {
      setMessage(e.message);
    }
  }

  async function verifyEmail() {
    setBusy(true);
    setMessage('');

    try {
      await call(
        '/account/verify-email',
        'POST',
        { token: verifyToken }
      );

      setVerified(true);

    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  function clearReauth() {
    const url = new URL(location.href);

    url.searchParams.delete('reauth');

    history.replaceState({}, '', url.href);
    setReauth(false);
  }

  return (
    <>
      {user && (
        <div className="account-notifications">

          <button
            className="account-bell"
            aria-label={`${unread} unread notifications`}
            onClick={() => {
              setOpen(!open);
              refresh();
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>

            {unread > 0 && (
              <span className="account-unread">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>

          {open && (
            <div className="account-notification-panel">
              <div className="account-heading">
                <h3>Notifications</h3>

                <button
                  className="btn"
                  onClick={markRead}
                >
                  Mark all read
                </button>

                <button
                  aria-label="Close notifications"
                  onClick={() => setOpen(false)}
                >
                  ×
                </button>
              </div>

              <div className="account-profile">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
                <span>{user.role || 'member'}</span>
              </div>

              {user.verification_deadline && (
                <div className="account-warning">
                  <strong>Email verification required</strong>

                  <p>
                    Verify by{' '}
                    {new Date(
                      user.verification_deadline
                    ).toLocaleString()}
                  </p>

                  <button
                    className="btn primary"
                    onClick={() => {
                      setOpen(false);
                      setReauth(true);
                    }}
                  >
                    Verify with Google
                  </button>

                  <small>
                    For other email addresses, use the
                    verification email sent by the administrator.
                  </small>
                </div>
              )}

              {!items.length && (
                <p className="account-empty">
                  You're all caught up.
                </p>
              )}

              {items.map(n => (
                <div
                  key={n.id}
                  className={
                    'account-notification-item ' +
                    (n.is_read ? '' : 'unread')
                  }
                >
                  <strong>{n.title}</strong>
                  <p>{n.message}</p>

                  <small>
                    {new Date(
                      n.created_at
                    ).toLocaleString()}
                  </small>

                  {n.link && n.link.startsWith('/') &&
                    !n.link.startsWith('//') && (
                    <a
                      className="btn"
                      href={n.link}
                    >
                      {n.link.startsWith('/movie/')
                        ? 'Watch movie'
                        : 'Continue'}
                    </a>
                  )}
                </div>
              ))}

              <button
                className="account-reset"
                onClick={resetSessions}
              >
                Sign out of all devices
              </button>

              {message && <p>{message}</p>}
            </div>
          )}
        </div>
      )}

      {reauth && (
        <GoogleAuth
          onClose={clearReauth}
          onDone={() => {
            clearReauth();
            location.reload();
          }}
        />
      )}

      {verifyToken && (
        <div className="overlay top">
          <div className="modal account-modal dash-form">
            <h2>Email verification</h2>

            {verified ? (
              <>
                <p>Your email has been verified.</p>

                <button
                  className="btn primary"
                  onClick={() => {
                    setVerifyToken('');
                    setReauth(true);
                  }}
                >
                  Continue with Google
                </button>
              </>
            ) : (
              <>
                <p>
                  Confirm that you want to verify
                  your NollyMovies email address.
                </p>

                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={verifyEmail}
                >
                  {busy ? 'Verifying…' : 'Verify email'}
                </button>
              </>
            )}

            {message && <p>{message}</p>}

            <button
              className="btn"
              onClick={() => setVerifyToken('')}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
