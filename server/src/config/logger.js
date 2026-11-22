'use strict';
const pino = require('pino');
const env = require('./env');

// Structured JSON logs in production; pretty-printed in development.
const logger = pino({
  level: env.logLevel,
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.refreshToken'],
    censor: '[REDACTED]',
  },
  transport:
    !env.isProd && !env.isTest
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' } }
      : undefined,
});

module.exports = logger;
