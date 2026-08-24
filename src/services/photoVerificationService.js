/**
 * Attendance photo verification.
 *
 * PRIVACY CONTRACT — read before changing anything in this file:
 *   * The image buffer exists only in memory, only for the duration of
 *     verifyAttendancePhoto(). It is never written to disk, never stored
 *     in the database, never logged, and never returned to the caller.
 *   * The buffer is zero-filled and dereferenced in the `finally` block,
 *     so it cannot survive an exception thrown by a provider.
 *   * Only the small JSON verdict below ever leaves this module.
 *
 * PROVIDER CONTRACT — a provider is an async function:
 *     async (imageBuffer, context) => {
 *       personDetected: boolean,
 *       storefrontDetected: boolean,
 *       confidence?: number,
 *       reason?: string
 *     }
 * Register one in PROVIDERS below and set PHOTO_VERIFICATION_PROVIDER.
 * Because every provider is confined to this file, an external Vision
 * integration can be privacy-reviewed in isolation.
 *
 * MVP BEHAVIOUR: no provider is configured by default. We do NOT fake a
 * pass. The verdict is honestly reported as "manual_unverified", meaning
 * a human must review it — never present that as a verified selfie.
 */
const config = require('../config');

const STATUS = {
  PASSED: 'passed',
  FAILED: 'failed',
  MANUAL_UNVERIFIED: 'manual_unverified',
  ERROR: 'error',
};

/**
 * The no-op provider used when PHOTO_VERIFICATION_PROVIDER is "none".
 * It deliberately performs no image analysis and claims nothing. It only
 * confirms that a non-empty image actually reached the server.
 */
async function noneProvider(imageBuffer) {
  return {
    personDetected: null,
    storefrontDetected: null,
    imageReceived: Buffer.isBuffer(imageBuffer) && imageBuffer.length > 0,
    reason: 'No vision provider configured; photo requires manual review.',
  };
}

/**
 * Example scaffold for a real provider. Left unregistered on purpose:
 * wiring a live Vision API requires an API key, a privacy review, and a
 * prompt/label mapping decision that belongs to whoever deploys this.
 * See README "Connecting an AI Vision service".
 */
// async function claudeVisionProvider(imageBuffer, context) { ... }

const PROVIDERS = {
  none: noneProvider,
};

function getProvider(name) {
  return PROVIDERS[name] || null;
}

/**
 * Verifies that a live selfie shows a person together with the storefront.
 *
 * @param {Buffer} imageBuffer  Temporary in-memory image. Destroyed here.
 * @param {object} context      Non-image metadata (store, action, employee code).
 * @returns {Promise<{personDetected, storefrontDetected, verificationStatus, provider, reason}>}
 */
async function verifyAttendancePhoto(imageBuffer, context = {}) {
  const providerName = config.photoVerification.provider;
  const provider = getProvider(providerName);

  try {
    if (!provider) {
      // An unknown provider name is a misconfiguration, not a pass.
      return {
        personDetected: null,
        storefrontDetected: null,
        verificationStatus: STATUS.MANUAL_UNVERIFIED,
        provider: providerName,
        reason: `Unknown verification provider "${providerName}"; photo requires manual review.`,
      };
    }

    const result = await provider(imageBuffer, context);

    // The "none" provider never asserts detection, so its verdict stays
    // explicitly unverified rather than being coerced into a pass.
    if (providerName === 'none') {
      return {
        personDetected: null,
        storefrontDetected: null,
        verificationStatus: STATUS.MANUAL_UNVERIFIED,
        provider: providerName,
        reason: result.reason,
      };
    }

    const passed = result.personDetected === true && result.storefrontDetected === true;
    return {
      personDetected: result.personDetected,
      storefrontDetected: result.storefrontDetected,
      confidence: result.confidence,
      verificationStatus: passed ? STATUS.PASSED : STATUS.FAILED,
      provider: providerName,
      reason: result.reason,
    };
  } catch (err) {
    // Never leak provider internals or any image data into the response.
    return {
      personDetected: null,
      storefrontDetected: null,
      verificationStatus: STATUS.ERROR,
      provider: providerName,
      reason: 'Verification service unavailable.',
    };
  } finally {
    // Destroy the temporary image. This runs even if a provider throws.
    if (Buffer.isBuffer(imageBuffer)) {
      imageBuffer.fill(0);
    }
  }
}

module.exports = { verifyAttendancePhoto, STATUS, PROVIDERS };
