
import { useEffect, useState } from 'react';
import { call } from '../api.js';
import './visitors.css';

const number = n =>
  Number(n || 0).toLocaleString();

const date = value =>
  value ? new Date(value).toLocaleString() : '—';

function countryName(code) {
  try {
    return new Intl.DisplayNames(
      ['en'],{type:'region'}
    ).of(code) || code;
  } catch {
    return code || 'Unknown';
  }
}

function flag(code) {
  if (!/^[A-Z]{2}$/.test(code || '')) {
    return '🌐';
  }

  return [...code].map(c =>
    String.fromCodePoint(127397+c.charCodeAt(0))
  ).join('');
}

function exportCSV(rows,name) {
  if (!rows.length) return;

  const keys = Object.keys(rows[0]);

  function cell(value) {
    let s = String(value ?? '');

    if (/^\s*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) {
      s = "'" + s;
    }

    return '"' + s.replace(/"/g,'""') + '"';
  }

  const csv = [
    keys.map(cell).join(','),
    ...rows.map(r =>
      keys.map(k => cell(r[k])).join(',')
    )
  ].join('\r\n');

  const url = URL.createObjectURL(
    new Blob(['\uFEFF',csv],{
      type:'text/csv;charset=utf-8'
    })
  );

  const link = document.createElement('a');

  link.href = url;
  link.download = name+'.csv';
  link.click();

  setTimeout(() =>
    URL.revokeObjectURL(url),1000
  );
}

export default function VisitorsPanel() {

  const [data,setData] = useState(null);
  const [days,setDays] = useState(1);
  const [search,setSearch] = useState('');
  const [filter,setFilter] = useState('all');
  const [tab,setTab] = useState('visitors');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');

  const [editing,setEditing] = useState(false);
  const [ip,setIp] = useState('');
  const [duration,setDuration] = useState('24h');
  const [reason,setReason] = useState('');

  async function load() {
    const response = await call(
      `/admin/security?days=${days}`
    );

    setData(response);
  }

  useEffect(() => {
    setData(null);

    let active = true;

    async function refresh() {
      try {
        const response = await call(
          `/admin/security?days=${days}`
        );

        if (active) setData(response);

      } catch(e) {
        if (active) setMessage(e.message);
      }
    }

    refresh();

    const timer = setInterval(refresh,60000);

    return () => {
      active = false;
      clearInterval(timer);
    };

  },[days]);

  const visitors = data?.visitors || [];
  const blocks = data?.blocks || [];
  const audit = data?.audit || [];

  const blocked = new Map(
    blocks.map(b => [b.ip,b])
  );

  const summary = data?.summary || {};

  const filtered = visitors.filter(v => {

    const matches = [
      v.ip,v.country,countryName(v.country),
      v.city,v.region,v.device,v.os,v.browser
    ].join(' ').toLowerCase()
      .includes(search.toLowerCase());

    if (!matches) return false;

    if (filter === 'blocked') {
      return blocked.has(v.ip);
    }

    if (filter === 'suspicious') {
      return v.suspicious && !blocked.has(v.ip);
    }

    return true;
  });

  function startBlock(value='') {
    setIp(value);
    setReason('');
    setDuration('24h');
    setEditing(true);
  }

  async function saveBlock(e) {
    e.preventDefault();

    if (busy) return;

    if (!window.confirm(
      `Create a ${duration} block for ${ip}?`
    )) return;

    setBusy(true);
    setMessage('');

    try {
      const result = await call(
        '/admin/security/block',
        'POST',
        {ip,reason,duration}
      );

      setEditing(false);

      await load();

      setMessage(
        result.mode === 'enforce'
          ? 'IP restriction saved.'
          : 'Block saved. Enforcement is not enabled.'
      );

    } catch(e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  async function unblock(value) {
    if (busy) return;

    if (!window.confirm(
      `Remove restriction for ${value}?`
    )) return;

    setBusy(true);

    try {
      await call(
        '/admin/security/unblock',
        'POST',
        {ip:value}
      );

      await load();
      setMessage('IP restriction removed.');

    } catch(e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  function status(v) {
    if (blocked.has(v.ip)) {
      return {
        name:'Blocked',
        style:'danger'
      };
    }

    if (v.suspicious) {
      return {
        name:'Needs review',
        style:'warning'
      };
    }

    return {
      name:'Normal',
      style:'success'
    };
  }

  return (
    <section className="nm-security">

      <div className="nm-security-heading">

        <div>
          <small className="nm-security-eyebrow">
            NOLLYMOVIES SECURITY CENTRE
          </small>

          <h2>Visitors & Security</h2>

          <p>
            Monitor website activity and
            manage abusive traffic.
          </p>
        </div>

        <span className={
          'nm-security-status '+
          (data?.mode==='enforce'
            ? 'success'
            : 'warning')
        }>
          {data?.mode==='enforce'
            ? 'Protection active'
            : data?.mode==='monitor'
              ? 'Monitoring only'
              : 'Protection off'}
        </span>

      </div>

      <div className="nm-security-metrics">

        {[
          ['🌐','Distinct IPs',summary.ips],
          ['🌍','Countries',summary.countries],
          ['📊','API requests',summary.requests],
          ['⚠','Needs review',summary.suspicious],
          ['🛡','Blocked IPs',blocks.length]
        ].map(([icon,label,value]) => (
          <div
            className="nm-security-metric"
            key={label}
          >
            <span>{icon}</span>
            <small>{label}</small>
            <strong>
              {data ? number(value) : '—'}
            </strong>
          </div>
        ))}

      </div>

      <div className="nm-security-notice">
        Your current IP:
        {' '}
        <strong>{data?.currentIp || 'Unknown'}</strong>

        <p>
          IP addresses may represent shared networks.
          Device and location information is approximate.
        </p>
      </div>

      <div className="nm-security-toolbar">

        <select
          value={days}
          onChange={e =>
            setDays(Number(e.target.value))
          }
        >
          <option value={1}>Today (UTC)</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>

        <button
          className="btn"
          onClick={() =>
            load().catch(e => setMessage(e.message))
          }
        >
          ↻ Refresh
        </button>

        <button
          className="btn primary"
          onClick={() => startBlock()}
        >
          + Block IP address
        </button>

      </div>

      <div className="nm-security-tabs">

        {[
          ['visitors','Visitor activity'],
          ['blocks','Blocked IPs'],
          ['audit','Security history']
        ].map(([value,label]) => (
          <button
            key={value}
            className={tab===value ? 'active' : ''}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}

      </div>

      {message && (
        <div className="nm-security-notice">
          {message}
        </div>
      )}

      {editing && (
        <form
          className="nm-security-card"
          onSubmit={saveBlock}
        >

          <h3>Restrict an IP address</h3>

          <label>
            IP address
            <input
              required
              value={ip}
              onChange={e => setIp(e.target.value)}
              placeholder="IPv4 or IPv6 address"
            />
          </label>

          <label>
            Restriction duration
            <select
              value={duration}
              onChange={e =>
                setDuration(e.target.value)
              }
            >
              <option value="1h">1 hour</option>
              <option value="24h">24 hours</option>
              <option value="7d">7 days</option>
              <option value="30d">30 days</option>
              <option value="permanent">
                Until manually removed
              </option>
            </select>
          </label>

          <label>
            Reason for restriction

            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={250}
              value={reason}
              onChange={e =>
                setReason(e.target.value)
              }
              placeholder="Repeated spam, suspicious activity..."
            />
          </label>

          <div className="nm-security-toolbar">

            <button
              className="btn danger"
              disabled={busy}
            >
              Confirm restriction
            </button>

            <button
              className="btn"
              type="button"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>

          </div>

        </form>
      )}

      {tab==='visitors' && (
        <>

          <div className="nm-security-toolbar">

            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search IP, country, device..."
            />

            <select
              value={filter}
              onChange={e => setFilter(e.target.value)}
            >
              <option value="all">All activity</option>
              <option value="suspicious">
                Needs review
              </option>
              <option value="blocked">Blocked</option>
            </select>

            <button
              className="btn"
              disabled={!filtered.length}
              onClick={() =>
                exportCSV(
                  filtered,
                  'nollymovies-visitors'
                )
              }
            >
              Export CSV
            </button>

          </div>

          <div className="nm-security-table-wrap">

            <table className="nm-security-table">

              <thead>
                <tr>
                  <th>IP address</th>
                  <th>Location</th>
                  <th>Device</th>
                  <th>Requests</th>
                  <th>Failed sign-ins</th>
                  <th>Rate limits</th>
                  <th>Last seen</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>

                {filtered.map(v => {

                  const s = status(v);
                  const self = v.ip===data.currentIp;

                  return (
                    <tr key={v.ip}>

                      <td>
                        <strong>{v.ip}</strong>
                        <small>
                          {self
                            ? 'Your current IP'
                            : `First: ${date(v.first_seen)}`}
                        </small>
                      </td>

                      <td>
                        {flag(v.country)}
                        {' '}
                        {countryName(v.country)}

                        <small>
                          {v.city}, {v.region}
                        </small>
                      </td>

                      <td>
                        {v.device}
                        <small>
                          {v.os} · {v.browser}
                        </small>
                      </td>

                      <td>{number(v.requests)}</td>

                      <td>
                        {number(v.failed_logins)}
                      </td>

                      <td>
                        {number(v.rate_limited)}
                      </td>

                      <td>{date(v.last_seen)}</td>

                      <td>
                        <span className={
                          'nm-security-status '+s.style
                        }>
                          {s.name}
                        </span>
                      </td>

                      <td>
                        {blocked.has(v.ip) ? (
                          <button
                            className="btn"
                            disabled={busy}
                            onClick={() => unblock(v.ip)}
                          >
                            Unblock
                          </button>
                        ) : (
                          <button
                            className="btn danger"
                            disabled={busy || self}
                            onClick={() => startBlock(v.ip)}
                          >
                            Block
                          </button>
                        )}
                      </td>

                    </tr>
                  );
                })}

              </tbody>

            </table>

          </div>

          {!filtered.length && (
            <p className="nm-security-empty">
              {data
                ? 'No matching visitor activity.'
                : 'Loading security records…'}
            </p>
          )}

          <small>
            Showing {filtered.length} matching records
            from the latest 500 distinct IP addresses.
            Requests are not unique visitors or visits.
          </small>

        </>
      )}

      {tab==='blocks' && (
        <>

          <button
            className="btn"
            disabled={!blocks.length}
            onClick={() =>
              exportCSV(
                blocks,'nollymovies-blocked-ips'
              )
            }
          >
            Export blocked IPs
          </button>

          <div className="nm-security-table-wrap">

            <table className="nm-security-table">

              <thead>
                <tr>
                  <th>IP address</th>
                  <th>Reason</th>
                  <th>Blocked on</th>
                  <th>Expires</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {blocks.map(b => (
                  <tr key={b.ip}>
                    <td>{b.ip}</td>
                    <td>{b.reason}</td>
                    <td>{date(b.created_at)}</td>
                    <td>
                      {b.expires_at
                        ? date(b.expires_at)
                        : 'Manual removal'}
                    </td>
                    <td>
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() => unblock(b.ip)}
                      >
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>

          </div>

          {!blocks.length && (
            <p>No active IP restrictions.</p>
          )}

        </>
      )}

      {tab==='audit' && (
        <>

          <button
            className="btn"
            disabled={!audit.length}
            onClick={() =>
              exportCSV(
                audit,'nollymovies-security-history'
              )
            }
          >
            Export security history
          </button>

          <div className="nm-security-table-wrap">

            <table className="nm-security-table">

              <thead>
                <tr>
                  <th>Action</th>
                  <th>IP address</th>
                  <th>Administrator ID</th>
                  <th>Reason</th>
                  <th>Date</th>
                </tr>
              </thead>

              <tbody>
                {audit.map(a => (
                  <tr key={a.id}>
                    <td>{a.action}</td>
                    <td>{a.ip}</td>
                    <td>{a.administrator_id}</td>
                    <td>{a.reason}</td>
                    <td>{date(a.created_at)}</td>
                  </tr>
                ))}
              </tbody>

            </table>

          </div>

          <small>
            Latest 200 security actions.
          </small>

        </>
      )}

    </section>
  );
}
