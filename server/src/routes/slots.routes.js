'use strict';
const express = require('express');
const Joi = require('joi');
const { InterviewSlot, SlotBooking, Job, Company, Application } = require('../models');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const { authorize } = require('../middleware/authorize');
const { loadManageableJob, studentForUser } = require('../services/scope');
const { bookSlot, cancelBooking } = require('../services/bookingService');
const { audit, notify } = require('../services/audit');

const slotsRouter = express.Router();
const bookingsRouter = express.Router();
const idParam = Joi.object({ id: Joi.number().integer().positive().required() });

/**
 * POST /slots/:id/booking - book an interview slot (the transaction-protected operation).
 *   201 booked
 *   409 SLOT_TAKEN | ALREADY_BOOKED | NOT_SHORTLISTED | NOT_APPLIED | SLOT_IN_PAST
 */
slotsRouter.post('/:id/booking', authorize('slot:book'), validate({ params: idParam }), async (req, res) => {
  const { booking, slot, application } = await bookSlot({ slotId: req.valid.params.id, userId: req.user.id });
  req.log.info({ slotId: slot.id, bookingId: booking.id }, 'slot booked');
  audit(req, { action: 'SLOT_BOOKED', entity: 'interview_slot', entityId: slot.id, changes: { bookingId: booking.id, applicationId: application.id } });
  const job = await Job.findByPk(slot.jobId);
  notify(req.user.id, {
    type: 'SLOT_BOOKED',
    title: 'Interview booked',
    message: `Your interview for "${job.title}" is booked for ${slot.startTime.toISOString()}`,
    data: { slotId: slot.id, jobId: job.id },
  });
  res.status(201).json({ id: booking.id, slotId: slot.id, applicationId: application.id, createdAt: booking.createdAt, slot });
});

// DELETE /slots/:id - recruiter withdraws an unbooked slot.
slotsRouter.delete('/:id', authorize('slot:manage'), validate({ params: idParam }), async (req, res) => {
  const slot = await InterviewSlot.findByPk(req.valid.params.id, { include: [{ model: SlotBooking, as: 'booking' }] });
  if (!slot) throw ApiError.notFound('Interview slot');
  await loadManageableJob(req, slot.jobId);
  if (slot.booking) throw ApiError.conflict('This slot is booked by a candidate and cannot be deleted', 'SLOT_BOOKED');
  await slot.destroy();
  audit(req, { action: 'SLOT_DELETED', entity: 'interview_slot', entityId: slot.id });
  res.status(204).end();
});

// GET /bookings/me - a student's booked interviews.
bookingsRouter.get('/me', authorize('slot:book'), async (req, res) => {
  const student = await studentForUser(req.user.id);
  if (!student) throw ApiError.notFound('Student profile');
  const bookings = await SlotBooking.findAll({
    include: [
      { model: Application, as: 'application', where: { studentId: student.id }, attributes: ['id', 'status', 'jobId'] },
      {
        model: InterviewSlot,
        as: 'slot',
        include: [{ model: Job, as: 'job', attributes: ['id', 'title'], include: [{ model: Company, as: 'company', attributes: ['name'] }] }],
      },
    ],
    order: [[{ model: InterviewSlot, as: 'slot' }, 'startTime', 'ASC']],
  });
  res.json({ data: bookings });
});

// DELETE /bookings/:id - student cancels their own booking, freeing the slot.
bookingsRouter.delete('/:id', authorize('slot:book'), validate({ params: idParam }), async (req, res) => {
  const booking = await cancelBooking({ bookingId: req.valid.params.id, userId: req.user.id });
  audit(req, { action: 'SLOT_BOOKING_CANCELLED', entity: 'interview_slot', entityId: booking.slotId, changes: { bookingId: booking.id } });
  res.status(204).end();
});

module.exports = { slotsRouter, bookingsRouter };
