'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { createSqlStore } = require('../server/db/sql-store');
const { createSqlite } = require('../server/db/sqlite');
const { createPostgres } = require('../server/db/postgres');
const { DatabaseSchemaError } = require('../server/db/errors');
const { loadSupabaseMigrations } = require('../server/db/schema');
const config = require('../server/config');
const { DatabaseSync } = require('node:sqlite');

function makeMockPgPool(recorder) {
  const sharedDb = new DatabaseSync(':memory:');
  return class MockPgPool {
    constructor(poolConfig) {
      this.poolConfig = poolConfig;
      recorder.pools.push(poolConfig);
    }

    async query(sql, params = []) {
      recorder.queries.push({ port: this.poolConfig.port, sql });
      const trimmed = String(sql).trim();
      if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(trimmed)) {
        sharedDb.exec(trimmed);
        return { rows: [], rowCount: 0 };
      }
      if (/^ALTER TABLE/i.test(trimmed)) {
        if (/ALTER COLUMN/i.test(trimmed)) return { rows: [], rowCount: 0 };
        const clean = trimmed.replace(/ADD COLUMN IF NOT EXISTS/i, 'ADD COLUMN');
        try { sharedDb.exec(clean); } catch { /* ignore existing */ }
        return { rows: [], rowCount: 0 };
      }
      if (/^CREATE TABLE/i.test(trimmed)) {
        sharedDb.exec(trimmed.replace(/DOUBLE PRECISION/g, 'REAL'));
        return { rows: [], rowCount: 0 };
      }
      const sqliteSql = trimmed.replace(/\$\d+/g, '?');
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
        async query(sql, params = []) { return self.query(sql, params); },
        release() {},
      };
    }

    async end() {
      recorder.endedPorts.push(this.poolConfig.port);
    }
  };
}

