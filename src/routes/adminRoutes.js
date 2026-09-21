/**
 * Admin API. requireAuth + requireAdmin are applied to the whole router,
 * so authorization is enforced on the server for every path here.
 */
const express = require('express');
const Employee = require('../models/Employee');
const Store = require('../models/Store');
const Attendance = require('../models/Attendance');
const AttendanceAudit = require('../models/AttendanceAudit');
const authService = require('../services/authService');
const attendanceService = require('../services/attendanceService');
const time = require('../utils/time');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin, assertCanManage } = require('../middleware/adminAuth');
const { AppError, CODES } = require('../utils/AppError');
const {
  employeeCreateRules,
  employeeUpdateRules,
  storeRules,
  storeUpdateRules,
  adminAttendanceQueryRules,
  attendanceCorrectionRules,
  passwordResetRules,
  handleValidation,
} = require('../middleware/validation');

const router = express.Router();
router.use(requireAuth, requireAdmin);

/* ---------------------------------- Employees --------------------------------- */

router.get('/employees', async (req, res, next) => {
  try {
    const employees = await Employee.list({
      storeId: req.query.storeId ? Number(req.query.storeId) : undefined,
      search: req.query.search,
    });
    res.json({ employees: await Promise.all(employees.map((e) => authService.presentEmployee(e))) });
  } catch (err) {
    next(err);
  }
});

router.post('/employees', employeeCreateRules, handleValidation, async (req, res, next) => {
  try {
    assertCanManage(req.employee, null, { newRole: req.body.role });
    const passwordHash = await authService.hashPassword(req.body.password);
    const employee = await Employee.create({ ...req.body, passwordHash });
    res.status(201).json({ employee: await authService.presentEmployee(employee) });
  } catch (err) {
    next(err);
  }
});

router.get('/employees/:id', async (req, res, next) => {
  try {
    const employee = await Employee.findById(Number(req.params.id));
    if (!employee) throw new AppError(CODES.NOT_FOUND, 'Employee not found.', 404);
    res.json({ employee: await authService.presentEmployee(employee) });
  } catch (err) {
    next(err);
  }
});

router.put('/employees/:id', employeeUpdateRules, handleValidation, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await Employee.findById(id);
    if (!existing) throw new AppError(CODES.NOT_FOUND, 'Employee not found.', 404);

    // An admin may not modify an owner, nor promote anyone to owner.
    assertCanManage(req.employee, existing, { newRole: req.body.role });

    // Guard against an admin removing their own management rights or locking
    // themselves out, which could leave the system with no administrator.
    if (id === req.employee.id) {
      if (req.body.role && req.body.role !== req.employee.role) {
        throw new AppError(CODES.FORBIDDEN, 'You cannot change your own role.', 403);
      }
      if (req.body.active === false) {
        throw new AppError(CODES.FORBIDDEN, 'You cannot deactivate your own account.', 403);
      }
    }

    const employee = await Employee.update(id, req.body);
    res.json({ employee: await authService.presentEmployee(employee) });
  } catch (err) {
    next(err);
  }
});

router.post('/employees/:id/reset-password', passwordResetRules, handleValidation, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const target = await Employee.findById(id);
    if (!target) throw new AppError(CODES.NOT_FOUND, 'Employee not found.', 404);
    assertCanManage(req.employee, target);
    const hash = await authService.hashPassword(req.body.password);
    await Employee.updatePassword(id, hash, { mustChangePassword: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/employees/:id/activate', async (req, res, next) => {
  try {
    const target = await Employee.findById(Number(req.params.id));
    if (!target) throw new AppError(CODES.NOT_FOUND, 'Employee not found.', 404);
    assertCanManage(req.employee, target);
    const employee = await Employee.setActive(target.id, true);
    res.json({ employee: await authService.presentEmployee(employee) });
  } catch (err) {
    next(err);
  }
});

router.post('/employees/:id/deactivate', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id === req.employee.id) {
      throw new AppError(CODES.FORBIDDEN, 'You cannot deactivate your own account.', 403);
    }
    const target = await Employee.findById(id);
    if (!target) throw new AppError(CODES.NOT_FOUND, 'Employee not found.', 404);
    assertCanManage(req.employee, target);
    const employee = await Employee.setActive(id, false);
    res.json({ employee: await authService.presentEmployee(employee) });
  } catch (err) {
    next(err);
  }
});

/* ----------------------------------- Stores ----------------------------------- */

router.get('/stores', async (req, res, next) => {
  try {
    res.json({ stores: await Store.list() });
  } catch (err) {
    next(err);
  }
});

router.post('/stores', storeRules, handleValidation, async (req, res, next) => {
  try {
    res.status(201).json({ store: await Store.create(req.body) });
  } catch (err) {
    next(err);
  }
});

router.put('/stores/:id', storeUpdateRules, handleValidation, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!(await Store.findById(id))) throw new AppError(CODES.NOT_FOUND, 'Store not found.', 404);
    res.json({ store: await Store.update(id, req.body) });
  } catch (err) {
    next(err);
  }
});

