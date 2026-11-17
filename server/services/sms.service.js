'use strict';

const config = require('../config');
const logger = require('../utils/logger');
const { toE164Pk, maskPhone } = require('../utils/phone');
const { HttpError } = require('../utils/errors');

/**
 * Real SMS / OTP delivery integration via environment variables.
 * Supports:
 *  - Twilio REST API (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`)
 *  - Generic HTTP SMS Gateway (`SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID`)
 *
 * Never simulates fake OTP delivery or logs plaintext OTP codes.
 */
function createSmsService({ customSender = null, otpConfig = null } = {}) {
  const cfg = () => otpConfig || config.otp;
  function resolveProvider() {
    const c = cfg();
    if (customSender) return 'custom';
    if (c.provider === 'twilio' || (c.twilioAccountSid && c.twilioAuthToken && c.twilioFromNumber)) {
      if (!c.twilioAccountSid || !c.twilioAuthToken || !c.twilioFromNumber) return null;
      return 'twilio';
    }
    if (c.provider === 'webhook' || c.provider === 'http' || c.smsApiUrl) {
      if (!c.smsApiUrl) return null;
      return 'webhook';
    }
    return null;
  }

  return {
    isConfigured() {
      return resolveProvider() !== null;
    },

    async sendOtp({ to, otp, bookingRef }) {
      const provider = resolveProvider();
      const e164 = toE164Pk(to);
      if (!e164) throw new HttpError(400, 'Invalid destination phone number for OTP delivery');

      const message = `EasyTravel Verification: Your 6-digit OTP for booking ${bookingRef} is ${otp}. Valid for 5 minutes. Never share this code.`;

      if (provider === 'custom') {
        return customSender({ to: e164, otp, bookingRef, message });
      }

      if (!provider) {
        logger.error(`OTP SMS delivery rejected: no SMS provider configured (destination ${maskPhone(to)})`);
        throw new HttpError(
          503,
          'SMS OTP delivery service is not configured on the server. Please contact support or sign in with your EasyTravel account.'
        );
      }

      if (provider === 'twilio') {
        const { twilioAccountSid, twilioAuthToken, twilioFromNumber } = cfg();
        const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioAccountSid)}/Messages.json`;
        const auth = Buffer.from(`${twilioAccountSid}:${twilioAuthToken}`).toString('base64');
        const form = new URLSearchParams({
          To: e164,
          From: twilioFromNumber,
          Body: message,
        });

        let res;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
            signal: AbortSignal.timeout(8000),
          });
        } catch (err) {
          logger.error(`Twilio SMS network failure for ${maskPhone(to)}: ${err.message}`);
          throw new HttpError(502, 'Unable to reach SMS gateway. Please try again shortly.');
        }

        if (!res.ok) {
          const text = await res.text().catch(() => '');
          logger.error(`Twilio SMS rejected (${res.status}) for ${maskPhone(to)}: ${text.slice(0, 120)}`);
          throw new HttpError(502, 'SMS provider failed to deliver verification code. Please try again shortly.');
        }

        const payload = await res.json().catch(() => ({}));
        return { provider: 'twilio', messageId: payload.sid || null };
      }

      // Generic HTTP SMS Gateway / Webhook
      const { smsApiUrl, smsApiKey, smsSenderId } = cfg();
      let res;
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (smsApiKey) {
          headers.Authorization = `Bearer ${smsApiKey}`;
          headers['x-api-key'] = smsApiKey;
        }
        res = await fetch(smsApiUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            to: e164,
            sender: smsSenderId,
            message,
            bookingRef,
            otp,
          }),
          signal: AbortSignal.timeout(8000),
        });
      } catch (err) {
        logger.error(`SMS Gateway network failure for ${maskPhone(to)}: ${err.message}`);
        throw new HttpError(502, 'Unable to reach SMS gateway. Please try again shortly.');
      }

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        logger.error(`SMS Gateway rejected (${res.status}) for ${maskPhone(to)}: ${text.slice(0, 120)}`);
        throw new HttpError(502, 'SMS provider failed to deliver verification code. Please try again shortly.');
      }

      const payload = await res.json().catch(() => ({}));
      return { provider: 'webhook', messageId: payload.id || payload.messageId || null };
    },
  };
}

module.exports = { createSmsService };
