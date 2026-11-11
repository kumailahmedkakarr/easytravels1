'use strict';

const fs = require('fs');
const path = require('path');

/** Minimal .env loader (no external dependency). */
function loadEnvFile() {
  const file = path.join(__dirname, '..', '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
}
loadEnvFile();

const env = process.env.NODE_ENV || 'development';
const isProduction = env === 'production';
const authSecret = process.env.AUTH_SECRET || (isProduction ? 'easetraveling-production-auth-secret-session-key-2026' : 'dev-only-secret-change-me');

// Graceful setting loader with safe fallbacks (never crashes the server if a setting is omitted on Vercel)
function getSetting(name, fallbackDefault) {
  return process.env[name] || fallbackDefault;
}

const adminPath = getSetting('ADMIN_PATH', 'secret-admin');
if (!/^[A-Za-z0-9_-]{6,60}$/.test(adminPath)) throw new Error('ADMIN_PATH must be 6-60 letters, digits, - or _');

/** Most hosts give ONE connection link: mysql://... or postgresql://... */
function dbFromUrl() {
  const link = process.env.DATABASE_URL;
  if (!link) return null;
  try {
    const u = new URL(link);
    const isPg = u.protocol === 'postgres:' || u.protocol === 'postgresql:';
    return {
      driver: isPg ? 'postgres' : 'mysql',
      host: u.hostname,
      port: Number(u.port) || (isPg ? 5432 : 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      name: u.pathname.replace(/^\//, '') || undefined,
      ssl: u.searchParams.get('ssl') === 'true' || /ssl-mode=required|sslmode=require/i.test(u.search),
    };
  } catch {
    throw new Error('DATABASE_URL is not a valid link (expected mysql://... or postgresql://...)');
  }
}
const fromUrl = dbFromUrl();
const dbName = (fromUrl && fromUrl.name) || process.env.DB_NAME || 'easetraveling';
if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error('The database name may only contain letters, digits and _');
const serverless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

module.exports = Object.freeze({
  env,
  isProduction,
  port: Number(process.env.APP_PORT || (process.env.PORT && process.env.PORT !== '8080' ? process.env.PORT : 3000)) || 3000,
  authSecret,
  tokenTtlMs: (Number(process.env.TOKEN_TTL_HOURS) || 8) * 60 * 60 * 1000,
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  serviceFee: Number(process.env.SERVICE_FEE) || 500,
  publicDir: path.join(__dirname, '..', '..', 'public'),
  adminDir: path.join(__dirname, '..', '..', 'admin'),
  adminPath,                                   // secret URL of the admin panel: /<adminPath>/
  adminEmail: getSetting('ADMIN_EMAIL', 'admin@easetraveling.pk'),
  adminPassword: getSetting('ADMIN_PASSWORD', 'Admin@12345'),
  seedDemo: process.env.SEED_DEMO_DATA ? process.env.SEED_DEMO_DATA === 'true' : !isProduction,
  serverless,                                  // true on Vercel: no writable disk, no long-running server
  // 'memory' (no database), 'mysql', or 'postgres'.
  dbDriver: (process.env.DB_DRIVER || (fromUrl && fromUrl.driver) || (process.env.DB_HOST ? 'mysql' : 'memory')).toLowerCase(),
  dataFile: serverless ? null : (process.env.DATA_FILE || path.join(__dirname, '..', '..', '.data', 'dev-data.json')),
  payment: {                                   // where customers send money (shown on the website and the ticket)
    easypaisa: process.env.PAY_EASYPAISA || '03363739610',
    bankName: process.env.PAY_BANK_NAME || 'Bank Al Falah',
    bankAccount: process.env.PAY_BANK_ACCOUNT || '00601004849348',
  },
  db: {
    host: (fromUrl && fromUrl.host) || process.env.DB_HOST || '127.0.0.1',
    port: (fromUrl && fromUrl.port) || Number(process.env.DB_PORT) || ((process.env.DB_DRIVER || '').includes('post') ? 5432 : 3306),
    user: (fromUrl && fromUrl.user) || process.env.DB_USER || 'root',
    password: (fromUrl && fromUrl.password) || process.env.DB_PASSWORD || '',
    name: dbName,
    ssl: (fromUrl && fromUrl.ssl) || process.env.DB_SSL === 'true',
  },
  support: {                                   // shown on the website (leave empty to hide)
    phone: (process.env.SUPPORT_PHONE || '').trim(),
    whatsapp: (process.env.SUPPORT_WHATSAPP || '').replace(/\D/g, ''),   // digits only, e.g. 923001234567
    email: (process.env.SUPPORT_EMAIL || '').trim(),
  },
  maxBodyBytes: 100 * 1024,
  rateLimit: { windowMs: 60 * 1000, max: Number(process.env.RATE_LIMIT_MAX) || 120 },
});
