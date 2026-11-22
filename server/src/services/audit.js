'use strict';
const AuditLog = require('../mongo/AuditLog');
const Notification = require('../mongo/Notification');
const logger = require('../config/logger');

/**
 * Writes to MongoDB happen *after* the SQL transaction has committed and are
 * deliberately fire-and-forget: a logging outage must never roll back or fail
 * a placement operation. Failures are themselves logged with the request ID.
 */
function audit(req, { action, entity, entityId, changes }) {
  AuditLog.create({
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action,
    entity,
    entityId: String(entityId),
    changes,
    requestId: req.id,
    ip: req.ip,
  }).catch((err) => logger.error({ err, requestId: req.id, action }, 'Failed to write audit log'));
}

function notify(userId, { type, title, message, data }) {
  Notification.create({ userId, type, title, message, data }).catch((err) =>
    logger.error({ err, userId, type }, 'Failed to write notification')
  );
}

module.exports = { audit, notify };
