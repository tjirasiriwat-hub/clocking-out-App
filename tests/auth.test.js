const test = require('node:test');
const assert = require('node:assert');
const helpers = require('./helpers');

helpers.useTempDatabase();

let ctx;

test.before(async () => {
  await helpers.seedFixtures();
  ctx = helpers.startServer();
});

test.after(async () => {
  await ctx.close();
  await helpers.closeDatabase();
});

test('valid credentials sign the employee in', async () => {
  const client = ctx.client();
  const res = await client.login('alice');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.employee.employeeCode, 'EMP001');
  assert.strictEqual(res.body.employee.role, 'employee');
});

test('the login response never contains a password hash', async () => {
  const client = ctx.client();
  const res = await client.login('alice');
  assert.ok(!JSON.stringify(res.body).includes('password_hash'));
  assert.strictEqual(res.body.employee.passwordHash, undefined);
});

test('a wrong password is rejected', async () => {
  const client = ctx.client();
  const res = await client.login('alice', 'not-the-password');
  assert.strictEqual(res.status, 401);
  assert.strictEqual(res.body.error.code, 'INVALID_CREDENTIALS');
});

test('an unknown username returns the same error as a wrong password', async () => {
  const client = ctx.client();
  const res = await client.login('nobody-here');
  assert.strictEqual(res.status, 401);
  assert.strictEqual(res.body.error.code, 'INVALID_CREDENTIALS');
});

test('an inactive account cannot sign in', async () => {
  const client = ctx.client();
  const res = await client.login('dave');
  assert.strictEqual(res.status, 403);
  assert.strictEqual(res.body.error.code, 'ACCOUNT_INACTIVE');
});

test('a write without a CSRF token is refused', async () => {
  const client = ctx.client();
  await client.refreshCsrf();
  client.clearCsrf();
  const res = await client.post('/api/auth/login', { username: 'alice', password: helpers.TEST_PASSWORD });
  assert.strictEqual(res.status, 403);
  assert.strictEqual(res.body.error.code, 'INVALID_CSRF');
});

test('/api/auth/me requires a session', async () => {
  const client = ctx.client();
  const res = await client.get('/api/auth/me');
  assert.strictEqual(res.status, 401);
  assert.strictEqual(res.body.error.code, 'NOT_AUTHENTICATED');
});

test('logging out ends the session', async () => {
  const client = ctx.client();
  await client.login('alice');
  assert.strictEqual((await client.get('/api/auth/me')).status, 200);

  const out = await client.post('/api/auth/logout');
  assert.strictEqual(out.status, 200);
  assert.strictEqual((await client.get('/api/auth/me')).status, 401);
});

test('the session id is regenerated on login (fixation defence)', async () => {
  const client = ctx.client();
  await client.refreshCsrf();
  const before = (await client.get('/api/auth/me')).headers;
  await client.login('alice');
  const after = await client.get('/api/auth/me');
  assert.strictEqual(after.status, 200);
  assert.ok(before !== after.headers);
});
