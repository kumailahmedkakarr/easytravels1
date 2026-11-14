'use strict';

const { readToken } = require('../services/admin-auth.service');
const { unauthorized, forbidden } = require('../utils/errors');
const { hasPermission, isSuperAdmin } = require('../utils/permissions');

/**
 * Authenticates admin Bearer tokens, hydrates company scopes & fine-grained RBAC permissions,
 * and exposes reusable middleware guards (`requireAdmin`, `requirePermission`, `requireSuperAdmin`).
 */
function createAuthMiddleware(adminAuth) {
  const requireAdmin = async (ctx) => {
    const header = ctx.req.headers.authorization || '';
    const payload = header.startsWith('Bearer ') ? readToken(header.slice(7)) : null;
    const admin = payload && (payload.role === 'admin' || payload.adminRole)
      ? await adminAuth.findById(payload.sub)
      : null;
    if (!admin) throw unauthorized();
    if (String(admin.status || 'Active').toLowerCase() === 'suspended') {
      throw forbidden('Your administrator account is suspended');
    }

    const access = typeof adminAuth.getAdminAccessProfile === 'function'
      ? await adminAuth.getAdminAccessProfile(admin)
      : {
        companyIds: [],
        companyNames: admin.company && admin.company !== 'All' ? [admin.company] : [],
        permissions: {},
      };

    ctx.admin = {
      ...admin,
      role: admin.role || payload.adminRole || 'super_admin',
      company: admin.company || payload.company || 'All',
      terminal: admin.terminal || payload.terminal || 'All',
      companyIds: access.companyIds || [],
      companyNames: access.companyNames || [],
      permissions: access.permissions || {},
    };
  };

  const requirePermission = (permissionKey) => async (ctx) => {
    if (!ctx.admin) await requireAdmin(ctx);
    if (!hasPermission(ctx.admin, permissionKey)) {
      throw forbidden(`You do not have permission to perform this action (${permissionKey})`);
    }
  };

  const requireAnyPermission = (keys = []) => async (ctx) => {
    if (!ctx.admin) await requireAdmin(ctx);
    if (!isSuperAdmin(ctx.admin) && !keys.some((k) => hasPermission(ctx.admin, k))) {
      throw forbidden(`You do not have permission to access this resource`);
    }
  };

  const requireSuperAdmin = async (ctx) => {
    if (!ctx.admin) await requireAdmin(ctx);
    if (!isSuperAdmin(ctx.admin)) {
      throw forbidden('Only Super Administrators can access this resource');
    }
  };

  return { requireAdmin, requirePermission, requireAnyPermission, requireSuperAdmin };
}

module.exports = { createAuthMiddleware };
