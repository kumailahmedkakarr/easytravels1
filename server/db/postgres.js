'use strict';

/**
 * PostgreSQL connection (Supabase / cloud PostgreSQL / local pgAdmin).
 * - Runtime queries & transactions use `DATABASE_URL` (e.g. Supabase Transaction-mode pooler port 6543).
 *   Statements are intentionally unnamed (`client.query(sql, params)` with no `name:`) for PgBouncer/Supavisor compatibility.
 * - Schema creation & non-destructive migrations use `DIRECT_URL` (e.g. Session-mode pooler port 5432) when configured,
 *   then close the migration pool immediately after initialization.
 */
const { schemaStatements, postgresAlterStatements, partialUniqueIndexes } = require('./schema');
const { DuplicateKeyError } = require('./errors');
const logger = require('../utils/logger');

const wrap = (err) => (err && (err.code === '23505' || err.code === 'ER_DUP_ENTRY') ? new DuplicateKeyError(err.message) : err);

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function buildPgPoolConfig(connCfg, { isDirect = false } = {}) {
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  return {
    host: connCfg.host,
    port: Number(connCfg.port) || 5432,
    user: connCfg.user,
    password: String(connCfg.password || ''),
    database: connCfg.name || 'postgres',
    max: isDirect ? 1 : (isServerless ? 3 : 10),
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: isDirect ? 5000 : (isServerless ? 10000 : 30000),
    allowExitOnIdle: isDirect || isServerless,
    ssl: connCfg.ssl ? { rejectUnauthorized: false } : false,
  };
}

function createPostgres(cfg, { PoolClass = null } = {}) {
  let pool;

  const bind = (target) => ({
    async query(sql, params = []) {
      try {
        const pgSql = toPgSql(sql);
        const res = await target().query(pgSql, params);
        return res.rows;
      } catch (e) {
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

  const api = bind(() => pool);

  return {
    driver: 'postgres',
    isPooled: Boolean(cfg.pgbouncer || Number(cfg.port) === 6543),
    directConfigured: Boolean(cfg.direct),
    ...api,

    /** Runs safe schema creation & non-destructive migrations via DIRECT_URL (if set) and initializes the runtime pool. */
    async init() {
      const PgPool = PoolClass || require('pg').Pool;
      const attachErrorHandler = (p, label) => {
        if (p && typeof p.on === 'function') {
          p.on('error', (err) => logger.warn(`PostgreSQL ${label} pool idle error:`, err && err.message ? err.message : err));
        }
      };

      pool = new PgPool(buildPgPoolConfig(cfg, { isDirect: false }));
      attachErrorHandler(pool, 'runtime');

      const migrationPool = cfg.direct
        ? new PgPool(buildPgPoolConfig(cfg.direct, { isDirect: true }))
        : pool;
      if (migrationPool !== pool) attachErrorHandler(migrationPool, 'migration');

      try {
        const migrationClient = await migrationPool.connect();
        try {
          await migrationClient.query('SELECT 1 AS ok');
          const statements = schemaStatements({ forPostgres: true, includeIndexes: false });
          for (const statement of statements) {
            if (statement.trim()) {
              await migrationClient.query(statement);
            }
          }
          for (const alterSql of postgresAlterStatements()) {
            await migrationClient.query(alterSql);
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

        // Verify runtime pooled connectivity (e.g. port 6543 Transaction pooler)
        if (cfg.direct) {
          const runtimeClient = await pool.connect();
          try {
            await runtimeClient.query('SELECT 1 AS ok');
          } finally {
            runtimeClient.release();
          }
        }
      } catch (err) {
        if (pool && typeof pool.end === 'function') {
          await pool.end().catch(() => {});
        }
        pool = undefined;
        throw err;
      }

      const directSummary = cfg.direct ? `, migrations ${cfg.direct.host}:${cfg.direct.port}/${cfg.direct.name || cfg.name}` : '';
      logger.info(`PostgreSQL connected (runtime ${cfg.host}:${cfg.port || 5432}/${cfg.name}${directSummary})`);
    },

    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(bind(() => client));
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },

    async close() {
      if (pool) await pool.end();
    },
  };
}

module.exports = { createPostgres, buildPgPoolConfig, toPgSql };
