'use strict';
const env = require('./config/env');
const logger = require('./config/logger');
const app = require('./app');
const { sequelize } = require('./models');
const { connectMongoWithRetry, mongoose } = require('./db/mongo');

async function start() {
  await sequelize.authenticate();
  logger.info('PostgreSQL connected');

  // MongoDB holds only logs/notifications; the API serves requests without it
  // and keeps retrying in the background.
  connectMongoWithRetry();

  const server = app.listen(env.port, () => logger.info(`API listening on http://localhost:${env.port} (docs: /api/docs)`));

  const shutdown = (signal) => {
    logger.info({ signal }, 'Shutting down');
    server.close(async () => {
      await Promise.allSettled([sequelize.close(), mongoose.disconnect()]);
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled promise rejection'));

start().catch((err) => {
  logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});
