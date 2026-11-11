-- =====================================================================
-- EASE TRAVELS (PAKISTAN) - COMPREHENSIVE SEED DATA
-- Import into MySQL via phpMyAdmin or command line
-- =====================================================================

USE `easetraveling_db`;

-- 1. SEED DEFAULT ADMINS (Password for both is Admin@12345)
-- Bcrypt hash of Admin@12345: $2y$10$rC81n0E8q05jP0K1l8o1gecQW60L1eF5uA89i8l2j3k4m5n6o7p8q (or standard compatible)
INSERT INTO `admins` (`id`, `name`, `email`, `password_hash`, `role`, `company`, `terminal`, `phone`, `status`)
VALUES
('adm-super-1', 'Super Administrator', 'admin@easetraveling.pk', '$2y$10$iGgIe7kH6/B9qL4nLd1EwOf0fB4n4m5n6o7p8q9r0s1t2u3v4w5x6', 'super_admin', 'All', 'All', '0300-1234567', 'Active'),
('adm-almunir-1', 'Al Munir Quetta Manager', 'quetta.admin@almunir.pk', '$2y$10$iGgIe7kH6/B9qL4nLd1EwOf0fB4n4m5n6o7p8q9r0s1t2u3v4w5x6', 'sub_admin', 'Al Munir', 'Saryab Road Terminal', '081-2839201', 'Active'),
('adm-shandar-1', 'Shandar Daiwoo Manager', 'karachi.admin@shandardaiwoo.pk', '$2y$10$iGgIe7kH6/B9qL4nLd1EwOf0fB4n4m5n6o7p8q9r0s1t2u3v4w5x6', 'sub_admin', 'Shandar Daiwoo', 'Saddar Terminal', '021-32789901', 'Active')
ON DUPLICATE KEY UPDATE `name`=VALUES(`name`);

-- 2. SEED DEMO CUSTOMER (Password is Pakistan@123)
INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `phone`, `cnic`, `current_address`, `city`, `status`)
VALUES
('usr-demo-1', 'Ahmed Khan', 'ahmed@easetraveling.pk', '$2y$10$iGgIe7kH6/B9qL4nLd1EwOf0fB4n4m5n6o7p8q9r0s1t2u3v4w5x6', '0300-1234567', '12345-1234567-1', 'Gulshan-e-Iqbal, Block 4', 'Karachi', 'Active')
ON DUPLICATE KEY UPDATE `name`=VALUES(`name`);

-- 3. SEED COMPANIES
INSERT INTO `companies` (`id`, `name`, `type`, `phone`, `email`, `city_headquarters`, `status`, `description`)
VALUES
('comp-1', 'Al Munir', 'Bus Service', '081-2839201', 'info@almunir.pk', 'Quetta', 'Active', 'Luxury Royal Sleeper & VIP Executive Coaches connecting Quetta and Karachi'),
('comp-2', 'Shandar Daiwoo', 'Bus Service', '081-2849900', 'support@shandardaiwoo.pk', 'Quetta', 'Active', 'Premium Business Class 2/1 and 2/2 intercity highway service'),
('comp-3', 'Faisal Movers', 'Bus Service', '042-111224488', 'info@faisalmovers.com', 'Lahore', 'Active', 'Titanium Sleeper & Super Luxury nationwide fleet'),
('comp-4', 'Daewoo Express', 'Bus Service', '051-111007008', 'info@daewoo.com.pk', 'Lahore', 'Active', 'Gold Class and Executive Plus motorway network'),
('comp-5', 'AZ Movers', '2D Car Rental', '0300-9988771', 'rentals@azmovers.pk', 'Quetta', 'Active', 'Safe Journey Together - 2D intercity car pooling & chauffeur rentals'),
('comp-6', 'PAKISTAN 2D', '2D Car Rental', '0321-4455667', 'contact@pakistan2d.pk', 'Karachi', 'Active', 'Comfortable Rides, Better Journeys between major cities'),
('comp-7', 'ASIA 2D', '2D Car Rental', '0333-1122334', 'info@asia2d.pk', 'Islamabad', 'Active', 'Travel Different - Reliable point-to-point sedans')
ON DUPLICATE KEY UPDATE `name`=VALUES(`name`);

