'use strict';
const { mongoose } = require('../db/mongo');

/**
 * Append-only audit trail. One immutable document per state-changing action.
 * Lives in MongoDB because it is high-volume, schema-flexible (the `changes`
 * payload differs per action) and never participates in a transaction.
 */
const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: Number, index: true },
    actorRole: String,
    action: { type: String, required: true, index: true }, // e.g. APPLICATION_STATUS_CHANGED
    entity: { type: String, required: true }, // e.g. application
    entityId: { type: String, required: true },
    changes: { type: mongoose.Schema.Types.Mixed },
    requestId: String,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, collection: 'audit_logs' }
);

auditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });

// Enforce immutability at the ODM layer: updates and deletes are refused.
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne']) {
  auditLogSchema.pre(op, function refuse() {
    throw new Error('Audit logs are append-only');
  });
}

module.exports = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
