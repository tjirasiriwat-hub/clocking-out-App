/**
 * Database connection module — the single seam between the app and its
 * storage engine.
 *
 * Two drivers are supported and chosen by DB_DRIVER:
 *   - "sqlite"   (default) better-sqlite3, a single file. Great for local
 *                development and single-box deployments.
 *   - "postgres" node-postgres, for hosted deployments where the filesystem
 *                is ephemeral and a managed database is the durable store.
 *
 * Everything above this file uses the same async API — all(), get(), run() —
 * so models never learn which engine is underneath.
 *
 * Portability rules that keep ONE set of SQL working on both engines:
 *   - Write placeholders as `?`; they are rewritten to `$1, $2, …` for pg.
 *   - Booleans are stored as INTEGER 0/1 on both engines.
 *   - Timestamps are stored as ISO-8601 TEXT on both engines, so ordering,
 *     BETWEEN and substr() behave identically.
 *   - Inserts that need the new row id pass { returningId: true }.
 */
const fs = require('fs');
const path = require('path');
const config = require('../config');

const driver = config.db.driver === 'postgres' ? 'postgres' : 'sqlite';

let sqliteDb = null;
let pgPool = null;

/* ------------------------------------------------------------------ *
 * SQLite
 * ------------------------------------------------------------------ */

function getDb() {
  if (driver !== 'sqlite') {
    throw new Error('getDb() is SQLite-only; use all()/get()/run() instead.');
  }
  if (sqliteDb) return sqliteDb;

  const Database = require('better-sqlite3');
  const dir = path.dirname(config.db.file);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  sqliteDb = new Database(config.db.file);
  sqliteDb.pragma('journal_mode = WAL');
  sqliteDb.pragma('foreign_keys = ON');
  return sqliteDb;
}

/* ------------------------------------------------------------------ *
 * PostgreSQL
 * ------------------------------------------------------------------ */

function getPool() {
  if (pgPool) return pgPool;

  const { Pool } = require('pg');
  if (!config.db.url) {
    throw new Error('DB_DRIVER=postgres requires DATABASE_URL to be set.');
  }
  pgPool = new Pool({
    connectionString: config.db.url,
    // Managed providers (Render, Railway, Heroku, Supabase) terminate TLS with
    // certificates that are not in the public trust chain from inside their
    // network, so verification is relaxed unless DB_SSL_STRICT says otherwise.
    ssl: config.db.ssl ? { rejectUnauthorized: config.db.sslStrict } : false,
    max: config.db.poolMax,
  });
  return pgPool;
}

/** Rewrites `?` placeholders into `$1, $2, …`, ignoring `?` inside quotes. */
function toPgPlaceholders(sql) {
  let out = '';
  let index = 0;
  let quote = null;
  for (const char of sql) {
    if (quote) {
      if (char === quote) quote = null;
      out += char;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      out += char;
      continue;
    }
    out += char === '?' ? `$${++index}` : char;
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Unified async API
 * ------------------------------------------------------------------ */

async function all(sql, params = []) {
  if (driver === 'sqlite') return getDb().prepare(sql).all(...params);
  const result = await getPool().query(toPgPlaceholders(sql), params);
  return result.rows;
}

async function get(sql, params = []) {
  if (driver === 'sqlite') return getDb().prepare(sql).get(...params);
  const result = await getPool().query(toPgPlaceholders(sql), params);
  return result.rows[0];
}

/**
 * Executes a write. Returns { lastInsertRowid, changes }.
 * Pass { returningId: true } on INSERTs whose new id you need — on Postgres
 * this appends RETURNING id, on SQLite it reads lastInsertRowid.
 */
async function run(sql, params = [], { returningId = false } = {}) {
  if (driver === 'sqlite') {
    const info = getDb().prepare(sql).run(...params);
    return { lastInsertRowid: info.lastInsertRowid, changes: info.changes };
  }
  const text = returningId ? `${toPgPlaceholders(sql)} RETURNING id` : toPgPlaceholders(sql);
  const result = await getPool().query(text, params);
  return {
    lastInsertRowid: returningId && result.rows[0] ? result.rows[0].id : undefined,
    changes: result.rowCount,
  };
}

/** Runs `fn` inside a transaction. */
async function transaction(fn) {
  if (driver === 'sqlite') {
    const db = getDb();
    db.exec('BEGIN');
    try {
      const result = await fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Runs a multi-statement script (schema files). */
async function exec(sqlScript) {
  if (driver === 'sqlite') {
    getDb().exec(sqlScript);
    return;
  }
  await getPool().query(sqlScript);
}

async function closeDb() {
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}

module.exports = { driver, getDb, getPool, all, get, run, transaction, exec, closeDb, toPgPlaceholders };
