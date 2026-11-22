'use strict';
const ApiError = require('../utils/ApiError');

/**
 * Custom middleware #4: Joi validation for params, query and body.
 * Failures produce 422 with one entry per offending field.
 * Validated + coerced values are placed on req.valid (Express 5 makes
 * req.query a read-only getter, so it is not overwritten).
 */
module.exports = function validate(schemas) {
  return function validateRequest(req, res, next) {
    req.valid = req.valid || {};
    const details = [];
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const { value, error } = schemas[part].validate(req[part] ?? {}, {
        abortEarly: false,
        stripUnknown: true,
        convert: true,
      });
      if (error) {
        for (const d of error.details) {
          details.push({ location: part, field: d.path.join('.'), message: d.message.replace(/"/g, '') });
        }
      } else {
        req.valid[part] = value;
      }
    }
    if (details.length) return next(ApiError.unprocessable('Request validation failed', 'VALIDATION_ERROR', details));
    next();
  };
};
