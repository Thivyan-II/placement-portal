'use strict';
const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');

function limitHandler(req, res, next, options) {
  res.status(options.statusCode).json({
    error: {
      status: options.statusCode,
      code: 'RATE_LIMITED',
      message: 'Too many requests, please try again later',
      requestId: req.id,
    },
  });
}

/** Strict limiter for credential endpoints (brute-force protection). */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.authRateLimitMax,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler,
});

/** Generous global limiter as a basic abuse guard for the whole API. */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitHandler,
});

module.exports = { authLimiter, apiLimiter };
