'use strict';

// Checks the Vercel entry file (api/index.js) the way Vercel uses it: one function that receives every request.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

process.env.VERCEL = '1';          // behave like Vercel: no writable disk
process.env.DB_DRIVER = 'memory';
const vercelHandler = require('../api/index.js');

let server; let base;
before(async () => {
  server = http.createServer((req, res) => vercelHandler(req, res));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));

const call = async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
};

test('Vercel function answers the API and reports the database mode', async () => {
  const health = await call('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.database.driver, 'memory');
  assert.equal(health.data.database.persistent, false, 'no file is written on Vercel');
});

test('booking works inside the Vercel function (no disk write)', async () => {
  const date = new Date(Date.now() + 2 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  const r = await call('POST', '/api/bus-bookings', {
    busId: 'bus-3', classIndex: 1, time: '07:30 AM', date, seats: ['C1'], currentCity: 'Quetta',
    passengers: [{ name: 'Test User', cnic: '12345-6789012-3', phone: '0300-1234567' }], paymentMethod: 'easypaisa',
  });
  assert.equal(r.status, 201);
  assert.match(r.data.booking.id, /^ET-\d{6}$/);
});

test('homepage GET / and static assets render immediately without DB access', async () => {
  const started = Date.now();
  const home = await fetch(`${base}/`);
  const elapsed = Date.now() - started;
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type') || '', /text\/html/);
  assert.ok(home.headers.get('x-request-id'));
  const html = await home.text();
  assert.match(html, /EasyTravel|EaseTraveling/i);
  assert.ok(elapsed < 1000, `Expected fast homepage render (<1000ms), got ${elapsed}ms`);
});

test('secret admin page is served by the function from the admin folder', async () => {
  const page = await fetch(`${base}/secret-admin/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Admin sign in/);
  assert.equal((await fetch(`${base}/admin/`)).status, 404);
});

test('serverless lazyDb serves homepage even when database init fails, and never falls back silently to memory', async () => {
  const { createApp } = require('../server/app');
  const { DatabaseUnavailableError } = require('../server/db/errors');

  let initAttempts = 0;
  const failingStore = {
    async init() {
      initAttempts += 1;
      throw new DatabaseUnavailableError('Simulated Supabase pool timeout', { code: 'ETIMEDOUT' });
    },
    async ping() {
      return { driver: 'postgres', connected: false, persistent: true };
    },
  };

  const { server: failServer } = await createApp({ store: failingStore, lazyDb: true });
  await new Promise((r) => failServer.listen(0, r));
  const failBase = `http://127.0.0.1:${failServer.address().port}`;
  try {
    // 1. Homepage MUST succeed with 200 OK and NEVER invoke failingStore.init()
    const home = await fetch(`${failBase}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /EasyTravel|EaseTraveling/i);
    assert.equal(initAttempts, 0, 'Homepage must not trigger database initialization');

    // 2. /api/health MUST fail fast with 503 database-error (no silent memory fallback)
    const healthRes = await fetch(`${failBase}/api/health`);
    const healthJson = await healthRes.json();
    assert.equal(healthRes.status, 503);
    assert.equal(healthJson.status, 'database-error');
    assert.equal(healthJson.database.connected, false);
    assert.ok(healthJson.requestId);
    assert.equal(initAttempts, 1);

    // 3. DB-backed API routes MUST fail safely with 503 DB_UNAVAILABLE (never saving to RAM)
    const bookRes = await fetch(`${failBase}/api/bookings/bus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduleId: 'sch-101', seats: ['2A-U'] }),
    });
    const bookJson = await bookRes.json();
    assert.equal(bookRes.status, 503);
    assert.equal(bookJson.code, 'DB_UNAVAILABLE');
    assert.ok(bookJson.requestId);
  } finally {
    await new Promise((r) => failServer.close(r));
  }
});
