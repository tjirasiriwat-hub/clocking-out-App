/**
 * Database connection module.
 *
 * This is the single seam between the app and its storage engine. Every
 * other module reaches SQLite only through getDb(). To migrate to
 * PostgreSQL later: swap this file for a `pg` Pool-based implementation
 * exposing the same shape (or adopt a query builder), then update the
 * `?` placeholders in src/models/* to `$1, $2, ...`. Nothing outside
 * src/db and src/models needs to change.
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

let dbInstance = null;

function getDb() {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(config.db.file);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new Database(config.db.file);
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = { getDb, closeDb };
