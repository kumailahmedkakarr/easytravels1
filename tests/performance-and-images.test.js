'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const { createApp } = require('../server/app');
const { createSqlStore } = require('../server/db/sql-store');
const { createSqlite } = require('../server/db/sqlite');
const { loadSupabaseMigrations } = require('../server/db/schema');
const config = require('../server/config');

const ROOT = path.resolve(__dirname, '..');

function rawGet(baseUrl, pathname, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathname, baseUrl);
    const req = http.request(
      url,
      { method: 'GET', headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          let decoded = buf;
          if (res.headers['content-encoding'] === 'gzip') {
            decoded = zlib.gunzipSync(buf);
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            rawLength: buf.length,
            text: decoded.toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Performance Optimization & Local Image Storage Migration', () => {
  test('all website image references point to existing local files with zero external stock URLs', () => {
    const filesToCheck = [
      'public/index.html',
      'public/app.js',
      'admin/index.html',
      'admin/admin.js',
      'server/data/default-platform-seed.js',
      'server/data/catalog.js',
      'server/controllers/portal.controller.js',
      'server/services/admin.service.js',
      'server/db/sql-store.js',
    ];

    const assetRegex = /\/assets\/(?:images|icons)\/[a-zA-Z0-9_./-]+\.(?:webp|png|jpg|jpeg|svg)/g;
    const foundAssets = new Set();

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.equal(/https?:\/\/(?:images\.)?(?:unsplash|pexels|pixabay|istockphoto|cloudinary)\./i.test(content), false, `${rel} must not contain external stock image URLs`);
      assert.equal(/\/assets\/aistudio\//i.test(content), false, `${rel} must not reference legacy /assets/aistudio/ paths`);
      assert.equal(/\/assets\/icons\/logo-circle\.png/i.test(content), false, `${rel} must use /assets/images/logo/logo-circle.webp`);
      const matches = content.match(assetRegex) || [];
      for (const m of matches) foundAssets.add(m);
    }

    assert.ok(foundAssets.size >= 10, 'Expected organized local image assets to be referenced');
    for (const assetPath of foundAssets) {
      const diskPath = path.join(ROOT, 'public', assetPath);
      assert.ok(fs.existsSync(diskPath), `Missing local asset on disk: ${diskPath}`);
      assert.ok(fs.statSync(diskPath).size > 0, `Empty asset on disk: ${diskPath}`);
    }
  });

  test('minified frontend bundles exist, are smaller than sources, and are wired in HTML', () => {
    const pairs = [
      ['public/style.css', 'public/style.min.css'],
      ['public/css/account.css', 'public/css/account.min.css'],
      ['public/app.js', 'public/app.min.js'],
      ['admin/admin.css', 'admin/admin.min.css'],
      ['admin/admin.js', 'admin/admin.min.js'],
    ];
    for (const [srcRel, minRel] of pairs) {
      const srcSize = fs.statSync(path.join(ROOT, srcRel)).size;
      const minSize = fs.statSync(path.join(ROOT, minRel)).size;
      assert.ok(minSize > 0 && minSize < srcSize, `${minRel} (${minSize}) must be smaller than ${srcRel} (${srcSize})`);
    }

    const publicHtml = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
    assert.match(publicHtml, /href="\/style\.min\.css"/);
    assert.match(publicHtml, /href="\/css\/account\.min\.css"/);
    assert.match(publicHtml, /src="\/app\.min\.js" defer/);
    assert.match(publicHtml, /fetchpriority="high"/);

    const adminHtml = fs.readFileSync(path.join(ROOT, 'admin/index.html'), 'utf8');
    assert.match(adminHtml, /href="admin\.min\.css"/);
    assert.match(adminHtml, /src="admin\.min\.js"/);
  });

  test('Migration 0008 loads cleanly with performance indexes & RLS initplan fixes and zero DROP statements', () => {
    const migrations = loadSupabaseMigrations();
    const m8 = migrations.find((m) => m.version.startsWith('202611150008'));
    assert.ok(m8, 'Migration 202611150008 should exist');
    assert.equal(/\bDROP\b/i.test(m8.sql), false, 'Migration 0008 must be non-destructive (no DROP)');
    assert.match(m8.sql, /idx_seat_locks_schedule_expires/);
    assert.match(m8.sql, /idx_booking_seats_slot_active/);
    assert.match(m8.sql, /\(select auth\.uid\(\)\)/i);
  });

  test('static gzip, weak ETag 304, cache headers, batched cars endpoint, admin pagination, and read-only getSeatLocks', async (t) => {
    let hasSqlite = true;
    try { require('node:sqlite'); } catch { hasSqlite = false; }
    if (!hasSqlite) return t.skip('node:sqlite unavailable');

    const sqlite = createSqlite(':memory:');
    const executedSql = [];
    const trackedDb = {
      driver: sqlite.driver,
      isPostgres: sqlite.isPostgres,
      isMySql: sqlite.isMySql,
      init: () => sqlite.init(),
      async query(sql, params) {
        executedSql.push(String(sql));
        return sqlite.query(sql, params);
      },
      async execute(sql, params) {
        executedSql.push(String(sql));
        return sqlite.execute(sql, params);
      },
      transaction: (fn) => sqlite.transaction(fn),
      healthCheck: () => sqlite.healthCheck(),
      close: () => sqlite.close(),
    };

    const store = createSqlStore(trackedDb);
    const { server } = await createApp({ store });
    await new Promise((r) => server.listen(0, r));
    t.after(async () => {
      await new Promise((r) => server.close(r));
      await sqlite.close();
    });

    const base = `http://127.0.0.1:${server.address().port}`;

    // 1. Static asset gzip + ETag + 304 + Cache-Control (non-prod server + production static.js check)
    const cssRes = await rawGet(base, '/style.min.css', { 'Accept-Encoding': 'gzip' });
    assert.equal(cssRes.status, 200);
    assert.equal(cssRes.headers['content-encoding'], 'gzip');
    assert.match(String(cssRes.headers['vary'] || ''), /Accept-Encoding/i);
    assert.ok(cssRes.headers.etag, 'Expected ETag on static asset');
    assert.equal(cssRes.headers['cache-control'], config.isProduction ? 'public, max-age=31536000, immutable' : 'no-cache');

    const css304 = await rawGet(base, '/style.min.css', {
      'Accept-Encoding': 'gzip',
      'If-None-Match': cssRes.headers.etag,
    });
    assert.equal(css304.status, 304);

    const webpRes = await rawGet(base, '/assets/images/banners/hero-luxury-travel.webp');
    assert.equal(webpRes.status, 200);
    assert.equal(webpRes.headers['content-type'], 'image/webp');

    const adminRes = await rawGet(base, '/secret-admin/');
    assert.equal(adminRes.status, 200);
    assert.match(String(adminRes.headers['cache-control'] || ''), /no-store/);
    assert.match(String(adminRes.headers['x-robots-tag'] || ''), /noindex/);

    const { execFileSync } = require('node:child_process');
    const prodStaticHeader = execFileSync(
      process.execPath,
      [
        '-e',
        `const { serveStatic } = require('./server/static');
         const headers = {};
         const req = { method: 'GET', headers: {} };
         const res = {
           statusCode: 200,
           setHeader(k, v) { headers[k.toLowerCase()] = v; },
           end() {},
         };
         serveStatic(req, res, '/style.min.css');
         process.stdout.write(String(headers['cache-control'] || ''));`,
      ],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          ADMIN_SESSION_SECRET: 'test-prod-secret-min-32-chars-long',
        },
        encoding: 'utf8',
      },
    );
    assert.equal(prodStaticHeader, 'public, max-age=31536000, immutable');

    const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    assert.equal(vercelCfg.buildCommand, 'npm run build');
    assert.ok(Array.isArray(vercelCfg.headers) && vercelCfg.headers.length >= 2);

    // 2. JSON API gzip compression on large responses
    const tripsGz = await rawGet(base, '/api/trips/search', { 'Accept-Encoding': 'gzip' });
    assert.equal(tripsGz.status, 200);
    assert.equal(tripsGz.headers['content-encoding'], 'gzip');
    const parsedTrips = JSON.parse(tripsGz.text);
    assert.ok(Array.isArray(parsedTrips) && parsedTrips.length > 0);

    // 3. Read-only getSeatLocks emits zero DELETE queries
    const beforeLockCheck = executedSql.length;
    await store.getSeatLocks('SCH-1');
    const lockSql = executedSql.slice(beforeLockCheck);
    assert.equal(lockSql.some((s) => /^\s*DELETE\b/i.test(s)), false, 'getSeatLocks must not run DELETE on read');

    // 4. Batched GET /api/cars?includeBooked=1 includes bookedSeats cleanly
    const carsRes = await fetch(`${base}/api/cars?includeBooked=1&route=${encodeURIComponent('Quetta - Khuzdar')}&date=2099-05-01`);
    assert.equal(carsRes.status, 200);
    const carsList = await carsRes.json();
    assert.ok(Array.isArray(carsList) && carsList.length >= 3);
    assert.ok(Array.isArray(carsList[0].bookedSeats));
    assert.match(carsList[0].image_2d_url, /^\/assets\/images\/cars\/.*\.webp$/);

    // Book seat 1 on car-1 and verify batched endpoint reflects it immediately
    const carBookRes = await fetch(`${base}/api/cars/book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        carId: carsList[0].car_id,
        route: 'Quetta - Khuzdar',
        travelDate: '2099-05-01',
        seats: ['1'],
        fullCar: false,
        passengerName: 'Test Passenger',
        passengerCnic: '54400-1234567-1',
        passengerPhone: '03001234567',
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-PERF-TEST-01',
      }),
    });
    assert.equal(carBookRes.status, 201);

    const carsAfterRes = await fetch(`${base}/api/cars?includeBooked=1&route=${encodeURIComponent('Quetta - Khuzdar')}&date=2099-05-01`);
    const carsAfter = await carsAfterRes.json();
    assert.ok(carsAfter[0].bookedSeats.includes(1));

    // 5. Admin pagination on bookings & users
    const loginRes = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    });
    assert.equal(loginRes.status, 200);
    const cookieHeader = loginRes.headers.get('set-cookie');
    assert.ok(cookieHeader, 'Admin login must set HttpOnly session cookie');

    const pagedBookings = await fetch(`${base}/api/admin/bookings?page=1&limit=1`, {
      headers: { Cookie: cookieHeader.split(';')[0] },
    });
    assert.equal(pagedBookings.status, 200);
    const pbJson = await pagedBookings.json();
    assert.equal(pbJson.bookings.length, 1);
    assert.equal(pbJson.pagination.page, 1);
    assert.equal(pbJson.pagination.limit, 1);
    assert.ok(pbJson.pagination.total >= 1);

    const pagedUsers = await fetch(`${base}/api/admin/users?page=1&limit=5`, {
      headers: { Cookie: cookieHeader.split(';')[0] },
    });
    assert.equal(pagedUsers.status, 200);
    const puJson = await pagedUsers.json();
    assert.ok(Array.isArray(puJson.users));
    assert.equal(puJson.pagination.page, 1);
    assert.equal(puJson.pagination.limit, 5);
  });
});
