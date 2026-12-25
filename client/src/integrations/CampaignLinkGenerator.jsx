
import { useState } from 'react';

const SITE = 'https://nollymovies.com.ng';

const PLATFORMS = [
  'Facebook',
  'Instagram',
  'WhatsApp',
  'TikTok',
  'YouTube',
  'Telegram',
  'Snapchat',
  'Pinterest',
  'Email',
  'Google',
  'Bing',
  'Reddit',
  'Twitter'
];

export default function CampaignLinkGenerator() {

  const [destination,setDestination] =
    useState(SITE + '/?browse');

  const [source,setSource] =
    useState('facebook');

  const [campaign,setCampaign] =
    useState('');

  const [medium,setMedium] =
    useState('social');

  const [message,setMessage] =
    useState('');

  function generate() {
    try {
      const url = new URL(destination);

      if (
        url.origin !== SITE ||
        url.username ||
        url.password ||
        !campaign.trim()
      ) return '';

      const name = campaign
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g,'_')
        .slice(0,60);

      url.searchParams.set(
        'utm_source',source
      );

      url.searchParams.set(
        'utm_medium',medium
      );

      url.searchParams.set(
        'utm_campaign',name
      );

      return url.href;

    } catch {
      return '';
    }
  }

  const link = generate();

  async function copy() {
    if (!link) return;

    try {
      await navigator.clipboard.writeText(link);
      setMessage('Campaign link copied!');

    } catch {
      setMessage(
        'Select and copy the generated link manually.'
      );
    }
  }

  const fieldStyle = {
    width:'100%',
    padding:'12px',
    borderRadius:8,
    background:'#10141c',
    color:'#e9edf5',
    border:'1px solid #354050',
    boxSizing:'border-box',
    font:'inherit'
  };

  const labelStyle = {
    display:'flex',
    flexDirection:'column',
    gap:8,
    fontSize:13
  };

  return (
    <section className="dash-panel"
      style={{margin:'20px 0'}}>

      <small style={{
        color:'#ffad25',
        letterSpacing:2
      }}>
        MARKETING TOOLS
      </small>

      <h2>Campaign Link Generator</h2>

      <p className="dash-muted">
        Create trackable links and discover which
        platforms bring visitors to NollyMovies.
      </p>

      <div style={{
        display:'flex',
        flexDirection:'column',
        gap:18,
        marginTop:20
      }}>

        <label style={labelStyle}>
          Movie or website URL

          <input
            style={fieldStyle}
            type="url"
            value={destination}
            onChange={e => {
              setDestination(e.target.value);
              setMessage('');
            }}
          />
        </label>

        <div style={{
          display:'grid',
          gridTemplateColumns:
            'repeat(auto-fit,minmax(160px,1fr))',
          gap:15
        }}>

          <label style={labelStyle}>
            Promotion platform

            <select
              style={fieldStyle}
              value={source}
              onChange={e => {
                const value = e.target.value;

                setSource(value);
                setMessage('');

                setMedium(
                  value === 'email'
                    ? 'email'
                    : ['google','bing'].includes(value)
                      ? 'search'
                      : 'social'
                );
              }}
            >
              {PLATFORMS.map(platform => (
                <option
                  key={platform}
                  value={platform.toLowerCase()}
                >
                  {platform}
                </option>
              ))}
            </select>

          </label>

          <label style={labelStyle}>
            Traffic medium

            <select
              style={fieldStyle}
              value={medium}
              onChange={e => {
                setMedium(e.target.value);
                setMessage('');
              }}
            >
              <option value="social">
                Social media
              </option>
              <option value="email">
                Email campaign
              </option>
              <option value="cpc">
                Paid advertising
              </option>
              <option value="search">
                Search engine
              </option>
              <option value="referral">
                Referral website
              </option>
              <option value="partner">
                Partnership
              </option>
            </select>

          </label>

        </div>

        <label style={labelStyle}>
          Campaign name

          <input
            style={fieldStyle}
            value={campaign}
            maxLength={60}
            placeholder="e.g. chidi_dike_new_movie"
            onChange={e => {
              setCampaign(e.target.value);
              setMessage('');
            }}
          />
        </label>

        <label style={labelStyle}>
          Generated campaign link

          <textarea
            style={{
              ...fieldStyle,
              color:'#ffbd55',
              resize:'vertical'
            }}
            readOnly
            rows={3}
            value={link}
            placeholder="Your link will appear here..."
            onClick={e => e.target.select()}
          />
        </label>

        <div style={{
          display:'flex',
          gap:12,
          flexWrap:'wrap'
        }}>

          <button
            className="btn primary"
            disabled={!link}
            onClick={copy}
          >
            Copy campaign link
          </button>

          {link && (
            <a
              className="btn"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open link
            </a>
          )}

          <button
            className="btn"
            onClick={() => {
              setDestination(SITE+'/?browse');
              setCampaign('');
              setSource('facebook');
              setMedium('social');
              setMessage('');
            }}
          >
            Reset
          </button>

        </div>

        {message && (
          <p role="status">{message}</p>
        )}

        <small className="dash-muted">
          Traffic sources and campaign names appear
          in Audience Analytics when visitors permit
          optional analytics. Avoid including personal
          information in campaign names.
        </small>

      </div>

    </section>
  );
}
