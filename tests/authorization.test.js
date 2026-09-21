/**
 * Employee isolation and role authorization.
 * These are the tests that matter most: they assert that the SERVER, not
 * the UI, keeps one employee out of another's data and out of admin APIs.
 */
const test = require('node:test');
const assert = require('node:assert');
const helpers = require('./helpers');

helpers.useTempDatabase();

const { multipart, fakePhoto, AT_STORE } = helpers;

let ctx;
let fixtures;

test.before(async () => {
  fixtures = await helpers.seedFixtures();
  ctx = helpers.startServer();

  // Give alice and bob one attendance record each.
  for (const username of ['alice', 'bob']) {
    const client = ctx.client();
    await client.login(username);
    await client.postForm('/api/attendance/check-in', multipart(AT_STORE, fakePhoto()));
  }
});

test.after(async () => {
  await ctx.close();
  await helpers.closeDatabase();
});

/* ------------------------- employee data isolation ------------------------ */

test('history returns only the caller\'s own records', async () => {
  const alice = ctx.client();
  await alice.login('alice');
  const res = await alice.get('/api/attendance/history');

  assert.strictEqual(res.status, 200);
  assert.ok(res.body.records.length > 0);

  // Alice's own record set must not reference anyone else. The endpoint
  // takes no employee parameter at all, so there is nothing to tamper with.
  const alicesToday = await alice.get('/api/attendance/today');
  assert.strictEqual(alicesToday.body.attendance.id, res.body.records[0].id);

  const bob = ctx.client();
  await bob.login('bob');
  const bobsHistory = await bob.get('/api/attendance/history');
  const bobsIds = bobsHistory.body.records.map((r) => r.id);
  const alicesIds = res.body.records.map((r) => r.id);

  assert.strictEqual(alicesIds.filter((id) => bobsIds.includes(id)).length, 0,
    'alice and bob share no attendance records');
});

test('an employee cannot widen their history with query parameters', async () => {
  const alice = ctx.client();
  await alice.login('alice');

  // Attempts to pivot the query onto another employee are simply ignored,
  // because the service always scopes by the session's employee id.
  const forged = await alice.get(
    `/api/attendance/history?employeeId=${fixtures.bob.id}&employee_id=${fixtures.bob.id}&employeeCode=EMP002`
  );
  assert.strictEqual(forged.status, 200);

  const own = await alice.get('/api/attendance/history');
  assert.deepStrictEqual(
    forged.body.records.map((r) => r.id),
    own.body.records.map((r) => r.id),
    'forged parameters returned exactly the caller\'s own records'
  );
});

test('the employee self endpoint exposes no other account', async () => {
  const alice = ctx.client();
  await alice.login('alice');
  const res = await alice.get('/api/employees/me');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.employee.employeeCode, 'EMP001');
});

/* --------------------------- admin API protection ------------------------- */

const ADMIN_ROUTES = [
  ['GET', '/api/admin/employees'],
  ['GET', '/api/admin/stores'],
  ['GET', '/api/admin/attendance'],
  ['GET', '/api/admin/dashboard'],
  ['GET', '/api/admin/reports/export'],
];

test('an employee is refused on every admin route', async () => {
  const alice = ctx.client();
  await alice.login('alice');

  for (const [, url] of ADMIN_ROUTES) {
    const res = await alice.get(url);
    assert.strictEqual(res.status, 403, `${url} must reject an employee`);
    assert.strictEqual(res.body.error.code, 'FORBIDDEN');
  }
});

test('an employee cannot create or modify accounts', async () => {
  const alice = ctx.client();
  await alice.login('alice');

  const create = await alice.post('/api/admin/employees', {
    employeeCode: 'EMP999', firstName: 'X', lastName: 'Y',
    username: 'sneaky', password: 'Password123!',
  });
  assert.strictEqual(create.status, 403);

  const promote = await alice.put(`/api/admin/employees/${fixtures.alice.id}`, { role: 'admin' });
  assert.strictEqual(promote.status, 403);
});

test('an employee cannot correct their own attendance', async () => {
  const alice = ctx.client();
  await alice.login('alice');
  const today = await alice.get('/api/attendance/today');

  const res = await alice.put(`/api/admin/attendance/${today.body.attendance.id}`, {
    checkInTime: '2020-01-01T01:00:00.000Z',
    reason: 'trying to change my own hours',
  });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(res.body.error.code, 'FORBIDDEN');
});

test('anonymous callers are refused on admin routes', async () => {
  const client = ctx.client();
  for (const [, url] of ADMIN_ROUTES) {
    const res = await client.get(url);
    assert.strictEqual(res.status, 401, `${url} must reject an anonymous caller`);
  }
});

/* -------------------------------- admin role ------------------------------ */

test('an admin sees every employee\'s attendance', async () => {
  const admin = ctx.client();
  await admin.login('admin');

  const res = await admin.get('/api/admin/attendance');
  assert.strictEqual(res.status, 200);

  const codes = res.body.records.map((r) => r.employeeCode);
  assert.ok(codes.includes('EMP001'), 'admin sees alice');
  assert.ok(codes.includes('EMP002'), 'admin sees bob');
});

