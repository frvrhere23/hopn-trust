import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, ReasonChips, RouteBadge, fmtDate } from '../ui.jsx';

export default function Upload() {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [thresholds, setThresholds] = useState(null);
  const [history, setHistory] = useState([]);

  const refresh = () => {
    api.get('/settings').then(setThresholds).catch(() => {});
    api.get('/uploads').then((d) => setHistory(d.uploads)).catch(() => {});
  };
  useEffect(refresh, []);

  async function submit(e) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.append('file', file);
      setResult(await api.upload('/uploads', form));
      setFile(null);
      e.target.reset();
      refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const c = result?.upload.counts;
  return (
    <section>
      <h2>Upload suppliers (CSV)</h2>
      <p className="muted">
        Required columns: <code>name, country, email, tier, last_updated</code>. Max 1 MB / 2000 rows.
        {thresholds && <> Current thresholds: <b>Pass ≥ {thresholds.passThreshold}</b>, <b>Quarantine ≥ {thresholds.quarantineThreshold}</b>, below that Reject.</>}
      </p>
      <form className="card row" onSubmit={submit}>
        <input type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files[0] || null)} required />
        <button className="primary" disabled={!file || busy}>{busy ? 'Checking…' : 'Upload and check'}</button>
      </form>
      <ErrorBox error={error} />

      {result && (
        <>
          <h3>Result for {result.upload.fileName}</h3>
          <div className="stats">
            <div className="stat"><b>{c.total}</b>rows</div>
            <div className="stat ok"><b>{c.pass}</b>Pass</div>
            <div className="stat warn"><b>{c.passWithFlag}</b>Pass with flag</div>
            <div className="stat quarantine"><b>{c.quarantine}</b>Quarantine</div>
            <div className="stat bad"><b>{c.reject}</b>Reject</div>
          </div>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Row</th><th>Name</th><th>Country</th><th>Email</th><th>Tier</th><th>Last updated</th><th>Score</th><th>Route</th><th>Reason codes</th></tr></thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td>{r.rowNumber}</td><td>{r.name || <i className="muted">(empty)</i>}</td><td>{r.country}</td><td>{r.email}</td><td>{r.tier}</td><td>{r.lastUpdated}</td>
                    <td><b>{r.score}</b></td><td><RouteBadge route={r.route} /></td><td><ReasonChips reasons={r.reasons} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h3>Upload history</h3>
      <div className="tablewrap">
        <table>
          <thead><tr><th>File</th><th>Uploaded</th><th>By</th><th>Rows</th><th>Pass</th><th>Flag</th><th>Quarantine</th><th>Reject</th></tr></thead>
          <tbody>
            {history.map((u) => (
              <tr key={u.id}><td>{u.fileName}</td><td>{fmtDate(u.uploadedAt)}</td><td>{u.uploadedByEmail}</td><td>{u.counts.total}</td><td>{u.counts.pass}</td><td>{u.counts.passWithFlag}</td><td>{u.counts.quarantine}</td><td>{u.counts.reject}</td></tr>
            ))}
            {history.length === 0 && <tr><td colSpan={8} className="muted">No uploads yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
