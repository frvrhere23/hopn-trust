import { Organisation, Settings, Supplier, Upload, User } from './models.js';
import { hashPassword } from './routes/auth.js';

/**
 * Optional demo data (SEED_DEMO=true). Two organisations, so data separation can be shown:
 *   Acme Demo   - admin / analyst / viewer
 *   Globex Demo - admin, with a few suppliers that must never appear for Acme users
 * All users share SEED_PASSWORD from the environment. Nothing is hard-coded; it only runs when the
 * demo admin does not exist yet, so restarts do not duplicate anything.
 */
export async function seedDemo({ password }) {
  if (!password || password.length < 10) {
    console.warn('SEED_DEMO is on but SEED_PASSWORD is missing or shorter than 10 characters: skipping seed');
    return;
  }
  if (await User.exists({ email: 'admin@acme-demo.example' })) return;

  const passwordHash = await hashPassword(password);

  const acme = await Organisation.create({ name: 'Acme Demo' });
  await Settings.create({ orgId: acme._id });
  await User.create([
    { orgId: acme._id, email: 'admin@acme-demo.example', role: 'admin', passwordHash },
    { orgId: acme._id, email: 'analyst@acme-demo.example', role: 'analyst', passwordHash },
    { orgId: acme._id, email: 'viewer@acme-demo.example', role: 'viewer', passwordHash },
  ]);

  const globex = await Organisation.create({ name: 'Globex Demo' });
  await Settings.create({ orgId: globex._id });
  const globexAdmin = await User.create({ orgId: globex._id, email: 'admin@globex-demo.example', role: 'admin', passwordHash });

  const uploadedAt = new Date();
  const fileName = 'globex_suppliers.csv';
  const upload = await Upload.create({
    orgId: globex._id,
    fileName,
    uploadedBy: globexAdmin._id,
    uploadedByEmail: globexAdmin.email,
    uploadedAt,
    thresholds: { pass: 80, quarantine: 50 },
    counts: { total: 3, pass: 3, passWithFlag: 0, quarantine: 0, reject: 0 },
  });
  const rows = [
    ['GLOBEX ONLY Industrial Supply', 'DE', 'sales@globex-only.example'],
    ['GLOBEX ONLY Packaging', 'FR', 'hello@globex-packaging.example'],
    ['GLOBEX ONLY Logistics', 'NL', 'ops@globex-logistics.example'],
  ];
  await Supplier.insertMany(
    rows.map(([name, country, email], i) => ({
      orgId: globex._id,
      uploadId: upload._id,
      sourceFile: fileName,
      uploadedAt,
      rowNumber: i + 2,
      name,
      country,
      email,
      tier: '1',
      lastUpdated: new Date().toISOString().slice(0, 10),
      lastUpdatedDate: uploadedAt,
      nameKey: `${name.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()}|${country}`,
      score: 100,
      reasons: [],
      route: 'Pass',
      status: 'accepted',
    })),
  );
  console.log('Demo data created (organisations: Acme Demo, Globex Demo)');
}
