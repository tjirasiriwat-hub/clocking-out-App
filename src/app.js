const path = require('path');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const cookieParser = require('cookie-parser');

const config = require('./config');
const SqliteSessionStore = require('./db/sqliteSessionStore');
const time = require('./utils/time');
const { apiLimiter } = require('./middleware/rateLimit');
const { doubleCsrfProtection, csrfTokenHandler, csrfErrorHandler } = require('./middleware/csrf');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const storeRoutes = require('./routes/storeRoutes');
const adminRoutes = require('./routes/adminRoutes');

function createApp() {
  const app = express();

  // Behind Railway/Render/nginx, trust one proxy hop so req.ip and the
  // "secure cookie" check see the real client protocol and address.
  app.set('trust proxy', 1);
  app.set('sessionCookieName', config.session.cookieName);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          // blob: is required for the camera preview; data: for the
          // captured still. Neither leaves the browser tab.
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      // getUserMedia requires a secure context; this header does not
      // affect that but keeps referrers from leaking paths.
      referrerPolicy: { policy: 'same-origin' },
      crossOriginEmbedderPolicy: false,
    })
  );

  // Deny geolocation/camera to embedded content; allow it for our own origin.
  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
    next();
  });

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  app.use(
    session({
      name: config.session.cookieName,
      secret: config.session.secret,
      store: new SqliteSessionStore(),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.session.secureCookies,
        maxAge: config.session.maxAgeMs,
        path: '/',
      },
    })
  );

  app.use('/api', apiLimiter);

  // Health check for container orchestrators — no auth, no data.
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, timezone: time.timezone, serverTime: time.formatDateTime(new Date().toISOString()) });
  });

  // Server time, so the dashboard clock never depends on the device clock.
  app.get('/api/time', (req, res) => {
    const nowIso = new Date().toISOString();
    res.json({ iso: nowIso, display: time.formatDateTime(nowIso), timezone: time.timezone });
  });

  app.get('/api/csrf-token', csrfTokenHandler);

  // CSRF protection applies to all state-changing API requests below.
  app.use('/api', doubleCsrfProtection);

  app.use('/api/auth', authRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/employees', employeeRoutes);
  app.use('/api/stores', storeRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(
    express.static(path.join(config.rootDir, 'public'), {
      etag: true,
      maxAge: config.env === 'production' ? '1h' : 0,
      // Never let a directory listing or an implicit index expose the
      // admin folder structure.
      index: ['index.html'],
    })
  );

  app.use('/api', notFoundHandler);

  // Unknown non-API paths fall back to the login page.
  app.get('*', (req, res) => {
    res.sendFile(path.join(config.rootDir, 'public', 'index.html'));
  });

  app.use(csrfErrorHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
