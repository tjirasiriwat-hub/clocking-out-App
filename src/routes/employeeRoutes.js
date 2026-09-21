/**
 * Employee self-service. Deliberately has no :id parameter — an employee
 * can only ever address their own record, so there is no identifier for a
 * caller to tamper with.
 */
const express = require('express');
const authService = require('../services/authService');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler } = require('../utils/asyncHandler');

const router = express.Router();
router.use(requireAuth);

/** GET /api/employees/me */
router.get(
  '/me',
  asyncHandler(async (req, res) => {
    res.json({ employee: await authService.presentEmployee(req.employee) });
  })
);

module.exports = router;
