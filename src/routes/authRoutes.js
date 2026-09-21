const express = require('express');
const authService = require('../services/authService');
const { requireAuth } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { loginRules, changePasswordRules, handleValidation } = require('../middleware/validation');
const { asyncHandler } = require('../utils/asyncHandler');

const router = express.Router();

/** POST /api/auth/login */
router.post('/login', loginLimiter, loginRules, handleValidation, async (req, res, next) => {
  try {
    const { username, password } = req.body;
    const employee = await authService.authenticate(username, password);
    // Resolved before regenerate() so the session callbacks stay synchronous.
    const presented = await authService.presentEmployee(employee);

    // Prevent session fixation: issue a brand-new session id on login.
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.employeeId = employee.id;
      req.session.role = employee.role;
      req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        res.json({ employee: presented });
      });
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/auth/logout */
router.post('/logout', (req, res, next) => {
  if (!req.session) return res.json({ ok: true });
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie(req.app.get('sessionCookieName'));
    res.json({ ok: true });
  });
});

/** GET /api/auth/me */
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ employee: await authService.presentEmployee(req.employee) });
  })
);

/** POST /api/auth/change-password */
router.post('/change-password', requireAuth, changePasswordRules, handleValidation, async (req, res, next) => {
  try {
    await authService.changeOwnPassword(req.employee, req.body.currentPassword, req.body.newPassword);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
