/**
 * Employee repository. All SQL lives here so the storage engine can be
 * swapped (see src/db/connection.js) without touching services/routes.
 * Placeholders are written as `?` and rewritten for Postgres by the driver.
 */
const db = require('../db/connection');

const PUBLIC_FIELDS = `
  id, employee_code, first_name, last_name, display_name, username,
  store_id, role, active, must_change_password, created_at, updated_at
`;

function findById(id) {
  return db.get(`SELECT ${PUBLIC_FIELDS} FROM employees WHERE id = ?`, [id]);
}

function findByIdWithPassword(id) {
  return db.get(`SELECT ${PUBLIC_FIELDS}, password_hash FROM employees WHERE id = ?`, [id]);
}

function findByUsername(username) {
  return db.get(`SELECT ${PUBLIC_FIELDS}, password_hash FROM employees WHERE username = ?`, [username]);
}

function findByEmployeeCode(employeeCode) {
  return db.get(`SELECT ${PUBLIC_FIELDS} FROM employees WHERE employee_code = ?`, [employeeCode]);
}

function list({ storeId, active, search } = {}) {
  let sql = `SELECT ${PUBLIC_FIELDS} FROM employees WHERE 1=1`;
  const params = [];
  if (storeId) {
    sql += ' AND store_id = ?';
    params.push(storeId);
  }
  if (active !== undefined) {
    sql += ' AND active = ?';
    params.push(active ? 1 : 0);
  }
  if (search) {
    sql += ' AND (employee_code LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR username LIKE ?)';
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  sql += ' ORDER BY employee_code ASC';
  return db.all(sql, params);
}

async function create({
  employeeCode,
  firstName,
  lastName,
  displayName,
  username,
  passwordHash,
  storeId,
  role,
  active,
}) {
  const now = new Date().toISOString();
  const { lastInsertRowid } = await db.run(
    `INSERT INTO employees
      (employee_code, first_name, last_name, display_name, username, password_hash, store_id, role, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      employeeCode,
      firstName,
      lastName,
      displayName || `${firstName} ${lastName}`,
      username,
      passwordHash,
      storeId || null,
      role || 'employee',
      active === undefined ? 1 : active ? 1 : 0,
      now,
      now,
    ],
    { returningId: true }
  );
  return findById(lastInsertRowid);
}

async function update(id, fields) {
  const map = {
    firstName: 'first_name',
    lastName: 'last_name',
    displayName: 'display_name',
    username: 'username',
    storeId: 'store_id',
    role: 'role',
    active: 'active',
    first_name: 'first_name',
    last_name: 'last_name',
    display_name: 'display_name',
    store_id: 'store_id',
  };
  const sets = [];
  const params = [];
  for (const [key, value] of Object.entries(fields)) {
    const column = map[key];
    if (!column) continue;
    sets.push(`${column} = ?`);
    params.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
  }
  if (sets.length === 0) return findById(id);
  sets.push('updated_at = ?');
  params.push(new Date().toISOString());
  params.push(id);
  await db.run(`UPDATE employees SET ${sets.join(', ')} WHERE id = ?`, params);
  return findById(id);
}

async function updatePassword(id, passwordHash, { mustChangePassword = false } = {}) {
  await db.run(
    'UPDATE employees SET password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?',
    [passwordHash, mustChangePassword ? 1 : 0, new Date().toISOString(), id]
  );
  return findById(id);
}

async function setActive(id, active) {
  await db.run('UPDATE employees SET active = ?, updated_at = ? WHERE id = ?', [
    active ? 1 : 0,
    new Date().toISOString(),
    id,
  ]);
  return findById(id);
}

module.exports = {
  findById,
  findByIdWithPassword,
  findByUsername,
  findByEmployeeCode,
  list,
  create,
  update,
  updatePassword,
  setActive,
};
