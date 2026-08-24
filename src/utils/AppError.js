/**
 * Application error carrying a stable machine-readable `code`.
 *
 * The API returns { error: { code, message } }. The code is the contract:
 * the bilingual frontend looks it up in its own TH/EN dictionary, so the
 * UI language never depends on server-rendered text. `message` is an
 * English fallback for logs and non-browser API consumers.
 *
 * Internal/database errors are never converted to AppError — the global
 * handler turns those into a generic INTERNAL_ERROR so implementation
 * details are never exposed to clients.
 */
class AppError extends Error {
  constructor(code, message, status = 400, details) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.expose = true;
  }
}

// Canonical error codes. Keep in sync with the frontend i18n dictionaries
// (public/js/i18n.js -> errors.*).
const CODES = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_INACTIVE: 'ACCOUNT_INACTIVE',
  NOT_AUTHENTICATED: 'NOT_AUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  ALREADY_CHECKED_IN: 'ALREADY_CHECKED_IN',
  NOT_CHECKED_IN: 'NOT_CHECKED_IN',
  ALREADY_CHECKED_OUT: 'ALREADY_CHECKED_OUT',
  NO_STORE_ASSIGNED: 'NO_STORE_ASSIGNED',
  STORE_INACTIVE: 'STORE_INACTIVE',
  LOCATION_REQUIRED: 'LOCATION_REQUIRED',
  OUTSIDE_ALLOWED_AREA: 'OUTSIDE_ALLOWED_AREA',
  STORE_LOCATION_NOT_SET: 'STORE_LOCATION_NOT_SET',
  PHOTO_REQUIRED: 'PHOTO_REQUIRED',
  PHOTO_VERIFICATION_FAILED: 'PHOTO_VERIFICATION_FAILED',
  PHOTO_TOO_LARGE: 'PHOTO_TOO_LARGE',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  DUPLICATE_EMPLOYEE_CODE: 'DUPLICATE_EMPLOYEE_CODE',
  DUPLICATE_USERNAME: 'DUPLICATE_USERNAME',
  DUPLICATE_STORE_CODE: 'DUPLICATE_STORE_CODE',
  REASON_REQUIRED: 'REASON_REQUIRED',
  OWNER_ONLY: 'OWNER_ONLY',
  OWNER_PROTECTED: 'OWNER_PROTECTED',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_CSRF: 'INVALID_CSRF',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
};

module.exports = { AppError, CODES };
