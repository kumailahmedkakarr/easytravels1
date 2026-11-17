'use strict';

const crypto = require('crypto');
const config = require('../config');
const { badRequest, forbidden } = require('../utils/errors');
const { isValidPkPhone } = require('../utils/ticket-security');
const { todayPk } = require('../utils/dates');
const logger = require('../utils/logger');

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_GENDERS = new Set(['', 'Male', 'Female', 'Other', 'Prefer not to say']);
const BLOCKED_PRIVILEGE_FIELDS = new Set([
  'role',
  'isAdmin',
  'is_admin',
  'permissions',
  'adminPermissions',
  'status',
  'accountStatus',
  'sessionVersion',
  'session_version',
  'emailVerified',
  'email_verified',
  'deletedAt',
  'deleted_at',
  'passwordHash',
  'password_hash',
]);
const DISALLOWED_FILE_EXT_RE = /\.(svg|html?|xhtml|xml|js|mjs|cjs|ts|php|py|rb|sh|bat|cmd|exe|dll|msi|app|apk|jar|jsp|asp|aspx)$/i;

function scryptHashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function validatePasswordStrength(password, label = 'New password') {
  const pw = String(password || '');
  if (pw.length < 8) {
    throw badRequest(`${label} must be at least 8 characters long.`);
  }
  if (pw.length > 128) {
    throw badRequest(`${label} cannot exceed 128 characters.`);
  }
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
    throw badRequest(`${label} must include at least one letter and one number.`);
  }
  return pw;
}

function validateEmailAddress(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || clean.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw badRequest('Please enter a valid email address.');
  }
  return clean;
}

function validateDateOfBirth(rawDob) {
  if (rawDob === undefined) return undefined;
  const clean = String(rawDob || '').trim();
  if (!clean) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw badRequest('Date of birth must be in YYYY-MM-DD format.');
  }
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    throw badRequest('Invalid calendar date for date of birth.');
  }
  const today = todayPk();
  if (clean >= today) {
    throw badRequest('Date of birth must be in the past.');
  }
  if (y < 1910) {
    throw badRequest('Please enter a valid date of birth.');
  }
  return clean;
}

function detectImageFormatFromBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;

  // Reject executable, script, SVG/HTML/XML payloads regardless of claimed extension/MIME
  const headAscii = buf.slice(0, Math.min(buf.length, 256)).toString('utf8').trimStart().toLowerCase();
  if (
    headAscii.startsWith('<svg')
    || headAscii.startsWith('<?xml')
    || headAscii.startsWith('<!doctype')
    || headAscii.startsWith('<html')
    || headAscii.startsWith('<script')
    || headAscii.startsWith('<?php')
    || headAscii.startsWith('#!')
  ) {
    return null;
  }
  // ELF executable (\x7fELF) or Windows PE executable (MZ)
  if ((buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) || (buf[0] === 0x4d && buf[1] === 0x5a)) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WEBP: RIFF....WEBP
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

function validateAndDecodeAvatarImage({ dataUrl, fileName = '' } = {}) {
  if (fileName && DISALLOWED_FILE_EXT_RE.test(String(fileName).trim())) {
    throw badRequest('Executable, script, HTML, and SVG files are not permitted. Upload a JPG, PNG, or WebP image.');
  }

  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i);
  if (!match) {
    throw badRequest('Invalid image upload. Only JPEG, PNG, and WebP images are supported.');
  }

  const claimedMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const b64Payload = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(b64Payload, 'base64');

  if (!buffer.length) {
    throw badRequest('Uploaded image is empty.');
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    throw badRequest('Profile picture exceeds the 2 MB size limit. Please choose a smaller image.');
  }

  const detected = detectImageFormatFromBytes(buffer);
  if (!detected) {
    throw badRequest('Security validation failed: file content is not a valid JPEG, PNG, or WebP image.');
  }
  if (detected.mime !== claimedMime) {
    throw badRequest(`Uploaded file signature (${detected.mime}) does not match declared image type (${claimedMime}).`);
  }

  const canonicalDataUrl = `data:${detected.mime};base64,${buffer.toString('base64')}`;
  return {
    buffer,
    mime: detected.mime,
    ext: detected.ext,
    sizeBytes: buffer.length,
    dataUrl: canonicalDataUrl,
  };
}

function isSupabaseStorageConfigured() {
  const sb = config.supabase || {};
  return Boolean(sb.url && sb.serviceRoleKey);
}

