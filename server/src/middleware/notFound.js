'use strict';
const ApiError = require('../utils/ApiError');

module.exports = function notFound(req, res, next) {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `No route for ${req.method} ${req.originalUrl}`));
};
