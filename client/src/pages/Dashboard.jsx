import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Spinner, fmtDate } from '../ui.jsx';

const ROUTE_COLORS = { Pass: '#1a7f4b', 'Pass with flag': '#d98a00', Quarantine: '#6941c6', Reject: '#b42318' };
const ROUTE_CLASS = { Pass: 'ok', 'Pass with flag': 'warn', Quarantine: 'quarantine', Reject: 'bad' };
const AGE_LABELS = { within1y: 'Up to 1 year', between1and3y: '1 to 3 years', over3y: 'Over 3 years', unknown: 'Unknown' };
const BLUE = '#2457d6';
const EXAMPLE_LEI = '894500WUIDGEQBS0OO69';

function useCountryName() {
  return useMemo(() => {
    try {
      const dn = new Intl.DisplayNames(['en'], { type: 'region' });
      return (code) => {
        try {
          return dn.of(code) || code;
        } catch {
          return code;
        }
      };
    } catch {
      return (code) => code;
    }
  }, []);
}

function Panel({ title, note, children }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      {note && <p className="muted small" style={{ margin: 0 }}>{note}</p>}
      {children}
    </div>
  );
}

function Chart({ data, xKey, color, colorFor, layout = 'horizontal', yWidth = 44 }) {
  const vertical = layout === 'vertical';
  return (
    <div className="chartbox" style={vertical ? { height: 320 } : undefined}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={layout} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" />
          {vertical ? (
            <>
              <XAxis type="number" allowDecimals={false} />
              <YAxis type="category" dataKey={xKey} width={yWidth} interval={0} tick={{ fontSize: 12 }} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} interval={0} tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} width={yWidth} />
            </>
          )}
          <Tooltip />
          <Bar dataKey="count" name="Records" fill={color}>
            {colorFor && data.map((d) => <Cell key={d[xKey]} fill={colorFor(d)} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const countryName = useCountryName();
  const [uploads, setUploads] = useState([]);
  const [uploadsError, setUploadsError] = useState(null);
  const [uploadId, setUploadId] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    api.get('/uploads')
      .then((d) => {
        if (active) setUploads(d.uploads);
      })
      .catch((err) => {
        if (active) setUploadsError(err);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setError(null);
    setData(null);
    api.get(`/stats${uploadId ? `?uploadId=${uploadId}` : ''}`)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((err) => {
        if (active) setError(err);
      });
    return () => {
      active = false;
    };
  }, [uploadId]);

  if (error) return <section><h2>Dashboard</h2><ErrorBox error={error} /></section>;
  if (!data) return <section><h2>Dashboard</h2><Spinner /></section>;

  const count = (name) => data.byRoute.find((r) => r.route === name)?.count ?? 0;
  const passRate = data.total ? Math.round(((count('Pass') + count('Pass with flag')) / data.total) * 100) : 0;
  const maxReason = Math.max(1, ...data.topReasons.map((r) => r.count));
  const countries = data.topCountries.map((c) => ({ ...c, label: countryName(c.country) }));

  return (
    <section>
      <h2>Data quality dashboard</h2>
      <div className="toolbar">
        <span className="muted">
          {user.orgName}
          {data.scope === 'live' && ' · accepted and approved records only'}
        </span>
        {uploads.length > 0 && (
          <select value={uploadId} onChange={(e) => setUploadId(e.target.value)} aria-label="Filter by upload">
            <option value="">All uploads</option>
            {uploads.map((u) => (
              <option key={u.id} value={u.id}>{u.fileName} · {fmtDate(u.uploadedAt)}</option>
            ))}
          </select>
        )}
      </div>
      <ErrorBox error={uploadsError} />

      {data.total === 0 ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>No data yet.{user.role !== 'viewer' ? ' Upload a CSV to see statistics.' : ''}</p></div>
      ) : (
        <>
          <div className="stats">
            <div className="stat">Records<b>{data.total}</b></div>
            <div className="stat ok">Pass rate<b>{passRate}%</b></div>
            <div className="stat">Average score<b>{data.avgScore}</b></div>
            {data.byRoute.map((r) => (
              <div key={r.route} className={`stat ${ROUTE_CLASS[r.route]}`}>{r.route}<b>{r.count}</b></div>
            ))}
          </div>

          <div className="dashgrid">
            <Panel title="Records by route" note="Route assigned at upload. Approved rows keep their original route.">
              <Chart data={data.byRoute} xKey="route" colorFor={(d) => ROUTE_COLORS[d.route]} />
            </Panel>
            <Panel title="Score distribution" note="Every record starts at 100; each failed check subtracts a penalty.">
              <Chart data={data.scoreHistogram} xKey="bucket" color={BLUE} />
            </Panel>
            <Panel title="Top 10 countries">
              {countries.length === 0 ? <p className="muted">No country data.</p> : (
                <Chart data={countries} xKey="label" color={BLUE} layout="vertical" yWidth={110} />
              )}
            </Panel>
            <Panel title="Most frequent reason codes">
              {data.topReasons.length === 0 ? <p className="muted">No reason codes. Every record passed every check.</p> : (
                <div className="tablewrap">
                  <table>
                    <tbody>
                      {data.topReasons.map((r) => (
                        <tr key={r.code}>
                          <td><span className="chip" title={r.text}>{r.code}</span></td>
                          <td className="small muted">{r.text}</td>
                          <td style={{ width: '25%' }}><div className="meter"><span style={{ width: `${(r.count / maxReason) * 100}%` }} /></div></td>
                          <td><b>{r.count}</b></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
            <Panel title="Staleness of last_updated" note="Age of each record's last_updated date, measured from today.">
              <Chart data={data.staleness.map((s) => ({ ...s, label: AGE_LABELS[s.bucket] }))} xKey="label" color={BLUE} />
            </Panel>
            <Panel title="Data source">
              <p className="small" style={{ margin: '8px 0' }}>
                Company names, countries and last-updated dates come from the public <b>GLEIF Global LEI Index</b> (CC0 1.0; sampled 8 December 2026).
                The sample takes up to 12 records from a deterministic page for each of 10 countries and 5 registration statuses.
                Emails and tiers are <b>generated placeholders</b>; GLEIF does not publish them.
              </p>
              <p className="small" style={{ margin: 0 }}>
                <a href="https://www.gleif.org/en/meta/lei-data-terms-of-use" target="_blank" rel="noreferrer">GLEIF data terms</a>
                {' · '}
                <a href={`https://search.gleif.org/#/record/${EXAMPLE_LEI}/record`} target="_blank" rel="noreferrer">Check an example record</a>
              </p>
            </Panel>
          </div>
        </>
      )}
    </section>
  );
}