/* --------------------------------- Attendance --------------------------------- */

function presentAdminRow(row) {
  const base = attendanceService.presentAttendance(row);
  return {
    ...base,
    employeeId: row.employee_id,
    employeeCode: row.employee_code,
    employeeName: row.display_name || `${row.first_name} ${row.last_name}`,
    storeCode: row.store_code,
    storeName: row.store_name,
  };
}

router.get('/attendance', adminAttendanceQueryRules, handleValidation, async (req, res, next) => {
  try {
    const rows = await Attendance.adminList(req.query);
    res.json({ records: rows.map(presentAdminRow) });
  } catch (err) {
    next(err);
  }
});

router.get('/attendance/:id/audit', async (req, res, next) => {
  try {
    res.json({ audit: await AttendanceAudit.listForAttendance(Number(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/admin/attendance/:id — corrects a record.
 * Every changed field is written to attendance_audit with the admin's id
 * and a mandatory reason, so the original value is never silently lost.
 */
router.put('/attendance/:id', attendanceCorrectionRules, handleValidation, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await Attendance.findById(id);
    if (!existing) throw new AppError(CODES.NOT_FOUND, 'Attendance record not found.', 404);

    const { reason } = req.body;
    const fieldMap = {
      checkInTime: 'check_in_time',
      checkOutTime: 'check_out_time',
      checkInVerificationStatus: 'check_in_verification_status',
      checkOutVerificationStatus: 'check_out_verification_status',
    };

    const changes = [];
    for (const [bodyKey, column] of Object.entries(fieldMap)) {
      if (!(bodyKey in req.body)) continue;
      const newValue = req.body[bodyKey] === null ? null : String(req.body[bodyKey]);
      const oldValue = existing[column];
      if (String(oldValue) === String(newValue)) continue;
      changes.push({ column, oldValue, newValue });
    }

    if (changes.length === 0) {
      return res.json({ record: presentAdminRow(await Attendance.adminGetById(id)), changes: 0 });
    }

    // A correction that would invert the shift is rejected outright.
    const resulting = { ...existing };
    for (const c of changes) resulting[c.column] = c.newValue;
    if (
      resulting.check_in_time &&
      resulting.check_out_time &&
      new Date(resulting.check_out_time).getTime() < new Date(resulting.check_in_time).getTime()
    ) {
      throw new AppError(CODES.VALIDATION_ERROR, 'Check-out cannot be earlier than check-in.', 400);
    }

    for (const c of changes) {
      await Attendance.correctField(id, c.column, c.newValue);
      await AttendanceAudit.create({
        attendanceId: id,
        adminId: req.employee.id,
        fieldChanged: c.column,
        oldValue: c.oldValue,
        newValue: c.newValue,
        reason,
      });
    }

    res.json({ record: presentAdminRow(await Attendance.adminGetById(id)), changes: changes.length });
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------- Dashboard --------------------------------- */

router.get('/dashboard', async (req, res, next) => {
  try {
    const today = time.businessDate();
    // Only rank-and-file staff are expected to clock in, so admin/owner
    // accounts are excluded from the "employees today" denominator.
    const employees = (await Employee.list({ active: true })).filter((e) => e.role === 'employee');
    const rows = await Attendance.adminList({ date: today });

    const checkedIn = rows.filter((r) => r.check_in_time && !r.check_out_time).length;
    const checkedOut = rows.filter((r) => r.check_out_time).length;
    const withRecord = new Set(rows.map((r) => r.employee_id));
    const notCheckedIn = employees.filter((e) => !withRecord.has(e.id)).length;

    res.json({
      date: today,
      dateDisplay: today.split('-').reverse().join('/'),
      totals: {
        employeesToday: employees.length,
        checkedIn,
        checkedOut,
        notCheckedIn,
      },
      records: rows.map(presentAdminRow),
    });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------ Export ---------------------------------- */

/** Escapes a value for CSV, neutralising spreadsheet formula injection. */
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

router.get('/reports/export', adminAttendanceQueryRules, handleValidation, async (req, res, next) => {
  try {
    const rows = (await Attendance.adminList(req.query)).map(presentAdminRow);
    const header = [
      'Employee Code',
      'Employee Name',
      'Store Code',
      'Store Name',
      'Date',
      'Check In',
      'Check Out',
      'Working Hours',
      'Check In Verification',
      'Check Out Verification',
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.employeeCode,
          r.employeeName,
          r.storeCode,
          r.storeName,
          r.attendanceDateDisplay,
          r.checkInTimeDisplay,
          r.checkOutTimeDisplay,
          r.workedDisplay,
          r.checkInVerificationStatus,
          r.checkOutVerificationStatus,
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const filename = `attendance-${time.businessDate()}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    // UTF-8 BOM so Excel renders Thai names correctly.
    res.send('﻿' + lines.join('\r\n'));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
