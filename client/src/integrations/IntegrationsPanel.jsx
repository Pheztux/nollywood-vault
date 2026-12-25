import { useEffect, useState } from 'react';
import { call } from '../api.js';
import AdsPanel from './AdsPanel.jsx';
import './integrations.css';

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

        <p>
          Invitation, verification and recovery emails.
        </p>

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
          className="btn"
          href="https://www.brevo.com/"
          target="_blank"
          rel="noreferrer"
        >
          Provider website
        </a>

      </div>

      <div className="nm-integration-card">

        <h3>Environment configuration</h3>

        <code>RESEND_API_KEY</code>
        <code>EMAIL_FROM</code>

        <p>
          Store credentials securely in Render,
          never in public GitHub files.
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
    setData(await call('/admin/integrations/ai'));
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
            className={
              'nm-integration-card ' +
              (data.active === p.id ? 'active-provider' : '')
            }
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

export default function IntegrationsPanel({ tab }) {
  if (tab === 'Email') return <EmailPanel/>;

  if (tab === 'AI Integrations') return <AIPanel/>;

  if (tab === 'Advertisements') return <AdsPanel/>;

  return null;
}
