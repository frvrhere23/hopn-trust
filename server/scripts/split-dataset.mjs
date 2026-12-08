// node scripts/split-dataset.mjs ../data/gleif-all.csv
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';

const [src] = process.argv.slice(2);
if (!src) throw new Error('usage: node scripts/split-dataset.mjs <converted.csv>');

const cols = ['name', 'country', 'email', 'tier', 'last_updated'];
const rows = parse(fs.readFileSync(src), { columns: true, bom: true, skip_empty_lines: true, trim: true });
const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const write = (file, list) =>
  fs.writeFileSync(file, [cols.join(','), ...list.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n') + '\n');

write('../data/gleif-acme.csv', rows.filter((_, i) => i % 2 === 0));
write('../data/gleif-globex.csv', rows.filter((_, i) => i % 2 === 1));
console.log(`Acme: ${Math.ceil(rows.length / 2)} rows, Globex: ${Math.floor(rows.length / 2)} rows`);
