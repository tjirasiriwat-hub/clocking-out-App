/**
 * Test harness.
 *
 * Each test file gets its own throwaway database, seeded with a known store
 * and users, and an app instance listening on an ephemeral port. Requests go
 * over real HTTP so middleware, sessions, CSRF, and multipart parsing are all
 * exercised exactly as in production.
 *
 * The same suite runs against either driver. SQLite is the default; set
 * TEST_DB_DRIVER=postgres (and TEST_PG_ADMIN_URL if not on the default local
 * server) to run everything against PostgreSQL instead, which is how the
 * hosted deployment is verified.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const TEST_PASSWORD = 'TestPassw0rd!';

/** Must run before anything requires src/config. */
function useTempDatabase() {
  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = 'test-session-secret';
  process.env.CSRF_SECRET = 'test-csrf-secret';
  process.env.BCRYPT_SALT_ROUNDS = '4'; // keep the suite fast
  process.env.LOGIN_RATE_LIMIT_MAX = '1000';

  if (process.env.TEST_DB_DRIVER === 'postgres') {
    // node:test runs files in parallel, so each file needs its own database.
    // Created via psql so this stays synchronous and can run before any
    // module has read src/config.
    const { execFileSync } = require('child_process');
    const adminUrl = process.env.TEST_PG_ADMIN_URL || 'postgres://postgres@127.0.0.1:5432/postgres';
    const name = `att_test_${crypto.randomBytes(6).toString('hex')}`;
    execFileSync('psql', [adminUrl, '-v', 'ON_ERROR_STOP=1', '-q', '-c', `CREATE DATABASE ${name}`], {
      stdio: 'pipe',
    });
    process.env.DB_DRIVER = 'postgres';
    process.env.DATABASE_URL = adminUrl.replace(/\/[^/]*$/, `/${name}`);
    process.env.DB_SSL = 'false';
    return process.env.DATABASE_URL;
  }

  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'attendance-test-')), 'test.db');
  process.env.DB_DRIVER = 'sqlite';
  process.env.DB_FILE = file;
  return file;
}

/** Releases driver resources so the test process can exit. */
function closeDatabase() {
  return require('../src/db/connection').closeDb();
}

/** Builds a fresh schema plus a store, an admin, an owner and two employees. */
async function seedFixtures() {
  const bcrypt = require('bcrypt');
  const { migrate } = require('../src/db/migrate');
  const Employee = require('../src/models/Employee');
  const Store = require('../src/models/Store');

  await migrate();

  const store = await Store.create({
    storeCode: 'STORE001',
    storeName: 'Salmon Man BKK',
    latitude: 13.746574,
    longitude: 100.535261,
    allowedRadiusMeters: 100,
    gpsRequired: true,
    active: true,
  });

  const openStore = await Store.create({
    storeCode: 'STORE002',
    storeName: 'No GPS Branch',
    latitude: null,
    longitude: null,
    allowedRadiusMeters: 100,
    gpsRequired: false,
    active: true,
  });

  const hash = await bcrypt.hash(TEST_PASSWORD, 4);
  const make = (code, username, role, storeId, active = true) =>
    Employee.create({
      employeeCode: code,
      firstName: code,
      lastName: 'Tester',
      displayName: `${code} Tester`,
      username,
      passwordHash: hash,
      storeId,
      role,
      active,
    });

  return {
    store,
    openStore,
    alice: await make('EMP001', 'alice', 'employee', store.id),
    bob: await make('EMP002', 'bob', 'employee', store.id),
    carol: await make('EMP003', 'carol', 'employee', openStore.id),
    inactive: await make('EMP004', 'dave', 'employee', store.id, false),
    admin: await make('ADM001', 'admin', 'admin', store.id),
    owner: await make('OWN001', 'owner', 'owner', store.id),
  };
}

/** Starts the app on an ephemeral port and returns a client factory. */
function startServer() {
  const { createApp } = require('../src/app');
  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://localhost:${port}`;

  return {
    server,
    base,
    close: () => new Promise((resolve) => server.close(resolve)),
    client: () => createClient(base),
  };
}

/** A cookie-jar HTTP client that manages CSRF tokens automatically. */
function createClient(base) {
  const cookies = new Map();
  let csrfToken = null;

  const jar = () => Array.from(cookies, ([k, v]) => `${k}=${v}`).join('; ');

  function absorb(res) {
    const set = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const cookie of set) {
      const [pair] = cookie.split(';');
      const idx = pair.indexOf('=');
      cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
  }

  async function send(method, url, { body, headers = {}, csrf = true } = {}) {
    const h = { ...headers, cookie: jar() };
    if (csrf && csrfToken && method !== 'GET') h['x-csrf-token'] = csrfToken;

    const res = await fetch(base + url, { method, headers: h, body });
    absorb(res);

    const contentType = res.headers.get('content-type') || '';
    let payload;
    if (contentType.includes('application/json')) {
      payload = await res.json().catch(() => null);
    } else {
      payload = await res.text();
    }
    return { status: res.status, body: payload, headers: res.headers };
  }

  const client = {
    async refreshCsrf() {
      const res = await send('GET', '/api/csrf-token');
      csrfToken = res.body.csrfToken;
      return csrfToken;
    },
    /** Drops the token so the next write is sent without one. */
    clearCsrf() { csrfToken = null; },
    get: (url) => send('GET', url),
    post: (url, obj, opts = {}) =>
      send('POST', url, {
        body: obj === undefined ? undefined : JSON.stringify(obj),
        headers: obj === undefined ? {} : { 'content-type': 'application/json' },
        ...opts,
      }),
    put: (url, obj) =>
      send('PUT', url, { body: JSON.stringify(obj), headers: { 'content-type': 'application/json' } }),
    postForm: (url, formBody) => send('POST', url, { body: formBody.body, headers: { 'content-type': formBody.type } }),

    async login(username, password = TEST_PASSWORD) {
      await client.refreshCsrf();
      const res = await client.post('/api/auth/login', { username, password });
      // Logging in regenerates the session id, invalidating the old token.
      if (res.status === 200) await client.refreshCsrf();
      return res;
    },
  };

  return client;
}

/** Builds a multipart body with optional photo, without any extra deps. */
function multipart(fields = {}, photo) {
  const boundary = '----attendanceTest' + Math.random().toString(16).slice(2);
  const parts = [];

  for (const [name, value] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }

  if (photo) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="selfie.jpg"\r\n` +
          'Content-Type: image/jpeg\r\n\r\n'
      )
    );
    parts.push(photo);
    parts.push(Buffer.from('\r\n'));
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${boundary}` };
}

/** A small buffer with a JPEG magic number — enough to pass the MIME filter. */
function fakePhoto(size = 1024) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size, 0x41)]);
}

/** Coordinates a few metres from STORE001. */
const AT_STORE = { latitude: '13.746600', longitude: '100.535300' };
/** Coordinates far outside the 100 m geofence. */
const FAR_AWAY = { latitude: '13.900000', longitude: '100.900000' };

module.exports = {
  useTempDatabase,
  closeDatabase,
  seedFixtures,
  startServer,
  multipart,
  fakePhoto,
  TEST_PASSWORD,
  AT_STORE,
  FAR_AWAY,
};
