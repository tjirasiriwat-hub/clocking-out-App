/**
 * Authentication middleware.
 *
 * req.employee is re-read from the database on every request rather than
 * trusted from the session payload. That way a deactivated account, a
 * role change, or a store reassignment takes effect immediately instead
 * of persisting until the user's session expires.
 */
const Employee = require('../models/Employee');
const { AppError, CODES } = require('../utils/AppError');
const { asyncHandler } = require('../utils/asyncHandler');

const requireAuth = asyncHandler(async (req, res, next) => {
  const employeeId = req.session && req.session.employeeId;
  if (!employeeId) {
    return next(new AppError(CODES.NOT_AUTHENTICATED, 'Authentication required.', 401));
  }

  const employee = await Employee.findById(employeeId);
  if (!employee) {
    req.session.destroy(() => {});
    return next(new AppError(CODES.NOT_AUTHENTICATED, 'Authentication required.', 401));
  }

  if (!employee.active) {
    return next(new AppError(CODES.ACCOUNT_INACTIVE, 'Your employee account is inactive.', 403));
  }

  req.employee = employee;
  next();
});

/** Attaches req.employee when logged in, but never rejects. */
const optionalAuth = asyncHandler(async (req, res, next) => {
  const employeeId = req.session && req.session.employeeId;
  if (employeeId) {
    const employee = await Employee.findById(employeeId);
    if (employee && employee.active) req.employee = employee;
  }
  next();
});

module.exports = { requireAuth, optionalAuth };
