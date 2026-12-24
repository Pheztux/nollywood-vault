export const API = import.meta.env.VITE_API_URL;

const smallWords = new Set([
  'a', 'an', 'the', 'and', 'or',
  'of', 'in', 'on', 'at', 'to',
  'for', 'by', 'with', 'from'
]);

const acronyms = new Set([
  'TV', 'HD', 'UHD', 'DVD',
  'UK', 'USA', 'US', 'BBC',
  'CEO', 'DNA', 'NYC', 'VIP'
]);

function titleCase(value) {
  if (!value) return '';

  return String(value)
    .trim()
    .split(/\s+/)
    .map((word, i, words) => {
      if (acronyms.has(word.toUpperCase())) {
        return word.toUpperCase();
      }

      const lower = word.toLowerCase();

      if (
        i !== 0 &&
        i !== words.length - 1 &&
        smallWords.has(lower)
      ) {
        return lower;
      }

      if (
        word !== word.toUpperCase() &&
        word !== word.toLowerCase()
      ) {
        return word.charAt(0).toUpperCase()
          + word.slice(1);
      }

      return lower.charAt(0).toUpperCase()
        + lower.slice(1);
    })
    .join(' ');
}

function sentenceCase(value, cast = []) {
  if (!value) return '';

  const text = String(value).trim();

  const lines = text.split('\n').map(line => {
    const letters = line.match(/[a-z]/gi) || [];
    const upper = line.match(/[A-Z]/g) || [];

    if (
      letters.length &&
      upper.length / letters.length > 0.65
    ) {
      return line.toLowerCase();
    }

    return line.replace(
      /\b[A-Z]{3,}\b/g,
      word => acronyms.has(word)
        ? word
        : word.toLowerCase()
    );
  });

  let result = lines.join('\n')
    .replace(
      /(^|[.!?]\s+|\n\s*)([a-z])/g,
      (_, prefix, letter) =>
        prefix + letter.toUpperCase()
    )
    .replace(/\bi\b/g, 'I');

  const names = [
    'Chidi Dike',
    'Maurice Sam',
    'Ruth Kadiri',
    'Omoni Oboli',
    'Uchenna Mbunabo',
    'Nollywood',
    'Nigeria',
    'Nigerian',
    'Africa',
    'African',
    'Lagos',
    'Abuja',
    'YouTube',

    ...(
      Array.isArray(cast)
        ? cast.map(p => titleCase(p.name))
        : []
    )
  ];

  for (const name of names) {
    if (!name) continue;

    const escaped = name.replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&'
    );

    result = result.replace(
      new RegExp(`\\b${escaped}\\b`, 'gi'),
      name
    );
  }

  for (const acronym of acronyms) {
    result = result.replace(
      new RegExp(`\\b${acronym}\\b`, 'gi'),
      acronym
    );
  }

  return result;
}

export const headers = () => {
  const token = localStorage.getItem('token');

  return {
    'Content-Type': 'application/json',

    ...(token && {
      Authorization: `Bearer ${token}`
    })
  };
};

export async function call(
  path,
  method = 'GET',
  body
) {
  const r = await fetch(API + path, {
    method,
    headers: headers(),
    body: body && JSON.stringify(body)
  });

  const data = await r.json();

  if (!r.ok) {
    throw new Error(
      data.error || 'Request failed'
    );
  }

  const adminPage = new URLSearchParams(
    window.location.search
  ).has('admin');

  if (
    path === '/movies' &&
    method === 'GET' &&
    Array.isArray(data) &&
    !adminPage
  ) {
    return data.map(movie => ({
      ...movie,

      title: titleCase(movie.title),

      synopsis: sentenceCase(
        movie.synopsis,
        movie.cast_members
      ),

      curated_synopsis: sentenceCase(
        movie.curated_synopsis,
        movie.cast_members
      ),

      cast_members: Array.isArray(movie.cast_members)
        ? movie.cast_members.map(person => ({
            ...person,
            name: titleCase(person.name),
            role: titleCase(person.role)
          }))
        : []
    }));
  }

  return data;
}
