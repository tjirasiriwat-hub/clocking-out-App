const rateLimit = require('express-rate-limit');
const config = require('../config');
const { CODES } = require('../utils/AppError');

function jsonLimitHandler(req, res) {
  res.status(429).json({
    error: { code: CODES.RATE_LIMITED, message: 'Too many attempts. Please try again later.' },
  });
}

/** Brute-force protection on credential submission. */
const loginLimiter = rateLimit({
  windowMs: config.rateLimit.loginWindowMs,
  max: config.rateLimit.loginMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonLimitHandler,
  // Count per username+IP so one employee's failures don't lock out a
  // whole store sharing a NAT'd connection.
  keyGenerator: (req) => {
    const username = (req.body && req.body.username) || '';
    return `${req.ip}:${String(username).toLowerCase()}`;
  },
});

/** Guards the write-heavy attendance endpoints against runaway retries. */
const attendanceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonLimitHandler,
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonLimitHandler,
});

module.exports = { loginLimiter, attendanceLimiter, apiLimiter };
