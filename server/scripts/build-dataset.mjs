// Builds the dataset from GLEIF's public API (CC0). Real records only, no injected defects.
//   cd server && node scripts/build-dataset.mjs
import fs from 'node:fs';

const API = 'https://api.gleif.org/api/v1/lei-records';
const COUNTRIES = ['DE', 'GB', 'FR', 'NL', 'ES', 'IT', 'US', 'IN', 'JP', 'BR'];
const REG_STATUSES = ['ISSUED', 'LAPSED', 'RETIRED', 'MERGED', 'ANNULLED'];
const PER_COMBO = 12;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const slug = (s) =>
  s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

async function getJson(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, { headers: { Accept: 'application/vnd.api+json' } });
    if (res.ok) return res.json();
    console.warn(`  HTTP ${res.status}, retry ${attempt}/4`);
    await sleep(1500 * attempt);
  }
  return null;
}
const urlFor = (country, reg, page) =>
  `${API}?${new URLSearchParams({
    'filter[entity.legalAddress.country]': country,
    'filter[entity.category]': 'GENERAL',
    'filter[registration.status]': reg,
    'page[size]': String(PER_COMBO),
    'page[number]': String(page),
  })}`;

const rows = [];
const seenLei = new Set();
const log = [`Sampled ${new Date().toISOString()} from ${API}`];

for (const country of COUNTRIES) {
  for (const reg of REG_STATUSES) {
    const first = await getJson(urlFor(country, reg, 1));
    if (!first) { console.warn(`skip ${country}/${reg}`); log.push(`${country}/${reg}: skipped (API error)`); continue; }
    const lastPage = first.meta?.pagination?.lastPage ?? 1;
    let json = first, page = 1;
    if (lastPage > 1) {
      page = 2 + (hash(`${country}/${reg}`) % (Math.min(lastPage, 400) - 1)); // deterministic, deeper page
      json = (await getJson(urlFor(country, reg, page))) ?? first;
      if (json === first) page = 1;
    }
    const kept = [];
    for (const rec of json.data ?? []) {
      const a = rec.attributes ?? {};
      const lei = a.lei ?? rec.id;
      const name = a.entity?.legalName?.name?.replace(/[\u0000-\u001f]/g, ' ').trim();
      const cc = a.entity?.legalAddress?.country;
      const updated = a.registration?.lastUpdateDate?.slice(0, 10);
      if (!lei || !name || !cc || !updated || seenLei.has(lei)) continue;
      seenLei.add(lei);
      kept.push(updated);
      rows.push({
        name, country: cc, lei,
        email: `contact+${lei.slice(0, 8).toLowerCase()}@${slug(name) || `lei-${lei.toLowerCase()}`}.example`,
        tier: String((parseInt(lei.slice(-2), 36) % 3) + 1),
        last_updated: updated,
      });
    }
    kept.sort();
    const line = `${country}/${reg}: page ${page} of ${lastPage}, ${kept.length} kept, dates ${kept[0] ?? '-'} to ${kept.at(-1) ?? '-'}`;
    console.log(line); log.push(line);
    await sleep(400);
  }
}

if (rows.length === 0) throw new Error('No rows kept. Check the API with: curl "https://api.gleif.org/api/v1/lei-records?page[size]=1"');
const cols = ['name', 'country', 'email', 'tier', 'last_updated'];
fs.mkdirSync('../data', { recursive: true });
fs.writeFileSync('../data/gleif-all.csv', [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n') + '\n');
fs.writeFileSync('../data/sample-leis.txt', rows.filter((_, i) => i % 40 === 0).slice(0, 8).map((r) => `${r.lei}  ${r.name}`).join('\n') + '\n');
fs.writeFileSync('../data/sampling-log.txt', log.join('\n') + '\n');
console.log(`Wrote ${rows.length} rows to ../data/gleif-all.csv`);
