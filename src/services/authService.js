const bcrypt = require('bcrypt');
const config = require('../config');
const Employee = require('../models/Employee');
const Store = require('../models/Store');
const { AppError, CODES } = require('../utils/AppError');

function hashPassword(plain) {
  return bcrypt.hash(plain, config.bcrypt.saltRounds);
}

/**
 * Verifies credentials. Unknown username and wrong password return the
 * SAME error so the endpoint cannot be used to enumerate valid accounts;
 * a dummy hash comparison keeps the timing comparable in both branches.
 */
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.7Ig/CkjE9ZQ1Vwx0KJ5vqxHqPBoq5Zy';

async function authenticate(username, password) {
  const record = await Employee.findByUsername(username);

  if (!record) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new AppError(CODES.INVALID_CREDENTIALS, 'Invalid username or password.', 401);
  }

  const ok = await bcrypt.compare(password, record.password_hash);
  if (!ok) {
    throw new AppError(CODES.INVALID_CREDENTIALS, 'Invalid username or password.', 401);
  }

  if (!record.active) {
    throw new AppError(CODES.ACCOUNT_INACTIVE, 'Your employee account is inactive.', 403);
  }

  return Employee.findById(record.id);
}

/** The profile shape returned to the browser — never includes a password hash. */
async function presentEmployee(employee) {
  if (!employee) return null;
  const store = employee.store_id ? await Store.findById(employee.store_id) : null;
  return {
    id: employee.id,
    employeeCode: employee.employee_code,
    firstName: employee.first_name,
    lastName: employee.last_name,
    displayName: employee.display_name || `${employee.first_name} ${employee.last_name}`,
    username: employee.username,
    role: employee.role,
    active: !!employee.active,
    mustChangePassword: !!employee.must_change_password,
    store: store
      ? {
          id: store.id,
          storeCode: store.store_code,
          storeName: store.store_name,
          allowedRadiusMeters: store.allowed_radius_meters,
          gpsRequired: !!store.gps_required,
        }
      : null,
  };
}

async function changeOwnPassword(employee, currentPassword, newPassword) {
  const record = await Employee.findByIdWithPassword(employee.id);
  const ok = await bcrypt.compare(currentPassword, record.password_hash);
  if (!ok) {
    throw new AppError(CODES.INVALID_CREDENTIALS, 'Invalid username or password.', 401);
  }
  const hash = await hashPassword(newPassword);
  return Employee.updatePassword(employee.id, hash, { mustChangePassword: false });
}

module.exports = { authenticate, hashPassword, presentEmployee, changeOwnPassword };
