'use strict';
/**
 * Administrative resources: companies, users, audit trail, notifications, stats.
 */
const express = require('express');
const Joi = require('joi');
const bcrypt = require('bcrypt');
const { Op, fn, col } = require('sequelize');
const env = require('../config/env');
const { sequelize, Company, User, Role, Recruiter, RefreshToken, Application, Job, Student } = require('../models');
const AuditLog = require('../mongo/AuditLog');
const Notification = require('../mongo/Notification');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/authorize');
const { paginationSchema, sortSchema, toOrder, paginate } = require('../utils/pagination');
const { audit } = require('../services/audit');

const idParam = Joi.object({ id: Joi.number().integer().positive().required() });

/* ================================================================ companies */
const companies = express.Router();
const companyBody = {
  name: Joi.string().trim().min(2).max(120),
  website: Joi.string().uri({ scheme: ['http', 'https'] }).max(200).allow('', null),
  industry: Joi.string().trim().max(80).allow('', null),
};

companies.get('/', async (req, res) => {
  res.json({ data: await Company.findAll({ order: [['name', 'ASC']] }) });
});

companies.post(
  '/',
  authorize('company:manage'),
  validate({ body: Joi.object({ ...companyBody, name: companyBody.name.required() }) }),
  async (req, res) => {
    const company = await Company.create(req.valid.body); // duplicate name -> 409 via error handler
    audit(req, { action: 'COMPANY_CREATED', entity: 'company', entityId: company.id, changes: req.valid.body });
    res.status(201).location(`/api/v1/companies/${company.id}`).json(company);
  }
);

companies.patch(
  '/:id',
  authorize('company:manage'),
  validate({ params: idParam, body: Joi.object(companyBody).min(1) }),
  async (req, res) => {
    const company = await Company.findByPk(req.valid.params.id);
    if (!company) throw ApiError.notFound('Company');
    await company.update(req.valid.body);
    audit(req, { action: 'COMPANY_UPDATED', entity: 'company', entityId: company.id, changes: req.valid.body });
    res.json(company);
  }
);

/* ================================================================ users */
const users = express.Router();
users.use(authorize('user:manage'));

users.get(
  '/',
  validate({
    query: Joi.object({
      ...paginationSchema,
      role: Joi.string().valid('STUDENT', 'RECRUITER', 'TPO_ADMIN'),
      isActive: Joi.boolean(),
      q: Joi.string().trim().max(60),
      sort: sortSchema(['createdAt', 'email', 'fullName'], '-createdAt'),
    }),
  }),
  async (req, res) => {
    const { page, limit, role, isActive, q, sort } = req.valid.query;
    const where = {};
    if (isActive !== undefined) where.isActive = isActive;
    if (q) where[Op.or] = [{ email: { [Op.iLike]: `%${q}%` } }, { fullName: { [Op.iLike]: `%${q}%` } }];
    const result = await User.findAndCountAll({
      where,
      include: [
        { model: Role, as: 'role', attributes: ['name'], ...(role ? { where: { name: role } } : {}) },
        { model: Recruiter, as: 'recruiter', include: [{ model: Company, as: 'company', attributes: ['id', 'name'] }] },
      ],
      order: [...toOrder(sort, { createdAt: 'createdAt', email: 'email', fullName: 'fullName' }, '-createdAt'), ['id', 'ASC']],
      limit,
      offset: (page - 1) * limit,
    });
    res.json(paginate(result, page, limit));
  }
);

// POST /users - TPO creates recruiter or TPO accounts (students self-register).
users.post(
  '/',
  validate({
    body: Joi.object({
      email: Joi.string().email().lowercase().trim().max(160).required(),
      password: Joi.string().min(8).max(72).pattern(/[A-Za-z]/).pattern(/\d/).required(),
      fullName: Joi.string().trim().min(2).max(120).required(),
      role: Joi.string().valid('RECRUITER', 'TPO_ADMIN').required(),
      companyId: Joi.when('role', { is: 'RECRUITER', then: Joi.number().integer().positive().required(), otherwise: Joi.forbidden() }),
      designation: Joi.string().trim().max(80).allow('', null),
    }),
  }),
  async (req, res) => {
    const b = req.valid.body;
    const role = await Role.findOne({ where: { name: b.role } });
    if (b.companyId && !(await Company.findByPk(b.companyId))) {
      throw ApiError.unprocessable('Unknown companyId', 'VALIDATION_ERROR', [{ field: 'companyId', message: 'company does not exist' }]);
    }
    const user = await sequelize.transaction(async (t) => {
      const u = await User.create(
        { email: b.email, fullName: b.fullName, passwordHash: await bcrypt.hash(b.password, env.bcryptRounds), roleId: role.id },
        { transaction: t }
      );
      if (b.role === 'RECRUITER') {
        await Recruiter.create({ userId: u.id, companyId: b.companyId, designation: b.designation || null }, { transaction: t });
      }
      return u;
    });
    audit(req, { action: 'USER_CREATED', entity: 'user', entityId: user.id, changes: { email: b.email, role: b.role, companyId: b.companyId } });
    const out = await User.findByPk(user.id, { include: [{ model: Role, as: 'role', attributes: ['name'] }] });
    res.status(201).location(`/api/v1/users/${user.id}`).json(out);
  }
);

