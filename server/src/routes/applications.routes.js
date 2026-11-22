'use strict';
const express = require('express');
const Joi = require('joi');
const {
  sequelize,
  Application,
  Job,
  Company,
  Student,
  User,
  SlotBooking,
  InterviewSlot,
  APPLICATION_STATUSES,
} = require('../models');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const { authorize, can } = require('../middleware/authorize');
const { paginationSchema, sortSchema, toOrder, paginate } = require('../utils/pagination');
const { canTransition, allowedNext } = require('../services/applicationStateMachine');
const { recruiterCompanyId, studentForUser } = require('../services/scope');
const { audit, notify } = require('../services/audit');

const router = express.Router();
const idParam = Joi.object({ id: Joi.number().integer().positive().required() });
const SORTS = { createdAt: 'createdAt', updatedAt: 'updatedAt', status: 'status' };

const listSchema = Joi.object({
  ...paginationSchema,
  status: Joi.string().valid(...APPLICATION_STATUSES),
  jobId: Joi.number().integer().positive(),
  sort: sortSchema(Object.keys(SORTS), '-createdAt'),
});

const jobInclude = {
  model: Job,
  as: 'job',
  attributes: ['id', 'title', 'ctcLpa', 'location', 'status', 'deadline', 'companyId'],
  include: [{ model: Company, as: 'company', attributes: ['id', 'name'] }],
};
const bookingInclude = { model: SlotBooking, as: 'booking', include: [{ model: InterviewSlot, as: 'slot' }] };

// GET /applications/me - a student's own applications.
router.get('/me', authorize('application:read_own'), validate({ query: listSchema }), async (req, res) => {
  const student = await studentForUser(req.user.id);
  if (!student) throw ApiError.notFound('Student profile');
  const { page, limit, sort, status, jobId } = req.valid.query;
  const where = { studentId: student.id };
  if (status) where.status = status;
  if (jobId) where.jobId = jobId;
  const result = await Application.findAndCountAll({
    where,
    include: [jobInclude, bookingInclude],
    order: [...toOrder(sort, SORTS, '-createdAt'), ['id', 'ASC']],
    limit,
    offset: (page - 1) * limit,
  });
  res.json(paginate(result, page, limit));
});

// GET /applications - every application (TPO).
router.get('/', authorize('application:read_all'), validate({ query: listSchema }), async (req, res) => {
  const { page, limit, sort, status, jobId } = req.valid.query;
  const where = {};
  if (status) where.status = status;
  if (jobId) where.jobId = jobId;
  const result = await Application.findAndCountAll({
    where,
    include: [
      jobInclude,
      {
        model: Student,
        as: 'student',
        attributes: ['id', 'rollNo', 'branch', 'batch', 'cgpa'],
        include: [{ model: User, as: 'user', attributes: ['fullName', 'email'] }],
      },
    ],
    order: [...toOrder(sort, SORTS, '-createdAt'), ['id', 'ASC']],
    limit,
    offset: (page - 1) * limit,
  });
  res.json(paginate(result, page, limit));
});

// GET /applications/:id - owner student, recruiter of the job's company, or TPO.
router.get('/:id', validate({ params: idParam }), async (req, res) => {
  const app = await Application.findByPk(req.valid.params.id, {
    include: [
      jobInclude,
      bookingInclude,
      {
        model: Student,
        as: 'student',
        attributes: ['id', 'userId', 'rollNo', 'branch', 'batch', 'cgpa', 'backlogs'],
        include: [{ model: User, as: 'user', attributes: ['fullName', 'email'] }],
      },
    ],
  });
  if (!app) throw ApiError.notFound('Application');
  const isOwner = can(req, 'application:read_own') && app.student.userId === req.user.id;
  const isRecruiter = can(req, 'application:read_job') && (await recruiterCompanyId(req.user.id)) === app.job.companyId;
  if (!isOwner && !isRecruiter && !can(req, 'application:read_all')) throw ApiError.forbidden();
  res.json({ ...app.toJSON(), allowedNext: allowedNext(app.status) });
});

/**
 * PATCH /applications/:id/status - move an application through the state machine.
 *   200 on success
 *   403 if the caller lacks the permission, or is a recruiter of another company
 *   409 INVALID_TRANSITION if the move is not allowed from the current state
 *   409 STALE_STATE if someone else changed it between our read and write
 */
router.patch(
  '/:id/status',
  authorize('application:transition'),
  validate({
    params: idParam,
    body: Joi.object({
      status: Joi.string().valid(...APPLICATION_STATUSES).required(),
      note: Joi.string().trim().max(500).allow(''),
    }),
  }),
  async (req, res) => {
    const { status: to, note } = req.valid.body;

    const { app, from, releasedSlotId } = await sequelize.transaction(async (t) => {
      const app = await Application.findByPk(req.valid.params.id, {
        include: [{ model: Job, as: 'job' }, { model: Student, as: 'student' }],
        transaction: t,
      });
      if (!app) throw ApiError.notFound('Application');

      // Contextual check: a recruiter may only act on applications to their own company's jobs.
      if (!can(req, 'application:read_all')) {
        const companyId = await recruiterCompanyId(req.user.id);
        if (companyId !== app.job.companyId) throw ApiError.forbidden('This application belongs to another company');
      }

      const from = app.status;
      if (!canTransition(from, to)) {
        const next = allowedNext(from);
        throw ApiError.conflict(
          `Cannot move an application from ${from} to ${to}. ${next.length ? `Allowed: ${next.join(', ')}` : `${from} is a final state`}.`,
          'INVALID_TRANSITION',
          { from, to, allowed: next }
        );
      }

      // Compare-and-set: only update if the status is still what we validated against.
      const [count] = await Application.update({ status: to }, { where: { id: app.id, status: from }, transaction: t });
      if (count === 0) throw ApiError.conflict('The application was changed by someone else; reload and try again', 'STALE_STATE');

      // A rejected candidate releases any interview slot they were holding.
      let releasedSlotId = null;
      if (to === 'REJECTED') {
        const booking = await SlotBooking.findOne({ where: { applicationId: app.id }, transaction: t });
        if (booking) {
          releasedSlotId = booking.slotId;
          await booking.destroy({ transaction: t });
        }
      }
      return { app, from, releasedSlotId };
    });

    audit(req, {
      action: 'APPLICATION_STATUS_CHANGED',
      entity: 'application',
      entityId: app.id,
      changes: { from, to, note, releasedSlotId },
    });
    notify(app.student.userId, {
      type: 'APPLICATION_STATUS',
      title: `Application ${to.toLowerCase()}`,
      message: `Your application for "${app.job.title}" is now ${to}${to === 'SHORTLISTED' ? ' - book an interview slot' : ''}${note ? `. Note: ${note}` : ''}`,
      data: { applicationId: app.id, jobId: app.jobId, status: to },
    });

    const fresh = await Application.findByPk(app.id, { include: [jobInclude, bookingInclude] });
    res.json({ ...fresh.toJSON(), allowedNext: allowedNext(to) });
  }
);

module.exports = router;
