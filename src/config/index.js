/**
 * Centralized app configuration, loaded from environment variables.
 * Never hardcode secrets here — everything with a default is safe for
 * local development only. Production MUST set these via the environment.
 */
const path = require('path');
require('dotenv').config();

const ROOT_DIR = path.join(__dirname, '..', '..');

function bool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return value === 'true' || value === '1';
}

function int(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

const config = {
  env: process.env.NODE_ENV || 'development',
  port: int(process.env.PORT, 3000),
  appUrl: process.env.APP_URL || `http://localhost:${int(process.env.PORT, 3000)}`,

  timezone: process.env.APP_TIMEZONE || 'Asia/Bangkok',
  defaultLocale: process.env.DEFAULT_LOCALE || 'th',

  db: {
    // "driver" is the seam between the app and its storage engine:
    //   sqlite   — a single file; local development and single-box installs
    //   postgres — a managed database; hosted platforms with an ephemeral disk
    // Everything above src/db/connection.js is driver-agnostic.
    driver: process.env.DB_DRIVER || 'sqlite',
    file: process.env.DB_FILE || path.join(ROOT_DIR, 'data', 'attendance.db'),
    url: process.env.DATABASE_URL || '',
    // Managed Postgres nearly always requires TLS; default it on whenever a
    // connection string is present, and allow strict verification opt-in.
    ssl: bool(process.env.DB_SSL, Boolean(process.env.DATABASE_URL)),
    sslStrict: bool(process.env.DB_SSL_STRICT, false),
    poolMax: int(process.env.DB_POOL_MAX, 10),
  },

  session: {
    secret: process.env.SESSION_SECRET || 'dev-only-insecure-secret-change-me',
    cookieName: process.env.SESSION_COOKIE_NAME || 'attendance.sid',
    maxAgeMs: int(process.env.SESSION_MAX_AGE_MS, 1000 * 60 * 60 * 12), // 12h
    secureCookies: bool(process.env.SESSION_SECURE_COOKIES, process.env.NODE_ENV === 'production'),
  },

  csrf: {
    secret: process.env.CSRF_SECRET || 'dev-only-insecure-csrf-secret-change-me',
  },

  rateLimit: {
    loginWindowMs: int(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    loginMax: int(process.env.LOGIN_RATE_LIMIT_MAX, 10),
  },

  gps: {
    // Global default; can be overridden per-store and toggled off entirely.
    enforceByDefault: bool(process.env.GPS_ENFORCE_BY_DEFAULT, true),
  },

  photoVerification: {
    // Which provider to use. "none" = manual/unverified mode (MVP default).
    // Future values: "claude", "openai", "google-vision", "aws-rekognition".
    provider: process.env.PHOTO_VERIFICATION_PROVIDER || 'none',
    apiKey: process.env.PHOTO_VERIFICATION_API_KEY || '',
    maxUploadBytes: int(process.env.PHOTO_MAX_UPLOAD_BYTES, 5 * 1024 * 1024), // 5MB
  },

  bcrypt: {
    saltRounds: int(process.env.BCRYPT_SALT_ROUNDS, 12),
  },

  rootDir: ROOT_DIR,
};

module.exports = config;
