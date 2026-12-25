
const db = require('../db');
const accounts = require('../accounts');
const net = require('net');

let geoip;

try {
  geoip = require('geoip-lite');
} catch {}

const MODE = ['monitor','enforce'].includes(
  process.env.SECURITY_MODE
) ? process.env.SECURITY_MODE : 'off';

function ipOf(value) {
  let ip = String(value || '');

  if (!net.isIP(ip) || ip.includes('%')) {
    return '';
  }

  if (net.isIP(ip) === 6) {
    ip = new URL(
      'http://[' + ip + ']/'
    ).hostname.slice(1,-1);

    const mapped = ip.match(
      /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/
    );

    if (mapped) {
      const a = parseInt(mapped[1],16);
      const b = parseInt(mapped[2],16);

      return [
        a >> 8, a & 255,
        b >> 8, b & 255
      ].join('.');
    }
  }

  return ip;
}

function locationOf(ip) {
  let data;

  try {
    data = geoip?.lookup(ip);
  } catch {}

  return {
    country:data?.country || 'Unknown',
    region:data?.region || 'Unknown',
    city:data?.city || 'Unknown'
  };
}

function deviceOf(agent) {
  const ua = String(agent || '').slice(0,1000);

  let device = 'Desktop';
  let os = 'Unknown';
  let browser = 'Unknown';

  if (/bot|crawler|spider|headless/i.test(ua)) {
    device = 'Bot';
  } else if (
    /iPad|Tablet|Android(?!.*Mobile)/i.test(ua)
  ) {
    device = 'Tablet';
  } else if (/Mobile|iPhone|Android/i.test(ua)) {
    device = 'Mobile';
  } else if (!ua) {
    device = 'Unknown';
  }

  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  if (/Edg|Edge/i.test(ua)) browser = 'Edge';
  else if (/OPR|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return {device,os,browser};
}

module.exports = function installSecurity(app,auth) {

  const pending = new Map();

  let blocks = new Map();
  let refreshing = false;
  let flushing = false;
  let lastRefresh = 0;
  let lastCleanup = 0;

  const owner = (req,res,next) => {
    res.setHeader('Cache-Control','no-store');

    if (
      accounts.publicUser(req.user).role !== 'superadmin'
    ) {
      return res.status(403).json({
        error:'Website owner only.'
      });
    }

    next();
  };

  const wrap = fn => (req,res,next) =>
    Promise.resolve()
      .then(() => fn(req,res,next))
      .catch(e => {
        console.error('Security:',e.code || e.name);

        res.status(500).json({
          error:'Unable to complete security operation.'
        });
      });

  async function refreshBlocks() {
    if (refreshing) return;

    refreshing = true;

    try {
      const {rows} = await db.query(`
        SELECT host(ip) AS ip,expires_at
        FROM security_blocks
        WHERE expires_at IS NULL OR expires_at>NOW()
      `);

      blocks = new Map(
        rows.map(r => [
          ipOf(r.ip),
          r.expires_at
            ? new Date(r.expires_at).getTime()
            : Infinity
        ])
      );

      lastRefresh = Date.now();

    } catch (e) {
      console.warn('Blocklist refresh failed:',e.code);

    } finally {
      refreshing = false;
    }
  }

  function isBlocked(ip) {
    // Fail open when the blocklist is stale.
    if (Date.now()-lastRefresh > 60000) return false;

    return (blocks.get(ip) || 0) > Date.now();
  }

  function record(ip,req,status,path) {
    const now = new Date().toISOString();
    const day = now.slice(0,10);
    const key = `${day}|${ip}`;

    let item = pending.get(key);

    if (!item) {
      if (pending.size >= 3000) return;

      item = {
        day,
        ip,
        ...locationOf(ip),
        ...deviceOf(req.headers['user-agent']),
        first_seen:now,
        last_seen:now,
        requests:0,
        failed_logins:0,
        rate_limited:0,
        denied:0
      };

      pending.set(key,item);
    }

    item.last_seen = now;

    Object.assign(
      item,
      deviceOf(req.headers['user-agent'])
    );

    item.requests++;

    if (
      path === '/auth/google' &&
      [400,401,403,429].includes(status)
    ) {
      item.failed_logins++;
    }

    if (status === 429) item.rate_limited++;
    if (status === 403) item.denied++;
  }

  async function flush() {
    if (flushing) return;

    flushing = true;

    const batch = [...pending.values()];
    pending.clear();

    try {
      if (batch.length) {
        await db.query(`
          INSERT INTO security_visitors (
            day,ip,country,region,city,
            device,os,browser,first_seen,last_seen,
            requests,failed_logins,rate_limited,denied
          )
          SELECT
            day::date,ip::inet,country,region,city,
            device,os,browser,
            first_seen::timestamptz,
            last_seen::timestamptz,
            requests,failed_logins,rate_limited,denied
          FROM jsonb_to_recordset($1::jsonb) AS x(
            day text,ip text,country text,
            region text,city text,device text,
            os text,browser text,first_seen text,
            last_seen text,requests bigint,
            failed_logins bigint,
            rate_limited bigint,denied bigint
          )
          ON CONFLICT(day,ip) DO UPDATE SET
            country=EXCLUDED.country,
            region=EXCLUDED.region,
            city=EXCLUDED.city,
            device=EXCLUDED.device,
            os=EXCLUDED.os,
            browser=EXCLUDED.browser,
            first_seen=LEAST(
              security_visitors.first_seen,
              EXCLUDED.first_seen
            ),
            last_seen=GREATEST(
              security_visitors.last_seen,
              EXCLUDED.last_seen
            ),
            requests=security_visitors.requests
              +EXCLUDED.requests,
            failed_logins=security_visitors.failed_logins
              +EXCLUDED.failed_logins,
            rate_limited=security_visitors.rate_limited
              +EXCLUDED.rate_limited,
            denied=security_visitors.denied
              +EXCLUDED.denied
        `,[JSON.stringify(batch)]);
      }

      if (Date.now()-lastCleanup > 3600000) {
        await db.query(`
          DELETE FROM security_visitors
          WHERE last_seen<NOW()-INTERVAL '30 days'
        `);

        await db.query(`
          DELETE FROM security_audit
          WHERE created_at<NOW()-INTERVAL '90 days'
        `);

        await db.query(`
          DELETE FROM security_blocks
          WHERE expires_at IS NOT NULL
          AND expires_at<=NOW()
        `);

        lastCleanup = Date.now();
      }

    } catch (e) {
      console.warn('Security log flush failed:',e.code);

    } finally {
      flushing = false;
    }
  }

  if (MODE !== 'off') {
    refreshBlocks();
    flush();

    setInterval(refreshBlocks,15000).unref();
    setInterval(flush,30000).unref();
  }

  // Monitor and optionally restrict backend requests.

  app.use('/api',(req,res,next) => {
    if (MODE === 'off' || req.method === 'OPTIONS') {
      return next();
    }

    const ip = ipOf(req.ip);

    if (!ip) return next();

    const path = req.path;

    // Never store query strings or request bodies.

    res.once('finish',() => {
      record(ip,req,res.statusCode,path);
    });

    if (MODE === 'enforce' && isBlocked(ip)) {
      return res.status(403).json({
        error:'Access restricted. Contact NollyMovies support if you believe this is an error.'
      });
    }

    next();
  });

  // ADMINISTRATOR VISITOR DASHBOARD

  app.get('/api/admin/security',
    auth,owner,wrap(async (req,res) => {

      await flush();

      const days = [1,7,30].includes(
        Number(req.query.days)
      ) ? Number(req.query.days) : 1;

      const [visitors,blocked,audit,summary] =
        await Promise.all([

          db.query(`
            SELECT
              host(ip) AS ip,
              (ARRAY_AGG(country ORDER BY last_seen DESC))[1]
                AS country,
              (ARRAY_AGG(region ORDER BY last_seen DESC))[1]
                AS region,
              (ARRAY_AGG(city ORDER BY last_seen DESC))[1]
                AS city,
              (ARRAY_AGG(device ORDER BY last_seen DESC))[1]
                AS device,
              (ARRAY_AGG(os ORDER BY last_seen DESC))[1]
                AS os,
              (ARRAY_AGG(browser ORDER BY last_seen DESC))[1]
                AS browser,
              MIN(first_seen) AS first_seen,
              MAX(last_seen) AS last_seen,
              SUM(requests)::bigint AS requests,
              SUM(failed_logins)::bigint AS failed_logins,
              SUM(rate_limited)::bigint AS rate_limited,
              SUM(denied)::bigint AS denied,
              BOOL_OR(
                requests>=500 OR
                failed_logins>=5 OR
                rate_limited>=3
              ) AS suspicious
            FROM security_visitors
            WHERE day >=
              (NOW() AT TIME ZONE 'UTC')::date-($1::int-1)
            GROUP BY ip
            ORDER BY MAX(last_seen) DESC
            LIMIT 500
          `,[days]),

          db.query(`
            SELECT host(ip) AS ip,reason,
              blocked_by,created_at,expires_at
            FROM security_blocks
            WHERE expires_at IS NULL OR expires_at>NOW()
            ORDER BY created_at DESC
          `),

          db.query(`
            SELECT id,administrator_id,action,
              host(ip) AS ip,reason,created_at
            FROM security_audit
            ORDER BY created_at DESC
            LIMIT 200
          `),

          db.query(`
            SELECT
              COUNT(DISTINCT ip)::int AS ips,
              COUNT(DISTINCT country) FILTER(
                WHERE country<>'Unknown'
              )::int AS countries,
              COALESCE(SUM(requests),0)::bigint AS requests,
              COUNT(DISTINCT ip) FILTER(
                WHERE requests>=500 OR
                failed_logins>=5 OR
                rate_limited>=3
              )::int AS suspicious
            FROM security_visitors
            WHERE day >=
              (NOW() AT TIME ZONE 'UTC')::date-($1::int-1)
          `,[days])

        ]);

      res.json({
        mode:MODE,
        currentIp:ipOf(req.ip),
        visitors:visitors.rows,
        blocks:blocked.rows,
        audit:audit.rows,
        summary:summary.rows[0]
      });
    })
  );

  // CREATE OR REMOVE AN IP BLOCK

  app.post('/api/admin/security/block',
    auth,owner,wrap(async (req,res) => {

      const ip = ipOf(req.body.ip);
      const reason = String(
        req.body.reason || ''
      ).trim().slice(0,250);

      const duration = String(
        req.body.duration || ''
      );

      const hours = {
        '1h':1,
        '24h':24,
        '7d':168,
        '30d':720
      };

      if (
        !ip ||
        ip === ipOf(req.ip) ||
        reason.length < 5 ||
        (
          duration !== 'permanent' &&
          !Object.hasOwn(hours,duration)
        )
      ) {
        return res.status(400).json({
          error:'Enter a valid IP, duration and reason. You cannot block your current IP.'
        });
      }

      if (!lastRefresh ||
          Date.now()-lastRefresh>60000) {
        await refreshBlocks();
      }

      const expiresAt = duration === 'permanent'
        ? null
        : new Date(Date.now()+hours[duration]*3600000);

      const client = await db.connect();

      try {
        await client.query('BEGIN');

        await client.query(`
          INSERT INTO security_blocks (
            ip,reason,blocked_by,expires_at
          )
          VALUES($1::inet,$2,$3,$4)
          ON CONFLICT(ip) DO UPDATE SET
            reason=EXCLUDED.reason,
            blocked_by=EXCLUDED.blocked_by,
            created_at=NOW(),
            expires_at=EXCLUDED.expires_at
        `,[ip,reason,req.user.id,expiresAt]);

        await client.query(`
          INSERT INTO security_audit(
            administrator_id,action,ip,reason
          )
          VALUES($1,'block',$2::inet,$3)
        `,[
          req.user.id,
          ip,
          `${duration}: ${reason}`
        ]);

        await client.query('COMMIT');

      } catch (e) {
        await client.query('ROLLBACK');
        throw e;

      } finally {
        client.release();
      }

      blocks.set(
        ip,
        expiresAt ? expiresAt.getTime() : Infinity
      );

      await refreshBlocks();

      res.json({ok:true,mode:MODE});
    })
  );

  app.post('/api/admin/security/unblock',
    auth,owner,wrap(async (req,res) => {

      const ip = ipOf(req.body.ip);

      if (!ip) {
        return res.status(400).json({
          error:'Invalid IP address.'
        });
      }

      const client = await db.connect();

      try {
        await client.query('BEGIN');

        const result = await client.query(`
          DELETE FROM security_blocks
          WHERE ip=$1::inet
          RETURNING ip
        `,[ip]);

        if (result.rowCount) {
          await client.query(`
            INSERT INTO security_audit(
              administrator_id,action,ip,reason
            )
            VALUES($1,'unblock',$2::inet,$3)
          `,[
            req.user.id,
            ip,
            'Manually removed by website owner'
          ]);
        }

        await client.query('COMMIT');

      } catch (e) {
        await client.query('ROLLBACK');
        throw e;

      } finally {
        client.release();
      }

      blocks.delete(ip);

      await refreshBlocks();

      res.json({ok:true});
    })
  );
};
