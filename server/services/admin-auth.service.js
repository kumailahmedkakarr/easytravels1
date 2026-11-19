'use strict';

const crypto = require('crypto');
const config = require('../config');
const logger = require('../utils/logger');
const { uid } = require('../utils/ids');
const { unauthorized, forbidden, badRequest, notFound, conflict } = require('../utils/errors');
const { DuplicateKeyError, DatabaseUnavailableError } = require('../db/errors');
const { isSuperAdmin, defaultPermissionsForRole, normalizePermissionsMap, PERMISSION_KEYS } = require('../utils/permissions');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  try {
    const candidate = crypto.scryptSync(String(password || ''), salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const sign = (body) => crypto.createHmac('sha256', config.authSecret).update(body).digest('base64url');

function issueToken(admin) {
  const role = admin.role || 'super_admin';
  const company = admin.company || 'All';
  const terminal = admin.terminal || 'All';
  const body = b64({ sub: admin.id, role: 'admin', adminRole: role, company, terminal, exp: Date.now() + config.tokenTtlMs });
  return `${body}.${sign(body)}`;
}

function readToken(token) {
  const [body, signature] = String(token || '').split('.');
  if (!body || !signature) return null;
  const good = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return payload.exp > Date.now() ? payload : null;
  } catch { return null; }
}

const ADMIN_COOKIE_NAME = 'et_admin_session';

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSecureRequest(req) {
  const proto = String((req && req.headers && req.headers['x-forwarded-proto']) || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  if (req && req.socket && req.socket.encrypted) return true;
  const host = String((req && req.headers && req.headers.host) || '').toLowerCase();
  if (config.isProduction && host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return true;
  return false;
}

function buildAdminCookie(token, req, maxAgeSeconds = Math.max(60, Math.floor(config.tokenTtlMs / 1000))) {
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function buildClearAdminCookie(req) {
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

let dummyHashCache = null;
function getDummyHash() {
  if (!dummyHashCache) dummyHashCache = hashPassword('not-a-real-password');
  return dummyHashCache;
}

function adminBelongsToCompanyScope(adminRecord, allowedCompanyIds = [], allowedCompanyNames = []) {
  if (!adminRecord) return false;
  if (String(adminRecord.role || '').toLowerCase() === 'super_admin') return false;
  const recIds = Array.isArray(adminRecord.companyIds) ? adminRecord.companyIds : [];
  if (recIds.some((id) => allowedCompanyIds.includes(id))) return true;
  const recCompany = String(adminRecord.company || '').toLowerCase();
  return allowedCompanyNames.some((n) => recCompany && (recCompany === n.toLowerCase() || recCompany.includes(n.toLowerCase())));
}

function createAdminAuthService(store) {
  let ensured = false;
  let ensurePromise = null;

  async function hydrateAccess(admin) {
    if (!admin) return { companyIds: [], companyNames: [], permissions: {} };
    if (typeof store.getAdminAccessProfile === 'function') {
      return await store.getAdminAccessProfile(admin);
    }
    return {
      companyIds: [],
      companyNames: admin.company && admin.company !== 'All' ? [admin.company] : [],
      permissions: normalizePermissionsMap(admin.role, []),
    };
  }

  return {
    findById: (id) => store.findAdminById(id),
    getAdminAccessProfile: (admin) => hydrateAccess(admin),

    async login(body) {
      const email = String((body && body.email) || '').trim();
      const admin = email ? await store.findAdminByEmail(email) : null;
      const ok = verifyPassword(String((body && body.password) || ''), admin ? admin.passwordHash : getDummyHash());
      if (!admin || !ok) throw unauthorized('Incorrect email or password');
      if (String(admin.status || 'Active').toLowerCase() === 'suspended') {
        throw forbidden('This administrator account is currently suspended');
      }
      const role = admin.role || (admin.email.toLowerCase() === config.adminEmail.toLowerCase() ? 'super_admin' : 'sub_admin');
      const company = admin.company || 'All';
      const terminal = admin.terminal || 'All';
      const access = await hydrateAccess({ ...admin, role, company });
      return {
        admin: {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          role,
          company,
          terminal,
          phone: admin.phone || '',
          status: admin.status || 'Active',
          companyIds: access.companyIds,
          companyNames: access.companyNames,
          permissions: access.permissions,
        },
        token: issueToken({ ...admin, role, company, terminal }),
      };
    },

    async ensureAdmin(email, password) {
      if (ensured) return;
      if (ensurePromise) return ensurePromise;

      ensurePromise = (async () => {
        const defaultSubAdmins = [
          {
            id: 'adm-sub-almunir',
            name: 'Bilal Khan (Al Munir Quetta Terminal Manager)',
            email: 'almunir.quetta@easetraveling.pk',
            password: 'Terminal@123',
            role: 'sub_admin',
            company: 'Al Munir',
            companyIds: ['comp-1'],
            terminal: 'Saryab Road Terminal, Quetta',
            phone: '0300-1234567',
          },
          {
            id: 'adm-sub-shandar',
            name: 'Tariq Mahmood (Shandar Daiwoo Karachi Terminal Manager)',
            email: 'shandar.karachi@easetraveling.pk',
            password: 'Terminal@123',
            role: 'sub_admin',
            company: 'Shandar Daiwoo',
            companyIds: ['comp-2'],
            terminal: 'Saddar Terminal, Karachi',
            phone: '0321-7654321',
          },
        ];

        const [row, ...subRows] = await Promise.all([
          store.findAdminByEmail(email),
          ...defaultSubAdmins.map((sub) => store.findAdminByEmail(sub.email)),
        ]);

        if (!row) {
          try {
            await store.createAdmin({
              id: 'adm-super-1',
              name: 'Super Admin',
              email,
              passwordHash: hashPassword(password),
              role: 'super_admin',
              company: 'All',
              terminal: 'All',
              phone: '0300-0000000',
              status: 'Active',
              createdAt: new Date().toISOString(),
            });
          } catch (err) {
            if (!(err instanceof DuplicateKeyError)) throw err;
          }
        } else {
          const hasExplicitEnvPassword = Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim());
          const hasValidStoredHash = Boolean(row.passwordHash && String(row.passwordHash).includes(':'));
          if (!hasValidStoredHash || (hasExplicitEnvPassword && !verifyPassword(password, row.passwordHash))) {
            await store.setAdminPassword(row.id, hashPassword(password));
          }
          if (!row.role || row.role !== 'super_admin') {
            if (store.updateAdmin) await store.updateAdmin(row.id, { role: 'super_admin', company: 'All', terminal: 'All' });
          }
        }

        for (let i = 0; i < defaultSubAdmins.length; i++) {
          if (subRows[i]) continue;
          const sub = defaultSubAdmins[i];
          try {
            await store.createAdmin({
              id: sub.id,
              name: sub.name,
              email: sub.email,
              passwordHash: hashPassword(sub.password),
              role: sub.role,
              company: sub.company,
              companyIds: sub.companyIds,
              terminal: sub.terminal,
              phone: sub.phone,
              status: 'Active',
              createdAt: new Date().toISOString(),
            });
          } catch (err) {
            if (err instanceof DuplicateKeyError) continue;
            if (err instanceof DatabaseUnavailableError) throw err;
            logger.warn(`[admin-auth] Skipped default sub-admin seed (${sub.email}): ${err && err.message ? err.message.slice(0, 120) : 'unknown error'}`);
          }
        }
        ensured = true;
      })().finally(() => {
        ensurePromise = null;
      });

      return ensurePromise;
    },

    async listAdmins(requester = null) {
      if (!store.listAdmins) return [];
      const list = await store.listAdmins();
      if (!requester || isSuperAdmin(requester)) {
        return list;
      }
      // Sub-admin / Staff: strictly hide Super Admins and admins from other companies!
      return list.filter((a) => adminBelongsToCompanyScope(a, requester.companyIds || [], requester.companyNames || []));
    },

    async createSubAdmin(data = {}, requester = null) {
      const { name, email, password, role = 'sub_admin', company = 'All', companyIds = [], terminal = 'All', phone = '', permissions = null } = data;
      if (!name || !email || !password) throw badRequest('Name, email, and password are required');
      if (String(password).length < 6) throw badRequest('Password must be at least 6 characters');

      const requestedRole = String(role || 'sub_admin').toLowerCase();
      if (requestedRole === 'super_admin') {
        throw forbidden('Additional Super Admin accounts cannot be created through this endpoint');
      }
      if (requester && !isSuperAdmin(requester)) {
        if (requestedRole !== 'staff' && requestedRole !== 'operator_staff') {
          throw forbidden('Sub-Admins can only create staff accounts within their assigned company');
        }
      }

      const cleanEmail = email.trim().toLowerCase();
      const existing = await store.findAdminByEmail(cleanEmail);
      if (existing) throw conflict('An account with this email already exists');

      let resolvedCompanyIds = Array.isArray(companyIds) ? companyIds.filter(Boolean) : [];
      if (requester && !isSuperAdmin(requester)) {
        const allowed = requester.companyIds || [];
        if (!resolvedCompanyIds.length && allowed.length) resolvedCompanyIds = [allowed[0]];
        if (!resolvedCompanyIds.length || resolvedCompanyIds.some((cid) => !allowed.includes(cid))) {
          throw forbidden('You can only assign staff to your own transport company');
        }
      }

      let primaryCompanyName = String(company || '').trim() || 'All';
      if (resolvedCompanyIds.length && typeof store.listCompanies === 'function') {
        const allComp = await store.listCompanies();
        const match = allComp.find((c) => c.id === resolvedCompanyIds[0]);
        if (match) primaryCompanyName = match.name;
      }

      const newAdmin = {
        id: uid(),
        name: name.trim(),
        email: cleanEmail,
        passwordHash: hashPassword(password),
        role: requestedRole || 'sub_admin',
        company: primaryCompanyName,
        companyIds: resolvedCompanyIds,
        terminal: String(terminal || '').trim() || 'All',
        phone: phone ? String(phone).trim() : '',
        status: 'Active',
        createdAt: new Date().toISOString(),
      };
      await store.createAdmin(newAdmin);

      if (typeof store.setAdminPermissions === 'function') {
        const permMap = {};
        const defaultSet = new Set(defaultPermissionsForRole(newAdmin.role));
        for (const k of PERMISSION_KEYS) {
          permMap[k] = permissions && typeof permissions === 'object' ? Boolean(permissions[k]) : defaultSet.has(k);
        }
        if (requester && !isSuperAdmin(requester)) {
          // Sub-admin cannot grant any permission they do not hold themselves
          for (const k of PERMISSION_KEYS) {
            if (!requester.permissions || !requester.permissions[k]) permMap[k] = false;
          }
        }
        await store.setAdminPermissions(newAdmin.id, permMap, requester ? requester.email : 'system');
      }

      const access = await hydrateAccess(newAdmin);
      const { passwordHash: _omit, ...out } = newAdmin;
      return {
        ...out,
        companyIds: access.companyIds,
        companyNames: access.companyNames,
        permissions: access.permissions,
      };
    },

    async updateSubAdmin(id, data = {}, requester = null) {
      if (!store.updateAdmin) return null;
      const target = await store.findAdminById(id);
      if (!target) throw notFound('Admin account not found');

      if (isSuperAdmin(target)) {
        if (!requester || !isSuperAdmin(requester)) {
          throw forbidden('Sub-Admins cannot access or modify Super Admin accounts');
        }
      }

      if (requester && !isSuperAdmin(requester)) {
        const access = await hydrateAccess(target);
        const inScope = adminBelongsToCompanyScope({ ...target, ...access }, requester.companyIds || [], requester.companyNames || []);
        if (!inScope) throw forbidden('You cannot modify administrators outside your assigned company');
        if (data.role && data.role !== target.role) {
          throw forbidden('Only Super Admin can change administrator roles');
        }
      }

      const updateData = {};
      if (data.name) updateData.name = data.name.trim();
      if (data.email) updateData.email = data.email.trim().toLowerCase();
      if (data.role && data.role !== 'super_admin') updateData.role = data.role;
      if (data.company) updateData.company = data.company.trim();
      if (data.terminal) updateData.terminal = data.terminal.trim();
      if (data.status && ['Active', 'Suspended'].includes(data.status)) updateData.status = data.status;
      if (data.phone !== undefined) updateData.phone = String(data.phone).trim();
      if (data.password) updateData.passwordHash = hashPassword(data.password);

      await store.updateAdmin(id, updateData);

      if (Array.isArray(data.companyIds) && requester && isSuperAdmin(requester) && typeof store.setAdminCompanies === 'function') {
        await store.setAdminCompanies(id, data.companyIds, updateData.role || target.role);
      }
      if (data.permissions && typeof data.permissions === 'object' && requester && isSuperAdmin(requester) && typeof store.setAdminPermissions === 'function') {
        await store.setAdminPermissions(id, data.permissions, requester.email);
      }

      const refreshed = await store.findAdminById(id);
      const access = await hydrateAccess(refreshed);
      const { passwordHash: _omit, ...out } = refreshed;
      return { ...out, ...access };
    },

    async assignCompanies(adminId, companyIds = [], requester = null) {
      if (!requester || !isSuperAdmin(requester)) {
        throw forbidden('Only Super Admin can assign transport companies to sub-admins');
      }
      const target = await store.findAdminById(adminId);
      if (!target) throw notFound('Administrator account not found');
      if (isSuperAdmin(target)) throw badRequest('Super Admin already has access to all companies');
      if (typeof store.setAdminCompanies !== 'function') throw badRequest('Company assignment unavailable');
      const ids = await store.setAdminCompanies(adminId, companyIds, target.role);
      const access = await hydrateAccess(await store.findAdminById(adminId));
      return { adminId, companyIds: ids, companyNames: access.companyNames };
    },

    async updatePermissions(adminId, permissionMap = {}, requester = null) {
      if (!requester || !isSuperAdmin(requester)) {
        throw forbidden('Only Super Admin can modify role permissions');
      }
      if (requester.id === adminId) {
        throw badRequest('Cannot override Super Admin permissions');
      }
      const target = await store.findAdminById(adminId);
      if (!target) throw notFound('Administrator account not found');
      if (isSuperAdmin(target)) throw badRequest('Super Admin always holds full permissions');
      if (typeof store.setAdminPermissions !== 'function') throw badRequest('Permission store unavailable');
      const updated = await store.setAdminPermissions(adminId, permissionMap, requester.email);
      return { adminId, permissions: updated };
    },

    async deleteSubAdmin(id, requester = null) {
      const admin = await store.findAdminById(id);
      if (!admin) throw notFound('Account not found');
      if (admin.email.toLowerCase() === config.adminEmail.toLowerCase() || isSuperAdmin(admin)) {
        throw forbidden('Super Admin account cannot be deleted');
      }
      if (requester && !isSuperAdmin(requester)) {
        const access = await hydrateAccess(admin);
        if (!adminBelongsToCompanyScope({ ...admin, ...access }, requester.companyIds || [], requester.companyNames || [])) {
          throw forbidden('Cannot delete accounts outside your assigned company');
        }
        if (requester.id === id) throw forbidden('Cannot delete your own account');
      }
      return await store.deleteAdmin(id);
    },
  };
}

module.exports = {
  createAdminAuthService,
  readToken,
  hashPassword,
  verifyPassword,
  ADMIN_COOKIE_NAME,
  parseCookies,
  isSecureRequest,
  buildAdminCookie,
  buildClearAdminCookie,
};
