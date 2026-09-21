/**
 * Store information for the logged-in employee.
 * Only the employee's own assigned store is exposed, and only the fields
 * the attendance UI needs (coordinates are needed client-side to show
 * distance feedback before submitting).
 */
const express = require('express');
const Store = require('../models/Store');
const { requireAuth } = require('../middleware/auth');
const { isGpsRequiredForStore } = require('../services/locationService');
const { AppError, CODES } = require('../utils/AppError');

const router = express.Router();
router.use(requireAuth);

/** GET /api/stores/mine */
router.get('/mine', async (req, res, next) => {
  try {
    if (!req.employee.store_id) {
      throw new AppError(CODES.NO_STORE_ASSIGNED, 'No store is assigned to this account.', 409);
    }
    const store = await Store.findById(req.employee.store_id);
    if (!store) {
      throw new AppError(CODES.NO_STORE_ASSIGNED, 'No store is assigned to this account.', 409);
    }
    res.json({
      store: {
        storeCode: store.store_code,
        storeName: store.store_name,
        latitude: store.latitude,
        longitude: store.longitude,
        allowedRadiusMeters: store.allowed_radius_meters,
        gpsRequired: isGpsRequiredForStore(store),
        active: !!store.active,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
