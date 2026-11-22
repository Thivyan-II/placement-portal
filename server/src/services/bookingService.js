'use strict';
const { sequelize, InterviewSlot, SlotBooking, Application, Student } = require('../models');
const ApiError = require('../utils/ApiError');

/**
 * THE HARD SUBSYSTEM: booking a limited interview slot under contention.
 *
 * Many students may hit "Book" on the same slot at the same instant. Exactly
 * one must succeed; everyone else must receive a clean 409.
 *
 * Line of defence 1 - pessimistic row lock:
 *   SELECT ... FROM interview_slots WHERE id = $1 FOR UPDATE
 *   All concurrent bookers of the same slot queue on this lock. The first
 *   one checks the slot is free, inserts the booking and commits. Each waiter
 *   then acquires the lock, re-reads (READ COMMITTED sees the committed
 *   booking) and fails with SLOT_TAKEN.
 *
 * Line of defence 2 - UNIQUE(slot_id) on slot_bookings:
 *   Even if a code path forgot the lock, the database itself refuses a second
 *   booking row, and the error handler maps that to 409.
 *
 * The application row is also locked, so a student cannot book two slots of
 * the same job concurrently from two tabs (backed by UNIQUE(application_id)).
 */
async function bookSlot({ slotId, userId }) {
  return sequelize.transaction(async (t) => {
    const student = await Student.findOne({ where: { userId }, transaction: t });
    if (!student) throw ApiError.forbidden('Only students with a profile can book slots');

    const slot = await InterviewSlot.findByPk(slotId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!slot) throw ApiError.notFound('Interview slot');
    if (slot.startTime <= new Date()) {
      throw ApiError.conflict('This slot has already started or passed', 'SLOT_IN_PAST');
    }

    const application = await Application.findOne({
      where: { jobId: slot.jobId, studentId: student.id },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!application) {
      throw ApiError.conflict('You have not applied to this job', 'NOT_APPLIED');
    }
    if (application.status !== 'SHORTLISTED') {
      throw ApiError.conflict(
        `Only shortlisted candidates can book a slot (your application is ${application.status})`,
        'NOT_SHORTLISTED'
      );
    }

    const taken = await SlotBooking.findOne({ where: { slotId: slot.id }, transaction: t });
    if (taken) throw ApiError.conflict('Sorry, this slot was just booked by another candidate', 'SLOT_TAKEN');

    const existing = await SlotBooking.findOne({ where: { applicationId: application.id }, transaction: t });
    if (existing) {
      throw ApiError.conflict('You already have a slot booked for this job; cancel it first', 'ALREADY_BOOKED', {
        bookingId: existing.id,
        slotId: existing.slotId,
      });
    }

    const booking = await SlotBooking.create({ slotId: slot.id, applicationId: application.id }, { transaction: t });
    return { booking, slot, application, student };
  });
}

async function cancelBooking({ bookingId, userId }) {
  return sequelize.transaction(async (t) => {
    // Lock the booking row alone: PostgreSQL refuses FOR UPDATE across the
    // nullable side of the LEFT JOINs that `include` would generate.
    const booking = await SlotBooking.findByPk(bookingId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!booking) throw ApiError.notFound('Booking');
    const [slot, application] = await Promise.all([
      InterviewSlot.findByPk(booking.slotId, { transaction: t }),
      Application.findByPk(booking.applicationId, { include: [{ model: Student, as: 'student' }], transaction: t }),
    ]);
    if (application.student.userId !== userId) throw ApiError.forbidden('You can only cancel your own booking');
    if (slot.startTime <= new Date()) {
      throw ApiError.conflict('Cannot cancel a slot that has already started', 'SLOT_IN_PAST');
    }
    await booking.destroy({ transaction: t });
    return booking;
  });
}

module.exports = { bookSlot, cancelBooking };
