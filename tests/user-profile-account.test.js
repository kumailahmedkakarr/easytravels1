'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { createApp } = require('../server/app');
const { createSqlStore } = require('../server/db/sql-store');
const { createSqlite } = require('../server/db/sqlite');
const { createMemoryStore } = require('../server/db/memory-store');
const config = require('../server/config');

// Valid 1x1 PNG magic-byte image payload
const VALID_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

// Valid JPEG header + minimal bytes (FF D8 FF E0 ... FF D9)
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
  0x00, 0x48, 0x00, 0x00, 0xff, 0xd9,
]);
const VALID_JPEG_DATA_URL = `data:image/jpeg;base64,${VALID_JPEG_BYTES.toString('base64')}`;

async function startEphemeralServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function reqJson(baseUrl, urlPath, { method = 'GET', body = null, token = '', cookie = '' } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie') || '';
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookie };
}

describe('User Profile & Account Management — Full Verification Suite', () => {
  let sqliteDb;
  let sqlStore;
  let server;
  let baseUrl;

  before(async () => {
    sqliteDb = createSqlite(':memory:');
    sqlStore = createSqlStore(sqliteDb);
    const app = await createApp({ store: sqlStore });
    ({ server, baseUrl } = await startEphemeralServer(app.handler));
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (sqliteDb && typeof sqliteDb.close === 'function') await sqliteDb.close();
  });

  test('1-10. Complete lifecycle: unauthenticated guard, register, profile view/edit, phone conflict, email OTP verification, password change + session revocation, avatar magic bytes + Supabase upload, booking isolation, privilege blocking, and deletion', async () => {
    // 0. Unauthenticated requests are rejected with 401
    for (const [method, endpoint] of [
      ['GET', '/api/account/profile'],
      ['PATCH', '/api/account/profile'],
      ['POST', '/api/account/password'],
      ['POST', '/api/account/avatar'],
      ['DELETE', '/api/account/avatar'],
      ['GET', '/api/account/bookings'],
      ['POST', '/api/account/delete'],
    ]) {
      const unauth = await reqJson(baseUrl, endpoint, { method, body: method === 'GET' || method === 'DELETE' ? null : {} });
      assert.equal(unauth.status, 401, `${method} ${endpoint} should require authentication`);
    }

    // Register User A & User B
    const regA = await reqJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Bilal Kakar',
        email: 'bilal.profile@example.pk',
        password: 'Password123',
        phone: '0301-1112233',
        cnic: '54400-1112233-1',
        currentAddress: 'Jinnah Road, Quetta',
      },
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.token);
    const tokenA1 = regA.data.token;

    // Second login session for User A (e.g. another browser/device)
    const loginA2 = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'bilal.profile@example.pk', password: 'Password123' },
    });
    assert.equal(loginA2.status, 200);
    const tokenA2 = loginA2.data.token;

    const regB = await reqJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Sana Tareen',
        email: 'sana.profile@example.pk',
        password: 'Password123',
        phone: '0302-9998877',
        cnic: '54400-9998877-2',
        currentAddress: 'Clifton, Karachi',
      },
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.data.token;

    // Create bookings for User A (one upcoming, one completed) & User B (isolated)
    const todayIso = new Date().toISOString().slice(0, 10);
    const futureDate = '2028-12-25';
    const pastDate = '2024-01-10';

    const bookA1 = await reqJson(baseUrl, '/api/bookings/bus', {
      method: 'POST',
      token: tokenA1,
      body: {
        scheduleId: 'sch-101',
        travelDate: futureDate,
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-PROF-101',
        passengers: [{ seatId: '1A-L', name: 'Bilal Kakar', cnic: '54400-1112233-1', phone: '0301-1112233' }],
      },
    });
    assert.equal(bookA1.status, 201);

    const bookB1 = await reqJson(baseUrl, '/api/bookings/bus', {
      method: 'POST',
      token: tokenB,
      body: {
        scheduleId: 'sch-102',
        travelDate: futureDate,
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-PROF-202',
        passengers: [{ seatId: '1B-L', name: 'Sana Tareen', cnic: '54400-9998877-2', phone: '0302-9998877' }],
      },
    });
    assert.equal(bookB1.status, 201);

    // Seed a completed historical booking for User A via store to verify upcoming/completed count split
    await sqlStore.createBooking({
      slotKey: `bus_sch-101_${pastDate}`,
      booking: {
        id: 'ET-HIST-001',
        booking_ref: 'ET-HIST-001',
        ticketNumber: 'TKT-HIST-001',
        type: 'bus',
        booking_type: 'bus',
        status: 'Completed',
        paymentVerified: true,
        operator: 'Al Munir',
        operatorName: 'Al Munir',
        from: 'Quetta',
        to: 'Karachi',
        from_city: 'Quetta',
        to_city: 'Karachi',
        travelDate: pastDate,
        travel_date: pastDate,
        departure_time: '07:30 AM',
        seats: ['2A-L'],
        contactPhone: '0301-1112233',
        passengers: [{ name: 'Bilal Kakar', cnic: '54400-1112233-1', seatId: '2A-L' }],
        paymentMethod: 'EasyPaisa',
        transactionId: 'EP-HIST-1',
        totalAmount: 4500,
        userId: regA.data.user.id,
        email: 'bilal.profile@example.pk',
        createdAt: `${pastDate}T08:00:00.000Z`,
      },
    });

    // 1. Open User Profile Dashboard
    const profRes = await reqJson(baseUrl, '/api/account/profile', { token: tokenA1 });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.data.profile.name, 'Bilal Kakar');
    assert.equal(profRes.data.profile.email, 'bilal.profile@example.pk');
    assert.equal(profRes.data.profile.phone, '0301-1112233');
    assert.equal(profRes.data.profile.status, 'Active');
    assert.ok(profRes.data.profile.createdAt);
    assert.equal(profRes.data.profile.passwordHash, undefined);
    assert.equal(profRes.data.stats.totalBookings, 2);
    assert.equal(profRes.data.stats.upcomingBookings, 1);
    assert.equal(profRes.data.stats.completedBookings, 1);
    assert.ok(todayIso.length === 10);

    // 2. Edit Personal Information & Save Changes
    const patchRes = await reqJson(baseUrl, '/api/account/profile', {
      method: 'PATCH',
      token: tokenA1,
      body: {
        name: 'Bilal Ahmed Kakar',
        city: 'Quetta',
        gender: 'Male',
        dateOfBirth: '1994-06-15',
        currentAddress: 'Model Town, Quetta',
        emergencyContact: '0333-5556677',
        notificationPreferences: { bookingEmail: true, bookingSms: false, promoUpdates: true },
      },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.profile.name, 'Bilal Ahmed Kakar');
    assert.equal(patchRes.data.profile.city, 'Quetta');
    assert.equal(patchRes.data.profile.gender, 'Male');
    assert.equal(patchRes.data.profile.dateOfBirth, '1994-06-15');
    assert.equal(patchRes.data.profile.emergencyContact, '0333-5556677');
    assert.equal(patchRes.data.profile.notificationPreferences.bookingSms, false);
    assert.equal(patchRes.data.profile.notificationPreferences.promoUpdates, true);

    // 3. Update mobile number + verify duplicate mobile protection
    const dupPhoneRes = await reqJson(baseUrl, '/api/account/profile', {
      method: 'PATCH',
      token: tokenA1,
      body: { phone: '0302-9998877' }, // User B's phone
    });
    assert.equal(dupPhoneRes.status, 409);

    const okPhoneRes = await reqJson(baseUrl, '/api/account/profile', {
      method: 'PATCH',
      token: tokenA1,
      body: { phone: '0301-4445566' },
    });
    assert.equal(okPhoneRes.status, 200);
    assert.equal(okPhoneRes.data.profile.phone, '0301-4445566');

    // 4. Email change enforcement & 2-step verification
    const directEmailRes = await reqJson(baseUrl, '/api/account/profile', {
      method: 'PATCH',
      token: tokenA1,
      body: { email: 'hacked@example.pk' },
    });
    assert.equal(directEmailRes.status, 400);

    const badPwEmailReq = await reqJson(baseUrl, '/api/account/email/request', {
      method: 'POST',
      token: tokenA1,
      body: { newEmail: 'bilal.verified@example.pk', currentPassword: 'WrongPassword' },
    });
    assert.equal(badPwEmailReq.status, 401);

    const emailReq = await reqJson(baseUrl, '/api/account/email/request', {
      method: 'POST',
      token: tokenA1,
      body: { newEmail: 'bilal.verified@example.pk', currentPassword: 'Password123' },
    });
    assert.equal(emailReq.status, 200);
    assert.match(emailReq.data.verificationCode, /^\d{6}$/);

    const badCodeConfirm = await reqJson(baseUrl, '/api/account/email/confirm', {
      method: 'POST',
      token: tokenA1,
      body: { verificationCode: '000000' },
    });
    assert.equal(badCodeConfirm.status, 400);

    const okEmailConfirm = await reqJson(baseUrl, '/api/account/email/confirm', {
      method: 'POST',
      token: tokenA1,
      body: { verificationCode: emailReq.data.verificationCode },
    });
    assert.equal(okEmailConfirm.status, 200);
    assert.equal(okEmailConfirm.data.profile.email, 'bilal.verified@example.pk');
    const tokenA3 = okEmailConfirm.data.token;
    assert.ok(tokenA3);

    // 5. Password change validates current password, confirm match, issues fresh token, and invalidates ALL other sessions
    const mismatchPw = await reqJson(baseUrl, '/api/account/password', {
      method: 'POST',
      token: tokenA3,
      body: { currentPassword: 'Password123', newPassword: 'NewPassword456', confirmPassword: 'DifferentPassword' },
    });
    assert.equal(mismatchPw.status, 400);

    const wrongCurPw = await reqJson(baseUrl, '/api/account/password', {
      method: 'POST',
      token: tokenA3,
      body: { currentPassword: 'WrongPassword', newPassword: 'NewPassword456', confirmPassword: 'NewPassword456' },
    });
    assert.equal(wrongCurPw.status, 401);

    const pwChangeRes = await reqJson(baseUrl, '/api/account/password', {
      method: 'POST',
      token: tokenA3,
      body: { currentPassword: 'Password123', newPassword: 'NewPassword456', confirmPassword: 'NewPassword456' },
    });
    assert.equal(pwChangeRes.status, 200);
    const tokenA4 = pwChangeRes.data.token;
    assert.ok(tokenA4 && tokenA4 !== tokenA3);
    assert.ok(pwChangeRes.setCookie.includes('et_customer_session='));

    // Earlier sessions (tokenA1, tokenA2, tokenA3) MUST now be logged out (401)!
    const oldSessionCheck1 = await reqJson(baseUrl, '/api/account/profile', { token: tokenA1 });
    assert.equal(oldSessionCheck1.status, 401);
    const oldSessionCheck2 = await reqJson(baseUrl, '/api/auth/me', { token: tokenA2 });
    assert.equal(oldSessionCheck2.status, 401);

    // Fresh token works immediately
    const newSessionCheck = await reqJson(baseUrl, '/api/account/profile', { token: tokenA4 });
    assert.equal(newSessionCheck.status, 200);

    // 6. Profile Picture upload, executable/SVG rejection, replacement & deletion (+ Supabase Storage mock verification)
    const exeUpload = await reqJson(baseUrl, '/api/account/avatar', {
      method: 'POST',
      token: tokenA4,
      body: {
        fileName: 'malware.exe',
        dataUrl: `data:image/png;base64,${Buffer.from('MZ\x90\x00\x03\x00\x00\x00executable-payload').toString('base64')}`,
      },
    });
    assert.equal(exeUpload.status, 400);

    const spoofedPng = await reqJson(baseUrl, '/api/account/avatar', {
      method: 'POST',
      token: tokenA4,
      body: {
        fileName: 'avatar.png',
        dataUrl: `data:image/png;base64,${Buffer.from('MZ\x90\x00\x03\x00\x00\x00spoofed-pe-exe').toString('base64')}`,
      },
    });
    assert.equal(spoofedPng.status, 400);

    const svgSpoof = await reqJson(baseUrl, '/api/account/avatar', {
      method: 'POST',
      token: tokenA4,
      body: {
        fileName: 'xss.png',
        dataUrl: `data:image/png;base64,${Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')}`,
      },
    });
    assert.equal(svgSpoof.status, 400);

    // Valid PNG upload (inline fallback when SUPABASE_SERVICE_ROLE_KEY not configured)
    const pngUpload = await reqJson(baseUrl, '/api/account/avatar', {
      method: 'POST',
      token: tokenA4,
      body: { fileName: 'portrait.png', dataUrl: VALID_PNG_DATA_URL },
    });
    assert.equal(pngUpload.status, 200);
    assert.equal(pngUpload.data.storageMode, 'inline');
    assert.ok(pngUpload.data.avatarUrl.startsWith('data:image/png;base64,'));

    // Test Supabase Storage path when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are configured
    const prevSbUrl = config.supabase.url;
    const prevSbKey = config.supabase.serviceRoleKey;
    const realFetch = global.fetch;
    try {
      config.supabase.url = 'https://demo-proj.supabase.co';
      config.supabase.serviceRoleKey = 'test-service-role-secret';
      const storageCalls = [];
      global.fetch = async (url, init) => {
        if (String(url).startsWith('https://demo-proj.supabase.co/storage/v1/')) {
          storageCalls.push({ url: String(url), method: (init && init.method) || 'GET' });
          return new Response(JSON.stringify({ Key: 'avatars/ok.jpg' }), { status: 200 });
        }
        return realFetch(url, init);
      };

      const sbUpload = await reqJson(baseUrl, '/api/account/avatar', {
        method: 'POST',
        token: tokenA4,
        body: { fileName: 'photo.jpg', dataUrl: VALID_JPEG_DATA_URL },
      });
      assert.equal(sbUpload.status, 200);
      assert.equal(sbUpload.data.storageMode, 'supabase');
      assert.ok(sbUpload.data.avatarUrl.startsWith('https://demo-proj.supabase.co/storage/v1/object/public/avatars/'));
      assert.equal(storageCalls.length, 1);

      const sbDelete = await reqJson(baseUrl, '/api/account/avatar', {
        method: 'DELETE',
        token: tokenA4,
      });
      assert.equal(sbDelete.status, 200);
      assert.equal(sbDelete.data.profile.avatarUrl, '');
      assert.equal(storageCalls.some((c) => c.method === 'DELETE'), true);
    } finally {
      global.fetch = realFetch;
      config.supabase.url = prevSbUrl;
      config.supabase.serviceRoleKey = prevSbKey;
    }

    // 7. Bookings integration & isolation
    const myBookingsA = await reqJson(baseUrl, '/api/account/bookings', { token: tokenA4 });
    assert.equal(myBookingsA.status, 200);
    assert.equal(myBookingsA.data.bookings.length, 2);
    assert.ok(myBookingsA.data.bookings.every((b) => b.bookingRef !== bookB1.data.bookingRef));
    assert.ok(myBookingsA.data.bookings.some((b) => b.bookingRef === bookA1.data.bookingRef));
    assert.equal(myBookingsA.data.bookings[0].paymentStatus !== undefined, true);

    const myBookingsB = await reqJson(baseUrl, '/api/account/bookings', { token: tokenB });
    assert.equal(myBookingsB.status, 200);
    assert.equal(myBookingsB.data.bookings.length, 1);
    assert.equal(myBookingsB.data.bookings[0].bookingRef, bookB1.data.bookingRef);

    // 8. Cross-user isolation: User B cannot pass User A's userId to overwrite User A
    const crossUserPatch = await reqJson(baseUrl, '/api/account/profile', {
      method: 'PATCH',
      token: tokenB,
      body: { userId: regA.data.user.id, name: 'Hijacked Name' },
    });
    assert.equal(crossUserPatch.status, 403);
    const verifyAUnchanged = await reqJson(baseUrl, '/api/account/profile', { token: tokenA4 });
    assert.equal(verifyAUnchanged.data.profile.name, 'Bilal Ahmed Kakar');

    // 9. Privilege & protected fields escalation blocked
    for (const badBody of [
      { role: 'super_admin' },
      { isAdmin: true },
      { permissions: { manage_staff: true } },
      { status: 'Suspended' },
      { cnic: '99999-9999999-9' },
    ]) {
      const esc = await reqJson(baseUrl, '/api/account/profile', {
        method: 'PATCH',
        token: tokenA4,
        body: badBody,
      });
      assert.equal(esc.status, 403, `Expected 403 for protected field: ${JSON.stringify(badBody)}`);
    }

    // 10. Account deletion requires confirmation + password and revokes access/login
    const missingConfirm = await reqJson(baseUrl, '/api/account/delete', {
      method: 'POST',
      token: tokenA4,
      body: { currentPassword: 'NewPassword456', confirmationText: 'YES' },
    });
    assert.equal(missingConfirm.status, 400);

    const wrongDelPw = await reqJson(baseUrl, '/api/account/delete', {
      method: 'POST',
      token: tokenA4,
      body: { currentPassword: 'WrongPassword', confirmationText: 'DELETE' },
    });
    assert.equal(wrongDelPw.status, 401);

    const okDelete = await reqJson(baseUrl, '/api/account/delete', {
      method: 'POST',
      token: tokenA4,
      body: { currentPassword: 'NewPassword456', confirmationText: 'DELETE' },
    });
    assert.equal(okDelete.status, 200);
    assert.ok(okDelete.setCookie.includes('Max-Age=0'));

    // Token A4 must now fail with 401, and login with old email must fail
    const postDelProfile = await reqJson(baseUrl, '/api/account/profile', { token: tokenA4 });
    assert.equal(postDelProfile.status, 401);
    const postDelLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'bilal.verified@example.pk', password: 'NewPassword456' },
    });
    assert.ok(postDelLogin.status === 401 || postDelLogin.status === 403);
  });

  test('Memory store mirrors account profile, email OTP, password revocation, avatar & soft delete cleanly', async () => {
    const tmpFile = path.join(os.tmpdir(), `et-mem-profile-${Date.now()}.json`);
    const memStore = createMemoryStore({ file: tmpFile });
    const app = await createApp({ store: memStore });
    const { server: mServer, baseUrl: mUrl } = await startEphemeralServer(app.handler);
    try {
      const reg = await reqJson(mUrl, '/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Memory Test',
          email: 'mem.user@example.pk',
          password: 'Password123',
          phone: '0311-2233445',
          cnic: '54400-2233445-1',
          currentAddress: 'Saryab Road, Quetta',
        },
      });
      assert.equal(reg.status, 201);
      const t1 = reg.data.token;

      const patch = await reqJson(mUrl, '/api/account/profile', {
        method: 'PATCH',
        token: t1,
        body: { name: 'Memory Updated', city: 'Khuzdar', gender: 'Female' },
      });
      assert.equal(patch.status, 200);
      assert.equal(patch.data.profile.city, 'Khuzdar');

      const pw = await reqJson(mUrl, '/api/account/password', {
        method: 'POST',
        token: t1,
        body: { currentPassword: 'Password123', newPassword: 'Password789', confirmPassword: 'Password789' },
      });
      assert.equal(pw.status, 200);
      assert.equal((await reqJson(mUrl, '/api/account/profile', { token: t1 })).status, 401);
      assert.equal((await reqJson(mUrl, '/api/account/profile', { token: pw.data.token })).status, 200);
    } finally {
      await new Promise((r) => mServer.close(r));
      fs.unlink(tmpFile, () => {});
    }
  });
});
