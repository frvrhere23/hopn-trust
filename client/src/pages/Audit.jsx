import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, Pager, Spinner, fmtDate } from '../ui.jsx';

function describe(e) {
  const m = e.meta || {};
  if (e.action === 'role_change') return `${e.targetLabel}: ${m.from} → ${m.to}`;
  if (e.action === 'upload') return `${e.targetLabel} — ${m.counts?.total} rows (pass ${m.counts?.pass}, flag ${m.counts?.passWithFlag}, quarantine ${m.counts?.quarantine}, reject ${m.counts?.reject})`;
  if (e.action === 'settings_update') return `pass ${m.from?.pass}→${m.to?.pass}, quarantine ${m.from?.quarantine}→${m.to?.quarantine}`;
  if (e.action.startsWith('quarantine_')) return `${e.targetLabel} (${m.sourceFile}, score ${m.score})`;
  if (e.action === 'login_failed' || e.action === 'login_blocked') return m.reason || '';
  return [e.targetLabel, m.role && `role ${m.role}`].filter(Boolean).join(' · ');
}

export default function Audit() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const p = new URLSearchParams({ page, limit: 25 });
    if (action) p.set('action', action);
    api.get(`/audit?${p}`).then(setData).catch(setError);
  }, [page, action]);

  return (
    <section>
      <h2>Audit log</h2>
      <div className="toolbar">
        <select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label="Filter by action">
          <option value="">All actions</option>
          {data?.actions.map((a) => <option key={a}>{a}</option>)}
        </select>
      </div>
      <ErrorBox error={error} />
      {!data ? <Spinner /> : (
        <>
          <div className="tablewrap">
            <table>
              <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th><th>IP</th></tr></thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}><td>{fmtDate(e.at)}</td><td>{e.actorEmail || '—'}</td><td><code>{e.action}</code></td><td>{describe(e)}</td><td className="muted">{e.ip}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
