'use strict';
const ApiError = require('../utils/ApiError');
const { isMongoUp } = require('../db/mongo');

/**
 * Guard for routes backed by MongoDB (audit log, notifications).
 * If MongoDB is not connected, answer 503 immediately rather than letting the
 * query fail or hang. The rest of the API keeps working.
 */
module.exports = function requireMongo(req, res, next) {
  if (isMongoUp()) return next();
  res.set('Retry-After', '30');
  next(new ApiError(503, 'LOG_STORE_UNAVAILABLE', 'Audit log and notifications are temporarily unavailable'));
};
