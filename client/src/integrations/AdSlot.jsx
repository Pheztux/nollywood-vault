
import { useEffect, useRef, useState } from 'react';
import { API } from '../api.js';
import './integrations.css';

const CONSENT_KEY = 'nm-network-ads';
const CONSENT_EVENT = 'nm-ad-consent-changed';

let cached = [];
let expires = 0;
let pending;

async function loadAds() {
  if (Date.now() < expires) return cached;

  if (!pending) {
    pending = fetch(API + '/advertisements', {
      credentials: 'omit'
    })
      .then(response => {
        if (!response.ok) {
          throw new Error('Ads unavailable');
        }

        return response.json();
      })
      .then(data => {
        cached = Array.isArray(data) ? data : [];
        expires = Date.now() + 30000;
        return cached;
      })
      .catch(() => [])
      .finally(() => {
        pending = null;
      });
  }

  return pending;
}

function getConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return null;
  }
}

function saveConsent(value) {
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {}

  window.dispatchEvent(
    new CustomEvent(CONSENT_EVENT, {
      detail: value
    })
  );
}

function NetworkBanner({ ad }) {
  const key = String(ad.ad_key || '');
  const host = String(ad.ad_host || '');

  const path = ad.ad_path ||
    `/${key}/invoke.js`;

  const width = Number(ad.width);
  const height = Number(ad.height);

  if (
    !/^[a-zA-Z0-9_-]{16,128}$/.test(key) ||
    !/^[a-z0-9.-]+$/.test(host) ||
    ![
      `/${key}/invoke.js`,
      `/22/${key}`
    ].includes(path) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    width > 1000 ||
    height < 1 ||
    height > 600
  ) {
    return null;
  }

  const options = {
    key,
    format: 'iframe',
    height,
    width,
    params: {}
  };

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
html,body{
  margin:0;
  padding:0;
  overflow:hidden;
  background:transparent;
}
</style>
</head>
<body>
<script>
var atOptions = ${JSON.stringify(options)};
</script>
<script data-cfasync="false"
src="https://${host}${path}"></script>
</body>
</html>`;

  return (
    <iframe
      title="Advertisement"
      srcDoc={html}
      sandbox="allow-scripts allow-popups"
      width={width}
      height={height}
      loading="lazy"
      style={{
        display: 'block',
        border: 0,
        width,
        height,
        background: 'transparent'
      }}
    />
  );
}

export default function AdSlot({ placement }) {
  const container = useRef(null);

  const [ads, setAds] = useState([]);
  const [ad, setAd] = useState(null);
  const [failed, setFailed] = useState(false);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [consent, setConsent] = useState(getConsent);

  useEffect(() => {
    const node = container.current;

    if (!node) return;

    const measure = () =>
      setAvailableWidth(node.clientWidth);

    measure();

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(measure)
      : null;

    observer?.observe(node);

    window.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const update = e =>
      setConsent(e.detail || getConsent());

    const storage = () =>
      setConsent(getConsent());

    window.addEventListener(CONSENT_EVENT, update);
    window.addEventListener('storage', storage);

    return () => {
      window.removeEventListener(CONSENT_EVENT, update);
      window.removeEventListener('storage', storage);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function refresh() {
      const items = await loadAds();

      if (!active) return;

      setAds(items.filter(
        a => a.placement === placement
      ));
    }

    refresh();

    const timer = setInterval(refresh, 60000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [placement]);

  useEffect(() => {
    const eligible = ads.filter(a =>
      a.provider !== 'adsterra' ||
      (
        consent === 'yes' &&
        Number(a.width) <= availableWidth - 28
      )
    );

    setAd(old => {
      const existing = eligible.find(a =>
        a.id === old?.id &&
        JSON.stringify(a) === JSON.stringify(old)
      );

      if (existing) return old;

      return eligible.length
        ? eligible[Math.floor(
            Math.random() * eligible.length
          )]
        : null;
    });

  }, [ads, consent, availableWidth]);

  useEffect(() => {
    setFailed(false);
  }, [ad]);

  const networkAvailable = ads.some(a =>
    a.provider === 'adsterra' &&
    Number(a.width) <= availableWidth - 28
  );

  return (
    <div ref={container} style={{ width: '100%' }}>

      {ad && !failed &&
        (ad.provider !== 'adsterra' || consent === 'yes') && (
        <aside className="nm-ad-slot">

          <small>Advertisement</small>

          {ad.provider === 'adsterra' ? (
            <NetworkBanner
              key={`${ad.id}-${ad.ad_key}-${ad.ad_path}`}
              ad={ad}
            />
          ) : (
            <a
              href={ad.destination_url}
              target="_blank"
              rel="sponsored noopener noreferrer"
              style={{ maxWidth: ad.width }}
            >
              <img
                src={ad.image_url}
                alt={ad.name}
                width={ad.width}
                height={ad.height}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setFailed(true)}
              />
            </a>
          )}

        </aside>
      )}

      {networkAvailable && (
        <div style={{
          textAlign: 'center',
          fontSize: 11,
          color: '#999',
          padding: 6
        }}>

          {consent === null ? (
            <>
              <p>
                Allow third-party advertisements from
                Adsterra? They may use tracking technologies.
              </p>

              <div style={{
                display: 'flex',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: 15,
                marginTop: 8
              }}>

                <button onClick={() => saveConsent('yes')}>
                  Allow advertisements
                </button>

                <button onClick={() => saveConsent('no')}>
                  Decline
                </button>

                <a
                  href="https://adsterra.com/privacy-policy/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Privacy information
                </a>

              </div>
            </>
          ) : (
            <button
              onClick={() => saveConsent(
                consent === 'yes' ? 'no' : 'yes'
              )}
            >
              {consent === 'yes'
                ? 'Disable third-party advertisements'
                : 'Allow third-party advertisements'}
            </button>
          )}

        </div>
      )}

    </div>
  );
}
