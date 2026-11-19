'use strict';

const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');
const config = require('./config');
const logger = require('./utils/logger');
const { createStore } = require('./db');
const { DatabaseUnavailableError, DatabaseSchemaError } = require('./db/errors');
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

function sendJson(res, status, body, req = null) {
  const raw = Buffer.from(JSON.stringify(body), 'utf8');
  const acceptsGzip = Boolean(req && req.headers && /\bgzip\b/i.test(String(req.headers['accept-encoding'] || '')));
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Accept-Encoding');

  if (acceptsGzip && raw.length >= 1024) {
    const gz = zlib.gzipSync(raw, { level: 6 });
    if (gz.length < raw.length) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', gz.length);
      res.end(gz);
      return;
    }
  }

  res.setHeader('Content-Length', raw.length);
  res.end(raw);
}

function withInitTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new DatabaseUnavailableError(`${label} timed out after ${ms}ms`, { code: 'ETIMEDOUT' }));
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function getRequestId(req) {
  const raw = req && req.headers && (req.headers['x-vercel-id'] || req.headers['x-request-id']);
  const clean = String(raw || '').replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 32);
  return clean || crypto.randomBytes(4).toString('hex');
}

/** Builds the HTTP server. Tests can pass custom `store`, `smsSender`, `now`, and `lazyDb`. */
async function createApp({
  store = null,
  smsSender = null,
  now = () => Date.now(),
  lazyDb = config.serverless,
} = {}) {
  const activeStore = store || createStore();
  const adminAuth = createAdminAuthService(activeStore);
  const bookingService = createBookingService(activeStore);
  const adminService = createAdminService(activeStore);
  const smsService = createSmsService({ customSender: smsSender });
  const ticketAccess = createTicketAccessService({
    store: activeStore,
    smsService,
    portalLookup: portalController.getMemBooking,
    now,
  });
  const auth = createAuthMiddleware(adminAuth);
  const router = buildApiRouter({ adminAuth, bookingService, adminService, store: activeStore, auth, ticketAccess });

  let dbReady = false;
  let dbInitPromise = null;

  async function ensureDbReady(reqId = 'startup') {
    if (dbReady) return;
    if (dbInitPromise) return dbInitPromise;

    dbInitPromise = (async () => {
      const started = Date.now();
      const tStore = Date.now();
      await withInitTimeout(activeStore.init(), 12000, 'Database initialization');
      const storeMs = Date.now() - tStore;

      const tAdmin = Date.now();
      await withInitTimeout(adminAuth.ensureAdmin(config.adminEmail, config.adminPassword), 6000, 'Admin initialization');
      const adminMs = Date.now() - tAdmin;

      if (config.seedDemo) {
        await withInitTimeout(seedDemoBookings(activeStore), 4000, 'Demo seed');
      }

      dbReady = true;
      logger.info(`[${reqId}] DB ready (driver=${config.dbDriver}, storeMs=${storeMs}, adminMs=${adminMs}, totalMs=${Date.now() - started})`);
    })().catch((err) => {
      dbReady = false;
      logger.error(`[${reqId}] DB init failed`, {
        driver: config.dbDriver,
        code: (err && err.code) || null,
        table: (err && err.table) || null,
        column: (err && err.column) || null,
        constraint: (err && err.constraint) || null,
        name: (err && err.name) || 'Error',
        message: err && err.message ? String(err.message).slice(0, 180) : 'Unknown error',
      });
      if (err instanceof DatabaseUnavailableError || err instanceof DatabaseSchemaError) throw err;
      if (config.dbDriver === 'postgres' || config.dbDriver === 'postgresql' || config.dbDriver === 'mysql') {
        throw new DatabaseUnavailableError(err && err.message ? err.message : 'Database initialization failed', {
          code: (err && err.code) || 'DB_INIT_FAILED',
        });
      }
      throw err;
    }).finally(() => {
      dbInitPromise = null;
    });

    return dbInitPromise;
  }

  if (!lazyDb) {
    await ensureDbReady('startup');
  }

  const handler = async (req, res) => {
    const started = Date.now();
    const reqId = getRequestId(req);
    const url = new URL(req.url || '/', 'http://localhost');
    res.setHeader('X-Request-Id', reqId);
    applySecurityHeaders(res);

    res.on('finish', () => {
      const durationMs = Date.now() - started;
      const line = `[${reqId}] ${req.method} ${url.pathname} ${res.statusCode} ${durationMs}ms`;
      if (res.statusCode >= 500 || durationMs >= 1500 || config.serverless) {
        logger.info(line);
      } else {
        logger.debug(line);
      }
    });

    try {
      if (handleCors(req, res)) return;

      // Serve homepage and static assets directly with zero database calls
      if (!url.pathname.startsWith('/api/')) {
        if (serveStatic(req, res, url.pathname)) return;
        return sendJson(res, 404, { error: 'Not found', requestId: reqId }, req);
      }

      const { handlers, params, pathExists } = router.match(req.method, url.pathname);
      if (!handlers) {
        return sendJson(res, pathExists ? 405 : 404, {
          error: pathExists ? 'Method not allowed' : 'Endpoint not found',
          requestId: reqId,
        }, req);
      }

      if (url.pathname === '/api/health') {
        try {
          await ensureDbReady(reqId);
        } catch (err) {
          return sendJson(res, 503, {
            status: 'database-error',
            uptime: Math.round(process.uptime()),
            requestId: reqId,
            durationMs: Date.now() - started,
            database: {
              driver: config.dbDriver,
              connected: false,
              persistent: config.dbDriver !== 'memory',
              port: (config.db && config.db.port) || null,
              ssl: Boolean(config.db && config.db.ssl),
              pgbouncer: Boolean(config.db && config.db.pgbouncer),
              errorCode: (err && err.code) || 'DB_UNAVAILABLE',
            },
          });
        }
      } else if (
        url.pathname !== '/api/realtime/config'
        && url.pathname !== '/api/auth/logout'
        && url.pathname !== '/api/admin/logout'
      ) {
        await ensureDbReady(reqId);
      }

      const bodyLimit = url.pathname === '/api/account/avatar' ? config.maxAvatarBodyBytes : config.maxBodyBytes;
      const ctx = {
        req,
        res,
        reqId,
        params,
        query: Object.fromEntries(url.searchParams),
        body: await readJsonBody(req, bodyLimit),
        admin: null,
      };
      let result;
      for (const routeHandler of handlers) {
        result = await routeHandler(ctx);
        if (result !== undefined) break;
      }
      if (result && result.__handled) return;
      if (result === undefined) { res.statusCode = 204; return res.end(); }
      if (result && result.headers && typeof result.headers === 'object') {
        for (const [k, v] of Object.entries(result.headers)) {
          if (v !== undefined) res.setHeader(k, v);
        }
      }
      if (result && result.status && result.body !== undefined) return sendJson(res, result.status, result.body, req);
      return sendJson(res, 200, result, req);
    } catch (err) {
      if (err instanceof HttpError) {
        return sendJson(res, err.status, {
          error: err.message,
          requestId: reqId,
          ...(err.details ? { details: err.details } : {}),
        }, req);
      }
      if (err instanceof DatabaseSchemaError) {
        logger.error(`[${reqId}] Database schema mismatch`, {
          path: url.pathname,
          method: req.method,
          code: err.code || null,
          table: err.table || null,
          column: err.column || null,
          constraint: err.constraint || null,
          durationMs: Date.now() - started,
          hint: 'Run Supabase migrations (0006/0007) or npm run db:migrate',
        });
        return sendJson(res, 500, {
          error: 'Unable to complete your request right now. Please try again shortly.',
          code: 'DB_SCHEMA_MISMATCH',
          requestId: reqId,
        }, req);
      }
      if (err instanceof DatabaseUnavailableError) {
        logger.error(`[${reqId}] Database unavailable`, {
          path: url.pathname,
          method: req.method,
          code: err.code || null,
          table: err.table || null,
          column: err.column || null,
          durationMs: Date.now() - started,
        });
        return sendJson(res, 503, {
          error: 'Database service is temporarily unavailable. Please try again shortly.',
          code: 'DB_UNAVAILABLE',
          requestId: reqId,
        }, req);
      }
      logger.error(`[${reqId}] Unhandled API error`, {
        path: url.pathname,
        method: req.method,
        name: err && err.name ? err.name : 'Error',
        code: err && err.code ? err.code : null,
        table: err && err.table ? err.table : null,
        column: err && err.column ? err.column : null,
        constraint: err && err.constraint ? err.constraint : null,
        durationMs: Date.now() - started,
        message: err && err.message ? String(err.message).slice(0, 180) : 'Unknown error',
      });
      return sendJson(res, 500, {
        error: 'Unable to complete your request right now. Please try again shortly.',
        requestId: reqId,
      }, req);
    }
  };

  const server = http.createServer(handler);
  return { server, store: activeStore, handler, ticketAccess, ensureDbReady };
}

module.exports = { createApp };
