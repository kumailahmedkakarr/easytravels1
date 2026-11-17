'use strict';

/**
 * Shared MySQL connection pool module tuned for Vercel serverless & persistent Node.js.
 * Every database call goes through:
 *   db.query(sql, params)
 *   db.execute(sql, params)
 *   db.transaction(async (tx) => { ... })
 */
const { schemaStatements } = require('./schema');
const {
  DuplicateKeyError,
  SerializationFailureError,
  DatabaseConstraintError,
  DatabaseUnavailableError,
  DatabaseSchemaError,
} = require('./errors');
const logger = require('../utils/logger');

const MYSQL_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
  'PROTOCOL_ENQUEUE_AFTER_QUIT',
  'PROTOCOL_HANDSHAKE_SSL_ERROR',
  'ER_ACCESS_DENIED_ERROR',
  'ER_DBACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ER_CON_COUNT_ERROR',
  'ER_SERVER_SHUTDOWN',
  'POOL_CLOSED',
]);

const MYSQL_UNAVAILABLE_ERRNOS = new Set([1040, 1044, 1045, 1049, 1053, 2002, 2003, 2006, 2013]);

const MYSQL_SERIALIZATION_CODES = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);
const MYSQL_SERIALIZATION_ERRNOS = new Set([1205, 1213]);

const MYSQL_CONSTRAINT_CODES = new Set([
  'ER_BAD_NULL_ERROR',
  'ER_NO_REFERENCED_ROW',
  'ER_NO_REFERENCED_ROW_2',
  'ER_ROW_IS_REFERENCED',
  'ER_ROW_IS_REFERENCED_2',
  'ER_DATA_TOO_LONG',
  'ER_TRUNCATED_WRONG_VALUE',
  'ER_CHECK_CONSTRAINT_VIOLATED',
]);
const MYSQL_CONSTRAINT_ERRNOS = new Set([1048, 1216, 1217, 1366, 1406, 1451, 1452, 3819]);

const MYSQL_SCHEMA_CODES = new Set(['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR']);
const MYSQL_SCHEMA_ERRNOS = new Set([1054, 1146]);

function wrapMysqlError(err) {
  if (!err) return err;
  const code = err.code ? String(err.code) : '';
  const errno = Number(err.errno) || 0;
  const msg = String(err.message || '');

  if (code === 'ER_DUP_ENTRY' || errno === 1062) {
    return new DuplicateKeyError(msg, { code: code || 'ER_DUP_ENTRY' });
  }
  if (MYSQL_SERIALIZATION_CODES.has(code) || MYSQL_SERIALIZATION_ERRNOS.has(errno)) {
    return new SerializationFailureError(msg, { code: code || String(errno) });
  }
  if (MYSQL_CONSTRAINT_CODES.has(code) || MYSQL_CONSTRAINT_ERRNOS.has(errno)) {
    return new DatabaseConstraintError(msg, { code: code || String(errno) });
  }
  if (MYSQL_SCHEMA_CODES.has(code) || MYSQL_SCHEMA_ERRNOS.has(errno)) {
    return new DatabaseSchemaError(msg, { code: code || String(errno) });
  }
  if (MYSQL_UNAVAILABLE_CODES.has(code) || MYSQL_UNAVAILABLE_ERRNOS.has(errno) || /closed state|timeout|connect/i.test(msg)) {
    return new DatabaseUnavailableError(msg, { code: code || String(errno || 'DB_UNAVAILABLE') });
  }
  return err;
}