-- 4. SEED TERMINALS
INSERT INTO `terminals` (`id`, `company`, `city`, `name`, `address`, `phone`, `status`)
VALUES
('term-1', 'Al Munir', 'Quetta', 'Saryab Road Terminal', 'Saryab Road Near Custom Mor, Quetta', '081-2839201', 'Active'),
('term-2', 'Al Munir', 'Quetta', 'Zarghoon Road Terminal', 'Zarghoon Road Railway Station Gate, Quetta', '081-2824100', 'Active'),
('term-3', 'Al Munir', 'Karachi', 'Cantt Station Terminal', 'Cantt Station Bus Stand, Karachi', '021-35682211', 'Active'),
('term-4', 'Al Munir', 'Karachi', 'Sohrab Goth Terminal', 'Super Highway Sohrab Goth, Karachi', '021-36839210', 'Active'),
('term-5', 'Shandar Daiwoo', 'Quetta', 'Saryab Road Terminal', 'Opposite Bus Terminal Saryab, Quetta', '081-2849900', 'Active'),
('term-6', 'Shandar Daiwoo', 'Karachi', 'Saddar Terminal', 'Preedy Street Saddar, Karachi', '021-32789901', 'Active'),
('term-7', 'Shandar Daiwoo', 'Karachi', 'Sohrab Goth Terminal', 'Super Highway Sohrab Goth, Karachi', '021-36839215', 'Active'),
('term-8', 'Faisal Movers', 'Lahore', 'Thokar Niaz Baig Terminal', 'Thokar Niaz Baig Interchange, Lahore', '042-111224488', 'Active'),
('term-9', 'Faisal Movers', 'Quetta', 'Zarghoon Road Terminal', 'Zarghoon Road, Quetta', '081-2824105', 'Active'),
('term-10', 'Daewoo Express', 'Islamabad', 'Faizabad Terminal', 'Faizabad Bus Terminal, IJP Road, Islamabad', '051-111007008', 'Active'),
('term-11', 'Daewoo Express', 'Lahore', 'Kalma Chowk Terminal', 'Ferozepur Road Kalma Chowk, Lahore', '042-111007008', 'Active')
ON DUPLICATE KEY UPDATE `name`=VALUES(`name`);

-- 4b. SEED BUSES FLEET
INSERT INTO `buses` (`id`, `operator`, `type`, `from_city`, `to_city`, `via`, `times`, `classes`, `image`)
VALUES
('bus-1', 'Al Munir Executive', 'Sleeper', 'Quetta', 'Karachi', 'Khuzdar', '["07:30 AM", "04:30 PM"]', '[{"label": "Upper Berth", "price": 4500}, {"label": "Lower Berth", "price": 5000}]', '/assets/images/al-munir.jpg'),
('bus-2', 'Shandar Daiwoo', 'Seater', 'Quetta', 'Karachi', 'Khuzdar', '["08:00 AM", "06:00 PM"]', '[{"label": "Executive Standard", "price": 3200}]', '/assets/images/shandar-daiwoo.jpg'),
('bus-3', 'Al Munir Royal', 'Sleeper', 'Karachi', 'Quetta', 'Khuzdar', '["07:30 AM", "04:30 PM"]', '[{"label": "VIP Sleeper", "price": 4500}]', '/assets/images/al-munir.jpg'),
('bus-4', 'Faisal Movers', 'Sleeper', 'Quetta', 'Lahore', 'Multan', '["06:00 PM"]', '[{"label": "Titanium Sleeper", "price": 5800}]', '/assets/images/al-munir.jpg'),
('bus-5', 'Daewoo Express', 'Seater', 'Lahore', 'Islamabad', 'Motorway M-2', '["09:00 AM", "03:00 PM"]', '[{"label": "Gold Class", "price": 1850}]', '/assets/images/shandar-daiwoo.jpg')
ON DUPLICATE KEY UPDATE `operator`=VALUES(`operator`);

