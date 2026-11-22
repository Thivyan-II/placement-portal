'use strict';
const { Role, Permission } = require('../models');

/**
 * Role -> Set<permission code>, loaded from role_permissions and cached briefly
 * so that authorisation does not cost a join on every request.
 */
const TTL_MS = 60 * 1000;
const cache = new Map(); // roleId -> { perms, at }

async function getPermissionsForRole(roleId) {
  const hit = cache.get(roleId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.perms;
  const role = await Role.findByPk(roleId, {
    include: [{ model: Permission, as: 'permissions', attributes: ['code'], through: { attributes: [] } }],
  });
  const perms = new Set(role ? role.permissions.map((p) => p.code) : []);
  cache.set(roleId, { perms, at: Date.now() });
  return perms;
}

function clearPermissionCache() {
  cache.clear();
}

module.exports = { getPermissionsForRole, clearPermissionCache };
