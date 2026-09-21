/**
 * Employee attendance API.
 *
 * Every handler derives identity from req.employee (the authenticated
 * session). No handler reads employee_id, a timestamp, or a date from the
 * request body — those are server-owned. Attempts to send them are ignored.
 */
const express = require('express');
const attendanceService = require('../services/attendanceService');
const { requireAuth } = require('../middleware/auth');
const { handlePhotoUpload } = require('../middleware/photoUpload');
const { attendanceLimiter } = require('../middleware/rateLimit');
const { attendanceRules, historyQueryRules, handleValidation } = require('../middleware/validation');

const router = express.Router();

router.use(requireAuth);

/** Truncated so an oversized header cannot bloat the row. */
function deviceInfo(req) {
  const ua = req.get('user-agent') || '';
  return ua.slice(0, 255);
}

/** GET /api/attendance/today */
router.get('/today', async (req, res, next) => {
  try {
    res.json(await attendanceService.getTodayStatus(req.employee));
  } catch (err) {
    next(err);
  }
});

/** POST /api/attendance/check-in — multipart/form-data with a live photo. */
router.post(
  '/check-in',
  attendanceLimiter,
  handlePhotoUpload,
  attendanceRules,
  handleValidation,
  async (req, res, next) => {
    try {
      const result = await attendanceService.checkIn(req.employee, {
        photoBuffer: req.file ? req.file.buffer : null,
        latitude: req.body.latitude,
        longitude: req.body.longitude,
        deviceInfo: deviceInfo(req),
        ip: req.ip,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    } finally {
      // Belt-and-braces: drop our reference to the upload buffer even on
      // an error path that never reached the verification service.
      if (req.file) req.file.buffer = null;
    }
  }
);

/** POST /api/attendance/check-out */
router.post(
  '/check-out',
  attendanceLimiter,
  handlePhotoUpload,
  attendanceRules,
  handleValidation,
  async (req, res, next) => {
    try {
      const result = await attendanceService.checkOut(req.employee, {
        photoBuffer: req.file ? req.file.buffer : null,
        latitude: req.body.latitude,
        longitude: req.body.longitude,
        deviceInfo: deviceInfo(req),
        ip: req.ip,
      });
      res.json(result);
    } catch (err) {
      next(err);
    } finally {
      if (req.file) req.file.buffer = null;
    }
  }
);

/** GET /api/attendance/history — always scoped to the caller's own records. */
router.get('/history', historyQueryRules, handleValidation, async (req, res, next) => {
  try {
    res.json(
      await attendanceService.getHistory(req.employee, {
        month: req.query.month,
        from: req.query.from,
        to: req.query.to,
      })
    );
  } catch (err) {
    next(err);
  }
});

module.exports = router;
