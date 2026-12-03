import { UnauthenticatedError, ForbiddenError } from '@lifesure/common';

export const ROLES = Object.freeze({ CUSTOMER: 'CUSTOMER', CLAIMS_OFFICER: 'CLAIMS_OFFICER', ADMIN: 'ADMIN' });
export const STAFF_ROLES = [ROLES.CLAIMS_OFFICER, ROLES.ADMIN];

/**
 * Reads the identity headers set by the gateway (never by the browser: the gateway strips them).
 * Sets req.user = { id, email, name, role } or fails with 401.
 */
export function requireAuth(req, _res, next) {
  const id = req.headers['x-user-id'];
  const role = req.headers['x-user-role'];
  if (!id || !role) return next(new UnauthenticatedError());
  req.user = {
    id,
    role,
    email: req.headers['x-user-email'],
    name: decodeURIComponent(req.headers['x-user-name'] || ''),
  };
  next();
}

/** Must be used after requireAuth. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(new ForbiddenError());
    next();
  };
}

export const isStaff = (user) => STAFF_ROLES.includes(user?.role);

/** True when the user owns the resource or is staff. */
export const isOwnerOrStaff = (user, ownerId) => user?.id === ownerId || isStaff(user);
