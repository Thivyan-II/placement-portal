'use strict';
const jwt = require('jsonwebtoken');
const ApiError = require('../utils/ApiError');
const { verifyAccessToken } = require('../utils/tokens');
const { User, Role } = require('../models');
const { getPermissionsForRole } = require('../services/permissions');

/**
 * Custom middleware #2: verify the Bearer access token and load the caller.
 * 401 means "we do not know who you are" (missing / invalid / expired token).
 * The user row is re-read so a deactivated account loses access immediately,
 * not only when its token expires.
 */
module.exports = async function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(ApiError.unauthorized('Missing Bearer access token'));
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return next(ApiError.unauthorized('Access token expired', 'TOKEN_EXPIRED'));
    }
    return next(ApiError.unauthorized('Invalid access token', 'TOKEN_INVALID'));
  }

  const user = await User.findByPk(Number(payload.sub), { include: [{ model: Role, as: 'role' }] });
  if (!user || !user.isActive) {
    return next(ApiError.unauthorized('Account not found or disabled', 'ACCOUNT_DISABLED'));
  }

  req.user = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role.name,
    roleId: user.roleId,
    permissions: await getPermissionsForRole(user.roleId),
  };
  next();
};