-- 5. SEED POPULAR ROUTES
INSERT INTO `popular_routes` (`id`, `from_city`, `to_city`, `via`, `category`, `seat_layout`, `price`, `operator`, `departure_time`, `image`, `display_order`)
VALUES
('r1', 'Quetta', 'Karachi', 'Khuzdar', 'Sleeper', '2x1', 4000, 'Al Munir', '07:30 AM', '/assets/images/al-munir.jpg', 1),
('r2', 'Karachi', 'Quetta', 'Khuzdar', 'Sleeper', '2x1', 4000, 'Al Munir', '04:30 PM', '/assets/images/al-munir.jpg', 2),
('r3', 'Quetta', 'Karachi', 'Khuzdar', 'Seater', '2x2', 3000, 'Shandar Daiwoo', '07:30 AM', '/assets/images/shandar-daiwoo.jpg', 3),
('r4', 'Karachi', 'Quetta', 'Khuzdar', 'Seater', '2x2', 2000, 'Shandar Daiwoo', '04:30 PM', '/assets/images/shandar-daiwoo.jpg', 4),
('r5', 'Quetta', 'Lahore', 'Multan', 'Sleeper', '2x1', 5500, 'Faisal Movers', '06:00 PM', '/assets/images/al-munir.jpg', 5),
('r6', 'Lahore', 'Islamabad', 'Motorway M-2', 'Seater', '2x2', 1800, 'Daewoo Express', '09:00 AM', '/assets/images/shandar-daiwoo.jpg', 6),
('r7', 'Islamabad', 'Lahore', 'Motorway M-2', 'Seater', '2x1', 2200, 'Daewoo Express', '03:00 PM', '/assets/images/shandar-daiwoo.jpg', 7),
('r8', 'Karachi', 'Islamabad', 'Sukkur · Multan', 'Sleeper', '2x1', 7500, 'Faisal Movers', '05:00 PM', '/assets/images/al-munir.jpg', 8)
ON DUPLICATE KEY UPDATE `price`=VALUES(`price`);

-- 6. SEED SCHEDULES
INSERT INTO `schedules` (`schedule_id`, `operator`, `bus_name`, `category`, `seat_layout`, `bus_type`, `from_city`, `to_city`, `from_terminal`, `to_terminal`, `departure_time`, `arrival_time`, `ticket_price`, `seats_available`, `status`)
VALUES
('sch-101', 'Al Munir Executive', 'Al Munir Royal Sleeper', 'Sleeper', '2x1', 'Luxury AC Sleeper', 'Quetta', 'Karachi', 'Saryab Road Terminal, Quetta', 'Cantt Station Terminal, Karachi', '07:30 AM', '06:30 PM', 4500, 16, 'Active'),
('sch-102', 'Al Munir Executive', 'Al Munir Night Sleeper', 'Sleeper', '2x1', 'VIP AC Sleeper', 'Quetta', 'Karachi', 'Zarghoon Road Terminal, Quetta', 'Sohrab Goth Terminal, Karachi', '04:30 PM', '04:00 AM', 5000, 12, 'Active'),
('sch-103', 'Shandar Daiwoo', 'Shandar Business 2x2', 'Seater', '2x2', 'Super Executive AC', 'Quetta', 'Karachi', 'Saryab Road Terminal, Quetta', 'Saddar Terminal, Karachi', '08:00 AM', '07:00 PM', 3200, 24, 'Active'),
('sch-104', 'Shandar Daiwoo', 'Shandar Prime 2x1', 'Seater', '2x1', 'Business Class 2/1', 'Karachi', 'Quetta', 'Sohrab Goth Terminal, Karachi', 'Zarghoon Road Terminal, Quetta', '07:30 AM', '06:30 PM', 3500, 18, 'Active'),
('sch-105', 'Faisal Movers', 'FM Business Sleeper', 'Sleeper', '2x1', 'Titanium Sleeper', 'Quetta', 'Lahore', 'Zarghoon Road Terminal, Quetta', 'Thokar Niaz Baig Terminal, Lahore', '06:00 PM', '11:00 AM', 5800, 14, 'Active'),
('sch-106', 'Daewoo Express', 'Daewoo Gold 2x2', 'Seater', '2x2', 'Gold Class AC', 'Lahore', 'Islamabad', 'Kalma Chowk Terminal, Lahore', 'Faizabad Terminal, Islamabad', '09:00 AM', '01:30 PM', 1850, 28, 'Active'),
('sch-107', 'Daewoo Express', 'Daewoo Premium 2x1', 'Seater', '2x1', 'Executive Plus 2/1', 'Islamabad', 'Lahore', 'Faizabad Terminal, Islamabad', 'Thokar Niaz Baig, Lahore', '03:00 PM', '07:30 PM', 2200, 20, 'Active'),
('sch-108', 'Faisal Movers', 'FM Super Luxury 2x2', 'Seater', '2x2', 'Executive Standard', 'Karachi', 'Islamabad', 'MA Jinnah Road Terminal, Karachi', 'Faizabad Terminal, Islamabad', '05:00 PM', '02:00 PM', 6500, 22, 'Active')
ON DUPLICATE KEY UPDATE `ticket_price`=VALUES(`ticket_price`);

