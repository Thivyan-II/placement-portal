'use strict';
require('dotenv').config({ quiet: true });

function required(name, fallback) {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT || 4000),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  db: {
    url: process.env.DATABASE_URL || '',
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE || 'placement_portal',
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '',
    ssl: process.env.PG_SSL === 'true',
  },
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/placement_portal',

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 7),
  },
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 12),
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 20),

  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  maxResumeBytes: Number(process.env.MAX_RESUME_BYTES || 2 * 1024 * 1024),

  logLevel: process.env.LOG_LEVEL || 'info',
};

if (env.isProd && env.jwt.accessSecret.length < 32) {
  throw new Error('JWT_ACCESS_SECRET must be at least 32 characters in production');
}

module.exports = env;
