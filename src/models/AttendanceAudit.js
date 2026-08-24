const { getDb } = require('../db/connection');

function create({ attendanceId, adminId, fieldChanged, oldValue, newValue, reason }) {
  const info = getDb()
    .prepare(
      `INSERT INTO attendance_audit
        (attendance_id, admin_id, field_changed, old_value, new_value, reason, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      attendanceId,
      adminId,
      fieldChanged,
      oldValue === undefined || oldValue === null ? null : String(oldValue),
      newValue === undefined || newValue === null ? null : String(newValue),
      reason,
      new Date().toISOString()
    );
  return getDb().prepare('SELECT * FROM attendance_audit WHERE id = ?').get(info.lastInsertRowid);
}

function listForAttendance(attendanceId) {
  return getDb()
    .prepare(
      `SELECT aa.*, e.employee_code AS admin_code, e.display_name AS admin_name
       FROM attendance_audit aa
       JOIN employees e ON e.id = aa.admin_id
       WHERE aa.attendance_id = ?
       ORDER BY aa.changed_at DESC`
    )
    .all(attendanceId);
}

module.exports = { create, listForAttendance };
