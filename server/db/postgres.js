'use strict';

/**
 * PostgreSQL connection (Supabase / cloud PostgreSQL / local pgAdmin).
 * - Runtime queries & transactions use `DATABASE_URL` (e.g. Supabase Transaction-mode pooler port 6543).
 *   Statements are intentionally unnamed (`client.query(sql, params)` with no `name:`) for PgBouncer/Supavisor compatibility.
 * - Schema creation & non-destructive migrations use `DIRECT_URL` (e.g. Session-mode pooler port 5432) when configured,
 *   then close the migration pool immediately after initialization.
 */
const { schemaStatements, postgresAlterStatements, partialUniqueIndexes } = require('./schema');
const {
  DuplicateKeyError,
  SerializationFailureError,
  DatabaseConstraintError,
  DatabaseUnavailableError,
  DatabaseSchemaError,
} = require('./errors');
const logger = require('../utils/logger');

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new DatabaseUnavailableError(`${label} timed out after ${ms}ms`, { code: 'ETIMEDOUT' });
      reject(err);
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function wrap(err) {
  if (!err) return err;
  if (
    err instanceof DatabaseUnavailableError ||
    err instanceof DuplicateKeyError ||
    err instanceof SerializationFailureError ||
    err instanceof DatabaseConstraintError ||
    err instanceof DatabaseSchemaError
  ) {
    return err;
  }
  const code = String(err.code || '');
  const msg = String(err.message || '');
  const meta = {
    code: code || null,
    constraint: err.constraint || null,
    table: err.table || null,
    column: err.column || null,
  };
  if (code === '23505' || code === 'ER_DUP_ENTRY') {
    return new DuplicateKeyError(err.message, meta);
  }
  if (code === '40001' || code === '40P01') {
    return new SerializationFailureError(err.message, meta);
  }
  if (code === '22001' || code === '22P02' || code === '23502' || code === '23503' || code === '23514' || code === '42501') {
    return new DatabaseConstraintError(err.message, meta);
  }
  if (code === '42P01' || code === '42703' || code === '42883' || code === '42804') {
    return new DatabaseSchemaError(err.message, meta);
  }
  if (
    /^08/.test(code) ||
    ['28P01', '28000', '3D000', 'XX000', '57P01', '57P02', '57P03', '57014', 'ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code) ||
    /timeout|connection terminated|read timeout|connect ETIMEDOUT|tenant or user not found|password authentication failed|ENETUNREACH|EHOSTUNREACH/i.test(msg)
  ) {
    return new DatabaseUnavailableError(err.message, meta);
  }
  if (err && typeof err === 'object') {
    err.table = err.table || meta.table;
    err.column = err.column || meta.column;
    err.constraint = err.constraint || meta.constraint;
  }
  return err;
}

function isTransientReadError(err) {
  const code = String((err && err.code) || '');
  const msg = String((err && err.message) || '');
  return (
    ['57P01', '57P02', '57P03', '08006', '08003', '08001', 'ECONNRESET', 'EPIPE', 'ECONNABORTED'].includes(code) ||
    /connection terminated unexpectedly|Client has encountered a connection error/i.test(msg)
  );
}

function toPgSql(sql) {
  let idx = 0;
  let out = '';
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function buildPgPoolConfig(connCfg, { isDirect = false } = {}) {
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const queryTimeoutMs = Math.max(2000, Math.min(8000, Number(process.env.PG_QUERY_TIMEOUT_MS) || 8000));
  const connectTimeoutMs = isDirect ? 5000 : (isServerless ? 6000 : 8000);
  const serverlessMax = Math.min(10, Math.max(4, Number(process.env.PG_POOL_MAX) || 5));
  return {
    host: connCfg.host,
    port: Number(connCfg.port) || 5432,
    user: connCfg.user,
    password: String(connCfg.password || ''),
    database: connCfg.name || 'postgres',
    max: isDirect ? 1 : (isServerless ? serverlessMax : 10),
    connectionTimeoutMillis: connectTimeoutMs,
    query_timeout: queryTimeoutMs,
    idleTimeoutMillis: isDirect ? 2000 : (isServerless ? 10000 : 30000),
    allowExitOnIdle: isDirect || isServerless,
    ssl: connCfg.ssl ? { rejectUnauthorized: false } : false,
  };
}

const REQUIRED_PARITY_COLS = Object.freeze({
  users: ['id', 'name', 'email', 'password_hash', 'phone', 'phone_key', 'cnic', 'current_address', 'status', 'session_version', 'created_at', 'updated_at'],
  admins: ['id', 'name', 'email', 'password_hash', 'role', 'company', 'terminal', 'phone', 'status', 'created_at', 'updated_at'],
  customer_profiles: ['id', 'user_id', 'city', 'avatar_url', 'notify_booking_email', 'email_verified', 'deleted_at'],
  companies: ['id', 'name', 'type', 'phone', 'email', 'city_headquarters', 'address', 'logo_url', 'status', 'description', 'created_at', 'updated_at'],
  company_admins: ['id', 'admin_id', 'company_id', 'role', 'is_primary', 'created_at'],
  admin_permissions: ['id', 'admin_id', 'permission_key', 'granted', 'updated_by', 'updated_at'],
  terminals: ['id', 'company_id', 'company', 'city', 'name', 'address', 'phone', 'status'],
  routes: ['id', 'company_id', 'mode', 'from_city', 'to_city', 'via', 'distance_km', 'estimated_duration', 'base_price', 'status', 'created_at'],
  route_stops: ['id', 'route_id', 'stop_order', 'city_name', 'terminal_name', 'stopover_minutes', 'offset_minutes'],
  bus_types: ['id', 'name', 'default_layout_type', 'default_rows', 'default_cols', 'description', 'is_system', 'status', 'created_at'],
  bus_seat_layouts: ['id', 'company_id', 'bus_id', 'name', 'bus_type', 'arrangement', 'rows_count', 'cols_count', 'aisle_after_cols', 'driver_position', 'door_position', 'has_upper_deck', 'config_json', 'created_at', 'updated_at'],
  bus_seats: ['id', 'layout_id', 'bus_id', 'seat_number', 'row_no', 'col_no', 'deck', 'category', 'position_type', 'fare_override', 'status', 'lock_reason', 'updated_by', 'updated_at'],
  buses: ['id', 'company_id', 'operator', 'bus_name', 'registration_number', 'model', 'type', 'total_seats', 'seat_layout_id', 'from_city', 'to_city', 'via', 'times', 'classes', 'facilities', 'description', 'image', 'maintenance_status', 'status', 'created_at', 'updated_at'],
  schedules: ['schedule_id', 'company_id', 'bus_id', 'seat_layout_id', 'route_id', 'vehicle_id', 'operator', 'bus_name', 'category', 'seat_layout', 'bus_type', 'from_city', 'to_city', 'via', 'from_terminal', 'to_terminal', 'departure_time', 'arrival_time', 'ticket_price', 'category_fares', 'schedule_date', 'seats_available', 'status', 'created_at', 'updated_at'],
  cars: ['car_id', 'vehicle_id', 'model', 'type', 'seats', 'daily_rate', 'image_2d_url', 'features', 'fares', 'available', 'status'],
  bookings: ['id', 'ticket_number', 'booking_type', 'status', 'company_id', 'bus_id', 'schedule_id', 'slot_key', 'idempotency_key', 'phone_key', 'user_id', 'user_email', 'payment_verified', 'verified_at', 'verified_by', 'is_archived', 'archived_at', 'created_at', 'cancelled_at'],
  booking_seats: ['slot_key', 'seat', 'booking_id', 'active_slot_seat', 'is_active', 'released_at'],
  payments: ['id', 'booking_id', 'company_id', 'customer_profile_id', 'method', 'transaction_ref', 'amount', 'currency', 'status', 'payment_status_note', 'verified_at', 'verified_by', 'created_at', 'updated_at'],
  security_audit_logs: ['id', 'event_type', 'actor_type', 'actor_id', 'company_id', 'entity_type', 'entity_id', 'booking_id', 'created_at'],
});

function buildSurgicalParityStatements(missingTables, missingCols) {
  const statements = [];
  const createTableByName = new Map();
  for (const stmt of schemaStatements({ forPostgres: true, includeIndexes: false })) {
    const m = stmt.match(/^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([A-Za-z0-9_]+)/i);
    if (m) createTableByName.set(m[1].toLowerCase(), stmt);
  }
  for (const tbl of missingTables) {
    const createSql = createTableByName.get(tbl);
    if (createSql) statements.push(createSql);
  }

  const alterByTableCol = new Map();
  for (const alterSql of postgresAlterStatements()) {
    const m = alterSql.match(/^ALTER\s+TABLE\s+([A-Za-z0-9_]+)\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+([A-Za-z0-9_]+)/i);
    if (m) {
      alterByTableCol.set(`${m[1].toLowerCase()}.${m[2].toLowerCase()}`, alterSql);
    }
  }
  const seen = new Set();
  for (const { table, column } of missingCols) {
    const key = `${table}.${column}`;
    const sql = alterByTableCol.get(key);
    if (sql && !seen.has(sql)) {
      seen.add(sql);
      statements.push(sql);
    }
  }

  if (missingTables.includes('booking_seats') || missingCols.some((c) => c.table === 'booking_seats')) {
    const idx = partialUniqueIndexes().find((s) => /uq_booking_seats_active_slot_seat/i.test(s));
    if (idx) statements.push(idx);
  }
  if (missingTables.includes('users') || missingCols.some((c) => c.table === 'users' && c.column === 'phone_key')) {
    const idx = partialUniqueIndexes().find((s) => /idx_users_phone_key/i.test(s));
    if (idx) statements.push(idx);
  }
  return statements;
}

function createPostgres(cfg, { PoolClass = null, autoMigrate = null } = {}) {
  let pool;

  const requirePool = () => {
    if (!pool) {
      throw new DatabaseUnavailableError('PostgreSQL connection pool is not initialized', { code: '08003' });
    }
    return pool;
  };

  const bind = (target, allowReadRetry = false) => ({
    async query(sql, params = []) {
      const pgSql = toPgSql(sql);
      const isReadOnly = allowReadRetry && /^\s*SELECT\b/i.test(pgSql);
      try {
        const res = await target().query(pgSql, params);
        return res.rows;
      } catch (e) {
        if (isReadOnly && isTransientReadError(e)) {
          await new Promise((r) => setTimeout(r, 35));
          try {
            const retryRes = await target().query(pgSql, params);
            return retryRes.rows;
          } catch (retryErr) {
            throw wrap(retryErr);
          }
        }
        throw wrap(e);
      }
    },
    async execute(sql, params = []) {
      try {
        const pgSql = toPgSql(sql);
        const res = await target().query(pgSql, params);
        return { affectedRows: res.rowCount || 0 };
      } catch (e) {
        throw wrap(e);
      }
    },
  });

  const api = bind(requirePool, true);

  return {
    driver: 'postgres',
    isPooled: Boolean(cfg.pgbouncer || Number(cfg.port) === 6543),
    directConfigured: Boolean(cfg.direct),
    ...api,

    /**
     * Initializes the pooled runtime connection (DATABASE_URL / port 6543).
     * Automatic full DDL migrations are skipped on serverless/production cold starts to prevent request timeouts;
     * run migrations explicitly via `RUN_DB_MIGRATIONS=true` or SQL migration files.
     */
    async init() {
      const started = Date.now();
      const PgPool = PoolClass || require('pg').Pool;
      const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
      const isProd = process.env.NODE_ENV === 'production';
      const envMigrate = process.env.RUN_DB_MIGRATIONS;
      const shouldMigrate = autoMigrate !== null
        ? Boolean(autoMigrate)
        : (envMigrate === 'true' || (!isServerless && !isProd && envMigrate !== 'false'));

      const attachErrorHandler = (p, label) => {
        if (p && typeof p.on === 'function') {
          p.on('error', (err) => logger.warn(`PostgreSQL ${label} pool idle error:`, err && err.message ? err.message : err));
        }
      };

      if (pool && typeof pool.end === 'function') {
        await pool.end().catch(() => {});
        pool = undefined;
      }

      pool = new PgPool(buildPgPoolConfig(cfg, { isDirect: false }));
      attachErrorHandler(pool, 'runtime');

      let migrationPool = null;
      if (shouldMigrate) {
        migrationPool = cfg.direct
          ? new PgPool(buildPgPoolConfig(cfg.direct, { isDirect: true }))
          : pool;
        if (migrationPool !== pool) attachErrorHandler(migrationPool, 'migration');
      }

      let autoHealed = false;
      try {
        const runNonDestructiveSchemaSync = async (client) => {
          const statements = schemaStatements({ forPostgres: true, includeIndexes: false });
          for (const statement of statements) {
            if (statement.trim()) {
              await client.query(statement);
            }
          }
          for (const alterSql of postgresAlterStatements()) {
            try {
              await client.query(alterSql);
            } catch (alterErr) {
              const code = String((alterErr && alterErr.code) || '');
              if (code === '0A000' || code === '42701') {
                logger.warn(`Skipped optional schema alter (${code}): ${alterSql}`);
              } else {
                throw alterErr;
              }
            }
          }
          for (const indexSql of partialUniqueIndexes()) {
            try {
              await client.query(indexSql);
            } catch (idxErr) {
              const code = String((idxErr && idxErr.code) || '');
              if (code === '0A000' || code === '42701' || code === '42P07') {
                logger.warn(`Skipped optional index (${code}): ${indexSql}`);
              } else {
                throw idxErr;
              }
            }
          }
        };

        if (shouldMigrate && migrationPool) {
          const migrationClient = await withTimeout(migrationPool.connect(), 8500, 'PostgreSQL migration connect');
          try {
            await withTimeout(migrationClient.query('SELECT 1 AS ok'), 5000, 'PostgreSQL migration health check');
            await runNonDestructiveSchemaSync(migrationClient);
          } finally {
            migrationClient.release();
            if (cfg.direct && migrationPool !== pool && typeof migrationPool.end === 'function') {
              await migrationPool.end().catch(() => {});
            }
          }
        }

        // Verify runtime pooled connectivity (e.g. port 6543 Transaction pooler) with strict bounded timeout
        if (!shouldMigrate || cfg.direct) {
          const runtimeClient = await withTimeout(pool.connect(), 7000, 'PostgreSQL runtime connect');
          try {
            await withTimeout(runtimeClient.query('SELECT 1 AS ok'), 5000, 'PostgreSQL runtime ping');

            // When autoMigrate was left automatic (null) on serverless/prod cold starts, perform a fast
            // 1-query schema parity check so missing columns/tables (e.g. users.phone_key) self-heal cleanly.
            if (autoMigrate === null && !shouldMigrate) {
              const requiredCols = REQUIRED_PARITY_COLS;
              const tableListSql = Object.keys(requiredCols).map((t) => `'${t}'`).join(', ');
              let schemaRows = null;
              try {
                const probeRes = await withTimeout(
                  runtimeClient.query(
                    `SELECT table_name, column_name
                     FROM information_schema.columns
                     WHERE table_schema = 'public'
                       AND table_name IN (${tableListSql})`,
                  ),
                  4000,
                  'PostgreSQL schema parity probe',
                );
                schemaRows = Array.isArray(probeRes && probeRes.rows) ? probeRes.rows : null;
              } catch {
                schemaRows = null; // Mock pools or restricted metadata schemas skip probe cleanly
              }

              if (schemaRows) {
                const colMap = new Map();
                for (const r of schemaRows) {
                  const t = String(r.table_name || '').toLowerCase();
                  const c = String(r.column_name || '').toLowerCase();
                  if (!colMap.has(t)) colMap.set(t, new Set());
                  colMap.get(t).add(c);
                }
                const missingTables = [];
                const missingCols = [];
                for (const [tbl, cols] of Object.entries(requiredCols)) {
                  const present = colMap.get(tbl);
                  if (!present) {
                    missingTables.push(tbl);
                    continue;
                  }
                  for (const col of cols) {
                    if (!present.has(col)) missingCols.push({ table: tbl, column: col });
                  }
                }
                if (missingTables.length > 0 || missingCols.length > 0) {
                  const healStatements = buildSurgicalParityStatements(missingTables, missingCols);
                  if (healStatements.length > 0) {
                    let healPool = pool;
                    let healClient = runtimeClient;
                    if (cfg.direct) {
                      const candidatePool = new PgPool(buildPgPoolConfig(cfg.direct, { isDirect: true }));
                      attachErrorHandler(candidatePool, 'schema-heal');
                      try {
                        healClient = await withTimeout(candidatePool.connect(), 3500, 'PostgreSQL schema-heal connect');
                        healPool = candidatePool;
                      } catch (directErr) {
                        logger.warn('DIRECT_URL unavailable during parity repair; falling back to runtime pool', {
                          code: directErr && directErr.code ? directErr.code : null,
                          message: directErr && directErr.message ? String(directErr.message).slice(0, 120) : null,
                        });
                        if (typeof candidatePool.end === 'function') {
                          await candidatePool.end().catch(() => {});
                        }
                        healPool = pool;
                        healClient = runtimeClient;
                      }
                    }
                    try {
                      for (const sql of healStatements) {
                        try {
                          await withTimeout(healClient.query(sql), 4000, 'PostgreSQL parity repair step');
                        } catch (healStepErr) {
                          const code = String((healStepErr && healStepErr.code) || '');
                          if (code === '0A000' || code === '42701' || code === '42P07' || code === '42501') {
                            logger.warn(`Skipped optional parity repair (${code}): ${sql.slice(0, 80)}`);
                          } else {
                            throw healStepErr;
                          }
                        }
                      }
                      autoHealed = true;
                      logger.warn('PostgreSQL schema parity mismatch detected on cold start and repaired.', {
                        missingTables,
                        missingColumns: missingCols.map((c) => `${c.table}.${c.column}`),
                        statementsRun: healStatements.length,
                        viaDirect: healPool !== pool,
                      });
                    } finally {
                      if (healClient !== runtimeClient) healClient.release();
                      if (healPool !== pool && typeof healPool.end === 'function') {
                        await healPool.end().catch(() => {});
                      }
                    }
                  }
                }
              }
            }
          } finally {
            runtimeClient.release();
          }
        }
      } catch (err) {
        if (migrationPool && migrationPool !== pool && typeof migrationPool.end === 'function') {
          await migrationPool.end().catch(() => {});
        }
        if (pool && typeof pool.end === 'function') {
          await pool.end().catch(() => {});
        }
        pool = undefined;
        const wrapped = wrap(err);
        logger.error('PostgreSQL initialization failed', {
          host: cfg.host,
          port: cfg.port || 5432,
          shouldMigrate,
          durationMs: Date.now() - started,
          code: wrapped && wrapped.code ? wrapped.code : null,
          message: wrapped && wrapped.message ? String(wrapped.message).slice(0, 180) : 'Unknown error',
        });
        throw wrapped;
      }

      const directSummary = (shouldMigrate || autoHealed) && cfg.direct ? `, migrations ${cfg.direct.host}:${cfg.direct.port}/${cfg.direct.name || cfg.name}` : '';
      logger.info(`PostgreSQL connected (runtime ${cfg.host}:${cfg.port || 5432}/${cfg.name}${directSummary}, autoMigrate=${shouldMigrate}, autoHealed=${autoHealed}, ${Date.now() - started}ms)`);
    },

    async transaction(fn) {
      const activePool = requirePool();
      let client;
      try {
        client = await withTimeout(activePool.connect(), 6000, 'PostgreSQL transaction connect');
      } catch (err) {
        throw wrap(err);
      }
      try {
        await client.query('BEGIN');
        const out = await fn(bind(() => client));
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw wrap(err);
      } finally {
        client.release();
      }
    },

    async close() {
      if (pool) {
        const p = pool;
        pool = undefined;
        await p.end();
      }
    },
  };
}

module.exports = { createPostgres, buildPgPoolConfig, toPgSql, mapPgError: wrap, REQUIRED_PARITY_COLS };
