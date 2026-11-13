-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0004: Idempotent Catalog Seed
-- Safe ON CONFLICT DO NOTHING inserts for companies, terminals, routes,
-- vehicles, buses, cars, schedules, popular_routes, and default settings.
-- ============================================================================

INSERT INTO companies (id, name, type, phone, email, city_headquarters, status, description) VALUES
  ('comp-1', 'Al Munir', 'Bus Service', '081-2839201', 'info@almunir.pk', 'Quetta', 'Active', 'Luxury Royal Sleeper & VIP Executive Coaches connecting Quetta and Karachi'),
  ('comp-2', 'Shandar Daiwoo', 'Bus Service', '081-2849900', 'support@shandardaiwoo.pk', 'Quetta', 'Active', 'Premium Business Class 2/1 and 2/2 intercity highway service'),
  ('comp-3', 'Faisal Movers', 'Bus Service', '042-111224488', 'info@faisalmovers.com', 'Lahore', 'Active', 'Titanium Sleeper & Super Luxury nationwide fleet'),
  ('comp-4', 'Daewoo Express', 'Bus Service', '051-111007008', 'info@daewoo.com.pk', 'Lahore', 'Active', 'Gold Class and Executive Plus motorway network'),
  ('comp-5', 'AZ Movers', '2D Car Rental', '0300-9988771', 'rentals@azmovers.pk', 'Quetta', 'Active', 'Safe Journey Together - 2D intercity car pooling & chauffeur rentals'),
  ('comp-6', 'PAKISTAN 2D', '2D Car Rental', '0321-4455667', 'contact@pakistan2d.pk', 'Karachi', 'Active', 'Comfortable Rides, Better Journeys between major cities'),
  ('comp-7', 'ASIA 2D', '2D Car Rental', '0333-1122334', 'info@asia2d.pk', 'Islamabad', 'Active', 'Travel Different - Reliable point-to-point sedans')
ON CONFLICT (id) DO NOTHING;

