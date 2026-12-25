
import { useEffect, useState } from 'react';
import { call } from '../api.js';
import CampaignSchedule from './CampaignSchedule.jsx';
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
  '320x50',
  '320x100',
  '300x250',
  '160x300',
  '160x600'
];

const emptyAd = () => ({
  name: '',
  provider: 'direct',
  placement: 'home_top',
  image_url: '',
  destination_url: '',
  ad_code: '',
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

function restoreCode(ad) {
  if (
    ad.provider !== 'adsterra' ||
    !ad.ad_key ||
    !ad.ad_host
  ) return '';

  const path = ad.ad_path ||
    `/${ad.ad_key}/invoke.js`;

  return `<script>
atOptions = {
  'key': '${ad.ad_key}',
  'format': 'iframe',
  'height': ${ad.height},
  'width': ${ad.width},
  'params': {}
};
</script>
<script data-cfasync="false"
src="https://${ad.ad_host}${path}">
</script>`;
}

function detectSize(code) {
  const width = Number(
    String(code || '').match(
      /['"]?width['"]?\s*:\s*(\d+)/
    )?.[1]
  );

  const height = Number(
    String(code || '').match(
      /['"]?height['"]?\s*:\s*(\d+)/
    )?.[1]
  );

  return SIZES.includes(`${width}x${height}`)
    ? `${width} × ${height}`
    : null;
}

export default function AdsPanel() {
  const [ads, setAds] = useState([]);
  const [edit, setEdit] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const result = await call('/admin/advertisements');
    setAds(Array.isArray(result) ? result : []);
  }

  useEffect(() => {
    load().catch(e => setMessage(e.message));
  }, []);

  async function save(e) {
    e.preventDefault();

    if (busy) return;

    setBusy(true);
    setMessage('');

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

      setMessage('Advertisement saved successfully.');

    } catch (e) {
      setMessage(e.message);

    } finally {
      setBusy(false);
    }
  }

  async function toggle(ad) {
    if (busy) return;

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
    if (busy || !confirm(`Delete "${ad.name}"?`)) return;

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

  function update(key, value) {
    setEdit(old => ({
      ...old,
      [key]: value
    }));
  }

  const field = key => ({
    value: edit[key] ?? '',
    onChange: e => update(key, e.target.value)
  });

  const status = ad => {
    if (!ad.enabled) return 'Disabled';

    if (
      ad.starts_at &&
      new Date(ad.starts_at).getTime() > Date.now()
    ) return 'Scheduled';

    if (
      ad.ends_at &&
      new Date(ad.ends_at).getTime() <= Date.now()
    ) return 'Expired';

    return 'Active';
  };

  return (
    <section className="nm-integration-panel">

      <div className="nm-integration-heading">

        <div>
          <h2>Advertisement management</h2>

          <p>
            Manage direct sponsorships and
            advertising network campaigns.
          </p>
        </div>

        <div className="nm-integration-actions">
          <button
            className="btn"
            onClick={() =>
              load().catch(e => setMessage(e.message))
            }
          >
            Refresh
          </button>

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

      </div>

      <div className="nm-integration-metrics">

        <div>
          <small>Total campaigns</small>
          <strong>{ads.length}</strong>
        </div>

        <div>
          <small>Active</small>
          <strong>
            {ads.filter(a => status(a) === 'Active').length}
          </strong>
        </div>

        <div>
          <small>Adsterra campaigns</small>
          <strong>
            {ads.filter(a => a.provider === 'adsterra').length}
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
            Advertisement source

            <select {...field('provider')}>

              <option value="direct">
                Direct sponsorship — image banner
              </option>

              <option value="adsterra">
                Adsterra — advertisement code
              </option>

            </select>
          </label>

          <label>
            Placement

            <select {...field('placement')}>

              {Object.entries(PLACEMENTS).map(
                ([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                )
              )}

            </select>
          </label>

          {edit.provider === 'adsterra' ? (
            <div className="nm-integration-card">

              <h3>Adsterra banner code</h3>

              <p>
                Paste the complete advertisement
                code provided by Adsterra.
              </p>

              <textarea
                rows={12}
                required
                maxLength={20000}
                placeholder="Paste your complete banner script here..."
                {...field('ad_code')}
                style={{
                  width: '100%',
                  background: '#0c1017',
                  color: '#a9d9b8',
                  padding: 15,
                  border: '1px solid #343e4f',
                  borderRadius: 9,
                  fontFamily: 'monospace',
                  fontSize: 13,
                  resize: 'vertical'
                }}
              />

              {detectSize(edit.ad_code) ? (
                <span className="nm-connected">
                  Banner size detected:
                  {' '}{detectSize(edit.ad_code)}
                </span>
              ) : (
                <small>
                  Paste an iframe-format banner to
                  automatically detect its dimensions.
                </small>
              )}

              <small>
                Supports legacy invoke.js banners and
                the new /22/ banner format.
              </small>

              <small>
                Social Bar, Smartlink and Popunder
                are not supported by this banner form.
              </small>

              <a
                className="btn"
                href="https://publishers.adsterra.com/"
                target="_blank"
                rel="noreferrer"
              >
                Open Adsterra dashboard
              </a>

            </div>
          ) : (
            <>
              <label>
                Banner size

                <select
                  value={`${edit.width}x${edit.height}`}
                  onChange={e => {
                    const [width, height] =
                      e.target.value.split('x').map(Number);

                    setEdit(old => ({
                      ...old,
                      width,
                      height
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

              {edit.image_url?.startsWith('https://') && (
                <div className="nm-ad-preview">

                  <small>Banner preview</small>

                  <img
                    src={edit.image_url}
                    alt="Advertisement preview"
                    referrerPolicy="no-referrer"
                  />

                </div>
              )}
            </>
          )}

          <CampaignSchedule
            start={edit.starts_at}
            end={edit.ends_at}
            onStart={v => update('starts_at', v)}
            onEnd={v => update('ends_at', v)}
          />

          <label className="nm-integration-check">
            <input
              type="checkbox"
              checked={edit.enabled}
              onChange={e =>
                update('enabled', e.target.checked)
              }
            />

            Enable advertisement
          </label>

          <div className="nm-integration-actions">

            <button
              className="btn primary"
              disabled={busy}
            >
              {busy ? 'Saving…' : 'Save advertisement'}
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

      {!ads.length && (
        <div className="nm-integration-card">
          <p>No advertisement campaigns created yet.</p>
        </div>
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

            <span className={
              status(ad) === 'Active'
                ? 'nm-connected'
                : 'nm-not-connected'
            }>
              {status(ad)}
            </span>

            <button
              className={
                'nm-ad-switch ' +
                (ad.enabled ? 'on' : '')
              }
              aria-label="Enable or disable advertisement"
              aria-pressed={ad.enabled}
              disabled={busy}
              onClick={() => toggle(ad)}
            >
              <span/>
            </button>

          </div>

          {ad.provider === 'adsterra' ? (
            <div className="nm-ad-preview">

              <strong>Adsterra</strong>

              <small>
                Network banner · {ad.width} × {ad.height}
              </small>

              <small>
                Script host: {ad.ad_host}
              </small>

              <small>
                Format: {
                  ad.ad_path?.startsWith('/22/')
                    ? 'New banner format'
                    : 'Legacy banner format'
                }
              </small>

              <p>
                Live network advertisements are not
                loaded inside the administrator dashboard.
              </p>

            </div>
          ) : (
            <div className="nm-ad-preview">

              <img
                src={ad.image_url}
                alt={ad.name}
                referrerPolicy="no-referrer"
              />

            </div>
          )}

          <small>
            Starts: {ad.starts_at
              ? new Date(ad.starts_at).toLocaleString()
              : 'Immediately'}
          </small>

          <small>
            Expires: {ad.ends_at
              ? new Date(ad.ends_at).toLocaleString()
              : 'No expiry'}
          </small>

          <div className="nm-integration-actions">

            <button
              className="btn"
              onClick={() => {
                setEdit({
                  ...ad,
                  provider: ad.provider || 'direct',
                  ad_code: restoreCode(ad),
                  starts_at: localDate(ad.starts_at),
                  ends_at: localDate(ad.ends_at)
                });

                window.scrollTo({
                  top: 0,
                  behavior: 'smooth'
                });
              }}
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

      <h2>Advertising networks</h2>

      <div className="nm-provider-grid">

        {[
          ['Adsterra',
            'https://publishers.adsterra.com/', true],

          ['Google AdSense',
            'https://adsense.google.com/', false],

          ['Google Ad Manager',
            'https://admanager.google.com/', false],

          ['Media.net',
            'https://www.media.net/', false]
        ].map(([name, url, supported]) => (

          <div className="nm-integration-card" key={name}>

            <h3>{name}</h3>

            <span className={supported
              ? 'nm-connected'
              : 'nm-not-connected'}>
              {supported
                ? 'Banner integration available'
                : 'Separate integration required'}
            </span>

            <a
              className="btn"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              Open dashboard
            </a>

          </div>
        ))}

      </div>

    </section>
  );
}
