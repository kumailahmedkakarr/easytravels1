'use strict';

function getClientIp(ctx) {
  const fwd = ctx.req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return (ctx.req.socket && ctx.req.socket.remoteAddress) || 'unknown';
}

module.exports = (ticketAccess, portalController) => ({
  // Public non-PII booking reference check (never returns passenger details or ticket download)
  lookupReference: async (ctx) => {
    const summary = await ticketAccess.lookupPublicReference(ctx.query.ref || ctx.query.reference, {
      ip: getClientIp(ctx),
    });
    return { booking: summary };
  },

  // Step 1 of Method B: Verify bookingRef + registered phone, then send 6-digit OTP via SMS gateway
  requestOtp: async (ctx) => {
    const { bookingRef, reference, phone } = ctx.body || {};
    return ticketAccess.requestOtp({
      bookingRef: bookingRef || reference,
      phone,
      ip: getClientIp(ctx),
    });
  },

  // Step 2 of Method B: Verify 6-digit OTP, consume atomically, issue short-lived scoped access token
  verifyOtp: async (ctx) => {
    const { bookingRef, reference, phone, otp, code } = ctx.body || {};
    return ticketAccess.verifyOtp({
      bookingRef: bookingRef || reference,
      phone,
      otp: otp || code,
      ip: getClientIp(ctx),
    });
  },

  // Protected ticket view (Method A authenticated owner OR Method B OTP verified token)
  getTicket: async (ctx) => {
    const customerAuth = await portalController.resolveAuthUser(ctx);
    const ticketToken = ticketAccess.extractTicketToken(ctx);
    return ticketAccess.getAuthorizedTicket({
      bookingId: ctx.params.id,
      customerAuth,
      ticketToken,
      ip: getClientIp(ctx),
    });
  },

  // Protected ticket download (Requires Login owner OR OTP verified AND Confirmed + payment verified)
  downloadTicket: async (ctx) => {
    const customerAuth = await portalController.resolveAuthUser(ctx);
    const ticketToken = ticketAccess.extractTicketToken(ctx);
    const { booking, html, filename } = await ticketAccess.downloadAuthorizedTicket({
      bookingId: ctx.params.id,
      customerAuth,
      ticketToken,
      ip: getClientIp(ctx),
    });

    if (ctx.query.format === 'json') {
      return { success: true, booking, downloadable: true };
    }

    ctx.res.statusCode = 200;
    ctx.res.setHeader('Content-Type', 'text/html; charset=utf-8');
    ctx.res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    ctx.res.setHeader('Cache-Control', 'no-store');
    ctx.res.end(html);
    return { __handled: true };
  },
});
