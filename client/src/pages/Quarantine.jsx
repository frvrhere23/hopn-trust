import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Pager, ReasonChips, Spinner, fmtDate } from '../ui.jsx';

export default function Quarantine() {
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => api.get(`/quarantine?page=${page}&limit=25`).then(setData).catch(setError), [page]);
  useEffect(() => { load(); }, [load]);

  async function decide(id, decision) {
    setBusyId(id);
    setError(null);
    try {
      await api.post(`/quarantine/${id}/decision`, { decision });
      await load();
    } catch (err) {
      setError(err);
      load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section>
      <h2>Quarantine queue</h2>
      <p className="muted">Records that scored between the Quarantine and Pass thresholds. {isAdmin ? 'Approve to accept the record or reject it for good.' : 'Only an Admin can approve or reject.'}</p>
      <ErrorBox error={error} />
      {!data ? <Spinner /> : (
        <>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Name</th><th>Country</th><th>Email</th><th>Tier</th><th>Last updated</th><th>Score</th><th>Reasons</th><th>Source</th><th>Uploaded</th>{isAdmin && <th>Decision</th>}</tr></thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td><td>{s.country}</td><td>{s.email}</td><td>{s.tier}</td><td>{s.lastUpdated}</td><td><b>{s.score}</b></td>
                    <td><ReasonChips reasons={s.reasons} /></td><td>{s.sourceFile} <span className="muted small">row {s.rowNumber}</span></td><td>{fmtDate(s.uploadedAt)}</td>
                    {isAdmin && (
                      <td className="actions">
                        <button className="primary" disabled={busyId === s.id} onClick={() => decide(s.id, 'approve')}>Approve</button>
                        <button className="danger" disabled={busyId === s.id} onClick={() => decide(s.id, 'reject')}>Reject</button>
                      </td>
                    )}
                  </tr>
                ))}
                {data.items.length === 0 && <tr><td colSpan={10} className="muted">The queue is empty.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
