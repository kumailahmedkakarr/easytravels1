'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const config = require('./config');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.json', '.webmanifest', '.svg', '.txt']);
const assetCache = new Map();
const MAX_CACHE_BYTES = 512 * 1024;
const MAX_CACHE_ENTRIES = 60;

function getCachedAsset(file, stat, ext) {
  const mtimeKey = Math.floor(stat.mtimeMs);
  const existing = assetCache.get(file);
  if (existing && existing.mtimeKey === mtimeKey && existing.size === stat.size) {
    return existing;
  }
  const raw = fs.readFileSync(file);
  const gz = COMPRESSIBLE_EXTS.has(ext) && raw.length >= 512 ? zlib.gzipSync(raw, { level: 6 }) : null;
  const entry = { mtimeKey, size: stat.size, raw, gz };
  if (assetCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = assetCache.keys().next().value;
    if (oldest) assetCache.delete(oldest);
  }
  assetCache.set(file, entry);
  return entry;
}

/** Sends a file from `root`. Returns false when it does not exist or is outside `root`. */
function sendFile(req, res, root, relative, { secret = false } = {}) {
  let decoded;
  try {
    decoded = decodeURIComponent(relative);
  } catch {
    return false;
  }
  const file = path.normalize(path.join(root, decoded));
  if (!file.startsWith(root + path.sep)) return false; // blocks "../" tricks

  let stat;
  try { stat = fs.statSync(file); } catch { return false; }
  if (!stat.isFile()) return false;

  const ext = path.extname(file).toLowerCase();
  const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;

  res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream');
  res.setHeader('ETag', etag);
  res.setHeader('Vary', 'Accept-Encoding');

  if (secret) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow'); // keep Google away from the admin page
  } else {
    const isHtml = ext === '.html';
    const isImmutable = !isHtml && (
      decoded.includes('/assets/')
      || decoded.startsWith('assets/')
      || /\.min\.(css|js)$/i.test(file)
    );
    if (isHtml || !config.isProduction) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (isImmutable) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  }

  if (req.headers['if-none-match'] === etag) {
    res.statusCode = 304;
    res.end();
    return true;
  }

  const acceptsGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
  const compressible = COMPRESSIBLE_EXTS.has(ext) && stat.size >= 512;

  if (stat.size <= MAX_CACHE_BYTES) {
    const entry = getCachedAsset(file, stat, ext);
    const useGzip = Boolean(acceptsGzip && compressible && entry.gz && entry.gz.length < entry.raw.length);
    const body = useGzip ? entry.gz : entry.raw;
    res.statusCode = 200;
    if (useGzip) res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', body.length);
    if (req.method === 'HEAD') { res.end(); return true; }
    res.end(body);
    return true;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', stat.size);
  if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(file).pipe(res);
  return true;
}

/**
 * Public site: /public. Admin panel: /admin folder, reachable ONLY under the secret URL
 * (/<ADMIN_PATH>/). No page of the public site links to it.
 */
function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const secret = `/${config.adminPath}`;

  if (pathname === secret) { res.statusCode = 302; res.setHeader('Location', `${secret}/`); res.end(); return true; }
  if (pathname.startsWith(`${secret}/`)) {
    const rest = pathname.slice(secret.length + 1) || 'index.html';
    return sendFile(req, res, config.adminDir, rest, { secret: true });
  }
  return sendFile(req, res, config.publicDir, pathname === '/' ? '/index.html' : pathname);
}

module.exports = { serveStatic };
