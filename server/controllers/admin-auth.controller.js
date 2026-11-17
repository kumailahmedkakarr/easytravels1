'use strict';

const { buildAdminCookie, buildClearAdminCookie } = require('../services/admin-auth.service');

module.exports = (adminAuth) => ({
  login: async (ctx) => {
    const result = await adminAuth.login(ctx.body);
    if (ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildAdminCookie(result.token, ctx.req));
    }
    return {
      admin: result.admin,
      authenticated: true,
      token: result.token,
    };
  },
  logout: async (ctx) => {
    if (ctx.res && typeof ctx.res.setHeader === 'function') {
      ctx.res.setHeader('Set-Cookie', buildClearAdminCookie(ctx.req));
    }
    return { success: true };
  },
  me: (ctx) => ({
    authenticated: true,
    admin: {
      id: ctx.admin.id,
      name: ctx.admin.name,
      email: ctx.admin.email,
      role: ctx.admin.role || 'super_admin',
      company: ctx.admin.company || 'All',
      terminal: ctx.admin.terminal || 'All',
      phone: ctx.admin.phone || '',
      companyIds: ctx.admin.companyIds || [],
      companyNames: ctx.admin.companyNames || [],
      permissions: ctx.admin.permissions || {},
    },
  }),
});
