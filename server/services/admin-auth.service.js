'use strict';

const crypto = require('crypto');
const config = require('../config');
const { uid } = require('../utils/ids');
const { unauthorized } = require('../utils/errors');
const { DuplicateKeyError } = require('../db/errors');

// ---------- password hashing (scrypt, built into Node) ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

// ---------- signed tokens (HMAC-SHA256) ----------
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

let dummyHashCache = null;
function getDummyHash() {
  if (!dummyHashCache) dummyHashCache = hashPassword('not-a-real-password'); // keeps timing similar when email does not exist
  return dummyHashCache;
}

function createAdminAuthService(store) {
  let ensured = false;
  let ensurePromise = null;

  return {
    findById: (id) => store.findAdminById(id),

    async login(body) {
      const email = String(body.email || '').trim();
      const admin = email ? await store.findAdminByEmail(email) : null;
      const ok = verifyPassword(String(body.password || ''), admin ? admin.passwordHash : getDummyHash());
      if (!admin || !ok) throw unauthorized('Incorrect email or password');
      const role = admin.role || (admin.email.toLowerCase() === config.adminEmail.toLowerCase() ? 'super_admin' : 'sub_admin');
      const company = admin.company || 'All';
      const terminal = admin.terminal || 'All';
      return {
        admin: {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          role,
          company,
          terminal,
          phone: admin.phone || '',
        },
        token: issueToken({ ...admin, role, company, terminal }),
      };
    },

    /** The .env file is the source of truth: changing ADMIN_PASSWORD changes the login. */
    async ensureAdmin(email, password) {
      if (ensured) return;
      if (ensurePromise) return ensurePromise;

      ensurePromise = (async () => {
        const row = await store.findAdminByEmail(email);
        if (!row) {
          try {
            await store.createAdmin({
              id: uid(),
              name: 'Super Admin',
              email,
              passwordHash: hashPassword(password),
              role: 'super_admin',
              company: 'All',
              terminal: 'All',
              phone: '0300-0000000',
              createdAt: new Date().toISOString(),
            });
          } catch (err) {
            if (!(err instanceof DuplicateKeyError)) throw err;
          }
        } else {
          if (!verifyPassword(password, row.passwordHash)) {
            await store.setAdminPassword(row.id, hashPassword(password));
          }
          if (!row.role || row.role !== 'super_admin') {
            if (store.updateAdmin) await store.updateAdmin(row.id, { role: 'super_admin', company: 'All', terminal: 'All' });
          }
        }

        // Seed initial sub-admins only if missing (single listAdmins check avoids extra roundtrips & hashing)
        const defaultSubAdmins = [
          {
            name: 'Bilal Khan (Al Munir Quetta Terminal Manager)',
            email: 'almunir.quetta@easetraveling.pk',
            password: 'Terminal@123',
            role: 'sub_admin',
            company: 'Al Munir',
            terminal: 'Saryab Road Terminal, Quetta',
            phone: '0300-1234567',
          },
          {
            name: 'Tariq Mahmood (Shandar Daiwoo Karachi Terminal Manager)',
            email: 'shandar.karachi@easetraveling.pk',
            password: 'Terminal@123',
            role: 'sub_admin',
            company: 'Shandar Daiwoo',
            terminal: 'Saddar Terminal, Karachi',
            phone: '0321-7654321',
          },
        ];

        const existingList = store.listAdmins ? await store.listAdmins() : [];
        const existingEmails = new Set(existingList.map((a) => String(a.email || '').toLowerCase()));

        for (const sub of defaultSubAdmins) {
          if (existingEmails.has(sub.email.toLowerCase())) continue;
          const existing = await store.findAdminByEmail(sub.email);
          if (!existing) {
            try {
              await store.createAdmin({
                id: uid(),
                name: sub.name,
                email: sub.email,
                passwordHash: hashPassword(sub.password),
                role: sub.role,
                company: sub.company,
                terminal: sub.terminal,
                phone: sub.phone,
                createdAt: new Date().toISOString(),
              });
            } catch (err) {
              if (!(err instanceof DuplicateKeyError)) throw err;
            }
          }
        }
        ensured = true;
      })().finally(() => {
        ensurePromise = null;
      });

      return ensurePromise;
    },

    async listAdmins() {
      if (!store.listAdmins) return [];
      return await store.listAdmins();
    },

    async createSubAdmin({ name, email, password, role = 'sub_admin', company = 'All', terminal = 'All', phone = '' }) {
      if (!name || !email || !password) throw new Error('Name, email, and password are required');
      const cleanEmail = email.trim().toLowerCase();
      const existing = await store.findAdminByEmail(cleanEmail);
      if (existing) throw new Error('An account with this email already exists');
      const newAdmin = {
        id: uid(),
        name: name.trim(),
        email: cleanEmail,
        passwordHash: hashPassword(password),
        role: role || 'sub_admin',
        company: company.trim() || 'All',
        terminal: terminal.trim() || 'All',
        phone: phone ? phone.trim() : '',
        createdAt: new Date().toISOString(),
      };
      await store.createAdmin(newAdmin);
      const { passwordHash: _omit, ...out } = newAdmin;
      return out;
    },

    async updateSubAdmin(id, data) {
      if (!store.updateAdmin) return null;
      const updateData = {};
      if (data.name) updateData.name = data.name.trim();
      if (data.email) updateData.email = data.email.trim().toLowerCase();
      if (data.role) updateData.role = data.role;
      if (data.company) updateData.company = data.company.trim();
      if (data.terminal) updateData.terminal = data.terminal.trim();
      if (data.phone !== undefined) updateData.phone = String(data.phone).trim();
      if (data.password) updateData.passwordHash = hashPassword(data.password);
      return await store.updateAdmin(id, updateData);
    },

    async deleteSubAdmin(id) {
      const admin = await store.findAdminById(id);
      if (!admin) throw new Error('Account not found');
      if (admin.email.toLowerCase() === config.adminEmail.toLowerCase() || admin.role === 'super_admin') {
        throw new Error('Super Admin account cannot be deleted');
      }
      return await store.deleteAdmin(id);
    },
  };
}

module.exports = { createAdminAuthService, readToken, hashPassword };
