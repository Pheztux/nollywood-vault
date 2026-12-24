export const API = import.meta.env.VITE_API_URL;

export const headers = () => {
  const token = localStorage.getItem('token');
  return { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) };
};

export async function call(path, method = 'GET', body) {
  const r = await fetch(API + path, { method, headers: headers(), body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
