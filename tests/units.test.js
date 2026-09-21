/** Unit tests for the pure logic: distance, time formatting, photo disposal. */
const test = require('node:test');
const assert = require('node:assert');
const helpers = require('./helpers');

helpers.useTempDatabase();

test.after(async () => {
  await helpers.closeDatabase();
});

const { haversineDistanceMeters, verifyLocation } = require('../src/services/locationService');
const { verifyAttendancePhoto } = require('../src/services/photoVerificationService');
const time = require('../src/utils/time');

/* ------------------------------- distance -------------------------------- */

test('the distance between identical points is zero', () => {
  assert.strictEqual(haversineDistanceMeters(13.7465, 100.5352, 13.7465, 100.5352), 0);
});

test('haversine matches a known short distance', () => {
  // ~111.19 m per 0.001 degree of latitude at any longitude.
  const d = haversineDistanceMeters(13.7465, 100.5352, 13.7475, 100.5352);
  assert.ok(Math.abs(d - 111.19) < 1, `expected ~111 m, got ${d}`);
});

test('haversine matches a known long distance (Bangkok to Chiang Mai)', () => {
  const d = haversineDistanceMeters(13.7563, 100.5018, 18.7883, 98.9853);
  // Great-circle distance is roughly 585 km.
  assert.ok(d > 580000 && d < 590000, `expected ~585 km, got ${d}`);
});

/* ---------------------------- geofence decisions -------------------------- */

const geofencedStore = {
  latitude: 13.746574, longitude: 100.535261,
  allowed_radius_meters: 100, gps_required: 1,
};

test('a position inside the radius is accepted', () => {
  const result = verifyLocation({ store: geofencedStore, latitude: 13.7466, longitude: 100.5353 });
  assert.strictEqual(result.verified, true);
  assert.ok(result.distanceMeters <= 100);
});

test('a position outside the radius throws OUTSIDE_ALLOWED_AREA', () => {
  assert.throws(
    () => verifyLocation({ store: geofencedStore, latitude: 13.9, longitude: 100.9 }),
    (err) => err.code === 'OUTSIDE_ALLOWED_AREA'
  );
});

test('absent coordinates throw rather than being silently accepted', () => {
  assert.throws(
    () => verifyLocation({ store: geofencedStore }),
    (err) => err.code === 'LOCATION_REQUIRED'
  );
});

test('a store with GPS disabled does not require coordinates', () => {
  const result = verifyLocation({ store: { ...geofencedStore, gps_required: 0 } });
  assert.strictEqual(result.required, false);
  assert.strictEqual(result.status, 'not_required');
});

test('a GPS-required store with no coordinates configured is reported clearly', () => {
  assert.throws(
    () => verifyLocation({
      store: { latitude: null, longitude: null, allowed_radius_meters: 100, gps_required: 1 },
      latitude: 13.7, longitude: 100.5,
    }),
    (err) => err.code === 'STORE_LOCATION_NOT_SET'
  );
});

/* ------------------------------ time handling ----------------------------- */

test('timestamps render in the required Asia/Bangkok format', () => {
  // 2026-08-24T01:42:17Z is 08:42:17 on the same day in Bangkok (UTC+7).
  const iso = '2026-08-24T01:42:17.000Z';
  assert.strictEqual(time.formatDateTime(iso), '24/08/2026 08:42:17');
  assert.strictEqual(time.formatDate(iso), '24/08/2026');
  assert.strictEqual(time.formatTime(iso), '08:42:17');
});

test('the business date rolls over at Bangkok midnight, not UTC midnight', () => {
  // 17:30Z is already the next calendar day in Bangkok (00:30 local).
  assert.strictEqual(time.businessDate(new Date('2026-08-24T17:30:00.000Z')), '2026-08-25');
  // 16:30Z is still the same day in Bangkok (23:30 local).
  assert.strictEqual(time.businessDate(new Date('2026-08-24T16:30:00.000Z')), '2026-08-24');
});

