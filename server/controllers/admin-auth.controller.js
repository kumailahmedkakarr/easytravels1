'use strict';

module.exports = (adminAuth) => ({
  login: (ctx) => adminAuth.login(ctx.body),
  me: (ctx) => ({
    admin: {
      id: ctx.admin.id,
      name: ctx.admin.name,
      email: ctx.admin.email,
      role: ctx.admin.role || 'super_admin',
      company: ctx.admin.company || 'All',
      terminal: ctx.admin.terminal || 'All',
      phone: ctx.admin.phone || '',
    },
  }),
});
