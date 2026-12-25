import { useEffect, useState } from 'react';
import { call } from '../api.js';
import './integrations.css';

let cached = [];
let expires = 0;
let pending;

async function loadAds() {
  if (Date.now() < expires) return cached;

  if (!pending) {
    pending = call('/advertisements')
      .then(data => {
        cached = Array.isArray(data) ? data : [];
        expires = Date.now()+30000;
        return cached;
      })
      .catch(() => [])
      .finally(() => {
        pending = null;
      });
  }

  return pending;
}

export default function AdSlot({placement}) {
  const [ad,setAd] = useState(null);
  const [failed,setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    async function refresh() {
      const ads = await loadAds();

      if (!active) return;

      const options = ads.filter(
        a => a.placement === placement
      );

      setFailed(false);

      setAd(options.length
        ? options[Math.floor(Math.random()*options.length)]
        : null
      );
    }

    refresh();

    const timer = setInterval(refresh,60000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  },[placement]);

  if (!ad || failed) return null;

  return (
    <aside className="nm-ad-slot">
      <small>Advertisement</small>

      <a
        href={ad.destination_url}
        target="_blank"
        rel="sponsored noopener noreferrer"
        style={{maxWidth:ad.width}}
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
    </aside>
  );
}
