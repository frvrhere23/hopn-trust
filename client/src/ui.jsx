import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

export const fmtDate = (v) => (v ? new Date(v).toLocaleString() : '—');

export function ErrorBox({ error }) {
  return error ? <div className="alert error" role="alert">{error.message || String(error)}</div> : null;
}

export function Spinner() {
  return <p className="muted">Loading…</p>;
}

const RulesContext = createContext({});
export const useRules = () => useContext(RulesContext);

export function RulesProvider({ children }) {
  const [rules, setRules] = useState({});
  useEffect(() => {
    api
      .get('/settings/rules')
      .then((d) => setRules(Object.fromEntries(d.rules.map((r) => [r.code, r]))))
      .catch(() => {});
  }, []);
  return <RulesContext.Provider value={rules}>{children}</RulesContext.Provider>;
}

export function ReasonChips({ reasons }) {
  const rules = useRules();
  if (!reasons?.length) return <span className="muted">—</span>;
  return (
    <span className="chips">
      {reasons.map((code) => (
        <span key={code} className="chip" title={rules[code] ? `−${rules[code].penalty}: ${rules[code].text}` : code}>
          {code}
        </span>
      ))}
    </span>
  );
}

const ROUTE_CLASS = { Pass: 'ok', 'Pass with flag': 'warn', Quarantine: 'quarantine', Reject: 'bad' };
export const RouteBadge = ({ route }) => <span className={`badge ${ROUTE_CLASS[route] || ''}`}>{route}</span>;

export function Pager({ page, limit, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pager">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages} · {total} records</span>
      <button disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}
