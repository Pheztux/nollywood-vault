export const API = import.meta.env.VITE_API_URL;

const smallWords = new Set([
  'a', 'an', 'the', 'and', 'or',
  'of', 'in', 'on', 'at', 'to',
  'for', 'by', 'with', 'from'
]);

function titleCase(value) {
  if (!value) return '';

  const text = String(value);

  if (text !== text.toUpperCase()) {
    return text;
  }

  return text.toLowerCase()
    .split(' ')
    .map((word, i, words) => {
      if (
        i !== 0 &&
        i !== words.length - 1 &&
        smallWords.has(word)
      ) {
        return word;
      }

      return word.charAt(0).toUpperCase()
        + word.slice(1);
    })
    .join(' ');
}

function sentenceCase(value) {
  if (!value) return '';

  const text = String(value);

  if (text !== text.toUpperCase()) {
    return text;
  }

  return text.toLowerCase()
    .replace(
      /(^|[.!?]\s+|\n\s*)([a-z])/g,
      (_, prefix, letter) =>
        prefix + letter.toUpperCase()
    )
    .replace(/\bi\b/g, 'I')
    .replace(/\bchidi dike\b/gi, 'Chidi Dike')
    .replace(/\bnollywood\b/gi, 'Nollywood')
    .replace(/\bnigeria\b/gi, 'Nigeria')
    .replace(/\byoutube\b/gi, 'YouTube');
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
      synopsis: sentenceCase(movie.synopsis),
      curated_synopsis: sentenceCase(
        movie.curated_synopsis
      )
    }));
  }

  return data;
}
