'use strict';
const express = require('express');
const Joi = require('joi');
const { Op } = require('sequelize');
const {
  sequelize,
  Job,
  JobBranch,
  Company,
  Application,
  Student,
  User,
  InterviewSlot,
  SlotBooking,
  BRANCHES,
  JOB_STATUSES,
  APPLICATION_STATUSES,
} = require('../models');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const { authorize, can } = require('../middleware/authorize');
const { paginationSchema, sortSchema, toOrder, paginate } = require('../utils/pagination');
const { recruiterCompanyId, studentForUser, loadManageableJob, eligibilityProblems } = require('../services/scope');
const { audit, notify } = require('../services/audit');

const router = express.Router();
const idParam = Joi.object({ id: Joi.number().integer().positive().required() });

const JOB_SORTS = { deadline: 'deadline', ctcLpa: 'ctcLpa', createdAt: 'createdAt', title: 'title' };
const APP_SORTS = { createdAt: 'createdAt', updatedAt: 'updatedAt', cgpa: ['student', 'cgpa'], status: 'status' };

const jobBody = {
  title: Joi.string().trim().min(3).max(120),
  description: Joi.string().trim().min(10).max(5000),
  location: Joi.string().trim().max(120).allow('', null),
  ctcLpa: Joi.number().positive().max(9999).precision(2),
  minCgpa: Joi.number().min(0).max(10).precision(2),
  maxBacklogs: Joi.number().integer().min(0).max(50),
  batch: Joi.number().integer().min(2000).max(2100),
  deadline: Joi.date().iso().greater('now'),
  branches: Joi.array().items(Joi.string().valid(...BRANCHES)).min(1).unique(),
};

const schemas = {
  list: Joi.object({
    ...paginationSchema,
    status: Joi.string().valid(...JOB_STATUSES),
    companyId: Joi.number().integer().positive(),
    batch: Joi.number().integer(),
    minCtc: Joi.number().min(0),
    branch: Joi.string().valid(...BRANCHES),
    q: Joi.string().trim().max(60),
    eligibleOnly: Joi.boolean().default(false),
    sort: sortSchema(Object.keys(JOB_SORTS), 'deadline'),
  }),
  // POST and PUT: every field required (PUT replaces the whole representation).
  full: Joi.object({
    ...Object.fromEntries(Object.entries(jobBody).map(([k, v]) => [k, k === 'location' ? v : v.required()])),
    companyId: Joi.number().integer().positive(), // only honoured for TPO; recruiters use their own company
  }),
  // PATCH: partial update limited to fields that do not change eligibility.
  patch: Joi.object({
    description: jobBody.description,
    location: jobBody.location,
    deadline: jobBody.deadline,
  }).min(1),
  review: Joi.object({
    decision: Joi.string().valid('APPROVE', 'REJECT').required(),
    note: Joi.string().trim().max(500).allow(''),
  }),
  applications: Joi.object({
    ...paginationSchema,
    status: Joi.string().valid(...APPLICATION_STATUSES),
    sort: sortSchema(Object.keys(APP_SORTS), '-createdAt'),
  }),
  slot: Joi.object({
    startTime: Joi.date().iso().greater('now').required(),
    endTime: Joi.date().iso().greater(Joi.ref('startTime')).required(),
    mode: Joi.string().valid('ONLINE', 'ONSITE').default('ONLINE'),
    location: Joi.string().trim().max(200).allow('', null),
  }),
};

const jobInclude = [
  { model: Company, as: 'company', attributes: ['id', 'name', 'industry', 'website'] },
  { model: JobBranch, as: 'branches', attributes: ['branch'] },
];

function serializeJob(job, extra = {}) {
  const j = job.toJSON();
  return { ...j, branches: (j.branches || []).map((b) => b.branch).sort(), ...extra };
}

/** Who can see which jobs: students only OPEN ones, recruiters their own company's, TPO everything. */
async function visibilityFilter(req) {
  if (can(req, 'job:approve')) return {};
  if (can(req, 'job:create')) {
    const companyId = await recruiterCompanyId(req.user.id);
    return { companyId: companyId ?? -1 };
  }
  return { status: 'OPEN' };
}

/* ---------------------------------------------------------- list / read */

