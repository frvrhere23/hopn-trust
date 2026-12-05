import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { ErrorBox } from '../ui.jsx';

export default function ChangePassword({ forced = false }) {
  const { changePassword, logout } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setDone(false);
    try {
      await changePassword(form.currentPassword, form.newPassword);
      setForm({ currentPassword: '', newPassword: '' });
      setDone(true);
    } catch (err) {
      setError(err);
    }
  }

  const body = (
    <form className="card auth" onSubmit={submit}>
      <h2>{forced ? 'Choose your own password' : 'Change password'}</h2>
      {forced && <p className="muted">You signed in with a temporary password. Set a new one to continue.</p>}
      <label>Current password
        <input type="password" value={form.currentPassword} onChange={set('currentPassword')} required autoComplete="current-password" />
      </label>
      <label>New password (min. 10 characters)
        <input type="password" value={form.newPassword} onChange={set('newPassword')} required minLength={10} autoComplete="new-password" />
      </label>
      <ErrorBox error={error} />
      {done && <div className="alert ok">Password changed. Your other sessions were signed out.</div>}
      <button className="primary">Save password</button>
      {forced && <button type="button" className="link" onClick={logout}>Log out</button>}
    </form>
  );
  return forced ? <main className="center">{body}</main> : body;
}
