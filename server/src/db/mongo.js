'use strict';
const mongoose = require('mongoose');
const env = require('../config/env');
const logger = require('../config/logger');

// Do not queue queries while disconnected: fail immediately so the API can
// answer 503 instead of hanging for Mongoose's 10 s buffering timeout.
mongoose.set('bufferCommands', false);

const RETRY_MS = 15000;
let listenersAttached = false;

/** Redacts the password from a connection string before it is logged. */
function safeUri(uri) {
  return uri.replace(/\/\/([^:/@]+):([^@]+)@/, '//$1:****@');
}

async function connectMongo() {
  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('error', (err) => logger.error({ err: { name: err.name, message: err.message } }, 'MongoDB error'));
    mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
    mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  }
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 8000 });
  logger.info({ uri: safeUri(env.mongoUri) }, 'MongoDB connected');
}

/**
 * Keep trying to connect in the background. MongoDB only holds logs and
 * notifications, so the API serves requests meanwhile; once e.g. an Atlas IP
 * allow-list is fixed, the connection comes up without a redeploy.
 */
function connectMongoWithRetry() {
  connectMongo().catch((err) => {
    logger.error(
      { uri: safeUri(env.mongoUri), reason: err.message, code: err.code, retryInSeconds: RETRY_MS / 1000 },
      'MongoDB unavailable - audit logs/notifications disabled until it connects'
    );
    setTimeout(connectMongoWithRetry, RETRY_MS).unref();
  });
}

const isMongoUp = () => mongoose.connection.readyState === 1;

module.exports = { connectMongo, connectMongoWithRetry, isMongoUp, mongoose };
