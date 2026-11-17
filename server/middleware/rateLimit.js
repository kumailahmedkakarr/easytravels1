'use strict';

const { HttpError } = require('../utils/errors');

function resolveClientIp(ctx) {
  const headers = (ctx && ctx.req && ctx.req.headers) || {};
  const fwd = headers['x-forwarded-for'];
  if (fwd) {
    const first = String(fwd).split(',')[0].trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = headers['x-real-ip'];
  if (realIp) return String(realIp).trim().slice(0, 64);
  return (ctx && ctx.req && ctx.req.socket && ctx.req.socket.remoteAddress) || 'unknown';
}

/** Fixed-window limiter per client IP. Use `rateLimit({ max })` as route middleware. */
function rateLimit({ windowMs = 60_000, max = 60 } = {}) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();

  return (ctx) => {
    if (hits.size > 10_000) hits.clear();
    const ip = resolveClientIp(ctx);
    const count = (hits.get(ip) || 0) + 1;
    hits.set(ip, count);
    if (count > max) throw new HttpError(429, 'Too many requests, please slow down');
  };
}

module.exports = { rateLimit, resolveClientIp };
