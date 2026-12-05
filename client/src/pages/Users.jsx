import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Spinner, fmtDate } from '../ui.jsx';

const ROLES = ['admin', 'analyst', 'viewer'];

export default function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ email: '', role: 'viewer' });
  const [created, setCreated] = useState(null);

  const load = useCallback(() => api.get('/users').then((d) => setUsers(d.users)).catch(setError), []);
  useEffect(() => { load(); }, [load]);

  const run = (fn) => async (...args) => {
    setError(null);
    try { await fn(...args); await load(); } catch (err) { setError(err); load(); }
  };

  const create = run(async (e) => {
    e.preventDefault();
    const d = await api.post('/users', form);
    setCreated({ email: d.user.email, password: d.temporaryPassword });
    setForm({ email: '', role: 'viewer' });
  });
  const setRole = run((id, role) => api.patch(`/users/${id}/role`, { role }));
  const setActive = run((id, active) => api.patch(`/users/${id}/active`, { active }));

  return (
    <section>
      <h2>Users</h2>
      <form className="card row" onSubmit={create}>
        <input type="email" placeholder="new.user@company.example" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          {ROLES.map((r) => <option key={r}>{r}</option>)}
        </select>
        <button className="primary">Create user</button>
      </form>
      {created && (
        <div className="alert ok">
          Created <b>{created.email}</b>. Temporary password (shown once, the user must change it at first login): <code>{created.password}</code>
        </div>
      )}
      <ErrorBox error={error} />
      {!users ? <Spinner /> : (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Last login</th><th>Created</th><th></th></tr></thead>
            <tbody>
              {users.map((u) => {
                const self = u.id === me.id;
                return (
                  <tr key={u.id} className={u.active ? '' : 'inactive'}>
                    <td>{u.email}{self && <span className="muted"> (you)</span>}</td>
                    <td>
                      <select value={u.role} disabled={self} onChange={(e) => setRole(u.id, e.target.value)} aria-label={`Role of ${u.email}`}>
                        {ROLES.map((r) => <option key={r}>{r}</option>)}
                      </select>
                    </td>
                    <td>{u.active ? 'Active' : 'Deactivated'}{u.mustChangePassword && <span className="muted small"> · temp password</span>}</td>
                    <td>{fmtDate(u.lastLoginAt)}</td><td>{fmtDate(u.createdAt)}</td>
                    <td>{!self && <button className={u.active ? 'danger' : ''} onClick={() => setActive(u.id, !u.active)}>{u.active ? 'Deactivate' : 'Reactivate'}</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
