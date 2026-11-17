'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const config = require('../server/config');
const { createPostgres, buildPgPoolConfig, toPgSql } = require('../server/db/postgres');
const { createSqlStore } = require('../server/db/sql-store');
const { postgresAlterStatements, loadSupabaseMigrations } = require('../server/db/schema');

/**
 * In-memory pg.Pool adapter backed by node:sqlite so we can verify:
 * 1) Pooled DATABASE_URL (port 6543) vs DIRECT_URL (port 5432) routing
 * 2) $1, $2 parameter binding and unnamed query execution
 * 3) Full SQL-store PostgreSQL read/write operations (bookings, 2D car long dep_time, admins, audit logs, stats)
 */
function makeSqliteBackedPgPoolClass(recorder) {
  const sharedDb = new DatabaseSync(':memory:');

  function pgSqlToSqlite(sql) {
    return String(sql).replace(/\$\d+/g, '?');
  }

  function applySafeAlter(sql) {
    const trimmed = sql.trim();
    if (/ALTER TABLE\s+\w+\s+ALTER COLUMN/i.test(trimmed)) {
      return; // SQLite stores TEXT dynamically; widening VARCHAR is a Postgres-only migration check
    }
    if (/ALTER TABLE\s+\w+\s+ADD COLUMN IF NOT EXISTS/i.test(trimmed)) {
      const noIfNotExists = trimmed.replace(/ADD COLUMN IF NOT EXISTS/i, 'ADD COLUMN');
      try { sharedDb.exec(noIfNotExists); } catch { /* column already exists */ }
      return;
    }
    sharedDb.exec(trimmed);
  }

  return class MockPgPool {
    constructor(poolConfig) {
      this.poolConfig = poolConfig;
      this.ended = false;
      recorder.pools.push({ ...poolConfig, instance: this });
    }

    async query(sql, params = [], clientName) {
      if (clientName) throw new Error('MockPgPool unexpected named statement');
      recorder.queries.push({ port: this.poolConfig.port, sql, params });
      const trimmed = sql.trim();
      if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(trimmed)) {
        sharedDb.exec(trimmed);
        return { rows: [], rowCount: 0 };
      }
      if (/^ALTER TABLE/i.test(trimmed)) {
        applySafeAlter(trimmed);
        return { rows: [], rowCount: 0 };
      }
      if (/^CREATE TABLE/i.test(trimmed)) {
        sharedDb.exec(trimmed.replace(/DOUBLE PRECISION/g, 'REAL'));
        return { rows: [], rowCount: 0 };
      }
      const sqliteSql = pgSqlToSqlite(trimmed);
      if (/^(SELECT|WITH|PRAGMA)\b/i.test(sqliteSql)) {
        const rows = sharedDb.prepare(sqliteSql).all(...params);
        return { rows, rowCount: rows.length };
      }
      const res = sharedDb.prepare(sqliteSql).run(...params);
      return { rows: [], rowCount: Number(res.changes) };
    }

    async connect() {
      const self = this;
      return {
        async query(sql, params = []) {
          if (sql && typeof sql === 'object' && sql.name) {
            throw new Error('PgBouncer Transaction Mode forbids named prepared statements');
          }
          return self.query(sql, params);
        },
        release() {},
      };
    }

    async end() {
      this.ended = true;
      recorder.endedPorts.push(this.poolConfig.port);
    }
  };
}

