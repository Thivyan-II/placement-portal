'use strict';
const express = require('express');
const authenticate = require('../middleware/authenticate');
const requireMongo = require('../middleware/requireMongo');
const authRoutes = require('./auth.routes');
const studentRoutes = require('./students.routes');
const jobRoutes = require('./jobs.routes');
const applicationRoutes = require('./applications.routes');
const { slotsRouter, bookingsRouter } = require('./slots.routes');
const admin = require('./admin.routes');

/** Version 1 of the API, mounted at /api/v1. */
const v1 = express.Router();

v1.use('/auth', authRoutes);

// Everything below requires a valid access token.
v1.use(authenticate);
v1.use('/students', studentRoutes);
v1.use('/jobs', jobRoutes);
v1.use('/applications', applicationRoutes);
v1.use('/slots', slotsRouter);
v1.use('/bookings', bookingsRouter);
v1.use('/companies', admin.companies);
v1.use('/users', admin.users);
v1.use('/audit-logs', requireMongo, admin.auditLogs);
v1.use('/notifications', requireMongo, admin.notifications);
v1.use('/stats', admin.stats);

module.exports = v1;
