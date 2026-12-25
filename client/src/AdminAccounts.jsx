
import { useEffect, useState } from 'react';
import { call } from './api.js';
import './account-tools.css';

const ROLES = [
  'member', 'vip', 'moderator', 'editor', 'admin'
];

const date = value =>
  value ? new Date(value).toLocaleString() : '—';

function CSV(rows, filename) {
  if (!rows.length) return;

  const keys = Object.keys(rows[0]);

  const cell = v => {
    let s = typeof v === 'object' && v !== null
      ? JSON.stringify(v)
      : String(v ?? '');

    if (/^\s*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) {
      s = "'" + s;
    }

    return '"' + s.replace(/"/g, '""') + '"';
  };

  const content = [
    keys.map(cell).join(','),
    ...rows.map(r =>
      keys.map(k => cell(r[k])).join(',')
    )
  ].join('\r\n');

  const url = URL.createObjectURL(
    new Blob(['\uFEFF', content], {
      type: 'text/csv;charset=utf-8'
    })
  );

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function UsersPanel({ user }) {
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [days, setDays] = useState(7);
  const [role, setRole] = useState('member');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [invite, setInvite] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  const [audit, setAudit] = useState(null);

  async function load() {
    const data = await call('/admin/users');

    setUsers(data);

    setSelected(old =>
      old
        ? data.find(u => u.id === old.id) || null
        : null
    );
  }

  useEffect(() => {
    load().catch(e => setNotice(e.message));
  }, []);

  async function action(name, extra = {}) {
    if (!selected || busy) return;

    if (
      !window.confirm(
        `Apply ${name.replaceAll('_', ' ')} to ${selected.name}?`
      )
    ) return;

    setBusy(true);
    setNotice('');

    try {
      const result = await call(
        `/admin/users/${selected.id}/action`,
        'POST',
        { action: name, ...extra }
      );

      await load();

      setNotice(
        result.emailSent === false
          ? 'Action saved, but the email was not delivered.'
          : result.emailSent === true
            ? 'Action saved and email sent.'
            : 'Account updated successfully.'
      );

      setTitle('');
      setMessage('');

    } catch (e) {
      setNotice(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function add(e) {
    e.preventDefault();
    setBusy(true);

    try {
      const result = await call(
        '/admin/users',
        'POST',
        { name, email }
      );

      setInvite(false);
      setName('');
      setEmail('');

      await load();

      setNotice(
        result.emailSent
          ? 'User created and invitation sent.'
          : 'User created. Email delivery unavailable; share the website link manually.'
      );

    } catch (e) {
      setNotice(e.message);
    } finally {
      setBusy(false);
    }
  }

  const filtered = users.filter(u =>
    `${u.name} ${u.email} ${u.role}`
      .toLowerCase()
      .includes(query.toLowerCase()) &&
    (!status || u.status === status)
  );

  return (
    <section className="dash-panel account-tools">
      <div className="account-heading">
        <div>
          <h2>User management</h2>
          <p>{users.length} accounts loaded</p>
        </div>

        <button
          className="btn primary"
          onClick={() => setInvite(!invite)}
        >
          + Add user
        </button>
      </div>

      <div className="account-stats">
        {[
          ['Total users', users.length],
          ['Active', users.filter(u => u.status === 'Active').length],
          ['Blocked', users.filter(u => u.blocked).length],
          ['Suspended', users.filter(u => u.status === 'Suspended').length]
        ].map(([label, count]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{count}</strong>
          </div>
        ))}
      </div>

      <div className="dash-toolbar">
        <input
          placeholder="Search name, email or role"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />

        <select
          value={status}
          onChange={e => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {[
            'Active', 'Blocked', 'Suspended',
            'Verification required',
            'Awaiting registration'
          ].map(s => <option key={s}>{s}</option>)}
        </select>

        <button
          className="btn"
          onClick={() =>
            CSV(filtered, 'nollymovies-users.csv')
          }
        >
          Export CSV
        </button>

        <button
          className="btn"
          onClick={() =>
            call('/admin/audit')
              .then(setAudit)
              .catch(e => setNotice(e.message))
          }
        >
          Audit log
        </button>

        <button
          className="btn"
          onClick={() =>
            load().catch(e => setNotice(e.message))
          }
        >
          Refresh
        </button>
      </div>

      {notice && (
        <div className="dash-message">{notice}</div>
      )}

      {invite && (
        <form
          className="account-card dash-form"
          onSubmit={add}
        >
          <h3>Add or invite a user</h3>

          <input
            required
            placeholder="Full name"
            value={name}
            onChange={e => setName(e.target.value)}
          />

          <input
            required
            type="email"
            placeholder="Email address"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />

          <button
            className="btn primary"
            disabled={busy}
          >
            Create account invitation
          </button>

          <small>
            The user must still authenticate with their
            own Google account.
          </small>
        </form>
      )}

      <div className="dash-table-wrap">
        <table className="dash-table">
          <thead>
            <tr>
              {[
                'User', 'Role', 'Status',
                'Registered', 'Last active', 'Action'
              ].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>

          <tbody>
            {filtered.map(u => (
              <tr key={u.id}>
                <td>
                  <strong>{u.name}</strong>
                  <small className="account-email">
                    {u.email}
                  </small>
                </td>

                <td>{u.role}</td>

                <td>
                  <span className={
                    'account-status ' +
                    (
                      u.status === 'Active'
                        ? 'green'
                        : u.blocked
                          ? 'red'
                          : 'amber'
                    )
                  }>
                    {u.status}
                  </span>
                </td>

                <td>{date(u.created_at)}</td>
                <td>{date(u.last_active_at)}</td>

                <td>
                  <button
                    className="btn"
                    disabled={!u.manageable}
                    onClick={() => {
                      setSelected(u);
                      setRole(u.role);
                    }}
                  >
                    {u.protected ? 'Protected' : 'Manage'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="overlay">
          <div className="modal account-modal dash-form">
            <button
              className="close"
              onClick={() => setSelected(null)}
            >
              ×
            </button>

            <h2>{selected.name}</h2>
            <p>{selected.email}</p>

            <div className="account-card">
              <p>Role: {selected.role}</p>
              <p>Status: {selected.status}</p>
              <p>Verified: {date(selected.verified_at)}</p>
              <p>
                Verification deadline:{' '}
                {date(selected.verification_deadline)}
              </p>
              <p>
                Suspension ends:{' '}
                {date(selected.suspended_until)}
              </p>
            </div>

            <div className="account-actions">
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => action(
                  selected.blocked
                    ? 'unblock'
                    : 'block'
                )}
              >
                {selected.blocked
                  ? 'Unblock account'
                  : 'Block account'}
              </button>

              <button
                className="btn"
                disabled={busy}
                onClick={() => action('reset_sessions')}
              >
                Reset all login sessions
              </button>

              <button
                className="btn"
                disabled={busy}
                onClick={() => action('verify')}
              >
                Require verification — 24 hours
              </button>

              <button
                className="btn"
                disabled={busy}
                onClick={() => action('cancel_verification')}
              >
                Cancel verification requirement
              </button>

              <button
                className="btn"
                disabled={busy}
                onClick={() => action('recovery_email')}
              >
                Send recovery email
              </button>
            </div>

            <h3>Temporary suspension</h3>

            <div className="dash-toolbar">
              <select
                value={days}
                onChange={e => setDays(Number(e.target.value))}
              >
                {[1,3,7,14,30,60,90,365].map(d => (
                  <option key={d} value={d}>
                    {d} day(s)
                  </option>
                ))}
              </select>

              <button
                className="btn danger"
                disabled={busy}
                onClick={() => action('suspend', { days })}
              >
                Suspend
              </button>

              <button
                className="btn"
                disabled={busy}
                onClick={() => action('unsuspend')}
              >
                End suspension
              </button>
            </div>

            {user?.role === 'superadmin' && (
              <>
                <h3>User privileges</h3>

                <select
                  value={role}
                  onChange={e => setRole(e.target.value)}
                >
                  {ROLES.map(r => (
                    <option key={r}>{r}</option>
                  ))}
                </select>

                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() => action('role', { role })}
                >
                  Save privileges
                </button>
              </>
            )}

            <h3>Send notification</h3>

            <input
              placeholder="Notification title"
              maxLength={120}
              value={title}
              onChange={e => setTitle(e.target.value)}
            />

            <textarea
              placeholder="Notification message"
              rows="3"
              maxLength={1000}
              value={message}
              onChange={e => setMessage(e.target.value)}
            />

            <button
              className="btn primary"
              disabled={
                busy || !title.trim() || !message.trim()
              }
              onClick={() => action('notify', {
                title, message
              })}
            >
              Send notification
            </button>

            {notice && (
              <div className="dash-message">{notice}</div>
            )}
          </div>
        </div>
      )}

      {audit !== null && (
        <div className="account-card">
          <div className="account-heading">
            <h2>Administrator audit log</h2>

            <button
              className="btn"
              onClick={() =>
                CSV(audit, 'nollymovies-audit.csv')
              }
            >
              Export
            </button>

            <button
              className="btn"
              onClick={() => setAudit(null)}
            >
              Close
            </button>
          </div>

          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Administrator</th>
                  <th>Account</th>
                  <th>Action</th>
                  <th>Date</th>
                </tr>
              </thead>

              <tbody>
                {audit.map(a => (
                  <tr key={a.id}>
                    <td>{a.administrator}</td>
                    <td>{a.target_user}</td>
                    <td>{a.action}</td>
                    <td>{date(a.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export function RequestsPanel() {
  const [requests, setRequests] = useState([]);
  const [movies, setMovies] = useState([]);
  const [edit, setEdit] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const [r, m] = await Promise.all([
      call('/admin/requests'),
      call('/movies')
    ]);

    setRequests(r);
    setMovies(m);
  }

  useEffect(() => {
    load().catch(e => setMessage(e.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');

    try {
      await call(
        `/admin/requests/${edit.id}`,
        'PUT',
        {
          status: edit.status,
          admin_note: edit.admin_note || '',
          fulfilled_movie_id:
            Number(edit.fulfilled_movie_id) || null
        }
      );

      setEdit(null);
      await load();

      setMessage(
        'Request updated. The requester will be notified if its status changed.'
      );

    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dash-panel account-tools">
      <div className="account-heading">
        <h2>Movie requests</h2>

        <button
          className="btn"
          onClick={() =>
            CSV(requests, 'nollymovies-requests.csv')
          }
        >
          Export CSV
        </button>
      </div>

      <div className="account-stats">
        {[
          'pending', 'approved', 'fulfilled', 'rejected'
        ].map(status => (
          <div key={status}>
            <small>{status}</small>
            <strong>
              {requests.filter(
                r => r.status === status
              ).length}
            </strong>
          </div>
        ))}
      </div>

      {message && (
        <div className="dash-message">{message}</div>
      )}

      <div className="dash-table-wrap">
        <table className="dash-table">
          <thead>
            <tr>
              <th>Movie</th>
              <th>Requested by</th>
              <th>Message</th>
              <th>Status</th>
              <th>Date</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {requests.map(r => (
              <tr key={r.id}>
                <td>
                  <strong>{r.movie_title}</strong>
                  <small className="account-email">
                    {r.actors}
                  </small>

                  {r.youtube_url && (
                    <a
                      href={r.youtube_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open source
                    </a>
                  )}
                </td>

                <td>{r.requester}</td>
                <td>{r.message}</td>

                <td>
                  <span className="account-status amber">
                    {r.status}
                  </span>
                </td>

                <td>{date(r.created_at)}</td>

                <td>
                  <button
                    className="btn"
                    onClick={() => setEdit({ ...r })}
                  >
                    Manage
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit && (
        <div className="overlay">
          <form
            className="modal account-modal dash-form"
            onSubmit={save}
          >
            <h2>{edit.movie_title}</h2>

            <p>Requested by {edit.requester}</p>

            <label>
              Request status

              <select
                value={edit.status}
                onChange={e => setEdit({
                  ...edit,
                  status: e.target.value
                })}
              >
                {[
                  'pending', 'approved',
                  'fulfilled', 'rejected'
                ].map(s => <option key={s}>{s}</option>)}
              </select>
            </label>

            {edit.status === 'fulfilled' && (
              <label>
                Select the available movie

                <select
                  required
                  value={edit.fulfilled_movie_id || ''}
                  onChange={e => setEdit({
                    ...edit,
                    fulfilled_movie_id: e.target.value
                  })}
                >
                  <option value="">Choose movie</option>

                  {[...movies]
                    .sort((a,b) =>
                      a.title.localeCompare(b.title)
                    )
                    .map(m => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                </select>
              </label>
            )}

            <label>
              Private administrator note

              <textarea
                rows="4"
                value={edit.admin_note || ''}
                onChange={e => setEdit({
                  ...edit,
                  admin_note: e.target.value
                })}
              />
            </label>

            <p className="dash-muted">
              Changing the status automatically sends
              the requester an in-app notification.
            </p>

            {message && <p>{message}</p>}

            <button
              className="btn primary"
              disabled={busy}
            >
              Save request
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => setEdit(null)}
            >
              Cancel
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
