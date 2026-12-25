import React from 'react';

const pad = n => String(n).padStart(2, '0');

function ScheduleField({ label, emptyLabel, value, onChange }) {
  const [date = '', time = '09:00'] = (value || '').split('T');

  const times = Array.from({ length: 96 }, (_, i) =>
    `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`
  );

  const options = [...new Set([...times, time])].sort();

  const today = new Date();
  const localToday = [
    today.getFullYear(),
    pad(today.getMonth() + 1),
    pad(today.getDate())
  ].join('-');

  return (
    <div style={{
      padding: 18,
      border: '1px solid #343e4f',
      borderRadius: 12,
      background: '#111620'
    }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 16
      }}>
        <strong>{label}</strong>

        <label style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          fontSize: 13
        }}>
          <input
            type="checkbox"
            checked={!value}
            onChange={e => onChange(
              e.target.checked
                ? ''
                : `${localToday}T09:00`
            )}
          />
          {emptyLabel}
        </label>
      </div>

      {!!value && (
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14
        }}>
          <label style={{ flex: '1 1 180px' }}>
            📅 Date

            <input
              type="date"
              required
              value={date}
              style={{ colorScheme: 'dark' }}
              onChange={e =>
                onChange(`${e.target.value}T${time}`)
              }
            />
          </label>

          <label style={{ flex: '1 1 120px' }}>
            🕒 Time

            <select
              value={time}
              onChange={e =>
                onChange(`${date}T${e.target.value}`)
              }
            >
              {options.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}

export default function CampaignSchedule({
  start,
  end,
  onStart,
  onEnd
}) {
  return (
    <section style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 14
    }}>
      <h3>📅 Campaign schedule</h3>

      <ScheduleField
        label="Start campaign"
        emptyLabel="Start immediately"
        value={start}
        onChange={onStart}
      />

      <ScheduleField
        label="End campaign"
        emptyLabel="No expiry"
        value={end}
        onChange={onEnd}
      />

      <small>
        Timezone: {
          Intl.DateTimeFormat().resolvedOptions().timeZone
        }
      </small>
    </section>
  );
}
