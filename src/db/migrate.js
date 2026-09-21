#!/usr/bin/env node
/**
 * Applies the schema for the active driver, then any incremental migrations.
 * Idempotent — safe to run on every boot.
 */
const fs = require('fs');
const path = require('path');
const db = require('./connection');

/**
 * The 'owner' role was added after the first release. SQLite cannot ALTER a
 * CHECK constraint, so an existing employees table has to be rebuilt to
 * accept the new value. Detected by inspecting the stored table DDL.
 *
 * SQLite only — the Postgres path below alters the constraint in place.
 */
function migrateOwnerRoleSqlite(conn) {
  const row = conn.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='employees'").get();
  if (!row || row.sql.includes("'owner'")) return;

  conn.exec('PRAGMA foreign_keys = OFF');
  const rebuild = conn.transaction(() => {
    conn.exec(`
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
    conn.exec(`
      INSERT INTO employees_new
        (id, employee_code, first_name, last_name, display_name, username, password_hash,
         store_id, role, active, must_change_password, created_at, updated_at)
      SELECT id, employee_code, first_name, last_name, display_name, username, password_hash,
             store_id, role, active, must_change_password, created_at, updated_at
      FROM employees;
    `);
    conn.exec('DROP TABLE employees');
    conn.exec('ALTER TABLE employees_new RENAME TO employees');
    conn.exec('CREATE INDEX IF NOT EXISTS idx_employees_store ON employees(store_id)');
  });
  rebuild();
  conn.exec('PRAGMA foreign_keys = ON');
  console.log('Migrated employees table to support the owner role.');
}

/** Postgres equivalent: widen the role CHECK constraint if it predates 'owner'. */
async function migrateOwnerRolePostgres() {
  const row = await db.get(
    `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
     WHERE conrelid = 'employees'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%role%'`
  );
  if (!row || row.def.includes("'owner'")) return;

  const name = await db.get(
    `SELECT conname FROM pg_constraint
     WHERE conrelid = 'employees'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%role%'`
  );
  await db.exec(`ALTER TABLE employees DROP CONSTRAINT ${name.conname}`);
  await db.exec(
    `ALTER TABLE employees ADD CONSTRAINT employees_role_check
       CHECK (role IN ('employee','admin','owner'))`
  );
  console.log('Migrated employees role constraint to support the owner role.');
}

async function migrate() {
  const schemaFile = db.driver === 'postgres' ? 'schema.postgres.sql' : 'schema.sql';
  const schema = fs.readFileSync(path.join(__dirname, schemaFile), 'utf8');
  await db.exec(schema);

  if (db.driver === 'postgres') {
    await migrateOwnerRolePostgres();
  } else {
    migrateOwnerRoleSqlite(db.getDb());
  }

  console.log(`Database migrated successfully (driver: ${db.driver}).`);
}

if (require.main === module) {
  migrate()
    .then(() => db.closeDb())
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = { migrate };
