'use strict';

/** 0300-1234567, +92 300 1234567, 00923001234567 and 3001234567 all normalize to 03001234567. */
function phoneKey(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0092') && digits.length >= 14) return `0${digits.slice(4)}`;
  if (digits.startsWith('92') && digits.length >= 12) return `0${digits.slice(2)}`;
  if (digits.length === 10 && digits.startsWith('3')) return `0${digits}`;
  return digits;
}

/** Formats Pakistani phone number into E.164 (+923001234567) for SMS gateways. */
function toE164Pk(value) {
  const key = phoneKey(value);
  if (!key) return '';
  if (key.startsWith('0') && key.length >= 11) return `+92${key.slice(1)}`;
  if (key.startsWith('92')) return `+${key}`;
  return `+${key}`;
}

/** Masks middle digits so full numbers are never exposed in logs or unverified responses. */
function maskPhone(value) {
  const key = phoneKey(value);
  if (key.length < 7) return '***';
  return `${key.slice(0, 4)}-***${key.slice(-4)}`;
}

module.exports = { phoneKey, toE164Pk, maskPhone };
