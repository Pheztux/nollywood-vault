
const db = require('../db');

let geoip;

try {
  geoip = require('geoip-lite');
} catch {}

const HOSTS = [
  'nollymovies.com.ng',
  'www.nollymovies.com.ng',
  'nollywood-vault-client.vercel.app'
];

const platforms = [
  ['Facebook', ['facebook.com','fb.com','fb.me']],
  ['Instagram', ['instagram.com']],
  ['WhatsApp', ['whatsapp.com','wa.me']],
  ['TikTok', ['tiktok.com']],
  ['YouTube', ['youtube.com','youtu.be']],
  ['Google', ['google.com','google.co.uk','google.com.ng']],
  ['Bing', ['bing.com']],
  ['X / Twitter', ['x.com','twitter.com','t.co']],
  ['Telegram', ['telegram.org','t.me']],
  ['Snapchat', ['snapchat.com']],
  ['Pinterest', ['pinterest.com']],
  ['Reddit', ['reddit.com']]
];

const taggedSources = {
  facebook:'Facebook',
  fb:'Facebook',
  instagram:'Instagram',
  whatsapp:'WhatsApp',
  tiktok:'TikTok',
  youtube:'YouTube',
  google:'Google',
  bing:'Bing',
  twitter:'X / Twitter',
  x:'X / Twitter',
  telegram:'Telegram',
  snapchat:'Snapchat',
  pinterest:'Pinterest',
  reddit:'Reddit',
  email:'Email',
  newsletter:'Email'
};

function sourceDetails(body) {
  let referrer = '';

  try {
    const url = new URL(body.referrer);

    if (
      ['http:','https:'].includes(url.protocol) &&
      !HOSTS.includes(url.hostname)
    ) {
      referrer = url.hostname.toLowerCase().slice(0,253);
    }
  } catch {}

  const tag = String(body.source || '')
    .trim().toLowerCase();

  const campaignValue = String(body.campaign || '')
    .trim().toLowerCase();

  const campaign =
    /^[a-z0-9_-]{1,60}$/.test(campaignValue)
      ? campaignValue
      : '';

  if (Object.hasOwn(taggedSources,tag)) {
    return {
      source:taggedSources[tag],
      referrer,campaign
    };
  }

  const platform = platforms.find(
    ([name,domains]) => domains.some(domain =>
      referrer === domain ||
      referrer.endsWith('.'+domain)
    )
  );

  return {
    source:platform
      ? platform[0]
      : referrer
        ? 'Referral'
        : campaign
          ? 'Tagged campaign'
          : 'Direct / unknown',
    referrer,
    campaign
  };
}

function landingPage(value) {
  const page = String(value || '/');

  if (
    /^\/movie\/\d{1,10}$/.test(page) ||
    /^\/\?movie=\d{1,10}$/.test(page) ||
    /^\/\?page=(about|terms|policy|privacy|faq|contact)$/
      .test(page) ||
    page === '/?browse'
  ) return page;

  return '/';
}

function deviceOf(agent) {
  const ua = String(agent || '');

  if (/bot|crawler|spider/i.test(ua)) {
    return 'Bot';
  }

  if (
    /iPad|Tablet/i.test(ua) ||
    (/Android/i.test(ua) && !/Mobile/i.test(ua))
  ) return 'Tablet';

  if (/Mobile|iPhone|Android/i.test(ua)) {
    return 'Mobile';
  }

  return ua ? 'Desktop' : 'Unknown';
}

// Short-lived in-memory rate limiting.

const limits = new Map();

let windowStart = Date.now();
let globalRequests = 0;
let lastCleanup = 0;

function allowed(ip) {
  const now = Date.now();

  if (now-windowStart >= 60000) {
    limits.clear();
    globalRequests = 0;
    windowStart = now;
  }

  if (globalRequests >= 10000) return false;

  const count = limits.get(ip) || 0;

  if (count >= 180) return false;

  limits.set(ip,count+1);
  globalRequests++;

  return true;
}

