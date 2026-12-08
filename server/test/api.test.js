// Integration tests: real Express app + real MongoDB-compatible database.
// Run with MONGODB_URI pointing at a throw-away database; skipped when it is not set.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const baseUri = process.env.TEST_MONGODB_URI;
const skip = baseUri ? false : 'TEST_MONGODB_URI not set (see README: npm test)';

const sampleCsv = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../sample-data/suppliers_sample.csv'));
const H = { 'X-Requested-With': 'hopn-web' };
const PW = 'correct-horse-battery';

let request, mongoose, app, models;
const dbName = `hopn_test_${Date.now()}`;

before(async () => {
  if (skip) return;
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = `${baseUri.replace(/\/$/, '')}/${dbName}`;
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
  process.env.CLIENT_ORIGIN = 'http://localhost:5173';
  process.env.BCRYPT_ROUNDS = '4';
  process.env.LOGIN_RATE_MAX = '1000';
  process.env.SIGNUP_RATE_MAX = '1000';
  mongoose = (await import('mongoose')).default;
  // The local stand-in database used for these tests does not implement TTL indexes, so indexes are
  // created by hand here. Production (real MongoDB) creates them all, including the TTL one, via syncIndexes().
  mongoose.set('autoIndex', false);
  await mongoose.connect(process.env.MONGODB_URI);
  models = await import('../src/models.js');
  await models.User.createIndexes();
  await models.Supplier.createIndexes();
  await models.Settings.createIndexes();
  await models.Session.collection.createIndex({ jti: 1 }, { unique: true });
  const { createApp } = await import('../src/app.js');
  request = (await import('supertest')).default;
  app = createApp();
});

after(async () => {
  if (skip) return;
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
});

// A logged-in client that keeps its cookie jar.
const client = () => {
  const agent = request.agent(app);
  const wrap = (m) => (url) => agent[m](url).set(H);
  return { agent, get: wrap('get'), post: wrap('post'), put: wrap('put'), patch: wrap('patch') };
};

async function signup(orgName, email) {
  const c = client();
  const res = await c.post('/api/auth/signup').send({ orgName, email, password: PW });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return c;
}

async function addUser(admin, email, role) {
  const created = await admin.post('/api/users').send({ email, role });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const c = client();
  const login = await c.post('/api/auth/login').send({ email, password: created.body.temporaryPassword });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.mustChangePassword, true);
  const blocked = await c.get('/api/suppliers');
  assert.equal(blocked.status, 403, 'temporary password must be changed before using the API');
  const changed = await c.post('/api/auth/change-password').send({ currentPassword: created.body.temporaryPassword, newPassword: PW });
  assert.equal(changed.status, 200);
  return { client: c, id: created.body.user.id };
}

test('authentication basics', { skip }, async () => {
  assert.equal((await request(app).get('/api/suppliers')).status, 401);
  const noHeader = await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'x' });
  assert.equal(noHeader.status, 403, 'state-changing request without the custom header is refused');
  const badOrigin = await request(app).post('/api/auth/login').set(H).set('Origin', 'https://evil.example').send({ email: 'a@b.co', password: 'x' });
  assert.equal(badOrigin.status, 403);

  const weak = await request(app).post('/api/auth/signup').set(H).send({ orgName: 'Weak', email: 'weak@w.example', password: 'short' });
  assert.equal(weak.status, 400);
  const inject = await request(app).post('/api/auth/login').set(H).send({ email: { $ne: '' }, password: { $ne: '' } });
  assert.equal(inject.status, 400, 'operator objects are rejected by validation');

  const c = await signup('Auth Org', 'auth-admin@auth.example');
  const cookie = (await c.agent.get('/api/auth/me').set(H)).request.header?.Cookie;
  assert.ok(cookie === undefined || typeof cookie === 'string');
  const me = await c.get('/api/auth/me');
  assert.equal(me.body.user.role, 'admin');
  assert.equal(JSON.stringify(me.body).includes('passwordHash'), false);

  const dup = await request(app).post('/api/auth/signup').set(H).send({ orgName: 'Again', email: 'AUTH-admin@auth.example', password: PW });
  assert.equal(dup.status, 409);

  const out = await c.post('/api/auth/logout');
  assert.equal(out.status, 200);
  assert.equal((await c.get('/api/auth/me')).status, 401, 'session is invalid after logout');
});

