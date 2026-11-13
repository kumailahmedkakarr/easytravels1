'use strict';

const http = require('http');
const config = require('./config');
const logger = require('./utils/logger');
const { createStore } = require('./db');
const { seedDemoBookings } = require('./services/seed');
const { createAdminAuthService } = require('./services/admin-auth.service');
const { createBookingService } = require('./services/booking.service');
const { createAdminService } = require('./services/admin.service');
const { createSmsService } = require('./services/sms.service');
const { createTicketAccessService } = require('./services/ticket-access.service');
const portalController = require('./controllers/portal.controller');
const { createAuthMiddleware } = require('./middleware/auth');
const { applySecurityHeaders, handleCors } = require('./middleware/security');
const { readJsonBody } = require('./middleware/body');
const { buildApiRouter } = require('./routes');
const { serveStatic } = require('./static');
const { HttpError } = require('./utils/errors');

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(payload));
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

/** Builds the HTTP server. Tests can pass custom `store`, `smsSender`, and `now`. */
async function createApp({ store = createStore(), smsSender = null, now = () => Date.now() } = {}) {
  try {
    await store.init(); // memory mode: loads the file. MySQL mode: connects and creates database + tables if missing
  } catch (err) {
    if (config.dbDriver === 'mysql' || config.dbDriver === 'postgres' || config.dbDriver === 'postgresql') {
      logger.error(`${config.dbDriver} connection failed (${err.message}). Falling back to memory store so the app remains running.`);
      const { createMemoryStore } = require('./db/memory-store');
      store = createMemoryStore({ file: config.dataFile });
      await store.init();
    } else {
      throw err;
    }
  }

  const adminAuth = createAdminAuthService(store);
  await adminAuth.ensureAdmin(config.adminEmail, config.adminPassword);
  if (config.seedDemo) await seedDemoBookings(store);

  const bookingService = createBookingService(store);
  const adminService = createAdminService(store);
  const smsService = createSmsService({ customSender: smsSender });
  const ticketAccess = createTicketAccessService({
    store,
    smsService,
    portalLookup: portalController.getMemBooking,
    now,
  });
  const auth = createAuthMiddleware(adminAuth);
  const router = buildApiRouter({ adminAuth, bookingService, adminService, store, auth, ticketAccess });

  const handler = async (req, res) => {
    const started = Date.now();
    const url = new URL(req.url, 'http://localhost');
    applySecurityHeaders(res);
    res.on('finish', () => logger.debug(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`));

    try {
      if (handleCors(req, res)) return;

      if (!url.pathname.startsWith('/api/')) {
        if (serveStatic(req, res, url.pathname)) return;
        return sendJson(res, 404, { error: 'Not found' });
      }

      const { handlers, params, pathExists } = router.match(req.method, url.pathname);
      if (!handlers) {
        return sendJson(res, pathExists ? 405 : 404, { error: pathExists ? 'Method not allowed' : 'Endpoint not found' });
      }

      const ctx = { req, res, params, query: Object.fromEntries(url.searchParams), body: await readJsonBody(req), admin: null };
      let result;
      for (const handler of handlers) {
        result = await handler(ctx);
        if (result !== undefined) break;
      }
      if (result && result.__handled) return;
      if (result === undefined) { res.statusCode = 204; return res.end(); }
      if (result && result.status && result.body !== undefined) return sendJson(res, result.status, result.body);
      return sendJson(res, 200, result);
    } catch (err) {
      if (err instanceof HttpError) {
        return sendJson(res, err.status, { error: err.message, ...(err.details ? { details: err.details } : {}) });
      }
      logger.error('Unhandled API error', {
        path: url.pathname,
        method: req.method,
        name: err && err.name ? err.name : 'Error',
        code: err && err.code ? err.code : null,
        message: err && err.message ? String(err.message).slice(0, 180) : 'Unknown error',
      });
      return sendJson(res, 500, { error: 'Unable to complete your request right now. Please try again shortly.' });
    }
  };

  const server = http.createServer(handler);
  return { server, store, handler, ticketAccess };
}

module.exports = { createApp };
