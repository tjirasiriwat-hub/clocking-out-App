const db = require('../db/connection');

async function create({ attendanceId, adminId, fieldChanged, oldValue, newValue, reason }) {
  const { lastInsertRowid } = await db.run(
    `INSERT INTO attendance_audit
      (attendance_id, admin_id, field_changed, old_value, new_value, reason, changed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      attendanceId,
      adminId,
      fieldChanged,
      oldValue === undefined || oldValue === null ? null : String(oldValue),
      newValue === undefined || newValue === null ? null : String(newValue),
      reason,
      new Date().toISOString(),
    ],
    { returningId: true }
  );
  return db.get('SELECT * FROM attendance_audit WHERE id = ?', [lastInsertRowid]);
}

function listForAttendance(attendanceId) {
  return db.all(
    `SELECT aa.*, e.employee_code AS admin_code, e.display_name AS admin_name
     FROM attendance_audit aa
     JOIN employees e ON e.id = aa.admin_id
     WHERE aa.attendance_id = ?
     ORDER BY aa.changed_at DESC`,
    [attendanceId]
  );
}

module.exports = { create, listForAttendance };
