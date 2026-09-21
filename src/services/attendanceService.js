/**
 * Attendance business logic — the final authority for all attendance rules.
 *
 * Invariants enforced here (never in the browser):
 *   * employeeId always comes from the authenticated session, never a request body.
 *   * attendance_date and every timestamp are generated server-side.
 *   * No double check-in, no check-out before check-in, no double check-out.
 *   * The DB additionally enforces UNIQUE(employee_id, attendance_date).
 */
const Attendance = require('../models/Attendance');
const Store = require('../models/Store');
const { AppError, CODES } = require('../utils/AppError');
const time = require('../utils/time');
const locationService = require('./locationService');
const { verifyAttendancePhoto } = require('./photoVerificationService');

/** Resolves and validates the store an employee may clock in at. */
async function resolveStore(employee) {
  if (!employee.store_id) {
    throw new AppError(CODES.NO_STORE_ASSIGNED, 'No store is assigned to this account.', 409);
  }
  const store = await Store.findById(employee.store_id);
  if (!store) {
    throw new AppError(CODES.NO_STORE_ASSIGNED, 'No store is assigned to this account.', 409);
  }
  if (!store.active) {
    throw new AppError(CODES.STORE_INACTIVE, 'This store is not active.', 409);
  }
  return store;
}

function assertActive(employee) {
  if (!employee.active) {
    throw new AppError(CODES.ACCOUNT_INACTIVE, 'Your employee account is inactive.', 403);
  }
}

/** Shapes an attendance row for client consumption, with formatted times. */
function presentAttendance(row, { store } = {}) {
  if (!row) return null;
  const duration = time.workedDuration(row.check_in_time, row.check_out_time);
  return {
    id: row.id,
    attendanceDate: row.attendance_date,
    attendanceDateDisplay: row.attendance_date
      ? row.attendance_date.split('-').reverse().join('/')
      : null,
    checkInTime: row.check_in_time,
    checkOutTime: row.check_out_time,
    checkInTimeDisplay: time.formatTime(row.check_in_time),
    checkOutTimeDisplay: time.formatTime(row.check_out_time),
    checkInDateTimeDisplay: time.formatDateTime(row.check_in_time),
    checkOutDateTimeDisplay: time.formatDateTime(row.check_out_time),
    checkInVerificationStatus: row.check_in_verification_status,
    checkOutVerificationStatus: row.check_out_verification_status,
    workedMinutes: duration ? duration.totalMinutes : null,
    workedDisplay: duration ? duration.display : null,
    storeCode: row.store_code || (store ? store.store_code : undefined),
    storeName: row.store_name || (store ? store.store_name : undefined),
    status: row.check_out_time ? 'checked_out' : row.check_in_time ? 'checked_in' : 'not_checked_in',
  };
}

/** Today's record plus derived status for the dashboard. */
async function getTodayStatus(employee) {
  const today = time.businessDate();
  const row = await Attendance.findByEmployeeAndDate(employee.id, today);
  const store = employee.store_id ? await Store.findById(employee.store_id) : null;
  return {
    date: today,
    dateDisplay: today.split('-').reverse().join('/'),
    status: row ? (row.check_out_time ? 'checked_out' : 'checked_in') : 'not_checked_in',
    attendance: presentAttendance(row, { store }),
    store: store
      ? {
          storeCode: store.store_code,
          storeName: store.store_name,
          gpsRequired: locationService.isGpsRequiredForStore(store),
          allowedRadiusMeters: store.allowed_radius_meters,
        }
      : null,
  };
}

/**
 * Records a check-in.
 * @param employee   The authenticated employee (source of truth for identity).
 * @param photoBuffer Temporary in-memory image; discarded during verification.
 */
