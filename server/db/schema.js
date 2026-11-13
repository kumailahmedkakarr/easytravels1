'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Partial unique indexes supported natively by both PostgreSQL and SQLite 3.8+. */
function partialUniqueIndexes() {
  return [
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_seats_active_slot_seat ON booking_seats (slot_key, seat) WHERE is_active = 1',
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_seats_booked_slot_seat ON seats (slot_key, seat_number) WHERE status = 'Booked'",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_ticket_number_nonempty ON bookings (UPPER(TRIM(ticket_number))) WHERE ticket_number IS NOT NULL AND TRIM(ticket_number) <> '' AND is_archived = 0",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_transaction_id_nonempty ON bookings (LOWER(TRIM(transaction_id))) WHERE transaction_id IS NOT NULL AND TRIM(transaction_id) <> '' AND status <> 'Rejected' AND is_archived = 0",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_idempotency_key_nonempty ON bookings (LOWER(TRIM(idempotency_key))) WHERE idempotency_key IS NOT NULL AND TRIM(idempotency_key) <> '' AND is_archived = 0",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_transaction_ref_nonempty ON payments (LOWER(TRIM(transaction_ref))) WHERE transaction_ref IS NOT NULL AND TRIM(transaction_ref) <> '' AND status <> 'Rejected'",
  ];
}

/** Splits schema.sql into single statements (comments removed). */
function schemaStatements({ forSqlite = false, forPostgres = false, includeIndexes = true } = {}) {
  let sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n');
  if (forSqlite || forPostgres) {
    sql = sql.replace(/ENGINE=\w+ DEFAULT CHARSET=\w+/g, '');
    sql = sql.replace(/DOUBLE NULL/g, 'DOUBLE PRECISION NULL');
  }
  const statements = sql.split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
  if (includeIndexes && (forSqlite || forPostgres)) {
    statements.push(...partialUniqueIndexes());
  }
  return statements;
}

/**
 * Non-destructive PostgreSQL schema migrations run over DIRECT_URL (port 5432)
 * so existing Supabase/Postgres tables receive new columns and wider VARCHARs without data loss.
 */
function postgresAlterStatements() {
  return [
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS ticket_number VARCHAR(40) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS via VARCHAR(60) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS class_label VARCHAR(80) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS phone_key VARCHAR(25) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(80) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS user_email VARCHAR(120) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_lat DOUBLE PRECISION NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_lng DOUBLE PRECISION NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_at VARCHAR(30) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS route_id VARCHAR(36) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS schedule_id VARCHAR(36) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slot_key VARCHAR(150) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(80) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_profile_id VARCHAR(64) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_verified INT NOT NULL DEFAULT 1',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_at VARCHAR(30) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_by VARCHAR(120) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS is_archived INT NOT NULL DEFAULT 0',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS archived_at VARCHAR(30) NULL',
    'ALTER TABLE bookings ALTER COLUMN ticket_number TYPE VARCHAR(40)',
    'ALTER TABLE bookings ALTER COLUMN status TYPE VARCHAR(40)',
    'ALTER TABLE bookings ALTER COLUMN operator_id TYPE VARCHAR(60)',
    'ALTER TABLE bookings ALTER COLUMN operator_name TYPE VARCHAR(100)',
    'ALTER TABLE bookings ALTER COLUMN from_city TYPE VARCHAR(60)',
    'ALTER TABLE bookings ALTER COLUMN to_city TYPE VARCHAR(60)',
    'ALTER TABLE bookings ALTER COLUMN via TYPE VARCHAR(60)',
    'ALTER TABLE bookings ALTER COLUMN dep_time TYPE VARCHAR(60)',
    'ALTER TABLE bookings ALTER COLUMN contact_name TYPE VARCHAR(100)',
    'ALTER TABLE bookings ALTER COLUMN contact_cnic TYPE VARCHAR(25)',
    'ALTER TABLE bookings ALTER COLUMN contact_phone TYPE VARCHAR(30)',
    'ALTER TABLE bookings ALTER COLUMN phone_key TYPE VARCHAR(25)',
    'ALTER TABLE bookings ALTER COLUMN current_city TYPE VARCHAR(80)',
    'ALTER TABLE bookings ALTER COLUMN payment_method TYPE VARCHAR(40)',
    'ALTER TABLE bookings ALTER COLUMN user_id TYPE VARCHAR(64)',
    'ALTER TABLE bookings ALTER COLUMN customer_profile_id TYPE VARCHAR(64)',
    'ALTER TABLE users ALTER COLUMN id TYPE VARCHAR(64)',
    'ALTER TABLE customer_profiles ALTER COLUMN id TYPE VARCHAR(64)',
    'ALTER TABLE customer_profiles ALTER COLUMN user_id TYPE VARCHAR(64)',
    'ALTER TABLE seat_locks ALTER COLUMN user_id TYPE VARCHAR(64)',
    'ALTER TABLE payments ALTER COLUMN customer_profile_id TYPE VARCHAR(64)',
    'ALTER TABLE tickets ALTER COLUMN customer_profile_id TYPE VARCHAR(64)',
    'ALTER TABLE tickets ALTER COLUMN ticket_number TYPE VARCHAR(40)',
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS role VARCHAR(30) NOT NULL DEFAULT 'super_admin'",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS company VARCHAR(80) NOT NULL DEFAULT 'All'",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS terminal VARCHAR(100) NOT NULL DEFAULT 'All'",
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS phone VARCHAR(25) NULL',
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL',
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL',
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS is_active INT NOT NULL DEFAULT 1',
    'ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS released_at VARCHAR(30) NULL',
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS route_id VARCHAR(36) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS via VARCHAR(60) NULL',
    "ALTER TABLE schedules ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE cars ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL',
    'ALTER TABLE cars ADD COLUMN IF NOT EXISTS fares TEXT NULL',
    "ALTER TABLE cars ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE terminals ADD COLUMN IF NOT EXISTS company_id VARCHAR(36) NULL',
  ];
}

/** Loads ordered Supabase PostgreSQL migration files from /supabase/migrations. */
function loadSupabaseMigrations() {
  const dir = path.join(__dirname, '..', '..', 'supabase', 'migrations');
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir)
    .filter((f) => /^\d+_.*\.sql$/i.test(f))
    .sort();
  return files.map((filename) => {
    const fullPath = path.join(dir, filename);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    const version = filename.replace(/\.sql$/i, '');
    return { version, filename, fullPath, sql, checksum };
  });
}

module.exports = {
  schemaStatements,
  postgresAlterStatements,
  partialUniqueIndexes,
  loadSupabaseMigrations,
};
