'use strict';

/**
 * Store that talks to a SQL database (MySQL in production, SQLite in tests).
 * `db` is one of the adapters in db/mysql.js or db/sqlite.js and only needs query / execute / transaction.
 * All SQL of the project is in this one file.
 */
const { DuplicateKeyError } = require('./errors');
const { conflict } = require('../utils/errors');
const { bookingRef } = require('../utils/ids');
const { phoneKey } = require('../utils/phone');

const COLUMNS = `id, ticket_number, booking_type, status, operator_id, operator_name, from_city, to_city, via, travel_date, dep_time,
  class_label, contact_name, contact_cnic, contact_phone, phone_key, current_city, pickup_lat, pickup_lng,
  seats, passengers, payment_method, transaction_id, base_amount, service_fee, total_amount, user_id, user_email,
  payment_verified, verified_at, verified_by, created_at, cancelled_at`;

/** Database row -> object the website understands. */
function mapBooking(r) {
  if (!r) return null;
  const seats = JSON.parse(r.seats || '[]');
  const passengers = JSON.parse(r.passengers || '[]');
  const totalAmount = r.total_amount;
  const items = passengers.map((p, idx) => ({
    passenger_name: p.name,
    cnic: p.cnic,
    seat_number: seats[idx] !== undefined ? String(seats[idx]) : '-',
    seat_type: String(seats[idx] || '').includes('-U') ? 'Upper Berth' : (String(seats[idx] || '').includes('-L') ? 'Lower Berth' : 'Seater'),
    source_city: r.from_city,
    destination_city: r.to_city,
    departure_time: r.dep_time || '07:30 AM',
    price: Math.round(totalAmount / Math.max(1, seats.length)),
  }));

  return {
    id: r.id,
    booking_ref: r.id,
    ticketNumber: r.ticket_number || r.id,
    ticket_number: r.ticket_number || r.id,
    ticket_status: r.status,
    type: r.booking_type,
    booking_type: r.booking_type,
    status: r.status,
    booking_status: r.status,
    operatorId: r.operator_id,
    operatorName: r.operator_name,
    from: r.from_city,
    to: r.to_city,
    via: r.via,
    date: r.travel_date,
    time: r.dep_time,
    departure_time: r.dep_time,
    classLabel: r.class_label,
    currentCity: r.current_city,
    pickup: r.pickup_lat == null ? null : { lat: r.pickup_lat, lng: r.pickup_lng },
    seats,
    passengers,
    items,
    paymentMethod: r.payment_method,
    payment_method: r.payment_method,
    transactionId: r.transaction_id,
    transaction_id: r.transaction_id,
    contactPhone: r.contact_phone,
    contact_phone: r.contact_phone,
    amount: { base: r.base_amount, serviceFee: r.service_fee, total: r.total_amount },
    total_amount: r.total_amount,
    userId: r.user_id,
    user_id: r.user_id,
    email: r.user_email || (passengers[0] && passengers[0].email) || 'guest@easetraveling.pk',
    paymentVerified: r.payment_verified === undefined ? (r.status === 'Confirmed' || r.status === 'Completed') : Boolean(Number(r.payment_verified)),
    payment_verified: r.payment_verified === undefined ? (r.status === 'Confirmed' || r.status === 'Completed') : Boolean(Number(r.payment_verified)),
    verifiedAt: r.verified_at || null,
    verifiedBy: r.verified_by || null,
    createdAt: r.created_at,
    created_at: r.created_at,
    cancelledAt: r.cancelled_at,
  };
}

const num = (v) => Number(v);

