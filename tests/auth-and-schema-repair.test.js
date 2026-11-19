'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createApp } = require('../server/app');
const { createPostgres, REQUIRED_PARITY_COLS } = require('../server/db/postgres');
const { DatabaseSchemaError } = require('../server/db/errors');
const { createSqlStore } = require('../server/db/sql-store');
const { createSqlite } = require('../server/db/sqlite');
const { createAdminAuthService, hashPassword } = require('../server/services/admin-auth.service');
const { loadSupabaseMigrations } = require('../server/db/schema');
const config = require('../server/config');

const ROOT = path.resolve(__dirname, '..');

function makeHttpJsonClient(baseUrl) {
  return async (method, urlPath, { body = null, headers = {}, cookie = '' } = {}) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    return { status: res.status, data, headers: res.headers, setCookies };
  };
}

describe('Schema Parity Self-Heal, Customer Cookie Auth & Admin Password Preservation', () => {
  test('Migration 0009 loads cleanly with non-destructive auth & parity alters (zero DROP/TRUNCATE)', () => {
    const migrations = loadSupabaseMigrations();
    const m9 = migrations.find((m) => m.version.startsWith('202611180009'));
    assert.ok(m9, 'Migration 202611180009 should exist');
    assert.equal(/\bDROP\b|\bTRUNCATE\b|\bDELETE\s+FROM\b/i.test(m9.sql), false, 'Migration 0009 must be non-destructive');
    assert.match(m9.sql, /ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_key/i);
    assert.match(m9.sql, /ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS active_slot_seat/i);
  });

  test('server config resolves POSTGRES_URL and POSTGRES_URL_NON_POOLING when DATABASE_URL is absent', () => {
    const stdout = execFileSync(
      process.execPath,
      [
        '-e',
        `const cfg = require('./server/config');
         process.stdout.write(JSON.stringify({ driver: cfg.dbDriver, host: cfg.db.host, port: cfg.db.port, directPort: cfg.directDb ? cfg.directDb.port : null }));`,
      ],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          DATABASE_URL: '',
          DIRECT_URL: '',
          POSTGRES_URL: 'postgresql://postgres.demo:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
          POSTGRES_URL_NON_POOLING: 'postgresql://postgres.demo:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
        },
        encoding: 'utf8',
      },
    );
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.driver, 'postgres');
    assert.equal(parsed.host, 'aws-0-ap-south-1.pooler.supabase.com');
    assert.equal(parsed.port, 6543);
    assert.equal(parsed.directPort, 5432);
  });

  test('serverless cold start detects missing users.phone_key in information_schema and auto-heals via DIRECT_URL', async (t) => {
    const origVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    t.after(() => {
      if (origVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = origVercel;
    });

    const executed = [];
    // Simulate a legacy Postgres DB missing users.phone_key & booking_seats.active_slot_seat in information_schema
    class StaleSchemaMockPool {
      constructor(opts) {
        this.port = opts.port;
      }
      on() {}
      async connect() {
        const port = this.port;
        return {
          async query(sql) {
            const clean = String(sql).trim();
            executed.push({ port, sql: clean });
            if (/FROM\s+information_schema\.columns/i.test(clean)) {
              return {
                rows: [
                  { table_name: 'users', column_name: 'id' },
                  { table_name: 'users', column_name: 'email' },
                  // Intentionally omit users.phone_key to simulate stale DB
                  { table_name: 'admins', column_name: 'role' },
                  { table_name: 'admins', column_name: 'status' },
                ],
                rowCount: 4,
              };
            }
            return { rows: [{ ok: 1 }], rowCount: 1 };
          },
          release() {},
        };
      }
      async query(sql) {
        executed.push({ port: this.port, sql: String(sql).trim() });
        return { rows: [], rowCount: 0 };
      }
      async end() {}
    }

    const pg = createPostgres({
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
    }, { PoolClass: StaleSchemaMockPool });

    await pg.init();
    const healedAltersOnDirect = executed.filter((q) => q.port === 5432 && /ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_key/i.test(q.sql));
    assert.ok(healedAltersOnDirect.length >= 1, 'Expected parity repair to add missing users.phone_key over DIRECT_URL (5432)');
    await pg.close();
  });

  test('serverless cold start with healthy schema (including bus_seat_layouts.config_json and schedules.schedule_id) executes 0 DDL and 0 port-5432 connections', async (t) => {
    const origVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    t.after(() => {
      if (origVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = origVercel;
    });

    const healthySchemaRows = Object.entries(REQUIRED_PARITY_COLS)
      .flatMap(([table_name, cols]) => cols.map((column_name) => ({ table_name, column_name })));

    const poolsOpened = [];
    const executed = [];
    class HealthyMockPool {
      constructor(opts) {
        this.port = opts.port;
        poolsOpened.push(opts.port);
      }
      on() {}
      async connect() {
        const port = this.port;
        return {
          async query(sql) {
            const clean = String(sql).trim();
            executed.push({ port, sql: clean });
            if (/FROM\s+information_schema\.columns/i.test(clean)) {
              return { rows: healthySchemaRows, rowCount: healthySchemaRows.length };
            }
            return { rows: [{ ok: 1 }], rowCount: 1 };
          },
          release() {},
        };
      }
      async end() {}
    }

    const pg = createPostgres({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 6543,
      user: 'postgres.proj',
      password: 'pw',
      name: 'postgres',
      ssl: true,
      pgbouncer: true,
      direct: {
        host: 'db.proj.supabase.co',
        port: 5432,
        user: 'postgres',
        password: 'pw',
        name: 'postgres',
        ssl: true,
      },
    }, { PoolClass: HealthyMockPool });

    await pg.init();
    assert.deepEqual(poolsOpened, [6543], 'Healthy schema must not open DIRECT_URL (5432) on cold start');
    const ddlQueries = executed.filter((q) => /^(CREATE|ALTER)\s+/i.test(q.sql));
    assert.equal(ddlQueries.length, 0, 'Healthy schema must execute zero DDL queries on cold start');
    await pg.close();
  });

  test('serverless cold start falls back cleanly to runtime pool (6543) if DIRECT_URL (5432) fails with ENETUNREACH during parity repair', async (t) => {
    const origVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    t.after(() => {
      if (origVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = origVercel;
    });

    const executed = [];
    class Ipv6BlockedDirectPool {
      constructor(opts) {
        this.port = opts.port;
      }
      on() {}
      async connect() {
        if (this.port === 5432) {
          const err = new Error('connect ENETUNREACH 2406:da1a:1:1::1:5432');
          err.code = 'ENETUNREACH';
          throw err;
        }
        const port = this.port;
        return {
          async query(sql) {
            const clean = String(sql).trim();
            executed.push({ port, sql: clean });
            if (/FROM\s+information_schema\.columns/i.test(clean)) {
              return {
                rows: [
                  { table_name: 'users', column_name: 'id' },
                  { table_name: 'users', column_name: 'email' },
                  { table_name: 'users', column_name: 'status' },
                  { table_name: 'users', column_name: 'session_version' },
                  { table_name: 'admins', column_name: 'id' },
                  { table_name: 'admins', column_name: 'email' },
                  { table_name: 'admins', column_name: 'role' },
                  { table_name: 'admins', column_name: 'company' },
                  { table_name: 'admins', column_name: 'terminal' },
                  { table_name: 'admins', column_name: 'phone' },
                  { table_name: 'admins', column_name: 'status' },
                  { table_name: 'admins', column_name: 'created_at' },
                  { table_name: 'admins', column_name: 'updated_at' },
                ],
                rowCount: 13,
              };
            }
            return { rows: [{ ok: 1 }], rowCount: 1 };
          },
          release() {},
        };
      }
      async end() {}
    }

    const pg = createPostgres({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 6543,
      user: 'postgres.proj',
      password: 'pw',
      name: 'postgres',
      ssl: true,
      pgbouncer: true,
      direct: {
        host: 'db.proj.supabase.co',
        port: 5432,
        user: 'postgres',
        password: 'pw',
        name: 'postgres',
        ssl: true,
      },
    }, { PoolClass: Ipv6BlockedDirectPool });

    await pg.init();
    const healedOnRuntime = executed.filter((q) => q.port === 6543 && /ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_key/i.test(q.sql));
    assert.equal(healedOnRuntime.length, 1, 'Expected surgical fallback to repair missing users.phone_key over runtime pool (6543)');
    await pg.close();
  });

  test('customer auth sets HttpOnly session cookie, persists across /api/auth/me and /api/bookings/mine, rejects suspended users, and clears on logout', async (t) => {
    let hasSqlite = true;
    try { require('node:sqlite'); } catch { hasSqlite = false; }
    if (!hasSqlite) return t.skip('node:sqlite unavailable');

    const db = createSqlite(':memory:');
    const store = createSqlStore(db);
    const { server } = await createApp({ store, lazyDb: false });
    await new Promise((r) => server.listen(0, r));
    t.after(async () => {
      await new Promise((r) => server.close(r));
      await db.close();
    });

    const api = makeHttpJsonClient(`http://127.0.0.1:${server.address().port}`);

    // Unauthenticated /api/auth/me -> 401
    const unauthMe = await api('GET', '/api/auth/me');
    assert.equal(unauthMe.status, 401);

    // Register customer -> sets HttpOnly et_customer_session cookie
    const reg = await api('POST', '/api/auth/register', {
      body: {
        name: 'Zainab Baloch',
        email: 'zainab@easetraveling.pk',
        password: 'Password@123',
        phone: '0301-8899001',
        cnic: '54400-1122334-2',
        currentAddress: 'Saryab Road, Quetta',
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.user && reg.data.user.email === 'zainab@easetraveling.pk');
    const sessionCookie = reg.setCookies.find((c) => c.startsWith('et_customer_session='));
    assert.ok(sessionCookie, 'Register must set et_customer_session cookie');
    assert.match(sessionCookie, /HttpOnly/i);
    const cookiePair = sessionCookie.split(';')[0];

    // Cookie alone (no Authorization header) authenticates /api/auth/me and /api/bookings/mine
    const meRes = await api('GET', '/api/auth/me', { cookie: cookiePair });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.authenticated, true);
    assert.equal(meRes.data.user.email, 'zainab@easetraveling.pk');

    const mineRes = await api('GET', '/api/bookings/mine', { cookie: cookiePair });
    assert.equal(mineRes.status, 200);
    assert.ok(Array.isArray(mineRes.data));

    // Suspended user cannot log in (403) and cookie session becomes invalid (401)
    await db.execute("UPDATE users SET status = 'Suspended' WHERE email = ?", ['zainab@easetraveling.pk']);
    const suspLogin = await api('POST', '/api/auth/login', {
      body: { email: 'zainab@easetraveling.pk', password: 'Password@123' },
    });
    assert.equal(suspLogin.status, 403);
    const suspMe = await api('GET', '/api/auth/me', { cookie: cookiePair });
    assert.equal(suspMe.status, 401);

    // Re-activate, sign in again, then test logout cookie clearing
    await db.execute("UPDATE users SET status = 'Active' WHERE email = ?", ['zainab@easetraveling.pk']);
    const loginRes = await api('POST', '/api/auth/login', {
      body: { email: 'zainab@easetraveling.pk', password: 'Password@123' },
    });
    assert.equal(loginRes.status, 200);
    const loginCookie = loginRes.setCookies.find((c) => c.startsWith('et_customer_session=')).split(';')[0];

    const logoutRes = await api('POST', '/api/auth/logout', { cookie: loginCookie });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.setCookies.join(';'), /et_customer_session=.*Max-Age=0/i);
  });

  test('ensureAdmin preserves custom database super-admin password when ADMIN_PASSWORD env is unset', async (t) => {
    let hasSqlite = true;
    try { require('node:sqlite'); } catch { hasSqlite = false; }
    if (!hasSqlite) return t.skip('node:sqlite unavailable');

    const origEnvPw = process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_PASSWORD;
    t.after(() => {
      if (origEnvPw !== undefined) process.env.ADMIN_PASSWORD = origEnvPw;
    });

    const db = createSqlite(':memory:');
    const store = createSqlStore(db);
    await store.init();
    t.after(() => db.close());

    await store.createAdmin({
      id: 'adm-custom-1',
      name: 'Custom Super Admin',
      email: config.adminEmail,
      passwordHash: hashPassword('MyCustomSecret#2026'),
      role: 'super_admin',
      company: 'All',
      terminal: 'All',
      status: 'Active',
      createdAt: new Date().toISOString(),
    });

    const adminAuth = createAdminAuthService(store);
    await adminAuth.ensureAdmin(config.adminEmail, 'Admin@12345');

    // Custom DB password must still work!
    const customLogin = await adminAuth.login({ email: config.adminEmail, password: 'MyCustomSecret#2026' });
    assert.equal(customLogin.admin.email, config.adminEmail);
  });

  test('admin & customer auth fall back to valid HttpOnly session cookie even when a stale Bearer token is sent', async (t) => {
    let hasSqlite = true;
    try { require('node:sqlite'); } catch { hasSqlite = false; }
    if (!hasSqlite) return t.skip('node:sqlite unavailable');

    const db = createSqlite(':memory:');
    const store = createSqlStore(db);
    const { server } = await createApp({ store, lazyDb: false });
    await new Promise((r) => server.listen(0, r));
    t.after(async () => {
      await new Promise((r) => server.close(r));
      await db.close();
    });

    const api = makeHttpJsonClient(`http://127.0.0.1:${server.address().port}`);

    // 1. Admin login -> HttpOnly cookie -> /api/admin/me and /api/admin/stats work even with invalid Bearer token
    const adminLogin = await api('POST', '/api/admin/login', {
      body: { email: config.adminEmail, password: config.adminPassword },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.authenticated, true);
    const adminCookieRaw = adminLogin.setCookies.find((c) => c.startsWith('et_admin_session='));
    assert.ok(adminCookieRaw, 'Admin login must set et_admin_session HttpOnly cookie');
    assert.match(adminCookieRaw, /HttpOnly/i);
    const adminCookie = adminCookieRaw.split(';')[0];

    const meWithStaleBearer = await api('GET', '/api/admin/me', {
      cookie: adminCookie,
      headers: { Authorization: 'Bearer expired.invalid.jwt' },
    });
    assert.equal(meWithStaleBearer.status, 200);
    assert.equal(meWithStaleBearer.data.admin.email, config.adminEmail);

    const statsWithCookie = await api('GET', '/api/admin/stats', { cookie: adminCookie });
    assert.equal(statsWithCookie.status, 200);

    // 2. Customer register -> HttpOnly cookie -> /api/auth/me works even with invalid Bearer token
    const reg = await api('POST', '/api/auth/register', {
      body: {
        name: 'Hamza Khan',
        email: 'hamza.cookie@easetraveling.pk',
        password: 'Password@123',
        phone: '0302-4455667',
        cnic: '54400-2233445-1',
        currentAddress: 'Jinnah Road, Quetta',
      },
    });
    assert.equal(reg.status, 201);
    const custCookie = reg.setCookies.find((c) => c.startsWith('et_customer_session=')).split(';')[0];

    const custMeStaleBearer = await api('GET', '/api/auth/me', {
      cookie: custCookie,
      headers: { Authorization: 'Bearer invalid.stale.token' },
    });
    assert.equal(custMeStaleBearer.status, 200);
    assert.equal(custMeStaleBearer.data.user.email, 'hamza.cookie@easetraveling.pk');
  });

  test('super_admin login & access profile never depend on catalog seed tables', async (t) => {
    const mockAdmin = {
      id: 'adm-isolated-1',
      name: 'Super Admin',
      email: 'admin@easetraveling.pk',
      passwordHash: hashPassword('StrongPass#2026'),
      role: 'super_admin',
      company: 'All',
      terminal: 'All',
      phone: '',
      status: 'Active',
    };
    const isolatedDb = {
      async query(sql) {
        if (/FROM\s+admins\b/i.test(sql)) {
          return [{
            id: mockAdmin.id,
            name: mockAdmin.name,
            email: mockAdmin.email,
            password_hash: mockAdmin.passwordHash,
            role: mockAdmin.role,
            company: mockAdmin.company,
            terminal: mockAdmin.terminal,
            phone: mockAdmin.phone,
            status: mockAdmin.status,
          }];
        }
        throw new Error(`Unexpected non-admin query during super_admin login: ${sql}`);
      },
      async execute() { return { affectedRows: 1 }; },
    };
    const store = createSqlStore(isolatedDb);
    const adminAuth = createAdminAuthService(store);
    const result = await adminAuth.login({ email: mockAdmin.email, password: 'StrongPass#2026' });
    assert.equal(result.admin.role, 'super_admin');
    assert.ok(result.token);
  });

  test('Migration 0012 loads cleanly with non-destructive catalog schema parity (zero DROP/TRUNCATE/DELETE)', () => {
    const migrations = loadSupabaseMigrations();
    const m12 = migrations.find((m) => m.version.startsWith('202611190012'));
    assert.ok(m12, 'Migration 202611190012 should exist');
    assert.equal(/\bDROP\b|\bTRUNCATE\b|\bDELETE\s+FROM\b/i.test(m12.sql), false, 'Migration 0012 must be non-destructive');
    assert.match(m12.sql, /CREATE TABLE IF NOT EXISTS bus_types/i);
    assert.match(m12.sql, /CREATE TABLE IF NOT EXISTS bus_seat_layouts/i);
    assert.match(m12.sql, /ALTER TABLE IF EXISTS schedules/i);
  });

  test('serverless cold start auto-heals missing catalog columns via DIRECT_URL and tolerates 42501 privilege errors cleanly', async (t) => {
    const origVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    t.after(() => {
      if (origVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = origVercel;
    });

    const partialRows = Object.entries(REQUIRED_PARITY_COLS)
      .flatMap(([table_name, cols]) => cols
        .filter((c) => !(
          (table_name === 'bus_types' && c === 'default_layout_type')
          || (table_name === 'companies' && (c === 'logo_url' || c === 'description'))
          || (table_name === 'bus_seat_layouts' && c === 'config_json')
          || (table_name === 'buses' && c === 'bus_name')
          || (table_name === 'schedules' && c === 'category_fares')
        ))
        .map((column_name) => ({ table_name, column_name })));

    const executed = [];
    class CatalogRepairMockPool {
      constructor(opts) { this.port = opts.port; }
      on() {}
      async connect() {
        const port = this.port;
        return {
          async query(sql) {
            const clean = String(sql).trim();
            executed.push({ port, sql: clean });
            if (/FROM\s+information_schema\.columns/i.test(clean)) {
              return { rows: partialRows, rowCount: partialRows.length };
            }
            if (/ALTER TABLE buses ADD COLUMN IF NOT EXISTS bus_name/i.test(clean)) {
              const err = new Error('must be owner of table buses');
              err.code = '42501';
              throw err;
            }
            return { rows: [{ ok: 1 }], rowCount: 1 };
          },
          release() {},
        };
      }
      async end() {}
    }

    const pg = createPostgres({
      host: 'aws-0-ap-south-1.pooler.supabase.com',
      port: 6543,
      user: 'postgres.proj',
      password: 'pw',
      name: 'postgres',
      ssl: true,
      pgbouncer: true,
      direct: {
        host: 'db.proj.supabase.co',
        port: 5432,
        user: 'postgres',
        password: 'pw',
        name: 'postgres',
        ssl: true,
      },
    }, { PoolClass: CatalogRepairMockPool });

    await pg.init();
    const directQueries = executed.filter((q) => q.port === 5432).map((q) => q.sql).join('\n');
    assert.match(directQueries, /ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS default_layout_type/i);
    assert.match(directQueries, /ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo_url/i);
    assert.match(directQueries, /ALTER TABLE companies ADD COLUMN IF NOT EXISTS description/i);
    assert.match(directQueries, /ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS config_json/i);
    assert.match(directQueries, /ALTER TABLE schedules ADD COLUMN IF NOT EXISTS category_fares/i);
    await pg.close();
  });

  test('all 9 failing Vercel endpoints return HTTP 200 even on legacy/restricted catalog schema (42703/42P01/42883)', async (t) => {
    const adminRow = {
      id: 'adm-1',
      name: 'Super Admin',
      email: config.adminEmail,
      password_hash: hashPassword(config.adminPassword),
      role: 'super_admin',
      company: 'All',
      terminal: 'All',
      phone: '',
      status: 'Active',
      created_at: '2026-11-01T00:00:00.000Z',
      updated_at: '2026-11-01T00:00:00.000Z',
    };

    const companyRows = [{ id: 'cmp-al-munir', name: 'Al-Munir Express', status: 'Active' }];
    const busTypeRows = [{ id: 'bt-standard', name: 'Standard AC', category: 'Standard', seat_count: 40, status: 'Active' }];
    const routeRows = [{ id: 'rt-qta-khi', company_id: 'cmp-al-munir', from_city: 'Quetta', to_city: 'Karachi', via: 'Direct', base_fare: 3200, status: 'Active' }];
    const busRows = [{ id: 'bus-1', company_id: 'cmp-al-munir', registration_number: 'QTA-101', bus_type: 'Standard', model: 'Yutong ZK6122', total_seats: 40, status: 'Active' }];
    const scheduleRows = [{
      schedule_id: 'sch-1',
      company_id: 'cmp-al-munir',
      from_city: 'Quetta',
      to_city: 'Karachi',
      via: 'Direct',
      category: 'Standard',
      bus_type: 'Standard',
      seat_layout: '2x2 Standard',
      ticket_price: 3200,
      operator: 'Al-Munir Express',
      departure_time: '08:00 AM',
      seats_available: 40,
      status: 'Active',
    }];

    // Simulate a legacy Postgres DB where extended columns and bus_seat_layouts/route_stops fail with 42703/42P01,
    // and stats() SUBSTR(created_at) fails with 42883 when TIMESTAMPTZ is uncast, while legacy column-subset queries succeed.
    const legacyDb = {
      driver: 'postgres',
      async init() {},
      async ensureSchema() {},
      async close() {},
      async transaction(fn) {
        return fn({
          query: (sql, params) => legacyDb.query(sql, params),
          execute: (sql, params) => legacyDb.execute(sql, params),
        });
      },
      async execute() {
        return { affectedRows: 1 };
      },
      async query(sql) {
        const q = String(sql);
        if (/FROM\s+admins\b/i.test(q)) return [adminRow];
        if (/FROM\s+company_admins\b/i.test(q)) return [];
        if (/FROM\s+admin_permissions\b/i.test(q)) return [];
        if (/FROM\s+security_audit_logs\b/i.test(q)) return [];

        // Legacy missing table/column failures for full extended projections
        if (/FROM\s+bus_seat_layouts\b/i.test(q) || /FROM\s+bus_seats\b/i.test(q) || /FROM\s+route_stops\b/i.test(q)) {
          throw new DatabaseSchemaError('relation does not exist', { code: '42P01' });
        }
        if (/FROM\s+companies\b/i.test(q)) {
          if (/logo_url/i.test(q)) throw new DatabaseSchemaError('column "logo_url" does not exist', { code: '42703' });
          return companyRows;
        }
        if (/FROM\s+bus_types\b/i.test(q)) {
          if (/default_layout_type/i.test(q)) throw new DatabaseSchemaError('column "default_layout_type" does not exist', { code: '42703' });
          return busTypeRows;
        }
        if (/FROM\s+routes\b/i.test(q)) {
          if (/estimated_duration/i.test(q)) throw new DatabaseSchemaError('column "estimated_duration" does not exist', { code: '42703' });
          return routeRows;
        }
        if (/FROM\s+buses\b/i.test(q)) {
          if (/bus_name/i.test(q)) throw new DatabaseSchemaError('column "bus_name" does not exist', { code: '42703' });
          return busRows;
        }
        if (/FROM\s+schedules\b/i.test(q)) {
          if (/category_fares/i.test(q)) throw new DatabaseSchemaError('column "category_fares" does not exist', { code: '42703' });
          return scheduleRows;
        }
        if (/FROM\s+terminals\b/i.test(q)) {
          if (/map_url/i.test(q)) throw new DatabaseSchemaError('column "map_url" does not exist', { code: '42703' });
          return [];
        }
        if (/FROM\s+cars\b/i.test(q)) {
          if (/vehicle_id/i.test(q)) throw new DatabaseSchemaError('column "vehicle_id" does not exist', { code: '42703' });
          return [];
        }
        if (/FROM\s+bookings\b/i.test(q)) {
          if (/SUBSTR\s*\(\s*created_at/i.test(q) && !/CAST\s*\(/i.test(q)) {
            throw new DatabaseSchemaError('function substr(timestamp with time zone, integer, integer) does not exist', { code: '42883' });
          }
          if (/COALESCE\(SUM\(total_fare\)/i.test(q)) return [{ total: 0, bookings: 0 }];
          if (/COUNT\(\*\)/i.test(q)) return [{ n: 0 }];
          return [];
        }
        if (/FROM\s+users\b/i.test(q)) {
          if (/COUNT\(\*\)/i.test(q)) return [{ n: 3 }];
          return [];
        }
        return [];
      },
    };

    const store = createSqlStore(legacyDb);
    const { server } = await createApp({ store, lazyDb: false });
    await new Promise((r) => server.listen(0, r));
    t.after(async () => {
      await new Promise((r) => server.close(r));
    });

    const api = makeHttpJsonClient(`http://127.0.0.1:${server.address().port}`);

    const loginRes = await api('POST', '/api/admin/login', {
      body: { email: config.adminEmail, password: config.adminPassword },
    });
    assert.equal(loginRes.status, 200);
    const adminCookie = loginRes.setCookies.find((c) => c.startsWith('et_admin_session=')).split(';')[0];

    const publicEndpoints = [
      '/api/bus-types',
      '/api/routes/popular',
      '/api/companies',
      '/api/trips/search',
    ];
    for (const ep of publicEndpoints) {
      const res = await api('GET', ep);
      assert.equal(res.status, 200, `${ep} should return 200, got ${res.status}: ${JSON.stringify(res.data)}`);
    }

    const adminEndpoints = [
      '/api/admin/stats',
      '/api/admin/companies',
      '/api/admin/bus-types',
      '/api/admin/buses',
      '/api/admin/seat-layouts',
    ];
    for (const ep of adminEndpoints) {
      const res = await api('GET', ep, { cookie: adminCookie });
      assert.equal(res.status, 200, `${ep} should return 200, got ${res.status}: ${JSON.stringify(res.data)}`);
    }
  });
});
