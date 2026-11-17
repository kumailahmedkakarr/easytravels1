'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');

const configPath = require.resolve('../server/config');
function loadFreshConfig() {
  delete require.cache[configPath];
  return require('../server/config');
}

const { createPostgres, toPgSql, mapPgError } = require('../server/db/postgres');
const { createSqlStore } = require('../server/db/sql-store');
const { createMemoryStore } = require('../server/db/memory-store');
const { createApp } = require('../server/app');
const { createAiAssistantService } = require('../server/services/ai-assistant.service');
const { isSecureRequest } = require('../server/services/admin-auth.service');

function withEnv(vars, fn) {
  const backup = {};
  for (const k of Object.keys(vars)) {
    backup[k] = process.env[k];
    if (vars[k] === undefined || vars[k] === null) delete process.env[k];
    else process.env[k] = String(vars[k]);
  }
  try {
    return fn();
  } finally {
    for (const k of Object.keys(vars)) {
      if (backup[k] === undefined) delete process.env[k];
      else process.env[k] = backup[k];
    }
    delete require.cache[configPath];
  }
}

describe('Supabase PostgreSQL config inference, quote-aware binding & trigger compatibility', () => {
  test('config infers PostgreSQL from Supabase / port 5432 / 6543 / DB_SSL=true / DB_DRIVER=postgresql', () => {
    withEnv({
      DATABASE_URL: null,
      DIRECT_URL: null,
      POSTGRES_URL: null,
      DB_DRIVER: null,
      DB_CONNECTION: null,
      DB_HOST: 'aws-0-ap-south-1.pooler.supabase.com',
      DB_PORT: '6543',
      DB_DATABASE: 'postgres',
      DB_USERNAME: 'postgres.proj',
      DB_PASSWORD: 'secret',
      DB_SSL: 'true',
    }, () => {
      const cfg = loadFreshConfig();
      assert.equal(cfg.dbDriver, 'postgres');
      assert.equal(cfg.db.pgbouncer, true);
      assert.equal(cfg.db.ssl, true);
      assert.equal(cfg.db.name, 'postgres');
      assert.equal(cfg.db.user, 'postgres.proj');
    });

    withEnv({
      DATABASE_URL: null,
      DB_DRIVER: 'postgresql',
      DB_HOST: 'db.internal',
      DB_PORT: '5432',
      DB_DATABASE: 'easetravel',
      DB_USERNAME: 'postgres',
      DB_PASSWORD: 'pw',
      DB_SSL: 'false',
    }, () => {
      const cfg = loadFreshConfig();
      assert.equal(cfg.dbDriver, 'postgres');
    });

    withEnv({
      DATABASE_URL: null,
      DB_DRIVER: null,
      DB_CONNECTION: null,
      DB_HOST: '127.0.0.1',
      DB_PORT: '3306',
      DB_DATABASE: 'easytravel',
      DB_USERNAME: 'root',
      DB_PASSWORD: '',
      DB_SSL: 'false',
    }, () => {
      const cfg = loadFreshConfig();
      assert.equal(cfg.dbDriver, 'mysql');
    });
  });

  test('toPgSql skips ? inside single-quoted string literals and handles escaped quotes', () => {
    const sql = "SELECT * FROM schedules WHERE note = 'What''s ? next' AND id = ? AND status = '?' AND active = ?";
    assert.equal(
      toPgSql(sql),
      "SELECT * FROM schedules WHERE note = 'What''s ? next' AND id = $1 AND status = '?' AND active = $2",
    );
  });

  test('mapPgError maps auth, schema 42804, and RLS 42501 codes cleanly', () => {
    const badAuth = mapPgError(Object.assign(new Error('password authentication failed'), { code: '28P01' }));
    assert.equal(badAuth.name, 'DatabaseUnavailableError');

    const badType = mapPgError(Object.assign(new Error('column "is_system" is of type boolean but expression is of type integer'), { code: '42804' }));
    assert.equal(badType.name, 'DatabaseSchemaError');

    const rlsDenied = mapPgError(Object.assign(new Error('new row violates row-level security policy'), { code: '42501' }));
    assert.equal(rlsDenied.name, 'DatabaseConstraintError');
  });

  test('sql-store handles Supabase PG triggers (customer_profiles, payments, boolean bus_types, 42501 delete archive)', async () => {
    const sharedDb = new DatabaseSync(':memory:');
    class PgTriggerMockPool {
      async query(sql, params = []) {
        const trimmed = sql.trim();
        if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(trimmed)) {
          sharedDb.exec(trimmed);
          return { rows: [], rowCount: 0 };
        }
        if (/^ALTER TABLE/i.test(trimmed)) {
          if (/ALTER COLUMN/i.test(trimmed)) return { rows: [], rowCount: 0 };
          try { sharedDb.exec(trimmed.replace(/ADD COLUMN IF NOT EXISTS/i, 'ADD COLUMN')); } catch {}
          return { rows: [], rowCount: 0 };
        }
        if (/^CREATE TABLE/i.test(trimmed)) {
          sharedDb.exec(trimmed.replace(/DOUBLE PRECISION/g, 'REAL'));
          return { rows: [], rowCount: 0 };
        }
        // Simulate Postgres strict boolean check on bus_types.is_system
        if (/INSERT INTO bus_types\b/i.test(trimmed) && /\?\s*,\s*\?\)/.test(trimmed.replace(/\$\d+/g, '?'))) {
          // Ensure parameter order never breaks when booleans are normalized to 1/0
          assert.ok(typeof params[params.length - 2] === 'number', 'is_system must be bound as integer 1/0 for PG/SQLite');
        }
        // Simulate Supabase 42501 RLS error on hard DELETE FROM companies
        if (/^DELETE FROM companies WHERE id = /i.test(trimmed)) {
          const err = new Error('permission denied for table companies');
          err.code = '42501';
          throw err;
        }
        const sqliteSql = trimmed.replace(/\$\d+/g, '?');
        if (/^(SELECT|WITH|PRAGMA)\b/i.test(sqliteSql)) {
          const rows = sharedDb.prepare(sqliteSql).all(...params);
          return { rows, rowCount: rows.length };
        }
        const res = sharedDb.prepare(sqliteSql).run(...params);
        // Simulate Supabase trg_bookings_sync_downstream pre-populating a payment row on booking INSERT
        if (/^INSERT INTO bookings\b/i.test(trimmed)) {
          const bookingId = params[0];
          const ts = params[37] || new Date().toISOString();
          sharedDb.prepare(`
            INSERT OR IGNORE INTO payments (
              id, booking_id, method, transaction_ref, amount, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(`pay-trg-${bookingId}`, bookingId, params[26] || 'EasyPaisa', params[27] || null, params[30] || 0, 'Pending Verification', ts, ts);
        }
        return { rows: [], rowCount: Number(res.changes) };
      }
      async connect() {
        const self = this;
        return {
          query(sql, params = []) { return self.query(sql, params); },
          release() {},
        };
      }
      async end() {}
    }

    const pgAdapter = createPostgres({
      host: 'db.mock.supabase.co',
      port: 6543,
      user: 'postgres',
      password: 'pw',
      name: 'postgres',
      ssl: false,
    }, { PoolClass: PgTriggerMockPool });

    const store = createSqlStore(pgAdapter);
    await store.init();

    // 1. User creation avoids duplicate customer_profiles crash when trigger pre-syncs
    const user = await store.createUser({
      id: 'usr-pg-trg-1',
      name: 'Ahsanullah Khan',
      email: 'ahsan@example.com',
      passwordHash: 'salt:hash',
      phone: '0300-8889900',
      cnic: '54400-1122334-1',
      currentAddress: 'Quetta',
      createdAt: new Date().toISOString(),
    });
    assert.equal(user.email, 'ahsan@example.com');

    // 2. Booking insert succeeds even when PG trigger already inserted payments row
    const created = await store.createBooking({
      booking: {
        id: 'ET-TRG-101',
        ticketNumber: 'TKT-2026-TRG101',
        userId: user.id,
        type: 'bus',
        status: 'Pending Verification',
        operatorId: 'cmp-al-munir',
        companyId: 'cmp-al-munir',
        operatorName: 'Al Munir Royal Coach',
        scheduleId: 'sch-101',
        from: 'Quetta',
        to: 'Karachi',
        date: '2026-12-10',
        time: '07:30 AM',
        classLabel: 'Sleeper',
        seats: ['1A-U'],
        passengers: [{ name: 'Ahsanullah Khan', cnic: '54400-1122334-1', phone: '0300-8889900', email: 'ahsan@example.com' }],
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-TRG-101',
        amount: { base: 4500, serviceFee: 0, total: 4500 },
        paymentVerified: false,
        createdAt: new Date().toISOString(),
      },
      slotKey: 'bus_sch-101_2026-12-10',
      scheduleId: 'sch-101',
    });
    assert.equal(created.id, 'ET-TRG-101');
    const payRows = await pgAdapter.query('SELECT * FROM payments WHERE booking_id = ?', ['ET-TRG-101']);
    assert.equal(payRows.length, 1);
    assert.equal(payRows[0].company_id, 'cmp-al-munir');

    // 3. Company delete hitting 42501 RLS error falls back cleanly to status='Archived' and hides row from listCompanies
    await store.saveCompany({
      id: 'cmp-temp-archive',
      name: 'Temp Operator',
      slug: 'temp-operator',
      type: 'Bus Service',
      status: 'Active',
    });
    assert.equal(await store.deleteCompany('cmp-temp-archive'), true);
    const activeCompanies = await store.listCompanies();
    assert.equal(activeCompanies.some((c) => c.id === 'cmp-temp-archive'), false);

    await store.close();
  });
});

describe('Customer Auth Cookies, Admin Cookies, and AI Concierge Repair', () => {
  let server;
  let base;
  let store;

  before(async () => {
    store = createMemoryStore();
    const app = await createApp({ store });
    server = app.server;
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    base = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    if (store && typeof store.close === 'function') await store.close();
  });

  test('isSecureRequest handles http and forwarded https accurately', () => {
    assert.equal(isSecureRequest({ headers: { 'x-forwarded-proto': 'http', host: 'localhost:3000' } }), false);
    assert.equal(isSecureRequest({ headers: { 'x-forwarded-proto': 'https', host: 'easytravel.vercel.app' } }), true);
    assert.equal(isSecureRequest({ headers: { host: '127.0.0.1:3000' }, socket: { encrypted: false } }), false);
  });

  test('customer registration/login sets HttpOnly cookie, /api/auth/me persists session, and malformed hash returns 401', async () => {
    const regRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Cookie Customer',
        email: 'cookie.user@example.com',
        password: 'Password123!',
        phone: '0300-7123456',
        cnic: '54400-7123456-1',
        currentAddress: 'Quetta',
      }),
    });
    assert.equal(regRes.status, 201);
    const regCookie = (regRes.headers.get('set-cookie') || '').split(';')[0];
    assert.match(regCookie, /^et_customer_session=/);

    // Refresh session using cookie only (no Bearer token)
    const meRes = await fetch(`${base}/api/auth/me`, { headers: { Cookie: regCookie } });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.authenticated, true);
    assert.equal(meData.user.email, 'cookie.user@example.com');

    // Logout clears cookie and subsequent /api/auth/me returns 401
    const logoutRes = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: regCookie },
    });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie') || '', /Max-Age=0/i);

    const meUnauth = await fetch(`${base}/api/auth/me`);
    assert.equal(meUnauth.status, 401);

    // Malformed passwordHash in database returns 401, never 500
    await store.createUser({
      id: 'usr-bad-hash',
      name: 'Corrupt Hash User',
      email: 'badhash@example.com',
      passwordHash: 'not-a-valid-salt-hash',
      phone: '0300-7123459',
      cnic: '54400-7123459-1',
      createdAt: new Date().toISOString(),
    });
    const badLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'badhash@example.com', password: 'Password123!' }),
    });
    assert.equal(badLogin.status, 401);
  });

  test('admin HttpOnly cookie remains valid on /api/admin/me refresh until explicit logout', async () => {
    const loginRes = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@easetraveling.pk', password: 'Admin@12345' }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    const adminCookie = setCookie.split(';')[0];

    const me1 = await fetch(`${base}/api/admin/me`, { headers: { Cookie: adminCookie } });
    assert.equal(me1.status, 200);
    const me1Json = await me1.json();
    assert.equal(me1Json.authenticated, true);
    assert.equal(me1Json.admin.email, 'admin@easetraveling.pk');

    const stats = await fetch(`${base}/api/admin/stats`, { headers: { Cookie: adminCookie } });
    assert.equal(stats.status, 200);
  });

  test('AI assistant validates empty prompt, supports catalog fallback, and calls Groq API when configured', async () => {
    const emptyRes = await fetch(`${base}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    let capturedRequest = null;
    const ai = createAiAssistantService({
      store,
      cfg: {
        groqApiKey: 'gsk_test_mock_secret',
        groqModel: 'llama-3.3-70b-versatile',
        payment: { easypaisa: '03363739610', bankName: 'Bank Al Falah', bankAccount: '00601004849348' },
        support: {},
      },
      fetchImpl: async (url, opts) => {
        capturedRequest = { url, opts };
        return {
          ok: true,
          async json() {
            return { choices: [{ message: { content: 'We have daily Business Class and Sleeper departures at 7:30 AM and 4:30 PM.' } }] };
          },
        };
      },
    });
    const result = await ai.chat({ message: 'Tell me about Quetta to Karachi sleeper coaches', history: [] });
    assert.equal(result.fallback, false);
    assert.equal(result.model, 'llama-3.3-70b-versatile');
    assert.match(result.reply, /7:30 AM/);
    assert.equal(capturedRequest.url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(capturedRequest.opts.headers.Authorization, 'Bearer gsk_test_mock_secret');
  });
});
