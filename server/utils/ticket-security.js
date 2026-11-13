'use strict';

const crypto = require('crypto');
const { phoneKey } = require('./phone');

const PLACEHOLDER_GUEST_EMAILS = new Set(['guest@easytravel.pk', 'guest@easetraveling.pk']);
const PHONE_PATTERN = /^(?:\+?92|0092|0)?3\d{2}[- ]?\d{7}$/;

function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function isValidOtpCode(code) {
  return /^\d{6}$/.test(String(code || '').trim());
}

function isValidPkPhone(value) {
  const key = phoneKey(value);
  return PHONE_PATTERN.test(String(value || '').trim()) || (key.length >= 10 && key.length <= 13);
}

function hashOtp(otpCode, salt, secret) {
  if (!secret) throw new Error('AUTH_SECRET is required for OTP hashing');
  return crypto
    .createHmac('sha256', String(secret))
    .update(`${String(salt)}:${String(otpCode).trim()}`)
    .digest('hex');
}

function verifyOtpHash(otpCode, salt, expectedHash, secret) {
  if (!otpCode || !salt || !expectedHash || !secret) return false;
  const candidateHex = hashOtp(otpCode, salt, secret);
  const candidate = Buffer.from(candidateHex, 'hex');
  const expected = Buffer.from(String(expectedHash), 'hex');
  if (candidate.length === 0 || candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function getBookingLeadPhone(booking) {
  if (!booking) return '';
  const lead = Array.isArray(booking.passengers) && booking.passengers[0] ? booking.passengers[0].phone : '';
  return String(booking.contactPhone || booking.contact_phone || lead || '').trim();
}

function doesPhoneMatchBooking(booking, inputPhone) {
  const target = phoneKey(getBookingLeadPhone(booking));
  const candidate = phoneKey(inputPhone);
  if (!target || !candidate) return false;
  return target === candidate;
}

function isCustomerOwner(booking, authUser) {
  if (!booking || !authUser) return false;
  const bookingUserId = booking.userId || booking.user_id || null;
  if (bookingUserId) {
    return Boolean(authUser.id && bookingUserId === authUser.id);
  }
  const bookingEmail = String(booking.email || booking.user_email || '').trim().toLowerCase();
  if (!bookingEmail || PLACEHOLDER_GUEST_EMAILS.has(bookingEmail)) return false;
  const userEmail = String(authUser.email || '').trim().toLowerCase();
  return Boolean(userEmail && bookingEmail === userEmail);
}

function canDownloadTicket(booking) {
  if (!booking) return false;
  const status = String(booking.status || booking.booking_status || booking.ticket_status || '').trim();
  if (status !== 'Confirmed' && status !== 'Completed') return false;
  if (booking.paymentVerified === false || booking.payment_verified === false || booking.payment_verified === 0) {
    return false;
  }
  return true;
}

/**
 * Strips all PII (names, CNICs, phones, emails, ticket numbers, payment refs, pickup GPS)
 * so public booking-reference lookup can never leak passenger data.
 */
function sanitizePublicBookingSummary(booking) {
  if (!booking) return null;
  const status = booking.status || booking.booking_status || booking.ticket_status || 'Pending Verification';
  return {
    bookingRef: booking.booking_ref || booking.id,
    type: booking.booking_type || booking.type || 'bus',
    status,
    from: booking.from || booking.from_city || '',
    to: booking.to || booking.to_city || '',
    route: booking.route || `${booking.from || booking.from_city || ''} → ${booking.to || booking.to_city || ''}`,
    travelDate: booking.date || booking.travel_date || '',
    departureTime: booking.time || booking.departure_time || '',
    operatorName: booking.operatorName || booking.carModel || 'EasyTravel',
    requiresVerification: true,
    downloadable: canDownloadTicket(booking),
  };
}

function escapeHtmlServer(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function renderTicketDownloadHtml(booking) {
  const ref = escapeHtmlServer(booking.booking_ref || booking.id);
  const ticketNo = escapeHtmlServer(booking.ticketNumber || booking.ticket_number || ref);
  const route = escapeHtmlServer(booking.route || `${booking.from || ''} → ${booking.to || ''}`);
  const travelDate = escapeHtmlServer(booking.date || booking.travel_date || '-');
  const depTime = escapeHtmlServer(booking.time || booking.departure_time || '-');
  const operator = escapeHtmlServer(booking.operatorName || booking.carModel || 'EasyTravel');
  const cls = escapeHtmlServer(booking.classLabel || booking.type || 'Standard');
  const payMethod = escapeHtmlServer(booking.paymentMethod || booking.payment_method || '-');
  const total = Number((booking.amount && booking.amount.total) || booking.total_amount || 0).toLocaleString();
  const seats = escapeHtmlServer((booking.seats || []).join(', ') || '-');
  const passengersHtml = (booking.passengers || []).map((p, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escapeHtmlServer(p.name)}</td>
      <td>${escapeHtmlServer(p.cnic || '-')}</td>
      <td>${escapeHtmlServer(p.phone || '-')}</td>
      <td>${escapeHtmlServer((booking.seats && booking.seats[i]) || p.seatLabel || '-')}</td>
    </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>EasyTravel Verified E-Ticket · ${ref}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f3f6fb; color: #071B3A; margin: 0; padding: 24px; }
    .ticket { max-width: 720px; margin: 0 auto; background: #fff; border: 2px solid #071B3A; border-radius: 12px; overflow: hidden; }
    .head { background: #071B3A; color: #fff; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; border-bottom: 4px solid #D6A638; }
    .brand { font-size: 22px; font-weight: 800; color: #D6A638; }
    .badge { display: inline-block; background: #10b981; color: #fff; font-weight: 700; font-size: 12px; padding: 4px 10px; border-radius: 6px; }
    .body { padding: 24px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-bottom: 20px; }
    .cell { background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0; }
    .label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; }
    .val { font-size: 15px; font-weight: 700; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; color: #071B3A; }
    .foot { margin-top: 18px; font-size: 12px; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 12px; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="ticket">
    <div class="head">
      <div>
        <div class="brand">EasyTravel · Official Verified E-Ticket</div>
        <div style="font-size:12px;opacity:.85;">Travel Easy. Reach Anywhere.</div>
      </div>
      <div style="text-align:right;">
        <span class="badge">CONFIRMED &amp; PAYMENT VERIFIED</span>
        <div style="font-family:monospace;font-size:13px;margin-top:4px;">${ticketNo}</div>
      </div>
    </div>
    <div class="body">
      <div class="grid">
        <div class="cell"><div class="label">Booking Reference</div><div class="val">${ref}</div></div>
        <div class="cell"><div class="label">Operator / Vehicle</div><div class="val">${operator} (${cls})</div></div>
        <div class="cell"><div class="label">Route</div><div class="val">${route}</div></div>
        <div class="cell"><div class="label">Travel Date &amp; Departure</div><div class="val">${travelDate} · ${depTime}</div></div>
        <div class="cell"><div class="label">Reserved Seats</div><div class="val">${seats}</div></div>
        <div class="cell"><div class="label">Total Paid (${payMethod})</div><div class="val">PKR ${total}</div></div>
      </div>
      <div class="label">Verified Passengers</div>
      <table>
        <thead><tr><th>#</th><th>Full Name</th><th>CNIC</th><th>Mobile</th><th>Seat</th></tr></thead>
        <tbody>${passengersHtml}</tbody>
      </table>
      <div class="foot">
        <span>Verify at terminal 30 minutes prior to departure with original CNIC.</span>
        <span>Issued ${escapeHtmlServer(new Date().toISOString().slice(0, 10))}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

module.exports = {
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
};