describe('API Repair, Schema Diagnostics, Cache Invalidation, RBAC & Concurrency', () => {
  let hasSqlite = true;
  try {
    require('node:sqlite');
  } catch {
    hasSqlite = false;
  }

  test('all previously failing public & admin endpoints return 200 on SQL store + MockPgPool (6543/5432)', async (t) => {
    if (!hasSqlite) return t.skip('node:sqlite unavailable');

    const recorder = { pools: [], queries: [], endedPorts: [] };
    const PoolClass = makeMockPgPool(recorder);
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
    }, { PoolClass });

    const store = createSqlStore(pg);
    const { server } = await createApp({ store });
    await new Promise((r) => server.listen(0, r));
    t.after(() => new Promise((r) => server.close(r)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const api = async (method, url, token) => {
      const res = await fetch(base + url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      return { status: res.status, data: await res.json().catch(() => null) };
    };

    const loginRes = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();

    // Burst all public + admin endpoints concurrently (same set that failed on Vercel)
    const burst = await Promise.all([
      api('GET', '/api/companies'),
      api('GET', '/api/bus-types'),
      api('GET', '/api/routes/popular'),
      api('GET', '/api/trips/search'),
      api('GET', '/api/cars'),
      api('GET', '/api/admin/me', token),
      api('GET', '/api/admin/companies', token),
      api('GET', '/api/admin/routes', token),
      api('GET', '/api/admin/bus-types', token),
      api('GET', '/api/admin/seat-layouts', token),
      api('GET', '/api/admin/stats', token),
      api('GET', '/api/admin/buses', token),
      api('GET', '/api/admin/bookings', token),
    ]);

    for (const r of burst) {
      assert.equal(r.status, 200);
    }

    assert.ok(Array.isArray(burst[0].data) && burst[0].data.length >= 2); // /api/companies
    assert.ok(Array.isArray(burst[1].data) && burst[1].data.length >= 4); // /api/bus-types
    assert.ok(Array.isArray(burst[2].data) && burst[2].data.length >= 4); // /api/routes/popular
    assert.ok(Array.isArray(burst[6].data.companies)); // /api/admin/companies
    assert.ok(Array.isArray(burst[7].data.routes)); // /api/admin/routes
    assert.ok(Array.isArray(burst[8].data.busTypes)); // /api/admin/bus-types
    assert.ok(Array.isArray(burst[9].data.layouts)); // /api/admin/seat-layouts
    assert.equal(typeof burst[10].data.stats.totalBookings, 'number'); // /api/admin/stats

    // Second warm burst should reuse TTL cache (very few extra SQL SELECTs)
    const beforeQueries = recorder.queries.length;
    const warmBurst = await Promise.all([
      api('GET', '/api/companies'),
      api('GET', '/api/bus-types'),
      api('GET', '/api/routes/popular'),
      api('GET', '/api/admin/companies', token),
      api('GET', '/api/admin/bus-types', token),
      api('GET', '/api/admin/routes', token),
      api('GET', '/api/admin/seat-layouts', token),
    ]);
    for (const r of warmBurst) assert.equal(r.status, 200);
    const catalogQueries = recorder.queries
      .slice(beforeQueries)
      .filter((q) => /FROM\s+(companies|bus_types|routes|route_stops|bus_seat_layouts|bus_seats|schedules)\b/i.test(q.sql));
    assert.equal(catalogQueries.length, 0, `Expected warm catalog endpoints to hit cache (catalogQueries=${catalogQueries.length})`);
  });

  test('cache immediately invalidates on admin mutations & sub-admin RBAC scoping never leaks across cache hits', async (t) => {
    if (!hasSqlite) return t.skip('node:sqlite unavailable');

    const store = createSqlStore(createSqlite());
    const { server } = await createApp({ store });
    await new Promise((r) => server.listen(0, r));
    t.after(() => new Promise((r) => server.close(r)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const api = async (method, url, { body, token } = {}) => {
      const res = await fetch(base + url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, data: await res.json().catch(() => null) };
    };

    const superLogin = await api('POST', '/api/admin/login', {
      body: { email: config.adminEmail, password: config.adminPassword },
    });
    assert.equal(superLogin.status, 200);
    const superToken = superLogin.data.token;

    // Sub-Admin 1 (Al Munir) & Sub-Admin 2 (Shandar)
    const sub1Login = await api('POST', '/api/admin/login', {
      body: { email: 'almunir.quetta@easetraveling.pk', password: 'Terminal@123' },
    });
    const sub2Login = await api('POST', '/api/admin/login', {
      body: { email: 'shandar.karachi@easetraveling.pk', password: 'Terminal@123' },
    });
    assert.equal(sub1Login.status, 200);
    assert.equal(sub2Login.status, 200);

    // Warm caches with Super Admin first
    const superStats = await api('GET', '/api/admin/stats', { token: superToken });
    const superCompanies = await api('GET', '/api/admin/companies', { token: superToken });
    const superLayouts = await api('GET', '/api/admin/seat-layouts', { token: superToken });
    assert.equal(superStats.status, 200);
    assert.ok(superCompanies.data.companies.length >= 2);
    assert.ok(superLayouts.data.layouts.length >= 4);

    // Now fetch as Sub-Admin 1 -> must NOT receive Shandar data from Super Admin's cached reads
    const sub1Companies = await api('GET', '/api/admin/companies', { token: sub1Login.data.token });
    const sub1Stats = await api('GET', '/api/admin/stats', { token: sub1Login.data.token });
    const sub1Layouts = await api('GET', '/api/admin/seat-layouts', { token: sub1Login.data.token });
    assert.equal(sub1Companies.status, 200);
    assert.equal(sub1Companies.data.companies.length, 1);
    assert.equal(sub1Companies.data.companies[0].id, 'comp-1');
    assert.ok(sub1Stats.data.stats.companyPerformance.every((c) => c.companyId === 'comp-1'));
    assert.ok(sub1Layouts.data.layouts.every((l) => l.companyId === 'comp-1'));

    // Now fetch as Sub-Admin 2 -> must ONLY receive comp-2
    const sub2Companies = await api('GET', '/api/admin/companies', { token: sub2Login.data.token });
    assert.equal(sub2Companies.status, 200);
    assert.equal(sub2Companies.data.companies.length, 1);
    assert.equal(sub2Companies.data.companies[0].id, 'comp-2');

    // Warm public /api/companies cache, then create a new company -> public /api/companies must reflect it immediately
    const pubBefore = await api('GET', '/api/companies');
    assert.equal(pubBefore.status, 200);
    assert.ok(!pubBefore.data.some((c) => c.name === 'Makran Express Coaches'));

    const createdComp = await api('POST', '/api/admin/companies', {
      token: superToken,
      body: {
        name: 'Makran Express Coaches',
        type: 'Bus Service',
        cityHeadquarters: 'Gwadar',
        phone: '0300-8889900',
        status: 'Active',
      },
    });
    assert.equal(createdComp.status, 200);

    const pubAfter = await api('GET', '/api/companies');
    assert.equal(pubAfter.status, 200);
    assert.ok(pubAfter.data.some((c) => c.name === 'Makran Express Coaches'));
  });

  test('DatabaseSchemaError returns 500 DB_SCHEMA_MISMATCH instead of fake 200 empty data and never leaks SQL/credentials', async (t) => {
    const failingStore = {
      driver: 'postgres',
      async init() {},
      async ping() { return { driver: 'postgres', connected: true }; },
      async listCompanies() {
        throw new DatabaseSchemaError('Database schema requires migration: missing table bus_types', {
          code: '42P01',
          table: 'bus_types',
          column: null,
        });
      },
      async listBusTypes() {
        throw new DatabaseSchemaError('Database schema requires migration: missing table bus_types', {
          code: '42P01',
          table: 'bus_types',
          column: null,
        });
      },
      async listRoutes() { return []; },
      async listSchedules() { return []; },
      async listBuses() { return []; },
      async listAdmins() { return []; },
      async findAdminByEmail() { return null; },
      async createAdmin() { return null; },
      async upsertAdmin() { return null; },
    };

    const { server } = await createApp({ store: failingStore });
    await new Promise((r) => server.listen(0, r));
    t.after(() => new Promise((r) => server.close(r)));
    const base = `http://127.0.0.1:${server.address().port}`;

    const res = await fetch(`${base}/api/bus-types`);
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.code, 'DB_SCHEMA_MISMATCH');
    assert.ok(!/postgres|password|SELECT|INSERT|pooler/i.test(JSON.stringify(body)));
  });

  test('Migration 0007 is loaded cleanly and strictly non-destructive', () => {
    const migrations = loadSupabaseMigrations();
    const m7 = migrations.find((m) => m.version.includes('202611140007'));
    assert.ok(m7, 'Expected 202611140007_performance_indexes_and_repair.sql to exist');
    assert.ok(!/DROP\s+(TABLE|COLUMN)|TRUNCATE|DELETE\s+FROM/i.test(m7.sql), 'Migration 0007 must be non-destructive');
    assert.match(m7.sql, /idx_companies_status_name/);
    assert.match(m7.sql, /idx_bookings_archived_status_created/);
  });
});