/** Required columns to repair non-destructively on existing MySQL schemas (including legacy imports). */
const MYSQL_COLUMN_REPAIRS = [
  ['admins', 'role', "VARCHAR(30) NOT NULL DEFAULT 'super_admin'"],
  ['admins', 'company', "VARCHAR(80) NOT NULL DEFAULT 'All'"],
  ['admins', 'terminal', "VARCHAR(100) NOT NULL DEFAULT 'All'"],
  ['admins', 'phone', 'VARCHAR(25) NULL'],
  ['admins', 'status', "VARCHAR(20) NOT NULL DEFAULT 'Active'"],
  ['admins', 'created_at', 'VARCHAR(30) NULL'],
  ['admins', 'updated_at', 'VARCHAR(30) NULL'],
  ['users', 'phone_key', 'VARCHAR(25) NULL'],
  ['users', 'status', "VARCHAR(20) NOT NULL DEFAULT 'Active'"],
  ['bookings', 'ticket_number', 'VARCHAR(40) NULL'],
  ['bookings', 'company_id', 'VARCHAR(64) NULL'],
  ['bookings', 'bus_id', 'VARCHAR(64) NULL'],
  ['bookings', 'route_id', 'VARCHAR(64) NULL'],
  ['bookings', 'vehicle_id', 'VARCHAR(64) NULL'],
  ['bookings', 'schedule_id', 'VARCHAR(64) NULL'],
  ['bookings', 'slot_key', 'VARCHAR(150) NULL'],
  ['bookings', 'idempotency_key', 'VARCHAR(80) NULL'],
  ['bookings', 'customer_profile_id', 'VARCHAR(64) NULL'],
  ['bookings', 'via', 'VARCHAR(60) NULL'],
  ['bookings', 'dep_time', 'VARCHAR(60) NULL'],
  ['bookings', 'class_label', 'VARCHAR(80) NULL'],
  ['bookings', 'phone_key', 'VARCHAR(25) NULL'],
  ['bookings', 'transaction_id', 'VARCHAR(80) NULL'],
  ['bookings', 'user_id', 'VARCHAR(64) NULL'],
  ['bookings', 'user_email', 'VARCHAR(120) NULL'],
  ['bookings', 'pickup_lat', 'DOUBLE NULL'],
  ['bookings', 'pickup_lng', 'DOUBLE NULL'],
  ['bookings', 'payment_verified', 'INT NOT NULL DEFAULT 1'],
  ['bookings', 'verified_at', 'VARCHAR(30) NULL'],
  ['bookings', 'verified_by', 'VARCHAR(120) NULL'],
  ['bookings', 'is_archived', 'INT NOT NULL DEFAULT 0'],
  ['bookings', 'archived_at', 'VARCHAR(30) NULL'],
  ['bookings', 'cancelled_at', 'VARCHAR(30) NULL'],
  ['booking_seats', 'is_active', 'INT NOT NULL DEFAULT 1'],
  ['booking_seats', 'released_at', 'VARCHAR(30) NULL'],
  ['booking_seats', 'active_slot_seat', 'VARCHAR(180) NULL'],
  ['companies', 'address', 'TEXT NULL'],
  ['companies', 'logo_url', 'TEXT NULL'],
  ['companies', 'created_at', 'VARCHAR(30) NULL'],
  ['companies', 'updated_at', 'VARCHAR(30) NULL'],
  ['routes', 'company_id', 'VARCHAR(36) NULL'],
  ['routes', 'estimated_duration', 'VARCHAR(40) NULL'],
  ['routes', 'created_at', 'VARCHAR(30) NULL'],
  ['buses', 'company_id', 'VARCHAR(36) NULL'],
  ['buses', 'bus_name', 'VARCHAR(100) NULL'],
  ['buses', 'registration_number', 'VARCHAR(40) NULL'],
  ['buses', 'model', 'VARCHAR(80) NULL'],
  ['buses', 'total_seats', 'INT NOT NULL DEFAULT 32'],
  ['buses', 'seat_layout_id', 'VARCHAR(36) NULL'],
  ['buses', 'facilities', 'TEXT NULL'],
  ['buses', 'description', 'TEXT NULL'],
  ['buses', 'maintenance_status', "VARCHAR(30) NOT NULL DEFAULT 'Operational'"],
  ['buses', 'status', "VARCHAR(20) NOT NULL DEFAULT 'Active'"],
  ['buses', 'created_at', 'VARCHAR(30) NULL'],
  ['buses', 'updated_at', 'VARCHAR(30) NULL'],
  ['schedules', 'company_id', 'VARCHAR(36) NULL'],
  ['schedules', 'bus_id', 'VARCHAR(36) NULL'],
  ['schedules', 'seat_layout_id', 'VARCHAR(36) NULL'],
  ['schedules', 'route_id', 'VARCHAR(36) NULL'],
  ['schedules', 'vehicle_id', 'VARCHAR(36) NULL'],
  ['schedules', 'via', 'VARCHAR(60) NULL'],
  ['schedules', 'category_fares', 'TEXT NULL'],
  ['schedules', 'schedule_date', "VARCHAR(20) NOT NULL DEFAULT 'daily'"],
  ['schedules', 'status', "VARCHAR(20) NOT NULL DEFAULT 'Active'"],
  ['schedules', 'created_at', 'VARCHAR(30) NULL'],
  ['schedules', 'updated_at', 'VARCHAR(30) NULL'],
  ['terminals', 'company_id', 'VARCHAR(36) NULL'],
  ['cars', 'vehicle_id', 'VARCHAR(36) NULL'],
  ['cars', 'fares', 'TEXT NULL'],
  ['cars', 'status', "VARCHAR(20) NOT NULL DEFAULT 'Active'"],
  ['payments', 'company_id', 'VARCHAR(36) NULL'],
  ['payments', 'customer_profile_id', 'VARCHAR(64) NULL'],
  ['payments', 'transaction_ref', 'VARCHAR(80) NULL'],
  ['payments', 'payment_status_note', 'TEXT NULL'],
  ['payments', 'verified_at', 'VARCHAR(30) NULL'],
  ['payments', 'verified_by', 'VARCHAR(120) NULL'],
  ['security_audit_logs', 'company_id', 'VARCHAR(36) NULL'],
  ['security_audit_logs', 'entity_type', 'VARCHAR(40) NULL'],
  ['security_audit_logs', 'entity_id', 'VARCHAR(64) NULL'],
  ['settings', 'setting_key', 'VARCHAR(60) NULL'],
  ['settings', 'setting_value', 'TEXT NULL'],
];