test('password is stored hashed, wrong credentials and lockout are generic', { skip }, async () => {
  await signup('Hash Org', 'hash-admin@hash.example');
  const user = await models.User.findOne({ email: 'hash-admin@hash.example' }).select('+passwordHash').lean();
  assert.ok(user.passwordHash.startsWith('$2'));
  assert.notEqual(user.passwordHash, PW);

  const unknown = await request(app).post('/api/auth/login').set(H).send({ email: 'nobody@hash.example', password: PW });
  const wrong = await request(app).post('/api/auth/login').set(H).send({ email: 'hash-admin@hash.example', password: 'wrong-password-1' });
  assert.equal(unknown.status, 401);
  assert.equal(wrong.status, 401);
  assert.deepEqual(unknown.body, wrong.body);

  for (let i = 0; i < 5; i++) {
    await request(app).post('/api/auth/login').set(H).send({ email: 'hash-admin@hash.example', password: 'wrong-password-1' });
  }
  const lockedButCorrect = await request(app).post('/api/auth/login').set(H).send({ email: 'hash-admin@hash.example', password: PW });
  assert.equal(lockedButCorrect.status, 401, 'account is locked even for the right password');
});

test('roles are enforced on the server', { skip }, async () => {
  const admin = await signup('Roles Org', 'admin@roles.example');
  const analyst = await addUser(admin, 'analyst@roles.example', 'analyst');
  const viewer = await addUser(admin, 'viewer@roles.example', 'viewer');

  // viewer: read only
  assert.equal((await viewer.client.get('/api/suppliers')).status, 200);
  // a viewer asking for quarantined / rejected / all rows still only receives accepted ones
  assert.equal((await viewer.client.get('/api/suppliers?view=quarantined')).body.items.filter((s) => s.status !== 'accepted' && s.status !== 'approved').length, 0);
  assert.equal((await viewer.client.post('/api/uploads').attach('file', sampleCsv, 'x.csv')).status, 403);
  assert.equal((await viewer.client.get('/api/quarantine')).status, 403);
  assert.equal((await viewer.client.get('/api/users')).status, 403);
  assert.equal((await viewer.client.get('/api/audit')).status, 403);
  assert.equal((await viewer.client.put('/api/settings').send({ passThreshold: 70, quarantineThreshold: 30 })).status, 403);

  // analyst: can upload and see the queue, nothing administrative
  const up = await analyst.client.post('/api/uploads').attach('file', sampleCsv, 'suppliers_sample.csv');
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.equal((await analyst.client.get('/api/quarantine')).status, 200);
  const viewerAll = (await viewer.client.get('/api/suppliers?view=all&limit=100')).body;
  assert.ok(viewerAll.total > 0 && viewerAll.items.every((s) => ['accepted', 'approved'].includes(s.status)), 'viewer never sees quarantined or rejected rows');
  assert.equal((await analyst.client.get('/api/users')).status, 403);
  assert.equal((await analyst.client.get('/api/audit')).status, 403);
  const q = await analyst.client.get('/api/quarantine');
  const first = q.body.items[0];
  assert.equal((await analyst.client.post(`/api/quarantine/${first.id}/decision`).send({ decision: 'approve' })).status, 403);

  // admin can do everything
  assert.equal((await admin.get('/api/users')).body.users.length, 3);
  assert.equal((await admin.post(`/api/quarantine/${first.id}/decision`).send({ decision: 'approve' })).status, 200);

  // role change takes effect immediately, deactivation ends the session
  assert.equal((await admin.patch(`/api/users/${viewer.id}/role`).send({ role: 'analyst' })).status, 200);
  assert.equal((await viewer.client.get('/api/quarantine')).status, 200);
  assert.equal((await admin.patch(`/api/users/${viewer.id}/active`).send({ active: false })).status, 200);
  assert.equal((await viewer.client.get('/api/suppliers')).status, 401);
  const relogin = await request(app).post('/api/auth/login').set(H).send({ email: 'viewer@roles.example', password: PW });
  assert.equal(relogin.status, 401);

  // admin guard rails
  const me = (await admin.get('/api/auth/me')).body.user;
  assert.equal((await admin.patch(`/api/users/${me.id}/role`).send({ role: 'viewer' })).status, 409);
  assert.equal((await admin.patch(`/api/users/${me.id}/active`).send({ active: false })).status, 409);
});

