'use strict';
const ApiError = require('../utils/ApiError');

/**
 * Custom middleware #3: permission-based RBAC.
 *
 * Routes declare the *permission* they need (e.g. 'job:approve'), never a role
 * name. Which roles hold which permissions is data in the role_permissions
 * table, so granting a new capability is an INSERT, not a code change.
 *
 *   authorize('job:approve')                                       -> must hold it
 *   authorize.any('application:read_all', 'application:read_job')  -> any of them
 *
 * 403 means "we know who you are, and you may not do this".
 */
function authorize(...required) {
  return function checkAll(req, res, next) {
    if (!req.user) return next(ApiError.unauthorized());
    const missing = required.filter((p) => !req.user.permissions.has(p));
    if (missing.length) return next(ApiError.forbidden(`Missing permission: ${missing.join(', ')}`));
    next();
  };
}

authorize.any = function any(...options) {
  return function checkAny(req, res, next) {
    if (!req.user) return next(ApiError.unauthorized());
    if (!options.some((p) => req.user.permissions.has(p))) {
      return next(ApiError.forbidden(`Requires one of: ${options.join(', ')}`));
    }
    next();
  };
};

/** Helper for handlers that need a contextual check after loading a resource. */
function can(req, permission) {
  return Boolean(req.user && req.user.permissions.has(permission));
}

module.exports = { authorize, can };