async function ensureSupabaseAvatarBucket(baseUrl, serviceKey, bucket) {
  const resp = await fetch(`${baseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify({
      id: bucket,
      name: bucket,
      public: true,
      file_size_limit: MAX_AVATAR_BYTES,
      allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
    }),
  });
  return resp.ok || resp.status === 409;
}

async function deleteAvatarFromSupabaseStorage(objectPath) {
  if (!objectPath || !isSupabaseStorageConfigured()) return false;
  const baseUrl = String(config.supabase.url).replace(/\/+$/, '');
  const serviceKey = config.supabase.serviceRoleKey;
  const bucket = config.supabase.avatarBucket || 'avatars';
  const cleanPath = String(objectPath).replace(/^\/+/, '');
  try {
    const resp = await fetch(`${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${cleanPath}`, {
      method: 'DELETE',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    });
    return resp.ok || resp.status === 404;
  } catch (err) {
    logger.warn('Supabase Storage avatar cleanup failed', { error: err && err.message });
    return false;
  }
}

async function uploadAvatarToSupabaseStorage({ userId, buffer, mime, ext, previousPath = '' }) {
  if (!isSupabaseStorageConfigured()) {
    return null;
  }
  const baseUrl = String(config.supabase.url).replace(/\/+$/, '');
  const serviceKey = config.supabase.serviceRoleKey;
  const bucket = config.supabase.avatarBucket || 'avatars';
  const safeUserId = String(userId || 'usr').replace(/[^a-zA-Z0-9_-]/g, '');
  const objectPath = `${safeUserId}/avatar-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const uploadUrl = `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;

  let resp = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Type': mime,
      'x-upsert': 'true',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: buffer,
  });

  if (resp.status === 400 || resp.status === 404) {
    const bucketCreated = await ensureSupabaseAvatarBucket(baseUrl, serviceKey, bucket).catch(() => false);
    if (bucketCreated) {
      resp = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          'Content-Type': mime,
          'x-upsert': 'true',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: buffer,
      });
    }
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    logger.warn('Supabase Storage avatar upload returned non-OK', {
      status: resp.status,
      detail: errText.slice(0, 180),
    });
    return null;
  }

  if (previousPath && previousPath !== objectPath) {
    await deleteAvatarFromSupabaseStorage(previousPath).catch(() => false);
  }

  return {
    avatarUrl: `${baseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`,
    avatarPath: objectPath,
    storageMode: 'supabase',
  };
}

function validateProfilePatch(rawBody, authUser) {
  const body = rawBody && typeof rawBody === 'object' ? rawBody : null;
  if (!body || Array.isArray(body)) {
    throw badRequest('Invalid profile update payload.');
  }

  // Block cross-user ID spoofing attempts
  const suppliedUserId = body.userId !== undefined ? body.userId : (body.user_id !== undefined ? body.user_id : undefined);
  if (suppliedUserId !== undefined && String(suppliedUserId) !== String(authUser.id)) {
    throw forbidden('You are not authorized to modify another passenger account.');
  }

  // Explicitly block privilege escalation and protected account fields
  for (const key of Object.keys(body)) {
    if (BLOCKED_PRIVILEGE_FIELDS.has(key)) {
      throw forbidden(`Protected account field "${key}" cannot be modified.`);
    }
  }

  if (body.cnic !== undefined && String(body.cnic).trim() !== String(authUser.cnic || '').trim()) {
    throw forbidden('CNIC is locked for passenger identity integrity and cannot be modified here.');
  }

  if (body.email !== undefined && String(body.email).trim().toLowerCase() !== String(authUser.email || '').trim().toLowerCase()) {
    throw badRequest('Email updates require verification. Please use the Change Email verification workflow.');
  }

  const patch = {};

  if (body.name !== undefined) {
    const cleanName = String(body.name || '').trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      throw badRequest('Full name must be between 2 and 100 characters.');
    }
    patch.name = cleanName;
  }

  if (body.phone !== undefined) {
    const cleanPhone = String(body.phone || '').trim();
    if (!cleanPhone || !isValidPkPhone(cleanPhone)) {
      throw badRequest('Please enter a valid Pakistani mobile number (e.g. 0300-1234567).');
    }
    patch.phone = cleanPhone;
  }

  if (body.currentAddress !== undefined) {
    const cleanAddress = String(body.currentAddress || '').trim();
    if (cleanAddress.length > 400) {
      throw badRequest('Address cannot exceed 400 characters.');
    }
    patch.currentAddress = cleanAddress;
  }

  if (body.city !== undefined) {
    const cleanCity = String(body.city || '').trim();
    if (cleanCity.length > 80) {
      throw badRequest('City name cannot exceed 80 characters.');
    }
    patch.city = cleanCity;
  }

  if (body.gender !== undefined) {
    const cleanGender = String(body.gender || '').trim();
    if (!ALLOWED_GENDERS.has(cleanGender)) {
      throw badRequest('Invalid gender selection.');
    }
    patch.gender = cleanGender;
  }

  if (body.dateOfBirth !== undefined) {
    patch.dateOfBirth = validateDateOfBirth(body.dateOfBirth);
  }

  if (body.emergencyContact !== undefined) {
    const cleanEmergency = String(body.emergencyContact || '').trim();
    if (cleanEmergency && !isValidPkPhone(cleanEmergency)) {
      throw badRequest('Please enter a valid Pakistani emergency contact number (e.g. 0300-1234567).');
    }
    patch.emergencyContact = cleanEmergency;
  }

  if (body.notificationPreferences !== undefined) {
    const prefs = body.notificationPreferences;
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) {
      throw badRequest('Invalid notification preferences object.');
    }
    patch.notificationPreferences = {};
    if (prefs.bookingEmail !== undefined) patch.notificationPreferences.bookingEmail = Boolean(prefs.bookingEmail);
    if (prefs.bookingSms !== undefined) patch.notificationPreferences.bookingSms = Boolean(prefs.bookingSms);
    if (prefs.promoUpdates !== undefined) patch.notificationPreferences.promoUpdates = Boolean(prefs.promoUpdates);
  }

  if (Object.keys(patch).length === 0) {
    throw badRequest('Please provide at least one editable profile field to save.');
  }

  return patch;
}

function generateEmailVerificationCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashEmailVerificationCode(userId, pendingEmail, code) {
  const payload = `${String(userId)}|${String(pendingEmail).trim().toLowerCase()}|${String(code).trim()}`;
  return crypto.createHmac('sha256', config.authSecret).update(payload).digest('hex');
}

function verifyEmailVerificationCodeHash(userId, pendingEmail, code, expectedHash) {
  if (!expectedHash) return false;
  const computed = hashEmailVerificationCode(userId, pendingEmail, code);
  const a = Buffer.from(computed);
  const b = Buffer.from(String(expectedHash));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function computeAccountStats(bookings = [], referenceToday = todayPk()) {
  let totalBookings = 0;
  let upcomingBookings = 0;
  let completedBookings = 0;
  let cancelledBookings = 0;
  let pendingBookings = 0;
  let totalSpent = 0;

  for (const b of bookings) {
    totalBookings += 1;
    const status = String(b.ticket_status || b.booking_status || b.status || 'Pending Verification');
    const travelDate = String(b.travelDate || b.travel_date || b.date || '').slice(0, 10);
    const total = Number(b.total_amount || b.totalAmount || (b.amount && b.amount.total) || 0);

    if (status === 'Cancelled' || status === 'Rejected') {
      cancelledBookings += 1;
      continue;
    }

    if (status === 'Confirmed' || status === 'Completed') {
      totalSpent += total;
    }

    if (status === 'Pending' || status === 'Payment Pending' || status === 'Pending Verification') {
      pendingBookings += 1;
      if (!travelDate || travelDate >= referenceToday) {
        upcomingBookings += 1;
      }
      continue;
    }

    if (status === 'Completed' || (travelDate && travelDate < referenceToday)) {
      completedBookings += 1;
    } else {
      upcomingBookings += 1;
    }
  }

  return {
    totalBookings,
    upcomingBookings,
    completedBookings,
    cancelledBookings,
    pendingBookings,
    totalSpent,
  };
}

module.exports = {
  MAX_AVATAR_BYTES,
  scryptHashPassword,
  validatePasswordStrength,
  validateEmailAddress,
  validateDateOfBirth,
  detectImageFormatFromBytes,
  validateAndDecodeAvatarImage,
  isSupabaseStorageConfigured,
  uploadAvatarToSupabaseStorage,
  deleteAvatarFromSupabaseStorage,
  validateProfilePatch,
  generateEmailVerificationCode,
  hashEmailVerificationCode,
  verifyEmailVerificationCodeHash,
  computeAccountStats,
};
