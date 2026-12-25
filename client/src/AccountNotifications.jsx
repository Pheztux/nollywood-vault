
import { useEffect, useRef, useState } from 'react';
import { call, API } from './api.js';
import GoogleAuth from './GoogleAuth.jsx';
import './account-tools.css';

export default function AccountNotifications() {
  const [open,setOpen] = useState(false);
  const [user,setUser] = useState(null);
  const [items,setItems] = useState([]);
  const [unread,setUnread] = useState(0);
  const [message,setMessage] = useState('');

  const [reauth,setReauth] = useState(
    () => new URLSearchParams(
      location.search
    ).has('reauth')
  );

  const [verifyToken,setVerifyToken] = useState(
    () => new URLSearchParams(
      location.hash.slice(1)
    ).get('verify') || ''
  );

  const [verified,setVerified] = useState(false);
  const [busy,setBusy] = useState(false);

  const refreshing = useRef(false);
  const verificationFlow = useRef(false);
  const previousToken = useRef(null);

  verificationFlow.current = !!verifyToken || reauth;

  useEffect(() => {
    if (verifyToken) {
      history.replaceState(
        {},
        '',
        location.pathname + location.search
      );
    }
  },[]);

  function clearAccount() {
    setUser(null);
    setItems([]);
    setUnread(0);
    setOpen(false);
  }

  function expired(token) {
    if (localStorage.getItem('token') !== token) return;

    localStorage.removeItem('token');

    previousToken.current = null;
    clearAccount();

    if (!verificationFlow.current) {
      location.reload();
    }
  }

  async function refresh() {
    if (refreshing.current) return;

    const token = localStorage.getItem('token');

    previousToken.current = token;

    if (!token) {
      clearAccount();
      return;
    }

    refreshing.current = true;

    const headers = {
      Authorization:`Bearer ${token}`
    };

    try {
      const response = await fetch(
        API+'/notifications',
        {
          headers,
          cache:'no-store'
        }
      );

      if (localStorage.getItem('token') !== token) {
        return;
      }

      if (response.status === 401) {
        expired(token);
        return;
      }

      if (!response.ok) return;

      const result = await response.json();

      if (localStorage.getItem('token') !== token) {
        return;
      }

      setItems(result.items || []);
      setUnread(result.unread || 0);

      const accountResponse = await fetch(
        API+'/me',
        {
          headers,
          cache:'no-store'
        }
      );

      if (localStorage.getItem('token') !== token) {
        return;
      }

      if (accountResponse.status === 401) {
        expired(token);
        return;
      }

      if (accountResponse.ok) {
        const account = await accountResponse.json();

        if (localStorage.getItem('token') === token) {
          setUser(account);
        }
      }

    } catch {
      // Temporary network failures do not
      // automatically sign users out.

    } finally {
      refreshing.current = false;
    }
  }

  useEffect(() => {
    refresh();

    const timer = setInterval(refresh,30000);

    const tokenTimer = setInterval(() => {
      const token = localStorage.getItem('token');

      if (token !== previousToken.current) {
        clearAccount();
        refresh();
      }
    },1000);

    window.addEventListener('focus',refresh);
    window.addEventListener('storage',refresh);

    return () => {
      clearInterval(timer);
      clearInterval(tokenTimer);

      window.removeEventListener('focus',refresh);
      window.removeEventListener('storage',refresh);
    };
  },[]);

  async function markRead() {
    try {
      await call('/notifications/read','POST');

      setItems(old => old.map(n => ({
        ...n,is_read:true
      })));

      setUnread(0);

    } catch (e) {
      setMessage(e.message);
    }
  }

  async function resetSessions() {
    if (!confirm(
      'Sign out of NollyMovies on all devices?'
    )) return;

    try {
      await call('/account/reset-sessions','POST');

      localStorage.removeItem('token');

      clearAccount();

      location.reload();

    } catch (e) {
      setMessage(e.message);
    }
  }

  async function verifyEmail() {
    if (busy) return;

    setBusy(true);
    setMessage('');

    try {
      await call(
        '/account/verify-email',
        'POST',
        {token:verifyToken}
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

    history.replaceState({},'',url.href);

    setReauth(false);
  }

  function safeLink(link) {
    if (
      typeof link !== 'string' ||
      !link.startsWith('/') ||
      link.startsWith('//') ||
      link.includes('\\')
    ) return null;

    try {
      const url = new URL(link,location.origin);

      return url.origin === location.origin
        ? url.pathname + url.search + url.hash
        : null;

    } catch {
      return null;
    }
  }

  return (
    <>
      {user && (
        <div className="account-notifications">

          <button
            className="account-bell"
            title="Notifications"
            aria-label={`${unread} unread notifications`}
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
              setMessage('');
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
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>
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

                <span>
                  {user.role || 'member'}
                </span>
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
                    If your email cannot be verified
                    through Google, use the verification
                    email sent by the administrator.
                  </small>
                </div>
              )}

              {!items.length && (
                <p className="account-empty">
                  You're all caught up.
                </p>
              )}

              {items.map(n => {
                const link = safeLink(n.link);

                return (
                  <div
                    key={n.id}
                    className={'account-notification-item '+
                      (n.is_read ? '' : 'unread')}
                  >
                    <strong>{n.title}</strong>
                    <p>{n.message}</p>

                    <small>
                      {new Date(
                        n.created_at
                      ).toLocaleString()}
                    </small>

                    {link && (
                      <a className="btn" href={link}>
                        {link.startsWith('/movie/')
                          ? 'Watch movie'
                          : 'Continue'}
                      </a>
                    )}
                  </div>
                );
              })}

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

            <div className="nm-logo">
              NOLLYMOVIES
            </div>

            <h2>Email verification</h2>

            {verified ? (
              <>
                <p>
                  Your email has been verified successfully.
                </p>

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
