'use strict';

const fs = require('fs');
const path = require('path');

/** Splits schema.sql into single statements (comments removed). */
function schemaStatements({ forSqlite = false, forPostgres = false } = {}) {
  let sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n');
  if (forSqlite || forPostgres) {
    sql = sql.replace(/ENGINE=\w+ DEFAULT CHARSET=\w+/g, '');
    sql = sql.replace(/DOUBLE NULL/g, 'DOUBLE PRECISION NULL');
  }
  return sql.split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
}

/**
 * Non-destructive PostgreSQL schema migrations run over DIRECT_URL (port 5432)
 * so existing Supabase/Postgres tables receive new columns and wider VARCHARs without data loss.
 */
function postgresAlterStatements() {
  return [
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_verified INT NOT NULL DEFAULT 1',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_at VARCHAR(30) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_by VARCHAR(120) NULL',
    'ALTER TABLE bookings ALTER COLUMN status TYPE VARCHAR(40)',
    'ALTER TABLE bookings ALTER COLUMN dep_time TYPE VARCHAR(60)',
    'ALTER TABLE bookings ALTER COLUMN payment_method TYPE VARCHAR(40)',
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS role VARCHAR(30) NOT NULL DEFAULT 'super_admin'",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS company VARCHAR(80) NOT NULL DEFAULT 'All'",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS terminal VARCHAR(100) NOT NULL DEFAULT 'All'",
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS phone VARCHAR(25) NULL',
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL',
  ];
}

module.exports = { schemaStatements, postgresAlterStatements };