test('organisations are strictly separated', { skip }, async () => {
  const a = await signup('Org A', 'admin@org-a.example');
  const b = await signup('Org B', 'admin@org-b.example');
  const aUser = await addUser(a, 'analyst@org-a.example', 'analyst');

  const upA = await aUser.client.post('/api/uploads').attach('file', sampleCsv, 'a.csv');
  assert.equal(upA.status, 201);

  assert.equal((await b.get('/api/suppliers?view=all')).body.total, 0);
  assert.equal((await b.get('/api/quarantine')).body.total, 0);
  assert.equal((await b.get('/api/uploads')).body.uploads.length, 0);
  assert.equal((await b.get('/api/users')).body.users.length, 1);

  const aQueue = (await a.get('/api/quarantine')).body.items;
  assert.ok(aQueue.length > 0);
  // B guesses A's record id: 404, and the record is untouched
  const attack = await b.post(`/api/quarantine/${aQueue[0].id}/decision`).send({ decision: 'approve' });
  assert.equal(attack.status, 404);
  assert.equal((await a.get('/api/quarantine')).body.total, aQueue.length);
  // B guesses A's user id
  const aUsers = (await a.get('/api/users')).body.users;
  assert.equal((await b.patch(`/api/users/${aUsers[0].id}/role`).send({ role: 'viewer' })).status, 404);
  assert.equal((await b.patch(`/api/users/${aUsers[0].id}/active`).send({ active: false })).status, 404);
  // supplying someone else's uploadId as a filter returns nothing
  const upId = upA.body.upload.id;
  assert.equal((await b.get(`/api/suppliers?view=all&uploadId=${upId}`)).body.total, 0);
  // the audit log of B never contains A's events
  const auditB = (await b.get('/api/audit')).body.items;
  assert.ok(auditB.every((e) => !String(e.actorEmail).includes('org-a')));
  // a body-supplied orgId is ignored
  const sneaky = await b.post('/api/users').send({ email: 'x@org-b.example', role: 'viewer', orgId: String(aUsers[0].id) });
  assert.equal(sneaky.status, 201);
  const created = await models.User.findOne({ email: 'x@org-b.example' }).lean();
  assert.equal(String(created.orgId), String((await models.User.findOne({ email: 'admin@org-b.example' }).lean()).orgId));
});

