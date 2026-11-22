'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const pinoHttp = require('pino-http');
const swaggerUi = require('swagger-ui-express');
const yaml = require('js-yaml');

const env = require('./config/env');
const logger = require('./config/logger');
const requestId = require('./middleware/requestId');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const { apiLimiter } = require('./middleware/rateLimiters');
const { sequelize } = require('./models');
const { mongoose } = require('./db/mongo');
const v1 = require('./routes');

const app = express();

// Behind Render/Railway's proxy the client IP is in X-Forwarded-For; needed for correct rate limiting.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(requestId);
app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.id,
    customProps: (req) => ({ requestId: req.id, userId: req.user?.id }),
    customLogLevel: (req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    serializers: {
      req: (req) => ({ method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  })
);

app.use(helmet());

/**
 * CORS: an explicit allow-list from CORS_ORIGINS, never "*".
 * Tokens travel in the Authorization header (not cookies), so credentials
 * mode is not needed. X-Request-Id is exposed so the client can show it in
 * error messages for support.
 */
app.use(
  cors({
    origin(origin, cb) {
      // Allow same-origin / server-to-server / Postman (no Origin header).
      if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Location', 'RateLimit', 'RateLimit-Policy'],
    maxAge: 600,
  })
);

app.use(express.json({ limit: '100kb' }));

// Health check (used by Render and docker-compose).
app.get('/health', async (req, res) => {
  let postgres = 'up';
  try {
    await sequelize.authenticate();
  } catch {
    postgres = 'down';
  }
  const mongo = mongoose.connection.readyState === 1 ? 'up' : 'down';
  res.status(postgres === 'up' ? 200 : 503).json({ status: postgres === 'up' ? 'ok' : 'degraded', postgres, mongo, uptime: process.uptime() });
});

// OpenAPI documentation. Swagger UI needs inline scripts, so helmet's CSP is relaxed on this path only.
const openapi = yaml.load(fs.readFileSync(path.join(__dirname, 'docs', 'openapi.yaml'), 'utf8'));
app.get('/api/docs.json', (req, res) => res.json(openapi));
app.use(
  '/api/docs',
  helmet({ contentSecurityPolicy: { directives: { 'script-src': ["'self'", "'unsafe-inline'"], 'img-src': ["'self'", 'data:'] } } }),
  swaggerUi.serve,
  swaggerUi.setup(openapi, { customSiteTitle: 'Placement Portal API' })
);

app.get('/', (req, res) => res.json({ name: 'Campus Placement Portal API', version: 'v1', docs: '/api/docs', health: '/health' }));

app.use('/api/v1', apiLimiter, v1);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
