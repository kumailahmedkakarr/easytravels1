'use strict';

// The same tests run against BOTH stores: the no-database memory store, and the SQL store (on in-memory SQLite,
// Node 22+). So the MySQL code path is checked too, without needing a MySQL server.
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { createMemoryStore } = require('../server/db/memory-store');
const { createSqlStore } = require('../server/db/sql-store');
const { createSqlite } = require('../server/db/sqlite');
const config = require('../server/config');
const { todayPk } = require('../server/utils/dates');

const drivers = [['memory store (no database)', () => createMemoryStore()]];
try { require('node:sqlite'); drivers.push(['SQL store (SQLite, same code as MySQL)', () => createSqlStore(createSqlite())]); } catch { /* Node < 22: SQL store tests skipped */ }

for (const [driverName, make] of drivers) {
  describe(driverName, () => {
  let server; let base;

  before(async () => {
    ({ server } = await createApp({ store: make() }));
    await new Promise((r) => server.listen(0, r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => new Promise((r) => server.close(r)));

  async function api(method, url, { body, token } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  }

  const adminToken = async () => (await api('POST', '/api/admin/login', { body: { email: config.adminEmail, password: config.adminPassword } })).data.token;
  const person = (n = 1) => ({ name: `Guest ${n}`, cnic: '12345-6789012-3', phone: '0300-1234567' });
  const busBody = (seats, extra = {}) => ({
    busId: 'bus-3', classIndex: 1, time: '07:30 AM', date: todayPk(), seats,
    passengers: seats.map((_, i) => person(i + 1)), currentCity: 'Quetta',
    pickup: { lat: 30.18, lng: 66.97 }, paymentMethod: 'easypaisa', ...extra,
  });

  test('health and meta (cities with map coordinates)', async () => {
    assert.equal((await api('GET', '/api/health')).data.status, 'ok');
    const meta = await api('GET', '/api/meta');
    assert.ok(meta.data.cities.find((c) => c.name === 'Quetta' && typeof c.lat === 'number'));
  });

  test('customer accounts: register and login endpoints work properly', async () => {
    const testEmail = `custest_${Date.now()}_${Math.random().toString(36).slice(2)}@example.com`;
    const reg = await api('POST', '/api/auth/register', {
      body: { name: 'Customer Test', email: testEmail, password: 'password123', phone: '0300-1112233', cnic: '12345-1234567-1', currentAddress: 'Karachi' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    const login = await api('POST', '/api/auth/login', { body: { email: testEmail, password: 'password123' } });
    assert.equal(login.status, 200);
    assert.ok(login.data.token);
  });

  test('guest can book bus seats without logging in; price is calculated on the server', async () => {
    const r = await api('POST', '/api/bus-bookings', { body: busBody(['E1', 'E2']) });
    assert.equal(r.status, 201);
    assert.equal(r.data.booking.amount.total, 2 * 3000 + 500);
    assert.match(r.data.booking.id, /^ET-\d{6}$/);
    assert.equal(r.data.booking.currentCity, 'Quetta');
    assert.deepEqual(r.data.booking.pickup, { lat: 30.18, lng: 66.97 });
    assert.equal(r.data.booking.passengers[1].phone, '0300-1234567', 'extra passengers use the booking contact');
  });

  test('a seat cannot be booked twice; other departure time is free', async () => {
    const seatMap = await api('GET', `/api/buses/bus-3/seats?date=${todayPk()}&time=07:30%20AM`);
    assert.ok(seatMap.data.booked.includes('E1') && seatMap.data.booked.includes('A1'));
    const again = await api('POST', '/api/bus-bookings', { body: busBody(['E2', 'E3']) });
    assert.equal(again.status, 409);
    assert.deepEqual(again.data.details.unavailable, ['E2']);
    assert.equal((await api('POST', '/api/bus-bookings', { body: busBody(['E2'], { time: '04:30 PM' }) })).status, 201);
  });

  test('parallel requests cannot take the same seat', async () => {
    const results = await Promise.all([1, 2, 3, 4].map(() => api('POST', '/api/bus-bookings', { body: busBody(['F4']) })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409]);
  });

  test('validation: CNIC, contact, current city, past date', async () => {
    const r = await api('POST', '/api/bus-bookings', {
      body: busBody(['B1'], { passengers: [{ name: 'A', cnic: '123', phone: 'x' }], currentCity: '', date: '2020-01-01' }),
    });
    assert.equal(r.status, 400);
    for (const key of ['date', 'currentCity', 'passengers[0].cnic', 'passengers[0].phone', 'passengers[0].name']) assert.ok(r.data.details[key], key);
  });

  test('2D car: availability, booking, conflict, same-city rejected', async () => {
    const q = `operatorId=az-movers&from=Quetta&to=Karachi&date=${todayPk()}`;
    assert.deepEqual((await api('GET', `/api/cars/seats?${q}`)).data.booked, []);
    const body = {
      operatorId: 'az-movers', from: 'Quetta', to: 'Karachi', date: todayPk(), seats: [1, 3],
      passengers: [person(1), person(2)], currentCity: 'Quetta', pickup: null, paymentMethod: 'cash',
    };
    const ok = await api('POST', '/api/car-bookings', { body });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.booking.amount.total, 4000);
    assert.deepEqual((await api('GET', `/api/cars/seats?${q}`)).data.booked, [1, 3]);
    assert.equal((await api('POST', '/api/car-bookings', { body: { ...body, seats: [3], passengers: [person()] } })).status, 409);
    assert.equal((await api('POST', '/api/car-bookings', { body: { ...body, to: 'Quetta', seats: [2], passengers: [person()] } })).status, 400);
  });

  test('guest finds booking with number + phone, wrong phone gets nothing, cancel frees the seat', async () => {
    const made = await api('POST', '/api/bus-bookings', { body: busBody(['D4']) });
    const id = made.data.booking.id;
    assert.equal((await api('GET', `/api/bookings/track?id=${id}&phone=0300-1234567`)).data.booking.id, id);
    assert.equal((await api('GET', `/api/bookings/track?id=${id}&phone=%2B923001234567`)).status, 200, '+92 format also matches');
    assert.equal((await api('GET', `/api/bookings/track?id=${id}&phone=0311-0000000`)).status, 404);

    assert.equal((await api('PATCH', `/api/bookings/${id}/cancel`, { body: { phone: '0311-0000000' } })).status, 403);
    const cancel = await api('PATCH', `/api/bookings/${id}/cancel`, { body: { phone: '0300-1234567' } });
    assert.equal(cancel.data.booking.status, 'Cancelled');
    assert.ok(!(await api('GET', `/api/buses/bus-3/seats?date=${todayPk()}&time=07:30%20AM`)).data.booked.includes('D4'));
    assert.equal((await api('PATCH', `/api/bookings/${id}/cancel`, { body: { phone: '0300-1234567' } })).status, 400);
  });

  test('admin: login needed, wrong password rejected, full booking details visible', async () => {
    assert.equal((await api('GET', '/api/admin/bookings')).status, 401);
    assert.equal((await api('POST', '/api/admin/login', { body: { email: config.adminEmail, password: 'wrong' } })).status, 401);

    const token = await adminToken();
    const stats = await api('GET', '/api/admin/stats', { token });
    assert.equal(stats.status, 200);
    assert.ok(stats.data.stats.totalRevenue > 0 && stats.data.stats.totalBookings >= 2);

    const list = (await api('GET', '/api/admin/bookings', { token })).data.bookings;
    const mine = list.find((b) => b.seats.includes('E1'));
    assert.equal(mine.passengers[0].cnic, '12345-6789012-3');
    assert.equal(mine.currentCity, 'Quetta');
    assert.ok(mine.pickup);

    const cancelled = await api('PATCH', `/api/admin/bookings/${mine.id}/cancel`, { token });
    assert.equal(cancelled.data.booking.status, 'Cancelled');
  });

  test('tampered admin token is rejected', async () => {
    const token = await adminToken();
    const sig = token.split('.')[1];
    const forged = Buffer.from(JSON.stringify({ sub: 'x', role: 'admin', exp: Date.now() + 1e6 })).toString('base64url');
    assert.equal((await api('GET', '/api/admin/me', { token: `${forged}.${sig}` })).status, 401);
  });

  test('admin panel is only reachable at the secret URL', async () => {
    assert.equal((await fetch(`${base}/${config.adminPath}/`)).status, 200);
    assert.equal((await fetch(`${base}/${config.adminPath}/`)).headers.get('x-robots-tag'), 'noindex, nofollow');
    for (const p of ['/admin/', '/admin', '/admin/index.html', '/index.html/../admin/index.html', '/%2e%2e/admin/index.html']) {
      const res = await fetch(base + p);
      assert.ok(!(res.status === 200 && (await res.text()).includes('Admin sign in')), `${p} must not expose the admin page`);
    }
  });

  test('public pages load, path traversal blocked, unknown API 404', async () => {
    assert.notEqual((await fetch(`${base}/..%2F..%2Fpackage.json`)).status, 200);
    assert.equal((await api('GET', '/api/nothing')).status, 404);
    assert.equal((await api('DELETE', '/api/buses')).status, 405);
  });

  test('contact form saves a message', async () => {
    assert.equal((await api('POST', '/api/contact', { body: { name: 'Ali', email: 'ali@example.com', message: 'Hello there' } })).status, 201);
    assert.equal((await api('POST', '/api/contact', { body: { name: 'A', email: 'bad', message: '' } })).status, 400);
  });

  test('meta: popular routes, payment accounts and payment methods', async () => {
    const { data } = await api('GET', '/api/meta');
    assert.ok(data.routes.find((r) => r.mode === 'bus' && r.from === 'Quetta' && r.to === 'Karachi' && r.fromPrice === 3000));
    assert.ok(data.routes.find((r) => r.mode === 'car' && r.from === 'Quetta' && r.to === 'Lahore'));
    assert.deepEqual(data.paymentMethods.bus, ['easypaisa', 'bank']);
    assert.ok(data.paymentMethods.car.includes('cash') && !data.paymentMethods.bus.includes('cash'));
    assert.ok('phone' in data.support && 'whatsapp' in data.support && 'email' in data.support);
    assert.ok(data.payment.easypaisa && data.payment.bankAccount && data.payment.bankName);
  });

  test('payment: Easypaisa and Bank accepted; cash is only for 2D car', async () => {
    assert.equal((await api('POST', '/api/bus-bookings', { body: busBody(['F1'], { paymentMethod: 'bank' }) })).status, 201);
    const cash = await api('POST', '/api/bus-bookings', { body: busBody(['F3'], { paymentMethod: 'cash' }) });
    assert.equal(cash.status, 400);
    assert.ok(cash.data.details.paymentMethod);
    assert.equal((await api('POST', '/api/bus-bookings', { body: busBody(['F2'], { paymentMethod: 'jazzcash' }) })).status, 400);
  });

  test('health shows the database status', async () => {
    const { data } = await api('GET', '/api/health');
    assert.equal(data.status, 'ok');
    assert.equal(data.database.connected, true);
    assert.ok(['memory', 'mysql'].includes(data.database.driver));
  });

  test('admin: 7-day chart data and contact messages inbox', async () => {
    const token = await adminToken();
    const { stats } = (await api('GET', '/api/admin/stats', { token })).data;
    assert.equal(stats.daily.length, 7);
    const last = stats.daily[6];
    assert.equal(last.date, new Date().toISOString().slice(0, 10));
    assert.ok(last.bookings > 0 && last.revenue > 0, 'today has bookings made by earlier tests');
    assert.ok(stats.bookingsToday > 0);

    const { messages } = (await api('GET', '/api/admin/messages', { token })).data;
    assert.ok(messages.some((m) => m.email === 'ali@example.com' && m.message === 'Hello there'));
    assert.equal((await api('GET', '/api/admin/messages')).status, 401);
  });

  test('public site files and robots.txt are served with EasyTravel branding and Concierge widget', async () => {
    assert.equal((await fetch(`${base}/robots.txt`)).status, 200);
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /EasyTravel/);
    assert.match(html, /id="et-ai-launcher"/);
    assert.match(html, /id="et-ai-drawer"/);
  });

  test('/api/ai/chat returns catalog-grounded assistant guidance without 500 errors', async () => {
    const chat = await api('POST', '/api/ai/chat', { body: { message: 'What are the 2D car fares for Khuzdar?' } });
    assert.equal(chat.status, 200);
    assert.equal(typeof chat.data.reply, 'string');
    assert.match(chat.data.reply, /8,500|Khuzdar/i);
    assert.equal(chat.data.fallback, true);
    assert.equal(chat.data.model, 'catalog-fallback');
    const insights = await api('GET', '/api/ai/insights');
    assert.equal(insights.status, 404);
  });

  test('portal bus & 2D car bookings default to Pending Verification, block reserved seats, and sync Admin Approve/Reject/Delete', async () => {
    const token = await adminToken();
    const date = todayPk();

    // 1. Bus booking defaults to Pending Verification even with transactionId
    const busRes = await api('POST', '/api/bookings/bus', {
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-991122',
        passengers: [{ seatId: '1A-L', name: 'Zainab Bibi', cnic: '54400-1234567-2', phone: '0300-7778899' }],
      },
    });
    assert.equal(busRes.status, 201);
    assert.equal(busRes.data.booking_status, 'Pending Verification');

    // 2. Car booking on Khuzdar Front Seat (PKR 8,500) + Sukkur Complete Car (PKR 40,000) + duplicate seat block
    const carKhuzdar = await api('POST', '/api/cars/book', {
      body: {
        carId: 'car-1',
        route: 'Quetta ⇄ Khuzdar',
        travelDate: date,
        seats: [1],
        passengerName: 'Tariq Mahmood',
        passengerCnic: '54400-7654321-1',
        passengerPhone: '0333-1122334',
        paymentMethod: 'Bank Alfalah',
        transactionId: 'BAF-445566',
      },
    });
    assert.equal(carKhuzdar.status, 201);
    assert.equal(carKhuzdar.data.totalAmount, 8500);
    assert.equal(carKhuzdar.data.status, 'Pending Verification');

    const bookedRes = await api('GET', `/api/cars/booked-seats?carId=car-1&route=Khuzdar&date=${date}`);
    assert.ok(bookedRes.data.bookedSeats.includes(1));

    const conflictCar = await api('POST', '/api/cars/book', {
      body: {
        carId: 'car-1',
        route: 'Quetta ⇄ Khuzdar',
        travelDate: date,
        seats: [1],
        passengerName: 'Other User',
        passengerCnic: '54400-1111111-1',
        passengerPhone: '0300-2223334',
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-000111',
      },
    });
    assert.equal(conflictCar.status, 409);

    const sukkurFull = await api('POST', '/api/cars/book', {
      body: {
        carId: 'car-2',
        route: 'Quetta ⇄ Sukkur',
        travelDate: date,
        isCompleteCar: true,
        seats: [1, 2, 3, 4],
        passengerName: 'Bilal Kakar',
        passengerCnic: '54400-2222222-3',
        passengerPhone: '0321-9988776',
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-889900',
      },
    });
    assert.equal(sukkurFull.status, 201);
    assert.equal(sukkurFull.data.totalAmount, 40000);

    // 3. Admin approves bus booking, rejects car booking, deletes sukkur booking
    const approved = await api('PATCH', `/api/admin/bookings/${busRes.data.bookingRef}/status`, { token, body: { status: 'Confirmed' } });
    assert.equal(approved.status, 200);
    assert.equal(approved.data.booking.status, 'Confirmed');

    const rejected = await api('PATCH', `/api/admin/bookings/${carKhuzdar.data.bookingRef}/status`, { token, body: { status: 'Rejected' } });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.booking.status, 'Rejected');

    const deleted = await api('DELETE', `/api/admin/bookings/${sukkurFull.data.bookingRef}`, { token });
    assert.equal(deleted.status, 200);

    // 4. Disabling a car in Admin hides it from customer /api/cars endpoint
    await api('PUT', '/api/admin/cars/car-3', { token, body: { available: false } });
    const publicCars = await api('GET', '/api/cars');
    assert.ok(Array.isArray(publicCars.data) && !publicCars.data.some((c) => c.car_id === 'car-3'));
    await api('PUT', '/api/admin/cars/car-3', { token, body: { available: true } });
  });

  test('POST /api/bookings/bus complete flow, validation, lock ownership, concurrency, and idempotency', async () => {
    const date = todayPk();

    // 1. Search trips & fetch seat map
    const search = await api('GET', '/api/trips/search?from=Quetta&to=Karachi');
    assert.equal(search.status, 200);
    assert.ok(Array.isArray(search.data) && search.data.some((s) => s.schedule_id === 'sch-101'));

    const seatsBefore = await api('GET', `/api/trips/sch-101/seats?date=${date}`);
    assert.equal(seatsBefore.status, 200);
    assert.ok(seatsBefore.data.seats.some((s) => s.seat_id === '2A-U' && s.seat_status === 'Available'));

    // 2. Register two customers
    const regU1 = await api('POST', '/api/auth/register', {
      body: {
        name: 'Sanaullah Tareen',
        email: `u1_${Date.now()}@example.com`,
        password: 'Password@123',
        phone: '0300-4445566',
        cnic: '54400-9988776-1',
        currentAddress: 'Quetta',
      },
    });
    const regU2 = await api('POST', '/api/auth/register', {
      body: {
        name: 'Hamza Baloch',
        email: `u2_${Date.now()}@example.com`,
        password: 'Password@123',
        phone: '0300-7776655',
        cnic: '54400-8877665-3',
        currentAddress: 'Karachi',
      },
    });
    assert.equal(regU1.status, 201);
    assert.equal(regU2.status, 201);

    // 3. User 1 locks 2A-U; User 2 cannot lock or steal 2A-U
    const lock1 = await api('POST', `/api/trips/sch-101/seats/2A-U/lock?date=${date}`, { token: regU1.data.token });
    assert.equal(lock1.status, 200);

    const lock2Attempt = await api('POST', `/api/trips/sch-101/seats/2A-U/lock?date=${date}`, { token: regU2.data.token });
    assert.equal(lock2Attempt.status, 409);

    const stealAttempt = await api('POST', '/api/bookings/bus', {
      token: regU2.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: `EP-STEAL-${Date.now()}`,
        passengers: [{ seatId: '2A-U', name: 'Hamza Baloch', cnic: '54400-8877665-3', phone: '0300-7776655' }],
      },
    });
    assert.equal(stealAttempt.status, 409);

    // 4. Input validation returns clean 400 / 404 (never 500 TypeError)
    const missingSeat = await api('POST', '/api/bookings/bus', {
      token: regU1.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        passengers: [{ name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      },
    });
    assert.equal(missingSeat.status, 400);

    const badSeat = await api('POST', '/api/bookings/bus', {
      token: regU1.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        passengers: [{ seatId: '99Z', name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      },
    });
    assert.equal(badSeat.status, 400);

    const pastDate = await api('POST', '/api/bookings/bus', {
      token: regU1.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: '2020-01-01',
        paymentMethod: 'EasyPaisa',
        passengers: [{ seatId: '4A-L', name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      },
    });
    assert.equal(pastDate.status, 400);

    const cashRejected = await api('POST', '/api/bookings/bus', {
      token: regU1.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'cash',
        passengers: [{ seatId: '4A-L', name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      },
    });
    assert.equal(cashRejected.status, 400);

    const badSched = await api('POST', '/api/bookings/bus', {
      token: regU1.data.token,
      body: {
        scheduleId: 'unknown-schedule-xyz',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-VALID-1001',
        passengers: [{ seatId: '2A-U', name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      },
    });
    assert.equal(badSched.status, 404);

    const missingTx = await api('POST', '/api/bookings/bus', {
      token: regU1.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: '',
        passengers: [{ seatId: '4A-L', name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      },
    });
    assert.equal(missingTx.status, 400);
    assert.match(missingTx.data.error, /transaction reference/i);

    // 5. User 1 submits booking with Idempotency-Key -> 201 Pending Verification, paymentVerified: false
    const idempKey = `idem-${Date.now()}`;
    const txId = `EP-FLOW-${Date.now()}`;
    const bookRes1 = await fetch(`${base}/api/bookings/bus`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regU1.data.token}`,
        'Idempotency-Key': idempKey,
      },
      body: JSON.stringify({
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: txId,
        passengers: [{ seatId: '2A-U', name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      }),
    });
    const bookData1 = await bookRes1.json();
    assert.equal(bookRes1.status, 201);
    assert.equal(bookData1.status, 'Pending Verification');
    assert.equal(bookData1.paymentVerified, false);
    assert.equal(bookData1.downloadable, false);
    assert.match(bookData1.bookingRef, /^ET-\d{6}$/);
    assert.match(bookData1.ticketNumber, /^TKT-\d{4}-\d{6}$/);

    // 6. Retry with same Idempotency-Key returns same booking cleanly (200 replay, no duplicate)
    const bookResRetry = await fetch(`${base}/api/bookings/bus`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regU1.data.token}`,
        'Idempotency-Key': idempKey,
      },
      body: JSON.stringify({
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: txId,
        passengers: [{ seatId: '2A-U', name: 'Sanaullah Tareen', cnic: '54400-9988776-1', phone: '0300-4445566' }],
      }),
    });
    const bookDataRetry = await bookResRetry.json();
    assert.equal(bookResRetry.status, 200);
    assert.equal(bookDataRetry.idempotentReplay, true);
    assert.equal(bookDataRetry.bookingRef, bookData1.bookingRef);
    assert.equal(bookDataRetry.ticketNumber, bookData1.ticketNumber);

    // 7. Reusing same transactionId for DIFFERENT seat returns 409 & does NOT reserve seat 4B-U
    const dupTx = await api('POST', '/api/bookings/bus', {
      token: regU2.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: txId,
        passengers: [{ seatId: '4B-U', name: 'Hamza Baloch', cnic: '54400-8877665-3', phone: '0300-7776655' }],
      },
    });
    assert.equal(dupTx.status, 409);

    // Failed booking above must NOT leave 4B-U reserved -> User 2 can still book 4B-U
    const bookAfterFailed = await api('POST', '/api/bookings/bus', {
      token: regU2.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'Bank Alfalah',
        transactionId: `BAF-OK-${Date.now()}`,
        passengers: [{ seatId: '4B-U', name: 'Hamza Baloch', cnic: '54400-8877665-3', phone: '0300-7776655' }],
      },
    });
    assert.equal(bookAfterFailed.status, 201);

    // 8. Duplicate seat attempt returns 409 & verify seat map + /api/bookings/mine
    const dupSeat = await api('POST', '/api/bookings/bus', {
      token: regU2.data.token,
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: `EP-DUP-${Date.now()}`,
        passengers: [{ seatId: '2A-U', name: 'Hamza Baloch', cnic: '54400-8877665-3', phone: '0300-7776655' }],
      },
    });
    assert.equal(dupSeat.status, 409);

    const mine1 = await api('GET', '/api/bookings/mine', { token: regU1.data.token });
    assert.equal(mine1.status, 200);
    assert.equal(mine1.data.filter((b) => b.booking_ref === bookData1.bookingRef).length, 1);

    const seatsAfter = await api('GET', `/api/trips/sch-101/seats?date=${date}`);
    assert.equal(seatsAfter.data.seats.find((s) => s.seat_id === '2A-U').seat_status, 'Booked');

    // 9. Simultaneous / parallel booking attempts for same seat 5C-U -> exactly 1 succeeds (201), rest fail (409)
    const concurrent = await Promise.all([1, 2, 3, 4].map((idx) => api('POST', '/api/bookings/bus', {
      body: {
        scheduleId: 'sch-101',
        travelDate: date,
        paymentMethod: 'EasyPaisa',
        transactionId: `EP-RACE-${Date.now()}-${idx}`,
        passengers: [{ seatId: '5C-U', name: `Passenger ${idx}`, cnic: `54400-111111${idx}-1`, phone: `0300-123456${idx}` }],
      },
    })));
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [201, 409, 409, 409]);
  });
  });

  describe(`${driverName} — Secure Ticket Access (Login + Phone OTP)`, () => {
    let server; let base;
    let fakeNow;
    const sentSms = [];

    before(async () => {
      fakeNow = Date.now();
      ({ server } = await createApp({
        store: make(),
        now: () => fakeNow,
        smsSender: async ({ to, otp, bookingRef }) => {
          sentSms.push({ to, otp, bookingRef });
          return { delivered: true, provider: 'test-capture', sid: `msg-${sentSms.length}` };
        },
      }));
      await new Promise((r) => server.listen(0, r));
      base = `http://127.0.0.1:${server.address().port}`;
    });
    after(() => new Promise((r) => server.close(r)));

    async function api(method, url, { body, token, ticketToken } = {}) {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (ticketToken) headers['X-Ticket-Access-Token'] = ticketToken;
      const res = await fetch(base + url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text().catch(() => '');
      return { status: res.status, data };
    }

    const adminToken = async () => (await api('POST', '/api/admin/login', { body: { email: config.adminEmail, password: config.adminPassword } })).data.token;

    test('covers all 8 security scenarios: login ownership, invalid login, OTP, expiry, single-use, IDOR, unpaid lock, and admin phone update + audit logs', async () => {
      const adm = await adminToken();
      const date = todayPk();

      // Register two separate customers
      const emailA = `custA_${Date.now()}@example.com`;
      const emailB = `custB_${Date.now()}@example.com`;
      const regA = await api('POST', '/api/auth/register', {
        body: { name: 'Ayesha Khan', email: emailA, password: 'Password@123', phone: '0301-5551111', cnic: '54400-1112223-4', currentAddress: 'Quetta' },
      });
      const regB = await api('POST', '/api/auth/register', {
        body: { name: 'Bilal Ahmed', email: emailB, password: 'Password@123', phone: '0302-5552222', cnic: '54400-3334445-6', currentAddress: 'Karachi' },
      });
      assert.equal(regA.status, 201);
      assert.equal(regB.status, 201);
      const tokenA = regA.data.token;
      const tokenB = regB.data.token;

      // Scenario 2: Incorrect login fails and cannot access protected tickets
      const badLogin = await api('POST', '/api/auth/login', { body: { email: emailA, password: 'WrongPassword!' } });
      assert.equal(badLogin.status, 401);

      // Customer A creates a booking (Pending Verification by default)
      const bookA = await api('POST', '/api/bookings/bus', {
        token: tokenA,
        body: {
          scheduleId: 'sch-101',
          travelDate: date,
          paymentMethod: 'EasyPaisa',
          transactionId: 'EP-SEC-101',
          passengers: [{ seatId: '2A-L', name: 'Ayesha Khan', cnic: '54400-1112223-4', phone: '0301-5551111', email: emailA }],
        },
      });
      assert.equal(bookA.status, 201);
      const refA = bookA.data.bookingRef;

      // Customer B creates another booking
      const bookB = await api('POST', '/api/bookings/bus', {
        token: tokenB,
        body: {
          scheduleId: 'sch-101',
          travelDate: date,
          paymentMethod: 'Bank Alfalah',
          transactionId: 'BAF-SEC-202',
          passengers: [{ seatId: '3A-L', name: 'Bilal Ahmed', cnic: '54400-3334445-6', phone: '0302-5552222', email: emailB }],
        },
      });
      assert.equal(bookB.status, 201);
      const refB = bookB.data.bookingRef;

      // Public reference lookup NEVER leaks PII or allows downloads
      const pubRef = await api('GET', `/api/tickets/reference?ref=${refA}`);
      assert.equal(pubRef.status, 200);
      assert.equal(pubRef.data.booking.bookingRef, refA);
      assert.equal(pubRef.data.booking.passengers, undefined);
      assert.equal(JSON.stringify(pubRef.data).includes('Ayesha Khan'), false);
      assert.equal(JSON.stringify(pubRef.data).includes('54400-1112223-4'), false);
      assert.equal(JSON.stringify(pubRef.data).includes('0301-5551111'), false);

      const pubFind = await api('GET', `/api/bookings/find?reference=${refA}`);
      assert.equal(pubFind.status, 200);
      assert.equal(JSON.stringify(pubFind.data).includes('54400-1112223-4'), false);

      // Unauthenticated request to view/download ticket is blocked
      assert.equal((await api('GET', `/api/tickets/${refA}`)).status, 401);
      assert.equal((await api('GET', `/api/tickets/${refA}/download`)).status, 401);

      // Scenario 1 & 7: Customer A can view own Pending booking via Login, CANNOT download unpaid/unverified ticket
      const mineA = await api('GET', '/api/bookings/mine', { token: tokenA });
      assert.equal(mineA.status, 200);
      assert.ok(mineA.data.some((b) => (b.booking_ref || b.id) === refA));
      assert.ok(!mineA.data.some((b) => (b.booking_ref || b.id) === refB), 'Customer A must only see own tickets');

      const viewPendingA = await api('GET', `/api/tickets/${refA}`, { token: tokenA });
      assert.equal(viewPendingA.status, 200);
      assert.equal(viewPendingA.data.downloadable, false);

      const dlPendingA = await api('GET', `/api/tickets/${refA}/download`, { token: tokenA });
      assert.equal(dlPendingA.status, 403, 'Pending Verification booking cannot be downloaded');

      // Scenario 6 (IDOR): Customer B cannot view or download Customer A's ticket
      assert.equal((await api('GET', `/api/tickets/${refA}`, { token: tokenB })).status, 403);
      assert.equal((await api('GET', `/api/tickets/${refA}/download`, { token: tokenB })).status, 403);

      // Scenario 8a: Admin approves Customer A's booking -> Customer A can download verified ticket
      const confirmA = await api('PATCH', `/api/admin/bookings/${refA}/status`, { token: adm, body: { status: 'Confirmed' } });
      assert.equal(confirmA.status, 200);
      const dlConfirmedA = await api('GET', `/api/tickets/${refA}/download`, { token: tokenA });
      assert.equal(dlConfirmedA.status, 200);
      assert.match(dlConfirmedA.data, /CONFIRMED &amp; PAYMENT VERIFIED/);
      assert.match(dlConfirmedA.data, new RegExp(refA));

      // Customer B STILL blocked by IDOR even after booking A is confirmed
      assert.equal((await api('GET', `/api/tickets/${refA}/download`, { token: tokenB })).status, 403);

      // Anti-enumeration: Wrong phone for refA returns identical 404 as non-existent booking
      const wrongPhoneOtp = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refA, phone: '0399-0000000' } });
      const missingRefOtp = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: 'ET-000000', phone: '0301-5551111' } });
      assert.equal(wrongPhoneOtp.status, 404);
      assert.equal(missingRefOtp.status, 404);
      assert.equal(wrongPhoneOtp.data.error, missingRefOtp.data.error);

      // Scenario 3: Correct phone OTP grants access to that specific ticket
      const otpReq1 = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refA, phone: '+92 301 5551111' } });
      assert.equal(otpReq1.status, 200);
      assert.equal(otpReq1.data.otp, undefined, 'OTP must never be leaked in API response');
      assert.equal(sentSms.length, 1);
      const firstOtp = sentSms[sentSms.length - 1].otp;

      // Resend cooldown enforced (< 60s)
      const tooSoon = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refA, phone: '0301-5551111' } });
      assert.equal(tooSoon.status, 429);

      const otpVerify1 = await api('POST', '/api/tickets/otp/verify', { body: { bookingRef: refA, phone: '0301-5551111', otp: firstOtp } });
      assert.equal(otpVerify1.status, 200);
      assert.ok(otpVerify1.data.accessToken);
      const otpTokenA = otpVerify1.data.accessToken;

      // OTP token unlocks refA ticket & download, but CANNOT access refB (IDOR guard)
      const otpViewA = await api('GET', `/api/tickets/${refA}`, { ticketToken: otpTokenA });
      assert.equal(otpViewA.status, 200);
      const otpDlA = await api('GET', `/api/tickets/${refA}/download`, { ticketToken: otpTokenA });
      assert.equal(otpDlA.status, 200);
      assert.equal((await api('GET', `/api/tickets/${refB}`, { ticketToken: otpTokenA })).status, 403);
      assert.equal((await api('GET', `/api/tickets/${refB}/download`, { ticketToken: otpTokenA })).status, 403);

      // Scenario 5: Reused OTP must fail immediately
      const reuseAttempt = await api('POST', '/api/tickets/otp/verify', { body: { bookingRef: refA, phone: '0301-5551111', otp: firstOtp } });
      assert.equal(reuseAttempt.status, 401);

      // Scenario 4: Advance clock past 60s resend cooldown, request OTP, then advance > 5 minutes -> Expired OTP rejected
      fakeNow += 65 * 1000;
      const otpReq2 = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refA, phone: '0301-5551111' } });
      assert.equal(otpReq2.status, 200);
      const expiredOtp = sentSms[sentSms.length - 1].otp;

      fakeNow += 6 * 60 * 1000; // > 5 min TTL
      const verifyExpired = await api('POST', '/api/tickets/otp/verify', { body: { bookingRef: refA, phone: '0301-5551111', otp: expiredOtp } });
      assert.equal(verifyExpired.status, 401);
      assert.match(verifyExpired.data.error, /expired/i);

      // Attempt limit check on booking B (still Pending Verification)
      const otpReqB = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refB, phone: '0302-5552222' } });
      assert.equal(otpReqB.status, 200);
      for (let i = 0; i < 4; i++) {
        const badTry = await api('POST', '/api/tickets/otp/verify', { body: { bookingRef: refB, phone: '0302-5552222', otp: '000000' } });
        assert.equal(badTry.status, 401);
      }
      const lockedTry = await api('POST', '/api/tickets/otp/verify', { body: { bookingRef: refB, phone: '0302-5552222', otp: '000000' } });
      assert.equal(lockedTry.status, 429);

      // Even if OTP-verified on Pending booking B, download remains blocked
      fakeNow += 65 * 1000;
      const otpReqB2 = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refB, phone: '0302-5552222' } });
      assert.equal(otpReqB2.status, 200);
      const validOtpB = sentSms[sentSms.length - 1].otp;
      const verifyB = await api('POST', '/api/tickets/otp/verify', { body: { bookingRef: refB, phone: '0302-5552222', otp: validOtpB } });
      assert.equal(verifyB.status, 200);
      assert.equal(verifyB.data.downloadable, false);
      assert.equal((await api('GET', `/api/tickets/${refB}/download`, { ticketToken: verifyB.data.accessToken })).status, 403);

      // Scenario 8b: Admin updates passenger phone on booking B, invalidating old phone & allowing new phone OTP
      fakeNow += 65 * 1000;
      const updPhone = await api('PATCH', `/api/admin/bookings/${refB}/phone`, {
        token: adm,
        body: { phone: '0345-8889990', reason: 'Counter CNIC verification update' },
      });
      assert.equal(updPhone.status, 200);
      assert.equal((await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refB, phone: '0302-5552222' } })).status, 404);
      const newPhoneOtp = await api('POST', '/api/tickets/otp/request', { body: { bookingRef: refB, phone: '0345-8889990' } });
      assert.equal(newPhoneOtp.status, 200);

      // Scenario 8c: Admin audit logs capture all sensitive access, denials, OTPs, and phone changes
      const logsRes = await api('GET', '/api/admin/audit-logs?limit=100', { token: adm });
      assert.equal(logsRes.status, 200);
      const eventTypes = new Set(logsRes.data.logs.map((l) => l.eventType));
      for (const expected of [
        'PUBLIC_REFERENCE_LOOKUP',
        'OTP_REQUESTED',
        'OTP_VERIFIED',
        'OTP_REUSE_BLOCKED',
        'OTP_EXPIRED',
        'OTP_LOCKED',
        'TICKET_ACCESS_DENIED',
        'TICKET_DOWNLOAD_DENIED',
        'TICKET_DOWNLOADED',
        'ADMIN_PHONE_UPDATED',
      ]) {
        assert.ok(eventTypes.has(expected), `Audit logs missing expected event ${expected}`);
      }
    });
  });
}
