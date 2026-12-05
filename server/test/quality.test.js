import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRow, normaliseCountry, parseIsoDate, routeFor, isValidEmail } from '../src/services/quality.js';

const NOW = new Date('2026-12-05T10:00:00Z');
const thresholds = { pass: 80, quarantine: 50 };
const ctx = () => ({ now: NOW, thresholds, existing: { keys: new Set(), emails: new Set() }, seen: { keys: new Set(), emails: new Set() } });
const good = { name: 'Northwind Components GmbH', country: 'DE', email: 'sales@northwind.example', tier: '1', last_updated: '2026-11-01' };

test('a complete, recent row scores 100 and passes', () => {
  const r = evaluateRow(good, ctx());
  assert.equal(r.score, 100);
  assert.deepEqual(r.reasons, []);
  assert.equal(r.route, 'Pass');
  assert.equal(r.status, 'accepted');
});

test('country names are normalised to alpha-2, invalid ones are penalised', () => {
  assert.equal(normaliseCountry('Germany'), 'DE');
  assert.equal(normaliseCountry('de'), 'DE');
  assert.equal(normaliseCountry('Atlantis'), null);
  assert.equal(normaliseCountry('XX'), null);
  const r = evaluateRow({ ...good, country: 'Atlantis' }, ctx());
  assert.deepEqual(r.reasons, ['INVALID_COUNTRY']);
  assert.equal(r.score, 80);
  assert.equal(r.route, 'Pass with flag');
});

test('invalid email is penalised and lands in quarantine', () => {
  const r = evaluateRow({ ...good, email: 'not-an-email' }, ctx());
  assert.deepEqual(r.reasons, ['INVALID_EMAIL']);
  assert.equal(r.score, 70);
  assert.equal(r.route, 'Quarantine');
  assert.equal(r.status, 'quarantined');
});

test('email validation edge cases', () => {
  assert.equal(isValidEmail('a@b.co'), true);
  assert.equal(isValidEmail('a..b@c.com'), false);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(isValidEmail('a b@c.com'), false);
});

test('missing name is always rejected, even with a lenient threshold', () => {
  const r = evaluateRow({ ...good, name: '   ' }, { ...ctx(), thresholds: { pass: 10, quarantine: 1 } });
  assert.ok(r.reasons.includes('MISSING_NAME'));
  assert.equal(r.route, 'Reject');
});

test('date checks: invalid, future, stale, very stale', () => {
  assert.deepEqual(evaluateRow({ ...good, last_updated: '31/12/2025' }, ctx()).reasons, ['INVALID_DATE']);
  assert.deepEqual(evaluateRow({ ...good, last_updated: '2026-02-30' }, ctx()).reasons, ['INVALID_DATE']);
  assert.deepEqual(evaluateRow({ ...good, last_updated: '2027-06-01' }, ctx()).reasons, ['FUTURE_DATE']);
  assert.deepEqual(evaluateRow({ ...good, last_updated: '2025-06-01' }, ctx()).reasons, ['STALE_DATE']);
  assert.deepEqual(evaluateRow({ ...good, last_updated: '2021-01-01' }, ctx()).reasons, ['VERY_STALE_DATE']);
  assert.deepEqual(evaluateRow({ ...good, last_updated: '' }, ctx()).reasons, ['MISSING_DATE']);
  assert.ok(parseIsoDate('2026-12-05T08:30:00Z') instanceof Date);
});

test('duplicates inside one file: first occurrence is clean, later ones are flagged', () => {
  const c = ctx();
  const first = evaluateRow(good, c);
  const second = evaluateRow({ ...good, name: 'northwind components' }, c); // same key after suffix/case normalisation
  assert.deepEqual(first.reasons, []);
  assert.deepEqual(second.reasons, ['DUPLICATE_IN_FILE']);
  assert.equal(second.route, 'Quarantine');
});

test('duplicates against stored data win over in-file duplicates', () => {
  const c = ctx();
  c.existing.emails.add('sales@northwind.example');
  const r = evaluateRow(good, c);
  assert.deepEqual(r.reasons, ['DUPLICATE_EXISTING']);
});

test('several problems add up and push the row to Reject', () => {
  const r = evaluateRow({ name: 'Bad Co', country: '', email: '', tier: '', last_updated: '' }, ctx());
  assert.equal(r.score, 45); // four empty fields: 100 - 15 - 20 - 10 - 10
  assert.equal(r.route, 'Reject');
  // exactly on the quarantine threshold (50) is still Quarantine
  const boundary = evaluateRow({ name: 'Bad Co', country: 'Nowhere', email: 'x', tier: '1', last_updated: '2026-11-01' }, ctx());
  assert.equal(boundary.score, 50);
  assert.equal(boundary.route, 'Quarantine');
  // one more failed check drops it below 50
  const worse = evaluateRow({ name: 'Bad Co', country: 'Nowhere', email: 'x', tier: '9', last_updated: 'soon' }, ctx());
  assert.equal(worse.score, 100 - 20 - 30 - 10 - 15);
  assert.equal(worse.route, 'Reject');
});

test('thresholds from settings decide the route', () => {
  assert.equal(routeFor(75, ['STALE_DATE'], { pass: 70, quarantine: 40 }), 'Pass with flag');
  assert.equal(routeFor(75, ['STALE_DATE'], { pass: 90, quarantine: 40 }), 'Quarantine');
  assert.equal(routeFor(39, ['X'], { pass: 90, quarantine: 40 }), 'Reject');
  assert.equal(routeFor(100, [], { pass: 90, quarantine: 40 }), 'Pass');
});

test('spreadsheet formulas in text cells are defused and control characters removed', () => {
  const r = evaluateRow({ ...good, name: '=HYPERLINK("http://evil.example","x")\u0007' }, ctx());
  assert.ok(r.fields.name.startsWith("'="));
  assert.ok(!/[\u0000-\u001f]/.test(r.fields.name));
});

test('tier accepts 1-3 in a few spellings only', () => {
  assert.equal(evaluateRow({ ...good, tier: 'Tier 2' }, ctx()).fields.tier, '2');
  assert.equal(evaluateRow({ ...good, tier: 'T3' }, ctx()).fields.tier, '3');
  assert.deepEqual(evaluateRow({ ...good, tier: '4' }, ctx()).reasons, ['INVALID_TIER']);
});
