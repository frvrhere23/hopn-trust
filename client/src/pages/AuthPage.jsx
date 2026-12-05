import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { ErrorBox } from '../ui.jsx';

export default function AuthPage() {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ orgName: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await signup(form.orgName, form.email, form.password);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center">
      <form className="card auth" onSubmit={submit}>
        <h1>HOPn Data Trust</h1>
        <p className="muted">{mode === 'login' ? 'Log in to your organisation' : 'Create a new organisation and its first Admin account'}</p>
        {mode === 'signup' && (
          <label>Organisation name
            <input value={form.orgName} onChange={set('orgName')} required minLength={2} maxLength={100} autoComplete="organization" />
          </label>
        )}
        <label>Email
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        </label>
        <label>Password
          <input type="password" value={form.password} onChange={set('password')} required minLength={mode === 'signup' ? 10 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        {mode === 'signup' && <p className="muted small">At least 10 characters.</p>}
        <ErrorBox error={error} />
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create organisation'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); }}>
          {mode === 'login' ? 'New here? Create an organisation' : 'Already have an account? Log in'}
        </button>
      </form>
    </main>
  );
}
