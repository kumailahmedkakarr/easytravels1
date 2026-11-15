'use strict';

/**
 * Lightweight bounded in-memory TTL cache for static/semi-static catalog reads.
 * Scoped per store instance via WeakMap so tests with distinct stores stay isolated
 * while production/serverless warm instances share a fast 30s TTL cache.
 * Strictly invalidated on any admin catalog mutation.
 * Never used for seat availability, seat locks, booking mutations, payments, or PII.
 */
function createTtlCache({ defaultTtlMs = 30_000, maxEntries = 200 } = {}) {
  const entries = new Map();
  const inflight = new Map();

  function get(key) {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  function set(key, value, ttlMs = defaultTtlMs) {
    if (entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey !== undefined) entries.delete(oldestKey);
    }
    entries.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  async function remember(key, loader, ttlMs = defaultTtlMs) {
    const cached = get(key);
    if (cached !== undefined) return cached;
    if (inflight.has(key)) return inflight.get(key);
    const pending = Promise.resolve()
      .then(() => loader())
      .then((val) => {
        set(key, val, ttlMs);
        return val;
      })
      .finally(() => {
        inflight.delete(key);
      });
    inflight.set(key, pending);
    return pending;
  }

  function invalidate(prefix = null) {
    if (!prefix) {
      entries.clear();
      return;
    }
    for (const k of entries.keys()) {
      if (k.startsWith(prefix)) entries.delete(k);
    }
  }

  return { get, set, remember, invalidate };
}

const catalogCache = createTtlCache({ defaultTtlMs: 30_000, maxEntries: 100 });
const storeCaches = new WeakMap();

function cacheFor(store) {
  if (!store || typeof store !== 'object') return catalogCache;
  let c = storeCaches.get(store);
  if (!c) {
    c = createTtlCache({ defaultTtlMs: 30_000, maxEntries: 100 });
    storeCaches.set(store, c);
  }
  return c;
}

function invalidateCacheFor(store, prefix = null) {
  if (store && typeof store === 'object') {
    const c = storeCaches.get(store);
    if (c) c.invalidate(prefix);
  }
  catalogCache.invalidate(prefix);
}

module.exports = { createTtlCache, catalogCache, cacheFor, invalidateCacheFor };