test('an admin correction is recorded in the audit trail', async () => {
  const admin = ctx.client();
  await admin.login('admin');

  const list = await admin.get('/api/admin/attendance');
  const record = list.body.records.find((r) => r.employeeCode === 'EMP001');
  const original = record.checkInTime;
  const corrected = new Date(new Date(original).getTime() - 3600000).toISOString();

  const res = await admin.put(`/api/admin/attendance/${record.id}`, {
    checkInTime: corrected,
    reason: 'พนักงานลืมลงเวลาเข้างาน',
  });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.changes, 1);

  const audit = await admin.get(`/api/admin/attendance/${record.id}/audit`);
  assert.strictEqual(audit.status, 200);
  assert.strictEqual(audit.body.audit.length, 1);

  const entry = audit.body.audit[0];
  assert.strictEqual(entry.field_changed, 'check_in_time');
  assert.strictEqual(entry.old_value, original);
  assert.strictEqual(entry.new_value, corrected);
  assert.strictEqual(entry.reason, 'พนักงานลืมลงเวลาเข้างาน');
  assert.strictEqual(entry.admin_code, 'ADM001');
});

test('a correction without a reason is refused', async () => {
  const admin = ctx.client();
  await admin.login('admin');
  const list = await admin.get('/api/admin/attendance');
  const record = list.body.records[0];

  const res = await admin.put(`/api/admin/attendance/${record.id}`, {
    checkInTime: new Date().toISOString(),
  });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.error.code, 'VALIDATION_ERROR');
});

test('a correction that puts check-out before check-in is refused', async () => {
  const admin = ctx.client();
  await admin.login('admin');

  const list = await admin.get('/api/admin/attendance');
  const record = list.body.records.find((r) => r.employeeCode === 'EMP002');

  const res = await admin.put(`/api/admin/attendance/${record.id}`, {
    checkOutTime: new Date(new Date(record.checkInTime).getTime() - 60000).toISOString(),
    reason: 'invalid ordering attempt',
  });
  assert.strictEqual(res.status, 400);
});

test('CSV export is served with the expected header row', async () => {
  const admin = ctx.client();
  await admin.login('admin');
  const res = await admin.get('/api/admin/reports/export');

  assert.strictEqual(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.match(res.headers.get('content-disposition'), /attachment; filename=/);
  assert.ok(res.body.includes('Employee Code'));
  assert.ok(res.body.includes('EMP001'));
});

/* -------------------------------- owner role ------------------------------ */

test('the owner can see every employee\'s attendance', async () => {
  const owner = ctx.client();
  const login = await owner.login('owner');
  assert.strictEqual(login.body.employee.role, 'owner');

  const res = await owner.get('/api/admin/attendance');
  assert.strictEqual(res.status, 200);

  const codes = res.body.records.map((r) => r.employeeCode);
  assert.ok(codes.includes('EMP001'));
  assert.ok(codes.includes('EMP002'));

  // And the whole management surface is available.
  assert.strictEqual((await owner.get('/api/admin/dashboard')).status, 200);
  assert.strictEqual((await owner.get('/api/admin/employees')).status, 200);
  assert.strictEqual((await owner.get('/api/admin/reports/export')).status, 200);
});

test('an admin cannot modify, deactivate or reset the owner', async () => {
  const admin = ctx.client();
  await admin.login('admin');
  const id = fixtures.owner.id;

  for (const attempt of [
    admin.put(`/api/admin/employees/${id}`, { firstName: 'Hijacked' }),
    admin.post(`/api/admin/employees/${id}/deactivate`),
    admin.post(`/api/admin/employees/${id}/reset-password`, { password: 'Password123!' }),
  ]) {
    const res = await attempt;
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.body.error.code, 'OWNER_PROTECTED');
  }
});

test('an admin cannot grant the owner role', async () => {
  const admin = ctx.client();
  await admin.login('admin');

  const promote = await admin.put(`/api/admin/employees/${fixtures.alice.id}`, { role: 'owner' });
  assert.strictEqual(promote.status, 403);
  assert.strictEqual(promote.body.error.code, 'OWNER_ONLY');

  const create = await admin.post('/api/admin/employees', {
    employeeCode: 'OWN999', firstName: 'Fake', lastName: 'Owner',
    username: 'fakeowner', password: 'Password123!', role: 'owner',
  });
  assert.strictEqual(create.status, 403);
  assert.strictEqual(create.body.error.code, 'OWNER_ONLY');
});

test('the owner can manage admin accounts', async () => {
  const owner = ctx.client();
  await owner.login('owner');
  const res = await owner.put(`/api/admin/employees/${fixtures.admin.id}`, { firstName: 'Renamed' });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.employee.firstName, 'Renamed');
});

test('nobody can deactivate their own account', async () => {
  for (const username of ['admin', 'owner']) {
    const client = ctx.client();
    await client.login(username);
    const me = await client.get('/api/auth/me');
    const res = await client.post(`/api/admin/employees/${me.body.employee.id}/deactivate`);
    assert.strictEqual(res.status, 403);
  }
});
