
import { useEffect, useState } from 'react';
import { call } from '../api.js';
import './integrations.css';

let cache = [];
let expires = 0;
let pending = null;

function loadAds() {
  if (Date.now() < expires) {
    return Promise.resolve(cache);
  }

  if (!pending) {
    pending = call('/advertisements')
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

export default function AdSlot({ placement }) {
  const [ad, setAd] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    setAd(null);
    setFailed(false);

    async function update() {
      const ads = await loadAds();

      if (!active) return;

      const options = ads.filter(
        a => a.placement === placement
      );

      setAd(old => {
        if (old && options.some(a =>
          a.id === old.id &&
          a.image_url === old.image_url &&
          a.destination_url === old.destination_url
        )) {
          return old;
        }

        setFailed(false);

        return options.length
          ? options[Math.floor(Math.random() * options.length)]
          : null;
      });
    }

    update();

    const timer = setInterval(update, 60000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [placement]);

  if (!ad || failed) return null;

  return (
    <aside className="nm-ad-slot">
      <small>Advertisement</small>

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
          style={{
            aspectRatio: `${ad.width}/${ad.height}`
          }}
        />
      </a>
    </aside>
  );
}
