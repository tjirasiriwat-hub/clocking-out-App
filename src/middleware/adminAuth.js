/**
 * Role authorization.
 *
 * Roles, from least to most privileged:
 *   employee — own attendance only
 *   admin    — manage employees/stores, view and correct all attendance
 *   owner    — everything an admin can do, and can only be managed by
 *              another owner (an admin cannot demote or deactivate one)
 *
 * Mounted on every /api/admin/* route, so an employee cannot reach admin
 * data by guessing URLs — hiding buttons in the UI is never the control
 * that matters.
 */
const { AppError, CODES } = require('../utils/AppError');

const MANAGEMENT_ROLES = new Set(['admin', 'owner']);

function isManagement(employee) {
  return !!employee && MANAGEMENT_ROLES.has(employee.role);
}

function isOwner(employee) {
  return !!employee && employee.role === 'owner';
}

/** Allows admin and owner. */
function requireAdmin(req, res, next) {
  if (!req.employee) {
    return next(new AppError(CODES.NOT_AUTHENTICATED, 'Authentication required.', 401));
  }
  if (!isManagement(req.employee)) {
    return next(new AppError(CODES.FORBIDDEN, 'You do not have permission to access this resource.', 403));
  }
  next();
}

/** Allows owner only. */
function requireOwner(req, res, next) {
  if (!req.employee) {
    return next(new AppError(CODES.NOT_AUTHENTICATED, 'Authentication required.', 401));
  }
  if (!isOwner(req.employee)) {
    return next(new AppError(CODES.OWNER_ONLY, 'Only the owner can perform this action.', 403));
  }
  next();
}

/**
 * Guards management actions that target another account.
 * An admin may not touch an owner, and may not grant the owner role —
 * otherwise an admin could escalate themselves past the owner.
 */
function assertCanManage(actor, target, { newRole } = {}) {
  if (target && target.role === 'owner' && !isOwner(actor)) {
    throw new AppError(CODES.OWNER_PROTECTED, 'Only the owner can manage the owner account.', 403);
  }
  if (newRole === 'owner' && !isOwner(actor)) {
    throw new AppError(CODES.OWNER_ONLY, 'Only the owner can assign the owner role.', 403);
  }
}

module.exports = { requireAdmin, requireOwner, assertCanManage, isManagement, isOwner };
