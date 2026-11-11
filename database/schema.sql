-- =====================================================================
-- EASE TRAVELS (PAKISTAN) - COMPLETE MYSQL 8.0+ SCHEMA
-- Compatible with XAMPP, phpMyAdmin, and Production Cloud MySQL
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `easetraveling_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `easetraveling_db`;

SET FOREIGN_KEY_CHECKS = 0;

-- 1. SYSTEM ADMINISTRATORS & SUB-ADMINS (ROLE-BASED ACCESS CONTROL)
DROP TABLE IF EXISTS `admins`;
CREATE TABLE `admins` (
  `id` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(120) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('super_admin', 'sub_admin', 'terminal_operator') NOT NULL DEFAULT 'super_admin',
  `company` VARCHAR(100) NOT NULL DEFAULT 'All',
  `terminal` VARCHAR(120) NOT NULL DEFAULT 'All',
  `phone` VARCHAR(30) NULL,
  `status` ENUM('Active', 'Suspended') NOT NULL DEFAULT 'Active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_admin_email` (`email`),
  INDEX `idx_admin_company` (`company`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. CUSTOMERS / USERS
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(120) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `phone` VARCHAR(30) NOT NULL,
  `cnic` VARCHAR(25) NOT NULL UNIQUE,
  `current_address` TEXT NULL,
  `city` VARCHAR(60) NULL,
  `status` ENUM('Active', 'Blocked') NOT NULL DEFAULT 'Active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_user_email` (`email`),
  INDEX `idx_user_cnic` (`cnic`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. BUS & TRANSPORT COMPANIES
DROP TABLE IF EXISTS `companies`;
CREATE TABLE `companies` (
  `id` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL UNIQUE,
  `type` VARCHAR(60) NOT NULL DEFAULT 'Bus Service',
  `phone` VARCHAR(30) NULL,
  `email` VARCHAR(120) NULL,
  `city_headquarters` VARCHAR(60) NOT NULL,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `description` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_company_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. TERMINALS & STATIONS
DROP TABLE IF EXISTS `terminals`;
CREATE TABLE `terminals` (
  `id` VARCHAR(50) NOT NULL,
  `company` VARCHAR(100) NOT NULL,
  `city` VARCHAR(60) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `address` TEXT NULL,
  `phone` VARCHAR(30) NULL,
  `status` ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_terminal_city` (`city`),
  INDEX `idx_terminal_company` (`company`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4b. BUSES FLEET
DROP TABLE IF EXISTS `buses`;
CREATE TABLE `buses` (
  `id` VARCHAR(50) NOT NULL,
  `operator` VARCHAR(100) NOT NULL,
  `type` VARCHAR(60) NOT NULL,
  `from_city` VARCHAR(60) NOT NULL,
  `to_city` VARCHAR(60) NOT NULL,
  `via` VARCHAR(80) NULL,
  `times` JSON NOT NULL,
  `classes` JSON NOT NULL,
  `image` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_bus_operator` (`operator`),
  INDEX `idx_bus_route` (`from_city`, `to_city`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. BUS SCHEDULES (INTERCITY TRIPS)
DROP TABLE IF EXISTS `schedules`;
CREATE TABLE `schedules` (
  `schedule_id` VARCHAR(50) NOT NULL,
  `operator` VARCHAR(100) NOT NULL,
  `bus_name` VARCHAR(120) NOT NULL,
  `category` ENUM('Sleeper', 'Seater') NOT NULL DEFAULT 'Sleeper',
  `seat_layout` ENUM('2x1', '2x2') NOT NULL DEFAULT '2x1',
  `bus_type` VARCHAR(80) NOT NULL DEFAULT 'Luxury AC Sleeper',
  `from_city` VARCHAR(60) NOT NULL,
  `to_city` VARCHAR(60) NOT NULL,
  `from_terminal` VARCHAR(150) NOT NULL,
  `to_terminal` VARCHAR(150) NOT NULL,
  `departure_time` VARCHAR(30) NOT NULL,
  `arrival_time` VARCHAR(30) NOT NULL,
  `ticket_price` INT UNSIGNED NOT NULL,
  `seats_available` INT UNSIGNED NOT NULL DEFAULT 24,
  `status` ENUM('Active', 'Cancelled', 'Completed') NOT NULL DEFAULT 'Active',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`schedule_id`),
  INDEX `idx_route` (`from_city`, `to_city`),
  INDEX `idx_schedule_operator` (`operator`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. 2D RENTAL CARS
DROP TABLE IF EXISTS `cars`;
CREATE TABLE `cars` (
  `car_id` VARCHAR(50) NOT NULL,
  `model` VARCHAR(100) NOT NULL,
  `type` VARCHAR(60) NOT NULL,
  `seats` INT UNSIGNED NOT NULL DEFAULT 4,
  `daily_rate` INT UNSIGNED NOT NULL,
  `image_2d_url` TEXT NULL,
  `features` JSON NOT NULL,
  `available` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`car_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. BOOKINGS (BUS TICKETS & 2D CAR RENTALS)
DROP TABLE IF EXISTS `bookings`;
CREATE TABLE `bookings` (
  `id` VARCHAR(50) NOT NULL,
  `ticket_number` VARCHAR(50) NOT NULL UNIQUE,
  `booking_type` ENUM('bus', 'car') NOT NULL DEFAULT 'bus',
  `status` ENUM('Confirmed', 'Pending', 'Cancelled', 'Completed') NOT NULL DEFAULT 'Confirmed',
  `operator_id` VARCHAR(60) NOT NULL DEFAULT 'default',
  `operator_name` VARCHAR(100) NOT NULL DEFAULT 'EaseTraveling',
  `from_city` VARCHAR(60) NOT NULL,
  `to_city` VARCHAR(60) NOT NULL,
  `via` VARCHAR(80) NULL,
  `travel_date` DATE NOT NULL,
  `departure_time` VARCHAR(30) NULL,
  `class_label` VARCHAR(100) NULL,
  `contact_name` VARCHAR(100) NOT NULL,
  `contact_cnic` VARCHAR(25) NOT NULL,
  `contact_phone` VARCHAR(30) NOT NULL,
  `phone_key` VARCHAR(30) NOT NULL,
  `current_city` VARCHAR(60) NULL,
  `pickup_lat` DECIMAL(10, 7) NULL,
  `pickup_lng` DECIMAL(10, 7) NULL,
  `seats` JSON NOT NULL,
  `passengers` JSON NOT NULL,
  `payment_method` VARCHAR(50) NOT NULL DEFAULT 'EasyPaisa',
  `transaction_id` VARCHAR(100) NULL,
  `base_amount` INT UNSIGNED NOT NULL DEFAULT 0,
  `service_fee` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_amount` INT UNSIGNED NOT NULL DEFAULT 0,
  `user_id` VARCHAR(50) NULL,
  `user_email` VARCHAR(120) NULL,
  `cancellation_fee` INT UNSIGNED NOT NULL DEFAULT 0,
  `refund_amount` INT UNSIGNED NOT NULL DEFAULT 0,
  `cancellation_reason` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `cancelled_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_ticket_number` (`ticket_number`),
  INDEX `idx_booking_phone_key` (`phone_key`),
  INDEX `idx_booking_user_id` (`user_id`),
  INDEX `idx_booking_travel_date` (`travel_date`),
  CONSTRAINT `fk_bookings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. BOOKING SEATS (PREVENTS DUPLICATE SEAT BOOKING VIA UNIQUE COMPOSITE KEY)
DROP TABLE IF EXISTS `booking_seats`;
CREATE TABLE `booking_seats` (
  `slot_key` VARCHAR(150) NOT NULL,
  `seat` VARCHAR(30) NOT NULL,
  `booking_id` VARCHAR(50) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`slot_key`, `seat`),
  INDEX `idx_booking_id` (`booking_id`),
  CONSTRAINT `fk_booking_seats_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. SEAT LOCKS (10-MINUTE TEMPORARY HOLD)
DROP TABLE IF EXISTS `seat_locks`;
CREATE TABLE `seat_locks` (
  `lock_key` VARCHAR(150) NOT NULL,
  `schedule_id` VARCHAR(50) NOT NULL,
  `seat_id` VARCHAR(30) NOT NULL,
  `user_id` VARCHAR(50) NOT NULL,
  `expires_at` BIGINT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`lock_key`),
  INDEX `idx_seat_lock_expiry` (`expires_at`),
  INDEX `idx_seat_lock_schedule` (`schedule_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. PAYMENTS AUDIT
DROP TABLE IF EXISTS `payments`;
CREATE TABLE `payments` (
  `id` VARCHAR(50) NOT NULL,
  `booking_id` VARCHAR(50) NOT NULL,
  `method` VARCHAR(50) NOT NULL,
  `transaction_ref` VARCHAR(100) NULL,
  `amount` INT UNSIGNED NOT NULL,
  `status` ENUM('Completed', 'Pending', 'Failed', 'Refunded') NOT NULL DEFAULT 'Completed',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_payment_booking` (`booking_id`),
  CONSTRAINT `fk_payments_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. CONTACT MESSAGES
DROP TABLE IF EXISTS `messages`;
CREATE TABLE `messages` (
  `id` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `subject` VARCHAR(150) NULL,
  `message` TEXT NOT NULL,
  `status` ENUM('Unread', 'Read', 'Resolved') NOT NULL DEFAULT 'Unread',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. POPULAR ROUTES
DROP TABLE IF EXISTS `popular_routes`;
CREATE TABLE `popular_routes` (
  `id` VARCHAR(30) NOT NULL,
  `from_city` VARCHAR(60) NOT NULL,
  `to_city` VARCHAR(60) NOT NULL,
  `via` VARCHAR(80) NULL,
  `category` VARCHAR(40) NOT NULL,
  `seat_layout` VARCHAR(20) NOT NULL,
  `price` INT UNSIGNED NOT NULL,
  `operator` VARCHAR(100) NOT NULL,
  `departure_time` VARCHAR(30) NOT NULL,
  `image` VARCHAR(255) NOT NULL,
  `display_order` INT NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. SYSTEM CONFIGURATION / SETTINGS
DROP TABLE IF EXISTS `settings`;
CREATE TABLE `settings` (
  `key_name` VARCHAR(60) NOT NULL,
  `value` TEXT NOT NULL,
  `description` VARCHAR(255) NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`key_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
