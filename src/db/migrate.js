#!/usr/bin/env node
/**
 * Applies schema.sql, then any incremental migrations.
 * Idempotent — safe to run on every boot.
 */
const fs = require('fs');
const path = require('path');
const { getDb } = require('./connection');

/**
 * The 'owner' role was added after the first release. SQLite cannot ALTER a
 * CHECK constraint, so an existing employees table has to be rebuilt to
 * accept the new value. Detected by inspecting the stored table DDL.
 */
function migrateOwnerRole(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='employees'").get();
  if (!row || row.sql.includes("'owner'")) return;

  db.exec('PRAGMA foreign_keys = OFF');
  const rebuild = db.transaction(() => {
    db.exec(`
      CREATE TABLE employees_new (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_code  TEXT NOT NULL UNIQUE,
        first_name     TEXT NOT NULL,
        last_name      TEXT NOT NULL,
        display_name   TEXT,
        username       TEXT NOT NULL UNIQUE,
        password_hash  TEXT NOT NULL,
        store_id       INTEGER REFERENCES stores(id) ON DELETE SET NULL,
        role           TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee','admin','owner')),
        active         INTEGER NOT NULL DEFAULT 1,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        created_at     TEXT NOT NULL,
        updated_at     TEXT NOT NULL
      );
    `);
    db.exec(`
      INSERT INTO employees_new
        (id, employee_code, first_name, last_name, display_name, username, password_hash,
         store_id, role, active, must_change_password, created_at, updated_at)
      SELECT id, employee_code, first_name, last_name, display_name, username, password_hash,
             store_id, role, active, must_change_password, created_at, updated_at
      FROM employees;
    `);
    db.exec('DROP TABLE employees');
    db.exec('ALTER TABLE employees_new RENAME TO employees');
    db.exec('CREATE INDEX IF NOT EXISTS idx_employees_store ON employees(store_id)');
  });
  rebuild();
  db.exec('PRAGMA foreign_keys = ON');
  console.log('Migrated employees table to support the owner role.');
}

function migrate() {
  const db = getDb();
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  migrateOwnerRole(db);
  console.log('Database migrated successfully.');
}

if (require.main === module) {
  migrate();
}

module.exports = { migrate };
