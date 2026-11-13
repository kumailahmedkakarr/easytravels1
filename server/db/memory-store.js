'use strict';

/**
 * "No database" mode (for testing). Everything is kept in memory and saved to a small JSON file,
 * so bookings survive a restart. It follows the same rules as the MySQL store:
 * same methods, same seat locking, same results. Switch to MySQL later with DB_DRIVER=mysql.
 */
const fs = require('fs');
const path = require('path');
const { conflict } = require('../utils/errors');
const { bookingRef } = require('../utils/ids');

const clone = (v) => (v == null ? v : structuredClone(v));

function createMemoryStore({ file = null } = {}) {
  let data = { admins: [], bookings: [], slots: {}, messages: [] }; // slots: slotKey -> { seat: bookingId }

  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
    fs.renameSync(`${file}.tmp`, file);
  };

  return {
    async init() {
      if (file && fs.existsSync(file)) { try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* corrupt file: start fresh */ } }
    },
    async close() {},
    async ping() { return { driver: 'memory', connected: true, persistent: Boolean(file) }; },

    // ---------- admins ----------
    async listAdmins() {
      return clone(data.admins.map((a) => {
        const { passwordHash: _omit, ...rest } = a;
        return rest;
      }));
    },
    async findAdminById(id) { return clone(data.admins.find((a) => a.id === id)) || null; },
    async findAdminByEmail(email) { return clone(data.admins.find((a) => a.email.toLowerCase() === email.toLowerCase())) || null; },
    async createAdmin(admin) { data.admins.push(clone(admin)); save(); return clone(admin); },
    async updateAdmin(id, updateData) {
      const idx = data.admins.findIndex((a) => a.id === id);
      if (idx === -1) return null;
      data.admins[idx] = { ...data.admins[idx], ...clone(updateData) };
      save();
      const { passwordHash: _omit, ...rest } = data.admins[idx];
      return rest;
    },
    async deleteAdmin(id) {
      const idx = data.admins.findIndex((a) => a.id === id);
      if (idx === -1) return false;
      data.admins.splice(idx, 1);
      save();
      return true;
    },
    async setAdminPassword(id, passwordHash) {
      const admin = data.admins.find((a) => a.id === id);
      if (admin) { admin.passwordHash = passwordHash; save(); }
    },

    // ---------- users (customers) ----------
    async listUsers() {
      if (!data.users) data.users = [];
      return clone(data.users.map(({ passwordHash: _omit, ...rest }) => rest));
    },
    async findUserById(id) {
      if (!data.users) data.users = [];
      return clone(data.users.find((u) => u.id === id)) || null;
    },
    async findUserByEmail(email) {
      if (!data.users) data.users = [];
      return clone(data.users.find((u) => u.email.toLowerCase() === email.toLowerCase())) || null;
    },
    async findUserByCnic(cnic) {
      if (!data.users) data.users = [];
      return clone(data.users.find((u) => u.cnic === cnic)) || null;
    },
    async createUser(user) {
      if (!data.users) data.users = [];
      data.users.push(clone(user));
      save();
      const { passwordHash: _omit, ...rest } = user;
      return clone(rest);
    },

    // ---------- seat locks ----------
    async lockSeat({ lockKey, scheduleId, seatId, userId, expiresAt }) {
      if (!data.seatLocks) data.seatLocks = {};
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

    // ---------- bookings ----------
    async takenSeats(slotKey) { return Object.keys(data.slots[slotKey] || {}); },

    /** Checks idempotency, seat locks, transaction IDs, and seats atomically. */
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
      const taken = new Set([...baseline.map(String), ...Object.keys(slot)]);
      const clash = booking.seats.filter((s) => taken.has(String(s)));
      if (clash.length) throw conflict('Some seats were just booked by someone else', { unavailable: clash });

      let id = booking.id;
      if (!id) do { id = bookingRef(); } while (data.bookings.some((b) => b.id === id));

      let ticketNumber = booking.ticketNumber || booking.ticket_number;
      if (!ticketNumber && (booking.type === 'bus' || !booking.id)) {
        do {
          ticketNumber = `TKT-${new Date().getFullYear()}-${crypto.randomInt(100000, 1000000)}`;
        } while (data.bookings.some((b) => String(b.ticketNumber || '').toUpperCase() === ticketNumber.toUpperCase()));
      }

      const saved = {
        ...clone(booking),
        id,
        booking_ref: id,
        ticketNumber: ticketNumber || id,
        ticket_number: ticketNumber || id,
        scheduleId: scheduleId || booking.scheduleId || null,
        idempotencyKey: cleanIdempKey || null,
        slotKey,
        contactPhone: leadPhone,
        phoneKey: reqPhoneKey,
        paymentVerified: booking.paymentVerified !== undefined
          ? Boolean(booking.paymentVerified)
          : booking.status === 'Confirmed' || booking.status === 'Completed',
      };
      data.bookings.push(saved);
      data.slots[slotKey] = { ...slot, ...Object.fromEntries(booking.seats.map((s) => [String(s), id])) };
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

    /** Returns the cancelled booking, or null if it does not exist / was already cancelled. */
    async cancelBooking(id, whenIso) {
      const b = data.bookings.find((x) => x.id === id);
      if (!b || b.status === 'Cancelled') return null;
      b.status = 'Cancelled';
      b.booking_status = 'Cancelled';
      b.cancelledAt = whenIso;
      const slot = data.slots[b.slotKey] || {};
      Object.keys(slot).forEach((seat) => { if (slot[seat] === id) delete slot[seat]; });
      save();
      const { slotKey: _omit, ...out } = clone(b);
      return out;
    },

    async updateBookingStatus(id, newStatus, whenIso, { adminEmail = null } = {}) {
      const b = data.bookings.find((x) => x.id === id);
      if (!b) return null;
      b.status = newStatus;
      b.booking_status = newStatus;
      b.ticket_status = newStatus;
      if (newStatus === 'Confirmed') {
        b.paymentVerified = true;
        b.payment_verified = true;
        b.verifiedAt = whenIso || new Date().toISOString();
        if (adminEmail) b.verifiedBy = adminEmail;
      } else if (newStatus === 'Pending Verification' || newStatus === 'Pending' || newStatus === 'Payment Pending' || newStatus === 'Rejected') {
        b.paymentVerified = false;
        b.payment_verified = false;
      }
      if (newStatus === 'Cancelled' || newStatus === 'Rejected') {
        b.cancelledAt = whenIso || new Date().toISOString();
        const slot = data.slots[b.slotKey] || {};
        Object.keys(slot).forEach((seat) => { if (slot[seat] === id) delete slot[seat]; });
      }
      save();
      const { slotKey: _omit, ...out } = clone(b);
      return out;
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

    // ---------- companies (operators) ----------
    async listCompanies() { return clone(data.companies || []); },
    async getCompany(id) { return clone((data.companies || []).find((c) => c.id === id)) || null; },
    async saveCompany(company) {
      if (!data.companies) data.companies = [];
      const idx = data.companies.findIndex((c) => c.id === company.id);
      if (idx >= 0) data.companies[idx] = clone(company);
      else data.companies.push(clone(company));
      save();
      return clone(company);
    },
    async deleteCompany(id) {
      if (!data.companies) return false;
      const idx = data.companies.findIndex((c) => c.id === id);
      if (idx === -1) return false;
      data.companies.splice(idx, 1);
      save();
      return true;
    },

    // ---------- terminals ----------
    async listTerminals() { return clone(data.terminals || []); },
    async getTerminal(id) { return clone((data.terminals || []).find((t) => t.id === id)) || null; },
    async saveTerminal(terminal) {
      if (!data.terminals) data.terminals = [];
      const idx = data.terminals.findIndex((t) => t.id === terminal.id);
      if (idx >= 0) data.terminals[idx] = clone(terminal);
      else data.terminals.push(clone(terminal));
      save();
      return clone(terminal);
    },
    async deleteTerminal(id) {
      if (!data.terminals) return false;
      const idx = data.terminals.findIndex((t) => t.id === id);
      if (idx === -1) return false;
      data.terminals.splice(idx, 1);
      save();
      return true;
    },

    // ---------- buses ----------
    async listBuses() { return clone(data.buses || []); },
    async getBus(id) { return clone((data.buses || []).find((b) => b.id === id)) || null; },
    async saveBus(bus) {
      if (!data.buses) data.buses = [];
      const idx = data.buses.findIndex((b) => b.id === bus.id);
      if (idx >= 0) data.buses[idx] = clone(bus);
      else data.buses.push(clone(bus));
      save();
      return clone(bus);
    },
    async deleteBus(id) {
      if (!data.buses) return false;
      const idx = data.buses.findIndex((b) => b.id === id);
      if (idx === -1) return false;
      data.buses.splice(idx, 1);
      save();
      return true;
    },

    // ---------- schedules ----------
    async listSchedules() { return clone(data.schedules || []); },
    async getSchedule(id) { return clone((data.schedules || []).find((s) => s.schedule_id === id)) || null; },
    async saveSchedule(schedule) {
      if (!data.schedules) data.schedules = [];
      const idx = data.schedules.findIndex((s) => s.schedule_id === schedule.schedule_id);
      if (idx >= 0) data.schedules[idx] = clone(schedule);
      else data.schedules.push(clone(schedule));
      save();
      return clone(schedule);
    },
    async deleteSchedule(id) {
      if (!data.schedules) return false;
      const idx = data.schedules.findIndex((s) => s.schedule_id === id);
      if (idx === -1) return false;
      data.schedules.splice(idx, 1);
      save();
      return true;
    },

    // ---------- cars ----------
    async listCars() { return clone(data.cars || []); },
    async getCar(id) { return clone((data.cars || []).find((c) => c.car_id === id)) || null; },
    async saveCar(car) {
      if (!data.cars) data.cars = [];
      const idx = data.cars.findIndex((c) => c.car_id === car.car_id);
      if (idx >= 0) data.cars[idx] = clone(car);
      else data.cars.push(clone(car));
      save();
      return clone(car);
    },
    async deleteCar(id) {
      if (!data.cars) return false;
      const idx = data.cars.findIndex((c) => c.car_id === id);
      if (idx === -1) return false;
      data.cars.splice(idx, 1);
      save();
      return true;
    },
  };
}

module.exports = { createMemoryStore };
