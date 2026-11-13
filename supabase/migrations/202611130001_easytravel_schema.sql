-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0001: Complete Core Schema
-- Non-destructive DDL only (zero DROP / TRUNCATE / DELETE statements).
-- Covers: customer profiles, admins, companies, terminals, routes, vehicles,
-- buses, cars, schedules, popular routes, bookings, passengers, seats,
-- booking_seats, seat_locks, payments, tickets, ticket_otps,
-- security_audit_logs, messages, settings, and schema_migrations.
-- ============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(80) NOT NULL PRIMARY KEY,
  description TEXT NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  applied_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS admins (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'super_admin',
  company VARCHAR(80) NOT NULL DEFAULT 'All',
  terminal VARCHAR(100) NOT NULL DEFAULT 'All',
  phone VARCHAR(25) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NULL,
  updated_at VARCHAR(30) NULL
);

ALTER TABLE admins ADD COLUMN IF NOT EXISTS role VARCHAR(30) NOT NULL DEFAULT 'super_admin';
ALTER TABLE admins ADD COLUMN IF NOT EXISTS company VARCHAR(80) NOT NULL DEFAULT 'All';
ALTER TABLE admins ADD COLUMN IF NOT EXISTS terminal VARCHAR(100) NOT NULL DEFAULT 'All';
ALTER TABLE admins ADD COLUMN IF NOT EXISTS phone VARCHAR(25) NULL;
ALTER TABLE admins ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active';
ALTER TABLE admins ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL;
ALTER TABLE admins ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  cnic VARCHAR(20) NOT NULL UNIQUE,
  current_address TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NOT NULL
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active';

CREATE TABLE IF NOT EXISTS customer_profiles (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL UNIQUE REFERENCES users(id) ON UPDATE CASCADE,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  phone VARCHAR(25) NOT NULL,
  phone_key VARCHAR(20) NOT NULL,
  cnic VARCHAR(20) NOT NULL UNIQUE,
  current_address TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  type VARCHAR(50) NOT NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(120) NULL,
  city_headquarters VARCHAR(60) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  description TEXT NULL
);

CREATE TABLE IF NOT EXISTS terminals (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  company_id VARCHAR(36) NULL REFERENCES companies(id) ON UPDATE CASCADE,
  company VARCHAR(100) NOT NULL,
  city VARCHAR(60) NOT NULL,
  name VARCHAR(100) NOT NULL,
  address TEXT NULL,
  phone VARCHAR(30) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
);

ALTER TABLE terminals ADD COLUMN IF NOT EXISTS company_id VARCHAR(36) NULL;

CREATE TABLE IF NOT EXISTS routes (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  mode VARCHAR(20) NOT NULL DEFAULT 'bus',
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(60) NULL,
  distance_km INT NULL,
  base_price INT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  UNIQUE (mode, from_city, to_city)
);

