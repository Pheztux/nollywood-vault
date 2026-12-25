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
  '468x60', '320x100', '300x250'
];

function https(value) {
  try {
    const url = new URL(value);

    return url.protocol === 'https:' &&
      !url.username && !url.password
      ? url.href : '';
  } catch {
    return '';
  }
}

function validate(body) {
  const name = String(body.name || '').trim().slice(0,150);
  const image = https(body.image_url);
  const destination = https(body.destination_url);
  const width = Number(body.width);
  const height = Number(body.height);

  if (
    !name ||
    !placements.includes(body.placement) ||
    !image ||
    !destination ||
    !sizes.includes(`${width}x${height}`)
  ) {
    throw new Error('Enter valid advertisement details.');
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
    name, body.placement, image, destination,
    width, height, body.enabled === true,
    start, end
  ];
}

function install(app, auth, manager, wrap) {

  app.get('/api/advertisements',
    wrap(async (req, res) => {
      const { rows } = await db.query(
        `SELECT id,name,placement,image_url,
           destination_url,width,height
         FROM advertisements
         WHERE enabled=TRUE
         AND (starts_at IS NULL OR starts_at<=NOW())
         AND (ends_at IS NULL OR ends_at>NOW())
         ORDER BY id DESC`
      );

      res.setHeader('Cache-Control','public,max-age=30');
      res.json(rows);
    })
  );

  app.get('/api/admin/advertisements',
    auth, manager,
    wrap(async (req,res) => {
      const { rows } = await db.query(
        'SELECT * FROM advertisements ORDER BY id DESC'
      );

      res.json(rows);
    })
  );

  app.post('/api/admin/advertisements',
    auth, manager,
    wrap(async (req,res) => {
      let values;

      try {
        values = validate(req.body);
      } catch (e) {
        return res.status(400).json({error:e.message});
      }

      const { rows } = await db.query(
        `INSERT INTO advertisements(
           name,placement,image_url,destination_url,
           width,height,enabled,starts_at,ends_at
         ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING *`,
        values
      );

      res.json(rows[0]);
    })
  );

  app.put('/api/admin/advertisements/:id',
    auth, manager,
    wrap(async (req,res) => {
      let values;

      try {
        values = validate(req.body);
      } catch (e) {
        return res.status(400).json({error:e.message});
      }

      const { rows } = await db.query(
        `UPDATE advertisements SET
           name=$1,placement=$2,image_url=$3,
           destination_url=$4,width=$5,height=$6,
           enabled=$7,starts_at=$8,ends_at=$9
         WHERE id=$10 RETURNING *`,
        [...values,req.params.id]
      );

      if (!rows.length) {
        return res.status(404).json({
          error:'Advertisement not found.'
        });
      }

      res.json(rows[0]);
    })
  );

  app.patch('/api/admin/advertisements/:id',
    auth, manager,
    wrap(async (req,res) => {
      if (typeof req.body.enabled !== 'boolean') {
        return res.status(400).json({
          error:'Invalid advertisement status.'
        });
      }

      const result = await db.query(
        'UPDATE advertisements SET enabled=$1 WHERE id=$2',
        [req.body.enabled,req.params.id]
      );

      if (!result.rowCount) {
        return res.status(404).json({
          error:'Advertisement not found.'
        });
      }

      res.json({ok:true});
    })
  );

  app.delete('/api/admin/advertisements/:id',
    auth, manager,
    wrap(async (req,res) => {
      await db.query(
        'DELETE FROM advertisements WHERE id=$1',
        [req.params.id]
      );

      res.json({ok:true});
    })
  );
}

module.exports = { install };
