-- Employee Attendance App schema (SQLite).
-- Kept in plain SQL so the shape is easy to port to PostgreSQL later
-- (INTEGER PRIMARY KEY -> SERIAL/IDENTITY, TEXT timestamps -> TIMESTAMPTZ, etc).

CREATE TABLE IF NOT EXISTS stores (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  store_code             TEXT NOT NULL UNIQUE,
  store_name             TEXT NOT NULL,
  latitude               REAL,
  longitude              REAL,
  allowed_radius_meters  INTEGER NOT NULL DEFAULT 100,
  gps_required           INTEGER NOT NULL DEFAULT 1,
  active                 INTEGER NOT NULL DEFAULT 1,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS employees (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_code  TEXT NOT NULL UNIQUE,
  first_name     TEXT NOT NULL,
  last_name      TEXT NOT NULL,
  display_name   TEXT,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  store_id       INTEGER REFERENCES stores(id) ON DELETE SET NULL,
  -- owner is the highest role: full admin capability, plus protection from
  -- being modified or deactivated by an ordinary admin.
  role           TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee','admin','owner')),
  active         INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_employees_store ON employees(store_id);

CREATE TABLE IF NOT EXISTS attendance (
  id                             INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id                    INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  store_id                       INTEGER REFERENCES stores(id) ON DELETE SET NULL,
  attendance_date                TEXT NOT NULL, -- YYYY-MM-DD in Asia/Bangkok
  check_in_time                  TEXT,           -- ISO 8601 UTC, server-generated
  check_out_time                 TEXT,           -- ISO 8601 UTC, server-generated
  check_in_latitude              REAL,
  check_in_longitude             REAL,
  check_out_latitude             REAL,
  check_out_longitude            REAL,
  check_in_verification_status   TEXT, -- passed | failed | manual_unverified
  check_out_verification_status  TEXT,
  check_in_device_info           TEXT,
  check_out_device_info          TEXT,
  check_in_ip                    TEXT,
  check_out_ip                   TEXT,
  created_at                     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(employee_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_employee_date ON attendance(employee_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_store_date ON attendance(store_id, attendance_date);

CREATE TABLE IF NOT EXISTS attendance_audit (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  attendance_id  INTEGER NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
  admin_id       INTEGER NOT NULL REFERENCES employees(id),
  field_changed  TEXT NOT NULL,
  old_value      TEXT,
  new_value      TEXT,
  reason         TEXT NOT NULL,
  changed_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_attendance ON attendance_audit(attendance_id);

-- Server-side session store (express-session custom store), so sessions
-- survive process restarts and no secrets ever touch the browser beyond
-- an opaque, signed session id cookie.
CREATE TABLE IF NOT EXISTS sessions (
  sid      TEXT PRIMARY KEY,
  sess     TEXT NOT NULL,
  expires  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);
