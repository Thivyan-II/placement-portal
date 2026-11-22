'use strict';
const fs = require('fs');
const path = require('path');
const express = require('express');
const Joi = require('joi');
const { Op } = require('sequelize');
const { Student, User, BRANCHES } = require('../models');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const { authorize, can } = require('../middleware/authorize');
const { resumeUpload, verifyPdfSignature, resumeDir } = require('../middleware/upload');
const { paginationSchema, sortSchema, toOrder, paginate } = require('../utils/pagination');
const { audit } = require('../services/audit');

const router = express.Router();

const USER_ATTRS = ['id', 'email', 'fullName', 'isActive'];
const idParam = Joi.object({ id: Joi.number().integer().positive().required() });

const SORTS = { cgpa: 'cgpa', rollNo: 'rollNo', batch: 'batch', backlogs: 'backlogs', createdAt: 'createdAt' };

const schemas = {
  list: Joi.object({
    ...paginationSchema,
    // ?branch=CSE or ?branch=CSE,IT
    branch: Joi.string()
      .custom((v, h) => {
        const list = v.split(',').map((s) => s.trim().toUpperCase());
        if (list.some((b) => !BRANCHES.includes(b))) return h.message(`branch must be one of ${BRANCHES.join(', ')}`);
        return list;
      }),
    batch: Joi.number().integer().min(2000).max(2100),
    minCgpa: Joi.number().min(0).max(10),
    maxBacklogs: Joi.number().integer().min(0),
    hasResume: Joi.boolean(),
    q: Joi.string().trim().max(60),
    sort: sortSchema(Object.keys(SORTS), '-cgpa'),
  }),
  // PUT = full replacement of the fields a student owns. Both are required.
  putMe: Joi.object({
    fullName: Joi.string().trim().min(2).max(120).required(),
    phone: Joi.string().pattern(/^\+?\d{10,14}$/).allow(null, '').required(),
  }),
  // PATCH = partial update of academic fields by the TPO. At least one is required.
  patchAcademic: Joi.object({
    cgpa: Joi.number().min(0).max(10).precision(2),
    backlogs: Joi.number().integer().min(0).max(50),
    branch: Joi.string().valid(...BRANCHES),
    batch: Joi.number().integer().min(2000).max(2100),
  }).min(1),
};

function serialize(student) {
  const s = student.toJSON();
  const { resumePath, ...rest } = s;
  return { ...rest, hasResume: Boolean(resumePath) };
}

async function loadOwnStudent(userId) {
  const student = await Student.findOne({ where: { userId }, include: [{ model: User, as: 'user', attributes: USER_ATTRS }] });
  if (!student) throw ApiError.notFound('Student profile');
  return student;
}

/* ---------------------------------------------------------- own profile */

router.get('/me', authorize('profile:read_own'), async (req, res) => {
  res.json(serialize(await loadOwnStudent(req.user.id)));
});

router.put('/me', authorize('profile:update_own'), validate({ body: schemas.putMe }), async (req, res) => {
  const student = await loadOwnStudent(req.user.id);
  const { fullName, phone } = req.valid.body;
  await User.update({ fullName }, { where: { id: req.user.id } });
  await student.update({ phone: phone || null });
  audit(req, { action: 'PROFILE_UPDATED', entity: 'student', entityId: student.id, changes: { fullName, phone } });
  res.json(serialize(await loadOwnStudent(req.user.id)));
});

router.post('/me/resume', authorize('resume:upload'), resumeUpload, verifyPdfSignature, async (req, res) => {
  const student = await loadOwnStudent(req.user.id);
  const previous = student.resumePath;
  await student.update({
    resumePath: req.file.filename,
    resumeOriginalName: req.file.originalname.slice(0, 255),
    resumeUploadedAt: new Date(),
  });
  if (previous) fs.unlink(path.join(resumeDir, previous), () => {});
  audit(req, {
    action: 'RESUME_UPLOADED',
    entity: 'student',
    entityId: student.id,
    changes: { originalName: req.file.originalname, size: req.file.size },
  });
  res.status(201).json({
    message: 'Resume uploaded',
    resumeOriginalName: student.resumeOriginalName,
    resumeUploadedAt: student.resumeUploadedAt,
    size: req.file.size,
  });
});

/* ---------------------------------------------------------- directory (recruiter / TPO) */

router.get('/', authorize('student:read'), validate({ query: schemas.list }), async (req, res) => {
  const { page, limit, sort, branch, batch, minCgpa, maxBacklogs, hasResume, q } = req.valid.query;
  const where = {};
  if (branch) where.branch = branch.length === 1 ? branch[0] : { [Op.in]: branch };
  if (batch) where.batch = batch;
  if (minCgpa !== undefined) where.cgpa = { [Op.gte]: minCgpa };
  if (maxBacklogs !== undefined) where.backlogs = { [Op.lte]: maxBacklogs };
  if (hasResume !== undefined) where.resumePath = hasResume ? { [Op.ne]: null } : null;
  if (q) {
    where[Op.or] = [{ rollNo: { [Op.iLike]: `${q}%` } }, { '$user.full_name$': { [Op.iLike]: `%${q}%` } }];
  }

  const result = await Student.findAndCountAll({
    where,
    include: [{ model: User, as: 'user', attributes: USER_ATTRS }],
    order: [...toOrder(sort, SORTS, '-cgpa'), ['id', 'ASC']],
    limit,
    offset: (page - 1) * limit,
  });
  res.json(paginate({ rows: result.rows.map(serialize), count: result.count }, page, limit));
});

router.get('/:id', authorize('student:read'), validate({ params: idParam }), async (req, res) => {
  const student = await Student.findByPk(req.valid.params.id, { include: [{ model: User, as: 'user', attributes: USER_ATTRS }] });
  if (!student) throw ApiError.notFound('Student');
  res.json(serialize(student));
});

router.patch('/:id', authorize('student:update'), validate({ params: idParam, body: schemas.patchAcademic }), async (req, res) => {
  const student = await Student.findByPk(req.valid.params.id, { include: [{ model: User, as: 'user', attributes: USER_ATTRS }] });
  if (!student) throw ApiError.notFound('Student');
  const before = { cgpa: student.cgpa, backlogs: student.backlogs, branch: student.branch, batch: student.batch };
  await student.update(req.valid.body);
  audit(req, { action: 'ACADEMIC_RECORD_UPDATED', entity: 'student', entityId: student.id, changes: { before, after: req.valid.body } });
  res.json(serialize(student));
});

/**
 * Resumes are personal data, so they are NOT served from a public static
 * folder. This route streams the file only to the owner or to a user holding
 * student:read (recruiters / TPO).
 */
router.get('/:id/resume', validate({ params: idParam }), async (req, res) => {
  const student = await Student.findByPk(req.valid.params.id);
  if (!student) throw ApiError.notFound('Student');
  if (student.userId !== req.user.id && !can(req, 'student:read')) throw ApiError.forbidden();
  if (!student.resumePath) throw ApiError.notFound('Resume');
  const file = path.join(resumeDir, path.basename(student.resumePath));
  if (!fs.existsSync(file)) throw ApiError.notFound('Resume file');
  res.type('application/pdf');
  res.set('Content-Disposition', `inline; filename="${(student.resumeOriginalName || 'resume.pdf').replace(/[^\w.-]/g, '_')}"`);
  res.sendFile(file);
});

module.exports = router;
