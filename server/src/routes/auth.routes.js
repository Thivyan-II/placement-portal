'use strict';
const express = require('express');
const bcrypt = require('bcrypt');
const Joi = require('joi');
const { Op } = require('sequelize');
const env = require('../config/env');
const { sequelize, User, Role, Student, Recruiter, Company, RefreshToken, BRANCHES } = require('../models');
const ApiError = require('../utils/ApiError');
const { signAccessToken, generateRefreshToken, hashToken } = require('../utils/tokens');
const validate = require('../middleware/validate');
const authenticate = require('../middleware/authenticate');
const { authLimiter } = require('../middleware/rateLimiters');
const { getPermissionsForRole } = require('../services/permissions');
const { audit } = require('../services/audit');

const router = express.Router();

// Compared against when the email does not exist, to keep response timing uniform.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-real-password', env.bcryptRounds);

const password = Joi.string()
  .min(8)
  .max(72) // bcrypt only uses the first 72 bytes
  .pattern(/[A-Za-z]/, 'letter')
  .pattern(/\d/, 'digit')
  .messages({ 'string.pattern.name': 'password must contain at least one {#name}' });

const schemas = {
  register: Joi.object({
    email: Joi.string().email().lowercase().trim().max(160).required(),
    password: password.required(),
    fullName: Joi.string().trim().min(2).max(120).required(),
    rollNo: Joi.string().trim().uppercase().max(20).required(),
    branch: Joi.string().valid(...BRANCHES).required(),
    batch: Joi.number().integer().min(2000).max(2100).required(),
    cgpa: Joi.number().min(0).max(10).precision(2).required(),
    backlogs: Joi.number().integer().min(0).max(50).default(0),
    phone: Joi.string().pattern(/^\+?\d{10,14}$/).allow('', null),
  }),
  login: Joi.object({
    email: Joi.string().email().lowercase().trim().required(),
    password: Joi.string().required(),
  }),
  refresh: Joi.object({ refreshToken: Joi.string().required() }),
};

/** Issue an access token plus a new persisted (hashed) refresh token. */
async function issueTokens(user, roleName, transaction) {
  const refreshToken = generateRefreshToken();
  const row = await RefreshToken.create(
    {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + env.jwt.refreshTtlDays * 24 * 3600 * 1000),
    },
    { transaction }
  );
  return { accessToken: signAccessToken(user, roleName), refreshToken, refreshTokenId: row.id };
}

/** Public view of the current user, including the permission list the client uses to build its navigation. */
async function buildMe(userId) {
  const user = await User.findByPk(userId, {
    include: [
      { model: Role, as: 'role' },
      { model: Student, as: 'student' },
      { model: Recruiter, as: 'recruiter', include: [{ model: Company, as: 'company' }] },
    ],
  });
  const permissions = [...(await getPermissionsForRole(user.roleId))].sort();
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role.name,
    permissions,
    student: user.student || undefined,
    recruiter: user.recruiter || undefined,
  };
}

// POST /auth/register - students self-register. Recruiter/TPO accounts are created by a TPO via /users.
router.post('/register', authLimiter, validate({ body: schemas.register }), async (req, res) => {
  const b = req.valid.body;
  const role = await Role.findOne({ where: { name: 'STUDENT' } });

  const result = await sequelize.transaction(async (t) => {
    const user = await User.create(
      { email: b.email, passwordHash: await bcrypt.hash(b.password, env.bcryptRounds), fullName: b.fullName, roleId: role.id },
      { transaction: t }
    );
    await Student.create(
      { userId: user.id, rollNo: b.rollNo, branch: b.branch, batch: b.batch, cgpa: b.cgpa, backlogs: b.backlogs, phone: b.phone || null },
      { transaction: t }
    );
    return { user, tokens: await issueTokens(user, role.name, t) };
  });

  audit(req, { action: 'USER_REGISTERED', entity: 'user', entityId: result.user.id, changes: { email: b.email, role: 'STUDENT' } });
  res.status(201).json({
    accessToken: result.tokens.accessToken,
    refreshToken: result.tokens.refreshToken,
    user: await buildMe(result.user.id),
  });
});

// POST /auth/login
router.post('/login', authLimiter, validate({ body: schemas.login }), async (req, res) => {
  const { email, password: plain } = req.valid.body;
  const user = await User.scope('withPassword').findOne({ where: { email }, include: [{ model: Role, as: 'role' }] });

  // Same message (and a bcrypt compare either way) whether the email exists or not,
  // so the endpoint cannot be used to enumerate accounts.
  const hash = user?.passwordHash || DUMMY_HASH;
  const ok = await bcrypt.compare(plain, hash);
  if (!user || !ok) throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  if (!user.isActive) throw ApiError.unauthorized('This account has been disabled', 'ACCOUNT_DISABLED');

  const tokens = await issueTokens(user, user.role.name);
  req.log.info({ userId: user.id }, 'login');
  res.json({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user: await buildMe(user.id) });
});

/**
 * POST /auth/refresh - refresh-token rotation with reuse detection.
 * The old token is revoked atomically (UPDATE ... WHERE revoked_at IS NULL),
 * so two concurrent refreshes with the same token cannot both succeed.
 * Presenting an already-rotated token is treated as theft: every session of
 * that user is revoked.
 */
router.post('/refresh', authLimiter, validate({ body: schemas.refresh }), async (req, res) => {
  const tokenHash = hashToken(req.valid.body.refreshToken);

  const result = await sequelize.transaction(async (t) => {
    const existing = await RefreshToken.findOne({ where: { tokenHash }, transaction: t, lock: t.LOCK.UPDATE });
    if (!existing) throw ApiError.unauthorized('Invalid refresh token', 'REFRESH_INVALID');

    if (existing.revokedAt) {
      await RefreshToken.update(
        { revokedAt: new Date() },
        { where: { userId: existing.userId, revokedAt: null }, transaction: t }
      );
      return { reuse: true, userId: existing.userId };
    }
    if (existing.expiresAt <= new Date()) throw ApiError.unauthorized('Refresh token expired', 'REFRESH_EXPIRED');

    const user = await User.findByPk(existing.userId, { include: [{ model: Role, as: 'role' }], transaction: t });
    if (!user || !user.isActive) throw ApiError.unauthorized('Account disabled', 'ACCOUNT_DISABLED');

    const tokens = await issueTokens(user, user.role.name, t);
    await existing.update({ revokedAt: new Date(), replacedById: tokens.refreshTokenId }, { transaction: t });
    return { tokens };
  });

  if (result.reuse) {
    req.log.warn({ userId: result.userId }, 'Refresh token reuse detected - all sessions revoked');
    audit(req, { action: 'REFRESH_TOKEN_REUSE', entity: 'user', entityId: result.userId });
    throw ApiError.unauthorized('Refresh token has already been used; please log in again', 'REFRESH_REUSED');
  }
  res.json({ accessToken: result.tokens.accessToken, refreshToken: result.tokens.refreshToken });
});

// POST /auth/logout - revoke the presented refresh token. Idempotent.
router.post('/logout', validate({ body: schemas.refresh }), async (req, res) => {
  await RefreshToken.update(
    { revokedAt: new Date() },
    { where: { tokenHash: hashToken(req.valid.body.refreshToken), revokedAt: { [Op.is]: null } } }
  );
  res.status(204).end();
});

// GET /auth/me
router.get('/me', authenticate, async (req, res) => {
  res.json(await buildMe(req.user.id));
});

module.exports = router;
