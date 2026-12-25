import CampaignLinkGenerator from './CampaignLinkGenerator.jsx';
import {useEffect,useState} from 'react';
import {call} from '../api.js';

const number = value =>
  Number(value || 0).toLocaleString();

function duration(value) {
  const seconds = Math.max(
    0,Math.round(Number(value) || 0)
  );

  const hours = Math.floor(seconds/3600);
  const minutes = Math.floor(seconds%3600/60);
  const remainder = seconds%60;

  return [
    hours ? `${hours}h` : '',
    minutes ? `${minutes}m` : '',
    `${remainder}s`
  ].filter(Boolean).join(' ');
}

function countryName(code) {
  try {
    return new Intl.DisplayNames(
      ['en'],{type:'region'}
    ).of(code) || code;
  } catch {
    return code || 'Unknown';
  }
}

function flag(code) {
  if (!/^[A-Z]{2}$/.test(code || '')) {
    return '🌐';
  }

  return [...code].map(c =>
    String.fromCodePoint(127397+c.charCodeAt(0))
  ).join('');
}

function country(code) {
  return flag(code)+' '+countryName(code);
}

function exportCSV(rows,name) {

  if (!rows.length) return;

  const keys = Object.keys(rows[0]);

  function cell(value) {
    let s = String(value ?? '');

    if (/^\s*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) {
      s = "'"+s;
    }

    return '"'+s.replace(/"/g,'""')+'"';
  }

  const csv = [
    keys.map(cell).join(','),
    ...rows.map(row =>
      keys.map(key => cell(row[key])).join(',')
    )
  ].join('\r\n');

  const url = URL.createObjectURL(
    new Blob(['\uFEFF',csv],{
      type:'text/csv;charset=utf-8'
    })
  );

  const link = document.createElement('a');
  link.href = url;
  link.download = name+'.csv';
  link.click();

  setTimeout(() => URL.revokeObjectURL(url),1000);
}

function Report({title,rows,columns,file}) {

  return (
    <div className="dash-panel">

      <div style={{
        display:'flex',
        justifyContent:'space-between',
        alignItems:'center',
        flexWrap:'wrap',
        gap:12
      }}>
        <h2>{title}</h2>

        <button
          className="btn"
          disabled={!rows.length}
          onClick={() => exportCSV(rows,file)}
        >
          Export CSV
        </button>
      </div>

      <div className="dash-table-wrap">

        <table className="dash-table">
          <thead>
            <tr>
              {columns.map(([label]) => (
                <th key={label}>{label}</th>
              ))}
              <th>Sessions</th>
              <th>Avg. time</th>
              <th>Total time</th>
            </tr>
          </thead>

          <tbody>
            {rows.map((row,index) => (
              <tr key={index}>

                {columns.map(([label,render]) => (
                  <td key={label}>{render(row)}</td>
                ))}

                <td>{number(row.sessions)}</td>

                <td>
                  {duration(row.average_seconds)}
                </td>

                <td>{duration(row.seconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>

      </div>

      {!rows.length && (
        <p className="dash-muted">
          No recorded data for this period.
        </p>
      )}

    </div>
  );
}

export default function AudiencePanel({days=30}) {

  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [version,setVersion] = useState(0);

  useEffect(() => {

    let active = true;

    async function load() {
      try {
        const result = await call(
          `/admin/audience?days=${days}`
        );

        if (active) {
          setData(result);
          setError('');
        }
      } catch(e) {
        if (active) setError(e.message);
      }
    }

    setData(null);
    setError('');
    load();

    const timer = setInterval(load,60000);

    return () => {
      active = false;
      clearInterval(timer);
    };

  },[days,version]);

  if (error) {
    return (
      <div className="dash-panel">
        <h2>Audience analytics</h2>
        <p>{error}</p>

        <button
          className="btn"
          onClick={() => setVersion(v => v+1)}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="dash-panel">
        Loading audience analytics…
      </div>
    );
  }

  const summary = data.summary || {};
  const total = Number(summary.sessions || 0);

  const dailyMax = Math.max(
    1,...(data.daily || [])
      .map(row => Number(row.sessions))
  );

  const colors = [
    '#5d91ef','#2ebd85','#ffad25',
    '#9c83ed','#dd668c','#56bbc7'
  ];

  return (
    <section style={{
      display:'flex',
      flexDirection:'column',
      gap:20,
      margin:'24px 0'
    }}>

      <div style={{
        display:'flex',
        justifyContent:'space-between',
        alignItems:'center',
        flexWrap:'wrap',
        gap:10
      }}>

        <div>
          <small style={{color:'#ffad25'}}>
            AUDIENCE INTELLIGENCE
          </small>
          <h2>Audience & traffic analytics</h2>
        </div>

        <button
          className="btn"
          onClick={() => setVersion(v => v+1)}
        >
          Refresh audience data
        </button>

      </div>

      <div className="dash-metrics">

        {[
          ['Tracked audience sessions',number(total)],
          ['Average visible time',
            duration(summary.average_seconds)],
          ['Total visible time',
            duration(summary.seconds)],
          ['Countries reached',number(summary.countries)]
        ].map(([label,value]) => (
          <div className="dash-metric" key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}

      </div>

      <div className="dash-panel">

        <h2>Traffic acquisition</h2>

        {(data.sources || []).map((row,index) => {

          const percent = total
            ? Number(row.sessions)/total*100
            : 0;

          return (
            <div key={row.source}
              style={{margin:'16px 0'}}>

              <div style={{
                display:'flex',
                justifyContent:'space-between',
                gap:12,
                fontSize:13,
                marginBottom:8
              }}>

                <strong>{row.source}</strong>

                <span>
                  {number(row.sessions)}
                  {' · '}
                  {percent.toFixed(1)}%
                </span>

              </div>

              <div style={{
                height:9,
                background:'#29303b',
                borderRadius:10,
                overflow:'hidden'
              }}>
                <div style={{
                  width:`${percent}%`,
                  height:'100%',
                  background:colors[index%colors.length],
                  borderRadius:10
                }}/>
              </div>

            </div>
          );
        })}

        {!total && (
          <p className="dash-muted">
            No audience sessions recorded yet.
          </p>
        )}

      </div>

      <div className="dash-panel">

        <h2>Audience growth</h2>

        <div style={{
          display:'flex',
          gap:9,
          alignItems:'end',
          minHeight:150,
          overflowX:'auto'
        }}>

          {(data.daily || []).map(row => (
            <div
              key={row.day}
              title={`${row.day}: ${row.sessions} sessions`}
              style={{
                flex:'1 0 32px',
                textAlign:'center',
                fontSize:10
              }}
            >

              <div>{number(row.sessions)}</div>

              <div style={{
                height:110,
                display:'flex',
                alignItems:'end',
                margin:'5px 0'
              }}>
                <div style={{
                  height:`${Number(row.sessions)/dailyMax*100}%`,
                  width:'100%',
                  background:'#ffad25',
                  borderRadius:'5px 5px 0 0'
                }}/>
              </div>

              <small>{row.day.slice(5)}</small>

            </div>
          ))}

        </div>

      </div>

      <Report
        title="Audience by country"
        rows={data.countries || []}
        file="nollymovies-audience-countries"
        columns={[
          ['Country',r => country(r.country)]
        ]}
      />

      <Report
        title="Audience by region and city"
        rows={data.cities || []}
        file="nollymovies-audience-cities"
        columns={[
          ['Country',r => country(r.country)],
          ['Region',r => r.region || 'Unknown'],
          ['City',r => r.city || 'Unknown']
        ]}
      />

      <Report
        title="Traffic sources and engagement"
        rows={data.sources || []}
        file="nollymovies-traffic-sources"
        columns={[
          ['Source',r => r.source]
        ]}
      />

      <Report
        title="Referring websites"
        rows={data.referrers || []}
        file="nollymovies-referring-websites"
        columns={[
          ['Website',r => r.referrer]
        ]}
      />

      <CampaignLinkGenerator/>

<Report
  title="Marketing campaigns"
        rows={data.campaigns || []}
        file="nollymovies-marketing-campaigns"
        columns={[
          ['Platform',r => r.source],
          ['Campaign',r => r.campaign]
        ]}
      />

      <Report
        title="Top landing pages"
        rows={data.landingPages || []}
        file="nollymovies-landing-pages"
        columns={[
          ['Entry page',r => (
            <a
              href={r.landing_page}
              target="_blank"
              rel="noopener noreferrer"
            >
              {r.landing_page === '/'
                ? 'Homepage'
                : r.landing_page}
            </a>
          )]
        ]}
      />

      <Report
        title="Device engagement"
        rows={data.devices || []}
        file="nollymovies-device-engagement"
        columns={[
          ['Device',r => r.device]
        ]}
      />

      <p className="dash-muted">
        Audience statistics cover consented browser
        sessions only. Visible time includes browsing
        and time spent watching movies with the page
        visible. It is not a measure of attention.
        Locations are approximate. Missing referral
        information is classified as direct or unknown.
        Session totals are separate from existing
        movie-event analytics.
      </p>

    </section>
  );
}
