import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { RulesProvider, Spinner } from './ui.jsx';
import AuthPage from './pages/AuthPage.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Suppliers from './pages/Suppliers.jsx';
import Upload from './pages/Upload.jsx';
import Quarantine from './pages/Quarantine.jsx';
import Users from './pages/Users.jsx';
import Audit from './pages/Audit.jsx';
import Settings from './pages/Settings.jsx';
import Dashboard from './pages/Dashboard.jsx';

// The UI hides what a role cannot use. The server enforces the same rules on every request.
const NAV = [
   { to: '/dashboard', label: 'Dashboard', roles: ['admin', 'analyst', 'viewer'] },
  { to: '/suppliers', label: 'Suppliers', roles: ['admin', 'analyst', 'viewer'] },
  { to: '/upload', label: 'Upload', roles: ['admin', 'analyst',] },
  { to: '/quarantine', label: 'Quarantine', roles: ['admin', 'analyst'] },
  { to: '/users', label: 'Users', roles: ['admin'] },
  { to: '/audit', label: 'Audit log', roles: ['admin'] },
  { to: '/settings', label: 'Settings', roles: ['admin'] },
];

export default function App() {
  const { user, loading, logout } = useAuth();
  if (loading) return <main className="center"><Spinner /></main>;
  if (!user) return <AuthPage />;
  if (user.mustChangePassword) return <ChangePassword forced />;

  const allowed = NAV.filter((n) => n.roles.includes(user.role));
  const guard = (roles, el) => (roles.includes(user.role) ? el : <Navigate to="/suppliers" replace />);

  return (
    <RulesProvider>
      <header className="topbar">
        <strong className="brand">HOPn Data Trust</strong>
        <nav>
          {allowed.map((n) => (
            <NavLink key={n.to} to={n.to}>{n.label}</NavLink>
          ))}
        </nav>
        <div className="who">
          <span>{user.email} · <b>{user.role}</b> · {user.orgName}</span>
          <NavLink to="/password">Password</NavLink>
          <button onClick={logout}>Log out</button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/suppliers" element={<Suppliers />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/upload" element={guard(['admin', 'analyst'], <Upload />)} />
          <Route path="/quarantine" element={guard(['admin', 'analyst'], <Quarantine />)} />
          <Route path="/users" element={guard(['admin'], <Users />)} />
          <Route path="/audit" element={guard(['admin'], <Audit />)} />
          <Route path="/settings" element={guard(['admin'], <Settings />)} />
          <Route path="/password" element={<ChangePassword />} />
          <Route path="*" element={<Navigate to="/suppliers" replace />} />
        </Routes>
      </main>
    </RulesProvider>
  );
}
