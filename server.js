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

/**
 * First-run seeding for hosted deployments.
 *
 * A freshly deployed instance has a migrated but empty database, so nobody
 * could sign in. With SEED_ON_START=true we create the initial store, owner,
 * admin and employee — but ONLY when there are no accounts yet, so a restart
 * or redeploy never touches real data or resets a live password.
 *
 * Supply SEED_OWNER_PASSWORD / SEED_ADMIN_PASSWORD / SEED_EMPLOYEE_PASSWORD to
 * choose the passwords; otherwise random ones are generated and printed to the
 * deploy log once. Treat that log as sensitive and change the passwords after
 * the first sign-in.
 */
async function seedOnFirstRun() {
  if (process.env.SEED_ON_START !== 'true') return;

  const db = require('./src/db/connection');
  const row = await db.get('SELECT COUNT(*) AS count FROM employees');
  const count = Number(row.count);

  if (count > 0) {
    console.log(`SEED_ON_START: ${count} account(s) already exist — skipping seed.`);
    return;
  }

  console.log('SEED_ON_START: empty database detected, creating initial accounts.');
  const { seed } = require('./src/db/seed');
  await seed();
}

async function start() {
  assertProductionSecrets();

  // Ensure the schema exists before serving traffic — makes container
  // startup a single step on platforms with an ephemeral filesystem.
  await migrate();
  await seedOnFirstRun();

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
  start().catch((err) => {
    console.error('Failed to start:', err.message);
    process.exit(1);
  });
}

module.exports = { start };
