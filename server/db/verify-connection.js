'use strict';

/**
 * Non-destructive database connectivity & read/write verifier.
 * Usage:
 *   DATABASE_URL="postgresql://..." DIRECT_URL="postgresql://..." npm run db:verify
 * - Never prints credentials or URLs.
 * - Never deletes or alters existing user records (performs write+read test inside a rolled-back transaction).
 */
const config = require('../config');
const { createPostgres, buildPgPoolConfig } = require('./postgres');
const { createSqlStore } = require('./sql-store');

async function verifyPostgres() {
  const { Pool } = require('pg');
  const results = {
    driver: 'postgres',
    runtimeHost: `${config.db.host}:${config.db.port}/${config.db.name}`,
    directConfigured: Boolean(config.directDb),
    directHost: config.directDb ? `${config.directDb.host}:${config.directDb.port}/${config.directDb.name}` : null,
    directConnect: null,
    runtimeConnect: false,
    schemaInit: false,
    readCheck: null,
    transactionalWriteReadRollback: false,
  };

  if (config.directDb) {
    const directPool = new Pool(buildPgPoolConfig(config.directDb, { isDirect: true }));
    try {
      const res = await directPool.query('SELECT current_database() AS db_name, version() AS pg_version');
      results.directConnect = { ok: true, database: res.rows[0].db_name };
    } finally {
      await directPool.end().catch(() => {});
    }
  }

  const pgAdapter = createPostgres(
    { ...config.db, direct: config.directDb },
    { autoMigrate: process.env.RUN_DB_MIGRATIONS === 'true' },
  );
  const store = createSqlStore(pgAdapter);
  try {
    await store.init();
    results.schemaInit = process.env.RUN_DB_MIGRATIONS === 'true' ? 'migrated' : 'skipped-existing-schema';

    const ping = await store.ping();
    results.runtimeConnect = Boolean(ping.connected);

    const bookingsCount = await store.countBookings();
    const admins = await store.listAdmins();
    results.readCheck = { bookingsCount, adminsCount: admins.length };

    // Non-destructive transactional write + read check: rolled back immediately so zero records are persisted or deleted.
    const probeId = `verify-${Date.now()}`;
    try {
      await pgAdapter.transaction(async (tx) => {
        await tx.execute(
          'INSERT INTO security_audit_logs (id, event_type, actor_type, actor_id, booking_id, ip_address, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [probeId, 'db_verify_probe', 'system', 'verify-script', null, '127.0.0.1', '{"probe":true}', new Date().toISOString()],
        );
        const rows = await tx.query('SELECT id, event_type FROM security_audit_logs WHERE id = ?', [probeId]);
        if (!rows.length || rows[0].event_type !== 'db_verify_probe') {
          throw new Error('Failed to read back probe row inside transaction');
        }
        throw Object.assign(new Error('ROLLBACK_PROBE'), { isProbeRollback: true });
      });
    } catch (err) {
      if (!err || !err.isProbeRollback) throw err;
    }

    const leaked = await pgAdapter.query('SELECT id FROM security_audit_logs WHERE id = ?', [probeId]);
    if (leaked.length !== 0) {
      throw new Error('Transaction rollback failed to clean up probe row');
    }
    results.transactionalWriteReadRollback = true;
    return results;
  } finally {
    await store.close().catch(() => {});
  }
}

async function main() {
  if (config.dbDriver === 'memory') {
    console.log(JSON.stringify({
      ok: false,
      reason: 'DATABASE_URL / DIRECT_URL are not set in this environment (active driver: memory).',
      hint: 'Set DATABASE_URL and DIRECT_URL (e.g. via Vercel env pull or shell env) and re-run npm run db:verify.',
    }, null, 2));
    process.exitCode = 0;
    return;
  }

  if (config.dbDriver === 'postgres' || config.dbDriver === 'postgresql') {
    const report = await verifyPostgres();
    console.log(JSON.stringify({ ok: true, ...report }, null, 2));
    return;
  }

  const { createStore } = require('./index');
  const store = createStore();
  await store.init();
  const ping = await store.ping();
  const bookingsCount = await store.countBookings();
  await store.close();
  console.log(JSON.stringify({ ok: Boolean(ping.connected), ...ping, bookingsCount }, null, 2));
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Database verification failed:', err.message);
    process.exitCode = 1;
  });
}

module.exports = { verifyPostgres };