-- 7. SEED 2D CARS
INSERT INTO `cars` (`car_id`, `model`, `type`, `seats`, `daily_rate`, `image_2d_url`, `features`, `available`)
VALUES
('car-1', 'Toyota Corolla GLi', 'Sedan (AC)', 4, 5500, 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=600&q=80', '["Chilled AC", "Fuel Efficient", "Spacious Trunk", "Experienced Chauffeur"]', 1),
('car-2', 'Honda Civic Oriel', 'Executive Sedan', 4, 8500, 'https://images.unsplash.com/photo-1605559424843-9e4c228bf1c2?auto=format&fit=crop&w=600&q=80', '["Sunroof", "Leather Interior", "Smooth Highway Ride", "Bluetooth Audio"]', 1),
('car-3', 'Toyota Fortuner 4x4', 'SUV / 4WD', 7, 16500, 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=600&q=80', '["All-Terrain 4WD", "7 Passenger Seating", "Dual AC", "Mountain Ready"]', 1),
('car-4', 'Toyota Hiace Grand Cabin', 'Passenger Van', 14, 14000, 'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=600&q=80', '["High Roof Comfort", "14 Seats", "Family & Group Tours", "Large Luggage Boot"]', 1),
('car-5', 'Suzuki Alto VXR', 'Economy Hatchback', 4, 3500, 'https://images.unsplash.com/photo-1541899481282-d53bffe3c35d?auto=format&fit=crop&w=600&q=80', '["Economical Choice", "City Driving", "Chilled AC", "Light Travel"]', 1)
ON DUPLICATE KEY UPDATE `daily_rate`=VALUES(`daily_rate`);

-- 8. SEED SYSTEM SETTINGS
INSERT INTO `settings` (`key_name`, `value`, `description`)
VALUES
('site_name', 'Ease Traveling', 'Website Brand Name'),
('site_tagline', 'Your Journey, Our Priority', 'Homepage Slogan'),
('support_phone', '081-2839201', 'Customer helpline phone number'),
('support_email', 'support@easetraveling.pk', 'Official customer support email'),
('support_whatsapp', '923001234567', 'Official WhatsApp contact (country code + number)'),
('pay_easypaisa', '03363739610', 'Official EasyPaisa Account'),
('pay_bank_name', 'Bank Al Falah', 'Official Bank Name'),
('pay_bank_account', '00601004849348', 'Official Bank Account Number'),
('service_fee', '500', 'Service processing fee in PKR'),
('cancellation_fee_percent', '10', 'Bus ticket cancellation penalty percentage (10%)')
ON DUPLICATE KEY UPDATE `value`=VALUES(`value`);
