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
    'CREATE INDEX IF NOT EXISTS idx_company_admins_admin ON company_admins (admin_id)',
    'CREATE INDEX IF NOT EXISTS idx_company_admins_company ON company_admins (company_id)',
    'CREATE INDEX IF NOT EXISTS idx_admin_permissions_admin ON admin_permissions (admin_id)',
    'CREATE INDEX IF NOT EXISTS idx_bus_seat_layouts_bus ON bus_seat_layouts (bus_id)',
    'CREATE INDEX IF NOT EXISTS idx_bus_seats_layout ON bus_seats (layout_id)',
    'CREATE INDEX IF NOT EXISTS idx_route_stops_route ON route_stops (route_id)',
    'CREATE INDEX IF NOT EXISTS idx_schedules_company_bus ON schedules (company_id, bus_id)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_company_bus ON bookings (company_id, bus_id)',
    'CREATE INDEX IF NOT EXISTS idx_companies_status_name ON companies (status, name)',
    'CREATE INDEX IF NOT EXISTS idx_buses_company_status ON buses (company_id, status)',
    'CREATE INDEX IF NOT EXISTS idx_schedules_status_route ON schedules (status, from_city, to_city)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_archived_status_created ON bookings (is_archived, status, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_travel_date ON bookings (travel_date, is_archived)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings (user_id, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_payments_status_created ON payments (status, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_payments_company_status ON payments (company_id, status)',
    'CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON security_audit_logs (created_at)',
    'CREATE INDEX IF NOT EXISTS idx_audit_logs_company_created ON security_audit_logs (company_id, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_users_phone_key ON users (phone_key)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_phone_archived ON bookings (phone_key, is_archived, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_bookings_user_email_archived ON bookings (user_email, is_archived, created_at)',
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
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS route_id VARCHAR(36) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS schedule_id VARCHAR(64) NULL',
    'ALTER TABLE bookings ALTER COLUMN company_id TYPE VARCHAR(64)',
    'ALTER TABLE bookings ALTER COLUMN bus_id TYPE VARCHAR(64)',
    'ALTER TABLE bookings ALTER COLUMN schedule_id TYPE VARCHAR(64)',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slot_key VARCHAR(150) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(80) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_profile_id VARCHAR(64) NULL',
    'ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_verified INT NOT NULL DEFAULT 0',
    'ALTER TABLE bookings ALTER COLUMN payment_verified SET DEFAULT 0',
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
    'ALTER TABLE seat_locks ALTER COLUMN user_id TYPE VARCHAR(64)',
    'ALTER TABLE tickets ALTER COLUMN ticket_number TYPE VARCHAR(40)',
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS role VARCHAR(30) NOT NULL DEFAULT 'super_admin'",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS company VARCHAR(80) NOT NULL DEFAULT 'All'",
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS terminal VARCHAR(100) NOT NULL DEFAULT 'All'",
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS phone VARCHAR(25) NULL',
    "ALTER TABLE admins ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL',
    'ALTER TABLE admins ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL',
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_key VARCHAR(25) NULL',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INT NOT NULL DEFAULT 1',
    'ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS city VARCHAR(80) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS gender VARCHAR(24) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS date_of_birth VARCHAR(10) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR(30) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS avatar_path VARCHAR(255) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS notify_booking_email INT NOT NULL DEFAULT 1',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS notify_booking_sms INT NOT NULL DEFAULT 1',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS notify_promo_updates INT NOT NULL DEFAULT 0',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS email_verified INT NOT NULL DEFAULT 1',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS pending_email VARCHAR(120) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS pending_email_code_hash VARCHAR(128) NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS pending_email_expires_at BIGINT NULL',
    'ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS deleted_at VARCHAR(30) NULL',
    'ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS is_active INT NOT NULL DEFAULT 1',
    'ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS released_at VARCHAR(30) NULL',
    'ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS active_slot_seat VARCHAR(180) NULL',
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS type VARCHAR(50) NOT NULL DEFAULT \'Bus Service\'',
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS phone VARCHAR(30) NULL',
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS email VARCHAR(120) NULL',
    "ALTER TABLE companies ADD COLUMN IF NOT EXISTS city_headquarters VARCHAR(60) NOT NULL DEFAULT 'Quetta'",
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS address TEXT NULL',
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo_url TEXT NULL',
    "ALTER TABLE companies ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS description TEXT NULL',
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL',
    'ALTER TABLE companies ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL',
    'ALTER TABLE routes ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    "ALTER TABLE routes ADD COLUMN IF NOT EXISTS mode VARCHAR(20) NOT NULL DEFAULT 'bus'",
    'ALTER TABLE routes ADD COLUMN IF NOT EXISTS via VARCHAR(60) NULL',
    'ALTER TABLE routes ADD COLUMN IF NOT EXISTS distance_km INT NULL',
    'ALTER TABLE routes ADD COLUMN IF NOT EXISTS estimated_duration VARCHAR(40) NULL',
    'ALTER TABLE routes ADD COLUMN IF NOT EXISTS base_price INT NOT NULL DEFAULT 0',
    "ALTER TABLE routes ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE routes ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL',
    'ALTER TABLE routes ALTER COLUMN company_id TYPE VARCHAR(64)',
    'ALTER TABLE route_stops ADD COLUMN IF NOT EXISTS stop_order INT NOT NULL DEFAULT 1',
    "ALTER TABLE route_stops ADD COLUMN IF NOT EXISTS city_name VARCHAR(60) NOT NULL DEFAULT ''",
    'ALTER TABLE route_stops ADD COLUMN IF NOT EXISTS terminal_name VARCHAR(120) NULL',
    'ALTER TABLE route_stops ADD COLUMN IF NOT EXISTS stopover_minutes INT NOT NULL DEFAULT 15',
    'ALTER TABLE route_stops ADD COLUMN IF NOT EXISTS offset_minutes INT NOT NULL DEFAULT 0',
    "ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS default_layout_type VARCHAR(30) NOT NULL DEFAULT '2x2'",
    'ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS default_rows INT NOT NULL DEFAULT 8',
    'ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS default_cols INT NOT NULL DEFAULT 4',
    'ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS description TEXT NULL',
    'ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS is_system INT NOT NULL DEFAULT 0',
    "ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    "ALTER TABLE bus_types ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NOT NULL DEFAULT ''",
    'ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    'ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL',
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS name VARCHAR(100) NOT NULL DEFAULT 'Bus Layout'",
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS bus_type VARCHAR(60) NOT NULL DEFAULT 'Business Class'",
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS arrangement VARCHAR(30) NOT NULL DEFAULT '2x2'",
    'ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS rows_count INT NOT NULL DEFAULT 8',
    'ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS cols_count INT NOT NULL DEFAULT 4',
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS aisle_after_cols TEXT NOT NULL DEFAULT '[2]'",
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS driver_position VARCHAR(20) NOT NULL DEFAULT 'left'",
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS door_position VARCHAR(20) NOT NULL DEFAULT 'left'",
    'ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS has_upper_deck INT NOT NULL DEFAULT 0',
    'ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS config_json TEXT NULL',
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NOT NULL DEFAULT ''",
    "ALTER TABLE bus_seat_layouts ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NOT NULL DEFAULT ''",
    'ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL',
    "ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS seat_number VARCHAR(20) NOT NULL DEFAULT ''",
    'ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS row_no INT NOT NULL DEFAULT 1',
    'ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS col_no INT NOT NULL DEFAULT 1',
    "ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS deck VARCHAR(20) NOT NULL DEFAULT 'main'",
    "ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS category VARCHAR(30) NOT NULL DEFAULT 'Standard'",
    "ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS position_type VARCHAR(20) NOT NULL DEFAULT 'window'",
    'ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS fare_override INT NULL',
    "ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'Available'",
    'ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS lock_reason TEXT NULL',
    'ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS updated_by VARCHAR(120) NULL',
    "ALTER TABLE bus_seats ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NOT NULL DEFAULT ''",
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS operator VARCHAR(100) NOT NULL DEFAULT ''",
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS bus_name VARCHAR(100) NULL',
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS registration_number VARCHAR(40) NULL',
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS model VARCHAR(80) NULL',
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS type VARCHAR(50) NOT NULL DEFAULT 'Business Class'",
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS total_seats INT NOT NULL DEFAULT 32',
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS seat_layout_id VARCHAR(64) NULL',
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS from_city VARCHAR(40) NOT NULL DEFAULT ''",
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS to_city VARCHAR(40) NOT NULL DEFAULT ''",
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS via VARCHAR(60) NULL',
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS times TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS classes TEXT NOT NULL DEFAULT '[]'",
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS facilities TEXT NULL',
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS description TEXT NULL',
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS image TEXT NULL',
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS maintenance_status VARCHAR(30) NOT NULL DEFAULT 'Operational'",
    "ALTER TABLE buses ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL',
    'ALTER TABLE buses ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL',
    'ALTER TABLE buses ALTER COLUMN image TYPE TEXT',
    'ALTER TABLE buses ALTER COLUMN company_id TYPE VARCHAR(64)',
    'ALTER TABLE buses ALTER COLUMN seat_layout_id TYPE VARCHAR(64)',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS seat_layout_id VARCHAR(64) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS route_id VARCHAR(64) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(64) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS via VARCHAR(60) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS category_fares TEXT NULL',
    "ALTER TABLE schedules ADD COLUMN IF NOT EXISTS schedule_date VARCHAR(20) NOT NULL DEFAULT 'daily'",
    "ALTER TABLE schedules ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL',
    'ALTER TABLE schedules ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL',
    'ALTER TABLE schedules ALTER COLUMN company_id TYPE VARCHAR(64)',
    'ALTER TABLE schedules ALTER COLUMN bus_id TYPE VARCHAR(64)',
    'ALTER TABLE schedules ALTER COLUMN seat_layout_id TYPE VARCHAR(64)',
    'ALTER TABLE schedules ALTER COLUMN route_id TYPE VARCHAR(64)',
    'ALTER TABLE schedules ALTER COLUMN vehicle_id TYPE VARCHAR(64)',
    'ALTER TABLE cars ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL',
    'ALTER TABLE cars ADD COLUMN IF NOT EXISTS image_2d_url TEXT NULL',
    "ALTER TABLE cars ADD COLUMN IF NOT EXISTS features TEXT NOT NULL DEFAULT '[]'",
    'ALTER TABLE cars ADD COLUMN IF NOT EXISTS fares TEXT NULL',
    'ALTER TABLE cars ADD COLUMN IF NOT EXISTS available INT NOT NULL DEFAULT 1',
    "ALTER TABLE cars ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE terminals ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    "ALTER TABLE terminals ADD COLUMN IF NOT EXISTS company VARCHAR(100) NOT NULL DEFAULT ''",
    "ALTER TABLE terminals ADD COLUMN IF NOT EXISTS city VARCHAR(60) NOT NULL DEFAULT ''",
    "ALTER TABLE terminals ADD COLUMN IF NOT EXISTS name VARCHAR(100) NOT NULL DEFAULT ''",
    'ALTER TABLE terminals ADD COLUMN IF NOT EXISTS address TEXT NULL',
    'ALTER TABLE terminals ADD COLUMN IF NOT EXISTS phone VARCHAR(30) NULL',
    "ALTER TABLE terminals ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active'",
    'ALTER TABLE terminals ALTER COLUMN company_id TYPE VARCHAR(64)',
    'ALTER TABLE payments ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    'ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_status_note TEXT NULL',
    'ALTER TABLE payments ALTER COLUMN company_id TYPE VARCHAR(64)',
    'ALTER TABLE security_audit_logs ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL',
    'ALTER TABLE security_audit_logs ADD COLUMN IF NOT EXISTS entity_type VARCHAR(40) NULL',
    'ALTER TABLE security_audit_logs ADD COLUMN IF NOT EXISTS entity_id VARCHAR(64) NULL',
    'ALTER TABLE security_audit_logs ALTER COLUMN company_id TYPE VARCHAR(64)',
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