const REQUIRED_TABLES = [
  'admins',
  'users',
  'customer_profiles',
  'companies',
  'company_admins',
  'admin_permissions',
  'terminals',
  'routes',
  'route_stops',
  'bus_types',
  'bus_seat_layouts',
  'bus_seats',
  'buses',
  'schedules',
  'cars',
  'bookings',
  'passengers',
  'booking_seats',
  'seat_locks',
  'payments',
  'tickets',
  'ticket_otps',
  'security_audit_logs',
  'messages',
  'settings',
];

function buildMysqlPoolConfig(cfg) {
  return {
    host: cfg.host || '127.0.0.1',
    port: Number(cfg.port) || 3306,
    user: cfg.user || 'root',
    password: cfg.password || '',
    database: cfg.name,
    waitForConnections: true,
    connectionLimit: process.env.VERCEL ? 4 : 10,
    maxIdle: process.env.VERCEL ? 2 : 5,
    idleTimeout: 30000,
    queueLimit: 0,
    connectTimeout: 10000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    charset: 'utf8mb4',
    supportBigNumbers: true,
    bigNumberStrings: false,
    ...(cfg.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

function createMysql(cfg, { mysqlModule = null } = {}) {
  let pool = null;

  const ensurePool = () => {
    if (!pool) {
      throw new DatabaseUnavailableError('MySQL pool is not initialized', { code: 'POOL_NOT_INITIALIZED' });
    }
    return pool;
  };

  const bind = (target) => ({
    async query(sql, params = []) {
      try {
        const [rows] = await target().query(sql, params);
        return Array.isArray(rows) ? rows : [];
      } catch (e) {
        throw wrapMysqlError(e);
      }
    },
    async execute(sql, params = []) {
      try {
        const [res] = await target().query(sql, params);
        return { affectedRows: Number(res && res.affectedRows) || 0 };
      } catch (e) {
        throw wrapMysqlError(e);
      }
    },
  });

  const api = bind(ensurePool);

  async function ensureColumnsAndConstraints(activePool) {
    try {
      const colRows = await activePool.query(
        'SELECT TABLE_NAME AS tbl, COLUMN_NAME AS col FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE()',
      );
      const existingCols = new Map();
      for (const row of Array.isArray(colRows[0]) ? colRows[0] : []) {
        const t = String(row.tbl || row.TABLE_NAME || '').toLowerCase();
        const c = String(row.col || row.COLUMN_NAME || '').toLowerCase();
        if (!existingCols.has(t)) existingCols.set(t, new Set());
        existingCols.get(t).add(c);
      }

      if (existingCols.size > 0) {
        for (const [tbl, col, def] of MYSQL_COLUMN_REPAIRS) {
          const cols = existingCols.get(tbl.toLowerCase());
          if (cols && !cols.has(col.toLowerCase())) {
            await activePool.query(`ALTER TABLE \`${tbl}\` ADD COLUMN \`${col}\` ${def}`);
            cols.add(col.toLowerCase());
          }
        }

        // Legacy /database/schema.sql backfill compatibility (non-destructive)
        const bookingCols = existingCols.get('bookings');
        if (bookingCols && bookingCols.has('departure_time') && bookingCols.has('dep_time')) {
          await activePool.query('UPDATE bookings SET dep_time = departure_time WHERE dep_time IS NULL AND departure_time IS NOT NULL').catch(() => {});
        }
        const settingsCols = existingCols.get('settings');
        if (settingsCols && settingsCols.has('key_name') && settingsCols.has('setting_key')) {
          await activePool.query('UPDATE settings SET setting_key = key_name, setting_value = value WHERE setting_key IS NULL AND key_name IS NOT NULL').catch(() => {});
        }

        const idxRows = await activePool.query(
          "SELECT INDEX_NAME AS idx FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'booking_seats'",
        );
        const existingIdx = new Set((Array.isArray(idxRows[0]) ? idxRows[0] : []).map((r) => String(r.idx || r.INDEX_NAME || '').toLowerCase()));
        if (!existingIdx.has('uq_booking_seats_active_slot_seat')) {
          await activePool.query('CREATE UNIQUE INDEX uq_booking_seats_active_slot_seat ON booking_seats (active_slot_seat)').catch((err) => {
            logger.warn(`Could not create uq_booking_seats_active_slot_seat index (${err.message})`);
          });
        }
      }
    } catch (err) {
      logger.warn(`MySQL column alignment check skipped/warn: ${err.message}`);
    }
  }

  return {
    driver: 'mysql',
    databaseName: cfg.name,
    REQUIRED_TABLES,
    ...api,

    /** Connects, verifies DB connectivity, creates/aligns tables and constraints cleanly. */
    async init() {
      let mysql = mysqlModule;
      if (!mysql) {
        try { mysql = require('mysql2/promise'); } catch {
          throw new Error('The "mysql2" package is missing. Run: npm install');
        }
      }

      const poolCfg = buildMysqlPoolConfig(cfg);
      if (pool) {
        await pool.end().catch(() => {});
      }
      pool = mysql.createPool(poolCfg);

      try {
        await pool.query('SELECT 1 AS ok');
      } catch (err) {
        const wrapped = wrapMysqlError(err);
        if (err && (err.code === 'ER_BAD_DB_ERROR' || Number(err.errno) === 1049)) {
          await pool.end().catch(() => {});
          pool = null;
          const baseCfg = {
            host: poolCfg.host,
            port: poolCfg.port,
            user: poolCfg.user,
            password: poolCfg.password,
            connectTimeout: 10000,
            ...(poolCfg.ssl ? { ssl: poolCfg.ssl } : {}),
          };
          try {
            const conn = await mysql.createConnection(baseCfg);
            await conn.query(`CREATE DATABASE IF NOT EXISTS \`${cfg.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
            await conn.end();
          } catch (createErr) {
            throw wrapMysqlError(createErr);
          }
          pool = mysql.createPool(poolCfg);
          await pool.query('SELECT 1 AS ok').catch((pingErr) => { throw wrapMysqlError(pingErr); });
        } else {
          await pool.end().catch(() => {});
          pool = null;
          throw wrapped;
        }
      }

      try {
        for (const statement of schemaStatements({ forSqlite: false, forPostgres: false, includeIndexes: false })) {
          await pool.query(statement);
        }
        await ensureColumnsAndConstraints(pool);
      } catch (err) {
        throw wrapMysqlError(err);
      }

      logger.info(`MySQL connected (${cfg.host}:${cfg.port}/${cfg.name})`);
    },

    async transaction(fn) {
      const activePool = ensurePool();
      let conn;
      try {
        conn = await activePool.getConnection();
      } catch (err) {
        throw wrapMysqlError(err);
      }
      try {
        await conn.beginTransaction();
        const out = await fn(bind(() => conn));
        await conn.commit();
        return out;
      } catch (err) {
        await conn.rollback().catch(() => {});
        throw wrapMysqlError(err);
      } finally {
        conn.release();
      }
    },

    async close() {
      if (pool) {
        await pool.end().catch(() => {});
        pool = null;
      }
    },
  };
}

module.exports = { createMysql, buildMysqlPoolConfig, wrapMysqlError, REQUIRED_TABLES };
