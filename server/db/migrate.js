'use strict';

/**
 * Applies ordered non-destructive SQL migrations from /supabase/migrations/*.sql
 * using DIRECT_URL (port 5432) and records applied versions in schema_migrations.
 * Usage:
 *   DATABASE_URL="..." DIRECT_URL="..." npm run db:migrate
 */
const config = require('../config');
const { buildPgPoolConfig } = require('./postgres');
const { schemaStatements, postgresAlterStatements, partialUniqueIndexes, loadSupabaseMigrations } = require('./schema');

async function runMigrations() {
  if (config.dbDriver !== 'postgres' && config.dbDriver !== 'postgresql') {
    console.log(`Active DB_DRIVER=${config.dbDriver}; SQL migrations only target PostgreSQL/Supabase.`);
    return { applied: [], skipped: [] };
  }

  const targetCfg = config.directDb || config.db;
  const { Pool } = require('pg');
  const pool = new Pool(buildPgPoolConfig(targetCfg, { isDirect: true }));
  const applied = [];
  const skipped = [];

  try {
    const client = await pool.connect();
    try {
      await client.query('SELECT 1 AS ok');
      for (const stmt of schemaStatements({ forPostgres: true, includeIndexes: false })) {
        if (stmt.trim()) await client.query(stmt);
      }

      const existingRows = await client.query('SELECT version FROM schema_migrations');
      const existingVersions = new Set(existingRows.rows.map((r) => String(r.version)));

      const migrations = loadSupabaseMigrations();
      for (const m of migrations) {
        if (existingVersions.has(m.version)) {
          skipped.push(m.filename);
          continue;
        }
        await client.query(m.sql);
        await client.query(
          `INSERT INTO schema_migrations (version, description, checksum, applied_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (version) DO NOTHING`,
          [m.version, `Applied via db:migrate (${m.filename})`, m.checksum, new Date().toISOString()],
        );
        applied.push(m.filename);
      }

      for (const alterSql of postgresAlterStatements()) {
        try {
          await client.query(alterSql);
        } catch (err) {
          const code = String((err && err.code) || '');
          if (code !== '0A000' && code !== '42701') throw err;
        }
      }
      for (const indexSql of partialUniqueIndexes()) {
        await client.query(indexSql);
      }
    } finally {
      client.release();
    }
    return { applied, skipped, host: `${targetCfg.host}:${targetCfg.port}/${targetCfg.name || config.db.name}` };
  } finally {
    await pool.end().catch(() => {});
  }
}

if (require.main === module) {
  runMigrations()
    .then((res) => {
      console.log(JSON.stringify({ ok: true, ...res }, null, 2));
    })
    .catch((err) => {
      console.error('Migration failed:', err.code || '', err.message);
      process.exitCode = 1;
    });
}

module.exports = { runMigrations };