test('quality gate: sample CSV is routed using the thresholds, quarantine review is audited', { skip }, async () => {
  const admin = await signup('Gate Org', 'admin@gate.example');
  const up = await admin.post('/api/uploads').attach('file', sampleCsv, 'suppliers_sample.csv');
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const { counts } = up.body.upload;
  assert.equal(counts.total, 24);
  assert.equal(counts.pass + counts.passWithFlag + counts.quarantine + counts.reject, 24);
  assert.ok(counts.pass > 0 && counts.passWithFlag > 0 && counts.quarantine > 0 && counts.reject > 0);

  const byName = (n) => up.body.rows.find((r) => r.name === n);
  assert.equal(byName('Lumen Optics BV').country, 'NL');
  assert.equal(byName('Zenith Chemicals').route, 'Quarantine');
  assert.ok(byName('Zenith Chemicals').reasons.includes('INVALID_EMAIL'));
  assert.equal(up.body.rows.find((r) => r.rowNumber === 16).route, 'Reject'); // missing name
  assert.ok(up.body.rows.some((r) => r.reasons.includes('DUPLICATE_IN_FILE')));
  assert.ok(up.body.rows.find((r) => r.name.includes('HYPERLINK')).name.startsWith("'="));

  // provenance on every stored record
  const live = (await admin.get('/api/suppliers?limit=100')).body;
  assert.equal(live.total, counts.pass + counts.passWithFlag);
  assert.ok(live.items.every((s) => s.sourceFile === 'suppliers_sample.csv' && s.uploadedAt));

  // second upload of the same file: everything accepted before is now a duplicate
  const again = await admin.post('/api/uploads').attach('file', sampleCsv, 'again.csv');
  assert.equal(again.body.upload.counts.pass, 0);
  assert.ok(again.body.rows.filter((r) => r.reasons.includes('DUPLICATE_EXISTING')).length >= 8);

  // thresholds from the settings page change the routing of the next upload
  assert.equal((await admin.put('/api/settings').send({ passThreshold: 40, quarantineThreshold: 50 })).status, 400);
  assert.equal((await admin.put('/api/settings').send({ passThreshold: 60, quarantineThreshold: 30 })).status, 200);
  const lenient = await admin.post('/api/uploads').attach('file', Buffer.from('name,country,email,tier,last_updated\nSolo Parts,DE,info@solo.example,2,2026-11-01\nOld Parts,DE,info@old.example,2,2022-01-01\n'), 'tiny.csv');
  assert.equal(lenient.body.rows[0].route, 'Pass');
  assert.equal(lenient.body.rows[1].route, 'Pass with flag'); // 65 >= new pass minimum of 60

  // quarantine review
  const queue = (await admin.get('/api/quarantine')).body;
  assert.ok(queue.total > 0);
  const [one, two] = queue.items;
  assert.equal((await admin.post(`/api/quarantine/${one.id}/decision`).send({ decision: 'approve' })).body.supplier.status, 'approved');
  assert.equal((await admin.post(`/api/quarantine/${two.id}/decision`).send({ decision: 'reject' })).body.supplier.status, 'rejected');
  assert.equal((await admin.post(`/api/quarantine/${one.id}/decision`).send({ decision: 'reject' })).status, 404, 'a decision can only be made once');

  const actions = (await admin.get('/api/audit?limit=100')).body.items.map((e) => e.action);
  for (const a of ['signup', 'upload', 'settings_update', 'quarantine_approve', 'quarantine_reject']) assert.ok(actions.includes(a), a);
});

test('upload hardening', { skip }, async () => {
  const admin = await signup('Hardening Org', 'admin@hardening.example');
  const post = (buf, name) => admin.post('/api/uploads').attach('file', buf, name);
  assert.equal((await post(sampleCsv, 'evil.exe')).status, 400);
  assert.equal((await post(Buffer.from('name,country\nA,DE\n'), 'x.csv')).status, 400); // missing columns
  assert.equal((await post(Buffer.from(''), 'empty.csv')).status, 400);
  assert.equal((await post(Buffer.alloc(2 * 1024 * 1024, 'a'), 'big.csv')).status, 413);
  assert.equal((await admin.post('/api/uploads')).status, 400); // no file
  const odd = await post(sampleCsv, '../../etc/pass wd<script>.csv');
  assert.equal(odd.status, 201);
  assert.ok(!/[\\/<>]/.test(odd.body.upload.fileName));
});

