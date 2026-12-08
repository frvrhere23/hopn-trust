// node scripts/check-dataset.mjs ../data/gleif-acme.csv
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { evaluateRow, REQUIRED_COLUMNS } from '../src/services/quality.js';

const file = process.argv[2];
if (!file) throw new Error('usage: node scripts/check-dataset.mjs <file.csv>');
const rows = parse(fs.readFileSync(file), { bom: true, columns: (h) => h.map((x) => x.trim().toLowerCase()), skip_empty_lines: true, trim: true });
const missing = REQUIRED_COLUMNS.filter((c) => !(c in rows[0]));
if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}`);

const thresholds = { pass: 80, quarantine: 50 }; // defaults for a new organisation
const ctx = { now: new Date(), thresholds, existing: { keys: new Set(), emails: new Set() }, seen: { keys: new Set(), emails: new Set() } };
const routes = {}, reasons = {}, countries = {};
for (const raw of rows) {
  const r = evaluateRow(raw, ctx);
  routes[r.route] = (routes[r.route] ?? 0) + 1;
  for (const code of r.reasons) reasons[code] = (reasons[code] ?? 0) + 1;
  countries[r.fields.country] = (countries[r.fields.country] ?? 0) + 1;
}
console.log(`${file}: ${rows.length} rows (limits: 2000 rows, 1 MB)`);
console.log('Routes:', routes);
console.log('Reasons:', reasons);
console.log('Countries:', countries);
