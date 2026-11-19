'use strict';

const { readToken, ADMIN_COOKIE_NAME, parseCookies } = require('../services/admin-auth.service');
const { unauthorized, forbidden } = require('../utils/errors');
const { hasPermission, isSuperAdmin } = require('../utils/permissions');

/**
 * Authenticates admin tokens via HttpOnly cookie or Bearer header, hydrates company scopes
 * and fine-grained RBAC permissions, and exposes reusable middleware guards.
 */
function createAuthMiddleware(adminAuth) {
  const requireAdmin = async (ctx) => {
    const header = (ctx.req && ctx.req.headers && ctx.req.headers.authorization) || '';
    const bearerToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const cookies = parseCookies(ctx.req && ctx.req.headers && ctx.req.headers.cookie);
    const cookieToken = cookies[ADMIN_COOKIE_NAME] || '';
    const isAdminPayload = (p) => Boolean(p && (p.role === 'admin' || p.adminRole));
    const bearerPayload = bearerToken ? readToken(bearerToken) : null;
    const cookiePayload = cookieToken ? readToken(cookieToken) : null;
    const payload = isAdminPayload(bearerPayload)
      ? bearerPayload
      : (isAdminPayload(cookiePayload) ? cookiePayload : null);
    if (!payload) {
      throw unauthorized('Please sign in again');
    }

    const admin = await adminAuth.findById(payload.sub);
    if (!admin) throw unauthorized('Session is invalid or expired');
    if (String(admin.status || 'Active').toLowerCase() === 'archived') {
      throw unauthorized('Administrator account is no longer active');
    }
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
