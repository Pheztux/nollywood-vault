import { useEffect, useState } from 'react';
import { API, headers } from './api';

export default function Admin() {
  const [q, setQ] = useState('Chidi Dike full movie');
  const [results, setResults] = useState([]);
  const [picked, setPicked] = useState([]);
  const [genre, setGenre] = useState('Comedy');
  const [chidi, setChidi] = useState(true);
  const [movies, setMovies] = useState([]);
  const [msg, setMsg] = useState('');

  const call = async (path, options = {}) => {
    const d = await fetch(API + path, { ...options, headers: headers() }).then(r => r.json());
    if (d.error) { setMsg(d.error); throw new Error(d.error); }
    return d;
  };
  const load = () => call('/movies').then(setMovies).catch(() => {});
  useEffect(() => { load(); }, []);

  const search = async () => {
    setMsg('Searching...'); setPicked([]);
    try { setResults(await call('/admin/youtube?q=' + encodeURIComponent(q))); setMsg('Tick the movies you want'); } catch {}
  };
  const add = async () => {
    setMsg('Adding...');
    try {
      for (const r of results.filter(r => picked.includes(r.id))) {
        await call('/movies', { method: 'POST', body: JSON.stringify({ title: r.title, year: r.year, poster: r.poster, video_url: 'https://youtu.be/' + r.id, genre, isChidiDike: chidi }) });
      }
      setPicked([]); setMsg('Added!'); load();
    } catch {}
  };
  const remove = async (id) => {
    if (!window.confirm('Delete this movie?')) return;
    try { await call('/movies/' + id, { method: 'DELETE' }); load(); } catch {}
  };
  const line = { display: 'flex', gap: 10, alignItems: 'center', margin: '10px 0' };

  return (
    <div className="modal-box" style={{ margin: '20px auto', maxHeight: 'none' }}>
      <h2>Admin</h2>
      <a href="/">← Back to website</a>
      <input value={q} onChange={e => setQ(e.target.value)} />
      <button className="btn" onClick={search}>Search YouTube</button>
      <p style={{ margin: '10px 0', color: '#f5c518' }}>{msg}</p>
      {results.map(r => (
        <label key={r.id} style={line}>
          <input type="checkbox" style={{ width: 'auto' }} checked={picked.includes(r.id)} onChange={e => setPicked(e.target.checked ? [...picked, r.id] : picked.filter(x => x !== r.id))} />
          <img src={r.poster} width="120" alt="" />
          <span>{r.title}<br /><small>Channel: {r.channel}</small></span>
        </label>
      ))}
      {results.length > 0 && <>
        <label style={line}>Genre:
          <select value={genre} onChange={e => setGenre(e.target.value)}>
            {['Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'].map(g => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label style={line}><input type="checkbox" style={{ width: 'auto' }} checked={chidi} onChange={e => setChidi(e.target.checked)} /> These are Chidi Dike movies</label>
        <button className="btn-gold" onClick={add}>Add {picked.length} selected</button>
      </>}
      <h3 style={{ marginTop: 30 }}>Movies on your site ({movies.length})</h3>
      {movies.map(m => (
        <div key={m.id} style={line}><span style={{ flex: 1 }}>{m.title}</span><button className="btn" onClick={() => remove(m.id)}>Delete</button></div>
      ))}
    </div>
  );
}