router.get('/', authorize('job:read'), validate({ query: schemas.list }), async (req, res) => {
  const { page, limit, sort, status, companyId, batch, minCtc, branch, q, eligibleOnly } = req.valid.query;
  const where = { ...(await visibilityFilter(req)) };
  if (status && where.status === undefined) where.status = status;
  if (companyId && where.companyId === undefined) where.companyId = companyId;
  if (batch) where.batch = batch;
  if (minCtc !== undefined) where.ctcLpa = { [Op.gte]: minCtc };
  if (q) where.title = { [Op.iLike]: `%${q}%` };

  let branchFilter = branch;
  let student = null;
  if (eligibleOnly && can(req, 'application:create')) {
    student = await studentForUser(req.user.id);
    if (student) {
      where.batch = student.batch;
      where.minCgpa = { [Op.lte]: student.cgpa };
      where.maxBacklogs = { [Op.gte]: student.backlogs };
      branchFilter = student.branch;
    }
  }
  if (branchFilter) {
    where.id = {
      [Op.in]: sequelize.literal(`(SELECT job_id FROM job_branches WHERE branch = ${sequelize.escape(branchFilter)})`),
    };
  }

  const result = await Job.findAndCountAll({
    where,
    include: jobInclude,
    order: [...toOrder(sort, JOB_SORTS, 'deadline'), ['id', 'ASC']],
    limit,
    offset: (page - 1) * limit,
    distinct: true, // count jobs, not job x branch rows
  });

  // Students also see whether they already applied to each listed job.
  let appliedMap = new Map();
  if (can(req, 'application:create')) {
    student = student || (await studentForUser(req.user.id));
    if (student && result.rows.length) {
      const apps = await Application.findAll({
        where: { studentId: student.id, jobId: result.rows.map((j) => j.id) },
        attributes: ['id', 'jobId', 'status'],
      });
      appliedMap = new Map(apps.map((a) => [a.jobId, { id: a.id, status: a.status }]));
    }
  }

  res.json(
    paginate(
      { rows: result.rows.map((j) => serializeJob(j, can(req, 'application:create') ? { myApplication: appliedMap.get(j.id) || null } : {})), count: result.count },
      page,
      limit
    )
  );
});

router.get('/:id', authorize('job:read'), validate({ params: idParam }), async (req, res) => {
  const job = await Job.findOne({ where: { id: req.valid.params.id, ...(await visibilityFilter(req)) }, include: jobInclude });
  if (!job) throw ApiError.notFound('Job');
  const extra = {};
  if (can(req, 'application:create')) {
    const student = await studentForUser(req.user.id);
    if (student) {
      const app = await Application.findOne({ where: { jobId: job.id, studentId: student.id }, attributes: ['id', 'status'] });
      extra.myApplication = app || null;
      extra.eligibility = eligibilityProblems(student, job, job.branches.map((b) => b.branch));
    }
  }
  res.json(serializeJob(job, extra));
});

/* ---------------------------------------------------------- create / update */

async function resolveCompanyForWrite(req, bodyCompanyId) {
  if (can(req, 'job:approve') && bodyCompanyId) {
    if (!(await Company.findByPk(bodyCompanyId))) throw ApiError.unprocessable('Unknown companyId', 'VALIDATION_ERROR');
    return bodyCompanyId;
  }
  const companyId = await recruiterCompanyId(req.user.id);
  if (!companyId) throw ApiError.forbidden('Your account is not linked to a company');
  return companyId;
}

router.post('/', authorize('job:create'), validate({ body: schemas.full }), async (req, res) => {
  const { branches, companyId: bodyCompanyId, ...fields } = req.valid.body;
  const companyId = await resolveCompanyForWrite(req, bodyCompanyId);

  const job = await sequelize.transaction(async (t) => {
    const created = await Job.create({ ...fields, companyId, createdById: req.user.id, status: 'PENDING_APPROVAL' }, { transaction: t });
    await JobBranch.bulkCreate(branches.map((branch) => ({ jobId: created.id, branch })), { transaction: t });
    return created;
  });

  audit(req, { action: 'JOB_CREATED', entity: 'job', entityId: job.id, changes: req.valid.body });
  const full = await Job.findByPk(job.id, { include: jobInclude });
  res.status(201).location(`/api/v1/jobs/${job.id}`).json(serializeJob(full));
});

// PUT replaces the whole posting. Allowed only before approval (or after rejection), and sends it back for review.
router.put('/:id', authorize('job:update_own'), validate({ params: idParam, body: schemas.full }), async (req, res) => {
  const job = await loadManageableJob(req, req.valid.params.id);
  if (!['PENDING_APPROVAL', 'REJECTED'].includes(job.status)) {
    throw ApiError.conflict(`A job that is ${job.status} cannot be replaced; use PATCH for deadline/description changes`, 'INVALID_JOB_STATE');
  }
  const { branches, companyId: _ignored, ...fields } = req.valid.body;
  await sequelize.transaction(async (t) => {
    await job.update({ ...fields, location: fields.location ?? null, status: 'PENDING_APPROVAL', reviewedById: null, reviewedAt: null }, { transaction: t });
    await JobBranch.destroy({ where: { jobId: job.id }, transaction: t });
    await JobBranch.bulkCreate(branches.map((branch) => ({ jobId: job.id, branch })), { transaction: t });
  });
  audit(req, { action: 'JOB_REPLACED', entity: 'job', entityId: job.id, changes: req.valid.body });
  res.json(serializeJob(await Job.findByPk(job.id, { include: jobInclude })));
});

