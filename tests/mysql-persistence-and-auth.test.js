'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { createApp } = require('../server/app');
const { createSqlStore } = require('../server/db/sql-store');
const { createMysql, buildMysqlPoolConfig, wrapMysqlError, REQUIRED_TABLES } = require('../server/db/mysql');
const {
  DuplicateKeyError,
  DatabaseUnavailableError,
  DatabaseSchemaError,
  SerializationFailureError,
} = require('../server/db/errors');
const { todayPk } = require('../server/utils/dates');
const config = require('../server/config');

/**
 * SQLite-backed mock of `mysql2/promise` that records parameterized SQL calls,
 * translates MySQL DDL/metadata probes cleanly, and supports real COMMIT / ROLLBACK transactions.
 */
function makeMockMysqlModule(dbName = 'easetraveling_prod_test') {
  const sqlite = new DatabaseSync(':memory:');
  const recorded = {
    poolConfigs: [],
    queries: [],
    transactions: { began: 0, committed: 0, rolledBack: 0 },
    forceFailNextInsertOnTable: null,
  };

  function translateMysqlToSqlite(sql) {
    let clean = String(sql || '').trim();
    // Strip MySQL backticks & ENGINE/CHARSET clauses
    clean = clean.replace(/`([^`]+)`/g, '$1');
    clean = clean.replace(/\s+ENGINE=\w+\s+DEFAULT\s+CHARSET=\w+(\s+COLLATE=\w+)?/gi, '');
    clean = clean.replace(/\bDOUBLE\b/gi, 'REAL');
    clean = clean.replace(/\bBIGINT\b/gi, 'INTEGER');
    clean = clean.replace(/\bAUTO_INCREMENT\b/gi, 'AUTOINCREMENT');
    return clean;
  }

  function runSql(rawSql, params = []) {
    const clean = translateMysqlToSqlite(rawSql);
    recorded.queries.push({ sql: clean, paramCount: Array.isArray(params) ? params.length : 0 });

    if (/^SELECT\s+1\s+AS\s+ok$/i.test(clean)) {
      return [[{ ok: 1 }], []];
    }
    if (/^SELECT\s+DATABASE\(\)\s+AS\s+db_name$/i.test(clean)) {
      return [[{ db_name: dbName }], []];
    }
    if (/INFORMATION_SCHEMA\.COLUMNS/i.test(clean)) {
      const tblRows = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
      const out = [];
      for (const t of tblRows) {
        const cols = sqlite.prepare(`PRAGMA table_info(${t.name})`).all();
        for (const c of cols) {
          out.push({ tbl: t.name, col: c.name });
        }
      }
      return [out, []];
    }
    if (/INFORMATION_SCHEMA\.STATISTICS/i.test(clean)) {
      const idxRows = sqlite.prepare("PRAGMA index_list('booking_seats')").all();
      return [idxRows.map((i) => ({ idx: i.name })), []];
    }
    if (/^(CREATE\s+TABLE|CREATE\s+UNIQUE\s+INDEX|CREATE\s+INDEX|ALTER\s+TABLE)/i.test(clean)) {
      try {
        sqlite.exec(clean);
      } catch (err) {
        if (!/duplicate column name|already exists/i.test(err.message)) {
          throw err;
        }
      }
      return [{ affectedRows: 0 }, []];
    }

    if (recorded.forceFailNextInsertOnTable && new RegExp(`^INSERT\\s+INTO\\s+${recorded.forceFailNextInsertOnTable}\\b`, 'i').test(clean)) {
      recorded.forceFailNextInsertOnTable = null;
      const err = new Error('Simulated foreign key constraint failure during insert');
      err.code = 'ER_NO_REFERENCED_ROW_2';
      err.errno = 1452;
      throw err;
    }

    try {
      if (/^(SELECT|WITH|PRAGMA|SHOW)\b/i.test(clean)) {
        const rows = sqlite.prepare(clean).all(...params);
        return [rows, []];
      }
      const res = sqlite.prepare(clean).run(...params);
      return [{ affectedRows: Number(res.changes) || 0 }, []];
    } catch (err) {
      if (/UNIQUE constraint failed/i.test(err.message)) {
        const dup = new Error(err.message);
        dup.code = 'ER_DUP_ENTRY';
        dup.errno = 1062;
        throw dup;
      }
      if (/no such table/i.test(err.message)) {
        const tblErr = new Error(err.message);
        tblErr.code = 'ER_NO_SUCH_TABLE';
        tblErr.errno = 1146;
        throw tblErr;
      }
      throw err;
    }
  }

  const mysqlModule = {
    createPool(poolConfig) {
      recorded.poolConfigs.push(poolConfig);
      return {
        async query(sql, params = []) {
          return runSql(sql, params);
        },
        async getConnection() {
          return {
            async beginTransaction() {
              recorded.transactions.began += 1;
              sqlite.exec('BEGIN IMMEDIATE');
            },
            async query(sql, params = []) {
              return runSql(sql, params);
            },
            async commit() {
              recorded.transactions.committed += 1;
              sqlite.exec('COMMIT');
            },
            async rollback() {
              recorded.transactions.rolledBack += 1;
              sqlite.exec('ROLLBACK');
            },
            release() {},
          };
        },
        async end() {},
      };
    },
    async createConnection() {
      return {
        async query() { return [{ affectedRows: 0 }, []]; },
        async end() {},
      };
    },
  };

  return { sqlite, mysqlModule, recorded };
}

describe('MySQL Persistence, Config Inference & Cookie Admin Auth', () => {
  test('config infers mysql whenever DB_DATABASE / DB_HOST / DB_USERNAME env vars exist and rejects unknown drivers', () => {
    const out = execFileSync(
      process.execPath,
      [
        '-e',
        `const cfg = require('./server/config');
         console.log(JSON.stringify({ driver: cfg.dbDriver, db: cfg.db, serverless: cfg.serverless }));`,
      ],
      {
        cwd: path.join(__dirname, '..'),
        env: {
          ...process.env,
          VERCEL: '1',
          DATABASE_URL: '',
          DIRECT_URL: '',
          DB_DRIVER: '',
          DB_HOST: 'mysql.example.net',
          DB_PORT: '3307',
          DB_DATABASE: 'easytravel_db',
          DB_USERNAME: 'easy_user',
          DB_PASSWORD: 'secret_pw_should_not_leak',
          DB_SSL: 'true',
        },
      },
    ).toString('utf8');

    const parsed = JSON.parse(out);
    assert.equal(parsed.driver, 'mysql');
    assert.equal(parsed.serverless, true);
    assert.equal(parsed.db.host, 'mysql.example.net');
    assert.equal(parsed.db.port, 3307);
    assert.equal(parsed.db.name, 'easytravel_db');
    assert.equal(parsed.db.user, 'easy_user');
    assert.equal(parsed.db.ssl, true);

    const poolCfg = buildMysqlPoolConfig(parsed.db);
    assert.equal(poolCfg.database, 'easytravel_db');
    assert.ok(poolCfg.ssl && poolCfg.ssl.rejectUnauthorized === false);
    assert.equal(poolCfg.waitForConnections, true);

    assert.throws(
      () => execFileSync(
        process.execPath,
        ['-e', "require('./server/db').createStore();"],
        {
          cwd: path.join(__dirname, '..'),
          env: { ...process.env, DB_DRIVER: 'oracle-invalid' },
        },
      ),
    );
  });

  test('wrapMysqlError maps MySQL error codes to strict typed errors (never falling back to memory)', () => {
    assert.ok(wrapMysqlError({ code: 'ER_DUP_ENTRY', errno: 1062, message: 'Duplicate entry' }) instanceof DuplicateKeyError);
    assert.ok(wrapMysqlError({ code: 'ER_LOCK_DEADLOCK', errno: 1213, message: 'Deadlock' }) instanceof SerializationFailureError);
    assert.ok(wrapMysqlError({ code: 'ER_NO_SUCH_TABLE', errno: 1146, message: 'Missing table' }) instanceof DatabaseSchemaError);
    assert.ok(wrapMysqlError({ code: 'ECONNREFUSED', errno: 2002, message: 'Connection refused' }) instanceof DatabaseUnavailableError);
    assert.ok(wrapMysqlError({ code: 'ER_ACCESS_DENIED_ERROR', errno: 1045, message: 'Access denied' }) instanceof DatabaseUnavailableError);
  });

  test('full end-to-end Phase 8 workflow on MySQL store: register, login, search, lock seat, book, cookie admin auth & db-verify', async (t) => {
    const { sqlite, mysqlModule, recorded } = makeMockMysqlModule('easetraveling_prod');
    const mysql = createMysql({
      host: 'db.example.internal',
      port: 3306,
      user: 'et_app',
      password: 'hidden_mysql_password',
      name: 'easetraveling_prod',
      ssl: false,
    }, { mysqlModule });

    const store = createSqlStore(mysql);
    const { server } = await createApp({ store, lazyDb: false });
    await new Promise((r) => server.listen(0, r));
    t.after(async () => {
      await new Promise((r) => server.close(r));
      await mysql.close();
    });

    const base = `http://127.0.0.1:${server.address().port}`;
    const api = async (method, url, { body, token, cookie, headers = {} } = {}) => {
      const res = await fetch(base + url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      return {
        status: res.status,
        data: await res.json().catch(() => null),
        setCookie,
      };
    };

    // 0. Health reports mysql persistent mode
    const health = await api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.database.driver, 'mysql');
    assert.equal(health.data.database.persistent, true);
    assert.equal(health.data.database.connected, true);

    // 1. Register new passenger -> 201 and check duplicate email / normalized phone
    const reg = await api('POST', '/api/auth/register', {
      body: {
        name: 'Bilal Kakar',
        email: 'bilal.kakar@easetraveling.pk',
        password: 'Password@123',
        phone: '0301-9988776',
        cnic: '54400-1234567-3',
        currentAddress: 'Satellite Town, Quetta',
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.email, 'bilal.kakar@easetraveling.pk');

    const dupEmail = await api('POST', '/api/auth/register', {
      body: {
        name: 'Bilal Clone',
        email: 'BILAL.KAKAR@easetraveling.pk',
        password: 'Password@123',
        phone: '0302-9988776',
        cnic: '54400-1234567-5',
      },
    });
    assert.equal(dupEmail.status, 409);

    const dupPhone = await api('POST', '/api/auth/register', {
      body: {
        name: 'Phone Clone',
        email: 'other.person@easetraveling.pk',
        password: 'Password@123',
        phone: '+923019988776',
        cnic: '54400-1234567-7',
      },
    });
    assert.equal(dupPhone.status, 409);

    // 2. Confirm user exists in MySQL users & customer_profiles tables
    const userRow = sqlite.prepare('SELECT id, name, email, phone, phone_key FROM users WHERE email = ?').get('bilal.kakar@easetraveling.pk');
    assert.ok(userRow, 'User must be persisted in MySQL users table');
    assert.equal(userRow.phone_key, '03019988776');
    const profileRow = sqlite.prepare('SELECT id, user_id, email FROM customer_profiles WHERE user_id = ?').get(userRow.id);
    assert.ok(profileRow, 'Customer profile must be persisted in customer_profiles table');

    // 3. Log in as the passenger and search buses
    const login = await api('POST', '/api/auth/login', {
      body: { email: 'bilal.kakar@easetraveling.pk', password: 'Password@123' },
    });
    assert.equal(login.status, 200);
    const passengerToken = login.data.token;

    const search = await api('GET', '/api/trips/search?from=Quetta&to=Karachi');
    assert.equal(search.status, 200);
    assert.ok(Array.isArray(search.data) && search.data.length > 0);
    const schedule = search.data[0];

    // Register a second passenger to test seat lock concurrency
    const reg2 = await api('POST', '/api/auth/register', {
      body: {
        name: 'Sana Tareen',
        email: 'sana.tareen@easetraveling.pk',
        password: 'Password@123',
        phone: '0333-1122334',
        cnic: '54400-7654321-2',
      },
    });
    assert.equal(reg2.status, 201);
    const passenger2Token = reg2.data.token;

    const travelDate = todayPk();
    const seatMapRes = await api('GET', `/api/trips/${schedule.schedule_id}/seats?date=${travelDate}`);
    assert.equal(seatMapRes.status, 200);
    const availableSeats = (seatMapRes.data.seats || []).filter((s) => s.seat_status === 'Available');
    assert.ok(availableSeats.length >= 2, 'Schedule must expose at least 2 available seats');
    const seatOne = availableSeats[0].seat_id;
    const seatTwo = availableSeats[1].seat_id;

    // 4. Select & lock seatOne as passenger 1
    const lockOk = await api('POST', `/api/trips/${schedule.schedule_id}/seats/${seatOne}/lock`, {
      token: passengerToken,
      body: { travelDate },
    });
    assert.equal(lockOk.status, 200);

    // Second passenger must get 409 conflict for the same seat
    const lockConflict = await api('POST', `/api/trips/${schedule.schedule_id}/seats/${seatOne}/lock`, {
      token: passenger2Token,
      body: { travelDate },
    });
    assert.equal(lockConflict.status, 409);

    // 5. Simulate mid-transaction failure on seatTwo -> transaction must roll back cleanly without reserving seat
    recorded.forceFailNextInsertOnTable = 'booking_seats';
    const failedBook = await api('POST', '/api/bookings/bus', {
      token: passengerToken,
      body: {
        scheduleId: schedule.schedule_id,
        travelDate,
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-FAIL-1001',
        passengers: [{
          name: 'Bilal Kakar',
          cnic: '54400-1234567-3',
          phone: '0301-9988776',
          seatId: seatTwo,
        }],
      },
    });
    recorded.forceFailNextInsertOnTable = null;
    assert.ok(failedBook.status >= 400);
    assert.ok(recorded.transactions.rolledBack >= 1, 'Failed booking must trigger SQL rollback');
    const ghostSeatTwo = sqlite.prepare('SELECT * FROM booking_seats WHERE seat = ? AND is_active = 1').all(seatTwo);
    assert.equal(ghostSeatTwo.length, 0, 'Rolled back booking must not leave seat reserved');

    // 6. Create real booking on locked seatOne -> 201 and verify tables
    const bookOk = await api('POST', '/api/bookings/bus', {
      token: passengerToken,
      body: {
        scheduleId: schedule.schedule_id,
        travelDate,
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-LIVE-202601',
        passengers: [{
          name: 'Bilal Kakar',
          cnic: '54400-1234567-3',
          phone: '0301-9988776',
          seatId: seatOne,
        }],
      },
    });
    assert.equal(bookOk.status, 201);
    const ref = bookOk.data.booking_ref || bookOk.data.bookingRef || bookOk.data.id;
    assert.ok(ref);

    const dbBooking = sqlite.prepare('SELECT id, user_id, total_amount, status, travel_date FROM bookings WHERE id = ?').get(ref);
    assert.ok(dbBooking, 'Booking must exist in MySQL bookings table');
    assert.equal(dbBooking.user_id, userRow.id);

    const dbSeat = sqlite.prepare('SELECT seat, booking_id, is_active, active_slot_seat FROM booking_seats WHERE booking_id = ?').get(ref);
    assert.ok(dbSeat && dbSeat.seat === seatOne && dbSeat.is_active === 1);

    const dbPay = sqlite.prepare('SELECT booking_id, transaction_ref, status FROM payments WHERE booking_id = ?').get(ref);
    assert.ok(dbPay && dbPay.transaction_ref === 'EP-LIVE-202601');

    // Double booking same seatOne must be rejected with 409
    const doubleBook = await api('POST', '/api/bookings/bus', {
      token: passenger2Token,
      body: {
        scheduleId: schedule.schedule_id,
        travelDate,
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-DUP-9999',
        passengers: [{
          name: 'Sana Tareen',
          cnic: '54400-7654321-2',
          phone: '0333-1122334',
          seatId: seatOne,
        }],
      },
    });
    assert.equal(doubleBook.status, 409);

    // 7. Admin login sets HttpOnly cookie (including Secure flag when x-forwarded-proto is https)
    const adminLogin = await api('POST', '/api/admin/login', {
      body: { email: config.adminEmail, password: config.adminPassword },
      headers: { 'x-forwarded-proto': 'https' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.authenticated, true);
    assert.ok(adminLogin.setCookie.length > 0, 'Admin login must emit Set-Cookie');
    const rawCookieHeader = adminLogin.setCookie[0];
    assert.match(rawCookieHeader, /et_admin_session=/);
    assert.match(rawCookieHeader, /HttpOnly/i);
    assert.match(rawCookieHeader, /SameSite=Lax/i);
    assert.match(rawCookieHeader, /Secure/i);
    const cookiePair = rawCookieHeader.split(';')[0];

    // 8. Subsequent admin calls work purely with HttpOnly cookie (no Authorization header!)
    const me = await api('GET', '/api/admin/me', { cookie: cookiePair });
    assert.equal(me.status, 200);
    assert.equal(me.data.admin.email, config.adminEmail);

    const stats = await api('GET', '/api/admin/stats', { cookie: cookiePair });
    assert.equal(stats.status, 200);
    assert.ok(stats.data.stats.totalUsers >= 2, 'Dashboard totalUsers must come from DB');
    assert.ok(stats.data.stats.totalBookings >= 1, 'Dashboard totalBookings must come from DB');
    assert.ok(typeof stats.data.stats.pendingBookings === 'number');
    assert.ok(typeof stats.data.stats.confirmedBookings === 'number');
    assert.ok(stats.data.stats.totalCompanies >= 2);
    assert.ok(stats.data.stats.totalRoutes >= 2);
    assert.ok(stats.data.stats.activeBuses >= 2);

    const usersRes = await api('GET', '/api/admin/users', { cookie: cookiePair });
    assert.equal(usersRes.status, 200);
    assert.ok(usersRes.data.users.some((u) => u.email === 'bilal.kakar@easetraveling.pk'));

    const bookingsRes = await api('GET', '/api/admin/bookings', { cookie: cookiePair });
    assert.equal(bookingsRes.status, 200);
    assert.ok(bookingsRes.data.bookings.some((b) => b.id === ref));

    // Admin approves booking and change persists in MySQL
    const approveRes = await api('PATCH', `/api/admin/bookings/${ref}/status`, {
      cookie: cookiePair,
      body: { status: 'Confirmed' },
    });
    assert.equal(approveRes.status, 200);
    const updatedRow = sqlite.prepare('SELECT status, payment_verified FROM bookings WHERE id = ?').get(ref);
    assert.equal(updatedRow.status, 'Confirmed');
    assert.equal(updatedRow.payment_verified, 1);

    // Admin DB health check verifies all tables + safe read/write probe without leaking passwords
    const dbVerify = await api('GET', '/api/admin/db-verify', { cookie: cookiePair });
    assert.equal(dbVerify.status, 200);
    assert.equal(dbVerify.data.health.connected, true);
    assert.equal(dbVerify.data.health.driver, 'mysql');
    assert.equal(dbVerify.data.health.databaseName, 'easetraveling_prod');
    assert.deepEqual(dbVerify.data.health.missingTables, []);
    assert.equal(dbVerify.data.health.readOk, true);
    assert.equal(dbVerify.data.health.writeOk, true);
    assert.equal(dbVerify.data.health.requiredTables.length, REQUIRED_TABLES.length);
    assert.ok(!JSON.stringify(dbVerify.data).includes('hidden_mysql_password'));

    // Public user cannot hit admin db-verify
    const unauthVerify = await api('GET', '/api/admin/db-verify');
    assert.equal(unauthVerify.status, 401);

    // 9. Logout clears cookie and subsequent unauthenticated calls return 401
    const logout = await api('POST', '/api/admin/logout', { cookie: cookiePair });
    assert.equal(logout.status, 200);
    assert.match(logout.setCookie[0], /Max-Age=0/i);

    const afterLogout = await api('GET', '/api/admin/me');
    assert.equal(afterLogout.status, 401);
  });

  test('admin frontend uses HttpOnly credentials without storing secrets or tokens in JS/HTML', () => {
    const adminHtml = fs.readFileSync(path.join(__dirname, '..', 'admin', 'index.html'), 'utf8');
    const adminJs = fs.readFileSync(path.join(__dirname, '..', 'admin', 'admin.js'), 'utf8');

    assert.ok(!adminHtml.includes('Admin@12345'), 'admin/index.html must not expose default admin password');
    assert.ok(!adminHtml.includes('Terminal@123'), 'admin/index.html must not expose sub-admin password');
    assert.ok(!/sessionStorage\.setItem\([^)]*token/i.test(adminJs), 'admin.js must not persist tokens in sessionStorage');
    assert.match(adminJs, /credentials:\s*['"]include['"]/, 'admin.js must send credentials: include for HttpOnly cookies');
  });
});
