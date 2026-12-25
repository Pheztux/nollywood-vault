
import { API } from './api.js';

const CONSENT = 'nm_analytics_consent_v2';
let queue = Promise.resolve();

export function hasConsent() {
  try {
    return localStorage.getItem(CONSENT) === 'yes';
  } catch {
    return false;
  }
}

export function consentChoice() {
  try {
    return localStorage.getItem(CONSENT);
  } catch {
    return null;
  }
}

export function setConsent(value) {
  localStorage.setItem(CONSENT, value ? 'yes' : 'no');

  if (!value) {
    sessionStorage.removeItem('nm_session_id');
  }
}

function sessionId() {
  let id = sessionStorage.getItem('nm_session_id');

  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem('nm_session_id', id);
  }

  return id;
}

export function track(event_type, details = {}) {
  if (!hasConsent()) return Promise.resolve(false);

  const payload = {
    ...details,
    consent: true,
    event_id: crypto.randomUUID(),
    session_id: sessionId(),
    event_type
  };

  const send = async () => {
    if (!hasConsent()) return false;

    try {
      const r = await fetch(API + '/analytics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload),
        keepalive: true
      });

      return r.ok;
    } catch {
      return false;
    }
  };

  queue = queue.then(send, send);

  return queue;
}

export function playbackTracker(movieId, url) {
  const playback_id = crypto.randomUUID();

  const details = {
    playback_id,
    movie_id: movieId || null,
    video_url: url
  };

  let started = false;
  let qualified = false;
  let total = 0;
  let pending = 0;
  let previous = null;
  let previousTime = null;

  function sample(position, playing) {
    if (!hasConsent()) {
      started = false;
      qualified = false;
      total = 0;
      pending = 0;
      previous = null;
      previousTime = null;
      return;
    }

    const now = performance.now();

    if (!playing || !Number.isFinite(position)) {
      previous = null;
      previousTime = null;
      return;
    }

    if (!started) {
      started = true;
      track('play_start', details);
    }

    if (previous !== null && previousTime !== null) {
      const elapsed = (now - previousTime) / 1000;
      const delta = position - previous;

      if (
        elapsed > 0 &&
        elapsed < 10 &&
        delta > 0 &&
        delta <= elapsed * 3 + 0.5
      ) {
        const watched = Math.min(elapsed, delta);

        total += watched;
        pending += watched;

        if (!qualified && total >= 30) {
          qualified = true;
          track('qualified_watch', details);
        }

        if (pending >= 15) flush();
      }
    }

    previous = position;
    previousTime = now;
  }

  function flush() {
    const seconds = Math.min(60, Math.floor(pending));

    if (started && seconds > 0) {
      pending -= seconds;

      track('watch_time', {
        ...details,
        watch_seconds: seconds
      });
    }
  }

  return { sample, flush };
}
