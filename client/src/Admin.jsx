import {
  UsersPanel,
  RequestsPanel
} from './AdminAccounts.jsx';
import { useEffect, useState } from 'react';
import { call } from './api.js';
import './dashboard.css';

const GENRES = [
  'Action', 'Comedy', 'Drama', 'Romance',
  'Thriller', 'Fantasy', 'Crime', 'Family',
  'Adventure', 'Horror'
];

const number = n => Number(n || 0).toLocaleString();

const date = v => v
  ? new Date(v).toLocaleString()
  : 'Unknown';

function downloadCSV(rows) {
  if (!rows.length) return;

  const keys = Object.keys(rows[0]);

  const cell = v => {
    let s = String(v ?? '');

    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;

    return '"' + s.replace(/"/g, '""') + '"';
  };

  const csv = [
    keys.map(cell).join(','),
    ...rows.map(r => keys.map(k => cell(r[k])).join(','))
  ].join('\n');

  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' })
  );

  const a = document.createElement('a');
  a.href = url;
  a.download = 'nollymovies-analytics.csv';
  a.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CollectionPicker({ collections, value, onChange }) {
  return (
    <div className="dash-collection-picker">
      {collections.map(c => (
        <label key={c.id}>
          <input
            type="checkbox"
            checked={value.includes(c.id)}
            onChange={() => onChange(
              value.includes(c.id)
                ? value.filter(id => id !== c.id)
                : [...value, c.id]
            )}
          />
          {c.name}
        </label>
      ))}
    </div>
  );
}

function Table({ columns, rows }) {
  return (
    <div className="dash-table-wrap">
      <table className="dash-table">
        <thead>
          <tr>
            {columns.map(([label]) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || i}>
              {columns.map(([label, render]) => (
                <td key={label}>{render(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {!rows.length && (
        <p className="dash-muted">No records yet.</p>
      )}
    </div>
  );
}

export default function Admin({ user }) {
  const role = user?.role || 'member';

  const [tab, setTab] = useState(
    role === 'moderator'
      ? 'Requests'
      : role === 'editor'
        ? 'Movies'
        : 'Overview'
  );
  const [movies, setMovies] = useState([]);
  const [collections, setCollections] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [users, setUsers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [settings, setSettings] = useState({});
  const [days, setDays] = useState(30);
  const [msg, setMsg] = useState('');

  const [q, setQ] = useState('Chidi Dike full movie');
  const [found, setFound] = useState([]);
  const [next, setNext] = useState('');
  const [picks, setPicks] = useState([]);
  const [genre, setGenre] = useState('Drama');
  const [assign, setAssign] = useState([]);

  const [source, setSource] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [channelQuery, setChannelQuery] = useState('');
  const [channelOptions, setChannelOptions] = useState([]);

  const [filter, setFilter] = useState('');
  const [movieCollection, setMovieCollection] = useState('');
  const [selected, setSelected] = useState([]);
  const [bulkCollections, setBulkCollections] = useState([]);
  const [edit, setEdit] = useState(null);
  const [newCollection, setNewCollection] = useState('');
  const [editCollection, setEditCollection] = useState(null);

  const load = async () => {
    const [m, c] = await Promise.all([
      call('/movies'),
      call('/admin/collections')
    ]);

    setMovies(m);
    setCollections(c);
  };

  const loadAnalytics = () =>
    call(`/admin/analytics?days=${days}`)
      .then(setAnalytics);

  useEffect(() => {
    load().catch(e => setMsg(e.message));
  }, []);

  useEffect(() => {
    if (tab === 'Overview' || tab === 'Analytics') {
      loadAnalytics().catch(e => setMsg(e.message));
    }

    if (tab === 'Users') {
      call('/admin/users')
        .then(setUsers)
        .catch(e => setMsg(e.message));
    }

    if (tab === 'Requests') {
      call('/admin/requests')
        .then(setRequests)
        .catch(e => setMsg(e.message));
    }

    if (tab === 'SEO') {
      call('/settings')
        .then(setSettings)
        .catch(e => setMsg(e.message));
    }
  }, [tab, days]);

  const run = fn => async e => {
    e?.preventDefault();
    setMsg('Working…');

    try {
      setMsg((await fn(e)) || 'Done');
    } catch (err) {
      setMsg(err.message);
    }
  };

  const search = (page = '', channel = source) =>
    run(async () => {
      const params = new URLSearchParams({
        q,
        page,
        channelId: channel
      });

      const data = await call(
        `/admin/youtube?${params}`
      );

      setFound(old =>
        page
          ? [...new Map(
              [...old, ...data.items].map(v => [v.id, v])
            ).values()]
          : data.items
      );

      setNext(data.next);

      if (!page) {
        setPicks([]);
        setSourceFilter('');
      }

      return `${data.items.length} results received`;
    });

  const findChannels = run(async () => {
    const data = await call(
      '/admin/youtube/channels?q=' +
      encodeURIComponent(channelQuery || q)
    );

    setChannelOptions(data);

    return `${data.length} channels found`;
  });

  const sources = [...new Map(
    found.map(v => [
      v.channel_id,
      {
        id: v.channel_id,
        name: v.channel_name || v.channel,
        icon: v.channel_icon
      }
    ])
  ).values()];

  const visibleResults = found.filter(v =>
    !sourceFilter || v.channel_id === sourceFilter
  );

  const importMovies = run(async () => {
    const list = found
      .filter(v => picks.includes(v.id))
      .map(v => ({
        ...v,
        genre,
        collection_ids: assign,
        video_url: `https://youtu.be/${v.id}`
      }));

    const data = await call(
      '/movies',
      'POST',
      { movies: list }
    );

    setPicks([]);
    await load();

    return `Added ${data.added}; existing movies matched: ${data.existing}`;
  });

  const bulkAssign = run(async () => {
    await call('/admin/assign', 'POST', {
      movie_ids: selected,
      collection_ids: bulkCollections
    });

    await load();
    setSelected([]);

    return 'Collections assigned';
  });

  const deleteMovies = run(async () => {
    if (!confirm(`Delete ${selected.length} movies?`)) {
      return 'Cancelled';
    }

    await call('/movies/delete', 'POST', {
      ids: selected
    });

    setSelected([]);
    await load();

    return 'Movies deleted';
  });

  const saveMovie = run(async () => {
    const cast_members = (edit.castText || '')
      .split('\n')
      .map(line => {
        const [name, role, image] =
          line.split('|').map(s => s.trim());

        return { name, role, image };
      })
      .filter(p => p.name);

    await call(`/movies/${edit.id}`, 'PUT', {
      ...edit,
      cast_members
    });

    setEdit(null);
    await load();

    return 'Movie saved';
  });

  const startEdit = m => setEdit({
    ...m,
    collection_ids: m.collection_ids || [],
    castText: (m.cast_members || [])
      .map(p => [
        p.name,
        p.role || '',
        p.image || ''
      ].join(' | '))
      .join('\n')
  });

  const toggle = (id, list, set) =>
    set(list.includes(id)
      ? list.filter(x => x !== id)
      : [...list, id]);

  const shown = movies.filter(m =>
    m.title.toLowerCase().includes(filter.toLowerCase()) &&
    (
      !movieCollection ||
      (m.collection_ids || []).includes(Number(movieCollection))
    )
  );

  const field = key => ({
    value: edit[key] ?? '',
    onChange: e => setEdit({
      ...edit,
      [key]: e.target.value
    })
  });

  const overview = analytics?.overview || {};

  const metrics = [
    ['Visitor sessions', overview.sessions],
    ['Daily IP identifiers', overview.visitor_days],
    ['Page views', overview.page_views],
    ['Movie clicks', overview.clicks],
    ['Playback starts', overview.starts],
    ['30-second watches', overview.watches],
    ['Watch hours', Math.round(Number(overview.seconds || 0) / 3600)],
    ['Registered users', overview.users],
    ['Pending requests', overview.requests]
  ];

  const tabs = [
    'Overview',
    'Movies',
    'Import Movies',
    'Collections',
    'Analytics',
    'Users',
    'Requests',
    'SEO'
  ];

  return (
    <div className="dash">

      <aside className="dash-sidebar">
        <a className="dash-brand" href="/?browse">
          NOLLYMOVIES
        </a>

        <small>Administration</small>

        {tabs.map(t => (
          <button
            key={t}
            className={tab === t ? 'active' : ''}
            onClick={() => {
              setTab(t);
              setMsg('');
            }}
          >
            {t}
          </button>
        ))}

        <a href="/?browse">Visit website ↗</a>

        <button onClick={() => {
          localStorage.removeItem('token');
          location.reload();
        }}>
          Sign out
        </button>
      </aside>

      <main className="dash-main">
        <div className="dash-heading">
          <div>
            <small>Management console</small>
            <h1>{tab}</h1>
          </div>

          <button
            className="btn"
            onClick={run(async () => {
              await load();

              if (tab === 'Overview' || tab === 'Analytics') {
                await loadAnalytics();
              }

              if (tab === 'Users') {
                setUsers(await call('/admin/users'));
              }

              if (tab === 'Requests') {
                setRequests(await call('/admin/requests'));
              }

              return 'Refreshed';
            })}
          >
            Refresh
          </button>
        </div>

        {msg && <div className="dash-message">{msg}</div>}

        {(tab === 'Overview' || tab === 'Analytics') && (
          <>
            <div className="dash-toolbar">
              <select
                value={days}
                onChange={e => setDays(Number(e.target.value))}
              >
                <option value="1">Last 24 hours</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
              </select>

              <button
                className="btn"
                onClick={() => downloadCSV(
                  analytics?.movies || []
                )}
              >
                Export movie analytics
              </button>
            </div>

            <div className="dash-metrics">
              {metrics.map(([label, value], i) => (
                <div className="dash-metric" key={label}>
                  <span className={'dash-dot dot-' + i} />
                  <small>{label}</small>
                  <strong>{number(value)}</strong>
                </div>
              ))}
            </div>

            <div className="dash-panel">
              <h2>Website activity</h2>

              <div className="dash-chart">
                {(analytics?.daily || []).map(d => {
                  const max = Math.max(
                    1,
                    ...analytics.daily.map(x =>
                      Math.max(x.clicks, x.starts, x.watches)
                    )
                  );

                  return (
                    <div className="dash-chart-day" key={d.day}>
                      <div className="dash-bars">
                        <i
                          title={`${d.clicks} clicks`}
                          style={{
                            height: `${d.clicks / max * 100}%`
                          }}
                        />

                        <i
                          title={`${d.starts} starts`}
                          style={{
                            height: `${d.starts / max * 100}%`
                          }}
                        />

                        <i
                          title={`${d.watches} watches`}
                          style={{
                            height: `${d.watches / max * 100}%`
                          }}
                        />
                      </div>

                      <small>{d.day.slice(5)}</small>
                    </div>
                  );
                })}
              </div>

              <p className="dash-muted">
                Blue: clicks · Orange: playback starts ·
                Green: 30-second watches
              </p>
            </div>

            <div className="dash-panel">
              <h2>Movie performance</h2>

              <Table
                rows={analytics?.movies || []}
                columns={[
                  ['Movie', r => r.title],
                  ['Clicks', r => number(r.clicks)],
                  ['Starts', r => number(r.starts)],
                  ['Watches', r => number(r.watches)],
                  ['No-play sessions', r => number(r.click_without_play)],
                  ['Watch minutes', r => number(Math.round(r.seconds / 60))]
                ]}
              />
            </div>

            <div className="dash-split">
              <div className="dash-panel">
                <h2>Visitor locations</h2>

                <Table
                  rows={analytics?.countries || []}
                  columns={[
                    ['Country', r => r.country],
                    ['City', r => r.city || 'Unknown'],
                    ['Sessions', r => number(r.sessions)]
                  ]}
                />
              </div>

              <div className="dash-panel">
                <h2>Devices</h2>

                <Table
                  rows={analytics?.devices || []}
                  columns={[
                    ['Device', r => r.device],
                    ['Sessions', r => number(r.sessions)]
                  ]}
                />

                <h2>Browsers</h2>

                <Table
                  rows={analytics?.browsers || []}
                  columns={[
                    ['Browser', r => r.browser],
                    ['Sessions', r => number(r.sessions)]
                  ]}
                />
              </div>
            </div>

            <p className="dash-muted">
              Analytics are consent-based estimates.
              User totals include all registered accounts.
              IP-derived locations are approximate.
            </p>
          </>
        )}

        {tab === 'Import Movies' && (
          <>
            <div className="dash-panel">
              <h2>Find YouTube movies</h2>

              <form
                className="dash-toolbar"
                onSubmit={search()}
              >
                <input
                  value={q}
                  onChange={e => setQ(e.target.value)}
                  placeholder="Search movie titles or actors"
                />

                <button className="btn primary">
                  Search videos
                </button>
              </form>

              <h3>Search a specific channel</h3>

              <form
                className="dash-toolbar"
                onSubmit={findChannels}
              >
                <input
                  value={channelQuery}
                  onChange={e => setChannelQuery(e.target.value)}
                  placeholder="e.g. Ruth Kadiri 247"
                />

                <button className="btn">Find channels</button>
              </form>

              <div className="dash-source-list">
                <button
                  className={!source ? 'active' : ''}
                  onClick={() => {
                    setSource('');
                    search('', '')();
                  }}
                >
                  All channels
                </button>

                {channelOptions.map(c => (
                  <button
                    key={c.id}
                    className={source === c.id ? 'active' : ''}
                    onClick={() => {
                      setSource(c.id);
                      search('', c.id)();
                    }}
                  >
                    {c.icon && <img src={c.icon} alt="" />}
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            {!!found.length && (
              <>
                <div className="dash-panel">
                  <h2>Filter loaded results by source</h2>

                  <div className="dash-toolbar">
                    <select
                      value={sourceFilter}
                      onChange={e => {
                        setSourceFilter(e.target.value);
                        setPicks([]);
                      }}
                    >
                      <option value="">All loaded channels</option>

                      {sources.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>

                    <button
                      className="btn"
                      disabled={!sourceFilter}
                      onClick={() => {
                        setSource(sourceFilter);
                        search('', sourceFilter)();
                      }}
                    >
                      Search only this channel
                    </button>

                    <button
                      className="btn"
                      onClick={() => setPicks(
                        visibleResults.map(v => v.id)
                      )}
                    >
                      Select all shown
                    </button>

                    <button
                      className="btn"
                      onClick={() => setPicks([])}
                    >
                      Clear
                    </button>
                  </div>

                  <label>Genre</label>

                  <select
                    value={genre}
                    onChange={e => setGenre(e.target.value)}
                  >
                    {GENRES.map(g => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>

                  <h3>Assign collections</h3>

                  <CollectionPicker
                    collections={collections}
                    value={assign}
                    onChange={setAssign}
                  />

                  <button
                    className="btn primary"
                    disabled={!picks.length}
                    onClick={importMovies}
                  >
                    Import {picks.length} selected movies
                  </button>
                </div>

                <div className="dash-movie-grid">
                  {visibleResults.map(v => (
                    <div
                      key={v.id}
                      className={
                        'dash-movie' +
                        (picks.includes(v.id) ? ' picked' : '')
                      }
                    >
                      <button
                        onClick={() => toggle(v.id, picks, setPicks)}
                      >
                        <img src={v.poster} alt="" />

                        <span className="dash-select-mark">
                          {picks.includes(v.id) ? '✓' : '+'}
                        </span>
                      </button>

                      <strong>{v.title}</strong>

                      <div className="dash-source">
                        {v.channel_icon && (
                          <img src={v.channel_icon} alt="" />
                        )}

                        <small>{v.channel_name}</small>
                      </div>
                    </div>
                  ))}
                </div>

                {next && (
                  <button
                    className="btn"
                    onClick={search(next)}
                  >
                    Load more
                  </button>
                )}
              </>
            )}
          </>
        )}

        {tab === 'Movies' && (
          <>
            <div className="dash-panel">
              <h2>Movie library ({movies.length})</h2>

              <div className="dash-toolbar">
                <input
                  value={filter}
                  onChange={e => setFilter(e.target.value)}
                  placeholder="Filter movie titles"
                />

                <select
                  value={movieCollection}
                  onChange={e => setMovieCollection(e.target.value)}
                >
                  <option value="">All collections</option>

                  {collections.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <button
                  className="btn"
                  onClick={() => setSelected(shown.map(m => m.id))}
                >
                  Select all shown
                </button>

                <button
                  className="btn"
                  onClick={() => setSelected([])}
                >
                  Clear
                </button>
              </div>

              <h3>Bulk assign collections</h3>

              <CollectionPicker
                collections={collections}
                value={bulkCollections}
                onChange={setBulkCollections}
              />

              <div className="dash-toolbar">
                <button
                  className="btn primary"
                  disabled={!selected.length || !bulkCollections.length}
                  onClick={bulkAssign}
                >
                  Assign to {selected.length} movies
                </button>

                <button
                  className="btn danger"
                  disabled={!selected.length}
                  onClick={deleteMovies}
                >
                  Delete {selected.length}
                </button>
              </div>
            </div>

            <div className="dash-movie-grid">
              {shown.map(m => (
                <div
                  key={m.id}
                  className={
                    'dash-movie' +
                    (selected.includes(m.id) ? ' picked' : '')
                  }
                >
                  <button onClick={() =>
                    toggle(m.id, selected, setSelected)
                  }>
                    <img src={m.poster} alt="" />

                    <span className="dash-select-mark">
                      {selected.includes(m.id) ? '✓' : '+'}
                    </span>
                  </button>

                  <strong>{m.title}</strong>

                  <small>{m.genre} · {m.year}</small>

                  <small>{m.channel_name}</small>

                  <div className="dash-tags">
                    {collections
                      .filter(c => (m.collection_ids || []).includes(c.id))
                      .map(c => (
                        <span key={c.id}>{c.name}</span>
                      ))}
                  </div>

                  <button
                    className="btn"
                    onClick={() => startEdit(m)}
                  >
                    Edit movie
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'Collections' && (
          <div className="dash-panel">
            <h2>Custom movie collections</h2>

            <form
              className="dash-toolbar"
              onSubmit={run(async () => {
                await call('/admin/collections', 'POST', {
                  name: newCollection
                });

                setNewCollection('');
                await load();

                return 'Collection created';
              })}
            >
              <input
                value={newCollection}
                onChange={e => setNewCollection(e.target.value)}
                placeholder="New collection name"
                required
              />

              <button className="btn primary">
                Create collection
              </button>
            </form>

            <Table
              rows={collections}
              columns={[
                ['Collection', c => c.name],
                ['Movies', c => c.movie_count],
                ['Visible', c => c.is_visible ? 'Yes' : 'No'],
                ['Action', c => (
                  <div className="dash-toolbar">
                    <button
                      className="btn"
                      onClick={() => setEditCollection(c)}
                    >
                      Edit
                    </button>

                    <button
                      className="btn danger"
                      disabled={c.slug === 'chidi-dike'}
                      onClick={run(async () => {
                        if (!confirm(
                          'Delete collection? Movies will remain.'
                        )) return 'Cancelled';

                        await call(
                          `/admin/collections/${c.id}`,
                          'DELETE'
                        );

                        await load();

                        return 'Collection deleted';
                      })}
                    >
                      Delete
                    </button>
                  </div>
                )]
              ]}
            />
          </div>
        )}

        {tab === 'Users' && (
          <div className="dash-panel">
            <h2>Registered users</h2>

            <Table
              rows={users}
              columns={[
                ['Name', u => u.name],
                ['Email', u => u.email],
                ['Registered', u => date(u.created_at)],
                ['Last sign-in/session check', u => date(u.last_active_at)],
                ['Google linked', u => u.google_linked ? 'Yes' : 'No']
              ]}
            />
          </div>
        )}

        {tab === 'Requests' && (
          <div className="dash-panel">
            <h2>Movie requests</h2>

            <Table
              rows={requests}
              columns={[
                ['Movie', r => r.movie_title],
                ['Requested by', r => r.requester || 'Unknown'],
                ['Actors', r => r.actors],
                ['Message', r => r.message],
                ['Link', r => r.youtube_url && (
                  <a
                    href={r.youtube_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open source
                  </a>
                )],
                ['Status', r => (
                  <select
                    value={r.status}
                    onChange={run(async e => {
                      await call(
                        `/admin/requests/${r.id}`,
                        'PUT',
                        {
                          status: e.target.value,
                          admin_note: r.admin_note
                        }
                      );

                      setRequests(await call('/admin/requests'));

                      return 'Request updated';
                    })}
                  >
                    {[
                      'pending',
                      'approved',
                      'fulfilled',
                      'rejected'
                    ].map(s => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )]
              ]}
            />
          </div>
        )}

        {tab === 'SEO' && (
          <form
            className="dash-panel dash-form"
            onSubmit={run(async () => {
              await call('/admin/settings', 'PUT', settings);
              return 'Website SEO saved';
            })}
          >
            <h2>Homepage SEO</h2>

            {[
              ['site_name', 'Website name'],
              ['seo_title', 'Search engine title'],
              ['seo_description', 'Meta description'],
              ['seo_keywords', 'Keywords'],
              ['seo_image', 'Social sharing image URL']
            ].map(([key, label]) => (
              <label key={key}>
                {label}

                <input
                  value={settings[key] || ''}
                  onChange={e => setSettings({
                    ...settings,
                    [key]: e.target.value
                  })}
                />
              </label>
            ))}

            <div className="dash-seo-preview">
              <small>Search preview</small>

              <h3>{settings.seo_title}</h3>

              <small>
                nollywood-vault-client.vercel.app
              </small>

              <p>{settings.seo_description}</p>
            </div>

            <button className="btn primary">
              Save website settings
            </button>

            <p className="dash-muted">
              Individual movie SEO can be edited under Movies.
            </p>
          </form>
        )}
      </main>

      {edit && (
        <div className="overlay">
          <form
            className="modal dash-edit dash-form"
            onSubmit={saveMovie}
          >
            <h2>Edit movie</h2>

            <label>
              Title
              <input required {...field('title')} />
            </label>

            <label>
              Genre
              <select {...field('genre')}>
                {[...new Set([
                  ...GENRES,
                  edit.genre
                ].filter(Boolean))].map(g => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>

            <label>
              Release year
              <input type="number" {...field('year')} />
            </label>

            <h3>Collections</h3>

            <CollectionPicker
              collections={collections}
              value={edit.collection_ids}
              onChange={ids => setEdit({
                ...edit,
                collection_ids: ids
              })}
            />

            {[
              ['poster', 'Poster image URL'],
              ['backdrop', 'Cinematic backdrop URL'],
              ['synopsis', 'Original description'],
              ['curated_synopsis', 'Verified plot synopsis'],
              ['castText', 'Cast: name | character | image URL']
            ].map(([key, label]) => (
              <label key={key}>
                {label}

                {['synopsis','curated_synopsis','castText'].includes(key)
                  ? <textarea rows="4" {...field(key)} />
                  : <input {...field(key)} />}
              </label>
            ))}

            <h3>Movie SEO</h3>

            {[
              ['seo_title', 'SEO title'],
              ['seo_description', 'Meta description'],
              ['seo_keywords', 'Keywords'],
              ['seo_image', 'Social sharing image URL']
            ].map(([key, label]) => (
              <label key={key}>
                {label}
                <input {...field(key)} />
              </label>
            ))}

            <div className="dash-toolbar">
              <button className="btn primary">Save movie</button>

              <button
                type="button"
                className="btn"
                onClick={() => setEdit(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {editCollection && (
        <div className="overlay">
          <form
            className="modal dash-edit dash-form"
            onSubmit={run(async () => {
              await call(
                `/admin/collections/${editCollection.id}`,
                'PUT',
                editCollection
              );

              setEditCollection(null);
              await load();

              return 'Collection saved';
            })}
          >
            <h2>Edit collection</h2>

            <label>
              Name
              <input
                required
                value={editCollection.name}
                onChange={e => setEditCollection({
                  ...editCollection,
                  name: e.target.value
                })}
              />
            </label>

            <label>
              Image URL
              <input
                value={editCollection.image_url || ''}
                onChange={e => setEditCollection({
                  ...editCollection,
                  image_url: e.target.value
                })}
              />
            </label>

            <label>
              Heading colour
              <input
                type="color"
                value={editCollection.accent_color || '#ff9d21'}
                onChange={e => setEditCollection({
                  ...editCollection,
                  accent_color: e.target.value
                })}
              />
            </label>

            <label>
              Display order
              <input
                type="number"
                value={editCollection.sort_order || 0}
                onChange={e => setEditCollection({
                  ...editCollection,
                  sort_order: e.target.value
                })}
              />
            </label>

            <label>
              <input
                type="checkbox"
                checked={editCollection.is_visible}
                onChange={e => setEditCollection({
                  ...editCollection,
                  is_visible: e.target.checked
                })}
              />
              {' '}Visible on website
            </label>

            <button className="btn primary">Save collection</button>

            <button
              type="button"
              className="btn"
              onClick={() => setEditCollection(null)}
            >
              Cancel
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
