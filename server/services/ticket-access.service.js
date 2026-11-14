'use strict';

const crypto = require('crypto');
const config = require('../config');
const { phoneKey, maskPhone } = require('../utils/phone');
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
} = require('../utils/ticket-security');
const { HttpError, badRequest, unauthorized, forbidden, notFound } = require('../utils/errors');

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const signPayload = (body) => crypto.createHmac('sha256', config.authSecret).update(body).digest('base64url');

function createTicketAccessService({ store, smsService, portalLookup = null, now = () => Date.now() }) {
  const getNowMs = () => Number(now());
  const getNowIso = () => new Date(getNowMs()).toISOString();

  async function recordAudit({
    eventType,
    actorType,
    actorId = null,
    companyId = null,
    entityType = null,
    entityId = null,
    bookingId = null,
    ipAddress = null,
    details = null,
  }) {
    if (!store || typeof store.addAuditLog !== 'function') return;
    try {
      await store.addAuditLog({
        id: `aud-${crypto.randomUUID()}`,
        eventType,
        actorType,
        actorId,
        companyId,
        entityType,
        entityId,
        bookingId,
        ipAddress,
        details,
        createdAt: getNowIso(),
      });
    } catch {
      // Never allow audit storage error to crash critical guard paths
    }
  }

  async function findBookingByRef(bookingRef) {
    const clean = String(bookingRef || '').trim().toUpperCase();
    if (!clean) return null;
    if (store && typeof store.getBooking === 'function') {
      const found = await store.getBooking(clean);
      if (found) return found;
    }
    if (typeof portalLookup === 'function') {
      const mem = portalLookup(clean);
      if (mem) return mem;
    }
    return null;
  }

  function issueTicketAccessToken({ bookingId, phoneKeyValue }) {
    const body = b64({
      typ: 'ticket_otp',
      sub: bookingId,
      bookingId,
      pk: phoneKeyValue,
      jti: crypto.randomUUID(),
      iat: getNowMs(),
      exp: getNowMs() + config.otp.accessTtlMs,
    });
    return `${body}.${signPayload(body)}`;
  }

  function verifyTicketAccessToken(token) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const expected = Buffer.from(signPayload(body));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (payload.typ !== 'ticket_otp' || !payload.bookingId || Number(payload.exp) <= getNowMs()) return null;
      return payload;
    } catch {
      return null;
    }
  }

  function extractTicketToken(ctx) {
    const headerToken = ctx.req.headers['x-ticket-access-token'];
    if (headerToken) return String(headerToken).trim();
    const auth = ctx.req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      const candidate = auth.slice(7).trim();
      const verified = verifyTicketAccessToken(candidate);
      if (verified) return candidate;
    }
    return null;
  }

  async function resolveBookingAndAuthorize({ bookingId, customerAuth, ticketToken, ip, action = 'view' }) {
    const cleanId = String(bookingId || '').trim().toUpperCase();
    const booking = await findBookingByRef(cleanId);

    // Check Method B: OTP ticket access token
    if (ticketToken) {
      const payload = verifyTicketAccessToken(ticketToken);
      if (!payload) {
        await recordAudit({
          eventType: 'TICKET_ACCESS_DENIED',
          actorType: 'guest_otp',
          bookingId: cleanId,
          ipAddress: ip,
          details: { action, reason: 'invalid_or_expired_ticket_token' },
        });
        throw unauthorized('Your OTP ticket verification session has expired or is invalid. Please verify via OTP again.');
      }
      if (!booking || payload.bookingId !== booking.id) {
        await recordAudit({
          eventType: 'TICKET_ACCESS_DENIED',
          actorType: 'guest_otp',
          actorId: payload.bookingId,
          bookingId: cleanId,
          ipAddress: ip,
          details: { action, reason: 'idor_booking_mismatch' },
        });
        throw forbidden('You are not authorized to access this booking.');
      }
      return { booking, authMethod: 'otp', actorId: payload.pk || 'otp_verified' };
    }

    // Check Method A: Authenticated EasyTravel customer account
    if (customerAuth) {
      if (!booking) throw notFound('Booking not found.');
      if (!isCustomerOwner(booking, customerAuth)) {
        await recordAudit({
          eventType: 'TICKET_ACCESS_DENIED',
          actorType: 'customer',
          actorId: customerAuth.email || customerAuth.id,
          bookingId: cleanId,
          ipAddress: ip,
          details: { action, reason: 'ownership_mismatch' },
        });
        throw forbidden('You are not authorized to access another passenger\'s booking.');
      }
      return { booking, authMethod: 'customer_login', actorId: customerAuth.email || customerAuth.id };
    }

    await recordAudit({
      eventType: 'TICKET_ACCESS_DENIED',
      actorType: 'anonymous',
      bookingId: cleanId,
      ipAddress: ip,
      details: { action, reason: 'missing_auth_and_otp' },
    });
    throw unauthorized('Authentication or phone OTP verification is required to access this ticket.');
  }

  return {
    issueTicketAccessToken,
    verifyTicketAccessToken,
    recordAudit,
    extractTicketToken,

    async lookupPublicReference(ref, { ip = null } = {}) {
      const cleanRef = String(ref || '').trim().toUpperCase();
      if (!cleanRef || cleanRef.length < 4) {
        throw badRequest('Please enter a valid booking reference number.');
      }
      const booking = await findBookingByRef(cleanRef);
      await recordAudit({
        eventType: 'PUBLIC_REFERENCE_LOOKUP',
        actorType: 'anonymous',
        bookingId: cleanRef,
        ipAddress: ip,
        details: { found: Boolean(booking) },
      });
      if (!booking) {
        throw notFound('No booking found for that reference number.');
      }
      return sanitizePublicBookingSummary(booking);
    },

    async requestOtp({ bookingRef, phone, ip = null }) {
      const cleanRef = String(bookingRef || '').trim().toUpperCase();
      if (!cleanRef) throw badRequest('Booking reference is required.');
      if (!phone || !isValidPkPhone(phone)) throw badRequest('Please enter a valid registered mobile number.');

      const pk = phoneKey(phone);
      const booking = await findBookingByRef(cleanRef);

      // Anti-enumeration: identical message & status whether booking is absent OR phone belongs to someone else.
      if (!booking || !doesPhoneMatchBooking(booking, phone)) {
        await recordAudit({
          eventType: 'OTP_REQUEST_REJECTED',
          actorType: 'anonymous',
          bookingId: cleanRef || null,
          ipAddress: ip,
          details: { reason: 'booking_or_phone_mismatch', phoneMasked: maskPhone(phone) },
        });
        throw notFound('No matching booking found for the provided reference number and mobile number.');
      }

      const currentMs = getNowMs();
      const currentIso = getNowIso();

      // Resend cooldown check
      if (store && typeof store.getLatestOtpChallenge === 'function') {
        const latest = await store.getLatestOtpChallenge(booking.id, pk);
        if (latest && (currentMs - latest.createdAtMs) < config.otp.resendCooldownMs) {
          const waitSec = Math.max(1, Math.ceil((config.otp.resendCooldownMs - (currentMs - latest.createdAtMs)) / 1000));
          throw new HttpError(429, `Please wait ${waitSec} seconds before requesting a new verification code.`, {
            retryAfterSeconds: waitSec,
          });
        }
      }

      // Per-booking hourly cap
      if (store && typeof store.countRecentOtpRequests === 'function') {
        const recent = await store.countRecentOtpRequests(booking.id, currentMs - 60 * 60 * 1000);
        if (recent >= 5) {
          await recordAudit({
            eventType: 'OTP_RATE_LIMITED',
            actorType: 'anonymous',
            bookingId: booking.id,
            ipAddress: ip,
            details: { recentCount: recent },
          });
          throw new HttpError(429, 'Too many OTP requests for this booking. Please try again later.');
        }
      }

      const otp = generateSixDigitOtp();
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = hashOtp(otp, salt, config.authSecret);
      const leadPhone = getBookingLeadPhone(booking);

      // Deliver via configured real SMS provider BEFORE saving active OTP
      await smsService.sendOtp({ to: leadPhone, otp, bookingRef: booking.id });

      if (store && typeof store.invalidateActiveOtps === 'function') {
        await store.invalidateActiveOtps(booking.id, pk, currentIso);
      }

      const challenge = {
        id: `otp-${crypto.randomUUID()}`,
        bookingId: booking.id,
        phoneKey: pk,
        otpHash,
        otpSalt: salt,
        expiresAt: currentMs + config.otp.ttlMs,
        attempts: 0,
        maxAttempts: config.otp.maxAttempts,
        usedAt: null,
        invalidatedAt: null,
        createdAtMs: currentMs,
        createdAt: currentIso,
        requestIp: ip,
      };
      if (store && typeof store.createOtpChallenge === 'function') {
        await store.createOtpChallenge(challenge);
      }

      await recordAudit({
        eventType: 'OTP_REQUESTED',
        actorType: 'anonymous',
        actorId: maskPhone(leadPhone),
        bookingId: booking.id,
        ipAddress: ip,
        details: { expiresInSeconds: Math.round(config.otp.ttlMs / 1000) },
      });

      return {
        success: true,
        message: 'A 6-digit verification code has been sent to your registered mobile number.',
        bookingRef: booking.id,
        maskedPhone: maskPhone(leadPhone),
        expiresInSeconds: Math.round(config.otp.ttlMs / 1000),
        resendAfterSeconds: Math.round(config.otp.resendCooldownMs / 1000),
      };
    },

    async verifyOtp({ bookingRef, phone, otp, ip = null }) {
      const cleanRef = String(bookingRef || '').trim().toUpperCase();
      if (!cleanRef) throw badRequest('Booking reference is required.');
      if (!phone || !isValidPkPhone(phone)) throw badRequest('Registered mobile number is required.');
      if (!isValidOtpCode(otp)) throw badRequest('Please enter a valid 6-digit OTP code.');

      const pk = phoneKey(phone);
      const booking = await findBookingByRef(cleanRef);

      if (!booking || !doesPhoneMatchBooking(booking, phone)) {
        await recordAudit({
          eventType: 'OTP_FAILED',
          actorType: 'anonymous',
          bookingId: cleanRef,
          ipAddress: ip,
          details: { reason: 'booking_or_phone_mismatch' },
        });
        throw unauthorized('Invalid booking reference, mobile number, or verification code.');
      }

      const latest = store && typeof store.getLatestOtpChallenge === 'function'
        ? await store.getLatestOtpChallenge(booking.id, pk)
        : null;

      if (!latest) {
        await recordAudit({
          eventType: 'OTP_FAILED',
          actorType: 'anonymous',
          bookingId: booking.id,
          ipAddress: ip,
          details: { reason: 'no_otp_challenge' },
        });
        throw unauthorized('No active verification code found. Please request a new OTP.');
      }

      if (latest.usedAt) {
        await recordAudit({
          eventType: 'OTP_REUSE_BLOCKED',
          actorType: 'anonymous',
          bookingId: booking.id,
          ipAddress: ip,
          details: { otpId: latest.id },
        });
        throw unauthorized('This verification code has already been used. Please request a new OTP.');
      }

      if (latest.invalidatedAt) {
        await recordAudit({
          eventType: 'OTP_FAILED',
          actorType: 'anonymous',
          bookingId: booking.id,
          ipAddress: ip,
          details: { reason: 'otp_invalidated' },
        });
        throw unauthorized('This verification code is no longer valid. Please request a new OTP.');
      }

      const currentMs = getNowMs();
      const currentIso = getNowIso();

      if (currentMs > latest.expiresAt) {
        await recordAudit({
          eventType: 'OTP_EXPIRED',
          actorType: 'anonymous',
          bookingId: booking.id,
          ipAddress: ip,
          details: { otpId: latest.id },
        });
        throw unauthorized('Verification code has expired. Please request a new OTP.');
      }

      if (latest.attempts >= latest.maxAttempts) {
        await recordAudit({
          eventType: 'OTP_LOCKED',
          actorType: 'anonymous',
          bookingId: booking.id,
          ipAddress: ip,
          details: { otpId: latest.id },
        });
        throw new HttpError(429, 'Maximum verification attempts exceeded. Please request a new verification code.');
      }

      const isMatch = verifyOtpHash(otp, latest.otpSalt, latest.otpHash, config.authSecret);
      if (!isMatch) {
        const nextAttempts = latest.attempts + 1;
        const limitHit = nextAttempts >= latest.maxAttempts;
        if (store && typeof store.incrementOtpAttempts === 'function') {
          await store.incrementOtpAttempts(latest.id, { invalidate: limitHit, whenIso: currentIso });
        }
        await recordAudit({
          eventType: limitHit ? 'OTP_LOCKED' : 'OTP_FAILED',
          actorType: 'anonymous',
          bookingId: booking.id,
          ipAddress: ip,
          details: { attempts: nextAttempts, maxAttempts: latest.maxAttempts },
        });
        if (limitHit) {
          throw new HttpError(429, 'Maximum verification attempts exceeded. Please request a new verification code.');
        }
        throw unauthorized('Invalid verification code.');
      }

      const consumed = store && typeof store.consumeOtpChallenge === 'function'
        ? await store.consumeOtpChallenge(latest.id, currentIso)
        : false;
      if (!consumed) {
        await recordAudit({
          eventType: 'OTP_REUSE_BLOCKED',
          actorType: 'anonymous',
          bookingId: booking.id,
          ipAddress: ip,
          details: { otpId: latest.id, reason: 'concurrent_consume_failed' },
        });
        throw unauthorized('This verification code has already been used. Please request a new OTP.');
      }

      const accessToken = issueTicketAccessToken({ bookingId: booking.id, phoneKeyValue: pk });
      await recordAudit({
        eventType: 'OTP_VERIFIED',
        actorType: 'guest_otp',
        actorId: maskPhone(getBookingLeadPhone(booking)),
        bookingId: booking.id,
        ipAddress: ip,
        details: { otpId: latest.id },
      });

      return {
        success: true,
        accessToken,
        expiresInSeconds: Math.round(config.otp.accessTtlMs / 1000),
        downloadable: canDownloadTicket(booking),
        booking: {
          ...booking,
          downloadable: canDownloadTicket(booking),
        },
      };
    },

    async getAuthorizedTicket({ bookingId, customerAuth, ticketToken, ip = null }) {
      const { booking, authMethod, actorId } = await resolveBookingAndAuthorize({
        bookingId,
        customerAuth,
        ticketToken,
        ip,
        action: 'view',
      });
      await recordAudit({
        eventType: 'TICKET_VIEWED',
        actorType: authMethod === 'otp' ? 'guest_otp' : 'customer',
        actorId,
        bookingId: booking.id,
        ipAddress: ip,
        details: { authMethod, status: booking.status },
      });
      return {
        booking: {
          ...booking,
          downloadable: canDownloadTicket(booking),
        },
        downloadable: canDownloadTicket(booking),
      };
    },

    async downloadAuthorizedTicket({ bookingId, customerAuth, ticketToken, ip = null }) {
      const { booking, authMethod, actorId } = await resolveBookingAndAuthorize({
        bookingId,
        customerAuth,
        ticketToken,
        ip,
        action: 'download',
      });

      if (!canDownloadTicket(booking)) {
        await recordAudit({
          eventType: 'TICKET_DOWNLOAD_DENIED',
          actorType: authMethod === 'otp' ? 'guest_otp' : 'customer',
          actorId,
          bookingId: booking.id,
          ipAddress: ip,
          details: { status: booking.status, paymentVerified: booking.paymentVerified },
        });
        throw forbidden('Ticket download is only permitted for confirmed and payment-verified bookings.');
      }

      await recordAudit({
        eventType: 'TICKET_DOWNLOADED',
        actorType: authMethod === 'otp' ? 'guest_otp' : 'customer',
        actorId,
        bookingId: booking.id,
        ipAddress: ip,
        details: { authMethod },
      });

      return {
        booking,
        html: renderTicketDownloadHtml(booking),
        filename: `EasyTravel-Ticket-${booking.id}.html`,
      };
    },

    async adminUpdateBookingPhone({ bookingId, phone, passengerIndex = 0, reason = '', admin, ip = null }) {
      const cleanId = String(bookingId || '').trim().toUpperCase();
      if (!phone || !isValidPkPhone(phone)) {
        throw badRequest('Please enter a valid Pakistani mobile number (e.g. 0300-1234567).');
      }
      const existing = await findBookingByRef(cleanId);
      if (!existing) throw notFound('Booking not found.');

      const oldPhone = getBookingLeadPhone(existing);
      const updated = store && typeof store.updateBookingPhone === 'function'
        ? await store.updateBookingPhone(cleanId, { phone: phone.trim(), passengerIndex })
        : null;
      if (!updated) throw notFound('Booking not found.');

      // Immediately invalidate any previously issued OTPs when phone changes
      if (store && typeof store.invalidateActiveOtps === 'function') {
        await store.invalidateActiveOtps(cleanId, null, getNowIso());
      }

      await recordAudit({
        eventType: 'ADMIN_PHONE_UPDATED',
        actorType: 'admin',
        actorId: admin ? admin.email : 'admin',
        bookingId: cleanId,
        ipAddress: ip,
        details: {
          passengerIndex,
          oldPhoneMasked: maskPhone(oldPhone),
          newPhoneMasked: maskPhone(phone),
          reason: String(reason || 'Admin phone verification update').slice(0, 140),
        },
      });

      return updated;
    },

    async listAuditLogs(limit = 200) {
      if (!store || typeof store.listAuditLogs !== 'function') return [];
      return store.listAuditLogs(limit);
    },
  };
}

module.exports = { createTicketAccessService };