test('stats: organisations are separated, viewers only see live records', { skip }, async () => {
  assert.equal((await request(app).get('/api/stats')).status, 401);

  const acme = await signup('Acme Stats', 'admin@acme-stats.example');
  const globex = await signup('Globex Stats', 'admin@globex-stats.example');
  const acmeOrgId = String((await models.User.findOne({ email: 'admin@acme-stats.example' }).lean()).orgId);

  // A fresh organisation gets zeros, not an error.
  const empty = (await globex.get('/api/stats')).body;
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.topCountries, []);
  assert.ok(empty.byRoute.every((r) => r.count === 0));

  // Acme uploads the sample file; Globex uploads one Japanese supplier.
  const up = await acme.post('/api/uploads').attach('file', sampleCsv, 'suppliers_sample.csv');
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const { counts } = up.body.upload;
  const gx = await globex.post('/api/uploads').attach(
    'file',
    Buffer.from('name,country,email,tier,last_updated\nTokyo Gears,JP,info@tokyo-gears.example,1,2026-11-20\n'),
    'globex.csv',
  );
  assert.equal(gx.status, 201, JSON.stringify(gx.body));

  const a = (await acme.get('/api/stats')).body;
  assert.equal(a.total, counts.total);
  const route = (body, name) => body.byRoute.find((r) => r.route === name).count;
  assert.equal(route(a, 'Pass'), counts.pass);
  assert.equal(route(a, 'Pass with flag'), counts.passWithFlag);
  assert.equal(route(a, 'Quarantine'), counts.quarantine);
  assert.equal(route(a, 'Reject'), counts.reject);
  assert.equal(a.avgScore, Math.round(up.body.rows.reduce((sum, row) => sum + row.score, 0) / counts.total));
  assert.equal(a.scoreHistogram.reduce((s, b) => s + b.count, 0), counts.total);
  assert.ok(!a.topCountries.some((c) => c.country === 'JP'), "Globex's records never appear in Acme's numbers");

  // An upload filter is still scoped to the caller's organisation.
  const aUploadId = up.body.upload.id;
  assert.equal((await acme.get(`/api/stats?uploadId=${aUploadId}`)).body.total, counts.total);
  assert.equal((await globex.get(`/api/stats?uploadId=${aUploadId}`)).body.total, 0);

  // Globex sees only its own single record, and a query-string orgId changes nothing.
  const g = (await globex.get(`/api/stats?orgId=${acmeOrgId}`)).body;
  assert.equal(g.total, 1);
  assert.deepEqual(g.topCountries, [{ country: 'JP', count: 1 }]);

  // Aggregates only: no supplier names in the response.
  assert.equal(JSON.stringify(a).includes('Northwind'), false);

  // Viewer: live records only (accepted + approved).
  const viewer = await addUser(acme, 'viewer@acme-stats.example', 'viewer');
  const v = (await viewer.client.get('/api/stats')).body;
  assert.equal(v.scope, 'live');
  assert.equal(v.total, counts.pass + counts.passWithFlag);
  const viewerUpload = (await viewer.client.get('/api/uploads')).body.uploads[0];
  assert.equal(viewerUpload.id, aUploadId);
  assert.equal('counts' in viewerUpload, false);
  const st = (body, name) => body.byStatus.find((s) => s.status === name).count;
  assert.equal(st(v, 'quarantined'), 0);
  assert.equal(st(v, 'rejected'), 0);
  assert.equal((await viewer.client.get(`/api/stats?uploadId=${aUploadId}`)).body.total, v.total);

  // Approving a quarantined row changes its status but not its route.
  const first = (await acme.get('/api/quarantine')).body.items[0];
  assert.equal((await acme.post(`/api/quarantine/${first.id}/decision`).send({ decision: 'approve' })).status, 200);
  const after = (await acme.get('/api/stats')).body;
  assert.equal(st(after, 'approved'), 1);
  assert.equal(st(after, 'quarantined'), counts.quarantine - 1);
  assert.equal(route(after, 'Quarantine'), counts.quarantine, 'route is "at upload"');
  assert.equal((await viewer.client.get('/api/stats')).body.total, v.total + 1);
});