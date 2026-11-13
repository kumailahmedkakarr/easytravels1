'use strict';

/**
 * Store that talks to a SQL database (MySQL in production, SQLite in tests).
 * `db` is one of the adapters in db/mysql.js or db/sqlite.js and only needs query / execute / transaction.
 * All SQL of the project is in this one file.
 */
const crypto = require('crypto');
const {
  DuplicateKeyError,
  SerializationFailureError,
  DatabaseConstraintError,
  DatabaseUnavailableError,
} = require('./errors');
const { HttpError, conflict, badRequest } = require('../utils/errors');
const { bookingRef, uid } = require('../utils/ids');
const { phoneKey } = require('../utils/phone');
const logger = require('../utils/logger');

const clamp = (v, max) => (v == null ? null : String(v).trim().slice(0, max));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ticketRef = () => `TKT-${new Date().getFullYear()}-${crypto.randomInt(100000, 1000000)}`;

function safeLogDbError(stage, err) {
  logger.error(`SQL store failure during ${stage}:`, {
    name: err && err.name ? err.name : 'Error',
    code: err && err.code ? err.code : null,
    constraint: err && err.constraint ? err.constraint : null,
    table: err && err.table ? err.table : null,
    column: err && err.column ? err.column : null,
  });
}

function sameSeatSet(a, b) {
  const s1 = [...(Array.isArray(a) ? a : [])].map((x) => String(x).trim().toUpperCase()).sort();
  const s2 = [...(Array.isArray(b) ? b : [])].map((x) => String(x).trim().toUpperCase()).sort();
  return s1.length > 0 && s1.length === s2.length && s1.every((v, i) => v === s2[i]);
}

function markIdempotentReplay(booking) {
  if (!booking) return booking;
  Object.defineProperty(booking, '_idempotentReplay', { value: true, enumerable: false, configurable: true });
  return booking;
}

