'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { phoneKey, toE164Pk, maskPhone } = require('../server/utils/phone');
const {
  generateSixDigitOtp,
  isValidOtpCode,
  isValidPkPhone,
  hashOtp,
  verifyOtpHash,
  getBookingLeadPhone,
  doesPhoneMatchBooking,
  isCustomerOwner,
  canDownloadTicket,
  sanitizePublicBookingSummary,
  renderTicketDownloadHtml,
} = require('../server/utils/ticket-security');
const { createSmsService } = require('../server/services/sms.service');

describe('Phone normalization and masking utilities', () => {
  test('phoneKey normalizes 03XX, +92, 0092, and 3XX formats equivalently', () => {
    assert.equal(phoneKey('0300-1234567'), '03001234567');
    assert.equal(phoneKey('+92 300 1234567'), '03001234567');
    assert.equal(phoneKey('00923001234567'), '03001234567');
    assert.equal(phoneKey('3001234567'), '03001234567');
  });

  test('toE164Pk produces E.164 +92 number', () => {
    assert.equal(toE164Pk('0333-1122334'), '+923331122334');
    assert.equal(toE164Pk('+923331122334'), '+923331122334');
  });

  test('maskPhone hides middle digits cleanly', () => {
    assert.equal(maskPhone('0300-1234567'), '0300-***4567');
    assert.equal(maskPhone('123'), '***');
  });
});

describe('OTP cryptography, ownership, and PII sanitization utilities', () => {
  test('generateSixDigitOtp creates valid 6-digit codes', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateSixDigitOtp();
      assert.ok(isValidOtpCode(code), `Invalid OTP: ${code}`);
    }
    assert.equal(isValidOtpCode('12345'), false);
    assert.equal(isValidOtpCode('12ab56'), false);
  });

  test('hashOtp and verifyOtpHash verify HMAC-SHA256 digests without storing plaintext', () => {
    const otp = '492817';
    const salt = 'deadbeefcafebabe';
    const secret = 'test-secret-key';
    const digest = hashOtp(otp, salt, secret);

    assert.notEqual(digest, otp);
    assert.equal(digest.length, 64);
    assert.equal(verifyOtpHash(otp, salt, digest, secret), true);
    assert.equal(verifyOtpHash('492818', salt, digest, secret), false);
    assert.equal(verifyOtpHash(otp, 'wrong-salt', digest, secret), false);
    assert.equal(verifyOtpHash(otp, salt, digest, 'wrong-secret'), false);
  });

  test('isValidPkPhone validates standard mobile formats', () => {
    assert.equal(isValidPkPhone('0300-1234567'), true);
    assert.equal(isValidPkPhone('+923363739610'), true);
    assert.equal(isValidPkPhone('abc'), false);
    assert.equal(isValidPkPhone('123'), false);
  });

  test('getBookingLeadPhone and doesPhoneMatchBooking work across formats', () => {
    const booking = {
      id: 'ET-112233',
      contactPhone: '0321-9988776',
      passengers: [{ name: 'Ali', phone: '0321-9988776' }],
    };
    assert.equal(getBookingLeadPhone(booking), '0321-9988776');
    assert.equal(doesPhoneMatchBooking(booking, '+92 321 9988776'), true);
    assert.equal(doesPhoneMatchBooking(booking, '0300-0000000'), false);
  });

  test('isCustomerOwner blocks placeholder guest emails and enforces userId/email ownership', () => {
    const guestBooking = { id: 'ET-1', email: 'guest@easytravel.pk', userId: null };
    const guestUser = { id: 'u-1', email: 'guest@easytravel.pk' };
    assert.equal(isCustomerOwner(guestBooking, guestUser), false);

    const ownedById = { id: 'ET-2', userId: 'user-A', email: 'a@example.com' };
    assert.equal(isCustomerOwner(ownedById, { id: 'user-A', email: 'a@example.com' }), true);
    assert.equal(isCustomerOwner(ownedById, { id: 'user-B', email: 'a@example.com' }), false);

    const legacyOwnedByEmail = { id: 'ET-3', userId: null, email: 'fatima@example.com' };
    assert.equal(isCustomerOwner(legacyOwnedByEmail, { id: 'u-99', email: 'Fatima@example.com' }), true);
  });

  test('canDownloadTicket enforces Confirmed/Completed AND payment verification', () => {
    assert.equal(canDownloadTicket({ status: 'Pending Verification', paymentVerified: false }), false);
    assert.equal(canDownloadTicket({ status: 'Confirmed', paymentVerified: false }), false);
    assert.equal(canDownloadTicket({ status: 'Rejected', paymentVerified: true }), false);
    assert.equal(canDownloadTicket({ status: 'Cancelled', paymentVerified: true }), false);
    assert.equal(canDownloadTicket({ status: 'Confirmed', paymentVerified: true }), true);
    assert.equal(canDownloadTicket({ status: 'Completed', payment_verified: 1 }), true);
  });

  test('sanitizePublicBookingSummary strips all passenger PII and transaction references', () => {
    const raw = {
      id: 'ET-778899',
      type: 'bus',
      status: 'Confirmed',
      paymentVerified: true,
      from: 'Quetta',
      to: 'Karachi',
      date: '2026-11-20',
      time: '07:30 AM',
      operatorName: 'Al Munir Royal Coach',
      ticketNumber: 'TKT-SECRET-999',
      transactionId: 'EP-SECRET-TX',
      passengers: [{ name: 'Secret Passenger', cnic: '54400-1234567-1', phone: '0300-1234567', email: 'secret@example.com' }],
    };
    const safe = sanitizePublicBookingSummary(raw);
    const json = JSON.stringify(safe);
    assert.equal(safe.bookingRef, 'ET-778899');
    assert.equal(safe.status, 'Confirmed');
    assert.equal(safe.requiresVerification, true);
    assert.doesNotMatch(json, /Secret Passenger|54400-1234567-1|0300-1234567|TKT-SECRET|EP-SECRET|secret@example/i);
  });

  test('renderTicketDownloadHtml escapes HTML and displays verified details', () => {
    const html = renderTicketDownloadHtml({
      id: 'ET-445566',
      ticketNumber: 'TKT-2026-44556',
      route: 'Quetta → Karachi',
      date: '2026-11-20',
      time: '07:30 AM',
      operatorName: 'Al Munir',
      seats: ['1A-L'],
      paymentMethod: 'EasyPaisa',
      amount: { total: 4500 },
      passengers: [{ name: 'Sana <script>alert(1)</script>', cnic: '54400-1234567-2', phone: '0300-7778899' }],
    });
    assert.match(html, /CONFIRMED &amp; PAYMENT VERIFIED/);
    assert.match(html, /ET-445566/);
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  });
});