CREATE TABLE IF NOT EXISTS vehicles (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  company_id VARCHAR(36) NULL REFERENCES companies(id) ON UPDATE CASCADE,
  vehicle_kind VARCHAR(20) NOT NULL,
  operator VARCHAR(100) NOT NULL,
  model_or_name VARCHAR(100) NOT NULL,
  category VARCHAR(40) NOT NULL,
  seat_layout VARCHAR(20) NULL,
  total_seats INT NOT NULL DEFAULT 4,
  image_url TEXT NULL,
  features TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS buses (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  operator VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL,
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(60) NULL,
  times TEXT NOT NULL,
  classes TEXT NOT NULL,
  image VARCHAR(255) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
);

ALTER TABLE buses ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active';

CREATE TABLE IF NOT EXISTS schedules (
  schedule_id VARCHAR(36) NOT NULL PRIMARY KEY,
  route_id VARCHAR(36) NULL REFERENCES routes(id) ON UPDATE CASCADE,
  vehicle_id VARCHAR(36) NULL REFERENCES vehicles(id) ON UPDATE CASCADE,
  operator VARCHAR(100) NOT NULL,
  bus_name VARCHAR(100) NOT NULL,
  category VARCHAR(30) NOT NULL,
  seat_layout VARCHAR(20) NOT NULL,
  bus_type VARCHAR(60) NOT NULL,
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(60) NULL,
  from_terminal VARCHAR(120) NOT NULL,
  to_terminal VARCHAR(120) NOT NULL,
  departure_time VARCHAR(20) NOT NULL,
  arrival_time VARCHAR(20) NOT NULL,
  ticket_price INT NOT NULL,
  seats_available INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
);

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS route_id VARCHAR(36) NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS via VARCHAR(60) NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active';

CREATE TABLE IF NOT EXISTS cars (
  car_id VARCHAR(36) NOT NULL PRIMARY KEY,
  vehicle_id VARCHAR(36) NULL REFERENCES vehicles(id) ON UPDATE CASCADE,
  model VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL,
  seats INT NOT NULL,
  daily_rate INT NOT NULL,
  image_2d_url TEXT NULL,
  features TEXT NOT NULL,
  fares TEXT NULL,
  available INT NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
);

ALTER TABLE cars ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL;
ALTER TABLE cars ADD COLUMN IF NOT EXISTS fares TEXT NULL;
ALTER TABLE cars ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active';

CREATE TABLE IF NOT EXISTS popular_routes (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  route_id VARCHAR(36) NULL REFERENCES routes(id) ON UPDATE CASCADE,
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(60) NULL,
  category VARCHAR(40) NOT NULL,
  bus_type VARCHAR(60) NOT NULL,
  layout VARCHAR(20) NOT NULL,
  price INT NOT NULL,
  operator VARCHAR(100) NOT NULL,
  departure_time VARCHAR(20) NOT NULL,
  image VARCHAR(255) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(20) NOT NULL PRIMARY KEY,
  ticket_number VARCHAR(30) NULL,
  booking_type VARCHAR(10) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Pending Verification',
  operator_id VARCHAR(40) NOT NULL,
  operator_name VARCHAR(80) NOT NULL,
  route_id VARCHAR(36) NULL,
  vehicle_id VARCHAR(36) NULL,
  schedule_id VARCHAR(36) NULL,
  customer_profile_id VARCHAR(36) NULL,
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(40) NULL,
  travel_date CHAR(10) NOT NULL,
  dep_time VARCHAR(60) NULL,
  class_label VARCHAR(80) NULL,
  contact_name VARCHAR(80) NOT NULL,
  contact_cnic VARCHAR(20) NOT NULL,
  contact_phone VARCHAR(20) NOT NULL,
  phone_key VARCHAR(20) NOT NULL,
  current_city VARCHAR(60) NOT NULL,
  pickup_lat DOUBLE PRECISION NULL,
  pickup_lng DOUBLE PRECISION NULL,
  seats TEXT NOT NULL,
  passengers TEXT NOT NULL,
  payment_method VARCHAR(40) NULL,
  transaction_id VARCHAR(80) NULL,
  base_amount INT NOT NULL,
  service_fee INT NOT NULL,
  total_amount INT NOT NULL,
  user_id VARCHAR(36) NULL,
  user_email VARCHAR(120) NULL,
  payment_verified INT NOT NULL DEFAULT 0,
  verified_at VARCHAR(30) NULL,
  verified_by VARCHAR(120) NULL,
  is_archived INT NOT NULL DEFAULT 0,
  archived_at VARCHAR(30) NULL,
  created_at VARCHAR(30) NOT NULL,
  cancelled_at VARCHAR(30) NULL
);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS route_id VARCHAR(36) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS schedule_id VARCHAR(36) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_profile_id VARCHAR(36) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_verified INT NOT NULL DEFAULT 1;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_at VARCHAR(30) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_by VARCHAR(120) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS is_archived INT NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS archived_at VARCHAR(30) NULL;
ALTER TABLE bookings ALTER COLUMN status TYPE VARCHAR(40);
ALTER TABLE bookings ALTER COLUMN dep_time TYPE VARCHAR(60);
ALTER TABLE bookings ALTER COLUMN payment_method TYPE VARCHAR(40);

CREATE TABLE IF NOT EXISTS passengers (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL REFERENCES bookings(id) ON UPDATE CASCADE,
  passenger_index INT NOT NULL DEFAULT 0,
  full_name VARCHAR(100) NOT NULL,
  cnic VARCHAR(20) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  phone_key VARCHAR(20) NOT NULL,
  email VARCHAR(120) NULL,
  seat_number VARCHAR(20) NOT NULL,
  seat_type VARCHAR(30) NOT NULL DEFAULT 'Seater',
  fare_amount INT NOT NULL DEFAULT 0,
  is_lead INT NOT NULL DEFAULT 0,
  created_at VARCHAR(30) NOT NULL,
  UNIQUE (booking_id, passenger_index),
  UNIQUE (booking_id, seat_number)
);

CREATE TABLE IF NOT EXISTS seats (
  id VARCHAR(180) NOT NULL PRIMARY KEY,
  slot_key VARCHAR(150) NOT NULL,
  schedule_id VARCHAR(36) NULL,
  vehicle_id VARCHAR(36) NULL,
  seat_number VARCHAR(20) NOT NULL,
  seat_type VARCHAR(30) NOT NULL DEFAULT 'Seater',
  booking_id VARCHAR(20) NULL REFERENCES bookings(id) ON UPDATE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'Available',
  locked_by VARCHAR(36) NULL,
  locked_until BIGINT NULL,
  updated_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS booking_seats (
  slot_key VARCHAR(150) NOT NULL,
  seat VARCHAR(20) NOT NULL,
  booking_id VARCHAR(20) NOT NULL REFERENCES bookings(id) ON UPDATE CASCADE,
  is_active INT NOT NULL DEFAULT 1,
  released_at VARCHAR(30) NULL,
  PRIMARY KEY (slot_key, seat, booking_id)
);

ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS is_active INT NOT NULL DEFAULT 1;
ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS released_at VARCHAR(30) NULL;

CREATE TABLE IF NOT EXISTS seat_locks (
  lock_key VARCHAR(150) NOT NULL PRIMARY KEY,
  schedule_id VARCHAR(36) NOT NULL,
  seat_id VARCHAR(20) NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL REFERENCES bookings(id) ON UPDATE CASCADE,
  customer_profile_id VARCHAR(36) NULL REFERENCES customer_profiles(id) ON UPDATE CASCADE,
  method VARCHAR(40) NOT NULL,
  transaction_ref VARCHAR(80) NULL,
  amount INT NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'PKR',
  status VARCHAR(30) NOT NULL DEFAULT 'Pending Verification',
  verified_at VARCHAR(30) NULL,
  verified_by VARCHAR(120) NULL,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL UNIQUE REFERENCES bookings(id) ON UPDATE CASCADE,
  ticket_number VARCHAR(30) NOT NULL UNIQUE,
  customer_profile_id VARCHAR(36) NULL REFERENCES customer_profiles(id) ON UPDATE CASCADE,
  passenger_name VARCHAR(100) NOT NULL,
  route_summary VARCHAR(120) NOT NULL,
  travel_date CHAR(10) NOT NULL,
  departure_time VARCHAR(60) NULL,
  seats_summary VARCHAR(120) NOT NULL,
  total_amount INT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Confirmed',
  issued_at VARCHAR(30) NOT NULL,
  issued_by VARCHAR(120) NULL,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_otps (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL REFERENCES bookings(id) ON UPDATE CASCADE,
  phone_key VARCHAR(20) NOT NULL,
  otp_hash VARCHAR(128) NOT NULL,
  otp_salt VARCHAR(64) NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  used_at VARCHAR(30) NULL,
  invalidated_at VARCHAR(30) NULL,
  created_at_ms BIGINT NOT NULL,
  created_at VARCHAR(30) NOT NULL,
  request_ip VARCHAR(64) NULL
);

CREATE TABLE IF NOT EXISTS security_audit_logs (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  event_type VARCHAR(60) NOT NULL,
  actor_type VARCHAR(30) NOT NULL,
  actor_id VARCHAR(120) NULL,
  booking_id VARCHAR(30) NULL,
  ip_address VARCHAR(64) NULL,
  details TEXT NULL,
  created_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  created_at VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(60) NOT NULL PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at VARCHAR(30) NOT NULL
);

-- ============================================================================
-- PostgreSQL Constraints & Indexes (Duplicate Prevention & Query Performance)
-- ============================================================================

-- Prevent duplicate active seat reservations on the same slot without deleting cancelled history
CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_seats_active_slot_seat
  ON booking_seats (slot_key, seat)
  WHERE is_active = 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_seats_booked_slot_seat
  ON seats (slot_key, seat_number)
  WHERE status = 'Booked';

-- Prevent duplicate non-empty ticket references on bookings
CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_ticket_number_nonempty
  ON bookings (UPPER(TRIM(ticket_number)))
  WHERE ticket_number IS NOT NULL AND TRIM(ticket_number) <> '' AND is_archived = 0;

-- Prevent duplicate non-empty payment transaction references across bookings and payments
CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_transaction_id_nonempty
  ON bookings (LOWER(TRIM(transaction_id)))
  WHERE transaction_id IS NOT NULL AND TRIM(transaction_id) <> '' AND status <> 'Rejected' AND is_archived = 0;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_transaction_ref_nonempty
  ON payments (LOWER(TRIM(transaction_ref)))
  WHERE transaction_ref IS NOT NULL AND TRIM(transaction_ref) <> '' AND status <> 'Rejected';

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_booking_id
  ON payments (booking_id);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_customer_profiles_user_id ON customer_profiles (user_id);
CREATE INDEX IF NOT EXISTS idx_customer_profiles_phone_key ON customer_profiles (phone_key);
CREATE INDEX IF NOT EXISTS idx_bookings_status_date ON bookings (status, travel_date) WHERE is_archived = 0;
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings (user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_phone_key ON bookings (phone_key);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_passengers_booking_id ON passengers (booking_id);
CREATE INDEX IF NOT EXISTS idx_passengers_cnic ON passengers (cnic);
CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments (booking_id);
CREATE INDEX IF NOT EXISTS idx_tickets_booking_id ON tickets (booking_id);
CREATE INDEX IF NOT EXISTS idx_ticket_otps_booking_phone ON ticket_otps (booking_id, phone_key, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON security_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_schedules_route ON schedules (from_city, to_city, category);