// PATCH changes only the supplied, non-eligibility fields.
router.patch('/:id', authorize('job:update_own'), validate({ params: idParam, body: schemas.patch }), async (req, res) => {
  const job = await loadManageableJob(req, req.valid.params.id);
  if (job.status === 'CLOSED') throw ApiError.conflict('Closed jobs cannot be edited', 'INVALID_JOB_STATE');
  await job.update(req.valid.body);
  audit(req, { action: 'JOB_UPDATED', entity: 'job', entityId: job.id, changes: req.valid.body });
  res.json(serializeJob(await Job.findByPk(job.id, { include: jobInclude })));
});

// PATCH /jobs/:id/approval - TPO approves or rejects a pending posting.
router.patch('/:id/approval', authorize('job:approve'), validate({ params: idParam, body: schemas.review }), async (req, res) => {
  const { decision, note } = req.valid.body;
  const to = decision === 'APPROVE' ? 'OPEN' : 'REJECTED';
  // Conditional update: only succeeds if the job is still pending (no lost update between two reviewers).
  const [count] = await Job.update(
    { status: to, reviewedById: req.user.id, reviewedAt: new Date() },
    { where: { id: req.valid.params.id, status: 'PENDING_APPROVAL' } }
  );
  const job = await Job.findByPk(req.valid.params.id, { include: jobInclude });
  if (!job) throw ApiError.notFound('Job');
  if (count === 0) throw ApiError.conflict(`Job is ${job.status}; only PENDING_APPROVAL jobs can be reviewed`, 'INVALID_JOB_STATE');

  audit(req, { action: decision === 'APPROVE' ? 'JOB_APPROVED' : 'JOB_REJECTED', entity: 'job', entityId: job.id, changes: { from: 'PENDING_APPROVAL', to, note } });
  notify(job.createdById, {
    type: 'JOB_REVIEWED',
    title: `Job ${decision === 'APPROVE' ? 'approved' : 'rejected'}`,
    message: `"${job.title}" was ${decision === 'APPROVE' ? 'approved and is now open to students' : 'rejected'}${note ? `: ${note}` : ''}`,
    data: { jobId: job.id },
  });
  res.json(serializeJob(job));
});

// PATCH /jobs/:id/close - recruiter stops accepting applications.
router.patch('/:id/close', authorize('job:update_own'), validate({ params: idParam }), async (req, res) => {
  const job = await loadManageableJob(req, req.valid.params.id);
  if (job.status !== 'OPEN') throw ApiError.conflict(`Only OPEN jobs can be closed (job is ${job.status})`, 'INVALID_JOB_STATE');
  await job.update({ status: 'CLOSED' });
  audit(req, { action: 'JOB_CLOSED', entity: 'job', entityId: job.id, changes: { from: 'OPEN', to: 'CLOSED' } });
  res.json(serializeJob(await Job.findByPk(job.id, { include: jobInclude })));
});

/* ---------------------------------------------------------- applications under a job */

router.post('/:id/applications', authorize('application:create'), validate({ params: idParam }), async (req, res) => {
  const student = await studentForUser(req.user.id);
  if (!student) throw ApiError.forbidden('Only students can apply');
  const job = await Job.findByPk(req.valid.params.id, { include: jobInclude });
  if (!job || job.status === 'PENDING_APPROVAL' || job.status === 'REJECTED') throw ApiError.notFound('Job');
  if (job.status !== 'OPEN') throw ApiError.conflict('This job is no longer accepting applications', 'JOB_CLOSED');
  if (job.deadline <= new Date()) throw ApiError.conflict('The application deadline has passed', 'DEADLINE_PASSED');
  if (!student.resumePath) throw ApiError.unprocessable('Upload your resume before applying', 'RESUME_REQUIRED');

  const problems = eligibilityProblems(student, job, job.branches.map((b) => b.branch));
  if (problems.length) throw ApiError.unprocessable('You do not meet the eligibility criteria', 'NOT_ELIGIBLE', problems);

  const existing = await Application.findOne({ where: { jobId: job.id, studentId: student.id } });
  if (existing) throw ApiError.conflict('You have already applied to this job', 'ALREADY_APPLIED', { applicationId: existing.id });

  // The UNIQUE(job_id, student_id) index still protects against a double-click race; the error handler maps it to 409.
  const application = await Application.create({ jobId: job.id, studentId: student.id });
  audit(req, { action: 'APPLICATION_CREATED', entity: 'application', entityId: application.id, changes: { jobId: job.id } });
  notify(job.createdById, {
    type: 'NEW_APPLICATION',
    title: 'New application',
    message: `${req.user.fullName} applied to "${job.title}"`,
    data: { jobId: job.id, applicationId: application.id },
  });
  res.status(201).location(`/api/v1/applications/${application.id}`).json(application);
});