describe('Real SMS Service configuration & delivery', () => {
  test('unconfigured SMS provider rejects without simulating or leaking OTP', async () => {
    const sms = createSmsService({
      otpConfig: { provider: 'none', smsApiUrl: '', twilioAccountSid: '', twilioAuthToken: '', twilioFromNumber: '' },
    });
    await assert.rejects(
      () => sms.sendOtp({ to: '0300-1234567', otp: '123456', bookingRef: 'ET-123456' }),
      (err) => err.status === 503 && !String(err.message).includes('123456')
    );
  });

  test('HTTP SMS gateway posts structured payload with bearer key to configured endpoint', async () => {
    let receivedHeaders = null;
    let receivedBody = null;
    const mockGateway = http.createServer((req, res) => {
      receivedHeaders = req.headers;
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        receivedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ messageId: 'sms-gw-987' }));
      });
    });

    await new Promise((r) => mockGateway.listen(0, '127.0.0.1', r));
    const port = mockGateway.address().port;

    try {
      const sms = createSmsService({
        otpConfig: {
          provider: 'webhook',
          smsApiUrl: `http://127.0.0.1:${port}/send`,
          smsApiKey: 'test-gw-token',
          smsSenderId: 'EasyTravel',
          ttlMinutes: 5,
        },
      });
      const result = await sms.sendOtp({ to: '0300-1234567', otp: '654321', bookingRef: 'ET-999111' });
      assert.equal(result.provider, 'webhook');
      assert.equal(result.messageId, 'sms-gw-987');
      assert.equal(receivedHeaders.authorization, 'Bearer test-gw-token');
      assert.equal(receivedBody.to, '+923001234567');
      assert.equal(receivedBody.sender, 'EasyTravel');
      assert.match(receivedBody.message, /654321/);
      assert.match(receivedBody.message, /ET-999111/);
    } finally {
      await new Promise((r) => mockGateway.close(r));
    }
  });
});
