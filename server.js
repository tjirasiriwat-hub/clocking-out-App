#!/usr/bin/env node
const config = require('./src/config');
const { migrate } = require('./src/db/migrate');
const { createApp } = require('./src/app');

function assertProductionSecrets() {
  if (config.env !== 'production') return;
  const insecure = [];
  if (config.session.secret.startsWith('dev-only')) insecure.push('SESSION_SECRET');
  if (config.csrf.secret.startsWith('dev-only')) insecure.push('CSRF_SECRET');
  if (insecure.length > 0) {
    console.error(
      `Refusing to start in production with default secrets: ${insecure.join(', ')}. ` +
        'Set them to strong random values (see .env.example).'
    );
    process.exit(1);
  }
}

function start() {
  assertProductionSecrets();

  // Ensure the schema exists before serving traffic — makes container
  // startup a single step on platforms with an ephemeral filesystem.
  migrate();

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`Attendance app listening on port ${config.port} (${config.env})`);
    console.log(`Business timezone: ${config.timezone}`);
    console.log(`Photo verification provider: ${config.photoVerification.provider}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down.`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  start();
}

module.exports = { start };
