const { getDb } = require('../db/connection');

function findById(id) {
  return getDb().prepare('SELECT * FROM stores WHERE id = ?').get(id);
}

function findByCode(storeCode) {
  return getDb().prepare('SELECT * FROM stores WHERE store_code = ?').get(storeCode);
}

function list({ active } = {}) {
  let sql = 'SELECT * FROM stores WHERE 1=1';
  const params = [];
  if (active !== undefined) {
    sql += ' AND active = ?';
    params.push(active ? 1 : 0);
  }
  sql += ' ORDER BY store_code ASC';
  return getDb().prepare(sql).all(...params);
}

function create({ storeCode, storeName, latitude, longitude, allowedRadiusMeters, gpsRequired, active }) {
  const now = new Date().toISOString();
  const info = getDb()
    .prepare(
      `INSERT INTO stores
        (store_code, store_name, latitude, longitude, allowed_radius_meters, gps_required, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      storeCode,
      storeName,
      latitude === undefined ? null : latitude,
      longitude === undefined ? null : longitude,
      allowedRadiusMeters === undefined ? 100 : allowedRadiusMeters,
      gpsRequired === undefined ? 1 : gpsRequired ? 1 : 0,
      active === undefined ? 1 : active ? 1 : 0,
      now,
      now
    );
  return findById(info.lastInsertRowid);
}

function update(id, fields) {
  const map = {
    storeCode: 'store_code',
    storeName: 'store_name',
    latitude: 'latitude',
    longitude: 'longitude',
    allowedRadiusMeters: 'allowed_radius_meters',
    gpsRequired: 'gps_required',
    active: 'active',
  };
  const sets = [];
  const params = [];
  for (const [key, value] of Object.entries(fields)) {
    const column = map[key];
    if (!column) continue;
    sets.push(`${column} = ?`);
    params.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
  }
  if (sets.length === 0) return findById(id);
  sets.push('updated_at = ?');
  params.push(new Date().toISOString());
  params.push(id);
  getDb().prepare(`UPDATE stores SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  return findById(id);
}

module.exports = { findById, findByCode, list, create, update };