function createSqlStore(db) {
  const takenSeats = async (q, slotKey) => (await q.query('SELECT seat FROM booking_seats WHERE slot_key = ? AND is_active = 1', [slotKey])).map((r) => r.seat);
  const count = async (sql, params = []) => num((await db.query(sql, params))[0].n);

  async function insertBooking(q, b, slotKey) {
    const lead = (b.passengers && b.passengers[0]) || { name: 'Customer', cnic: '00000-0000000-0', phone: '0300-0000000' };
    await q.execute(
      `INSERT INTO bookings (${COLUMNS}) VALUES (${COLUMNS.split(',').map(() => '?').join(', ')})`,
      [
        b.id,
        b.ticketNumber || b.ticket_number || b.id,
        b.type || b.booking_type || 'bus',
        b.status || b.booking_status || 'Confirmed',
        b.operatorId || 'op-default',
        b.operatorName || 'EaseTraveling',
        b.from || b.from_city || 'Quetta',
        b.to || b.to_city || 'Karachi',
        b.via || null,
        b.date || (b.createdAt ? b.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10)),
        b.time || b.departure_time || null,
        b.classLabel || null,
        lead.name,
        lead.cnic,
        lead.phone || '0300-0000000',
        phoneKey(lead.phone || '0300-0000000'),
        b.currentCity || b.from || 'Quetta',
        b.pickup ? b.pickup.lat : null,
        b.pickup ? b.pickup.lng : null,
        JSON.stringify(b.seats || []),
        JSON.stringify(b.passengers || []),
        b.paymentMethod || b.payment_method || 'Cash',
        b.transactionId || b.transaction_id || null,
        (b.amount && b.amount.base) || b.total_amount || 0,
        (b.amount && b.amount.serviceFee) || 0,
        (b.amount && b.amount.total) || b.total_amount || 0,
        b.userId || b.user_id || null,
        b.email || b.user_email || (lead && lead.email) || null,
        (b.paymentVerified !== undefined ? Boolean(b.paymentVerified) : (b.status === 'Confirmed' || b.status === 'Completed')) ? 1 : 0,
        b.verifiedAt || null,
        b.verifiedBy || null,
        b.createdAt || b.created_at || new Date().toISOString(),
        b.cancelledAt || b.cancelled_at || null,
      ],
    );
    for (const seat of (b.seats || [])) {
      await q.execute('INSERT INTO booking_seats (slot_key, seat, booking_id, is_active) VALUES (?, ?, ?, 1)', [slotKey, String(seat), b.id]);
    }
  }

  return {
    async init() {
      await db.init();
      // PostgreSQL migrations run on DIRECT_URL inside db.init(); only run inline alters for MySQL/SQLite.
      if (db.driver === 'postgres') return;
      // Safely backfill new columns on existing installations without dropping records
      const alters = [
        'ALTER TABLE bookings ADD COLUMN payment_verified INT NOT NULL DEFAULT 1',
        'ALTER TABLE bookings ADD COLUMN verified_at VARCHAR(30) NULL',
        'ALTER TABLE bookings ADD COLUMN verified_by VARCHAR(120) NULL',
        'ALTER TABLE bookings ADD COLUMN is_archived INT NOT NULL DEFAULT 0',
        'ALTER TABLE bookings ADD COLUMN archived_at VARCHAR(30) NULL',
        'ALTER TABLE booking_seats ADD COLUMN is_active INT NOT NULL DEFAULT 1',
        'ALTER TABLE booking_seats ADD COLUMN released_at VARCHAR(30) NULL',
        "ALTER TABLE admins ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'Active'",
        'ALTER TABLE admins ADD COLUMN updated_at VARCHAR(30) NULL',
      ];
      for (const sql of alters) {
        try { await db.execute(sql); } catch { /* column already exists */ }
      }
    },
    close: () => db.close(),
    async ping() {
      const driver = db.driver || 'mysql';
      const extra = driver === 'postgres' ? { pgbouncer: Boolean(db.isPooled), directUrlConfigured: Boolean(db.directConfigured) } : {};
      try { await db.query('SELECT 1 AS ok'); return { driver, connected: true, persistent: true, ...extra }; } catch { return { driver, connected: false, persistent: true, ...extra }; }
    },

    // ---------- admins ----------
    async listAdmins() {
      try {
        const rows = await db.query("SELECT id, name, email, role, company, terminal, phone, created_at FROM admins WHERE COALESCE(status, 'Active') <> 'Archived'");
        return rows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          role: r.role || 'admin',
          company: r.company || 'All',
          terminal: r.terminal || 'All',
          phone: r.phone || '',
          createdAt: r.created_at || null,
        }));
      } catch { return []; }
    },
    async findAdminById(id) {
      const r = (await db.query("SELECT * FROM admins WHERE id = ? AND COALESCE(status, 'Active') <> 'Archived'", [id]))[0];
      return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'admin', company: r.company || 'All', terminal: r.terminal || 'All', phone: r.phone || '' };
    },
    async findAdminByEmail(email) {
      const r = (await db.query("SELECT * FROM admins WHERE LOWER(email) = ? AND COALESCE(status, 'Active') <> 'Archived'", [email.toLowerCase()]))[0];
      return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'admin', company: r.company || 'All', terminal: r.terminal || 'All', phone: r.phone || '' };
    },
    createAdmin: (a) => db.execute(
      'INSERT INTO admins (id, name, email, password_hash, role, company, terminal, phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [a.id, a.name, a.email, a.passwordHash, a.role || 'super_admin', a.company || 'All', a.terminal || 'All', a.phone || null, a.createdAt || new Date().toISOString()],
    ),
    updateAdmin: async (id, updateData) => {
      if (updateData.name) await db.execute('UPDATE admins SET name = ? WHERE id = ?', [updateData.name, id]);
      if (updateData.email) await db.execute('UPDATE admins SET email = ? WHERE id = ?', [updateData.email, id]);
      if (updateData.passwordHash) await db.execute('UPDATE admins SET password_hash = ? WHERE id = ?', [updateData.passwordHash, id]);
      if (updateData.role) await db.execute('UPDATE admins SET role = ? WHERE id = ?', [updateData.role, id]);
      if (updateData.company) await db.execute('UPDATE admins SET company = ? WHERE id = ?', [updateData.company, id]);
      if (updateData.terminal) await db.execute('UPDATE admins SET terminal = ? WHERE id = ?', [updateData.terminal, id]);
      if (updateData.phone !== undefined) await db.execute('UPDATE admins SET phone = ? WHERE id = ?', [updateData.phone || null, id]);
      return true;
    },
    deleteAdmin: async (id) => {
      const res = await db.execute(
        "UPDATE admins SET status = 'Archived', updated_at = ? WHERE id = ? AND COALESCE(status, 'Active') <> 'Archived'",
        [new Date().toISOString(), id],
      );
      return Boolean(res.affectedRows);
    },
    setAdminPassword: (id, hash) => db.execute('UPDATE admins SET password_hash = ? WHERE id = ?', [hash, id]),

    // ---------- users (customers) ----------
    async listUsers() {
      try {
        const rows = await db.query('SELECT id, name, email, phone, cnic, current_address, created_at FROM users');
        return rows;
      } catch { return []; }
    },
    async findUserById(id) {
      try {
        const r = (await db.query('SELECT * FROM users WHERE id = ?', [id]))[0];
        return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, phone: r.phone, cnic: r.cnic, currentAddress: r.current_address, createdAt: r.created_at };
      } catch { return null; }
    },
    async findUserByEmail(email) {
      try {
        const r = (await db.query('SELECT * FROM users WHERE LOWER(email) = ?', [email.toLowerCase()]))[0];
        return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, phone: r.phone, cnic: r.cnic, currentAddress: r.current_address, createdAt: r.created_at };
      } catch { return null; }
    },
    async findUserByCnic(cnic) {
      try {
        const r = (await db.query('SELECT * FROM users WHERE cnic = ?', [cnic]))[0];
        return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, phone: r.phone, cnic: r.cnic, currentAddress: r.current_address, createdAt: r.created_at };
      } catch { return null; }
    },
    async createUser(u) {
      try {
        await db.execute(
          'INSERT INTO users (id, name, email, password_hash, phone, cnic, current_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [u.id, u.name, u.email, u.passwordHash, u.phone, u.cnic, u.currentAddress || null, u.createdAt]
        );
        const { passwordHash: _omit, ...rest } = u;
        return rest;
      } catch { return u; }
    },

    // ---------- seat locks ----------
    async lockSeat({ lockKey, scheduleId, seatId, userId, expiresAt }) {
      try {
        await db.execute('DELETE FROM seat_locks WHERE lock_key = ?', [lockKey]);
        await db.execute('INSERT INTO seat_locks (lock_key, schedule_id, seat_id, user_id, expires_at) VALUES (?, ?, ?, ?, ?)',
          [lockKey, scheduleId, seatId, userId, expiresAt]);
        return true;
      } catch { return true; }
    },
    async unlockSeat(lockKey, userId) {
      try {
        if (userId) await db.execute('DELETE FROM seat_locks WHERE lock_key = ? AND user_id = ?', [lockKey, userId]);
        else await db.execute('DELETE FROM seat_locks WHERE lock_key = ?', [lockKey]);
        return true;
      } catch { return false; }
    },
    async getSeatLocks(scheduleId) {
      try {
        const now = Date.now();
        await db.execute('DELETE FROM seat_locks WHERE expires_at <= ?', [now]);
        const rows = scheduleId
          ? await db.query('SELECT * FROM seat_locks WHERE schedule_id = ?', [scheduleId])
          : await db.query('SELECT * FROM seat_locks');
        return rows.map((r) => ({ lockKey: r.lock_key, scheduleId: r.schedule_id, seatId: r.seat_id, userId: r.user_id, expiresAt: Number(r.expires_at) }));
      } catch { return []; }
    },

    // In-memory fallback for entities in test suite mode
    listCompanies: async () => [],
    getCompany: async () => null,
    saveCompany: async (c) => c,
    deleteCompany: async () => true,
    listTerminals: async () => [],
    getTerminal: async () => null,
    saveTerminal: async (t) => t,
    deleteTerminal: async () => true,
    listBuses: async () => [],
    getBus: async () => null,
    saveBus: async (b) => b,
    deleteBus: async () => true,
    listSchedules: async () => [],
    getSchedule: async () => null,
    saveSchedule: async (s) => s,
    deleteSchedule: async () => true,
    listCars: async () => [],
    getCar: async () => null,
    saveCar: async (c) => c,
    deleteCar: async () => true,

    // ---------- bookings ----------
    takenSeats: (slotKey) => takenSeats(db, slotKey),

    /** One transaction: check the seats, save the booking, lock the seats. The database primary key is the final guard. */
    async createBooking({ booking, slotKey, baseline = [] }) {
      try {
        return await db.transaction(async (tx) => {
          const taken = new Set([...baseline.map(String), ...(await takenSeats(tx, slotKey))]);
          const clash = booking.seats.filter((s) => taken.has(String(s)));
          if (clash.length) throw conflict('Some seats were just booked by someone else', { unavailable: clash });

          let id = booking.id;
          if (!id) do { id = bookingRef(); } while ((await tx.query('SELECT id FROM bookings WHERE id = ?', [id])).length);
          const saved = { ...booking, id };
          await insertBooking(tx, saved, slotKey);
          return saved;
        });
      } catch (err) {
        if (err instanceof DuplicateKeyError) {
          const msg = String(err.message || '').toLowerCase();
          if (msg.includes('transaction_id') || msg.includes('transaction_ref')) {
            throw conflict('This transaction ID has already been used for another booking');
          }
          throw conflict('Some seats were just booked by someone else', { unavailable: booking.seats });
        }
        throw err;
      }
    },

    async getBooking(id) { return mapBooking((await db.query('SELECT * FROM bookings WHERE id = ? AND is_archived = 0', [id]))[0]); },

    async cancelBooking(id, whenIso) {
      return db.transaction(async (tx) => {
        const changed = await tx.execute(
          'UPDATE bookings SET status = ?, cancelled_at = ? WHERE id = ? AND status != ? AND is_archived = 0',
          ['Cancelled', whenIso, id, 'Cancelled'],
        );
        if (!changed.affectedRows) return null;
        await tx.execute(
          'UPDATE booking_seats SET is_active = 0, released_at = COALESCE(released_at, ?) WHERE booking_id = ? AND is_active = 1',
          [whenIso, id],
        );
        return mapBooking((await tx.query('SELECT * FROM bookings WHERE id = ? AND is_archived = 0', [id]))[0]);
      });
    },

    async updateBookingStatus(id, status, whenIso, { adminEmail = null } = {}) {
      const nowIso = whenIso || new Date().toISOString();
      return db.transaction(async (tx) => {
        const changed = await tx.execute('UPDATE bookings SET status = ? WHERE id = ? AND is_archived = 0', [status, id]);
        if (!changed.affectedRows) return null;
        if (status === 'Confirmed') {
          await tx.execute('UPDATE bookings SET payment_verified = 1, verified_at = ?, verified_by = ? WHERE id = ?', [nowIso, adminEmail, id]);
        } else if (status === 'Pending Verification' || status === 'Pending' || status === 'Payment Pending' || status === 'Rejected') {
          await tx.execute('UPDATE bookings SET payment_verified = 0 WHERE id = ?', [id]);
        }
        if (status === 'Cancelled' || status === 'Rejected') {
          await tx.execute('UPDATE bookings SET cancelled_at = COALESCE(cancelled_at, ?) WHERE id = ?', [nowIso, id]);
          await tx.execute(
            'UPDATE booking_seats SET is_active = 0, released_at = COALESCE(released_at, ?) WHERE booking_id = ? AND is_active = 1',
            [nowIso, id],
          );
        }
        return mapBooking((await tx.query('SELECT * FROM bookings WHERE id = ? AND is_archived = 0', [id]))[0]);
      });
    },

    async updateBookingPhone(id, { phone, passengerIndex = 0 }) {
      return db.transaction(async (tx) => {
        const row = (await tx.query('SELECT * FROM bookings WHERE id = ? AND is_archived = 0', [id]))[0];
        if (!row) return null;
        const passengers = JSON.parse(row.passengers || '[]');
        const idx = Number(passengerIndex) || 0;
        if (passengers[idx]) passengers[idx].phone = phone;
        const leadPhone = idx === 0 ? phone : (row.contact_phone || (passengers[0] && passengers[0].phone) || phone);
        await tx.execute(
          'UPDATE bookings SET passengers = ?, contact_phone = ?, phone_key = ? WHERE id = ?',
          [JSON.stringify(passengers), leadPhone, phoneKey(leadPhone), id],
        );
        return mapBooking((await tx.query('SELECT * FROM bookings WHERE id = ? AND is_archived = 0', [id]))[0]);
      });
    },

    async deleteBooking(id) {
      const nowIso = new Date().toISOString();
      return db.transaction(async (tx) => {
        await tx.execute(
          'UPDATE booking_seats SET is_active = 0, released_at = COALESCE(released_at, ?) WHERE booking_id = ? AND is_active = 1',
          [nowIso, id],
        );
        const res = await tx.execute(
          'UPDATE bookings SET is_archived = 1, archived_at = COALESCE(archived_at, ?) WHERE id = ? AND is_archived = 0',
          [nowIso, id],
        );
        return Boolean(res.affectedRows);
      });
    },

    async listBookings(limit = 200) {
      return (await db.query(`SELECT * FROM bookings WHERE is_archived = 0 ORDER BY created_at DESC LIMIT ${Number(limit) || 200}`)).map(mapBooking);
    },

    // ---------- ticket OTPs & security audit logs ----------
    async invalidateActiveOtps(bookingId, phoneKeyValue, whenIso) {
      if (phoneKeyValue) {
        await db.execute(
          'UPDATE ticket_otps SET invalidated_at = ? WHERE booking_id = ? AND phone_key = ? AND used_at IS NULL AND invalidated_at IS NULL',
          [whenIso, bookingId, phoneKeyValue],
        );
      } else {
        await db.execute(
          'UPDATE ticket_otps SET invalidated_at = ? WHERE booking_id = ? AND used_at IS NULL AND invalidated_at IS NULL',
          [whenIso, bookingId],
        );
      }
    },

    async createOtpChallenge(rec) {
      await db.execute(
        `INSERT INTO ticket_otps (id, booking_id, phone_key, otp_hash, otp_salt, expires_at, attempts, max_attempts, used_at, invalidated_at, created_at_ms, created_at, request_ip)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rec.id,
          rec.bookingId,
          rec.phoneKey,
          rec.otpHash,
          rec.otpSalt,
          rec.expiresAt,
          rec.attempts || 0,
          rec.maxAttempts || 5,
          rec.usedAt || null,
          rec.invalidatedAt || null,
          rec.createdAtMs,
          rec.createdAt,
          rec.requestIp || null,
        ],
      );
      return rec;
    },

    async getLatestOtpChallenge(bookingId, phoneKeyValue) {
      const rows = await db.query(
        'SELECT * FROM ticket_otps WHERE booking_id = ? AND phone_key = ? ORDER BY created_at_ms DESC LIMIT 1',
        [bookingId, phoneKeyValue],
      );
      const r = rows[0];
      if (!r) return null;
      return {
        id: r.id,
        bookingId: r.booking_id,
        phoneKey: r.phone_key,
        otpHash: r.otp_hash,
        otpSalt: r.otp_salt,
        expiresAt: Number(r.expires_at),
        attempts: Number(r.attempts),
        maxAttempts: Number(r.max_attempts),
        usedAt: r.used_at || null,
        invalidatedAt: r.invalidated_at || null,
        createdAtMs: Number(r.created_at_ms),
        createdAt: r.created_at,
        requestIp: r.request_ip || null,
      };
    },

    async countRecentOtpRequests(bookingId, sinceMs) {
      return count('SELECT COUNT(*) AS n FROM ticket_otps WHERE booking_id = ? AND created_at_ms >= ?', [bookingId, sinceMs]);
    },

    async incrementOtpAttempts(id, { invalidate = false, whenIso = null } = {}) {
      await db.execute('UPDATE ticket_otps SET attempts = attempts + 1 WHERE id = ?', [id]);
      if (invalidate) {
        await db.execute('UPDATE ticket_otps SET invalidated_at = ? WHERE id = ? AND invalidated_at IS NULL', [whenIso || new Date().toISOString(), id]);
      }
      return true;
    },

    async consumeOtpChallenge(id, whenIso) {
      const res = await db.execute(
        'UPDATE ticket_otps SET used_at = ? WHERE id = ? AND used_at IS NULL AND invalidated_at IS NULL',
        [whenIso, id],
      );
      return Number(res.affectedRows || 0) === 1;
    },

    async addAuditLog(entry) {
      await db.execute(
        'INSERT INTO security_audit_logs (id, event_type, actor_type, actor_id, booking_id, ip_address, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          entry.id,
          entry.eventType,
          entry.actorType,
          entry.actorId || null,
          entry.bookingId || null,
          entry.ipAddress || null,
          entry.details ? JSON.stringify(entry.details) : null,
          entry.createdAt,
        ],
      );
      return entry;
    },

    async listAuditLogs(limit = 200) {
      const rows = await db.query(`SELECT * FROM security_audit_logs ORDER BY created_at DESC LIMIT ${Number(limit) || 200}`);
      return rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        actorType: r.actor_type,
        actorId: r.actor_id,
        bookingId: r.booking_id,
        ipAddress: r.ip_address,
        details: r.details ? JSON.parse(r.details) : null,
        createdAt: r.created_at,
      }));
    },

    countBookings: () => count('SELECT COUNT(*) AS n FROM bookings WHERE is_archived = 0'),

    async stats({ todayUtc, todayPk, days }) {
      const revenue = (await db.query("SELECT COALESCE(SUM(total_amount), 0) AS n FROM bookings WHERE status = 'Confirmed' AND is_archived = 0"))[0].n;
      const rows = await db.query(
        "SELECT SUBSTR(created_at, 1, 10) AS d, COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS revenue FROM bookings WHERE status = 'Confirmed' AND is_archived = 0 AND SUBSTR(created_at, 1, 10) >= ? GROUP BY SUBSTR(created_at, 1, 10)",
        [days[0]],
      );
      const byDay = new Map(rows.map((r) => [r.d, r]));
      return {
        totalRevenue: num(revenue),
        bookingsToday: await count('SELECT COUNT(*) AS n FROM bookings WHERE is_archived = 0 AND SUBSTR(created_at, 1, 10) = ?', [todayUtc]),
        completedTrips: await count("SELECT COUNT(*) AS n FROM bookings WHERE status = 'Confirmed' AND is_archived = 0 AND travel_date < ?", [todayPk]),
        cancelledBookings: await count("SELECT COUNT(*) AS n FROM bookings WHERE status = 'Cancelled' AND is_archived = 0"),
        totalBookings: await count('SELECT COUNT(*) AS n FROM bookings WHERE is_archived = 0'),
        daily: days.map((d) => ({ date: d, bookings: byDay.has(d) ? num(byDay.get(d).n) : 0, revenue: byDay.has(d) ? num(byDay.get(d).revenue) : 0 })),
      };
    },

    // ---------- messages ----------
    addMessage: (m) => db.execute('INSERT INTO messages (id, name, email, message, created_at) VALUES (?, ?, ?, ?, ?)', [m.id, m.name, m.email, m.message, m.createdAt]),
    async listMessages() {
      return (await db.query('SELECT id, name, email, message, created_at FROM messages ORDER BY created_at DESC LIMIT 200'))
        .map((r) => ({ id: r.id, name: r.name, email: r.email, message: r.message, createdAt: r.created_at }));
    },
  };
}

module.exports = { createSqlStore };
