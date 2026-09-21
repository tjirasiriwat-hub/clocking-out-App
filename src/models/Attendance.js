const db = require('../db/connection');

function findById(id) {
  return db.get('SELECT * FROM attendance WHERE id = ?', [id]);
}

function findByEmployeeAndDate(employeeId, attendanceDate) {
  return db.get('SELECT * FROM attendance WHERE employee_id = ? AND attendance_date = ?', [
    employeeId,
    attendanceDate,
  ]);
}

async function createCheckIn({
  employeeId,
  storeId,
  attendanceDate,
  checkInTime,
  checkInLatitude,
  checkInLongitude,
  checkInVerificationStatus,
  checkInDeviceInfo,
  checkInIp,
}) {
  const now = new Date().toISOString();
  const { lastInsertRowid } = await db.run(
    `INSERT INTO attendance
      (employee_id, store_id, attendance_date, check_in_time, check_in_latitude, check_in_longitude,
       check_in_verification_status, check_in_device_info, check_in_ip, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      employeeId,
      storeId || null,
      attendanceDate,
      checkInTime,
      checkInLatitude === undefined ? null : checkInLatitude,
      checkInLongitude === undefined ? null : checkInLongitude,
      checkInVerificationStatus,
      checkInDeviceInfo || null,
      checkInIp || null,
      now,
      now,
    ],
    { returningId: true }
  );
  return findById(lastInsertRowid);
}

async function recordCheckOut(
  id,
  {
    checkOutTime,
    checkOutLatitude,
    checkOutLongitude,
    checkOutVerificationStatus,
    checkOutDeviceInfo,
    checkOutIp,
  }
) {
  await db.run(
    `UPDATE attendance SET
      check_out_time = ?, check_out_latitude = ?, check_out_longitude = ?,
      check_out_verification_status = ?, check_out_device_info = ?, check_out_ip = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      checkOutTime,
      checkOutLatitude === undefined ? null : checkOutLatitude,
      checkOutLongitude === undefined ? null : checkOutLongitude,
      checkOutVerificationStatus,
      checkOutDeviceInfo || null,
      checkOutIp || null,
      new Date().toISOString(),
      id,
    ]
  );
  return findById(id);
}

function historyForEmployee(employeeId, { from, to, limit } = {}) {
  let sql = 'SELECT * FROM attendance WHERE employee_id = ?';
  const params = [employeeId];
  if (from) {
    sql += ' AND attendance_date >= ?';
    params.push(from);
  }
  if (to) {
    sql += ' AND attendance_date <= ?';
    params.push(to);
  }
  sql += ' ORDER BY attendance_date DESC';
  if (limit) {
    sql += ' LIMIT ?';
    params.push(limit);
  }
  return db.all(sql, params);
}

const ADMIN_LIST_QUERY = `
  SELECT a.*, e.employee_code, e.first_name, e.last_name, e.display_name,
         s.store_code, s.store_name
  FROM attendance a
  JOIN employees e ON e.id = a.employee_id
  LEFT JOIN stores s ON s.id = a.store_id
  WHERE 1=1
`;

function adminList({ employeeId, employeeCode, storeId, date, month, from, to } = {}) {
  let sql = ADMIN_LIST_QUERY;
  const params = [];
  if (employeeId) {
    sql += ' AND a.employee_id = ?';
    params.push(employeeId);
  }
  if (employeeCode) {
    sql += ' AND e.employee_code = ?';
    params.push(employeeCode);
  }
  if (storeId) {
    sql += ' AND a.store_id = ?';
    params.push(storeId);
  }
  if (date) {
    sql += ' AND a.attendance_date = ?';
    params.push(date);
  }
  if (month) {
    sql += ' AND substr(a.attendance_date, 1, 7) = ?';
    params.push(month);
  }
  if (from) {
    sql += ' AND a.attendance_date >= ?';
    params.push(from);
  }
  if (to) {
    sql += ' AND a.attendance_date <= ?';
    params.push(to);
  }
  sql += ' ORDER BY a.attendance_date DESC, e.employee_code ASC';
  return db.all(sql, params);
}

function adminGetById(id) {
  return db.get(`${ADMIN_LIST_QUERY} AND a.id = ?`, [id]);
}

async function todaySummary(dateStr) {
  // COUNT(*) FILTER (WHERE ...) is supported by both SQLite (3.30+) and
  // PostgreSQL, so this one statement serves both drivers.
  const row = await db.get(
    `SELECT
       COUNT(*) FILTER (WHERE check_in_time IS NOT NULL AND check_out_time IS NULL) AS checked_in,
       COUNT(*) FILTER (WHERE check_out_time IS NOT NULL) AS checked_out
     FROM attendance WHERE attendance_date = ?`,
    [dateStr]
  );
  // Postgres returns COUNT as a string; normalise to numbers for callers.
  return { checked_in: Number(row.checked_in), checked_out: Number(row.checked_out) };
}

async function correctField(id, column, newValue) {
  const allowed = new Set([
    'check_in_time',
    'check_out_time',
    'check_in_verification_status',
    'check_out_verification_status',
    'attendance_date',
  ]);
  if (!allowed.has(column)) {
    throw new Error(`Field "${column}" is not correctable`);
  }
  await db.run(`UPDATE attendance SET ${column} = ?, updated_at = ? WHERE id = ?`, [
    newValue,
    new Date().toISOString(),
    id,
  ]);
  return findById(id);
}

module.exports = {
  findById,
  findByEmployeeAndDate,
  createCheckIn,
  recordCheckOut,
  historyForEmployee,
  adminList,
  adminGetById,
  todaySummary,
  correctField,
};
