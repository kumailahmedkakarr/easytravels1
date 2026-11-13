'use strict';

/**
 * Vercel entry point.
 * `createApp({ lazyDb: true })` builds the HTTP router and static file handler immediately
 * without awaiting database initialization, so the homepage (`GET /`) and static assets
 * render instantly even during cold starts. Database connections initialize lazily on `/api/*`.
 */
let ready;

module.exports = async (req, res) => {
  const started = Date.now();
  try {
    if (!ready) {
      const bootStart = Date.now();
      ready = require('../server/app')
        .createApp({ lazyDb: true })
        .then((app) => {
          console.log(`${new Date().toISOString()} INFO  Serverless handler ready (${Date.now() - bootStart}ms)`);
          return app.handler;
        });
    }
    const handler = await ready;
    return await handler(req, res);
  } catch (err) {
    ready = null; // allow recovery on next request
    console.error(`${new Date().toISOString()} ERROR Serverless startup failed (${Date.now() - started}ms):`, err && err.message ? err.message : err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({
        error: 'The server could not start. Check Vercel Logs and Environment Variables.',
      }));
    }
  }
};
