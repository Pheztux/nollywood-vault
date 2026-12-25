
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { API } from '../api.js';
import './integrations.css';

const CONSENT_KEY = 'nm-network-ads';
const CONSENT_EVENT = 'nm-ad-consent-changed';

let cached = [];
let expires = 0;
let pending = null;
let memoryConsent = null;

async function loadAds() {
  if (Date.now() < expires) return cached;

  if (!pending) {
    pending = fetch(API + '/advertisements', {
      credentials: 'omit'
    })
      .then(response => {
        if (!response.ok) {
          throw new Error('Advertisements unavailable');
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
    return localStorage.getItem(CONSENT_KEY)
      || memoryConsent;
  } catch {
    return memoryConsent;
  }
}

function saveConsent(value) {
  memoryConsent = value;

  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {}

  window.dispatchEvent(
    new CustomEvent(CONSENT_EVENT, {
      detail: value
    })
  );
}

function safeUrl(value) {
  try {
    const url = new URL(value, location.origin);

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password
    ) return null;

    return url;

  } catch {
    return null;
  }
}

function localImage(value) {
  const url = safeUrl(value);

  return Boolean(
    url && url.origin === location.origin
  );
}

function isDirect(ad) {
  return !ad.provider || ad.provider === 'direct';
}

function bannerDetails(ad) {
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

  return {
    key,
    host,
    path,
    width,
    height
  };
}

// ISOLATED ADSTERRA BANNER

function NetworkBanner({ ad }) {
  const details = bannerDetails(ad);

  if (!details) return null;

  const {
    key,
    host,
    path,
    width,
    height
  } = details;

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
html,body {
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
      title="Sponsored advertisement"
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

// AUTOMATIC NON-TRACKING FALLBACK

function HouseAdvertisement({ placement }) {
  const compact =
    placement === 'home_between';

  return (
    <a
      href="/?page=contact"
      style={{
        width: '100%',
        maxWidth: 970,
        minHeight: compact ? 130 : 90,
        padding: '20px 24px',
        boxSizing: 'border-box',
        border: '1px solid #403320',
        borderRadius: 10,
        background:
          'linear-gradient(120deg,#131313,#292016,#171717)',
        color: '#fff',
        textDecoration: 'none',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 18
      }}
    >

      <div style={{flex: 1}}>

        <div style={{
          color: '#ffad21',
          fontSize: 11,
          letterSpacing: 2,
          fontWeight: 800,
          marginBottom: 6
        }}>
          NOLLYMOVIES
        </div>

        <strong style={{
          fontSize: 20,
          lineHeight: 1.4
        }}>
          Advertise with us
        </strong>

        <p style={{
          fontSize: 12,
          color: '#b9b9b9',
          margin: '6px 0 0'
        }}>
          Connect your brand with Nollywood audiences.
        </p>

      </div>

      <span style={{
        padding: '11px 18px',
        background:
          'linear-gradient(90deg,#ff6334,#ffb21e)',
        borderRadius: 7,
        color: '#111',
        fontSize: 13,
        fontWeight: 750
      }}>
        Get in touch ↗
      </span>

    </a>
  );
}

// ONE CENTRAL ADVERTISING PREFERENCE PANEL

function AdvertisingPreferences({
  consent,
  onChange
}) {
  const [expanded,setExpanded] = useState(false);

  const visible =
    consent === null || expanded;

  const buttonStyle = {
    padding: '11px 14px',
    borderRadius: 7,
    border: '1px solid #505866',
    background: '#212733',
    color: '#fff',
    fontSize: 12,
    fontWeight: 650,
    cursor: 'pointer'
  };

  return createPortal(
    <div style={{
      position: 'fixed',
      bottom: 18,
      left: 16,
      zIndex: 100,
      width: visible
        ? 'min(420px, calc(100vw - 32px))'
        : 'auto'
    }}>

      {visible ? (
        <section
          role="dialog"
          aria-label="Advertising preferences"
          style={{
            background: '#151922',
            border: '1px solid #343d4c',
            borderRadius: 14,
            padding: 20,
            color: '#fff',
            boxShadow: '0 12px 40px #0009'
          }}
        >

          <strong style={{
            display: 'block',
            fontSize: 17,
            marginBottom: 12
          }}>
            Your advertising preferences
          </strong>

          <p style={{
            fontSize: 13,
            lineHeight: 1.65,
            color: '#bac2cf',
            marginBottom: 12
          }}>
            Advertisements help keep NollyMovies free.
            You will still see advertisements regardless
            of your preference.
          </p>

          <p style={{
            fontSize: 12,
            lineHeight: 1.6,
            color: '#bac2cf',
            marginBottom: 16
          }}>
            Allow optional advertising technologies from
            Adsterra and external banner image providers,
            or continue with non-tracking advertisements.
          </p>

          <div style={{
            display: 'flex',
            gap: 10,
            flexWrap: 'wrap'
          }}>

            <button
              style={{
                ...buttonStyle,
                flex: 1
              }}
              onClick={() => {
                onChange('no');
                setExpanded(false);
              }}
            >
              Reject optional
            </button>

            <button
              style={{
                ...buttonStyle,
                flex: 1
              }}
              onClick={() => {
                onChange('yes');
                setExpanded(false);
              }}
            >
              Accept optional
            </button>

          </div>

          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 14,
            marginTop: 14,
            fontSize: 11
          }}>

            <a
              href="/?page=policy"
              style={{color:'#aab5c7'}}
            >
              Privacy policy
            </a>

            <a
              href="https://adsterra.com/privacy-policy/"
              target="_blank"
              rel="noopener noreferrer"
              style={{color:'#aab5c7'}}
            >
              Advertising partner
            </a>

          </div>

        </section>
      ) : (
        <button
          aria-label="Manage advertising preferences"
          onClick={() => setExpanded(true)}
          style={{
            ...buttonStyle,
            fontSize: 10,
            padding: '7px 10px',
            opacity: 0.85,
            borderRadius: 20
          }}
        >
          Privacy preferences
        </button>
      )}

    </div>,
    document.body
  );
}

// MAIN ADVERTISEMENT DELIVERY

export default function AdSlot({ placement }) {
  const container = useRef(null);
  const randomSeed = useRef(Math.random());

  const [ads,setAds] = useState([]);
  const [failed,setFailed] = useState([]);
  const [availableWidth,setAvailableWidth] =
    useState(0);

  const [consent,setConsent] = useState(getConsent);

  useEffect(() => {
    const node = container.current;

    if (!node) return;

    const measure = () => {
      setAvailableWidth(node.clientWidth);
    };

    measure();

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(measure)
        : null;

    observer?.observe(node);

    window.addEventListener('resize',measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize',measure);
    };
  },[]);

  useEffect(() => {
    const update = event => {
      setConsent(event.detail || getConsent());
    };

    const storage = () => {
      setConsent(getConsent());
    };

    window.addEventListener(CONSENT_EVENT,update);
    window.addEventListener('storage',storage);

    return () => {
      window.removeEventListener(
        CONSENT_EVENT,update
      );

      window.removeEventListener(
        'storage',storage
      );
    };
  },[]);

  useEffect(() => {
    let active = true;

    async function refresh() {
      const result = await loadAds();

      if (active) setAds(result);
    }

    refresh();

    const timer = setInterval(refresh,60000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  },[placement]);

  const activeAds = ads.filter(ad => {

    if (ad.placement !== placement) return false;

    if (
      ad.starts_at &&
      new Date(ad.starts_at).getTime() > Date.now()
    ) return false;

    if (
      ad.ends_at &&
      new Date(ad.ends_at).getTime() <= Date.now()
    ) return false;

    return true;
  });

  const networkAds = activeAds.filter(ad =>
    ad.provider === 'adsterra' &&
    bannerDetails(ad) &&
    Number(ad.width) <= availableWidth - 16
  );

  const directAds = activeAds.filter(ad =>
    isDirect(ad) &&
    safeUrl(ad.image_url) &&
    safeUrl(ad.destination_url) &&
    !failed.includes(ad.image_url) &&
    (
      localImage(ad.image_url) ||
      consent === 'yes'
    )
  );

  // Prefer eligible network advertisements.
  // Otherwise, deliver direct sponsorship banners.

  const eligibleNetwork =
    consent === 'yes' ? networkAds : [];

  const available = eligibleNetwork.length
    ? eligibleNetwork
    : directAds;

  const ad = available.length
    ? available[
        Math.floor(
          randomSeed.current * available.length
        )
      ]
    : null;

  const hasAdvertisingPartners = ads.some(item =>
    item.provider === 'adsterra' ||
    (
      isDirect(item) &&
      !localImage(item.image_url)
    )
  );

  // Only one preference panel per browsing page.

  const showPreferences =
    hasAdvertisingPartners &&
    (
      placement === 'home_top' ||
      placement === 'movie_top'
    );

  // Display a house advertisement when a campaign
  // is active but cannot deliver an eligible advert.

  const showFallback =
    activeAds.length > 0 &&
    !ad &&
    availableWidth > 0;

  const adminPage =
    new URLSearchParams(
      window.location.search
    ).has('admin');

  if (adminPage) return null;

  return (
    <div
      ref={container}
      style={{width:'100%'}}
    >

      {(ad || showFallback) && (
        <aside
          className="nm-ad-slot"
          style={{
            margin: '24px 0',
            padding: '0 8px',
            boxSizing: 'border-box'
          }}
        >

          <small style={{
            color: '#888',
            fontSize: 10,
            letterSpacing: 1
          }}>
            Advertisement
          </small>

          {ad ? (
            ad.provider === 'adsterra' ? (
              <NetworkBanner
                key={
                  `${ad.id}-${ad.ad_key}-${ad.ad_path}`
                }
                ad={ad}
              />
            ) : (
              <a
                href={ad.destination_url}
                target="_blank"
                rel="sponsored noopener noreferrer"
                style={{
                  maxWidth: Number(ad.width) || 970
                }}
              >

                <img
                  src={ad.image_url}
                  alt={ad.name || 'Sponsored advertisement'}
                  width={ad.width}
                  height={ad.height}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailed(old => [
                      ...old,
                      ad.image_url
                    ])
                  }
                  style={{
                    display: 'block',
                    width: '100%',
                    height: 'auto',
                    objectFit: 'contain'
                  }}
                />

              </a>
            )
          ) : (
            <HouseAdvertisement
              placement={placement}
            />
          )}

        </aside>
      )}

      {showPreferences && (
        <AdvertisingPreferences
          consent={consent}
          onChange={saveConsent}
        />
      )}

    </div>
  );
}