describe('Supabase PostgreSQL DATABASE_URL (6543) & DIRECT_URL (5432) configuration', () => {
  test('parseDbUrl parses Supabase Transaction pooler (6543) and Session pooler (5432) with TLS enabled', () => {
    const pooled = config.parseDbUrl(
      'postgresql://postgres.projref:S3cret%40Pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      'DATABASE_URL',
    );
    assert.equal(pooled.driver, 'postgres');
    assert.equal(pooled.host, 'aws-0-ap-south-1.pooler.supabase.com');
    assert.equal(pooled.port, 6543);
    assert.equal(pooled.user, 'postgres.projref');
    assert.equal(pooled.password, 'S3cret@Pass');
    assert.equal(pooled.name, 'postgres');
    assert.equal(pooled.pgbouncer, true);
    assert.equal(pooled.ssl, true);

    const direct = config.parseDbUrl(
      'postgresql://postgres.projref:S3cret%40Pass@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
      'DIRECT_URL',
    );
    assert.equal(direct.driver, 'postgres');
    assert.equal(direct.port, 5432);
    assert.equal(direct.pgbouncer, false);
    assert.equal(direct.ssl, true);

    const local = config.parseDbUrl('postgresql://postgres:dev@127.0.0.1:5432/easetraveling', 'DATABASE_URL');
    assert.equal(local.ssl, false);
  });

  test('buildPgPoolConfig configures TLS with rejectUnauthorized:false and tunes direct vs runtime pools', () => {
    const runtimeCfg = buildPgPoolConfig({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 6543,
      user: 'postgres.projref',
      password: 'pw',
      name: 'postgres',
      ssl: true,
    }, { isDirect: false });
    assert.equal(runtimeCfg.port, 6543);
    assert.deepEqual(runtimeCfg.ssl, { rejectUnauthorized: false });
    assert.ok(runtimeCfg.connectionTimeoutMillis > 0 && runtimeCfg.connectionTimeoutMillis <= 8000);
    assert.ok(runtimeCfg.query_timeout > 0 && runtimeCfg.query_timeout <= 8000);

    const directCfg = buildPgPoolConfig({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 5432,
      user: 'postgres.projref',
      password: 'pw',
      name: 'postgres',
      ssl: true,
    }, { isDirect: true });
    assert.equal(directCfg.port, 5432);
    assert.equal(directCfg.max, 1);
    assert.equal(directCfg.allowExitOnIdle, true);
    assert.ok(directCfg.connectionTimeoutMillis <= 8000);
  });

  test('serverless/production init skips DIRECT_URL DDL migrations and only verifies runtime pool (6543)', async () => {
    const recorder = { pools: [], queries: [], endedPorts: [] };
    const PoolClass = makeSqliteBackedPgPoolClass(recorder);
    const pgAdapter = createPostgres({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 6543,
      user: 'postgres.proj',
      password: 'pw',
      name: 'postgres',
      ssl: true,
      pgbouncer: true,
      direct: {
        host: 'aws-0-ap-south-1.pooler.supabase.com',
        port: 5432,
        user: 'postgres.proj',
        password: 'pw',
        name: 'postgres',
        ssl: true,
      },
    }, { PoolClass, autoMigrate: false });

    await pgAdapter.init();
    assert.equal(recorder.pools.filter((p) => p.port === 5432).length, 0, 'Must NOT open DIRECT_URL (5432) when autoMigrate is false');
    assert.equal(recorder.pools.filter((p) => p.port === 6543).length, 1, 'Must open runtime pool (6543)');
    const ddlQueries = recorder.queries.filter((q) => /^(CREATE|ALTER)\s+/i.test(q.sql.trim()));
    assert.equal(ddlQueries.length, 0, 'Must NOT execute DDL migrations when autoMigrate is false');
    const pingQueries = recorder.queries.filter((q) => q.port === 6543 && /SELECT 1 AS ok/i.test(q.sql));
    assert.equal(pingQueries.length, 1);
    await pgAdapter.close();
  });

  test('toPgSql converts ? placeholders to positional $1, $2, ... parameters', () => {
    assert.equal(
      toPgSql('SELECT * FROM bookings WHERE id = ? AND phone_key = ?'),
      'SELECT * FROM bookings WHERE id = $1 AND phone_key = $2',
    );
  });

  test('postgresAlterStatements includes non-destructive column widenings for 2D car dep_time and status', () => {
    const alters = postgresAlterStatements();
    assert.ok(alters.some((s) => /ALTER TABLE bookings ALTER COLUMN dep_time TYPE VARCHAR\(60\)/.test(s)));
    assert.ok(alters.some((s) => /ALTER TABLE bookings ALTER COLUMN status TYPE VARCHAR\(40\)/.test(s)));
    assert.ok(alters.every((s) => !/\bDROP\s+(TABLE|COLUMN)\b|\bTRUNCATE\b|\bDELETE\s+FROM\b/i.test(s)), 'Migrations must remain non-destructive');
  });

  test('createPostgres routes schema DDL/migrations through DIRECT_URL (5432) and runtime reads/writes through DATABASE_URL (6543)', async () => {
    const recorder = { pools: [], queries: [], endedPorts: [] };
    const PoolClass = makeSqliteBackedPgPoolClass(recorder);

    const pgAdapter = createPostgres({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 6543,
      user: 'postgres.proj',
      password: 'pw',
      name: 'postgres',
      ssl: true,
      pgbouncer: true,
      direct: {
        host: 'aws-0-ap-south-1.pooler.supabase.com',
        port: 5432,
        user: 'postgres.proj',
        password: 'pw',
        name: 'postgres',
        ssl: true,
      },
    }, { PoolClass });

    const store = createSqlStore(pgAdapter);
    await store.init();

    // Verify migration pool (5432) ran DDL & ALTERs before partial unique indexes and closed cleanly
    assert.ok(recorder.endedPorts.includes(5432), 'DIRECT_URL migration pool must be closed after init');
    const ddlOn6543 = recorder.queries.filter((q) => q.port === 6543 && /^(CREATE|ALTER)\s+/i.test(q.sql.trim()));
    assert.equal(ddlOn6543.length, 0, 'DDL statements must not run on DATABASE_URL (port 6543) when DIRECT_URL is set');
    const ddlOn5432 = recorder.queries.filter((q) => q.port === 5432 && /^(CREATE|ALTER)\s+/i.test(q.sql.trim()));
    assert.ok(ddlOn5432.length > 0, 'DDL & non-destructive ALTER statements must run on DIRECT_URL (port 5432)');
    const lastAlterIdx = ddlOn5432.map((q) => /^ALTER TABLE/i.test(q.sql.trim())).lastIndexOf(true);
    const firstPartialIdx = ddlOn5432.findIndex((q) => /^CREATE UNIQUE INDEX/i.test(q.sql.trim()));
    assert.ok(firstPartialIdx > lastAlterIdx, 'Partial unique indexes must run after ALTER TABLE column additions');

    // Verify /api/health ping reports postgres + pgbouncer metadata
    const ping = await store.ping();
    assert.equal(ping.driver, 'postgres');
    assert.equal(ping.connected, true);
    assert.equal(ping.pgbouncer, true);
    assert.equal(ping.directUrlConfigured, true);

    // Verify full transactional write & read via runtime pool (6543) including 27-char car dep_time
    const bookingId = 'ET-PG9001';
    const created = await store.createBooking({
      booking: {
        id: bookingId,
        ticketNumber: bookingId,
        type: 'car',
        status: 'Pending Verification',
        operatorId: 'car-1',
        operatorName: 'Toyota Corolla GLi',
        from: 'Quetta',
        to: 'Khuzdar',
        via: null,
        date: '2026-12-01',
        time: 'Departure when fully booked',
        classLabel: 'Front Seat • 1 Luggage Item / Passenger',
        currentCity: 'Quetta',
        seats: ['1'],
        passengers: [{ name: 'Bilal Ahmad', cnic: '54400-1234567-1', phone: '0300-1234567', email: 'bilal@example.com' }],
        paymentMethod: 'Bank Al Falah',
        transactionId: 'BAF-778899',
        amount: { base: 8500, serviceFee: 0, total: 8500 },
        paymentVerified: false,
        createdAt: new Date().toISOString(),
      },
      slotKey: 'car:car-1:Quetta:Khuzdar:2026-12-01',
    });
    assert.equal(created.id, bookingId);

    const fetched = await store.getBooking(bookingId);
    assert.equal(fetched.status, 'Pending Verification');
    assert.equal(fetched.departure_time, 'Departure when fully booked');
    assert.equal(fetched.paymentVerified, false);

    // Verify runtime queries ran strictly on port 6543
    const bookingInsertsOn5432 = recorder.queries.filter((q) => q.port === 5432 && /INSERT INTO bookings/i.test(q.sql));
    assert.equal(bookingInsertsOn5432.length, 0);
    const bookingInsertsOn6543 = recorder.queries.filter((q) => q.port === 6543 && /INSERT INTO bookings/i.test(q.sql));
    assert.equal(bookingInsertsOn6543.length, 1);

    // Verify admin verification update, stats aggregation, and cleanup
    const approved = await store.updateBookingStatus(bookingId, 'Confirmed', new Date().toISOString(), { adminEmail: 'admin@easetraveling.pk' });
    assert.equal(approved.status, 'Confirmed');
    assert.equal(approved.paymentVerified, true);

    const stats = await store.stats({
      todayUtc: new Date().toISOString().slice(0, 10),
      todayPk: new Date().toISOString().slice(0, 10),
      days: [new Date().toISOString().slice(0, 10)],
    });
    assert.equal(stats.totalRevenue, 8500);
    assert.equal(stats.totalBookings, 1);

    // Verify non-destructive cancel releases seat (is_active = 0) without DELETE and allows rebooking same seat
    const cancelled = await store.cancelBooking(bookingId, new Date().toISOString());
    assert.equal(cancelled.status, 'Cancelled');
    assert.deepEqual(await store.takenSeats('car:car-1:Quetta:Khuzdar:2026-12-01'), []);

    const rebooked = await store.createBooking({
      booking: {
        id: 'ET-PG9002',
        ticketNumber: 'ET-PG9002',
        type: 'car',
        status: 'Confirmed',
        operatorId: 'car-1',
        operatorName: 'Toyota Corolla GLi',
        from: 'Quetta',
        to: 'Khuzdar',
        via: null,
        date: '2026-12-01',
        time: 'Departure when fully booked',
        classLabel: 'Front Seat',
        currentCity: 'Quetta',
        seats: ['1'],
        passengers: [{ name: 'Zainab Bibi', cnic: '54400-1234567-2', phone: '0301-1234567', email: 'zainab@example.com' }],
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-889900',
        amount: { base: 8500, serviceFee: 0, total: 8500 },
        paymentVerified: true,
        createdAt: new Date().toISOString(),
      },
      slotKey: 'car:car-1:Quetta:Khuzdar:2026-12-01',
    });
    assert.equal(rebooked.id, 'ET-PG9002');

    // Verify soft-archiving deleteBooking hides booking and releases seat without physical DELETE
    assert.equal(await store.deleteBooking('ET-PG9002'), true);
    assert.equal(await store.getBooking('ET-PG9002'), null);
    assert.deepEqual(await store.takenSeats('car:car-1:Quetta:Khuzdar:2026-12-01'), []);
    const physicalDeletes = recorder.queries.filter((q) => /^DELETE FROM (bookings|booking_seats|admins)\b/i.test(q.sql.trim()));
    assert.equal(physicalDeletes.length, 0, 'Must never physically DELETE from bookings, booking_seats, or admins');

    // Verify sub-admin metadata CRUD persistence on Postgres SQL store
    await store.createAdmin({
      id: 'adm-pg-1',
      name: 'Quetta Terminal Lead',
      email: 'lead.quetta@easetraveling.pk',
      passwordHash: 'salt:hash',
      role: 'sub_admin',
      company: 'Al Munir',
      terminal: 'Quetta Terminal',
      phone: '0300-9998877',
      createdAt: new Date().toISOString(),
    });
    const admins = await store.listAdmins();
    const foundAdmin = admins.find((a) => a.email === 'lead.quetta@easetraveling.pk');
    assert.equal(foundAdmin.role, 'sub_admin');
    assert.equal(foundAdmin.company, 'Al Munir');
    assert.equal(foundAdmin.terminal, 'Quetta Terminal');

    // Verify normalized passengers and payments rows were persisted inside the same transaction
    const passengerRows = await pgAdapter.query('SELECT * FROM passengers WHERE booking_id = ?', [bookingId]);
    assert.equal(passengerRows.length, 1);
    assert.equal(passengerRows[0].full_name, 'Bilal Ahmad');
    assert.equal(passengerRows[0].seat_number, '1');

    const paymentRows = await pgAdapter.query('SELECT * FROM payments WHERE booking_id = ?', [bookingId]);
    assert.equal(paymentRows.length, 1);
    assert.equal(paymentRows[0].transaction_ref, 'BAF-778899');
    assert.equal(paymentRows[0].status, 'Verified'); // was confirmed above in test
    assert.ok(paymentRows[0].verified_at);

    // Verify Idempotency-Key prevents duplicate bookings on retry
    const busIdempKey = 'idem-pg-bus-101';
    const busFirst = await store.createBooking({
      booking: {
        type: 'bus',
        status: 'Pending Verification',
        operatorId: 'Al Munir Royal Coach',
        operatorName: 'Al Munir Royal Coach',
        scheduleId: 'sch-101',
        idempotencyKey: busIdempKey,
        from: 'Quetta',
        to: 'Karachi',
        via: 'Khuzdar',
        date: '2026-12-01',
        time: '07:30 AM',
        classLabel: 'Sleeper Bus · 2x1',
        currentCity: 'Quetta',
        seats: ['2A-U'],
        passengers: [{ name: 'Amina Bibi', cnic: '54400-5555555-2', phone: '0300-5554433', email: 'amina@example.com' }],
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-PG-101',
        amount: { base: 4500, serviceFee: 0, total: 4500 },
        paymentVerified: false,
        createdAt: new Date().toISOString(),
      },
      slotKey: 'bus_sch-101_2026-12-01',
      scheduleId: 'sch-101',
      idempotencyKey: busIdempKey,
    });
    assert.match(busFirst.id, /^ET-\d{6}$/);
    assert.match(busFirst.ticketNumber, /^TKT-\d{4}-\d{6}$/);

    const busPayRows = await pgAdapter.query('SELECT * FROM payments WHERE booking_id = ?', [busFirst.id]);
    assert.equal(busPayRows.length, 1);
    assert.equal(busPayRows[0].status, 'Pending Verification');
    assert.equal(busPayRows[0].verified_at, null);
    assert.equal(busPayRows[0].transaction_ref, 'EP-PG-101');

    const busReplay = await store.createBooking({
      booking: {
        type: 'bus',
        status: 'Pending Verification',
        operatorId: 'Al Munir Royal Coach',
        operatorName: 'Al Munir Royal Coach',
        scheduleId: 'sch-101',
        idempotencyKey: busIdempKey,
        from: 'Quetta',
        to: 'Karachi',
        date: '2026-12-01',
        seats: ['2A-U'],
        passengers: [{ name: 'Amina Bibi', cnic: '54400-5555555-2', phone: '0300-5554433', email: 'amina@example.com' }],
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-PG-101',
        amount: { base: 4500, serviceFee: 0, total: 4500 },
        paymentVerified: false,
      },
      slotKey: 'bus_sch-101_2026-12-01',
      scheduleId: 'sch-101',
      idempotencyKey: busIdempKey,
    });
    assert.equal(busReplay.id, busFirst.id);
    assert.equal(busReplay._idempotentReplay, true);

    // Verify failed transaction (duplicate transactionId on different seat) rolls back and leaves seat 3C-U unreserved
    await assert.rejects(
      () => store.createBooking({
        booking: {
          type: 'bus',
          status: 'Pending Verification',
          operatorId: 'Al Munir Royal Coach',
          operatorName: 'Al Munir Royal Coach',
          scheduleId: 'sch-101',
          from: 'Quetta',
          to: 'Karachi',
          date: '2026-12-01',
          seats: ['3C-U'],
          passengers: [{ name: 'Other Person', cnic: '54400-6666666-1', phone: '0301-1119999' }],
          paymentMethod: 'EasyPaisa',
          transactionId: 'EP-PG-101',
          amount: { base: 4500, serviceFee: 0, total: 4500 },
          paymentVerified: false,
        },
        slotKey: 'bus_sch-101_2026-12-01',
        scheduleId: 'sch-101',
      }),
      (err) => err.status === 409,
    );
    const takenAfterFail = await store.takenSeats('bus_sch-101_2026-12-01');
    assert.deepEqual(takenAfterFail, ['2A-U']);

    await store.close();
    assert.ok(recorder.endedPorts.includes(6543));

    // Verify postgres init() ignores SQLSTATE 0A000 (cannot alter column used in RLS policy) safely
    const rlsRecorder = { pools: [], queries: [], endedPorts: [] };
    const BasePool = makeSqliteBackedPgPoolClass(rlsRecorder);
    class PolicyThrowingPool extends BasePool {
      async query(sql, params = [], clientName) {
        if (/ALTER TABLE bookings ALTER COLUMN status TYPE/i.test(sql)) {
          const err = new Error('cannot alter type of a column used in a policy definition');
          err.code = '0A000';
          throw err;
        }
        return super.query(sql, params, clientName);
      }
    }
    const rlsPg = createPostgres({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 6543,
      user: 'postgres.proj',
      password: 'pw',
      name: 'postgres',
      ssl: true,
      pgbouncer: true,
    }, { PoolClass: PolicyThrowingPool });
    await rlsPg.init();
    assert.equal((await rlsPg.query('SELECT 1 AS ok')).length, 1);
    await rlsPg.close();
  });

  test('frontend assets never expose DATABASE_URL, DIRECT_URL, or database credentials', () => {
    const dirsToScan = [path.join(__dirname, '..', 'public'), path.join(__dirname, '..', 'admin')];
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(js|html)$/i.test(entry.name)) files.push(full);
      }
    };
    dirsToScan.forEach(walk);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(content, /DATABASE_URL|DIRECT_URL|pooler\.supabase\.com|postgresql:\/\//i, `${file} must not reference database connection URLs`);
    }
  });

  test('Migrations 0010 & 0011 align users.phone_key and booking_seats.active_slot_seat non-destructively', () => {
    const migrations = loadSupabaseMigrations();
    const m10 = migrations.find((m) => m.version === '202611180010_user_profile_and_account_management');
    const m11 = migrations.find((m) => m.version === '202611180011_complete_schema_alignment');
    assert.ok(m10, 'Migration 0010 must exist');
    assert.ok(m11, 'Migration 0011 must exist');
    assert.match(m10.sql, /ADD COLUMN IF NOT EXISTS phone_key/i);
    assert.match(m11.sql, /ADD COLUMN IF NOT EXISTS phone_key/i);
    assert.match(m11.sql, /ADD COLUMN IF NOT EXISTS active_slot_seat/i);
    assert.ok(!/\bDROP\s+(TABLE|COLUMN)\b|\bTRUNCATE\b|\bDELETE\s+FROM\b/i.test(m11.sql), 'Migration 0011 must be non-destructive');
  });

  test('rateLimit isolates clients by x-forwarded-for instead of sharing proxy socket IP', () => {
    const { rateLimit } = require('../server/middleware/rateLimit');
    const limiter = rateLimit({ windowMs: 60_000, max: 2 });
    const reqFor = (ip) => ({ req: { headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` }, socket: { remoteAddress: '127.0.0.1' } } });

    limiter(reqFor('203.0.113.10'));
    limiter(reqFor('203.0.113.10'));
    assert.throws(() => limiter(reqFor('203.0.113.10')), { status: 429 });
    // Separate visitor behind the same Vercel proxy must not be blocked
    assert.doesNotThrow(() => limiter(reqFor('203.0.113.11')));
  });

  test('SQLite-backed store supports findBookingByRef, listBookingsByUser, and case-insensitive seat conflict check', async () => {
    const { createSqlite } = require('../server/db/sqlite');
    const sqlite = createSqlite(':memory:');
    const store = createSqlStore(sqlite);
    await store.init();
    try {
      await store.createBooking({
        booking: {
          id: 'ET-IDX-1001',
          ticketNumber: 'TKT-2026-1001',
          type: 'bus',
          status: 'Confirmed',
          operatorId: 'bus-1',
          operatorName: 'Al Munir Express',
          from: 'Quetta',
          to: 'Karachi',
          date: '2026-12-10',
          time: '07:30 AM',
          seats: ['1A-L'],
          passengers: [{ name: 'Tariq', cnic: '54400-1111111-1', phone: '0300-1112233' }],
          amount: { base: 4500, serviceFee: 500, total: 5000 },
          userId: 'user-idx-1',
          email: 'tariq@example.pk',
          paymentVerified: true,
        },
        slotKey: 'bus_bus-1_2026-12-10_07:30 AM',
      });

      const byRef = await store.findBookingByRef('et-idx-1001');
      assert.equal(byRef && byRef.id, 'ET-IDX-1001');
      const byTicket = await store.findBookingByTicketOrRef('tkt-2026-1001');
      assert.equal(byTicket && byTicket.id, 'ET-IDX-1001');
      const userList = await store.listBookingsByUser({ userId: 'user-idx-1', email: 'tariq@example.pk' });
      assert.equal(userList.length, 1);

      await assert.rejects(() => store.createBooking({
        booking: {
          id: 'ET-IDX-1002',
          type: 'bus',
          status: 'Pending Verification',
          operatorId: 'bus-1',
          operatorName: 'Al Munir Express',
          from: 'Quetta',
          to: 'Karachi',
          date: '2026-12-10',
          time: '07:30 AM',
          seats: ['1a-l'],
          passengers: [{ name: 'Other', cnic: '54400-2222222-2', phone: '0300-9998877' }],
          amount: { base: 4500, serviceFee: 500, total: 5000 },
        },
        slotKey: 'bus_bus-1_2026-12-10_07:30 AM',
      }), { status: 409 });
    } finally {
      await sqlite.close();
    }
  });
});
