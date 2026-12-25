
const db = require('../db');

const placements = [
  'home_top',
  'home_between',
  'home_bottom',
  'movie_top',
  'movie_bottom'
];

const sizes = [
  [970, 90],
  [970, 250],
  [728, 90],
  [468, 60],
  [320, 100],
  [300, 250]
];

function https(value) {
  try {
    const url = new URL(value);

    return url.protocol === 'https:' &&
      !url.username &&
      !url.password
      ? url.href
      : '';
  } catch {
    return '';
  }
}

function validate(body) {
  const name = String(body.name || '').trim().slice(0, 150);
  const placement = body.placement;
  const image = https(body.image_url);
  const destination = https(body.destination_url);

  const width = Number(body.width);
  const height = Number(body.height);

  if (
    !name ||
    !placements.includes(placement) ||
    !image ||
    !destination ||
    !sizes.some(([w,h]) => w === width && h === height)
  ) {
    throw new Error(
      'Enter a valid name, placement, size and HTTPS URLs.'
    );
  }

  const start = body.starts_at
    ? new Date(body.starts_at)
    : null;

  const end = body.ends_at
    ? new Date(body.ends_at)
    : null;

  if (
    (start && !Number.isFinite(start.getTime())) ||
    (end && !Number.isFinite(end.getTime())) ||
    (start && end && start >= end)
  ) {
    throw new Error('Invalid advertisement schedule.');
  }

  return [
    name,
    placement,
    image,
    destination,
    width,
    height,
    body.enabled === true,
    start,
    end
  ];
}

function install(app, auth, manager, wrap) {

  // Public advertisements: only active campaigns.

  app.get('/api/advertisements',
    wrap(async (req, res) => {
      const { rows } = await db.query(
        `SELECT id,name,placement,image_url,
           destination_url,width,height
         FROM advertisements
         WHERE enabled=TRUE
        
