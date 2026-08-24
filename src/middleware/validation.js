/**
 * Input validation helpers built on express-validator.
 * Every route that accepts user input runs a validation chain followed by
 * handleValidation, so malformed input is rejected before it reaches a
 * service. All SQL uses bound parameters, so this layer is about data
 * integrity and clear errors rather than injection defence alone.
 */
const { validationResult, body, query, param } = require('express-validator');
const { AppError, CODES } = require('../utils/AppError');

function handleValidation(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const details = result.array().map((e) => ({ field: e.path, message: e.msg }));
    return next(new AppError(CODES.VALIDATION_ERROR, 'Invalid input.', 400, details));
  }
  next();
}

const loginRules = [
  body('username').isString().trim().notEmpty().isLength({ max: 64 }),
  body('password').isString().notEmpty().isLength({ max: 200 }),
];

// Coordinates are optional at the transport layer; locationService decides
// whether their absence is acceptable for the employee's store.
const attendanceRules = [
  body('latitude').optional({ values: 'falsy' }).isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').optional({ values: 'falsy' }).isFloat({ min: -180, max: 180 }).toFloat(),
];

const employeeCreateRules = [
  body('employeeCode').isString().trim().notEmpty().isLength({ max: 32 }).matches(/^[A-Za-z0-9_-]+$/),
  body('firstName').isString().trim().notEmpty().isLength({ max: 100 }),
  body('lastName').isString().trim().notEmpty().isLength({ max: 100 }),
  body('displayName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('username').isString().trim().notEmpty().isLength({ min: 3, max: 64 }).matches(/^[A-Za-z0-9._-]+$/),
  body('password').isString().isLength({ min: 8, max: 200 }),
  body('storeId').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
  body('role').optional().isIn(['employee', 'admin', 'owner']),
  body('active').optional().isBoolean().toBoolean(),
];

const employeeUpdateRules = [
  param('id').isInt({ min: 1 }).toInt(),
  body('firstName').optional().isString().trim().notEmpty().isLength({ max: 100 }),
  body('lastName').optional().isString().trim().notEmpty().isLength({ max: 100 }),
  body('displayName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('username').optional().isString().trim().isLength({ min: 3, max: 64 }).matches(/^[A-Za-z0-9._-]+$/),
  body('storeId').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
  body('role').optional().isIn(['employee', 'admin', 'owner']),
  body('active').optional().isBoolean().toBoolean(),
];

const storeRules = [
  body('storeCode').isString().trim().notEmpty().isLength({ max: 32 }).matches(/^[A-Za-z0-9_-]+$/),
  body('storeName').isString().trim().notEmpty().isLength({ max: 200 }),
  body('latitude').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).toFloat(),
  body('allowedRadiusMeters').optional().isInt({ min: 10, max: 100000 }).toInt(),
  body('gpsRequired').optional().isBoolean().toBoolean(),
  body('active').optional().isBoolean().toBoolean(),
];

const storeUpdateRules = [
  param('id').isInt({ min: 1 }).toInt(),
  body('storeCode').optional().isString().trim().notEmpty().isLength({ max: 32 }).matches(/^[A-Za-z0-9_-]+$/),
  body('storeName').optional().isString().trim().notEmpty().isLength({ max: 200 }),
  body('latitude').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).toFloat(),
  body('allowedRadiusMeters').optional().isInt({ min: 10, max: 100000 }).toInt(),
  body('gpsRequired').optional().isBoolean().toBoolean(),
  body('active').optional().isBoolean().toBoolean(),
];

const historyQueryRules = [
  query('month').optional().matches(/^\d{4}-\d{2}$/),
  query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
];

const adminAttendanceQueryRules = [
  query('employeeId').optional().isInt({ min: 1 }).toInt(),
  query('employeeCode').optional().isString().trim().isLength({ max: 32 }),
  query('storeId').optional().isInt({ min: 1 }).toInt(),
  query('date').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('month').optional().matches(/^\d{4}-\d{2}$/),
  query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
];

// Admin corrections must always carry a reason — it is written to the audit trail.
const attendanceCorrectionRules = [
  param('id').isInt({ min: 1 }).toInt(),
  body('reason').isString().trim().notEmpty().isLength({ min: 3, max: 500 }),
  body('checkInTime').optional({ values: 'null' }).isISO8601(),
  body('checkOutTime').optional({ values: 'null' }).isISO8601(),
  body('checkInVerificationStatus')
    .optional({ values: 'null' })
    .isIn(['passed', 'failed', 'manual_unverified', 'error']),
  body('checkOutVerificationStatus')
    .optional({ values: 'null' })
    .isIn(['passed', 'failed', 'manual_unverified', 'error']),
];

const passwordResetRules = [
  param('id').isInt({ min: 1 }).toInt(),
  body('password').isString().isLength({ min: 8, max: 200 }),
];

const changePasswordRules = [
  body('currentPassword').isString().notEmpty(),
  body('newPassword').isString().isLength({ min: 8, max: 200 }),
];

module.exports = {
  handleValidation,
  loginRules,
  attendanceRules,
  employeeCreateRules,
  employeeUpdateRules,
  storeRules,
  storeUpdateRules,
  historyQueryRules,
  adminAttendanceQueryRules,
  attendanceCorrectionRules,
  passwordResetRules,
  changePasswordRules,
};