module.exports = function installAudience(
  app,auth,manager
) {

  const wrap = fn => async (req,res) => {
    try {
      await fn(req,res);
    } catch(error) {
      console.warn(
        'Audience analytics:',
        error.code || error.name
      );

      res.status(500).json({
        error:'Audience analytics unavailable.'
      });
    }
  };

  app.post('/api/audience/session',
    wrap(async (req,res) => {

      res.setHeader('Cache-Control','no-store');

      const body = req.body || {};

      if (
        !HOSTS.some(host =>
          req.get('origin') === 'https://'+host
        ) ||
        body.consent !== true ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
          .test(String(body.sessionId || ''))
      ) {
        return res.status(400).json({
          error:'Invalid analytics session.'
        });
      }

      if (!allowed(req.ip || 'unknown')) {
        return res.status(429).json({
          error:'Too many requests.'
        });
      }

      if (
        !Number.isInteger(body.seconds) ||
        body.seconds < 0 ||
        body.seconds > 86400
      ) {
        return res.status(400).json({
          error:'Invalid duration.'
        });
      }

      const device = deviceOf(
        req.get('user-agent')
      );

      if (device === 'Bot') {
        return res.json({ok:true});
      }

      let location;

      try {
        location = geoip?.lookup(req.ip);
      } catch {}

      const {
        source,referrer,campaign
      } = sourceDetails(body);

      await db.query(`
        INSERT INTO audience_sessions (
          session_id,country,region,city,
          source,referrer,campaign,landing_page,
          device,active_seconds
        )
        VALUES(
          $1,$2,$3,$4,$5,$6,$7,$8,$9,
          LEAST($10::int,30)
        )
        ON CONFLICT(session_id) DO UPDATE SET
          last_seen=NOW(),
          active_seconds=GREATEST(
            audience_sessions.active_seconds,
            LEAST(
              $10::int,
              GREATEST(
                0,
                EXTRACT(EPOCH FROM
                  NOW()-audience_sessions.started_at
                )::int+30
              ),
              86400
            )
          )
        WHERE audience_sessions.started_at
          >= NOW()-INTERVAL '24 hours'
      `,[
        body.sessionId,
        location?.country || 'Unknown',
        location?.region || '',
        location?.city || '',
        source,
        referrer,
        campaign,
        landingPage(body.landingPage),
        device,
        body.seconds
      ]);

      if (Date.now()-lastCleanup > 86400000) {
        lastCleanup = Date.now();

        db.query(`
          DELETE FROM audience_sessions
          WHERE started_at<NOW()-INTERVAL '90 days'
        `).catch(() => {
          lastCleanup = 0;
        });
      }

      res.json({ok:true});
    })
  );

  app.get('/api/admin/audience',
    auth,manager,
    wrap(async (req,res) => {

      res.setHeader('Cache-Control','no-store');

      const days = [1,7,30,90].includes(
        Number(req.query.days)
      ) ? Number(req.query.days) : 30;

      const since =
        "started_at>=NOW()-($1::int*INTERVAL '1 day')";

      const stats = `
        COUNT(*)::int AS sessions,
        COALESCE(SUM(active_seconds),0)::bigint
          AS seconds,
        COALESCE(ROUND(AVG(active_seconds)),0)::int
          AS average_seconds
      `;

      const [
        summary,
        sources,
        countries,
        cities,
        referrers,
        campaigns,
        landingPages,
        daily,
        devices
      ] = await Promise.all([

        db.query(`
          SELECT ${stats},
            COUNT(DISTINCT country) FILTER(
              WHERE country<>'Unknown'
            )::int AS countries
          FROM audience_sessions
          WHERE ${since}
        `,[days]),

        db.query(`
          SELECT source,${stats}
          FROM audience_sessions
          WHERE ${since}
          GROUP BY source
          ORDER BY sessions DESC
        `,[days]),

        db.query(`
          SELECT country,${stats}
          FROM audience_sessions
          WHERE ${since}
          GROUP BY country
          ORDER BY sessions DESC
          LIMIT 100
        `,[days]),

        db.query(`
          SELECT country,region,city,${stats}
          FROM audience_sessions
          WHERE ${since}
          GROUP BY country,region,city
          ORDER BY sessions DESC
          LIMIT 100
        `,[days]),

        db.query(`
          SELECT referrer,${stats}
          FROM audience_sessions
          WHERE ${since} AND referrer<>''
          GROUP BY referrer
          ORDER BY sessions DESC
          LIMIT 100
        `,[days]),

        db.query(`
          SELECT source,campaign,${stats}
          FROM audience_sessions
          WHERE ${since} AND campaign<>''
          GROUP BY source,campaign
          ORDER BY sessions DESC
          LIMIT 100
        `,[days]),

        db.query(`
          SELECT landing_page,${stats}
          FROM audience_sessions
          WHERE ${since}
          GROUP BY landing_page
          ORDER BY sessions DESC
          LIMIT 100
        `,[days]),

        db.query(`
          SELECT TO_CHAR(
            started_at AT TIME ZONE 'UTC',
            'YYYY-MM-DD'
          ) AS day,${stats}
          FROM audience_sessions
          WHERE ${since}
          GROUP BY day
          ORDER BY day
        `,[days]),

        db.query(`
          SELECT device,${stats}
          FROM audience_sessions
          WHERE ${since}
          GROUP BY device
          ORDER BY sessions DESC
        `,[days])

      ]);

      res.json({
        summary:summary.rows[0],
        sources:sources.rows,
        countries:countries.rows,
        cities:cities.rows,
        referrers:referrers.rows,
        campaigns:campaigns.rows,
        landingPages:landingPages.rows,
        daily:daily.rows,
        devices:devices.rows
      });
    })
  );
};
