'use strict';

/** An error that maps directly onto an HTTP response. */
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) { return new ApiError(400, 'BAD_REQUEST', message, details); }
  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') { return new ApiError(401, code, message); }
  static forbidden(message = 'You do not have permission to perform this action') { return new ApiError(403, 'FORBIDDEN', message); }
  static notFound(what = 'Resource') { return new ApiError(404, 'NOT_FOUND', `${what} not found`); }
  static conflict(message, code = 'CONFLICT', details) { return new ApiError(409, code, message, details); }
  static unprocessable(message, code = 'VALIDATION_ERROR', details) { return new ApiError(422, code, message, details); }
}

module.exports = ApiError;
