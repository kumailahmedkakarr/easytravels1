-- Ease Traveling MySQL 8.0+ Database Schema
-- Tables are created automatically when the server starts (CREATE TABLE IF NOT EXISTS).
-- Works seamlessly on MySQL, Cloud SQL, and SQLite.

CREATE TABLE IF NOT EXISTS admins (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'super_admin',
  company VARCHAR(80) NOT NULL DEFAULT 'All',
  terminal VARCHAR(100) NOT NULL DEFAULT 'All',
  phone VARCHAR(25) NULL,
  created_at VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  cnic VARCHAR(20) NOT NULL UNIQUE,
  current_address TEXT NULL,
  created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS companies (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(120) NULL,
  city_headquarters VARCHAR(60) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  description TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS terminals (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  company VARCHAR(100) NOT NULL,
  city VARCHAR(60) NOT NULL,
  name VARCHAR(100) NOT NULL,
  address TEXT NULL,
  phone VARCHAR(30) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS buses (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  operator VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL,
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  via VARCHAR(60) NULL,
  times TEXT NOT NULL,
  classes TEXT NOT NULL,
  image VARCHAR(255) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS schedules (
  schedule_id VARCHAR(36) NOT NULL PRIMARY KEY,
  operator VARCHAR(100) NOT NULL,
  bus_name VARCHAR(100) NOT NULL,
  category VARCHAR(30) NOT NULL,
  seat_layout VARCHAR(20) NOT NULL,
  bus_type VARCHAR(60) NOT NULL,
  from_city VARCHAR(40) NOT NULL,
  to_city VARCHAR(40) NOT NULL,
  from_terminal VARCHAR(120) NOT NULL,
  to_terminal VARCHAR(120) NOT NULL,
  departure_time VARCHAR(20) NOT NULL,
  arrival_time VARCHAR(20) NOT NULL,
  ticket_price INT NOT NULL,
  seats_available INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cars (
  car_id VARCHAR(36) NOT NULL PRIMARY KEY,
  model VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL,
  seats INT NOT NULL,
  daily_rate INT NOT NULL,
  image_2d_url TEXT NULL,
  features TEXT NOT NULL,
  available INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(20) NOT NULL PRIMARY KEY,
  ticket_number VARCHAR(30) NULL,
  booking_type VARCHAR(10) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Confirmed',
  operator_id VARCHAR(40) NOT NULL,
  operator_name VARCHAR(80) NOT NULL,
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
  pickup_lat DOUBLE NULL,
  pickup_lng DOUBLE NULL,
  seats TEXT NOT NULL,
  passengers TEXT NOT NULL,
  payment_method VARCHAR(40) NULL,
  transaction_id VARCHAR(80) NULL,
  base_amount INT NOT NULL,
  service_fee INT NOT NULL,
  total_amount INT NOT NULL,
  user_id VARCHAR(36) NULL,
  user_email VARCHAR(120) NULL,
  payment_verified INT NOT NULL DEFAULT 1,
  verified_at VARCHAR(30) NULL,
  verified_by VARCHAR(120) NULL,
  created_at VARCHAR(30) NOT NULL,
  cancelled_at VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per booked seat. Enforces seat uniqueness per schedule.
CREATE TABLE IF NOT EXISTS booking_seats (
  slot_key VARCHAR(150) NOT NULL,
  seat VARCHAR(20) NOT NULL,
  booking_id VARCHAR(20) NOT NULL,
  PRIMARY KEY (slot_key, seat),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Hashed, single-use, expiring OTP verification challenges tied to a booking and phone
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
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Audit log for sensitive ticket accesses, OTP checks, and admin changes
CREATE TABLE IF NOT EXISTS security_audit_logs (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  event_type VARCHAR(60) NOT NULL,
  actor_type VARCHAR(30) NOT NULL,
  actor_id VARCHAR(120) NULL,
  booking_id VARCHAR(30) NULL,
  ip_address VARCHAR(64) NULL,
  details TEXT NULL,
  created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS seat_locks (
  lock_key VARCHAR(150) NOT NULL PRIMARY KEY,
  schedule_id VARCHAR(36) NOT NULL,
  seat_id VARCHAR(20) NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  expires_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS messages (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  created_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