test('worked duration is calculated correctly', () => {
  const start = '2026-08-24T01:59:24.000Z';
  const end = '2026-08-24T11:03:51.000Z';
  const duration = time.workedDuration(start, end);
  assert.strictEqual(duration.hours, 9);
  assert.strictEqual(duration.minutes, 4);
  assert.strictEqual(duration.display, '9h 04m');
  assert.strictEqual(duration.totalMinutes, 544);
});

test('an incomplete or reversed shift yields no duration', () => {
  assert.strictEqual(time.workedDuration('2026-08-24T01:00:00.000Z', null), null);
  assert.strictEqual(time.workedDuration(null, '2026-08-24T01:00:00.000Z'), null);
  assert.strictEqual(
    time.workedDuration('2026-08-24T10:00:00.000Z', '2026-08-24T01:00:00.000Z'),
    null
  );
});

test('month range covers the whole month', () => {
  assert.deepStrictEqual(time.monthRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepStrictEqual(time.monthRange('2024-02'), { from: '2024-02-01', to: '2024-02-29' });
  assert.deepStrictEqual(time.monthRange('2026-08'), { from: '2026-08-01', to: '2026-08-31' });
});

/* --------------------------- photo verification --------------------------- */

test('the image buffer is destroyed after verification', async () => {
  const buffer = Buffer.alloc(256, 0x41);
  await verifyAttendancePhoto(buffer, { action: 'check_in' });

  // The service zero-fills the buffer so the image cannot outlive the call.
  assert.ok(buffer.every((byte) => byte === 0), 'buffer was zero-filled');
});

test('the verdict never contains image data', async () => {
  const buffer = Buffer.alloc(256, 0x42);
  const result = await verifyAttendancePhoto(buffer, { action: 'check_in' });

  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes('BBBB'), 'no image bytes in the verdict');
  assert.ok(!Object.values(result).some(Buffer.isBuffer), 'no Buffer in the verdict');
});

test('with no provider configured the photo is never claimed as verified', async () => {
  const result = await verifyAttendancePhoto(Buffer.alloc(64, 1), { action: 'check_in' });
  assert.strictEqual(result.verificationStatus, 'manual_unverified');
  assert.notStrictEqual(result.verificationStatus, 'passed');
  assert.strictEqual(result.personDetected, null);
  assert.strictEqual(result.storefrontDetected, null);
});

test('a failing provider is reported as an error, never as a pass', async () => {
  const service = require('../src/services/photoVerificationService');
  const config = require('../src/config');

  service.PROVIDERS.exploding = async () => { throw new Error('vision API down'); };
  const previous = config.photoVerification.provider;
  config.photoVerification.provider = 'exploding';

  try {
    const buffer = Buffer.alloc(64, 3);
    const result = await verifyAttendancePhoto(buffer, {});
    assert.strictEqual(result.verificationStatus, 'error');
    assert.ok(!result.reason.includes('vision API down'), 'provider internals are not leaked');
    assert.ok(buffer.every((b) => b === 0), 'buffer still destroyed when the provider throws');
  } finally {
    config.photoVerification.provider = previous;
    delete service.PROVIDERS.exploding;
  }
});

test('a provider that detects both a person and the storefront passes', async () => {
  const service = require('../src/services/photoVerificationService');
  const config = require('../src/config');

  service.PROVIDERS.stub = async () => ({ personDetected: true, storefrontDetected: true, confidence: 0.97 });
  const previous = config.photoVerification.provider;
  config.photoVerification.provider = 'stub';

  try {
    const result = await verifyAttendancePhoto(Buffer.alloc(64, 4), {});
    assert.strictEqual(result.verificationStatus, 'passed');
  } finally {
    config.photoVerification.provider = previous;
    delete service.PROVIDERS.stub;
  }
});

test('a provider that misses the storefront fails verification', async () => {
  const service = require('../src/services/photoVerificationService');
  const config = require('../src/config');

  service.PROVIDERS.stub = async () => ({ personDetected: true, storefrontDetected: false });
  const previous = config.photoVerification.provider;
  config.photoVerification.provider = 'stub';

  try {
    const result = await verifyAttendancePhoto(Buffer.alloc(64, 5), {});
    assert.strictEqual(result.verificationStatus, 'failed');
  } finally {
    config.photoVerification.provider = previous;
    delete service.PROVIDERS.stub;
  }
});
