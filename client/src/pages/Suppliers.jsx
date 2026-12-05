import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Pager, ReasonChips, RouteBadge, Spinner, fmtDate } from '../ui.jsx';

const VIEWS = [
  ['live', 'Accepted'],
  ['quarantined', 'Quarantined'],
  ['rejected', 'Rejected'],
  ['all', 'All'],
];

export default function Suppliers() {
  const { user } = useAuth();
  const [view, setView] = useState('live');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const canSeeAll = user.role !== 'viewer'; // viewers only ever receive accepted records (enforced by the server too)

  useEffect(() => {
    setError(null);
    const params = new URLSearchParams({ view, page, limit: 25 });
    if (q) params.set('q', q);
    const t = setTimeout(() => api.get(`/suppliers?${params}`).then(setData).catch(setError), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [view, q, page]);

  return (
    <section>
      <h2>Suppliers</h2>
      <div className="toolbar">
        {canSeeAll && (
          <div className="tabs">
            {VIEWS.map(([v, label]) => (
              <button key={v} className={view === v ? 'active' : ''} onClick={() => { setView(v); setPage(1); }}>{label}</button>
            ))}
          </div>
        )}
        <input placeholder="Search name or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>
      <ErrorBox error={error} />
      {!data ? <Spinner /> : (
        <>
          <div className="tablewrap">
            <table>
              <thead>
                <tr><th>Name</th><th>Country</th><th>Email</th><th>Tier</th><th>Last updated</th><th>Score</th><th>Route</th><th>Reasons</th><th>Source file</th><th>Uploaded</th></tr>
              </thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name || <i className="muted">(empty)</i>}</td><td>{s.country}</td><td>{s.email}</td><td>{s.tier}</td><td>{s.lastUpdated}</td>
                    <td><b>{s.score}</b></td><td><RouteBadge route={s.route} /></td><td><ReasonChips reasons={s.reasons} /></td>
                    <td>{s.sourceFile} <span className="muted small">row {s.rowNumber}</span></td><td>{fmtDate(s.uploadedAt)}</td>
                  </tr>
                ))}
                {data.items.length === 0 && <tr><td colSpan={10} className="muted">No records yet. Admins and Analysts can upload a CSV.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
