/**
 * CSRF protection using the double-submit cookie pattern.
 *
 * Session cookies are SameSite=Lax, which already blocks most cross-site
 * POSTs, but this adds defence in depth: every state-changing request
 * must echo a token that the attacker's origin cannot read.
 *
 * The token is bound to the session id, so a token minted for one session
 * cannot be replayed against another.
 */
const { doubleCsrf } = require('csrf-csrf');
const config = require('../config');
const { AppError, CODES } = require('../utils/AppError');

const { generateToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => config.csrf.secret,
  getSessionIdentifier: (req) => (req.session && req.session.id) || '',
  cookieName: config.session.secureCookies ? '__Host-attendance.csrf' : 'attendance.csrf',
  cookieOptions: {
    sameSite: 'lax',
    path: '/',
    secure: config.session.secureCookies,
    httpOnly: true,
  },
  size: 32,
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS'],
  getTokenFromRequest: (req) => req.headers['x-csrf-token'] || (req.body && req.body._csrf),
});

/**
 * Issues a token for the current session.
 *
 * The token is bound to the session id, and express-session runs with
 * saveUninitialized:false — so an anonymous visitor would otherwise get a
 * fresh, unpersisted id on every request and the token would never
 * validate. Marking the session here forces it to be saved and its cookie
 * sent, giving the token a stable identity to bind to.
 *
 * Note that logging in regenerates the session id (session-fixation
 * defence), which invalidates any token minted beforehand. Clients must
 * re-fetch this endpoint after login; the frontend api helper does so
 * automatically on an INVALID_CSRF response.
 */
function csrfTokenHandler(req, res) {
  req.session.csrfInitialized = true;
  req.session.save((err) => {
    if (err) return res.status(500).json({ error: { code: CODES.INTERNAL_ERROR, message: 'Session error.' } });
    // overwrite=true: always mint a token bound to the *current* session
    // id. Reusing the existing cookie would throw whenever the session was
    // regenerated (i.e. right after login), which is exactly when a client
    // needs a fresh token most.
    res.json({ csrfToken: generateToken(req, res, true) });
  });
}

/** Translates the library's error into our standard API error shape. */
function csrfErrorHandler(err, req, res, next) {
  if (err && err.code === 'EBADCSRFTOKEN') {
    return next(new AppError(CODES.INVALID_CSRF, 'Invalid or missing security token.', 403));
  }
  next(err);
}

module.exports = { doubleCsrfProtection, csrfTokenHandler, csrfErrorHandler, generateToken };
