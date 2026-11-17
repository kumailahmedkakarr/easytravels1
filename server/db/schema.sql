-- Ease Traveling Unified SQL Database Schema
-- Compatible with PostgreSQL (Supabase), SQLite (tests), and MySQL 8.0+.
-- Strictly non-destructive (CREATE TABLE IF NOT EXISTS). Zero DROP/TRUNCATE/DELETE.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(80) NOT NULL PRIMARY KEY,
  description TEXT NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  applied_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  phone_key VARCHAR(25) NULL,
  cnic VARCHAR(20) NOT NULL UNIQUE,
  current_address TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  session_version INT NOT NULL DEFAULT 1,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS customer_profiles (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL UNIQUE,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  phone VARCHAR(25) NOT NULL,
  phone_key VARCHAR(20) NOT NULL,
  cnic VARCHAR(20) NOT NULL UNIQUE,
  current_address TEXT NULL,
  city VARCHAR(80) NULL,
  gender VARCHAR(24) NULL,
  date_of_birth VARCHAR(10) NULL,
  emergency_contact VARCHAR(30) NULL,
  avatar_url TEXT NULL,
  avatar_path VARCHAR(255) NULL,
  notify_booking_email INT NOT NULL DEFAULT 1,
  notify_booking_sms INT NOT NULL DEFAULT 1,
  notify_promo_updates INT NOT NULL DEFAULT 0,
  email_verified INT NOT NULL DEFAULT 1,
  pending_email VARCHAR(120) NULL,
  pending_email_code_hash VARCHAR(128) NULL,
  pending_email_expires_at BIGINT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  deleted_at VARCHAR(30) NULL,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS companies (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  type VARCHAR(50) NOT NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(120) NULL,
  city_headquarters VARCHAR(60) NOT NULL,
  address TEXT NULL,
  logo_url TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  description TEXT NULL,
  created_at VARCHAR(30) NULL,
  updated_at VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS company_admins (
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  admin_id VARCHAR(64) NOT NULL,
  company_id VARCHAR(64) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'sub_admin',
  is_primary INT NOT NULL DEFAULT 0,
  created_at VARCHAR(30) NOT NULL,
  UNIQUE (admin_id, company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_permissions (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  admin_id VARCHAR(36) NOT NULL,
  permission_key VARCHAR(60) NOT NULL,
  granted INT NOT NULL DEFAULT 0,
  updated_by VARCHAR(120) NULL,
  updated_at VARCHAR(30) NOT NULL,
  UNIQUE (admin_id, permission_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS terminals (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  company_id VARCHAR(36) NULL,
  company VARCHAR(100) NOT NULL,
  city VARCHAR(60) NOT NULL,
  name VARCHAR(100) NOT NULL,
  address TEXT NULL,
  phone VARCHAR(30) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS routes (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  company_id VARCHAR(36) NULL,
  mode VARCHAR(20) NOT NULL DEFAULT 'bus',
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(60) NULL,
  distance_km INT NULL,
  estimated_duration VARCHAR(40) NULL,
  base_price INT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NULL,
  UNIQUE (mode, from_city, to_city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS route_stops (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  route_id VARCHAR(36) NOT NULL,
  stop_order INT NOT NULL,
  city_name VARCHAR(60) NOT NULL,
  terminal_name VARCHAR(120) NULL,
  stopover_minutes INT NOT NULL DEFAULT 15,
  offset_minutes INT NOT NULL DEFAULT 0,
  UNIQUE (route_id, stop_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vehicles (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  company_id VARCHAR(36) NULL,
  vehicle_kind VARCHAR(20) NOT NULL,
  operator VARCHAR(100) NOT NULL,
  model_or_name VARCHAR(100) NOT NULL,
  category VARCHAR(40) NOT NULL,
  seat_layout VARCHAR(20) NULL,
  total_seats INT NOT NULL DEFAULT 4,
  image_url TEXT NULL,
  features TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bus_types (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE,
  default_layout_type VARCHAR(30) NOT NULL DEFAULT '2x2',
  default_rows INT NOT NULL DEFAULT 8,
  default_cols INT NOT NULL DEFAULT 4,
  description TEXT NULL,
  is_system INT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bus_seat_layouts (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  company_id VARCHAR(64) NULL,
  bus_id VARCHAR(64) NULL,
  name VARCHAR(100) NOT NULL,
  bus_type VARCHAR(60) NOT NULL DEFAULT 'Business Class',
  arrangement VARCHAR(30) NOT NULL DEFAULT '2x2',
  rows_count INT NOT NULL DEFAULT 8,
  cols_count INT NOT NULL DEFAULT 4,
  aisle_after_cols TEXT NOT NULL,
  driver_position VARCHAR(20) NOT NULL DEFAULT 'left',
  door_position VARCHAR(20) NOT NULL DEFAULT 'left',
  has_upper_deck INT NOT NULL DEFAULT 0,
  config_json TEXT NULL,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bus_seats (
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  layout_id VARCHAR(64) NOT NULL,
  bus_id VARCHAR(64) NULL,
  seat_number VARCHAR(20) NOT NULL,
  row_no INT NOT NULL,
  col_no INT NOT NULL,
  deck VARCHAR(20) NOT NULL DEFAULT 'main',
  category VARCHAR(30) NOT NULL DEFAULT 'Standard',
  position_type VARCHAR(20) NOT NULL DEFAULT 'window',
  fare_override INT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Available',
  lock_reason TEXT NULL,
  updated_by VARCHAR(120) NULL,
  updated_at VARCHAR(30) NOT NULL,
  UNIQUE (layout_id, seat_number, deck)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS buses (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  company_id VARCHAR(36) NULL,
  operator VARCHAR(100) NOT NULL,
  bus_name VARCHAR(100) NULL,
  registration_number VARCHAR(40) NULL,
  model VARCHAR(80) NULL,
  type VARCHAR(50) NOT NULL,
  total_seats INT NOT NULL DEFAULT 32,
  seat_layout_id VARCHAR(36) NULL,
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(60) NULL,
  times TEXT NOT NULL,
  classes TEXT NOT NULL,
  facilities TEXT NULL,
  description TEXT NULL,
  image TEXT NULL,
  maintenance_status VARCHAR(30) NOT NULL DEFAULT 'Operational',
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NULL,
  updated_at VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS schedules (
  schedule_id VARCHAR(36) NOT NULL PRIMARY KEY,
  company_id VARCHAR(36) NULL,
  bus_id VARCHAR(36) NULL,
  seat_layout_id VARCHAR(36) NULL,
  route_id VARCHAR(36) NULL,
  vehicle_id VARCHAR(36) NULL,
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
  category_fares TEXT NULL,
  schedule_date VARCHAR(20) NOT NULL DEFAULT 'daily',
  seats_available INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NULL,
  updated_at VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cars (
  car_id VARCHAR(36) NOT NULL PRIMARY KEY,
  vehicle_id VARCHAR(36) NULL,
  model VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL,
  seats INT NOT NULL,
  daily_rate INT NOT NULL,
  image_2d_url TEXT NULL,
  features TEXT NOT NULL,
  fares TEXT NULL,
  available INT NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS popular_routes (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  route_id VARCHAR(36) NULL,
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(20) NOT NULL PRIMARY KEY,
  ticket_number VARCHAR(40) NULL,
  booking_type VARCHAR(10) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Confirmed',
  operator_id VARCHAR(60) NOT NULL,
  operator_name VARCHAR(100) NOT NULL,
  company_id VARCHAR(64) NULL,
  bus_id VARCHAR(64) NULL,
  route_id VARCHAR(64) NULL,
  vehicle_id VARCHAR(64) NULL,
  schedule_id VARCHAR(64) NULL,
  slot_key VARCHAR(150) NULL,
  idempotency_key VARCHAR(80) NULL,
  customer_profile_id VARCHAR(64) NULL,
  from_city VARCHAR(60) NOT NULL,
  to_city VARCHAR(60) NOT NULL,
  via VARCHAR(60) NULL,
  travel_date CHAR(10) NOT NULL,
  dep_time VARCHAR(60) NULL,
  class_label VARCHAR(80) NULL,
  contact_name VARCHAR(100) NOT NULL,
  contact_cnic VARCHAR(25) NOT NULL,
  contact_phone VARCHAR(30) NOT NULL,
  phone_key VARCHAR(25) NOT NULL,
  current_city VARCHAR(80) NOT NULL,
  pickup_lat DOUBLE NULL,
  pickup_lng DOUBLE NULL,
  seats TEXT NOT NULL,
  passengers TEXT NOT NULL,
  payment_method VARCHAR(40) NULL,
  transaction_id VARCHAR(80) NULL,
  base_amount INT NOT NULL,
  service_fee INT NOT NULL,
  total_amount INT NOT NULL,
  user_id VARCHAR(64) NULL,
  user_email VARCHAR(120) NULL,
  payment_verified INT NOT NULL DEFAULT 1,
  verified_at VARCHAR(30) NULL,
  verified_by VARCHAR(120) NULL,
  is_archived INT NOT NULL DEFAULT 0,
  archived_at VARCHAR(30) NULL,
  created_at VARCHAR(30) NOT NULL,
  cancelled_at VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS passengers (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL,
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
  UNIQUE (booking_id, seat_number),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS seats (
  id VARCHAR(180) NOT NULL PRIMARY KEY,
  slot_key VARCHAR(150) NOT NULL,
  schedule_id VARCHAR(36) NULL,
  vehicle_id VARCHAR(36) NULL,
  seat_number VARCHAR(20) NOT NULL,
  seat_type VARCHAR(30) NOT NULL DEFAULT 'Seater',
  booking_id VARCHAR(20) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Available',
  locked_by VARCHAR(36) NULL,
  locked_until BIGINT NULL,
  updated_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS booking_seats (
  slot_key VARCHAR(150) NOT NULL,
  seat VARCHAR(20) NOT NULL,
  booking_id VARCHAR(20) NOT NULL,
  is_active INT NOT NULL DEFAULT 1,
  released_at VARCHAR(30) NULL,
  active_slot_seat VARCHAR(180) NULL UNIQUE,
  PRIMARY KEY (slot_key, seat, booking_id),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS seat_locks (
  lock_key VARCHAR(150) NOT NULL PRIMARY KEY,
  schedule_id VARCHAR(36) NOT NULL,
  seat_id VARCHAR(20) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  expires_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payments (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL UNIQUE,
  company_id VARCHAR(36) NULL,
  customer_profile_id VARCHAR(64) NULL,
  method VARCHAR(40) NOT NULL,
  transaction_ref VARCHAR(80) NULL,
  amount INT NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'PKR',
  status VARCHAR(30) NOT NULL DEFAULT 'Pending Verification',
  payment_status_note TEXT NULL,
  verified_at VARCHAR(30) NULL,
  verified_by VARCHAR(120) NULL,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tickets (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL UNIQUE,
  ticket_number VARCHAR(40) NOT NULL UNIQUE,
  customer_profile_id VARCHAR(64) NULL,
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
  updated_at VARCHAR(30) NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ticket_otps (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  booking_id VARCHAR(20) NOT NULL,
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
  request_ip VARCHAR(64) NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS security_audit_logs (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  event_type VARCHAR(60) NOT NULL,
  actor_type VARCHAR(30) NOT NULL,
  actor_id VARCHAR(120) NULL,
  company_id VARCHAR(36) NULL,
  entity_type VARCHAR(40) NULL,
  entity_id VARCHAR(64) NULL,
  booking_id VARCHAR(30) NULL,
  ip_address VARCHAR(64) NULL,
  details TEXT NULL,
  created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS messages (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(60) NOT NULL PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
