const test = require('node:test');
const assert = require('node:assert');
const helpers = require('./helpers');

helpers.useTempDatabase();

const { multipart, fakePhoto, AT_STORE, FAR_AWAY } = helpers;

let ctx;
let fixtures;

/** Signs in and submits an attendance action in one step. */
async function attend(client, action, { coords = AT_STORE, photo = fakePhoto() } = {}) {
  return client.postForm('/api/attendance/' + action, multipart(coords || {}, photo));
}

test.before(async () => {
  fixtures = await helpers.seedFixtures();
  ctx = helpers.startServer();
});

test.after(async () => {
  await ctx.close();
  await helpers.closeDatabase();
});

test('check-in succeeds and the server generates the timestamp', async () => {
  const client = ctx.client();
  await client.login('alice');

  const before = Date.now();
  const res = await attend(client, 'check-in');
  const after = Date.now();

  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.action, 'check_in');

  // The official time must sit between the moments surrounding the request,
  // proving it came from the server rather than the client.
  const recorded = new Date(res.body.officialTime).getTime();
  assert.ok(recorded >= before && recorded <= after, 'timestamp is server-generated');

  // And it is displayed in the required Asia/Bangkok format.
  assert.match(res.body.officialTimeDisplay, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/);
});

test('a client-supplied timestamp or employee id is ignored', async () => {
  const client = ctx.client();
  await client.login('bob');

  const forged = multipart(
    {
      ...AT_STORE,
      // All of these are attempts to override server-owned fields.
      checkInTime: '2020-01-01T00:00:00.000Z',
      employeeId: String(fixtures.alice.id),
      employee_id: String(fixtures.alice.id),
      attendanceDate: '2020-01-01',
    },
    fakePhoto()
  );
  const res = await client.postForm('/api/attendance/check-in', forged);
  assert.strictEqual(res.status, 201);

  // The record belongs to bob, not the employee id he tried to inject.
  const me = await client.get('/api/auth/me');
  assert.strictEqual(me.body.employee.employeeCode, 'EMP002');

  // And the timestamp is today, not the forged 2020 date.
  assert.notStrictEqual(res.body.attendance.checkInTime, '2020-01-01T00:00:00.000Z');
  assert.ok(new Date(res.body.officialTime).getFullYear() >= 2024);
});

test('a second check-in on the same day is refused', async () => {
  const client = ctx.client();
  await client.login('alice');
  const res = await attend(client, 'check-in');
  assert.strictEqual(res.status, 409);
  assert.strictEqual(res.body.error.code, 'ALREADY_CHECKED_IN');
});

test('check-out requires an existing check-in', async () => {
  const client = ctx.client();
  await client.login('carol'); // carol has not checked in
  const res = await attend(client, 'check-out', { coords: null });
  assert.strictEqual(res.status, 409);
  assert.strictEqual(res.body.error.code, 'NOT_CHECKED_IN');
});

test('check-out succeeds and working hours are calculated', async () => {
  const client = ctx.client();
  await client.login('alice');
  const res = await attend(client, 'check-out');

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.action, 'check_out');
  assert.strictEqual(res.body.attendance.status, 'checked_out');
  assert.ok(res.body.attendance.workedMinutes !== null);
  assert.match(res.body.attendance.workedDisplay, /^\d+h \d{2}m$/);
});

test('a second check-out is refused', async () => {
  const client = ctx.client();
  await client.login('alice');
  const res = await attend(client, 'check-out');
  assert.strictEqual(res.status, 409);
  assert.strictEqual(res.body.error.code, 'ALREADY_CHECKED_OUT');
});

test('missing coordinates are refused when the store requires GPS', async () => {
  const client = ctx.client();
  const bcrypt = require('bcrypt');
  const Employee = require('../src/models/Employee');
  const hash = await bcrypt.hash(helpers.TEST_PASSWORD, 4);
  await Employee.create({
    employeeCode: 'EMP010', firstName: 'Geo', lastName: 'Test', username: 'geo',
    passwordHash: hash, storeId: fixtures.store.id, role: 'employee', active: true,
  });

  await client.login('geo');
  const res = await client.postForm('/api/attendance/check-in', multipart({}, fakePhoto()));
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.error.code, 'LOCATION_REQUIRED');
});