async function checkIn(employee, { photoBuffer, latitude, longitude, deviceInfo, ip }) {
  assertActive(employee);
  const store = await resolveStore(employee);

  const today = time.businessDate();
  const existing = await Attendance.findByEmployeeAndDate(employee.id, today);
  if (existing && existing.check_in_time) {
    throw new AppError(CODES.ALREADY_CHECKED_IN, 'You have already checked in today.', 409);
  }

  const location = locationService.verifyLocation({ store, latitude, longitude });

  if (!photoBuffer || photoBuffer.length === 0) {
    throw new AppError(CODES.PHOTO_REQUIRED, 'An attendance photo is required.', 400);
  }

  // Official timestamp: generated here, on the server, after all checks pass.
  const checkInTime = time.now().toISOString();

  const verification = await verifyAttendancePhoto(photoBuffer, {
    action: 'check_in',
    storeCode: store.store_code,
    employeeCode: employee.employee_code,
  });
  // photoBuffer is now zeroed and must not be referenced again.

  if (verification.verificationStatus === 'failed') {
    throw new AppError(CODES.PHOTO_VERIFICATION_FAILED, 'Unable to verify attendance photo.', 422, {
      personDetected: verification.personDetected,
      storefrontDetected: verification.storefrontDetected,
    });
  }

  const row = await Attendance.createCheckIn({
    employeeId: employee.id,
    storeId: store.id,
    attendanceDate: today,
    checkInTime,
    checkInLatitude: latitude,
    checkInLongitude: longitude,
    checkInVerificationStatus: verification.verificationStatus,
    checkInDeviceInfo: deviceInfo,
    checkInIp: ip,
  });

  return {
    action: 'check_in',
    attendance: presentAttendance(row, { store }),
    officialTime: checkInTime,
    officialTimeDisplay: time.formatDateTime(checkInTime),
    location,
    verification: {
      status: verification.verificationStatus,
      provider: verification.provider,
      reason: verification.reason,
    },
  };
}

async function checkOut(employee, { photoBuffer, latitude, longitude, deviceInfo, ip }) {
  assertActive(employee);
  const store = await resolveStore(employee);

  const today = time.businessDate();
  const existing = await Attendance.findByEmployeeAndDate(employee.id, today);

  if (!existing || !existing.check_in_time) {
    throw new AppError(CODES.NOT_CHECKED_IN, 'You must check in before checking out.', 409);
  }
  if (existing.check_out_time) {
    throw new AppError(CODES.ALREADY_CHECKED_OUT, 'You have already checked out.', 409);
  }

  const location = locationService.verifyLocation({ store, latitude, longitude });

  if (!photoBuffer || photoBuffer.length === 0) {
    throw new AppError(CODES.PHOTO_REQUIRED, 'An attendance photo is required.', 400);
  }

  const checkOutTime = time.now().toISOString();

  const verification = await verifyAttendancePhoto(photoBuffer, {
    action: 'check_out',
    storeCode: store.store_code,
    employeeCode: employee.employee_code,
  });

  if (verification.verificationStatus === 'failed') {
    throw new AppError(CODES.PHOTO_VERIFICATION_FAILED, 'Unable to verify attendance photo.', 422, {
      personDetected: verification.personDetected,
      storefrontDetected: verification.storefrontDetected,
    });
  }

  const row = await Attendance.recordCheckOut(existing.id, {
    checkOutTime,
    checkOutLatitude: latitude,
    checkOutLongitude: longitude,
    checkOutVerificationStatus: verification.verificationStatus,
    checkOutDeviceInfo: deviceInfo,
    checkOutIp: ip,
  });

  return {
    action: 'check_out',
    attendance: presentAttendance(row, { store }),
    officialTime: checkOutTime,
    officialTimeDisplay: time.formatDateTime(checkOutTime),
    location,
    verification: {
      status: verification.verificationStatus,
      provider: verification.provider,
      reason: verification.reason,
    },
  };
}

/** History is always scoped to the authenticated employee's own id. */
async function getHistory(employee, { month, from, to, limit = 200 } = {}) {
  let range = { from, to };
  if (month) {
    range = time.monthRange(month);
  }
  const rows = await Attendance.historyForEmployee(employee.id, { ...range, limit });
  const records = rows.map((r) => presentAttendance(r));
  const totalMinutes = records.reduce((sum, r) => sum + (r.workedMinutes || 0), 0);
  return {
    records,
    summary: {
      days: records.length,
      completedDays: records.filter((r) => r.checkOutTime).length,
      totalMinutes,
      totalDisplay: `${Math.floor(totalMinutes / 60)}h ${String(totalMinutes % 60).padStart(2, '0')}m`,
    },
  };
}

module.exports = {
  getTodayStatus,
  checkIn,
  checkOut,
  getHistory,
  presentAttendance,
  resolveStore,
};
