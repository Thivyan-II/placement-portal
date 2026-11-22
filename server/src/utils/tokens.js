'use strict';
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

function signAccessToken(user, roleName) {
  return jwt.sign({ sub: String(user.id), role: roleName }, env.jwt.accessSecret, {
    expiresIn: env.jwt.accessTtl,
    issuer: 'placement-portal',
  });
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.accessSecret, { issuer: 'placement-portal' });
}

/** Refresh tokens are opaque random strings; only their SHA-256 hash is persisted. */
function generateRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = { signAccessToken, verifyAccessToken, generateRefreshToken, hashToken };
