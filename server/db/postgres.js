'use strict';

/**
 * PostgreSQL connection (used when connecting to pgAdmin / PostgreSQL databases).
 * Works with local pgAdmin PostgreSQL instances or cloud providers (Neon, Supabase, Render, Aiven, AWS RDS).
 */
const { schemaStatements } = require('./schema');
const { DuplicateKeyError } = require('./errors');
const logger = require('../utils/logger');

const wrap = (err) => (err && (err.code === '23505' || err.code === 'ER_DUP_ENTRY') ? new DuplicateKeyError(err.message) : err);

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function createPostgres(cfg) {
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
    ...api,

    /** Connects and creates tables if they do not exist yet. */
    async init() {
      const { Pool } = require('pg');

      const poolConfig = {
        host: cfg.host,
        port: cfg.port || 5432,
        user: cfg.user,
        password: String(cfg.password || ''),
        database: cfg.name || 'postgres',
        max: process.env.VERCEL ? 3 : 10,
        connectionTimeoutMillis: 15000,
        idleTimeoutMillis: 30000,
        ssl: cfg.ssl ? { rejectUnauthorized: false } : false,
      };

      pool = new Pool(poolConfig);

      // Verify connection
      const client = await pool.connect();
      try {
        const statements = schemaStatements({ forPostgres: true });
        for (const statement of statements) {
          if (statement.trim()) {
            await client.query(statement);
          }
        }
        logger.info(`PostgreSQL connected (${cfg.host}:${cfg.port || 5432}/${cfg.name})`);
      } finally {
        client.release();
      }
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

module.exports = { createPostgres };
