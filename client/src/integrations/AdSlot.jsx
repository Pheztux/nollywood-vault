
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { API } from '../api.js';

const KEY = 'nm-network-ads';
const EVENT = 'nm-ad-consent-changed';

let cache = [];
let expires = 0;
let pending;

function getConsent() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function saveConsent(value) {
  try {
    localStorage.setItem(KEY, value);
  } catch {}

  window.dispatchEvent(
    new CustomEvent(EVENT, {detail:value})
  );
}

async function loadAds() {
  if (Date.now() < expires) return cache;

  if (!pending) {
    pending = fetch(`${API}/advertisements`, {
      credentials:'omit',
      cache:'no-store'
    })
      .then(r => {
        if (!r.ok) throw new Error('Ads unavailable');
        return r.json();
      })
      .then(data => {
        cache = Array.isArray(data) ? data : [];
        expires = Date.now() + 30000;
        return cache;
      })
      .catch(() => [])
      .finally(() => {
        pending = null;
      });
  }

  return pending;
}

function safeUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value, location.origin);

    return url.protocol === 'https:' &&
      !url.username &&
      !url.password
      ? url : null;
  } catch {
    return null;
  }
}

function details(ad) {
  const key = String(ad.ad_key || '');
  const host = String(ad.ad_host || '');
  const path = ad.ad_path || `/${key}/invoke.js`;
  const width = Number(ad.width);
  const height = Number(ad.height);

  if (
    !/^[a-zA-Z0-9_-]{16,128}$/.test(key) ||
    !/^[a-z0-9.-]+$/.test(host) ||
    ![`/${key}/invoke.js`, `/22/${key}`].includes(path) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 || width > 1000 ||
    height < 1 || height > 600
  ) return null;

  return {key,host,path,width,height};
}

function FallbackBanner() {
  return (
    <a
      href="/?page=contact&topic=advertising"
      style={{
        display:'flex',
        flexWrap:'wrap',
        alignItems:'center',
        justifyContent:'space-between',
        gap:18,
        width:'100%',
        maxWidth:728,
        minHeight:90,
        padding:'18px 24px',
        boxSizing:'border-box',
        background:'linear-gradient(110deg,#211710,#302213,#111)',
        border:'1px solid #70502a',
        borderRadius:10,
        textDecoration:'none',
        color:'#fff'
      }}
    >
      <div>
        <small style={{
          color:'#ffae21',
          fontWeight:800,
          letterSpacing:2
        }}>
          NOLLYMOVIES
        </small>

        <h3 style={{margin:'5px 0'}}>
          Your brand. Our audience.
        </h3>

        <span style={{
          fontSize:13,
          color:'#c8c8c8'
        }}>
          Advertise with NollyMovies
        </span>
      </div>

      <span style={{
        background:'#ffad21',
        color:'#111',
        padding:'11px 18px',
        borderRadius:7,
        fontWeight:700
      }}>
        Partner with us ↗
      </span>
    </a>
  );
}

function NetworkBanner({ad,onFailure}) {
  const frame = useRef(null);
  const d = details(ad);

  useEffect(() => {
    if (!d) {
      onFailure();
      return;
    }

    let detected = false;

    const receive = e => {
      if (
        e.source !== frame.current?.contentWindow ||
        e.data?.key !== d.key
      ) return;

      if (e.data?.type === 'nm-ad-error') {
        onFailure();
      }

      if (e.data?.type === 'nm-ad-frame') {
        detected = true;
      }
    };

    window.addEventListener('message',receive);

    const timer = setTimeout(() => {
      if (!detected) onFailure();
    },12000);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('message',receive);
    };
  },[ad.id,ad.ad_path]);

  if (!d) return null;

  const options = JSON.stringify({
    key:d.key,
    format:'iframe',
    height:d.height,
    width:d.width,
    params:{}
  });

  const parentOrigin = JSON.stringify(location.origin);

  const html = `<!doctype html>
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
var atOptions = ${options};

function report(type) {
  parent.postMessage({
    type:type,
    key:atOptions.key
  },${parentOrigin});
}

var observer = new MutationObserver(function() {
  var frames = document.querySelectorAll('iframe');
  for (var f of frames) {
    if (f.getBoundingClientRect().width > 0 &&
        f.getBoundingClientRect().height > 0) {
      report('nm-ad-frame');
      observer.disconnect();
      break;
    }
  }
});

observer.observe(document.body,{
  childList:true,
  subtree:true,
  attributes:true
});
</script>

<script data-cfasync="false"
src="https://${d.host}${d.path}"
onerror="report('nm-ad-error')"></script>

</body>
</html>`;

  return (
    <iframe
      ref={frame}
      title="Sponsored advertisement"
      srcDoc={html}
      sandbox="allow-scripts allow-popups"
      width={d.width}
      height={d.height}
      style={{
        display:'block',
        width:d.width,
        height:d.height,
        border:0,
        background:'transparent'
      }}
    />
  );
}

