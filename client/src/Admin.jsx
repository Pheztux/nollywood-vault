import { useEffect, useState } from 'react';
import { call } from './api.js';

const GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Fantasy'];

export default function Admin() {
  const [movies, setMovies] = useState([]);
  const [found, setFound] = useState([]);
  const [next, setNext] = useState('');
  const [q, setQ] = useState('Chidi Dike full movie');
  const [genre, setGenre] = useState('Drama');
  const [chidi, setChidi] = useState(true);
  const [picks, setPicks] = useState([]);
  const [dels, setDels] = useState([]);
  const [edit, setEdit] = useState(null);
  const [filter, setFilter] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => call('/movies').then(setMovies);
  useEffect(() => { load(); }, []);

  const run = fn => async e => {
    e?.preventDefault();
    setMsg('Working…');
    try { setMsg((await fn()) || ''); } catch (err) { setMsg(err.message); }
  };
  const search = page => run(async () => {
    const d = await call(`/admin/youtube?q=${encodeURIComponent(q)}&page=${page}`);
    setFound(old => page ? [...old, ...d.items] : d.items);
    setNext(d.next);
    if (!page) setPicks([]);
  });
  const add = run(async () => {
    const list = found.filter(v => picks.includes(v.id)).map(v => ({
      ...v, genre, is_chidi_dike: chidi, video_url: `https://youtu.be/${v.id}`
    }));
    const d = await call('/movies', 'POST', { movies: list });
    setPicks([]);
    await load();
    return `Added ${d.added} movies (duplicates skipped)`;
  });
  const remove = run(async () => {
    if (!window.confirm(`Delete ${dels.length} movies?`)) return;
    await call('/movies/delete', 'POST', { ids: dels });
    setDels([]);
    await load();
    return 'Deleted';
  });
  const save = run(async () => {
    await call(`/movies/${edit.id}`, 'PUT', edit);
    setEdit(null);
    await load();
    return 'Saved';
  });

  const toggle = (list, set, id) => set(list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  const shown = movies.filter(m => m.title.toLowerCase().includes(filter.toLowerCase()));
  const input = key => ({ value: edit[key] || '', onChange: e => setEdit({ ...edit, [key]: e.target.value }) });

  return (
    <div className="admin">
      <header><a className="logo" href="/">NOLLY<span>MOVIES</span></a><span>Admin</span></header>
      {msg && <div className="toast">{msg}</div>}

      <h2>Add movies</h2>
      <form className="bar" onSubmit={search('')}>
        <input value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn primary">Search</button>
      </form>
      {found.length > 0 && (
        <div className="bar sticky">
          <button className="btn" onClick={() => setPicks(found.map(v => v.id))}>Select all</button>
          <button className="btn" onClick={() => setPicks([])}>Clear</button>
          <select value={genre} onChange={e => setGenre(e.target.value)}>
            {GENRES.map(g => <option key={g}>{g}</option>)}
          </select>
          <label><input type="checkbox" checked={chidi} onChange={e => setChidi(e.target.checked)} /> Chidi Dike</label>
          <button className="btn primary" disabled={!picks.length} onClick={add}>Add {picks.length} selected</button>
        </div>
      )}
      <div className="grid">
        {found.map(v => (
          <div key={v.id} className={'card' + (picks.includes(v.id) ? ' picked' : '')}
            onClick={() => toggle(picks, setPicks, v.id)}>
            <img src={v.poster} alt="" />
            <p>{v.title}</p>
            <small>{v.channel}</small>
          </div>
        ))}
      </div>
      {next && <button className="btn" onClick={search(next)}>Load more</button>}

      <h2>On your website ({movies.length})</h2>
      <div className="bar sticky">
        <input placeholder="Filter by title" value={filter} onChange={e => setFilter(e.target.value)} />
        <button className="btn" onClick={() => setDels(shown.map(m => m.id))}>Select all</button>
        <button className="btn" onClick={() => setDels(movies.filter(m => !m.video_url?.includes('youtu')).map(m => m.id))}>
          Select non-playing samples
        </button>
        <button className="btn" onClick={() => setDels([])}>Clear</button>
        <button className="btn danger" disabled={!dels.length} onClick={remove}>Delete {dels.length} selected</button>
      </div>
      <div className="grid">
        {shown.map(m => (
          <div key={m.id} className={'card' + (dels.includes(m.id) ? ' picked' : '')}
            onClick={() => toggle(dels, setDels, m.id)}>
            <img src={m.poster} alt="" />
            <p>{m.title}</p>
            <button className="btn" onClick={e => { e.stopPropagation(); setEdit(m); }}>Edit</button>
          </div>
        ))}
      </div>

      {edit && (
        <div className="overlay">
          <form className="modal auth" onSubmit={save}>
            <h2>Edit movie</h2>
            <input placeholder="Title" required {...input('title')} />
            <select {...input('genre')}>{GENRES.map(g => <option key={g}>{g}</option>)}</select>
            <input type="number" placeholder="Year" {...input('year')} />
            <textarea rows="4" placeholder="Description" {...input('synopsis')} />
            <input placeholder="Picture link" {...input('poster')} />
            <label><input type="checkbox" checked={!!edit.is_chidi_dike}
              onChange={e => setEdit({ ...edit, is_chidi_dike: e.target.checked })} /> Chidi Dike</label>
            <button className="btn primary">Save</button>
            <button type="button" className="link" onClick={() => setEdit(null)}>Cancel</button>
          </form>
        </div>
      )}
    </div>
  );
}
