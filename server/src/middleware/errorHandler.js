'use strict';
const {
  UniqueConstraintError,
  ForeignKeyConstraintError,
  ValidationError: SequelizeValidationError,
} = require('sequelize');
const multer = require('multer');
const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');
const env = require('../config/env');

/**
 * Centralised error handler. Every error leaves the API in one shape:
 *
 *   { "error": { "status": 409, "code": "SLOT_TAKEN", "message": "...",
 *                "details": [...], "requestId": "..." } }
 *
 * Database/library errors are translated into meaningful HTTP statuses so
 * that, for example, a UNIQUE violation becomes 409 rather than 500.
 */
// eslint-disable-next-line no-unused-vars
module.exports = function errorHandler(err, req, res, next) {
  let apiErr = err;

  if (!(err instanceof ApiError)) {
    if (err instanceof UniqueConstraintError) {
      apiErr = ApiError.conflict(
        'A record with these values already exists',
        'DUPLICATE',
        err.errors?.map((e) => ({ field: e.path, message: e.message }))
      );
    } else if (err instanceof ForeignKeyConstraintError) {
      apiErr = ApiError.conflict('Operation violates a reference to another record', 'REFERENCE_CONFLICT');
    } else if (err instanceof SequelizeValidationError) {
      apiErr = ApiError.unprocessable(
        'Validation failed',
        'VALIDATION_ERROR',
        err.errors.map((e) => ({ field: e.path, message: e.message }))
      );
    } else if (err instanceof multer.MulterError) {
      apiErr =
        err.code === 'LIMIT_FILE_SIZE'
          ? new ApiError(413, 'FILE_TOO_LARGE', `File exceeds the ${Math.round(env.maxResumeBytes / 1024)} KB limit`)
          : ApiError.unprocessable(err.message, 'UPLOAD_ERROR');
    } else if (/^Mongo/.test(err.name || '')) {
      // Any MongoDB/Mongoose connectivity failure that slipped past requireMongo.
      apiErr = new ApiError(503, 'LOG_STORE_UNAVAILABLE', 'Audit log and notifications are temporarily unavailable');
    } else if (err.type === 'entity.parse.failed') {
      apiErr = ApiError.badRequest('Malformed JSON body');
    } else if (err.type === 'entity.too.large') {
      apiErr = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
    } else {
      apiErr = new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  }

  const log = req.log || logger;
  // 503s are deliberate (a dependency is down and already logged), so they are warnings, not crashes.
  if (apiErr.status >= 500 && apiErr.status !== 503) log.error({ err, requestId: req.id }, 'Unhandled error');
  else log.warn({ code: apiErr.code, status: apiErr.status, requestId: req.id }, apiErr.message);

  res.status(apiErr.status).json({
    error: {
      status: apiErr.status,
      code: apiErr.code,
      message: apiErr.message,
      ...(apiErr.details ? { details: apiErr.details } : {}),
      requestId: req.id,
    },
  });
};
