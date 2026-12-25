
import { useEffect, useState } from 'react';
import { call } from '../api.js';
import './integrations.css';

const PLACEMENTS = {
  home_top: 'Homepage — below main banner',
  home_between: 'Homepage — between categories',
  home_bottom: 'Homepage — bottom',
  movie_top: 'Movie details — top',
  movie_bottom: 'Movie details — bottom'
};

const SIZES = [
  '970x90',
  '970x250',
  '728x90',
  '468x60',
  '320x100',
  '300x250'
];

const emptyAd = () => ({
  name: '',
  placement: 'home_top',
  image_url: '',
  destination_url: '',
  width: 970,
  height: 90,
  enabled: false,
  starts_at: '',
  ends_at: ''
});

function localDate(value) {
  if (!value) return '';

  const d = new Date(value);

  return new Date(
    d.getTime() - d.getTimezoneOffset() * 60000
  ).toISOString().slice(0, 16);
}

function EmailPanel() {
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function load() {
    call('/admin/integrations/email')
      .then(setData)
      .catch(e => setMessage(e.message));
  }

  useEffect(load, []);

  async function test() {
    setBusy(true);
    setMessage('');

    try {
      const result = await call(
        '/admin/integrations/email/test',
        'POST'
      );

      setMessage(result.message);

    } catch (e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="nm-integration-panel">

      <h2>Email integrations</h2>
      <p>Manage transactional account emails.</p>

      <div className="nm-integration-card">
        <div className="nm-integration-heading">
          <h3>Resend</h3>

          <span className={data?.configured
            ? 'nm-connected'
            : 'nm-not-connected'}>
            {data?.configured
              ? 'Configured'
              : 'Not configured'}
          </span>
        </div>

        <p>Invitation, verification and recovery emails.</p>

        <small>
          Sender: {data?.sender || 'Not configured'}
        </small>

        <small>
          Test recipient: {data?.testRecipient || '—'}
        </small>

        <div className="nm-integration-actions">
          <a
            className="btn"
            href="https://resend.com/api-keys"
            target="_blank"
            rel="noreferrer"
          >
            Get API key
          </a>

          <button
            className="btn primary"
            disabled={!data?.configured || busy}
            onClick={test}
          >
            {busy ? 'Sending…' : 'Send test email'}
          </button>

          <button className="btn" onClick={load}>
            Refresh
          </button>
        </div>
      </div>

      <div className="nm-integration-card">
        <h3>Brevo</h3>
        <p>
          Alternative transactional email provider.
          Requires a separate adapter.
        </p>
        <a
          href="https://www.brevo.com/"
          target="_blank"
          rel="noreferrer"
          className="btn"
        >
          Provider website
        </a>
      </div>

      <div className="nm-integration-card">
        <h3>Environment configuration</h3>

        <code>RESEND_API_KEY</code>
        <code>EMAIL_FROM</code>

        <p>
          Store these credentials in Render, never in
          public GitHub files.
        </p>
      </div>

      {message && (
        <div className="dash-message">{message}</div>
      )}
    </section>
  );
}

const AI_LINKS = {
  groq: 'https://console.groq.com/keys',
  openrouter: 'https://openrouter.ai/keys',
  openai: 'https://platform.openai.com/api-keys',
  deepseek: 'https://platform.deepseek.com/api_keys'
};

function AIPanel() {
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const result = await call('/admin/integrations/ai');
    setData(result);
  }

  useEffect(() => {
    load().catch(e => setMessage(e.message));
  }, []);

  async function activate(provider) {
    setBusy(true);
    setMessage('');

    try {
      await call(
        '/admin/integrations/ai',
        'PUT',
        { provider }
      );

      await load();

      setMessage('Active AI provider updated.');

    } catch (e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="nm-integration-panel">

      <h2>AI integrations</h2>

      <p>
        Choose the AI provider used by your movie assistant.
      </p>

      <div className="nm-integration-metrics">
        <div>
          <small>Active provider</small>
          <strong>{data?.active || 'Loading…'}</strong>
        </div>

        <div>
          <small>API requests today</small>
          <strong>{data?.used ?? '—'}</strong>
        </div>

        <div>
          <small>Daily allowance</small>
          <strong>{data?.limit ?? '—'}</strong>
        </div>
      </div>

      <div className="nm-provider-grid">
        {(data?.providers || []).map(p => (
          <div
            className={'nm-integration-card ' +
              (data.active === p.id ? 'active-provider' : '')}
            key={p.id}
          >
            <div className="nm-integration-heading">
              <h3>{p.name}</h3>

              <span className={p.available
                ? 'nm-connected'
                : 'nm-not-connected'}>
                {data.active === p.id
                  ? 'Active'
                  : p.available
                    ? 'Ready'
                    : 'Unavailable'}
              </span>
            </div>

            <small>
              {p.paid
                ? 'Paid API'
                : p.id === 'local'
                  ? 'No API required'
                  : 'Free quota available'}
            </small>

            <p>{p.model || 'Model not configured'}</p>

            <div className="nm-integration-actions">
              {AI_LINKS[p.id] && (
                <a
                  className="btn"
                  href={AI_LINKS[p.id]}
                  target="_blank"
                  rel="noreferrer"
                >
                  Configure key
                </a>
              )}

              <button
                className="btn primary"
                disabled={
                  busy ||
                  !p.available ||
                  data.active === p.id
                }
                onClick={() => activate(p.id)}
              >
                {data.active === p.id
                  ? 'Currently active'
                  : 'Activate'}
              </button>
            </div>
          </div>
        ))}
      </div>

      <button
        className="btn"
        onClick={() =>
          load().catch(e => setMessage(e.message))
        }
      >
        Refresh providers
      </button>

      {message && (
        <div className="dash-message">{message}</div>
      )}
    </section>
  );
}

function AdsPanel() {
  const [ads, setAds] = useState([]);
  const [edit, setEdit] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const result = await call('/admin/advertisements');
    setAds(result);
  }

  useEffect(() => {
    load().catch(e => setMessage(e.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);

    try {
      const payload = {
        ...edit,
        starts_at: edit.starts_at
          ? new Date(edit.starts_at).toISOString()
          : null,
        ends_at: edit.ends_at
          ? new Date(edit.ends_at).toISOString()
          : null
      };

      await call(
        edit.id
          ? `/admin/advertisements/${edit.id}`
          : '/admin/advertisements',
        edit.id ? 'PUT' : 'POST',
        payload
      );

      setEdit(null);
      await load();

      setMessage('Advertisement saved.');

    } catch (e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  async function toggle(ad) {
    setBusy(true);

    try {
      await call(
        `/admin/advertisements/${ad.id}`,
        'PATCH',
        { enabled: !ad.enabled }
      );

      await load();

      setMessage(
        ad.enabled
          ? 'Advertisement disabled.'
          : 'Advertisement enabled.'
      );

    } catch (e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  async function remove(ad) {
    if (!confirm(`Delete advertisement "${ad.name}"?`)) {
      return;
    }

    setBusy(true);

    try {
      await call(
        `/admin/advertisements/${ad.id}`,
        'DELETE'
      );

      await load();

      setMessage('Advertisement deleted.');

    } catch (e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  const field = key => ({
    value: edit[key] || '',
    onChange: e => setEdit(old => ({
      ...old,
      [key]: e.target.value
    }))
  });

  return (
    <section className="nm-integration-panel">

      <div className="nm-integration-heading">
        <div>
          <h2>Advertisement management</h2>
          <p>Manage your website advertising campaigns.</p>
        </div>

        <button
          className="btn primary"
          onClick={() => {
            setMessage('');
            setEdit(emptyAd());
          }}
        >
          + Create advertisement
        </button>
      </div>

      <div className="nm-integration-metrics">
        <div>
          <small>Total campaigns</small>
          <strong>{ads.length}</strong>
        </div>

        <div>
          <small>Enabled</small>
          <strong>
            {ads.filter(a => a.enabled).length}
          </strong>
        </div>

        <div>
          <small>Disabled</small>
          <strong>
            {ads.filter(a => !a.enabled).length}
          </strong>
        </div>
      </div>

      {message && (
        <div className="dash-message">{message}</div>
      )}

      {edit && (
        <form
          className="nm-integration-card dash-form"
          onSubmit={save}
        >
          <h3>
            {edit.id
              ? 'Edit advertisement'
              : 'Create advertisement'}
          </h3>

          <label>
            Campaign name
            <input required {...field('name')}/>
          </label>

          <label>
            Placement

            <select {...field('placement')}>
              {Object.entries(PLACEMENTS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Banner size

            <select
              value={`${edit.width}x${edit.height}`}
              onChange={e => {
                const [width, height] =
                  e.target.value.split('x').map(Number);

                setEdit(old => ({
                  ...old, width, height
                }));
              }}
            >
              {SIZES.map(size => (
                <option key={size}>{size}</option>
              ))}
            </select>
          </label>

          <label>
            Banner image URL

            <input
              required
              type="url"
              {...field('image_url')}
            />
          </label>

          <label>
            Advertiser destination URL

            <input
              required
              type="url"
              {...field('destination_url')}
            />
          </label>

          <label>
            Start date (optional)

            <input
              type="datetime-local"
              {...field('starts_at')}
            />
          </label>

          <label>
            Expiry date (optional)

            <input
              type="datetime-local"
              {...field('ends_at')}
            />
          </label>

          {edit.image_url.startsWith('https://') && (
            <div className="nm-ad-preview">
              <small>Banner preview</small>
              <img
                src={edit.image_url}
                alt="Advertisement preview"
                referrerPolicy="no-referrer"
              />
            </div>
          )}

          <label className="nm-integration-check">
            <input
              type="checkbox"
              checked={edit.enabled}
              onChange={e => setEdit(old => ({
                ...old,
                enabled: e.target.checked
              }))}
            />

            Enable advertisement
          </label>

          <div className="nm-integration-actions">
            <button
              className="btn primary"
              disabled={busy}
            >
              Save advertisement
            </button>

            <button
              className="btn"
              type="button"
              onClick={() => setEdit(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {ads.map(ad => (
        <div className="nm-integration-card" key={ad.id}>
          <div className="nm-integration-heading">
            <div>
              <h3>{ad.name}</h3>
              <small>
                {PLACEMENTS[ad.placement]} ·
                {' '}{ad.width} × {ad.height}
              </small>
            </div>

            <button
              className={'nm-ad-switch ' +
                (ad.enabled ? 'on' : '')}
              aria-label={ad.enabled
                ? 'Disable advertisement'
                : 'Enable advertisement'}
              aria-pressed={ad.enabled}
              disabled={busy}
              onClick={() => toggle(ad)}
            >
              <span/>
            </button>
          </div>

          <div className="nm-ad-preview">
            <img
              src={ad.image_url}
              alt={ad.name}
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="nm-integration-actions">
            <button
              className="btn"
              onClick={() => setEdit({
                ...ad,
                starts_at: localDate(ad.starts_at),
                ends_at: localDate(ad.ends_at)
              })}
            >
              Edit
            </button>

            <button
              className="btn danger"
              disabled={busy}
              onClick={() => remove(ad)}
            >
              Delete
            </button>
          </div>
        </div>
      ))}

      <h2>Advertising network options</h2>

      <div className="nm-provider-grid">
        {[
          ['Google AdSense', 'https://adsense.google.com/'],
          ['Google Ad Manager', 'https://admanager.google.com/'],
          ['Media.net', 'https://www.media.net/'],
          ['Adsterra', 'https://adsterra.com/']
        ].map(([name, url]) => (
          <div className="nm-integration-card" key={name}>
            <h3>{name}</h3>
            <p>Requires approval and separate integration.</p>
            <a
              className="btn"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              Provider website
            </a>
          </div>
        ))}
      </div>

    </section>
  );
}

export default function IntegrationsPanel({ tab }) {
  if (tab === 'Email') return <EmailPanel/>;
  if (tab === 'AI Integrations') return <AIPanel/>;
  if (tab === 'Advertisements') return <AdsPanel/>;

  return null;
}
