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
    ['28P01', '28000', '3D000', 'XX000', '57P01', '57P02', '57P03', '57014', 'ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE'].includes(code) ||
    /timeout|connection terminated|read timeout|connect ETIMEDOUT|tenant or user not found|password authentication failed/i.test(msg)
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
  const queryTimeoutMs = Math.max(2000, Number(process.env.PG_QUERY_TIMEOUT_MS) || 8000);
  const connectTimeoutMs = isDirect ? 8000 : (isServerless ? 5000 : 8000);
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
     * Automatic DDL migrations are skipped on serverless/production cold starts to prevent request timeouts;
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

      try {
        if (shouldMigrate && migrationPool) {
          const migrationClient = await withTimeout(migrationPool.connect(), 8500, 'PostgreSQL migration connect');
          try {
            await withTimeout(migrationClient.query('SELECT 1 AS ok'), 5000, 'PostgreSQL migration health check');
            const statements = schemaStatements({ forPostgres: true, includeIndexes: false });
            for (const statement of statements) {
              if (statement.trim()) {
                await migrationClient.query(statement);
              }
            }
            for (const alterSql of postgresAlterStatements()) {
              try {
                await migrationClient.query(alterSql);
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
              await migrationClient.query(indexSql);
            }
          } finally {
            migrationClient.release();
            if (cfg.direct && migrationPool !== pool && typeof migrationPool.end === 'function') {
              await migrationPool.end().catch(() => {});
            }
          }
        }

        // Verify runtime pooled connectivity (e.g. port 6543 Transaction pooler) with strict bounded timeout
        if (!shouldMigrate || cfg.direct) {
          const runtimeClient = await withTimeout(pool.connect(), 6000, 'PostgreSQL runtime connect');
          try {
            await withTimeout(runtimeClient.query('SELECT 1 AS ok'), 5000, 'PostgreSQL runtime ping');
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

      const directSummary = shouldMigrate && cfg.direct ? `, migrations ${cfg.direct.host}:${cfg.direct.port}/${cfg.direct.name || cfg.name}` : '';
      logger.info(`PostgreSQL connected (runtime ${cfg.host}:${cfg.port || 5432}/${cfg.name}${directSummary}, autoMigrate=${shouldMigrate}, ${Date.now() - started}ms)`);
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

module.exports = { createPostgres, buildPgPoolConfig, toPgSql, mapPgError: wrap };