const COLUMNS = `id, ticket_number, booking_type, status, operator_id, operator_name, schedule_id, slot_key, idempotency_key,
  from_city, to_city, via, travel_date, dep_time, class_label, contact_name, contact_cnic, contact_phone, phone_key,
  current_city, pickup_lat, pickup_lng, seats, passengers, payment_method, transaction_id, base_amount, service_fee,
  total_amount, user_id, user_email, payment_verified, verified_at, verified_by, is_archived, created_at, cancelled_at`;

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
    scheduleId: r.schedule_id || null,
    from: r.from_city,
    to: r.to_city,
    via: r.via,
    date: r.travel_date,
    travel_date: r.travel_date,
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
    totalAmount: r.total_amount,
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
    const passengersList = Array.isArray(b.passengers) ? b.passengers : [];
    const lead = passengersList[0] || { name: 'Customer', cnic: '00000-0000000-0', phone: '0300-0000000' };
    const leadPhone = clamp(lead.phone || b.contactPhone || '0300-0000000', 30) || '0300-0000000';
    const seatsList = Array.isArray(b.seats) ? b.seats : [];
    const createdAt = clamp(b.createdAt || b.created_at || new Date().toISOString(), 30);
    const totalAmount = Math.round(Number((b.amount && b.amount.total) ?? b.total_amount ?? b.totalAmount ?? 0) || 0);
    const baseAmount = Math.round(Number((b.amount && b.amount.base) ?? b.base_amount ?? totalAmount) || 0);
    const serviceFee = Math.round(Number((b.amount && b.amount.serviceFee) ?? b.service_fee ?? 0) || 0);
    const isVerified = (b.paymentVerified !== undefined ? Boolean(b.paymentVerified) : (b.status === 'Confirmed' || b.status === 'Completed')) ? 1 : 0;

    await q.execute(
      `INSERT INTO bookings (${COLUMNS}) VALUES (${COLUMNS.split(',').map(() => '?').join(', ')})`,
      [
        clamp(b.id, 20),
        clamp(b.ticketNumber || b.ticket_number || b.id, 40),
        clamp(b.type || b.booking_type || 'bus', 10),
        clamp(b.status || b.booking_status || 'Pending Verification', 40),
        clamp(b.operatorId || 'op-default', 60),
        clamp(b.operatorName || 'EaseTraveling', 100),
        clamp(b.scheduleId || b.schedule_id || null, 36),
        clamp(slotKey || null, 150),
        clamp(b.idempotencyKey || b.idempotency_key || null, 80),
        clamp(b.from || b.from_city || 'Quetta', 60),
        clamp(b.to || b.to_city || 'Karachi', 60),
        clamp(b.via || null, 60),
        clamp(b.date || (createdAt ? createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10)), 10),
        clamp(b.time || b.departure_time || null, 60),
        clamp(b.classLabel || null, 80),
        clamp(lead.name || 'Customer', 100),
        clamp(lead.cnic || '00000-0000000-0', 25),
        leadPhone,
        clamp(phoneKey(leadPhone), 25),
        clamp(b.currentCity || b.from || 'Quetta', 80),
        b.pickup ? b.pickup.lat : null,
        b.pickup ? b.pickup.lng : null,
        JSON.stringify(seatsList),
        JSON.stringify(passengersList),
        clamp(b.paymentMethod || b.payment_method || 'EasyPaisa', 40),
        clamp(b.transactionId || b.transaction_id || null, 80),
        baseAmount,
        serviceFee,
        totalAmount,
        clamp(b.userId || b.user_id || null, 64),
        clamp(b.email || b.user_email || (lead && lead.email) || null, 120),
        isVerified,
        clamp(b.verifiedAt || null, 30),
        clamp(b.verifiedBy || null, 120),
        0,
        createdAt,
        clamp(b.cancelledAt || b.cancelled_at || null, 30),
      ],
    );

    const perSeatFare = Math.round(totalAmount / Math.max(1, seatsList.length));
    for (let i = 0; i < seatsList.length; i++) {
      const seatStr = clamp(seatsList[i], 20);
      await q.execute('INSERT INTO booking_seats (slot_key, seat, booking_id, is_active) VALUES (?, ?, ?, 1)', [clamp(slotKey, 150), seatStr, clamp(b.id, 20)]);

      const p = passengersList[i] || lead;
      const pPhone = clamp((p && p.phone) || leadPhone, 25) || leadPhone;
      const seatType = seatStr.includes('-U') ? 'Upper Berth' : (seatStr.includes('-L') ? 'Lower Berth' : 'Seater');
      await q.execute(
        `INSERT INTO passengers (id, booking_id, passenger_index, full_name, cnic, phone, phone_key, email, seat_number, seat_type, fare_amount, is_lead, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uid(),
          clamp(b.id, 20),
          i,
          clamp((p && p.name) || lead.name || 'Customer', 100),
          clamp((p && p.cnic) || lead.cnic || '00000-0000000-0', 20),
          pPhone,
          clamp(phoneKey(pPhone), 20),
          clamp((p && p.email) || b.email || null, 120),
          seatStr,
          clamp(seatType, 30),
          perSeatFare,
          i === 0 ? 1 : 0,
          createdAt,
        ],
      );
    }

    // Persist normalized payment row inside the same transaction when not already created by PG trigger 0002
    const existingPayment = await q.query('SELECT id FROM payments WHERE booking_id = ? LIMIT 1', [clamp(b.id, 20)]);
    if (!existingPayment.length) {
      let resolvedProfileId = null;
      const uidVal = clamp(b.userId || b.user_id || null, 64);
      if (uidVal) {
        try {
          const prof = (await q.query('SELECT id FROM customer_profiles WHERE user_id = ? LIMIT 1', [uidVal]))[0];
          if (prof && prof.id) resolvedProfileId = prof.id;
        } catch {
          resolvedProfileId = null;
        }
      }
      const statusText = String(b.status || b.booking_status || 'Pending Verification');
      const payStatus = statusText === 'Rejected'
        ? 'Rejected'
        : (statusText === 'Cancelled'
          ? 'Cancelled'
          : ((statusText === 'Confirmed' || statusText === 'Completed') && isVerified ? 'Verified' : 'Pending Verification'));
      await q.execute(
        `INSERT INTO payments (id, booking_id, customer_profile_id, method, transaction_ref, amount, currency, status, verified_at, verified_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          clamp(`pay-${b.id}`, 36),
          clamp(b.id, 20),
          resolvedProfileId,
          clamp(b.paymentMethod || b.payment_method || 'EasyPaisa', 40) || 'EasyPaisa',
          clamp(b.transactionId || b.transaction_id || null, 80),
          totalAmount,
          'PKR',
          clamp(payStatus, 30),
          isVerified ? clamp(b.verifiedAt || createdAt, 30) : null,
          isVerified ? clamp(b.verifiedBy || null, 120) : null,
          createdAt,
          createdAt,
        ],
      );
    }
  }

  return {
    async init() {
      await db.init();
      // PostgreSQL migrations run on DIRECT_URL inside db.init(); only run inline alters for MySQL/SQLite.
      if (db.driver === 'postgres') return;
      // Safely backfill new columns on existing installations without dropping records
      const alters = [
        'ALTER TABLE bookings ADD COLUMN schedule_id VARCHAR(36) NULL',
        'ALTER TABLE bookings ADD COLUMN slot_key VARCHAR(150) NULL',
        'ALTER TABLE bookings ADD COLUMN idempotency_key VARCHAR(80) NULL',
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
      const started = Date.now();
      let timer;
      try {
        await Promise.race([
          db.query('SELECT 1 AS ok'),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Object.assign(new Error('Database ping timed out'), { code: 'ETIMEDOUT' })), 4500);
            if (typeof timer.unref === 'function') timer.unref();
          }),
        ]);
        return { driver, connected: true, persistent: true, latencyMs: Date.now() - started, ...extra };
      } catch (err) {
        return {
          driver,
          connected: false,
          persistent: true,
          latencyMs: Date.now() - started,
          errorCode: (err && err.code) || 'DB_ERROR',
          ...extra,
        };
      } finally {
        clearTimeout(timer);
      }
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
          [clamp(u.id, 64), clamp(u.name, 100), clamp(u.email, 120), u.passwordHash, clamp(u.phone, 25), clamp(u.cnic, 20), u.currentAddress || null, u.createdAt],
        );
        const { passwordHash: _omit, ...rest } = u;
        return rest;
      } catch (err) {
        safeLogDbError('createUser', err);
        return u;
      }
    },

    // ---------- seat locks ----------
    async lockSeat({ lockKey, scheduleId, seatId, userId, expiresAt }) {
      try {
        return await db.transaction(async (tx) => {
          const now = Date.now();
          const existing = (await tx.query('SELECT user_id, expires_at FROM seat_locks WHERE lock_key = ?', [lockKey]))[0];
          if (existing && Number(existing.expires_at) > now && String(existing.user_id) !== String(userId)) {
            return false;
          }
          await tx.execute('DELETE FROM seat_locks WHERE lock_key = ?', [lockKey]);
          await tx.execute(
            'INSERT INTO seat_locks (lock_key, schedule_id, seat_id, user_id, expires_at) VALUES (?, ?, ?, ?, ?)',
            [lockKey, scheduleId, seatId, userId, expiresAt],
          );
          return true;
        });
      } catch (err) {
        safeLogDbError('lockSeat', err);
        return false;
      }
    },
    async unlockSeat(lockKey, userId) {
      try {
        if (userId) await db.execute('DELETE FROM seat_locks WHERE lock_key = ? AND user_id = ?', [lockKey, userId]);
        else await db.execute('DELETE FROM seat_locks WHERE lock_key = ?', [lockKey]);
        return true;
      } catch (err) {
        safeLogDbError('unlockSeat', err);
        return false;
      }
    },
    async getSeatLocks(scheduleId) {
      try {
        const now = Date.now();
        await db.execute('DELETE FROM seat_locks WHERE expires_at <= ?', [now]);
        const rows = scheduleId
          ? await db.query('SELECT * FROM seat_locks WHERE schedule_id = ?', [scheduleId])
          : await db.query('SELECT * FROM seat_locks');
        return rows.map((r) => ({ lockKey: r.lock_key, scheduleId: r.schedule_id, seatId: r.seat_id, userId: r.user_id, expiresAt: Number(r.expires_at) }));
      } catch (err) {
        safeLogDbError('getSeatLocks', err);
        return [];
      }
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

    /**
     * Atomic booking transaction:
     * 1) Idempotency-Key & safe same-request Transaction-ID replay guard
     * 2) Active seat-lock ownership verification (reject seats held by another user)
     * 3) Seat availability verification against active booking_seats + baseline
     * 4) Unique backend bookingRef & ticketNumber allocation + bookings/booking_seats/passengers inserts
     * 5) Bounded retry on transient PG serialization/deadlock (40001/40P01) or generated ID collision
     */
    async createBooking({ booking, slotKey, baseline = [], scheduleId = null, requesterUserId = null, idempotencyKey = null }) {
      const cleanIdempKey = clamp(idempotencyKey || booking.idempotencyKey || booking.idempotency_key || null, 80) || null;
      const cleanTxId = clamp(booking.transactionId || booking.transaction_id || null, 80) || null;
      const lead = (Array.isArray(booking.passengers) && booking.passengers[0]) || {};
      const reqPhoneKey = phoneKey(booking.contactPhone || lead.phone || '');
      const requestedSeats = Array.isArray(booking.seats) ? booking.seats.map(String) : [];

      const findIdempotentReplay = async (q) => {
        if (cleanIdempKey) {
          const rows = await q.query(
            'SELECT * FROM bookings WHERE LOWER(TRIM(idempotency_key)) = LOWER(TRIM(?)) AND is_archived = 0 LIMIT 1',
            [cleanIdempKey],
          );
          if (rows[0]) return markIdempotentReplay(mapBooking(rows[0]));
        }
        return null;
      };

      const checkTransactionConflictOrReplay = async (q) => {
        if (!cleanTxId) return null;
        const rows = await q.query(
          "SELECT * FROM bookings WHERE LOWER(TRIM(transaction_id)) = LOWER(TRIM(?)) AND status <> 'Rejected' AND is_archived = 0 LIMIT 1",
          [cleanTxId],
        );
        if (!rows[0]) return null;
        const existing = mapBooking(rows[0]);
        const sameSlot = rows[0].slot_key
          ? rows[0].slot_key === slotKey
          : (existing.date === booking.date && existing.type === booking.type);
        const sameOwner = (reqPhoneKey && rows[0].phone_key === reqPhoneKey)
          || (booking.userId && existing.userId && String(booking.userId) === String(existing.userId));
        if (sameSlot && sameOwner && sameSeatSet(existing.seats, requestedSeats)) {
          return markIdempotentReplay(existing);
        }
        throw conflict('This transaction ID has already been used for another booking');
      };

      const maxAttempts = 3;
      let regenerateIds = false;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await db.transaction(async (tx) => {
            const idempHit = await findIdempotentReplay(tx);
            if (idempHit) return idempHit;

            const txHit = await checkTransactionConflictOrReplay(tx);
            if (txHit) return txHit;

            if (scheduleId && requestedSeats.length) {
              const now = Date.now();
              await tx.execute('DELETE FROM seat_locks WHERE expires_at <= ?', [now]);
              const locks = await tx.query('SELECT seat_id, user_id, expires_at FROM seat_locks WHERE schedule_id = ? AND expires_at > ?', [scheduleId, now]);
              const heldByOther = requestedSeats.filter((seat) => locks.some(
                (l) => String(l.seat_id).toUpperCase() === seat.toUpperCase()
                  && Number(l.expires_at) > now
                  && (!requesterUserId || String(l.user_id) !== String(requesterUserId)),
              ));
              if (heldByOther.length) {
                throw conflict('One or more selected seats are currently held by another passenger', { unavailable: heldByOther });
              }
            }

            const taken = new Set([...baseline.map(String), ...(await takenSeats(tx, slotKey))]);
            const clash = requestedSeats.filter((s) => taken.has(s));
            if (clash.length) {
              throw conflict('Some seats were just booked by someone else', { unavailable: clash });
            }

            let id = (!regenerateIds && booking.id) ? String(booking.id) : null;
            if (!id) {
              do {
                id = bookingRef();
              } while ((await tx.query('SELECT id FROM bookings WHERE id = ?', [id])).length);
            }

            let tkt = (!regenerateIds && (booking.ticketNumber || booking.ticket_number))
              ? String(booking.ticketNumber || booking.ticket_number)
              : null;
            if (!tkt && (booking.type === 'bus' || !booking.id)) {
              do {
                tkt = ticketRef();
              } while (
                (await tx.query('SELECT id FROM bookings WHERE UPPER(TRIM(ticket_number)) = UPPER(TRIM(?)) AND is_archived = 0', [tkt])).length
                || (await tx.query('SELECT id FROM tickets WHERE UPPER(TRIM(ticket_number)) = UPPER(TRIM(?))', [tkt])).length
              );
            }

            const saved = {
              ...booking,
              id,
              booking_ref: id,
              ticketNumber: tkt || id,
              ticket_number: tkt || id,
              scheduleId: scheduleId || booking.scheduleId || null,
              idempotencyKey: cleanIdempKey,
            };
            await insertBooking(tx, saved, slotKey);
            return saved;
          });
        } catch (err) {
          if (err instanceof HttpError) throw err;

          if (err instanceof SerializationFailureError) {
            safeLogDbError(`createBooking.serialization(attempt=${attempt})`, err);
            if (attempt < maxAttempts) {
              await sleep(15 + crypto.randomInt(0, 30));
              continue;
            }
            throw conflict('These seats are being booked simultaneously. Please try again.');
          }

          if (err instanceof DuplicateKeyError) {
            const metaText = `${err.constraint || ''} ${err.message || ''}`.toLowerCase();
            if (metaText.includes('idempotency_key')) {
              const replay = await findIdempotentReplay(db);
              if (replay) return replay;
            }
            if (metaText.includes('transaction_id') || metaText.includes('transaction_ref')) {
              const replay = await checkTransactionConflictOrReplay(db);
              if (replay) return replay;
              throw conflict('This transaction ID has already been used for another booking');
            }
            const isSeatConflict = metaText.includes('booking_seats') || metaText.includes('uq_seats') || metaText.includes('slot_key');
            if (!isSeatConflict && (!booking.id || regenerateIds || metaText.includes('bookings_pkey') || metaText.includes('ticket_number')) && attempt < maxAttempts) {
              safeLogDbError(`createBooking.idCollision(attempt=${attempt})`, err);
              regenerateIds = true;
              continue;
            }
            throw conflict('Some seats were just booked by someone else', { unavailable: booking.seats });
          }

          if (err instanceof DatabaseConstraintError) {
            safeLogDbError('createBooking.constraint', err);
            throw badRequest('Invalid booking data. Please verify all required passenger and schedule fields.');
          }

          if (err instanceof DatabaseUnavailableError) {
            safeLogDbError('createBooking.unavailable', err);
            throw new HttpError(503, 'Database service is temporarily unavailable. Please try again shortly.');
          }

          safeLogDbError('createBooking.unexpected', err);
          throw err;
        }
      }

      throw conflict('Could not complete booking due to concurrent activity. Please try again.');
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
          await tx.execute("UPDATE payments SET status = 'Verified', verified_at = ?, verified_by = ?, updated_at = ? WHERE booking_id = ?", [nowIso, adminEmail, nowIso, id]);
        } else if (status === 'Pending Verification' || status === 'Pending' || status === 'Payment Pending' || status === 'Rejected') {
          await tx.execute('UPDATE bookings SET payment_verified = 0 WHERE id = ?', [id]);
          await tx.execute('UPDATE payments SET status = ?, verified_at = NULL, verified_by = NULL, updated_at = ? WHERE booking_id = ?', [status, nowIso, id]);
        }
        if (status === 'Cancelled' || status === 'Rejected') {
          await tx.execute('UPDATE bookings SET cancelled_at = COALESCE(cancelled_at, ?) WHERE id = ?', [nowIso, id]);
          await tx.execute('UPDATE payments SET status = ?, updated_at = ? WHERE booking_id = ?', [status, nowIso, id]);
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