function Preferences({consent}) {
  const [open,setOpen] = useState(
    () => consent === null
  );

  const button = {
    padding:'10px 14px',
    border:'1px solid #46505f',
    borderRadius:8,
    background:'#252b35',
    color:'#fff',
    cursor:'pointer'
  };

  return createPortal(
    <div style={{
      position:'fixed',
      left:15,
      bottom:65,
      zIndex:100,
      maxWidth:'calc(100vw - 30px)'
    }}>
      {open ? (
        <section style={{
          background:'#171c25',
          border:'1px solid #394351',
          borderRadius:13,
          padding:20,
          maxWidth:390,
          color:'#fff',
          boxShadow:'0 12px 40px #0009'
        }}>
          <h3>Advertising preferences</h3>

          <p style={{
            fontSize:13,
            lineHeight:1.6,
            margin:'12px 0'
          }}>
            Advertising helps keep NollyMovies free.
            You can reject optional advertising
            technologies and still see promotional banners.
          </p>

          <div style={{
            display:'flex',
            gap:10,
            flexWrap:'wrap'
          }}>
            <button
              style={button}
              onClick={() => {
                saveConsent('no');
                setOpen(false);
              }}
            >
              Reject optional
            </button>

            <button
              style={button}
              onClick={() => {
                saveConsent('yes');
                setOpen(false);
              }}
            >
              Accept optional
            </button>
          </div>

          <p style={{marginTop:12,fontSize:12}}>
            <a href="/?page=policy">
              Privacy policy
            </a>
            {' · '}
            <a href="https://adsterra.com/privacy-policy/"
              target="_blank"
              rel="noreferrer">
              Advertising partner
            </a>
          </p>
        </section>
      ) : (
        <button
          style={{
            ...button,
            fontSize:10,
            padding:'6px 10px'
          }}
          onClick={() => setOpen(true)}
        >
          Advertising preferences
        </button>
      )}
    </div>,
    document.body
  );
}

export default function AdSlot({placement}) {
  const container = useRef(null);

  const [ads,setAds] = useState([]);
  const [failed,setFailed] = useState([]);
  const [width,setWidth] = useState(0);
  const [consent,setConsent] = useState(getConsent);

  useEffect(() => {
    const element = container.current;

    if (!element) return;

    const measure = () => setWidth(element.clientWidth);

    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  },[]);

  useEffect(() => {
    const update = e => setConsent(e.detail || getConsent());
    const sync = () => setConsent(getConsent());

    window.addEventListener(EVENT,update);
    window.addEventListener('storage',sync);

    return () => {
      window.removeEventListener(EVENT,update);
      window.removeEventListener('storage',sync);
    };
  },[]);

  useEffect(() => {
    let active = true;

    async function refresh() {
      const data = await loadAds();
      if (active) setAds(data);
    }

    refresh();

    const timer = setInterval(refresh,60000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  },[]);

  const campaigns = ads.filter(a =>
    a.placement === placement
  );

  const available = campaigns.filter(a => {
    if (failed.includes(a.id)) return false;

    if (a.provider === 'adsterra') {
      return consent === 'yes' &&
        details(a) &&
        Number(a.width) <= width - 16;
    }

    if (a.provider && a.provider !== 'direct') {
      return false;
    }

    const image = safeUrl(a.image_url);
    const destination = safeUrl(a.destination_url);

    return image && destination && (
      consent === 'yes' ||
      image.origin === location.origin
    );
  });

  const ad = available.find(a =>
    a.provider === 'adsterra'
  ) || available[0];

  const showPreferences =
    ads.some(a =>
      a.provider === 'adsterra' ||
      (safeUrl(a.image_url) &&
       safeUrl(a.image_url).origin !== location.origin)
    ) &&
    ['home_top','movie_top'].includes(placement);

  function fail(id) {
    setFailed(old => [...new Set([...old,id])]);
  }

  return (
    <div ref={container} style={{width:'100%'}}>

      {!!campaigns.length && (
        <section style={{
          display:'flex',
          flexDirection:'column',
          alignItems:'center',
          gap:8,
          margin:'25px 0',
          padding:'0 8px',
          boxSizing:'border-box',
          width:'100%'
        }}>
          <small style={{
            color:'#888',
            fontSize:11
          }}>
            Advertisement
          </small>

          {ad?.provider === 'adsterra' ? (
            <NetworkBanner
              key={`${ad.id}-${ad.ad_path}`}
              ad={ad}
              onFailure={() => fail(ad.id)}
            />
          ) : ad ? (
            <a
              href={ad.destination_url}
              target="_blank"
              rel="sponsored noopener noreferrer"
              style={{
                display:'block',
                width:'100%',
                maxWidth:Number(ad.width) || 728
              }}
            >
              <img
                src={ad.image_url}
                alt={ad.name}
                width={ad.width}
                height={ad.height}
                referrerPolicy="no-referrer"
                onError={() => fail(ad.id)}
                style={{
                  display:'block',
                  width:'100%',
                  height:'auto',
                  borderRadius:7
                }}
              />
            </a>
          ) : (
            <FallbackBanner/>
          )}
        </section>
      )}

      {showPreferences && (
        <Preferences consent={consent}/>
      )}

    </div>
  );
}