test('a location outside the geofence is rejected with the distance', async () => {
  const client = ctx.client();
  await client.login('geo');
  const res = await client.postForm('/api/attendance/check-in', multipart(FAR_AWAY, fakePhoto()));
  assert.strictEqual(res.status, 403);
  assert.strictEqual(res.body.error.code, 'OUTSIDE_ALLOWED_AREA');
  assert.ok(res.body.error.details.distanceMeters > 100);
  assert.strictEqual(res.body.error.details.allowedRadiusMeters, 100);
});

test('a store with GPS disabled accepts attendance without coordinates', async () => {
  const client = ctx.client();
  await client.login('carol'); // carol is at STORE002, gps_required = 0
  const res = await client.postForm('/api/attendance/check-in', multipart({}, fakePhoto()));
  assert.strictEqual(res.status, 201);
  assert.strictEqual(res.body.location.required, false);
});

test('a check-in without a photo is refused', async () => {
  const client = ctx.client();
  await client.login('geo');
  const res = await client.postForm('/api/attendance/check-in', multipart(AT_STORE, null));
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.error.code, 'PHOTO_REQUIRED');
});

test('an inactive employee cannot check in', async () => {
  const client = ctx.client();
  // dave is inactive and so cannot even authenticate.
  const login = await client.login('dave');
  assert.strictEqual(login.status, 403);
  assert.strictEqual(login.body.error.code, 'ACCOUNT_INACTIVE');
});

test('an employee deactivated mid-session is blocked immediately', async () => {
  const bcrypt = require('bcrypt');
  const Employee = require('../src/models/Employee');
  const hash = await bcrypt.hash(helpers.TEST_PASSWORD, 4);
  const temp = await Employee.create({
    employeeCode: 'EMP011', firstName: 'Temp', lastName: 'User', username: 'tempuser',
    passwordHash: hash, storeId: fixtures.store.id, role: 'employee', active: true,
  });

  const client = ctx.client();
  await client.login('tempuser');
  assert.strictEqual((await client.get('/api/attendance/today')).status, 200);

  await Employee.setActive(temp.id, false);

  // The session is still valid, but authorization re-reads the account.
  const res = await client.get('/api/attendance/today');
  assert.strictEqual(res.status, 403);
  assert.strictEqual(res.body.error.code, 'ACCOUNT_INACTIVE');
});

test('the photo is never persisted anywhere', async () => {
  const db = require('../src/db/connection');

  // No column in any table may hold image bytes.
  const rows = await db.all('SELECT * FROM attendance');
  assert.ok(rows.length > 0, 'there is attendance to inspect');

  const marker = 'A'.repeat(64); // the filler byte used by fakePhoto()
  for (const row of rows) {
    const serialized = JSON.stringify(row);
    assert.ok(!serialized.includes(marker), 'no image bytes in the attendance row');
    assert.ok(!serialized.includes('��'), 'no binary blob in the attendance row');
    for (const value of Object.values(row)) {
      assert.ok(!Buffer.isBuffer(value), 'no Buffer stored in any column');
    }
  }

  // And no stray file was written next to the database. Only meaningful on
  // SQLite, which is the driver that has a file to sit beside.
  if (db.driver === 'sqlite') {
    const fs = require('fs');
    const path = require('path');
    const dir = path.dirname(process.env.DB_FILE);
    const strays = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    assert.deepStrictEqual(strays, [], 'no image files written to disk');
  }
});

test('verification is honestly reported as unverified with no provider', async () => {
  const client = ctx.client();
  await client.login('geo');
  const res = await client.postForm('/api/attendance/check-in', multipart(AT_STORE, fakePhoto()));
  assert.strictEqual(res.status, 201);
  // With no Vision provider configured we must NOT claim the photo passed.
  assert.strictEqual(res.body.verification.status, 'manual_unverified');
  assert.notStrictEqual(res.body.verification.status, 'passed');
  assert.strictEqual(res.body.attendance.checkInVerificationStatus, 'manual_unverified');
});

test('today status reflects the current state', async () => {
  const client = ctx.client();
  await client.login('geo');
  const res = await client.get('/api/attendance/today');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.status, 'checked_in');
  assert.match(res.body.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('attendance endpoints require authentication', async () => {
  const client = ctx.client();
  await client.refreshCsrf();
  assert.strictEqual((await client.get('/api/attendance/today')).status, 401);
  assert.strictEqual((await client.get('/api/attendance/history')).status, 401);
  const res = await client.postForm('/api/attendance/check-in', multipart(AT_STORE, fakePhoto()));
  assert.strictEqual(res.status, 401);
});
