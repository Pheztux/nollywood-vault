
import {useEffect} from 'react';
import {API} from './api.js';
import {hasConsent} from './analytics.js';

const STORAGE = 'nm_audience_session_v1';

function readSession() {
  try {
    return JSON.parse(
      sessionStorage.getItem(STORAGE) || 'null'
    );
  } catch {
    return null;
  }
}

function saveSession(value) {
  try {
    sessionStorage.setItem(
      STORAGE,JSON.stringify(value)
    );
  } catch {}
}

function clearSession() {
  try {
    sessionStorage.removeItem(STORAGE);
  } catch {}
}

function getLandingPage() {
  const params = new URLSearchParams(
    location.search
  );

  const movie = location.pathname.match(
    /^\/movie\/(\d+)\/?$/
  );

  const id = movie?.[1] || params.get('movie');

  if (/^\d{1,10}$/.test(id || '')) {
    return '/movie/'+id;
  }

  const page = params.get('page');

  if ([
    'about','terms','policy',
    'privacy','faq','contact'
  ].includes(page)) {
    return '/?page='+page;
  }

  return params.has('browse')
    ? '/?browse' : '/';
}

function attribution() {
  const params = new URLSearchParams(
    location.search
  );

  let referrer = '';

  try {
    const url = new URL(document.referrer);

    // Do not transmit the full referrer URL,
    // query parameters or personal identifiers.

    if (['https:','http:'].includes(url.protocol)) {
      referrer = url.origin;
    }
  } catch {}

  const tag = key => {
    const value = String(
      params.get(key) || ''
    ).toLowerCase();

    return /^[a-z0-9_-]{1,60}$/.test(value)
      ? value : '';
  };

  return {
    referrer,
    source:tag('utm_source'),
    campaign:tag('utm_campaign'),
    landingPage:getLandingPage()
  };
}

export default function AudienceTracker() {

  useEffect(() => {

    let session = null;
    let lastTick = performance.now();
    let lastSent = 0;
    let visible = !document.hidden;

    let tracking = false;

    function start() {
      const now = Date.now();
      const saved = readSession();

      if (
        saved?.id &&
        now-saved.lastActive < 1800000 &&
        now-saved.started < 86400000
      ) {
        session = saved;

      } else {
        session = {
          id:crypto.randomUUID(),
          started:now,
          lastActive:now,
          seconds:0,
          ...attribution()
        };
      }

      lastTick = performance.now();
      visible = !document.hidden;
      lastSent = 0;
      tracking = true;

      saveSession(session);
    }

    function transmit() {

      if (!session || !hasConsent()) return;

      const payload = {
        consent:true,
        sessionId:session.id,
        seconds:Math.floor(session.seconds),
        source:session.source,
        campaign:session.campaign,
        referrer:session.referrer,
        landingPage:session.landingPage
      };

      saveSession(session);

      lastSent = Date.now();

      fetch(API+'/audience/session',{
        method:'POST',
        credentials:'omit',
        headers:{
          'Content-Type':'application/json'
        },
        keepalive:true,
        body:JSON.stringify(payload)
      }).catch(() => {});
    }

    function tick() {

      if (!hasConsent()) {

        if (tracking || session) {
          clearSession();
        }

        session = null;
        tracking = false;
        lastTick = performance.now();
        visible = !document.hidden;

        return;
      }

      const now = Date.now();

      if (!tracking || !session) {
  if (document.hidden) return;
  start();
  transmit();
  return;
}

      const current = performance.now();

      if (
        now-session.lastActive >= 1800000 ||
        now-session.started >= 86400000
      ) {

        session = null;
        tracking = false;
        clearSession();

        if (!document.hidden) {
          start();
          transmit();
        }

        return;
      }

      // Cap the interval to avoid counting time
      // while the browser or device was suspended.

      const elapsed = Math.min(
        2,Math.max(0,(current-lastTick)/1000)
      );

      if (visible) {
        session.seconds += elapsed;
        session.lastActive = now;
      }

      lastTick = current;
      visible = !document.hidden;

      if (
        visible &&
        now-lastSent >= 30000
      ) {
        transmit();
      }
    }

    function visibilityChanged() {
      tick();

      if (session && hasConsent()) {
        transmit();
      }
    }

    function pageHidden() {
      tick();

      if (session && hasConsent()) {
        transmit();
      }
    }

    // Remove previously saved tracking data when
    // analytics is no longer permitted.

    if (!hasConsent()) clearSession();

    tick();

    const timer = setInterval(tick,1000);

    document.addEventListener(
      'visibilitychange',visibilityChanged
    );

    window.addEventListener(
      'pagehide',pageHidden
    );

    return () => {

      clearInterval(timer);

      document.removeEventListener(
        'visibilitychange',visibilityChanged
      );

      window.removeEventListener(
        'pagehide',pageHidden
      );

      if (session && hasConsent()) {
        transmit();
      }
    };

  },[]);

  return null;
}