INSERT INTO terminals (id, company_id, company, city, name, address, phone, status) VALUES
  ('term-1', 'comp-1', 'Al Munir', 'Quetta', 'Saryab Road Terminal', 'Saryab Road Near Custom Mor, Quetta', '081-2839201', 'Active'),
  ('term-2', 'comp-1', 'Al Munir', 'Quetta', 'Zarghoon Road Terminal', 'Zarghoon Road Railway Station Gate, Quetta', '081-2824100', 'Active'),
  ('term-3', 'comp-1', 'Al Munir', 'Karachi', 'Cantt Station Terminal', 'Cantt Station Bus Stand, Karachi', '021-35682211', 'Active'),
  ('term-4', 'comp-1', 'Al Munir', 'Karachi', 'Sohrab Goth Terminal', 'Super Highway Sohrab Goth, Karachi', '021-36839210', 'Active'),
  ('term-5', 'comp-2', 'Shandar Daiwoo', 'Quetta', 'Saryab Road Terminal', 'Opposite Bus Terminal Saryab, Quetta', '081-2849900', 'Active'),
  ('term-6', 'comp-2', 'Shandar Daiwoo', 'Karachi', 'Saddar Terminal', 'Preedy Street Saddar, Karachi', '021-32789901', 'Active'),
  ('term-7', 'comp-2', 'Shandar Daiwoo', 'Karachi', 'Sohrab Goth Terminal', 'Super Highway Sohrab Goth, Karachi', '021-36839215', 'Active'),
  ('term-8', 'comp-3', 'Faisal Movers', 'Lahore', 'Thokar Niaz Baig Terminal', 'Thokar Niaz Baig Interchange, Lahore', '042-111224488', 'Active'),
  ('term-9', 'comp-3', 'Faisal Movers', 'Quetta', 'Zarghoon Road Terminal', 'Zarghoon Road, Quetta', '081-2824105', 'Active'),
  ('term-10', 'comp-4', 'Daewoo Express', 'Islamabad', 'Faizabad Terminal', 'Faizabad Bus Terminal, IJP Road, Islamabad', '051-111007008', 'Active'),
  ('term-11', 'comp-4', 'Daewoo Express', 'Lahore', 'Kalma Chowk Terminal', 'Ferozepur Road Kalma Chowk, Lahore', '042-111007008', 'Active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO routes (id, mode, from_city, to_city, via, distance_km, base_price, status) VALUES
  ('rt-bus-qta-khi', 'bus', 'Quetta', 'Karachi', 'Khuzdar', 690, 3500, 'Active'),
  ('rt-bus-khi-qta', 'bus', 'Karachi', 'Quetta', 'Khuzdar', 690, 3500, 'Active'),
  ('rt-car-qta-kzd', 'car', 'Quetta', 'Khuzdar', NULL, 300, 7500, 'Active'),
  ('rt-car-qta-skz', 'car', 'Quetta', 'Sukkur', NULL, 390, 10000, 'Active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO vehicles (id, company_id, vehicle_kind, operator, model_or_name, category, seat_layout, total_seats, image_url, features, status) VALUES
  ('veh-bus-1', 'comp-1', 'bus', 'Al Munir Royal Coach', 'Al Munir Royal Sleeper', 'Sleeper', '2x1', 36, '/assets/images/al-munir.jpg', '["LED TV","Air Conditioning (AC)","Mobile Charging Ports","Meal Service","Luggage Facility"]', 'Active'),
  ('veh-bus-2', 'comp-2', 'bus', 'Shandar Daiwoo', 'Shandar Business Class', 'Business Class', '2x2', 32, '/assets/images/shandar-daiwoo.jpg', '["LED TV","Air Conditioning (AC)","Mobile Charging Ports","Meal Service","Luggage Facility"]', 'Active'),
  ('veh-car-1', 'comp-5', 'car', 'EasyTravel 2D Fleet', 'Toyota Corolla GLi', 'Sedan (AC)', '1+3', 4, '/assets/images/corolla-gli.jpg', '["Chilled AC","4 Passengers","Spacious Trunk","Verified Highway Chauffeur","1 Luggage Item / Passenger"]', 'Active'),
  ('veh-car-2', 'comp-6', 'car', 'EasyTravel 2D Fleet', 'Toyota Corolla Grande', 'Executive Sedan', '1+3', 4, '/assets/images/corolla-grande.jpg', '["Sunroof","Leather Upholstery","Smooth Motorway Ride","Chilled Dual AC","1 Luggage Item / Passenger"]', 'Active'),
  ('veh-car-3', 'comp-7', 'car', 'EasyTravel 2D Fleet', 'Toyota Fielder', 'Estate / Wagon', '1+3', 4, '/assets/images/toyota-fielder.jpg', '["Extra Luggage Boot","Fuel Efficient","Chilled AC","Ideal for Family & Business","1 Luggage Item / Passenger"]', 'Active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO buses (id, operator, type, from_city, to_city, via, times, classes, image, status) VALUES
  ('bus-1', 'Al Munir', 'Sleeper Bus', 'Quetta', 'Karachi', 'Khuzdar', '["07:30 AM","04:30 PM"]', '[{"label":"Sleeper (2x1)","price":4500}]', '/assets/images/al-munir.jpg', 'Active'),
  ('bus-2', 'Al Munir', 'Sleeper Bus', 'Karachi', 'Quetta', 'Khuzdar', '["07:30 AM","04:30 PM"]', '[{"label":"Sleeper (2x1)","price":4500}]', '/assets/images/al-munir.jpg', 'Active'),
  ('bus-3', 'Shandar Daiwoo', 'Business Class', 'Quetta', 'Karachi', 'Khuzdar', '["07:30 AM","04:30 PM"]', '[{"label":"2/1 Seat","price":3500},{"label":"2/2 Seat","price":3000}]', '/assets/images/shandar-daiwoo.jpg', 'Active'),
  ('bus-4', 'Shandar Daiwoo', 'Business Class', 'Karachi', 'Quetta', 'Khuzdar', '["07:30 AM","04:30 PM"]', '[{"label":"2/1 Seat","price":3500},{"label":"2/2 Seat","price":2000}]', '/assets/images/shandar-daiwoo.jpg', 'Active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO schedules (schedule_id, route_id, vehicle_id, operator, bus_name, category, seat_layout, bus_type, from_city, to_city, via, from_terminal, to_terminal, departure_time, arrival_time, ticket_price, seats_available, status) VALUES
  ('sch-101', 'rt-bus-qta-khi', 'veh-bus-1', 'Al Munir Royal Coach', 'Al Munir Royal Sleeper (Morning)', 'Sleeper', '2x1', 'Sleeper Bus', 'Quetta', 'Karachi', 'Khuzdar', 'Saryab Road Terminal, Quetta', 'Cantt Station Terminal, Karachi', '07:30 AM', '06:30 PM', 4500, 16, 'Active'),
  ('sch-102', 'rt-bus-qta-khi', 'veh-bus-1', 'Al Munir Royal Coach', 'Al Munir Royal Sleeper (Evening)', 'Sleeper', '2x1', 'Sleeper Bus', 'Quetta', 'Karachi', 'Khuzdar', 'Zarghoon Road Terminal, Quetta', 'Sohrab Goth Terminal, Karachi', '04:30 PM', '04:00 AM', 4500, 14, 'Active'),
  ('sch-103', 'rt-bus-qta-khi', 'veh-bus-2', 'Shandar Daiwoo', 'Shandar Business Class (Morning)', 'Business Class', '2x2', 'Business Class', 'Quetta', 'Karachi', 'Khuzdar', 'Saryab Road Terminal, Quetta', 'Saddar Terminal, Karachi', '07:30 AM', '06:30 PM', 3500, 22, 'Active'),
  ('sch-104', 'rt-bus-qta-khi', 'veh-bus-2', 'Shandar Daiwoo', 'Shandar Business Class (Evening)', 'Business Class', '2x2', 'Business Class', 'Quetta', 'Karachi', 'Khuzdar', 'Saryab Road Terminal, Quetta', 'Saddar Terminal, Karachi', '04:30 PM', '03:30 AM', 3500, 20, 'Active'),
  ('sch-105', 'rt-bus-khi-qta', 'veh-bus-1', 'Al Munir Royal Coach', 'Al Munir Royal Sleeper (Return Morning)', 'Sleeper', '2x1', 'Sleeper Bus', 'Karachi', 'Quetta', 'Khuzdar', 'Cantt Station Terminal, Karachi', 'Saryab Road Terminal, Quetta', '07:30 AM', '06:30 PM', 4500, 18, 'Active'),
  ('sch-106', 'rt-bus-khi-qta', 'veh-bus-2', 'Shandar Daiwoo', 'Shandar Business Class (Return Evening)', 'Business Class', '2x2', 'Business Class', 'Karachi', 'Quetta', 'Khuzdar', 'Sohrab Goth Terminal, Karachi', 'Zarghoon Road Terminal, Quetta', '04:30 PM', '03:30 AM', 3500, 24, 'Active')
ON CONFLICT (schedule_id) DO NOTHING;

INSERT INTO cars (car_id, vehicle_id, model, type, seats, daily_rate, image_2d_url, features, fares, available, status) VALUES
  ('car-1', 'veh-car-1', 'Toyota Corolla GLi', 'Sedan (AC)', 4, 7500, '/assets/images/corolla-gli.jpg', '["Chilled AC","4 Passengers","Spacious Trunk","Verified Highway Chauffeur","1 Luggage Item / Passenger"]', '{"khuzdar":{"route":"Quetta ⇄ Khuzdar","frontSeat":8500,"backSeat":7500,"completeCar":30000},"sukkur":{"route":"Quetta ⇄ Sukkur","frontSeat":11000,"backSeat":10000,"completeCar":40000}}', 1, 'Active'),
  ('car-2', 'veh-car-2', 'Toyota Corolla Grande', 'Executive Sedan', 4, 7500, '/assets/images/corolla-grande.jpg', '["Sunroof","Leather Upholstery","Smooth Motorway Ride","Chilled Dual AC","1 Luggage Item / Passenger"]', '{"khuzdar":{"route":"Quetta ⇄ Khuzdar","frontSeat":8500,"backSeat":7500,"completeCar":30000},"sukkur":{"route":"Quetta ⇄ Sukkur","frontSeat":11000,"backSeat":10000,"completeCar":40000}}', 1, 'Active'),
  ('car-3', 'veh-car-3', 'Toyota Fielder', 'Estate / Wagon', 4, 7500, '/assets/images/toyota-fielder.jpg', '["Extra Luggage Boot","Fuel Efficient","Chilled AC","Ideal for Family & Business","1 Luggage Item / Passenger"]', '{"khuzdar":{"route":"Quetta ⇄ Khuzdar","frontSeat":8500,"backSeat":7500,"completeCar":30000},"sukkur":{"route":"Quetta ⇄ Sukkur","frontSeat":11000,"backSeat":10000,"completeCar":40000}}', 1, 'Active')
ON CONFLICT (car_id) DO NOTHING;

INSERT INTO popular_routes (id, route_id, from_city, to_city, via, category, bus_type, layout, price, operator, departure_time, image, status) VALUES
  ('r1', 'rt-bus-qta-khi', 'Quetta', 'Karachi', 'Khuzdar', 'Sleeper', 'Sleeper Bus', '2x1', 4500, 'Al Munir Royal Coach', '07:30 AM', '/assets/images/sleeper-bus.jpg', 'Active'),
  ('r2', 'rt-bus-qta-khi', 'Quetta', 'Karachi', 'Khuzdar', 'Sleeper', 'Sleeper Bus', '2x1', 4500, 'Al Munir Royal Coach', '04:30 PM', '/assets/images/sleeper-bus.jpg', 'Active'),
  ('r3', 'rt-bus-qta-khi', 'Quetta', 'Karachi', 'Khuzdar', 'Business Class', 'Business Class', '2x2', 3500, 'Shandar Daiwoo', '07:30 AM', '/assets/images/business-bus.jpg', 'Active'),
  ('r4', 'rt-bus-qta-khi', 'Quetta', 'Karachi', 'Khuzdar', 'Business Class', 'Business Class', '2x2', 3500, 'Shandar Daiwoo', '04:30 PM', '/assets/images/business-bus.jpg', 'Active'),
  ('r5', 'rt-bus-khi-qta', 'Karachi', 'Quetta', 'Khuzdar', 'Sleeper', 'Sleeper Bus', '2x1', 4500, 'Al Munir Royal Coach', '07:30 AM', '/assets/images/sleeper-bus.jpg', 'Active'),
  ('r6', 'rt-bus-khi-qta', 'Karachi', 'Quetta', 'Khuzdar', 'Business Class', 'Business Class', '2x2', 3500, 'Shandar Daiwoo', '04:30 PM', '/assets/images/business-bus.jpg', 'Active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO settings (setting_key, setting_value, updated_at) VALUES
  ('app_name', 'EasyTravel', '2026-11-13T00:00:00.000Z'),
  ('service_fee_pkr', '500', '2026-11-13T00:00:00.000Z'),
  ('payment_easypaisa', '03363739610', '2026-11-13T00:00:00.000Z'),
  ('payment_bank_name', 'Bank Al Falah', '2026-11-13T00:00:00.000Z'),
  ('payment_bank_account', '00601004849348', '2026-11-13T00:00:00.000Z')
ON CONFLICT (setting_key) DO NOTHING;
