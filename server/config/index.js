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
const configuredAuthSecret = (process.env.AUTH_SECRET || process.env.ADMIN_SESSION_SECRET || '').trim();
if (isProduction && !configuredAuthSecret) {
  console.warn('[config] AUTH_SECRET is not set in production; using built-in fallback session key. Set AUTH_SECRET in Vercel Environment Variables.');
}
const authSecret = configuredAuthSecret || (isProduction ? 'easetraveling-production-auth-secret-session-key-2026' : 'dev-only-secret-change-me');

// Graceful setting loader with safe fallbacks (never crashes the server if a setting is omitted on Vercel)
function getSetting(name, fallbackDefault) {
  return process.env[name] || fallbackDefault;
}

const adminPath = getSetting('ADMIN_PATH', 'secret-admin');
if (!/^[A-Za-z0-9_-]{6,60}$/.test(adminPath)) throw new Error('ADMIN_PATH must be 6-60 letters, digits, - or _');

/** Parse a database connection URL (postgresql://... or mysql://...) cleanly for runtime or migrations. */
function parseDbUrl(link, envName = 'DATABASE_URL') {
  const clean = String(link || '').trim().replace(/^["']|["']$/g, '');
  if (!clean) return null;
  try {
    const u = new URL(clean);
    const isPg = u.protocol === 'postgres:' || u.protocol === 'postgresql:';
    const isMysql = u.protocol === 'mysql:';
    if (!isPg && !isMysql) {
      throw new Error('Unsupported protocol');
    }
    const sslParam = (u.searchParams.get('ssl') || '').toLowerCase();
    const sslMode = (u.searchParams.get('sslmode') || u.searchParams.get('ssl-mode') || '').toLowerCase();
    const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
    let ssl = false;
    if (sslParam === 'false' || sslMode === 'disable') {
      ssl = false;
    } else if (sslParam === 'true' || ['require', 'required', 'verify-ca', 'verify-full', 'prefer', 'no-verify'].includes(sslMode)) {
      ssl = true;
    } else if (isPg && !isLocalHost) {
      // Managed PostgreSQL hosts (including Supabase poolers) require TLS by default even without ?sslmode=require.
      ssl = true;
    }

    const port = Number(u.port) || (isPg ? 5432 : 3306);
    return {
      driver: isPg ? 'postgres' : 'mysql',
      host: u.hostname,
      port,
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      name: u.pathname.replace(/^\//, '') || undefined,
      ssl,
      pgbouncer: u.searchParams.get('pgbouncer') === 'true' || (isPg && port === 6543),
    };
  } catch {
    throw new Error(`${envName} is not a valid link (expected postgresql://... or mysql://...)`);
  }
}

function parseSslFlag(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const normalized = String(raw).trim().toLowerCase();
  if (['true', '1', 'require', 'required', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'disable', 'disabled', 'no', 'off'].includes(normalized)) return false;
  return null;
}

const firstNonEmptyEnv = (...names) => {
  for (const name of names) {
    const val = String(process.env[name] || '').trim();
    if (val) return val;
  }
  return '';
};
const rawRuntimeDbUrl = firstNonEmptyEnv('DATABASE_URL', 'POSTGRES_URL', 'POSTGRES_PRISMA_URL', 'SUPABASE_DB_URL');
const rawDirectDbUrl = firstNonEmptyEnv('DIRECT_URL', 'POSTGRES_URL_NON_POOLING');
const fromUrl = parseDbUrl(rawRuntimeDbUrl, 'DATABASE_URL');
const directFromUrl = parseDbUrl(rawDirectDbUrl, 'DIRECT_URL');
const primaryDb = fromUrl || directFromUrl;
const dbHost = (process.env.DB_HOST || '').trim();
const dbPortRaw = (process.env.DB_PORT || '').trim();
const explicitSsl = parseSslFlag(process.env.DB_SSL);
const serverless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const hasExplicitDbVars = Boolean(
  dbHost
  || (process.env.DB_DATABASE && process.env.DB_DATABASE.trim())
  || (process.env.DB_NAME && process.env.DB_NAME.trim())
  || (process.env.DB_USERNAME && process.env.DB_USERNAME.trim())
  || (process.env.DB_USER && process.env.DB_USER.trim()),
);

function normalizeDriverName(raw) {
  if (!raw) return '';
  if (['postgres', 'postgresql', 'pg', 'supabase'].includes(raw)) return 'postgres';
  if (['mysql', 'mariadb'].includes(raw)) return 'mysql';
  return raw;
}

function inferDriverFromDbVars() {
  if (dbPortRaw === '5432' || dbPortRaw === '6543') return 'postgres';
  if (/supabase|postgres|pooler|neon/i.test(dbHost)) return 'postgres';
  if (explicitSsl === true && dbPortRaw !== '3306' && dbPortRaw !== '3307' && !/mysql/i.test(dbHost)) {
    return 'postgres';
  }
  return 'mysql';
}

const rawDriver = normalizeDriverName((process.env.DB_DRIVER || '').trim().toLowerCase());
const inferredDriver = rawDriver || (primaryDb && primaryDb.driver) || (hasExplicitDbVars ? inferDriverFromDbVars() : 'memory');
const isLocalDbHost = ['localhost', '127.0.0.1', '::1', ''].includes(dbHost.toLowerCase());
const resolvedSsl = explicitSsl !== null
  ? explicitSsl
  : Boolean((primaryDb && primaryDb.ssl) || (inferredDriver === 'postgres' && !isLocalDbHost));
const defaultDbName = inferredDriver === 'postgres' ? 'postgres' : 'easetraveling';
const dbName = ((primaryDb && primaryDb.name) || process.env.DB_DATABASE || process.env.DB_NAME || defaultDbName).trim();
if (!/^[A-Za-z0-9_-]+$/.test(dbName)) throw new Error('The database name may only contain letters, digits, _ and -');

const defaultDbUser = inferredDriver === 'postgres' ? 'postgres' : 'root';
const appEnv = (process.env.APP_ENV || env).trim();
const appUrl = (process.env.APP_URL || '').trim();

module.exports = Object.freeze({
  env,
  appEnv,
  appUrl,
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
  dbDriver: inferredDriver,
  dataFile: serverless ? null : (process.env.DATA_FILE || path.join(__dirname, '..', '..', '.data', 'dev-data.json')),
  payment: {                                   // where customers send money (shown on the website and the ticket)
    easypaisa: process.env.PAY_EASYPAISA || '03363739610',
    bankName: process.env.PAY_BANK_NAME || 'Bank Al Falah',
    bankAccount: process.env.PAY_BANK_ACCOUNT || '00601004849348',
  },
  db: {
    host: ((primaryDb && primaryDb.host) || dbHost || '127.0.0.1').trim(),
    port: (primaryDb && primaryDb.port) || Number(dbPortRaw) || (inferredDriver === 'postgres' ? 5432 : 3306),
    user: ((primaryDb && primaryDb.user) || process.env.DB_USERNAME || process.env.DB_USER || defaultDbUser).trim(),
    password: primaryDb && primaryDb.password !== undefined && primaryDb.password !== ''
      ? primaryDb.password
      : (process.env.DB_PASSWORD || ''),
    name: dbName,
    ssl: resolvedSsl,
    pgbouncer: Boolean((primaryDb && primaryDb.pgbouncer) || (inferredDriver === 'postgres' && Number(dbPortRaw) === 6543)),
  },
  directDb: directFromUrl ? {
    host: directFromUrl.host,
    port: directFromUrl.port,
    user: directFromUrl.user,
    password: directFromUrl.password,
    name: directFromUrl.name || dbName,
    ssl: directFromUrl.ssl,
  } : null,
  parseDbUrl,
  support: {                                   // shown on the website (leave empty to hide)
    phone: (process.env.SUPPORT_PHONE || '').trim(),
    whatsapp: (process.env.SUPPORT_WHATSAPP || '').replace(/\D/g, ''),   // digits only, e.g. 923001234567
    email: (process.env.SUPPORT_EMAIL || '').trim(),
  },
  supabase: {
    url: (process.env.SUPABASE_URL || '').trim(),
    anonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    avatarBucket: (process.env.SUPABASE_AVATAR_BUCKET || 'avatars').trim() || 'avatars',
  },
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  groqModel: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
  maxBodyBytes: 100 * 1024,
  maxAvatarBodyBytes: 3 * 1024 * 1024,
  rateLimit: { windowMs: 60 * 1000, max: Number(process.env.RATE_LIMIT_MAX) || 120 },
  otp: {
    provider: (process.env.OTP_PROVIDER || '').trim().toLowerCase(),
    twilioAccountSid: (process.env.TWILIO_ACCOUNT_SID || '').trim(),
    twilioAuthToken: (process.env.TWILIO_AUTH_TOKEN || '').trim(),
    twilioFromNumber: (process.env.TWILIO_FROM_NUMBER || '').trim(),
    smsApiUrl: (process.env.SMS_API_URL || '').trim(),
    smsApiKey: (process.env.SMS_API_KEY || '').trim(),
    smsSenderId: (process.env.SMS_SENDER_ID || 'EasyTravel').trim(),
    ttlMs: Math.max(60_000, (Number(process.env.OTP_TTL_MINUTES) || 5) * 60 * 1000),
    resendCooldownMs: Math.max(15_000, (Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 60) * 1000),
    maxAttempts: Math.max(3, Number(process.env.OTP_MAX_ATTEMPTS) || 5),
    accessTtlMs: Math.max(60_000, (Number(process.env.OTP_ACCESS_TTL_MINUTES) || 15) * 60 * 1000),
  },
});
