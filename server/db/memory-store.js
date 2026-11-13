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

    /** Checks the seats and saves the booking in one step (JavaScript runs one request at a time, so no clash is possible). */
    async createBooking({ booking, slotKey, baseline = [] }) {
      const slot = data.slots[slotKey] || {};
      const taken = new Set([...baseline.map(String), ...Object.keys(slot)]);
      const clash = booking.seats.filter((s) => taken.has(String(s)));
      if (clash.length) throw conflict('Some seats were just booked by someone else', { unavailable: clash });

      let id = booking.id;
      if (!id) do { id = bookingRef(); } while (data.bookings.some((b) => b.id === id));
      const saved = { ...clone(booking), id, slotKey };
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

    async updateBookingStatus(id, newStatus, whenIso) {
      const b = data.bookings.find((x) => x.id === id);
      if (!b) return null;
      b.status = newStatus;
      b.booking_status = newStatus;
      b.ticket_status = newStatus;
      if (newStatus === 'Cancelled' || newStatus === 'Rejected') {
        b.cancelledAt = whenIso || new Date().toISOString();
        const slot = data.slots[b.slotKey] || {};
        Object.keys(slot).forEach((seat) => { if (slot[seat] === id) delete slot[seat]; });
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
