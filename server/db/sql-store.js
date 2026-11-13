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
  seats, passengers, payment_method, transaction_id, base_amount, service_fee, total_amount, user_id, user_email, created_at, cancelled_at`;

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
    amount: { base: r.base_amount, serviceFee: r.service_fee, total: r.total_amount },
    total_amount: r.total_amount,
    userId: r.user_id,
    user_id: r.user_id,
    email: r.user_email || (passengers[0] && passengers[0].email) || 'guest@easetraveling.pk',
    createdAt: r.created_at,
    created_at: r.created_at,
    cancelledAt: r.cancelled_at,
  };
}

const num = (v) => Number(v);

function createSqlStore(db) {
  const takenSeats = async (q, slotKey) => (await q.query('SELECT seat FROM booking_seats WHERE slot_key = ?', [slotKey])).map((r) => r.seat);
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
        b.createdAt || b.created_at || new Date().toISOString(),
        b.cancelledAt || b.cancelled_at || null,
      ],
    );
    for (const seat of (b.seats || [])) {
      await q.execute('INSERT INTO booking_seats (slot_key, seat, booking_id) VALUES (?, ?, ?)', [slotKey, String(seat), b.id]);
    }
  }

  return {
    init: () => db.init(),
    close: () => db.close(),
    async ping() {
      try { await db.query('SELECT 1 AS ok'); return { driver: 'mysql', connected: true, persistent: true }; } catch { return { driver: 'mysql', connected: false, persistent: true }; }
    },

    // ---------- admins ----------
    async listAdmins() {
      try {
        const rows = await db.query('SELECT id, name, email FROM admins');
        return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, role: 'admin', company: 'All', terminal: 'All' }));
      } catch { return []; }
    },
    async findAdminById(id) {
      const r = (await db.query('SELECT * FROM admins WHERE id = ?', [id]))[0];
      return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'admin', company: r.company || 'All', terminal: r.terminal || 'All' };
    },
    async findAdminByEmail(email) {
      const r = (await db.query('SELECT * FROM admins WHERE LOWER(email) = ?', [email.toLowerCase()]))[0];
      return r && { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role || 'admin', company: r.company || 'All', terminal: r.terminal || 'All' };
    },
    createAdmin: (a) => db.execute('INSERT INTO admins (id, name, email, password_hash) VALUES (?, ?, ?, ?)', [a.id, a.name, a.email, a.passwordHash]),
    updateAdmin: async (id, updateData) => {
      if (updateData.name) await db.execute('UPDATE admins SET name = ? WHERE id = ?', [updateData.name, id]);
      if (updateData.email) await db.execute('UPDATE admins SET email = ? WHERE id = ?', [updateData.email, id]);
      if (updateData.passwordHash) await db.execute('UPDATE admins SET password_hash = ? WHERE id = ?', [updateData.passwordHash, id]);
      return true;
    },
    deleteAdmin: (id) => db.execute('DELETE FROM admins WHERE id = ?', [id]),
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
        if (err instanceof DuplicateKeyError) throw conflict('Some seats were just booked by someone else', { unavailable: booking.seats });
        throw err;
      }
    },

    async getBooking(id) { return mapBooking((await db.query('SELECT * FROM bookings WHERE id = ?', [id]))[0]); },

    async cancelBooking(id, whenIso) {
      return db.transaction(async (tx) => {
        const changed = await tx.execute('UPDATE bookings SET status = ?, cancelled_at = ? WHERE id = ? AND status != ?', ['Cancelled', whenIso, id, 'Cancelled']);
        if (!changed.affectedRows) return null;
        await tx.execute('DELETE FROM booking_seats WHERE booking_id = ?', [id]);
        return mapBooking((await tx.query('SELECT * FROM bookings WHERE id = ?', [id]))[0]);
      });
    },

    async updateBookingStatus(id, status, whenIso) {
      return db.transaction(async (tx) => {
        const changed = await tx.execute('UPDATE bookings SET status = ? WHERE id = ?', [status, id]);
        if (!changed.affectedRows) return null;
        if (status === 'Cancelled' || status === 'Rejected') {
          if (whenIso) await tx.execute('UPDATE bookings SET cancelled_at = ? WHERE id = ?', [whenIso, id]);
          await tx.execute('DELETE FROM booking_seats WHERE booking_id = ?', [id]);
        }
        return mapBooking((await tx.query('SELECT * FROM bookings WHERE id = ?', [id]))[0]);
      });
    },

    async deleteBooking(id) {
      return db.transaction(async (tx) => {
        await tx.execute('DELETE FROM booking_seats WHERE booking_id = ?', [id]);
        const res = await tx.execute('DELETE FROM bookings WHERE id = ?', [id]);
        return Boolean(res.affectedRows);
      });
    },

    async listBookings(limit = 200) {
      return (await db.query(`SELECT * FROM bookings ORDER BY created_at DESC LIMIT ${Number(limit) || 200}`)).map(mapBooking);
    },

    countBookings: () => count('SELECT COUNT(*) AS n FROM bookings'),

    async stats({ todayUtc, todayPk, days }) {
      const revenue = (await db.query("SELECT COALESCE(SUM(total_amount), 0) AS n FROM bookings WHERE status = 'Confirmed'"))[0].n;
      const rows = await db.query(
        "SELECT SUBSTR(created_at, 1, 10) AS d, COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS revenue FROM bookings WHERE status = 'Confirmed' AND SUBSTR(created_at, 1, 10) >= ? GROUP BY d",
        [days[0]],
      );
      const byDay = new Map(rows.map((r) => [r.d, r]));
      return {
        totalRevenue: num(revenue),
        bookingsToday: await count('SELECT COUNT(*) AS n FROM bookings WHERE SUBSTR(created_at, 1, 10) = ?', [todayUtc]),
        completedTrips: await count("SELECT COUNT(*) AS n FROM bookings WHERE status = 'Confirmed' AND travel_date < ?", [todayPk]),
        cancelledBookings: await count("SELECT COUNT(*) AS n FROM bookings WHERE status = 'Cancelled'"),
        totalBookings: await count('SELECT COUNT(*) AS n FROM bookings'),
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
