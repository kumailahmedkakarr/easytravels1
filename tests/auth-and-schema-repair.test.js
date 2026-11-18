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
});
