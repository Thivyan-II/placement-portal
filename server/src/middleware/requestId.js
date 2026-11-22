'use strict';
const crypto = require('crypto');

/**
 * Custom middleware #1: attach a request ID to every request.
 * Honours an incoming X-Request-Id (e.g. from a load balancer) when it is a
 * sane value, otherwise generates a UUID. The ID is echoed back in the
 * response header and included in every log line and error body.
 */
module.exports = function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  next();
};
