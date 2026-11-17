'use strict';

/**
 * In-memory / JSON-file store (used in local dev without DB and test suites).
 * Mirrors sql-store.js 1:1 for bookings, seat locks, multi-company catalog,
 * visual seat layouts, route stops, payments, RBAC permissions, and audit logs.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { conflict } = require('../utils/errors');
const { bookingRef, uid } = require('../utils/ids');
const { phoneKey } = require('../utils/phone');
const {
  DEFAULT_BUS_TYPES,
  DEFAULT_COMPANIES,
  DEFAULT_TERMINALS,
  DEFAULT_ROUTES,
  DEFAULT_SEAT_LAYOUTS,
  DEFAULT_BUSES,
  DEFAULT_SCHEDULES,
  DEFAULT_CARS,
  DEFAULT_SETTINGS,
  buildSeatsFromLayout,
} = require('../data/default-platform-seed');
const { PERMISSION_KEYS, normalizePermissionsMap } = require('../utils/permissions');

const clone = (v) => (v == null ? v : structuredClone(v));

function createMemoryStore({ file = null } = {}) {
  let data = {
    admins: [],
    companyAdmins: [],
    adminPermissions: [],
    companies: [],
    terminals: [],
    busTypes: [],
    routes: [],
    seatLayouts: [],
    buses: [],
    schedules: [],
    cars: [],
    bookings: [],
    payments: [],
    slots: {},
    messages: [],
    auditLogs: [],
    settings: {},
  };

  let seeded = false;

  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
    fs.renameSync(`${file}.tmp`, file);
  };

  const ensureCatalogSeeded = () => {
    if (seeded) return;
    let changed = false;

    if (!Array.isArray(data.busTypes)) { data.busTypes = []; changed = true; }
    if (!Array.isArray(data.companies)) { data.companies = []; changed = true; }
    if (!Array.isArray(data.terminals)) { data.terminals = []; changed = true; }
    if (!Array.isArray(data.routes)) { data.routes = []; changed = true; }
    if (!Array.isArray(data.seatLayouts)) { data.seatLayouts = []; changed = true; }
    if (!Array.isArray(data.buses)) { data.buses = []; changed = true; }
    if (!Array.isArray(data.schedules)) { data.schedules = []; changed = true; }
    if (!Array.isArray(data.cars)) { data.cars = []; changed = true; }
    if (!data.settings || !Object.keys(data.settings).length) { data.settings = clone(DEFAULT_SETTINGS); changed = true; }
    if (!Array.isArray(data.companyAdmins)) data.companyAdmins = [];
    if (!Array.isArray(data.adminPermissions)) data.adminPermissions = [];
    if (!Array.isArray(data.payments)) data.payments = [];
    if (!Array.isArray(data.auditLogs)) data.auditLogs = [];

    const btIds = new Set(data.busTypes.map((x) => x.id));
    const btNames = new Set(data.busTypes.map((x) => String(x.name || '').trim().toLowerCase()));
    for (const bt of DEFAULT_BUS_TYPES) {
      const k = bt.name.trim().toLowerCase();
      if (!btIds.has(bt.id) && !btNames.has(k)) {
        data.busTypes.push(clone(bt));
        btIds.add(bt.id);
        btNames.add(k);
        changed = true;
      }
    }

    const compIds = new Set(data.companies.map((c) => c.id));
    const compIdByName = new Map(data.companies.map((c) => [String(c.name || '').trim().toLowerCase(), c.id]));
    for (const c of DEFAULT_COMPANIES) {
      const k = c.name.trim().toLowerCase();
      if (!compIds.has(c.id) && !compIdByName.has(k)) {
        data.companies.push(clone(c));
        compIds.add(c.id);
        compIdByName.set(k, c.id);
        changed = true;
      }
    }
    const resolveCompId = (defaultCompId, opName) => {
      const key = String(opName || '').trim().toLowerCase();
      if (key && compIdByName.has(key)) return compIdByName.get(key);
      return defaultCompId || null;
    };

    const termIds = new Set(data.terminals.map((t) => t.id));
    const termKeys = new Set(
      data.terminals.map((t) => `${String(t.company || '').toLowerCase()}|${String(t.city || '').toLowerCase()}|${String(t.name || '').toLowerCase()}`),
    );
    for (const t of DEFAULT_TERMINALS) {
      const tk = `${t.company.toLowerCase()}|${t.city.toLowerCase()}|${t.name.toLowerCase()}`;
      if (!termIds.has(t.id) && !termKeys.has(tk)) {
        data.terminals.push({ ...clone(t), companyId: resolveCompId(t.companyId, t.company) });
        termIds.add(t.id);
        termKeys.add(tk);
        changed = true;
      }
    }

    const routeIds = new Set(data.routes.map((r) => r.id));
    const routeIdByCities = new Map(
      data.routes.map((r) => [`${String(r.mode || 'bus').toLowerCase()}|${String(r.fromCity || '').toLowerCase()}|${String(r.toCity || '').toLowerCase()}`, r.id]),
    );
    for (const r of DEFAULT_ROUTES) {
      const rk = `${String(r.mode || 'bus').toLowerCase()}|${r.fromCity.toLowerCase()}|${r.toCity.toLowerCase()}`;
      if (!routeIds.has(r.id) && !routeIdByCities.has(rk)) {
        data.routes.push(clone(r));
        routeIds.add(r.id);
        routeIdByCities.set(rk, r.id);
        changed = true;
      }
    }

    const layoutIds = new Set(data.seatLayouts.map((l) => l.id));
    for (const l of DEFAULT_SEAT_LAYOUTS) {
      if (!layoutIds.has(l.id)) {
        const compMatch = DEFAULT_COMPANIES.find((c) => c.id === l.companyId);
        data.seatLayouts.push({ ...clone(l), companyId: resolveCompId(l.companyId, compMatch && compMatch.name) });
        layoutIds.add(l.id);
        changed = true;
      }
    }

    const busIds = new Set(data.buses.map((b) => b.id));
    for (const b of DEFAULT_BUSES) {
      if (!busIds.has(b.id)) {
        data.buses.push({ ...clone(b), companyId: resolveCompId(b.companyId, b.operator) });
        busIds.add(b.id);
        changed = true;
      }
    }

    const scheduleIds = new Set(data.schedules.map((s) => s.schedule_id));
    for (const s of DEFAULT_SCHEDULES) {
      if (!scheduleIds.has(s.schedule_id)) {
        const rk = `bus|${String(s.from_city || '').toLowerCase()}|${String(s.to_city || '').toLowerCase()}`;
        data.schedules.push({
          ...clone(s),
          companyId: resolveCompId(s.companyId, s.operator),
          routeId: routeIdByCities.get(rk) || s.routeId || null,
        });
        scheduleIds.add(s.schedule_id);
        changed = true;
      }
    }

    const carIds = new Set(data.cars.map((c) => c.car_id));
    for (const c of DEFAULT_CARS) {
      if (!carIds.has(c.car_id)) {
        data.cars.push(clone(c));
        carIds.add(c.car_id);
        changed = true;
      }
    }

    seeded = true;
    if (changed) save();
  };

  const resolveCompanyIdsForAdmin = (adminId, legacyCompany) => {
    ensureCatalogSeeded();
    const mapped = (data.companyAdmins || []).filter((r) => r.adminId === adminId).map((r) => r.companyId);
    if (mapped.length) return [...new Set(mapped)];
    if (legacyCompany && legacyCompany !== 'All') {
      const lc = String(legacyCompany).toLowerCase();
      const match = (data.companies || []).find(
        (c) => c.id === legacyCompany || c.name.toLowerCase() === lc || c.name.toLowerCase().includes(lc),
      );
      if (match) return [match.id];
    }
    return [];
  };

  return {
    driver: 'memory',
    persistent: Boolean(file),
    async init() {
      if (file && fs.existsSync(file)) {
        try {
          data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
        } catch {
          /* corrupt file: keep clean structure */
        }
      }
      ensureCatalogSeeded();
    },
    async close() {},
    async ping() { return { driver: 'memory', connected: true, persistent: Boolean(file) }; },
    async ensureCatalogSeeded() { ensureCatalogSeeded(); },

    // ---------- admins & RBAC ----------
    async listAdmins() {
      ensureCatalogSeeded();
      return clone(data.admins.map((a) => {
        const { passwordHash: _omit, ...rest } = a;
        const companyIds = resolveCompanyIdsForAdmin(a.id, a.company);
        const companyNames = companyIds
          .map((cid) => (data.companies.find((c) => c.id === cid) || {}).name)
          .filter(Boolean);
        const storedPerms = (data.adminPermissions || []).filter((p) => p.adminId === a.id);
        return {
          ...rest,
          companyIds,
          companyNames: companyNames.length ? companyNames : (a.company && a.company !== 'All' ? [a.company] : []),
          permissions: normalizePermissionsMap(a.role, storedPerms),
        };
      }));
    },
    async findAdminById(id) { return clone(data.admins.find((a) => a.id === id)) || null; },
    async findAdminByEmail(email) { return clone(data.admins.find((a) => a.email.toLowerCase() === email.toLowerCase())) || null; },
    async createAdmin(admin) {
      ensureCatalogSeeded();
      const copy = clone(admin);
      data.admins.push(copy);
      if (Array.isArray(copy.companyIds) && copy.companyIds.length) {
        for (let i = 0; i < copy.companyIds.length; i++) {
          data.companyAdmins.push({
            id: `ca-${uid()}`,
            adminId: copy.id,
            companyId: copy.companyIds[i],
            role: copy.role || 'sub_admin',
            isPrimary: i === 0 ? 1 : 0,
            createdAt: new Date().toISOString(),
          });
        }
      } else if (copy.company && copy.company !== 'All') {
        const ids = resolveCompanyIdsForAdmin(copy.id, copy.company);
        ids.forEach((cid, i) => {
          data.companyAdmins.push({
            id: `ca-${uid()}`,
            adminId: copy.id,
            companyId: cid,
            role: copy.role || 'sub_admin',
            isPrimary: i === 0 ? 1 : 0,
            createdAt: new Date().toISOString(),
          });
        });
      }
      save();
      return clone(copy);
    },
    async updateAdmin(id, updateData) {
      ensureCatalogSeeded();
      const idx = data.admins.findIndex((a) => a.id === id);
      if (idx === -1) return null;
      data.admins[idx] = { ...data.admins[idx], ...clone(updateData), updatedAt: new Date().toISOString() };
      save();
      const { passwordHash: _omit, ...rest } = data.admins[idx];
      return rest;
    },
    async deleteAdmin(id) {
      const idx = data.admins.findIndex((a) => a.id === id);
      if (idx === -1) return false;
      data.admins.splice(idx, 1);
      data.companyAdmins = (data.companyAdmins || []).filter((r) => r.adminId !== id);
      data.adminPermissions = (data.adminPermissions || []).filter((p) => p.adminId !== id);
      save();
      return true;
    },
    async setAdminPassword(id, passwordHash) {
      const admin = data.admins.find((a) => a.id === id);
      if (admin) { admin.passwordHash = passwordHash; save(); }
    },
    async getAdminAccessProfile(admin) {
      ensureCatalogSeeded();
      if (!admin) return { companyIds: [], companyNames: [], permissions: {} };
      const companyIds = admin.role === 'super_admin' ? [] : resolveCompanyIdsForAdmin(admin.id, admin.company);
      const companyNames = companyIds
        .map((cid) => (data.companies.find((c) => c.id === cid) || {}).name)
        .filter(Boolean);
      if (!companyNames.length && admin.company && admin.company !== 'All') {
        companyNames.push(admin.company);
      }
      const storedPerms = (data.adminPermissions || []).filter((p) => p.adminId === admin.id);
      return {
        companyIds,
        companyNames,
        permissions: normalizePermissionsMap(admin.role, storedPerms),
      };
    },
    async setAdminCompanies(adminId, companyIds = [], role = 'sub_admin') {
      ensureCatalogSeeded();
      data.companyAdmins = (data.companyAdmins || []).filter((r) => r.adminId !== adminId);
      const cleanIds = [...new Set((Array.isArray(companyIds) ? companyIds : []).map(String).filter(Boolean))];
      cleanIds.forEach((cid, i) => {
        data.companyAdmins.push({
          id: `ca-${uid()}`,
          adminId,
          companyId: cid,
          role,
          isPrimary: i === 0 ? 1 : 0,
          createdAt: new Date().toISOString(),
        });
      });
      const admin = data.admins.find((a) => a.id === adminId);
      if (admin) {
        const names = cleanIds.map((cid) => (data.companies.find((c) => c.id === cid) || {}).name).filter(Boolean);
        admin.company = names[0] || (cleanIds.length ? cleanIds[0] : 'All');
      }
      save();
      return cleanIds;
    },
    async setAdminPermissions(adminId, permissionMap = {}, updatedBy = 'super_admin') {
      ensureCatalogSeeded();
      const nowIso = new Date().toISOString();
      data.adminPermissions = (data.adminPermissions || []).filter((p) => p.adminId !== adminId);
      for (const key of PERMISSION_KEYS) {
        data.adminPermissions.push({
          id: `perm-${uid()}`,
          adminId,
          permissionKey: key,
          granted: permissionMap[key] ? 1 : 0,
          updatedBy,
          updatedAt: nowIso,
        });
      }
      save();
      return normalizePermissionsMap('sub_admin', data.adminPermissions.filter((p) => p.adminId === adminId));
    },

    // ---------- users (customers) ----------
    async listUsers(limit = 500) {
      if (!data.users) data.users = [];
      return [...data.users]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .slice(0, Number(limit) || 500)
        .map(({ passwordHash: _omit, ...rest }) => clone({
          currentAddress: '',
          status: 'Active',
          ...rest,
        }));
    },
    async countUsers() {
      return Array.isArray(data.users) ? data.users.length : 0;
    },
    async findUserById(id) {
      if (!data.users) data.users = [];
      return clone(data.users.find((u) => u.id === id)) || null;
    },
    async findUserByEmail(email) {
      if (!data.users) data.users = [];
      const clean = String(email || '').trim().toLowerCase();
      return clone(data.users.find((u) => String(u.email || '').trim().toLowerCase() === clean)) || null;
    },
    async findUserByCnic(cnic) {
      if (!data.users) data.users = [];
      const clean = String(cnic || '').trim();
      return clone(data.users.find((u) => String(u.cnic || '').trim() === clean)) || null;
    },
    async findUserByPhone(phone) {
      if (!data.users) data.users = [];
      const raw = String(phone || '').trim();
      const pk = phoneKey(raw);
      if (!raw && !pk) return null;
      return clone(data.users.find((u) => (pk && phoneKey(u.phone) === pk) || String(u.phone || '').trim() === raw)) || null;
    },
    async createUser(user) {
      if (!data.users) data.users = [];
      const cleanEmail = String(user.email || '').trim().toLowerCase();
      const pk = phoneKey(user.phone);
      const rawPhone = String(user.phone || '').trim();
      if (data.users.some((u) => String(u.email || '').trim().toLowerCase() === cleanEmail)) {
        throw conflict('An account with this email already exists. Please log in.');
      }
      if (data.users.some((u) => (pk && phoneKey(u.phone) === pk) || String(u.phone || '').trim() === rawPhone)) {
        throw conflict('An account with this phone number already exists. Please log in.');
      }
      const nowIso = user.createdAt || new Date().toISOString();
      const copy = {
        ...clone(user),
        email: cleanEmail,
        phoneKey: pk,
        status: user.status || 'Active',
        sessionVersion: Number(user.sessionVersion || 1),
        city: user.city || '',
        gender: user.gender || '',
        dateOfBirth: user.dateOfBirth || '',
        emergencyContact: user.emergencyContact || '',
        avatarUrl: user.avatarUrl || '',
        avatarPath: user.avatarPath || '',
        notificationPreferences: user.notificationPreferences || {
          bookingEmail: true,
          bookingSms: true,
          promoUpdates: false,
        },
        emailVerified: user.emailVerified !== false,
        pendingEmail: null,
        pendingEmailCodeHash: null,
        pendingEmailExpiresAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      data.users.push(copy);
      save();
      const { passwordHash: _omit, pendingEmailCodeHash: _omitCode, ...rest } = copy;
      return clone(rest);
    },
    async getUserProfile(userId) {
      if (!data.users) data.users = [];
      const u = data.users.find((x) => x.id === userId);
      if (!u) return null;
      const { passwordHash: _omit, pendingEmailCodeHash: _omitCode, ...rest } = u;
      return clone({
        city: '',
        gender: '',
        dateOfBirth: '',
        emergencyContact: '',
        avatarUrl: '',
        avatarPath: '',
        notificationPreferences: { bookingEmail: true, bookingSms: true, promoUpdates: false },
        emailVerified: true,
        pendingEmail: null,
        pendingEmailExpiresAt: null,
        status: 'Active',
        sessionVersion: 1,
        ...rest,
      });
    },
    async updateUserProfile(userId, patch) {
      if (!data.users) data.users = [];
      const u = data.users.find((x) => x.id === userId);
      if (!u) return null;
      if (patch.phone !== undefined && patch.phone !== u.phone) {
        const nextPk = phoneKey(patch.phone);
        const dup = data.users.find((other) => other.id !== userId && String(other.status || 'Active') !== 'Archived' && ((nextPk && phoneKey(other.phone) === nextPk) || String(other.phone || '').trim() === String(patch.phone).trim()));
        if (dup) throw conflict('Another account is already registered with this mobile number.');
      }
      if (patch.name !== undefined) u.name = patch.name;
      if (patch.phone !== undefined) {
        u.phone = patch.phone;
        u.phoneKey = phoneKey(patch.phone);
      }
      if (patch.currentAddress !== undefined) u.currentAddress = patch.currentAddress || '';
      if (patch.city !== undefined) u.city = patch.city || '';
      if (patch.gender !== undefined) u.gender = patch.gender || '';
      if (patch.dateOfBirth !== undefined) u.dateOfBirth = patch.dateOfBirth || '';
      if (patch.emergencyContact !== undefined) u.emergencyContact = patch.emergencyContact || '';
      if (patch.notificationPreferences) {
        u.notificationPreferences = {
          ...(u.notificationPreferences || { bookingEmail: true, bookingSms: true, promoUpdates: false }),
          ...patch.notificationPreferences,
        };
      }
      u.updatedAt = new Date().toISOString();
      save();
      return this.getUserProfile(userId);
    },
    async setPendingEmailChange(userId, { pendingEmail, codeHash, expiresAt }) {
      const u = (data.users || []).find((x) => x.id === userId);
      if (!u) return false;
      u.pendingEmail = String(pendingEmail || '').trim().toLowerCase();
      u.pendingEmailCodeHash = codeHash;
      u.pendingEmailExpiresAt = Number(expiresAt);
      u.updatedAt = new Date().toISOString();
      save();
      return true;
    },
    async getPendingEmailVerification(userId) {
      const u = (data.users || []).find((x) => x.id === userId);
      if (!u || !u.pendingEmail) return null;
      return {
        pendingEmail: u.pendingEmail,
        codeHash: u.pendingEmailCodeHash || '',
        expiresAt: Number(u.pendingEmailExpiresAt) || 0,
      };
    },
    async confirmEmailChange(userId, newEmail) {
      const cleanEmail = String(newEmail || '').trim().toLowerCase();
      const u = (data.users || []).find((x) => x.id === userId);
      if (!u) return null;
      if ((data.users || []).some((other) => other.id !== userId && String(other.email || '').trim().toLowerCase() === cleanEmail)) {
        throw conflict('This email address is already registered to another account.');
      }
      u.email = cleanEmail;
      u.emailVerified = true;
      u.pendingEmail = null;
      u.pendingEmailCodeHash = null;
      u.pendingEmailExpiresAt = null;
      u.sessionVersion = Number(u.sessionVersion || 1) + 1;
      u.updatedAt = new Date().toISOString();
      for (const b of (data.bookings || [])) {
        if (b.userId === userId || b.user_id === userId) {
          b.email = cleanEmail;
          b.user_email = cleanEmail;
        }
      }
      save();
      return this.getUserProfile(userId);
    },
    async updateUserPassword(userId, newPasswordHash) {
      const u = (data.users || []).find((x) => x.id === userId);
      if (!u) return null;
      u.passwordHash = newPasswordHash;
      u.sessionVersion = Number(u.sessionVersion || 1) + 1;
      u.updatedAt = new Date().toISOString();
      save();
      return { sessionVersion: u.sessionVersion, updatedAt: u.updatedAt };
    },
    async updateUserAvatar(userId, { avatarUrl = null, avatarPath = null }) {
      const u = (data.users || []).find((x) => x.id === userId);
      if (!u) return null;
      u.avatarUrl = avatarUrl || '';
      u.avatarPath = avatarPath || '';
      u.updatedAt = new Date().toISOString();
      save();
      return this.getUserProfile(userId);
    },
    async softDeleteUserAccount(userId) {
      const u = (data.users || []).find((x) => x.id === userId);
      if (!u) return false;
      const tok = crypto.randomBytes(6).toString('hex');
      u.name = 'Deleted Account';
      u.email = `deleted-${tok}@archived.easetraveling.pk`;
      u.passwordHash = '!deleted';
      u.phone = `000-${tok}`;
      u.phoneKey = '';
      u.cnic = `DEL-${tok}`;
      u.currentAddress = '';
      u.city = '';
      u.gender = '';
      u.dateOfBirth = '';
      u.emergencyContact = '';
      u.avatarUrl = '';
      u.avatarPath = '';
      u.pendingEmail = null;
      u.pendingEmailCodeHash = null;
      u.pendingEmailExpiresAt = null;
      u.status = 'Archived';
      u.deletedAt = new Date().toISOString();
      u.sessionVersion = Number(u.sessionVersion || 1) + 1;
      u.updatedAt = u.deletedAt;
      save();
      return true;
    },

    // ---------- seat locks ----------
    async lockSeat({ lockKey, scheduleId, seatId, userId, expiresAt, slotKey = null }) {
      if (!data.seatLocks) data.seatLocks = {};
      if (slotKey && data.slots[slotKey]) {
        const booked = Object.keys(data.slots[slotKey]).map((s) => String(s).trim().toUpperCase());
        if (booked.includes(String(seatId || '').trim().toUpperCase())) {
          throw conflict('This seat has already been booked for this departure.');
        }
      }
      const now = Date.now();
      const existing = data.seatLocks[lockKey];
      if (existing && existing.expiresAt > now && String(existing.userId) !== String(userId)) {
        return false;
      }
      data.seatLocks[lockKey] = { scheduleId, seatId, userId, expiresAt };
      save();
      return true;
    },
    async unlockSeat(lockKey, userId) {
      if (!data.seatLocks) return false;
      const lock = data.seatLocks[lockKey];
      if (lock && (lock.userId === userId || !userId)) {
        delete data.seatLocks[lockKey];
        save();
        return true;
      }
      return false;
    },
    async getSeatLocks(scheduleId) {
      if (!data.seatLocks) return [];
      const now = Date.now();
      const result = [];
      for (const [key, lock] of Object.entries(data.seatLocks)) {
        if (lock.expiresAt <= now) {
          delete data.seatLocks[key];
        } else if (!scheduleId || lock.scheduleId === scheduleId) {
          result.push({ lockKey: key, ...lock });
        }
      }
      return result;
    },

    // ---------- bookings & payments ----------
    async takenSeats(slotKey) { return Object.keys(data.slots[slotKey] || {}); },

    async createBooking({ booking, slotKey, baseline = [], scheduleId = null, requesterUserId = null, idempotencyKey = null }) {
      const crypto = require('crypto');
      const { phoneKey } = require('../utils/phone');
      const cleanIdempKey = (idempotencyKey || booking.idempotencyKey || booking.idempotency_key || '').trim();
      const cleanTxId = (booking.transactionId || booking.transaction_id || '').trim();
      const leadPhone = booking.contactPhone || (booking.passengers && booking.passengers[0] && booking.passengers[0].phone) || '';
      const reqPhoneKey = phoneKey(leadPhone);
      const reqSeats = (booking.seats || []).map((x) => String(x).trim().toUpperCase()).sort();

      const markReplay = (existing) => {
        const { slotKey: _omit, ...out } = clone(existing);
        Object.defineProperty(out, '_idempotentReplay', { value: true, enumerable: false, configurable: true });
        return out;
      };

      if (cleanIdempKey) {
        const hit = data.bookings.find(
          (b) => b.idempotencyKey && b.idempotencyKey.toLowerCase() === cleanIdempKey.toLowerCase(),
        );
        if (hit) return markReplay(hit);
      }

      if (cleanTxId) {
        const txHit = data.bookings.find(
          (b) => b.transactionId && b.transactionId.trim().toLowerCase() === cleanTxId.toLowerCase() && b.status !== 'Rejected',
        );
        if (txHit) {
          const hitSeats = (txHit.seats || []).map((x) => String(x).trim().toUpperCase()).sort();
          const sameSlot = txHit.slotKey === slotKey;
          const sameSeats = hitSeats.length === reqSeats.length && hitSeats.every((v, i) => v === reqSeats[i]);
          const sameOwner = (reqPhoneKey && txHit.phoneKey === reqPhoneKey)
            || (booking.userId && txHit.userId && String(booking.userId) === String(txHit.userId));
          if (sameSlot && sameSeats && sameOwner) return markReplay(txHit);
          throw conflict('This transaction ID has already been used for another booking');
        }
      }

      if (scheduleId && data.seatLocks) {
        const now = Date.now();
        const heldByOther = (booking.seats || []).filter((seat) => {
          const lock = Object.values(data.seatLocks).find(
            (l) => l.scheduleId === scheduleId
              && String(l.seatId).toUpperCase() === String(seat).trim().toUpperCase()
              && l.expiresAt > now,
          );
          return lock && (!requesterUserId || String(lock.userId) !== String(requesterUserId));
        });
        if (heldByOther.length) {
          throw conflict('One or more selected seats are currently held by another passenger', { unavailable: heldByOther });
        }
      }

      const slot = data.slots[slotKey] || {};
      const taken = new Set([...baseline, ...Object.keys(slot)].map((s) => String(s).trim().toUpperCase()));
      const clash = booking.seats.filter((s) => taken.has(String(s).trim().toUpperCase()));
      if (clash.length) throw conflict('Some seats were just booked by someone else', { unavailable: clash });

      let id = booking.id;
      if (!id) do { id = bookingRef(); } while (data.bookings.some((b) => b.id === id));

      let ticketNumber = booking.ticketNumber || booking.ticket_number;
      if (!ticketNumber && (booking.type === 'bus' || !booking.id)) {
        do {
          ticketNumber = `TKT-${new Date().getFullYear()}-${crypto.randomInt(100000, 1000000)}`;
        } while (data.bookings.some((b) => String(b.ticketNumber || '').toUpperCase() === ticketNumber.toUpperCase()));
      }

      const isVerified = booking.paymentVerified !== undefined
        ? Boolean(booking.paymentVerified)
        : (booking.status === 'Confirmed' || booking.status === 'Completed');

      const saved = {
        ...clone(booking),
        id,
        booking_ref: id,
        ticketNumber: ticketNumber || id,
        ticket_number: ticketNumber || id,
        companyId: booking.companyId || null,
        busId: booking.busId || null,
        scheduleId: scheduleId || booking.scheduleId || null,
        idempotencyKey: cleanIdempKey || null,
        slotKey,
        contactPhone: leadPhone,
        phoneKey: reqPhoneKey,
        paymentVerified: isVerified,
        paymentStatus: isVerified ? 'Verified' : (booking.status === 'Rejected' ? 'Rejected' : 'Pending Verification'),
      };
      data.bookings.push(saved);
      data.slots[slotKey] = { ...slot, ...Object.fromEntries(booking.seats.map((s) => [String(s), id])) };

      const nowIso = saved.createdAt || new Date().toISOString();
      if (!Array.isArray(data.payments)) data.payments = [];
      data.payments.push({
        id: `pay-${id}`,
        bookingId: id,
        companyId: saved.companyId || null,
        method: saved.paymentMethod || 'EasyPaisa',
        transactionRef: saved.transactionId || null,
        amount: (saved.amount && saved.amount.total) || saved.totalAmount || 0,
        currency: 'PKR',
        status: saved.paymentStatus,
        note: null,
        verifiedAt: isVerified ? nowIso : null,
        verifiedBy: isVerified ? (saved.verifiedBy || null) : null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (scheduleId && data.seatLocks) {
        for (const s of booking.seats) {
          const lk = `${scheduleId}|${String(s).trim().toUpperCase()}`;
          if (data.seatLocks[lk] && (!requesterUserId || String(data.seatLocks[lk].userId) === String(requesterUserId))) {
            delete data.seatLocks[lk];
          }
        }
      }

      save();
      const { slotKey: _omit, ...out } = clone(saved);
      return out;
    },

    async getBooking(id) {
      const b = data.bookings.find((x) => x.id === id);
      if (!b) return null;
      const { slotKey: _omit, ...out } = clone(b);
      return out;
    },

    async findBookingByRef(ref) {
      const clean = String(ref || '').trim().toUpperCase();
      if (!clean) return null;
      const b = data.bookings.find((x) => String(x.id || x.booking_ref || '').trim().toUpperCase() === clean);
      if (!b) return null;
      const { slotKey: _omit, ...out } = clone(b);
      return out;
    },

    async findBookingByTicketOrRef(refOrTicket) {
      const clean = String(refOrTicket || '').trim().toUpperCase();
      if (!clean) return null;
      const b = data.bookings.find(
        (x) => String(x.id || x.booking_ref || '').trim().toUpperCase() === clean
          || String(x.ticketNumber || x.ticket_number || '').trim().toUpperCase() === clean,
      );
      if (!b) return null;
      const { slotKey: _omit, ...out } = clone(b);
      return out;
    },

    async cancelBooking(id, whenIso) {
      const b = data.bookings.find((x) => x.id === id);
      if (!b || b.status === 'Cancelled') return null;
      b.status = 'Cancelled';
      b.booking_status = 'Cancelled';
      b.ticket_status = 'Cancelled';
      b.cancelledAt = whenIso;
      const slot = data.slots[b.slotKey] || {};
      Object.keys(slot).forEach((seat) => { if (slot[seat] === id) delete slot[seat]; });
      const p = (data.payments || []).find((x) => x.bookingId === id);
      if (p) { p.status = 'Cancelled'; p.updatedAt = whenIso || new Date().toISOString(); }
      save();
      const { slotKey: _omit, ...out } = clone(b);
      return out;
    },

    async updateBookingStatus(id, newStatus, whenIso, { adminEmail = null } = {}) {
      const b = data.bookings.find((x) => x.id === id);
      if (!b) return null;
      const nowIso = whenIso || new Date().toISOString();
      b.status = newStatus;
      b.booking_status = newStatus;
      b.ticket_status = newStatus;
      const p = (data.payments || []).find((x) => x.bookingId === id);
      if (newStatus === 'Confirmed') {
        b.paymentVerified = true;
        b.payment_verified = true;
        b.paymentStatus = 'Verified';
        b.verifiedAt = nowIso;
        if (adminEmail) b.verifiedBy = adminEmail;
        if (p) { p.status = 'Verified'; p.verifiedAt = nowIso; p.verifiedBy = adminEmail || p.verifiedBy; p.updatedAt = nowIso; }
      } else if (newStatus === 'Pending Verification' || newStatus === 'Pending' || newStatus === 'Payment Pending' || newStatus === 'Rejected') {
        b.paymentVerified = false;
        b.payment_verified = false;
        b.paymentStatus = newStatus;
        if (p) { p.status = newStatus; p.verifiedAt = null; p.verifiedBy = null; p.updatedAt = nowIso; }
      }
      if (newStatus === 'Cancelled' || newStatus === 'Rejected') {
        b.cancelledAt = nowIso;
        const slot = data.slots[b.slotKey] || {};
        Object.keys(slot).forEach((seat) => { if (slot[seat] === id) delete slot[seat]; });
      }
      save();
      const { slotKey: _omit, ...out } = clone(b);
      return out;
    },

    async listPayments(limit = 500) {
      ensureCatalogSeeded();
      const byBooking = new Map((data.bookings || []).map((b) => [b.id, b]));
      const rows = [...(data.payments || [])];
      for (const b of data.bookings || []) {
        if (!rows.some((p) => p.bookingId === b.id)) {
          rows.push({
            id: `pay-${b.id}`,
            bookingId: b.id,
            companyId: b.companyId || null,
            method: b.paymentMethod || 'EasyPaisa',
            transactionRef: b.transactionId || null,
            amount: (b.amount && b.amount.total) || b.totalAmount || 0,
            currency: 'PKR',
            status: b.paymentVerified ? 'Verified' : (b.status || 'Pending Verification'),
            note: null,
            verifiedAt: b.verifiedAt || null,
            verifiedBy: b.verifiedBy || null,
            createdAt: b.createdAt,
            updatedAt: b.createdAt,
          });
        }
      }
      return rows
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, limit)
        .map((p) => {
          const b = byBooking.get(p.bookingId);
          return {
            ...clone(p),
            operatorName: b ? b.operatorName : null,
            companyId: p.companyId || (b && b.companyId) || null,
            customerName: b && b.passengers && b.passengers[0] ? b.passengers[0].name : null,
            customerPhone: b ? b.contactPhone : null,
            from: b ? b.from : null,
            to: b ? b.to : null,
            travelDate: b ? b.date : null,
            bookingStatus: b ? b.status : null,
            ticketNumber: b ? b.ticketNumber : null,
          };
        });
    },

    async updatePaymentStatus(bookingId, { paymentStatus, note = null, adminEmail = null }) {
      const b = data.bookings.find((x) => x.id === bookingId);
      if (!b) return null;
      const nowIso = new Date().toISOString();
      if (!Array.isArray(data.payments)) data.payments = [];
      let p = data.payments.find((x) => x.bookingId === bookingId);
      if (!p) {
        p = {
          id: `pay-${bookingId}`,
          bookingId,
          companyId: b.companyId || null,
          method: b.paymentMethod || 'EasyPaisa',
          transactionRef: b.transactionId || null,
          amount: (b.amount && b.amount.total) || b.totalAmount || 0,
          currency: 'PKR',
          status: paymentStatus,
          note,
          createdAt: b.createdAt || nowIso,
          updatedAt: nowIso,
        };
        data.payments.push(p);
      }
      p.status = paymentStatus;
      if (note !== null) p.note = note;
      p.updatedAt = nowIso;

      if (paymentStatus === 'Verified') {
        p.verifiedAt = nowIso;
        p.verifiedBy = adminEmail;
        b.paymentVerified = true;
        b.payment_verified = true;
        b.paymentStatus = 'Verified';
        b.verifiedAt = nowIso;
        b.verifiedBy = adminEmail;
        if (b.status === 'Pending Verification' || b.status === 'Pending' || b.status === 'Under Review') {
          b.status = 'Confirmed';
          b.booking_status = 'Confirmed';
          b.ticket_status = 'Confirmed';
        }
      } else if (paymentStatus === 'Rejected' || paymentStatus === 'Refunded') {
        p.verifiedAt = null;
        b.paymentVerified = false;
        b.payment_verified = false;
        b.paymentStatus = paymentStatus;
        b.status = paymentStatus === 'Rejected' ? 'Rejected' : 'Cancelled';
        b.booking_status = b.status;
        b.ticket_status = b.status;
        const slot = data.slots[b.slotKey] || {};
        Object.keys(slot).forEach((seat) => { if (slot[seat] === bookingId) delete slot[seat]; });
      } else {
        p.verifiedAt = null;
        b.paymentVerified = false;
        b.payment_verified = false;
        b.paymentStatus = paymentStatus;
        if (b.status === 'Confirmed') {
          b.status = 'Pending Verification';
          b.booking_status = 'Pending Verification';
        }
      }
      save();
      return {
        booking: clone(b),
        payment: clone(p),
        paymentStatus: p.status,
        bookingStatus: b.status,
      };
    },

    async updateBookingPhone(id, { phone, passengerIndex = 0 }) {
      const b = data.bookings.find((x) => x.id === id);
      if (!b) return null;
      const { phoneKey } = require('../utils/phone');
      const idx = Number(passengerIndex) || 0;
      if (Array.isArray(b.passengers) && b.passengers[idx]) {
        b.passengers[idx].phone = phone;
      }
      if (idx === 0) {
        b.contactPhone = phone;
        b.contact_phone = phone;
        b.phoneKey = phoneKey(phone);
      }
      save();
      const { slotKey: _omit, ...out } = clone(b);
      return out;
    },

    async deleteBooking(id) {
      const idx = data.bookings.findIndex((x) => x.id === id);
      if (idx === -1) return false;
      const b = data.bookings[idx];
      if (b.slotKey && data.slots[b.slotKey]) {
        const slot = data.slots[b.slotKey];
        Object.keys(slot).forEach((seat) => { if (slot[seat] === id) delete slot[seat]; });
      }
      data.bookings.splice(idx, 1);
      save();
      return true;
    },

    async listBookings(limit = 200) {
      return [...data.bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
        .map(({ slotKey: _omit, ...rest }) => clone(rest));
    },

    async listBookingsByUser({ userId = null, email = null, limit = 500 } = {}) {
      const cleanId = userId ? String(userId).trim() : null;
      const cleanEmail = email ? String(email).trim().toLowerCase() : null;
      if (!cleanId && !cleanEmail) return [];
      return [...data.bookings]
        .filter((b) => {
          const bUid = b.userId || b.user_id || null;
          if (bUid) return Boolean(cleanId && String(bUid) === cleanId);
          const bEmail = String(b.email || b.user_email || '').trim().toLowerCase();
          return Boolean(cleanEmail && bEmail === cleanEmail);
        })
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, limit)
        .map(({ slotKey: _omit, ...rest }) => clone(rest));
    },

    // ---------- ticket OTPs & security audit logs ----------
    async invalidateActiveOtps(bookingId, phoneKeyValue, whenIso) {
      if (!data.ticketOtps) data.ticketOtps = [];
      let changed = false;
      for (const rec of data.ticketOtps) {
        if (rec.bookingId === bookingId && (!phoneKeyValue || rec.phoneKey === phoneKeyValue) && !rec.usedAt && !rec.invalidatedAt) {
          rec.invalidatedAt = whenIso;
          changed = true;
        }
      }
      if (changed) save();
    },
    async createOtpChallenge(record) {
      if (!data.ticketOtps) data.ticketOtps = [];
      data.ticketOtps.push(clone(record));
      save();
      return clone(record);
    },
    async getLatestOtpChallenge(bookingId, phoneKeyValue) {
      if (!data.ticketOtps) return null;
      const matches = data.ticketOtps
        .filter((r) => r.bookingId === bookingId && r.phoneKey === phoneKeyValue)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      return matches[0] ? clone(matches[0]) : null;
    },
    async countRecentOtpRequests(bookingId, sinceMs) {
      if (!data.ticketOtps) return 0;
      return data.ticketOtps.filter((r) => r.bookingId === bookingId && r.createdAtMs >= sinceMs).length;
    },
    async incrementOtpAttempts(id, { invalidate = false, whenIso = null } = {}) {
      if (!data.ticketOtps) return null;
      const rec = data.ticketOtps.find((r) => r.id === id);
      if (!rec) return null;
      rec.attempts = Number(rec.attempts || 0) + 1;
      if (invalidate && !rec.invalidatedAt) {
        rec.invalidatedAt = whenIso || new Date().toISOString();
      }
      save();
      return clone(rec);
    },
    async consumeOtpChallenge(id, whenIso) {
      if (!data.ticketOtps) return false;
      const rec = data.ticketOtps.find((r) => r.id === id);
      if (!rec || rec.usedAt || rec.invalidatedAt) return false;
      rec.usedAt = whenIso;
      save();
      return true;
    },
    async addAuditLog(entry) {
      if (!data.auditLogs) data.auditLogs = [];
      data.auditLogs.push(clone(entry));
      if (data.auditLogs.length > 2000) data.auditLogs = data.auditLogs.slice(-2000);
      save();
      return clone(entry);
    },
    async listAuditLogs(limit = 200) {
      if (!data.auditLogs) return [];
      return [...data.auditLogs]
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, limit)
        .map(clone);
    },
    async listUserAuditLogs(userId, email, limit = 25) {
      if (!data.auditLogs) return [];
      const cleanEmail = String(email || '').trim().toLowerCase();
      return [...data.auditLogs]
        .filter((a) => a.actorType === 'customer' && (a.actorId === userId || String(a.actorId || '').toLowerCase() === cleanEmail || a.entityId === userId))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, limit)
        .map((a) => clone({ id: a.id, eventType: a.eventType, entityType: a.entityType || null, details: a.details || null, createdAt: a.createdAt }));
    },

    async countBookings() { return data.bookings.length; },
    async stats({ todayUtc, todayPk, days }) {
      const active = data.bookings.filter((b) => b.status === 'Confirmed');
      return {
        totalRevenue: active.reduce((sum, b) => sum + b.amount.total, 0),
        bookingsToday: data.bookings.filter((b) => b.createdAt.slice(0, 10) === todayUtc).length,
        completedTrips: active.filter((b) => b.date < todayPk).length,
        cancelledBookings: data.bookings.length - active.length,
        totalBookings: data.bookings.length,
        daily: days.map((d) => {
          const day = active.filter((b) => b.createdAt.slice(0, 10) === d);
          return { date: d, bookings: day.length, revenue: day.reduce((sum, b) => sum + b.amount.total, 0) };
        }),
      };
    },

    // ---------- messages ----------
    async addMessage(message) { data.messages.push(clone(message)); save(); },
    async listMessages() { return clone([...data.messages].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200)); },

    // ---------- companies ----------
    async listCompanies() { ensureCatalogSeeded(); return clone(data.companies || []); },
    async getCompany(id) { ensureCatalogSeeded(); return clone((data.companies || []).find((c) => c.id === id)) || null; },
    async saveCompany(company) {
      ensureCatalogSeeded();
      const idx = data.companies.findIndex((c) => c.id === company.id);
      if (idx >= 0) data.companies[idx] = clone(company);
      else data.companies.push(clone(company));
      save();
      return clone(company);
    },
    async countCompanyDependencies(id) {
      ensureCatalogSeeded();
      const company = data.companies.find((c) => c.id === id);
      const cname = company ? company.name.toLowerCase() : '';
      const bookingCount = (data.bookings || []).filter(
        (b) => b.companyId === id || (cname && String(b.operatorName || '').toLowerCase() === cname),
      ).length;
      const busCount = (data.buses || []).filter(
        (b) => b.companyId === id || (cname && String(b.operator || '').toLowerCase() === cname),
      ).length;
      const scheduleCount = (data.schedules || []).filter(
        (s) => s.companyId === id || (cname && String(s.operator || '').toLowerCase() === cname),
      ).length;
      return { bookings: bookingCount, buses: busCount, schedules: scheduleCount };
    },
    async deleteCompany(id) {
      ensureCatalogSeeded();
      const idx = data.companies.findIndex((c) => c.id === id);
      if (idx === -1) return false;
      data.companies.splice(idx, 1);
      save();
      return true;
    },

    // ---------- terminals ----------
    async listTerminals() { ensureCatalogSeeded(); return clone(data.terminals || []); },
    async getTerminal(id) { ensureCatalogSeeded(); return clone((data.terminals || []).find((t) => t.id === id)) || null; },
    async saveTerminal(terminal) {
      ensureCatalogSeeded();
      const idx = data.terminals.findIndex((t) => t.id === terminal.id);
      if (idx >= 0) data.terminals[idx] = clone(terminal);
      else data.terminals.push(clone(terminal));
      save();
      return clone(terminal);
    },
    async deleteTerminal(id) {
      ensureCatalogSeeded();
      const idx = data.terminals.findIndex((t) => t.id === id);
      if (idx === -1) return false;
      data.terminals.splice(idx, 1);
      save();
      return true;
    },

    // ---------- bus types ----------
    async listBusTypes() { ensureCatalogSeeded(); return clone(data.busTypes || []); },
    async saveBusType(bt) {
      ensureCatalogSeeded();
      const idx = data.busTypes.findIndex((x) => x.id === bt.id || x.name.toLowerCase() === bt.name.toLowerCase());
      if (idx >= 0) data.busTypes[idx] = { ...data.busTypes[idx], ...clone(bt) };
      else data.busTypes.push(clone(bt));
      save();
      return clone(bt);
    },
    async deleteBusType(id) {
      ensureCatalogSeeded();
      const idx = data.busTypes.findIndex((x) => x.id === id);
      if (idx === -1) return false;
      data.busTypes.splice(idx, 1);
      save();
      return true;
    },

    // ---------- routes & stops ----------
    async listRoutes() { ensureCatalogSeeded(); return clone(data.routes || []); },
    async getRoute(id) { ensureCatalogSeeded(); return clone((data.routes || []).find((r) => r.id === id)) || null; },
    async saveRoute(route) {
      ensureCatalogSeeded();
      const copy = clone(route);
      copy.stops = Array.isArray(copy.stops) ? copy.stops : [];
      const idx = data.routes.findIndex((r) => r.id === copy.id);
      if (idx >= 0) data.routes[idx] = copy;
      else data.routes.push(copy);
      save();
      return clone(copy);
    },
    async deleteRoute(id) {
      ensureCatalogSeeded();
      const idx = data.routes.findIndex((r) => r.id === id);
      if (idx === -1) return false;
      data.routes.splice(idx, 1);
      save();
      return true;
    },

    // ---------- buses ----------
    async listBuses() { ensureCatalogSeeded(); return clone(data.buses || []); },
    async getBus(id) { ensureCatalogSeeded(); return clone((data.buses || []).find((b) => b.id === id)) || null; },
    async saveBus(bus) {
      ensureCatalogSeeded();
      const idx = data.buses.findIndex((b) => b.id === bus.id);
      if (idx >= 0) data.buses[idx] = clone(bus);
      else data.buses.push(clone(bus));
      save();
      return clone(bus);
    },
    async countBusDependencies(id) {
      ensureCatalogSeeded();
      const scheduleIds = new Set((data.schedules || []).filter((s) => s.busId === id).map((s) => s.schedule_id));
      const bookingCount = (data.bookings || []).filter(
        (b) => b.busId === id || (b.scheduleId && scheduleIds.has(b.scheduleId)),
      ).length;
      const scheduleCount = scheduleIds.size;
      return { bookings: bookingCount, schedules: scheduleCount };
    },
    async getBusBookingHistory(busId) {
      ensureCatalogSeeded();
      const scheduleIds = new Set((data.schedules || []).filter((s) => s.busId === busId).map((s) => s.schedule_id));
      return clone((data.bookings || []).filter(
        (b) => b.busId === busId || (b.scheduleId && scheduleIds.has(b.scheduleId)),
      ));
    },
    async deleteBus(id) {
      ensureCatalogSeeded();
      const idx = data.buses.findIndex((b) => b.id === id);
      if (idx === -1) return false;
      data.buses.splice(idx, 1);
      save();
      return true;
    },

    // ---------- seat layouts & per-seat inventory ----------
    async listSeatLayouts() { ensureCatalogSeeded(); return clone(data.seatLayouts || []); },
    async getSeatLayout(id) { ensureCatalogSeeded(); return clone((data.seatLayouts || []).find((l) => l.id === id)) || null; },
    async getSeatLayoutByBusId(busId) {
      ensureCatalogSeeded();
      const bus = (data.buses || []).find((b) => b.id === busId);
      if (bus && bus.seatLayoutId) {
        const byLink = (data.seatLayouts || []).find((l) => l.id === bus.seatLayoutId);
        if (byLink) return clone(byLink);
      }
      return clone((data.seatLayouts || []).find((l) => l.busId === busId)) || null;
    },
    async countActiveSeatBookings({ busId = null, layoutId = null, seatNumbers = null } = {}) {
      ensureCatalogSeeded();
      const scheduleIds = new Set(
        (data.schedules || [])
          .filter((s) => (busId && s.busId === busId) || (layoutId && s.seatLayoutId === layoutId))
          .map((s) => s.schedule_id),
      );
      const targetSeats = Array.isArray(seatNumbers) ? new Set(seatNumbers.map((s) => String(s).toUpperCase())) : null;
      let count = 0;
      for (const b of data.bookings || []) {
        if (b.status === 'Cancelled' || b.status === 'Rejected') continue;
        const matchesBus = (busId && b.busId === busId) || (b.scheduleId && scheduleIds.has(b.scheduleId));
        if (!matchesBus) continue;
        if (!targetSeats) { count += 1; continue; }
        if ((b.seats || []).some((s) => targetSeats.has(String(s).toUpperCase()))) count += 1;
      }
      return count;
    },
    async saveSeatLayout(layout) {
      ensureCatalogSeeded();
      const copy = clone(layout);
      if (!Array.isArray(copy.seats) || !copy.seats.length) {
        copy.seats = buildSeatsFromLayout(copy);
      } else {
        copy.seats = copy.seats.map((s) => ({
          ...s,
          id: s.id || `${copy.id}:${s.seatNumber}:${s.deck || 'main'}`,
          layoutId: copy.id,
          busId: copy.busId || null,
        }));
      }
      const idx = data.seatLayouts.findIndex((l) => l.id === copy.id);
      if (idx >= 0) data.seatLayouts[idx] = copy;
      else data.seatLayouts.push(copy);

      if (copy.busId) {
        const bus = (data.buses || []).find((b) => b.id === copy.busId);
        if (bus) {
          bus.seatLayoutId = copy.id;
          bus.totalSeats = copy.seats.length;
        }
      }
      save();
      return clone(copy);
    },
    async updateBusSeatStatus(layoutId, seatNumberOrId, updates = {}) {
      ensureCatalogSeeded();
      const layout = (data.seatLayouts || []).find((l) => l.id === layoutId);
      if (!layout) return null;
      const target = String(seatNumberOrId || '').trim().toUpperCase();
      const seat = (layout.seats || []).find(
        (s) => String(s.id).toUpperCase() === target || String(s.seatNumber).toUpperCase() === target,
      );
      if (!seat) return null;
      Object.assign(seat, clone(updates), { updatedAt: new Date().toISOString() });
      save();
      return clone(seat);
    },
    async deleteSeatLayout(id) {
      ensureCatalogSeeded();
      const idx = data.seatLayouts.findIndex((l) => l.id === id);
      if (idx === -1) return false;
      data.seatLayouts.splice(idx, 1);
      save();
      return true;
    },

    // ---------- schedules ----------
    async listSchedules() { ensureCatalogSeeded(); return clone(data.schedules || []); },
    async getSchedule(id) { ensureCatalogSeeded(); return clone((data.schedules || []).find((s) => s.schedule_id === id)) || null; },
    async saveSchedule(schedule) {
      ensureCatalogSeeded();
      const idx = data.schedules.findIndex((s) => s.schedule_id === schedule.schedule_id);
      if (idx >= 0) data.schedules[idx] = clone(schedule);
      else data.schedules.push(clone(schedule));
      save();
      return clone(schedule);
    },
    async deleteSchedule(id) {
      ensureCatalogSeeded();
      const idx = data.schedules.findIndex((s) => s.schedule_id === id);
      if (idx === -1) return false;
      data.schedules.splice(idx, 1);
      save();
      return true;
    },

    // ---------- cars ----------
    async listCars() { ensureCatalogSeeded(); return clone(data.cars || []); },
    async getCar(id) { ensureCatalogSeeded(); return clone((data.cars || []).find((c) => c.car_id === id)) || null; },
    async saveCar(car) {
      ensureCatalogSeeded();
      const idx = data.cars.findIndex((c) => c.car_id === car.car_id);
      if (idx >= 0) data.cars[idx] = clone(car);
      else data.cars.push(clone(car));
      save();
      return clone(car);
    },
    async deleteCar(id) {
      ensureCatalogSeeded();
      const idx = data.cars.findIndex((c) => c.car_id === id);
      if (idx === -1) return false;
      data.cars.splice(idx, 1);
      save();
      return true;
    },

    // ---------- settings ----------
    async getSettings() {
      ensureCatalogSeeded();
      return clone({ ...DEFAULT_SETTINGS, ...(data.settings || {}) });
    },
    async saveSettings(patch = {}) {
      ensureCatalogSeeded();
      data.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}), ...clone(patch) };
      save();
      return clone(data.settings);
    },

    async verifyDatabaseHealth() {
      ensureCatalogSeeded();
      const started = Date.now();
      const probeKey = `_health_probe_${crypto.randomBytes(6).toString('hex')}`;
      data.settings[probeKey] = { probe: true };
      const readOk = Boolean(data.settings[probeKey]);
      delete data.settings[probeKey];
      return {
        connected: true,
        driver: 'memory',
        databaseName: file ? path.basename(file) : 'in-memory',
        requiredTables: ['admins', 'users', 'companies', 'buses', 'routes', 'schedules', 'bookings', 'booking_seats', 'payments'],
        missingTables: [],
        tableCounts: {
          admins: (data.admins || []).length,
          users: (data.users || []).length,
          companies: (data.companies || []).length,
          buses: (data.buses || []).length,
          routes: (data.routes || []).length,
          schedules: (data.schedules || []).length,
          bookings: (data.bookings || []).length,
          payments: (data.payments || []).length,
        },
        readOk: true,
        writeOk: readOk,
        latencyMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      };
    },
  };
}

module.exports = { createMemoryStore };
