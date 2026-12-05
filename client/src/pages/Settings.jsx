import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, Spinner, useRules } from '../ui.jsx';

export default function Settings() {
  const rules = useRules();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => { api.get('/settings').then(setForm).catch(setError); }, []);

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await api.put('/settings', { passThreshold: Number(form.passThreshold), quarantineThreshold: Number(form.quarantineThreshold) });
      setSaved(true);
    } catch (err) {
      setError(err);
    }
  }

  if (!form) return <><ErrorBox error={error} /><Spinner /></>;
  return (
    <section>
      <h2>Quality gate settings</h2>
      <form className="card" onSubmit={save}>
        <label>Minimum score for <b>Pass</b> (1–100)
          <input type="number" min={1} max={100} value={form.passThreshold} onChange={(e) => setForm({ ...form, passThreshold: e.target.value })} required />
        </label>
        <label>Minimum score for <b>Quarantine</b> (0–99, must be lower than Pass)
          <input type="number" min={0} max={99} value={form.quarantineThreshold} onChange={(e) => setForm({ ...form, quarantineThreshold: e.target.value })} required />
        </label>
        <p className="muted small">
          Score ≥ Pass: <b>Pass</b> (or <b>Pass with flag</b> if any check failed). Score between the two: <b>Quarantine</b>. Below Quarantine, or an empty name: <b>Reject</b>.
          New values apply to future uploads; records already stored keep their score and route.
        </p>
        <ErrorBox error={error} />
        {saved && <div className="alert ok">Saved.</div>}
        <button className="primary">Save settings</button>
      </form>

      <h3>How a row is scored</h3>
      <p className="muted">Every row starts at 100. Each failed check subtracts its penalty and adds a reason code.</p>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Reason code</th><th>Penalty</th><th>Meaning</th></tr></thead>
          <tbody>
            {Object.entries(rules).map(([code, r]) => (
              <tr key={code}><td><code>{code}</code></td><td>−{r.penalty}{r.hard && ' (always Reject)'}</td><td>{r.text}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
