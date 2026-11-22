'use strict';
const { Sequelize } = require('sequelize');
const env = require('../config/env');
const logger = require('../config/logger');

const common = {
  dialect: 'postgres',
  logging: (sql) => logger.trace({ sql }, 'sql'),
  pool: { max: 10, min: 0, idle: 10000, acquire: 30000 },
  define: { underscored: true, timestamps: true },
  dialectOptions: env.db.ssl ? { ssl: { require: true, rejectUnauthorized: false } } : {},
};

const sequelize = env.db.url
  ? new Sequelize(env.db.url, common)
  : new Sequelize(env.db.database, env.db.user, env.db.password, {
      ...common,
      host: env.db.host,
      port: env.db.port,
    });

module.exports = sequelize;
