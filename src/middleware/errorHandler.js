/**
 * Global error handling.
 *
 * Only AppError instances are surfaced to clients. Anything else (a SQL
 * failure, a TypeError) is logged server-side and returned as a generic
 * INTERNAL_ERROR, so database structure and stack traces never leak.
 */
const { AppError, CODES } = require('../utils/AppError');

function notFoundHandler(req, res, next) {
  next(new AppError(CODES.NOT_FOUND, 'Resource not found.', 404));
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  // SQLite constraint violations map to friendly duplicate errors.
  if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
    const message = String(err.message || '');
    let code = CODES.VALIDATION_ERROR;
    if (message.includes('employees.employee_code')) code = CODES.DUPLICATE_EMPLOYEE_CODE;
    else if (message.includes('employees.username')) code = CODES.DUPLICATE_USERNAME;
    else if (message.includes('stores.store_code')) code = CODES.DUPLICATE_STORE_CODE;
    else if (message.includes('attendance.employee_id')) code = CODES.ALREADY_CHECKED_IN;
    return res.status(409).json({ error: { code, message: 'This record conflicts with an existing one.' } });
  }

  console.error('[error]', err && err.stack ? err.stack : err);
  res.status(500).json({
    error: { code: CODES.INTERNAL_ERROR, message: 'An unexpected error occurred. Please try again.' },
  });
}

module.exports = { notFoundHandler, errorHandler };
