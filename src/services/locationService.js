/**
 * GPS verification against a store's configured geofence.
 *
 * Enforcement is layered: the global default (config.gps.enforceByDefault)
 * can be overridden per store via stores.gps_required, so an admin can
 * disable the requirement for a location without redeploying.
 */
const config = require('../config');
const { AppError, CODES } = require('../utils/AppError');

const EARTH_RADIUS_METERS = 6371000;

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in metres between two lat/lng points. */
function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

function isGpsRequiredForStore(store) {
  if (!store) return false;
  if (store.gps_required === 0) return false;
  if (store.gps_required === 1) return true;
  return config.gps.enforceByDefault;
}

/**
 * Validates the submitted coordinates against the store geofence.
 * Throws AppError when attendance must be blocked; otherwise returns a
 * summary describing what was (or was not) verified.
 */
function verifyLocation({ store, latitude, longitude }) {
  const required = isGpsRequiredForStore(store);

  const hasCoords =
    latitude !== undefined &&
    longitude !== undefined &&
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude));

  if (!required) {
    return {
      required: false,
      verified: false,
      status: 'not_required',
      distanceMeters: hasCoords && store && store.latitude !== null
        ? Math.round(haversineDistanceMeters(Number(latitude), Number(longitude), store.latitude, store.longitude))
        : null,
    };
  }

  // Never silently accept attendance when location was refused or unavailable.
  if (!hasCoords) {
    throw new AppError(CODES.LOCATION_REQUIRED, 'Location permission is required.', 400);
  }

  if (store.latitude === null || store.longitude === null) {
    throw new AppError(
      CODES.STORE_LOCATION_NOT_SET,
      'This store has no coordinates configured. Contact an administrator.',
      409
    );
  }

  const distanceMeters = haversineDistanceMeters(
    Number(latitude),
    Number(longitude),
    store.latitude,
    store.longitude
  );
  const allowed = store.allowed_radius_meters || 100;

  if (distanceMeters > allowed) {
    throw new AppError(CODES.OUTSIDE_ALLOWED_AREA, 'You are outside the allowed attendance area.', 403, {
      distanceMeters: Math.round(distanceMeters),
      allowedRadiusMeters: allowed,
    });
  }

  return {
    required: true,
    verified: true,
    status: 'verified',
    distanceMeters: Math.round(distanceMeters),
    allowedRadiusMeters: allowed,
  };
}

module.exports = { haversineDistanceMeters, verifyLocation, isGpsRequiredForStore };
