
const ORIGIN = 'https://nollywood-vault-client.vercel.app';
const API = 'https://nollywood-vault.onrender.com/api';

const escape = value => String(value || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function safeImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export default async function handler(req, res) {
  const id = String(req.query.id || '');

  if (!/^\d{1,10}$/.test(id)) {
    return res.status(400).send('Invalid movie');
  }

  let movie;

  try {
    const response = await fetch(
      `${API}/seo/movie/${id}`,
      { signal: AbortSignal.timeout(15000) }
    );

    if (response.status === 404) {
      return res.status(404).send('Movie not found');
    }

    if (!response.ok) throw new Error();

    movie = await response.json();

  } catch {
    res.setHeader('Retry-After', '30');

    return res.status(503).send(
      'The movie catalogue is temporarily unavailable. Please try again.'
    );
  }

  const title = escape(
    movie.title || 'Watch Nollywood Movies'
  );

  const description = escape(
    movie.description || 'Discover Nollywood on NollyMovies.'
  );

  const image = escape(safeImage(movie.image));
  const keywords = escape(movie.keywords);
  const url = `${ORIGIN}/movie/${id}`;

  const metadata = `
    <title>${title} | NollyMovies</title>
    <meta name="description" content="${description}">
    <meta name="keywords" content="${keywords}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="NollyMovies">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${url}">
    ${image ? `<meta property="og:image" content="${image}">` : ''}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    ${image ? `<meta name="twitter:image" content="${image}">` : ''}
    <link rel="canonical" href="${url}">
  `;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');

  res.setHeader(
    'Cache-Control',
    'public, max-age=0, s-maxage=300'
  );

  try {
    const response = await fetch(
      `${ORIGIN}/index.html`,
      {
        signal: AbortSignal.timeout(10000),
        redirect: 'manual'
      }
    );

    if (!response.ok) throw new Error();

    let html = await response.text();

    if (
      !html.includes('id="root"') ||
      !html.includes('</head>')
    ) {
      throw new Error();
    }

    html = html
      .replace(/<title>[\s\S]*?<\/title>/gi, '')
      .replace('</head>', metadata + '</head>');

    return res.status(200).send(html);

  } catch {
    return res.status(200).send(`
      <!doctype html>
      <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        ${metadata}
      </head>
      <body style="
        background:#080808;
        color:#fff;
        font-family:system-ui;
        max-width:700px;
        margin:40px auto;
        padding:20px;
      ">
        <h2 style="color:#ff9d21">NOLLYMOVIES</h2>

        ${image ? `
          <img src="${image}" alt=""
            style="width:100%;border-radius:12px">
        ` : ''}

        <h1>${title}</h1>
        <p style="line-height:1.7">${description}</p>

        <a href="${ORIGIN}/?browse&amp;movie=${id}"
          style="
            display:inline-block;
            padding:14px 25px;
            background:#ff9d21;
            color:#111;
            text-decoration:none;
            border-radius:8px;
            font-weight:bold;
          ">
          Watch Now
        </a>
      </body>
      </html>
    `);
  }
}