// PATCH /users/:id - activate/deactivate or rename. Deactivation revokes every refresh token.
users.patch(
  '/:id',
  validate({
    params: idParam,
    body: Joi.object({ isActive: Joi.boolean(), fullName: Joi.string().trim().min(2).max(120) }).min(1),
  }),
  async (req, res) => {
    if (req.valid.params.id === req.user.id && req.valid.body.isActive === false) {
      throw ApiError.conflict('You cannot deactivate your own account', 'SELF_DEACTIVATION');
    }
    const user = await User.findByPk(req.valid.params.id);
    if (!user) throw ApiError.notFound('User');
    await sequelize.transaction(async (t) => {
      await user.update(req.valid.body, { transaction: t });
      if (req.valid.body.isActive === false) {
        await RefreshToken.update({ revokedAt: new Date() }, { where: { userId: user.id, revokedAt: null }, transaction: t });
      }
    });
    audit(req, { action: 'USER_UPDATED', entity: 'user', entityId: user.id, changes: req.valid.body });
    res.json(user);
  }
);

/* ================================================================ audit logs (MongoDB) */
const auditLogs = express.Router();
auditLogs.get(
  '/',
  authorize('audit:read'),
  validate({
    query: Joi.object({
      ...paginationSchema,
      action: Joi.string().trim().max(60),
      entity: Joi.string().trim().max(40),
      entityId: Joi.string().trim().max(40),
      actorId: Joi.number().integer(),
    }),
  }),
  async (req, res) => {
    const { page, limit, action, entity, entityId, actorId } = req.valid.query;
    const filter = {};
    if (action) filter.action = action;
    if (entity) filter.entity = entity;
    if (entityId) filter.entityId = entityId;
    if (actorId) filter.actorId = actorId;
    const [rows, count] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);
    res.json(paginate({ rows, count }, page, limit));
  }
);

/* ================================================================ notifications (MongoDB) */
const notifications = express.Router();
notifications.get(
  '/me',
  validate({ query: Joi.object({ ...paginationSchema, unreadOnly: Joi.boolean().default(false) }) }),
  async (req, res) => {
    const { page, limit, unreadOnly } = req.valid.query;
    const filter = { userId: req.user.id, ...(unreadOnly ? { readAt: null } : {}) };
    const [rows, count, unread] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ userId: req.user.id, readAt: null }),
    ]);
    const body = paginate({ rows, count }, page, limit);
    body.meta.unread = unread;
    res.json(body);
  }
);

notifications.patch(
  '/:id/read',
  validate({ params: Joi.object({ id: Joi.string().hex().length(24).required() }) }),
  async (req, res) => {
    const n = await Notification.findOneAndUpdate(
      { _id: req.valid.params.id, userId: req.user.id },
      { $set: { readAt: new Date() } },
      { new: true }
    ).lean();
    if (!n) throw ApiError.notFound('Notification');
    res.json(n);
  }
);

notifications.post('/me/read-all', async (req, res) => {
  const r = await Notification.updateMany({ userId: req.user.id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ updated: r.modifiedCount });
});

/* ================================================================ stats */
const stats = express.Router();
stats.get('/', authorize('stats:read'), async (req, res) => {
  const [byStatus, jobsByStatus, studentCount, placed, topCompanies] = await Promise.all([
    Application.findAll({ attributes: ['status', [fn('COUNT', col('id')), 'count']], group: ['status'], raw: true }),
    Job.findAll({ attributes: ['status', [fn('COUNT', col('id')), 'count']], group: ['status'], raw: true }),
    Student.count(),
    Application.count({ where: { status: 'OFFERED' }, distinct: true, col: 'student_id' }),
    sequelize.query(
      `SELECT c.name, COUNT(a.id)::int AS offers
         FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id
        WHERE a.status = 'OFFERED' GROUP BY c.name ORDER BY offers DESC LIMIT 5`,
      { type: sequelize.QueryTypes.SELECT }
    ),
  ]);
  const toMap = (rows) => Object.fromEntries(rows.map((r) => [r.status, Number(r.count)]));
  res.json({
    students: studentCount,
    studentsPlaced: placed,
    placementRate: studentCount ? Number(((placed / studentCount) * 100).toFixed(2)) : 0,
    applicationsByStatus: toMap(byStatus),
    jobsByStatus: toMap(jobsByStatus),
    topCompaniesByOffers: topCompanies,
  });
});

module.exports = { companies, users, auditLogs, notifications, stats };
