import { useState } from 'react';
import { call } from './api.js';

function exportCSV(filename, rows) {
  if (!rows.length) {
    throw new Error('No records available to export.');
  }

  const columns = Object.keys(rows[0]);

  function cell(value) {
    let text = String(value ?? '');

    if (/^\s*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) {
      text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';
  }

  const csv = [
    columns.map(cell).join(','),
    ...rows.map(row =>
      columns.map(key => cell(row[key])).join(',')
    )
  ].join('\r\n');

  const url = URL.createObjectURL(
    new Blob(
      ['\uFEFF', csv],
      { type: 'text/csv;charset=utf-8;' }
    )
  );

  const link = document.createElement('a');

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminExports() {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const today = new Date().toISOString().slice(0, 10);

  async function download(type) {
    if (busy) return;

    setBusy(true);
    setMessage('');

    try {
      if (type === 'users') {
        const users = await call('/admin/users');

        exportCSV(
          `nollymovies-users-${today}.csv`,
          users
        );

      } else if (type === 'requests') {
        const requests = await call('/admin/requests');

        exportCSV(
          `nollymovies-requests-${today}.csv`,
          requests
        );

      } else {
        const data = await call(
          `/admin/analytics?days=${days}`
        );

        if (type === 'overview') {
          exportCSV(
            `nollymovies-overview-${today}.csv`,
            [data.overview]
          );

        } else {
          exportCSV(
            `nollymovies-${type}-${days}days-${today}.csv`,
            data[type] || []
          );
        }
      }

      setMessage('CSV export completed.');

    } catch (error) {
      setMessage(error.message);

    } finally {
      setBusy(false);
    }
  }

  const options = [
    ['users', 'Registered users'],
    ['countries', 'Visitor countries and cities'],
    ['devices', 'Visitor devices'],
    ['browsers', 'Visitor browsers'],
    ['movies', 'Movie performance'],
    ['daily', 'Daily activity'],
    ['overview', 'Analytics summary'],
    ['requests', 'Movie requests']
  ];

  return (
    <div className="nm-admin-exports">

      <button
        className="btn primary"
        onClick={() => setOpen(!open)}
      >
        {open ? 'Close exports' : '↓ Export CSV'}
      </button>

      {open && (
        <div className="nm-export-panel">

          <h2>Export reports</h2>

          <label>Analytics date range</label>

          <select
            value={days}
            onChange={e => setDays(Number(e.target.value))}
          >
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>

          {options.map(([type, label]) => (
            <button
              key={type}
              className="nm-export-option"
              disabled={busy}
              onClick={() => download(type)}
            >
              {label}
              <span>↓ CSV</span>
            </button>
          ))}

          {busy && <p>Preparing export...</p>}

          {message && <p>{message}</p>}

          <small>
            Reports may contain personal information.
            Store exported files securely.
          </small>

        </div>
      )}
    </div>
  );
}
