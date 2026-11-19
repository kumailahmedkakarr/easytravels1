'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createApp } = require('../server/app');
const { createPostgres } = require('../server/db/postgres');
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

    const healthySchemaRows = [
      ['users', ['id', 'email', 'phone_key', 'status', 'session_version']],
      ['admins', ['id', 'email', 'role', 'company', 'terminal', 'phone', 'status', 'created_at', 'updated_at']],
      ['customer_profiles', ['id', 'user_id', 'city', 'avatar_url']],
      ['companies', ['id', 'logo_url']],
      ['company_admins', ['id', 'admin_id', 'company_id']],
      ['admin_permissions', ['id', 'admin_id', 'permission_key']],
      ['terminals', ['id', 'company_id']],
      ['routes', ['id', 'company_id', 'estimated_duration']],
      ['route_stops', ['id', 'route_id']],
      ['bus_types', ['id', 'name']],
      ['bus_seat_layouts', ['id', 'config_json']],
      ['bus_seats', ['id', 'layout_id']],
      ['buses', ['id', 'seat_layout_id', 'maintenance_status']],
      ['schedules', ['schedule_id', 'seat_layout_id', 'category_fares']],
      ['cars', ['car_id', 'fares', 'status']],
      ['bookings', ['id', 'idempotency_key', 'company_id', 'phone_key']],
      ['booking_seats', ['slot_key', 'active_slot_seat', 'is_active']],
    ].flatMap(([table_name, cols]) => cols.map((column_name) => ({ table_name, column_name })));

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
});
