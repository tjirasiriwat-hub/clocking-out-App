#!/usr/bin/env node
/**
 * Seeds an initial store, an admin, and a sample employee.
 *
 * Passwords are NEVER hardcoded. Each run generates cryptographically
 * random passwords and prints them once to stdout — copy them somewhere
 * safe. Re-running the seed on an existing account resets that account's
 * password to a fresh random value rather than creating a duplicate.
 *
 * For local development you may pass explicit passwords via env:
 *   SEED_ADMIN_PASSWORD=... SEED_EMPLOYEE_PASSWORD=... npm run db:seed
 */
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const config = require('../config');
const { migrate } = require('./migrate');
const Employee = require('../models/Employee');
const Store = require('../models/Store');

function generatePassword(length = 16) {
  // Avoid ambiguous characters so printed credentials are easy to retype.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

async function upsertUser({ employeeCode, username, firstName, lastName, role, storeId, password }) {
  const hash = await bcrypt.hash(password, config.bcrypt.saltRounds);
  const existing = await Employee.findByUsername(username);
  if (existing) {
    await Employee.updatePassword(existing.id, hash);
    await Employee.update(existing.id, { storeId, active: true, role });
    return { created: false, employee: await Employee.findById(existing.id) };
  }
  const employee = await Employee.create({
    employeeCode,
    firstName,
    lastName,
    displayName: `${firstName} ${lastName}`,
    username,
    passwordHash: hash,
    storeId,
    role,
    active: true,
  });
  return { created: true, employee };
}

async function seed() {
  await migrate();

  let store = await Store.findByCode('STORE001');
  if (!store) {
    store = await Store.create({
      storeCode: 'STORE001',
      storeName: 'Salmon Man BKK',
      // Central Bangkok coordinates — update to the real storefront via the admin UI.
      latitude: 13.746574,
      longitude: 100.535261,
      allowedRadiusMeters: 100,
      gpsRequired: true,
      active: true,
    });
    console.log(`Created store ${store.store_code} (${store.store_name})`);
  } else {
    console.log(`Store ${store.store_code} already exists — left unchanged.`);
  }

  const ownerPassword = process.env.SEED_OWNER_PASSWORD || generatePassword();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || generatePassword();
  const employeePassword = process.env.SEED_EMPLOYEE_PASSWORD || generatePassword();

  // The owner is the highest-privilege account: it sees every employee's
  // attendance and is the only role that can manage other owners.
  const owner = await upsertUser({
    employeeCode: 'OWN001',
    username: 'owner',
    firstName: 'Business',
    lastName: 'Owner',
    role: 'owner',
    storeId: store.id,
    password: ownerPassword,
  });

  const admin = await upsertUser({
    employeeCode: 'ADM001',
    username: 'admin',
    firstName: 'System',
    lastName: 'Administrator',
    role: 'admin',
    storeId: store.id,
    password: adminPassword,
  });

  const employee = await upsertUser({
    employeeCode: 'EMP001',
    username: 'employee001',
    firstName: 'John',
    lastName: 'Smith',
    role: 'employee',
    storeId: store.id,
    password: employeePassword,
  });

  console.log('\n=====================================================');
  console.log(' SEED COMPLETE — credentials shown once, store safely');
  console.log('=====================================================');
  console.log(` Owner    username: owner         password: ${ownerPassword}`);
  console.log(` Admin    username: admin         password: ${adminPassword}`);
  console.log(` Employee username: employee001   password: ${employeePassword}`);
  console.log('=====================================================');
  console.log(owner.created ? ' (owner account created)' : ' (owner existed — password reset)');
  console.log(admin.created ? ' (admin account created)' : ' (admin existed — password reset)');
  console.log(employee.created ? ' (employee account created)' : ' (employee existed — password reset)');
  console.log(' Change these passwords before deploying to production.\n');
}

if (require.main === module) {
  const { closeDb } = require('./connection');
  seed()
    .then(() => closeDb())
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = { seed, generatePassword };
