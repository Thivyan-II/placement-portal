'use strict';
const mongoose = require('mongoose');
const env = require('../config/env');
const logger = require('../config/logger');

async function connectMongo() {
  mongoose.connection.on('error', (err) => logger.error({ err }, 'MongoDB error'));
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  logger.info('MongoDB connected');
}

module.exports = { connectMongo, mongoose };
