
const db = require('../db');

const placements = [
  'home_top',
  'home_between',
  'home_bottom',
  'movie_top',
  'movie_bottom'
];

const sizes = [
  '970x90', '970x250', '728x90',
  '468x60', '320x50', '320x100',
  '300x250', '160x300', '160x600'
];

function allowedHost(host) {
  return String(process.env.ADSTERRA_SCRIPT_HOSTS || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .includes(host);
}

function https(value) {
  try {
    const url = new URL(value);

    return url.protocol === 'https:' &&
      !url.username &&
      !url.password
      ? url.href : '';

  } catch {
    return '';
  }
}

function validPath(path, key) {
  return (
    path === `/${key}/invoke.js` ||
    path === `/22/${key}`
  );
}

function parseAdsterra(code) {
  code = String(code || '');

  if (!code || code.length > 20000) {
    throw new Error('Paste valid Adsterra banner code.');
  }

  const key = code.match(
    /['"]?key['"]?\s*:\s*['"]([a-zA-Z0-9_-]{16,128})['"]/
  )?.[1];

  const width = Number(code.match(
    /['"]?width['"]?\s*:\s*(\d+)/
  )?.[1]);

  const height = Number(code.match(
    /['"]?height['"]?\s*:\s*(\d+)/
  )?.[1]);

  const format = code.match(
    /['"]?format['"]?\s*:\s*['"]([^'"]+)['"]/
  )?.[1];

  const scripts = [...code.matchAll(
    /<script\b[^>]*\bsrc\s*=\s*['"]((?:https:)?\/\/[^'"]+)['"][^>]*>/gi
  )];

  if (
    !key ||
    format !== 'iframe' ||
    !sizes.includes(`${width}x${height}`) ||
    scripts.length !== 1
  ) {
    throw new Error(
      'Paste standard Adsterra iframe banner code. Social Bar and Popunder are not banner formats.'
    );
  }

  const raw = scripts[0][1];

  const url = new URL(
    raw.startsWith('//') ? 'https:' + raw : raw
  );

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash ||
    !validPath(url.pathname, key)
  ) {
    throw new Error('Invalid Adsterra banner script URL.');
  }

  if (!allowedHost(url.hostname)) {
    throw new Error(
      `Add ${url.hostname} to ADSTERRA_SCRIPT_HOSTS in Render.`
    );
  }

  return {
    key,
    host: url.hostname,
    path: url.pathname,
    width,
    height
  };
}

function validate(body) {
  const name = String(body.name || '')
    .trim().slice(0, 150);

  const provider = body.provider || 'direct';

  if (
    !name ||
    !placements.includes(body.placement) ||
    !['direct', 'adsterra'].includes(provider)
  ) {
    throw new Error('Enter valid advertisement details.');
  }

  let image = '';
  let destination = '';
  let width = Number(body.width);
  let height = Number(body.height);

  let adKey = null;
  let adHost = null;
  let adPath = null;

  if (provider === 'adsterra') {
    const parsed = parseAdsterra(body.ad_code);

    width = parsed.width;
    height = parsed.height;
    adKey = parsed.key;
    adHost = parsed.host;
    adPath = parsed.path;

  } else {
    image = https(body.image_url);
    destination = https(body.destination_url);

    if (
      !image ||
      !destination ||
      !sizes.includes(`${width}x${height}`)
    ) {
      throw new Error(
        'Enter valid banner URLs and dimensions.'
      );
    }
  }

  const start = body.starts_at
    ? new Date(body.starts_at) : null;

  const end = body.ends_at
    ? new Date(body.ends_at) : null;

  if (
    (start && !Number.isFinite(start.getTime())) ||
    (end && !Number.isFinite(end.getTime())) ||
    (start && end && start >= end)
  ) {
    throw new Error('Invalid advertisement schedule.');
  }

  return [
    name,
    body.placement,
    image,
    destination,
    width,
    height,
    body.enabled === true,
    start,
    end,
    provider,
    adKey,
    adHost,
    adPath
  ];
}

function install(app, auth, manager, wrap) {

  app.get('/api/advertisements',
    wrap(async (req, res) => {

      const { rows } = await db.query(
        `SELECT id,name,placement,image_url,
           destination_url,width,height,
           provider,ad_key,ad_host,ad_path
         FROM advertisements
         WHERE enabled=TRUE
         AND (starts_at IS NULL OR starts_at<=NOW())
         AND (ends_at IS NULL OR ends_at>NOW())
         ORDER BY id DESC`
      );

      res.setHeader(
        'Cache-Control',
        'public,max-age=30'
      );

      res.json(rows.filter(ad => {
        if (ad.provider !== 'adsterra') return true;

        const path = ad.ad_path ||
          `/${ad.ad_key}/invoke.js`;

        return (
          allowedHost(ad.ad_host) &&
          validPath(path, ad.ad_key)
        );
      }));
    })
  );

  app.get('/api/admin/advertisements',
    auth, manager,
    wrap(async (req, res) => {

      const { rows } = await db.query(
        'SELECT * FROM advertisements ORDER BY id DESC'
      );

      res.json(rows);
    })
  );

  app.post('/api/admin/advertisements',
    auth, manager,
    wrap(async (req, res) => {

      let values;

      try {
        values = validate(req.body);
      } catch (e) {
        return res.status(400).json({
          error: e.message
        });
      }

      const { rows } = await db.query(
        `INSERT INTO advertisements(
           name,placement,image_url,destination_url,
           width,height,enabled,starts_at,ends_at,
           provider,ad_key,ad_host,ad_path
         )
         VALUES(
           $1,$2,$3,$4,$5,$6,$7,
           $8,$9,$10,$11,$12,$13
         )
         RETURNING *`,
        values
      );

      res.json(rows[0]);
    })
  );

  app.put('/api/admin/advertisements/:id',
    auth, manager,
    wrap(async (req, res) => {

      let values;

      try {
        values = validate(req.body);
      } catch (e) {
        return res.status(400).json({
          error: e.message
        });
      }

      const { rows } = await db.query(
        `UPDATE advertisements SET
           name=$1,
           placement=$2,
           image_url=$3,
           destination_url=$4,
           width=$5,
           height=$6,
           enabled=$7,
           starts_at=$8,
           ends_at=$9,
           provider=$10,
           ad_key=$11,
           ad_host=$12,
           ad_path=$13
         WHERE id=$14
         RETURNING *`,
        [...values, req.params.id]
      );

      if (!rows.length) {
        return res.status(404).json({
          error: 'Advertisement not found.'
        });
      }

      res.json(rows[0]);
    })
  );

  app.patch('/api/admin/advertisements/:id',
    auth, manager,
    wrap(async (req, res) => {

      if (typeof req.body.enabled !== 'boolean') {
        return res.status(400).json({
          error: 'Invalid advertisement status.'
        });
      }

      const result = await db.query(
        `UPDATE advertisements
         SET enabled=$1 WHERE id=$2`,
        [req.body.enabled, req.params.id]
      );

      if (!result.rowCount) {
        return res.status(404).json({
          error: 'Advertisement not found.'
        });
      }

      res.json({ ok: true });
    })
  );

  app.delete('/api/admin/advertisements/:id',
    auth, manager,
    wrap(async (req, res) => {

      await db.query(
        'DELETE FROM advertisements WHERE id=$1',
        [req.params.id]
      );

      res.json({ ok: true });
    })
  );
}

module.exports = { install };