router.get(
  '/:id/applications',
  authorize.any('application:read_job', 'application:read_all'),
  validate({ params: idParam, query: schemas.applications }),
  async (req, res) => {
    const job = await loadManageableJob(req, req.valid.params.id, { globalPermission: 'application:read_all' });
    const { page, limit, sort, status } = req.valid.query;
    const where = { jobId: job.id };
    if (status) where.status = status;
    const result = await Application.findAndCountAll({
      where,
      include: [
        {
          model: Student,
          as: 'student',
          attributes: ['id', 'rollNo', 'branch', 'batch', 'cgpa', 'backlogs', 'resumePath'],
          include: [{ model: User, as: 'user', attributes: ['id', 'fullName', 'email'] }],
        },
        { model: SlotBooking, as: 'booking', include: [{ model: InterviewSlot, as: 'slot' }] },
      ],
      order: [...toOrder(sort, APP_SORTS, '-createdAt'), ['id', 'ASC']],
      limit,
      offset: (page - 1) * limit,
    });
    const rows = result.rows.map((a) => {
      const j = a.toJSON();
      j.student.hasResume = Boolean(j.student.resumePath);
      delete j.student.resumePath;
      return j;
    });
    res.json(paginate({ rows, count: result.count }, page, limit));
  }
);

/* ---------------------------------------------------------- interview slots under a job */

router.get('/:id/slots', authorize('slot:read'), validate({ params: idParam }), async (req, res) => {
  const job = await Job.findByPk(req.valid.params.id);
  if (!job) throw ApiError.notFound('Job');
  const manager = can(req, 'slot:manage') || can(req, 'application:read_all');
  if (can(req, 'slot:manage') && !can(req, 'application:read_all')) await loadManageableJob(req, job.id);

  let myApplicationId = null;
  if (can(req, 'slot:book')) {
    const student = await studentForUser(req.user.id);
    const app = student && (await Application.findOne({ where: { jobId: job.id, studentId: student.id } }));
    if (!app) throw ApiError.forbidden('Slots are visible only to applicants of this job');
    myApplicationId = app.id;
  }

  const slots = await InterviewSlot.findAll({
    where: { jobId: job.id },
    include: [
      {
        model: SlotBooking,
        as: 'booking',
        include: manager
          ? [{ model: Application, as: 'application', attributes: ['id', 'status'], include: [{ model: Student, as: 'student', attributes: ['id', 'rollNo'], include: [{ model: User, as: 'user', attributes: ['fullName', 'email'] }] }] }]
          : [],
      },
    ],
    order: [['startTime', 'ASC'], ['id', 'ASC']],
  });

  res.json({
    data: slots.map((s) => {
      const j = s.toJSON();
      const out = { id: j.id, jobId: j.jobId, startTime: j.startTime, endTime: j.endTime, mode: j.mode, location: j.location, isBooked: Boolean(j.booking) };
      if (manager) out.booking = j.booking;
      else {
        out.bookedByMe = Boolean(j.booking && j.booking.applicationId === myApplicationId);
        if (out.bookedByMe) out.bookingId = j.booking.id;
        else if (!out.isBooked) delete out.location; // meeting links only for the booked candidate
      }
      return out;
    }),
  });
});

router.post('/:id/slots', authorize('slot:manage'), validate({ params: idParam, body: schemas.slot }), async (req, res) => {
  const job = await loadManageableJob(req, req.valid.params.id);
  if (!['OPEN', 'CLOSED'].includes(job.status)) {
    throw ApiError.conflict('Slots can only be published for approved jobs', 'INVALID_JOB_STATE');
  }
  const slot = await InterviewSlot.create({ ...req.valid.body, jobId: job.id, createdById: req.user.id });
  audit(req, { action: 'SLOT_CREATED', entity: 'interview_slot', entityId: slot.id, changes: req.valid.body });
  res.status(201).location(`/api/v1/slots/${slot.id}`).json(slot);
});

module.exports = router;
