-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0006
-- Multi-Company Transport Management, Custom Bus Seat Layouts, Route Stops,
-- Fine-Grained Sub-Admin RBAC Permissions, and Non-Destructive Backfill.
-- ============================================================================

CREATE TABLE IF NOT EXISTS company_admins (
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  admin_id VARCHAR(64) NOT NULL,
  company_id VARCHAR(64) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'sub_admin',
  is_primary INT NOT NULL DEFAULT 0,
  created_at VARCHAR(30) NOT NULL,
  UNIQUE (admin_id, company_id)
);

CREATE TABLE IF NOT EXISTS admin_permissions (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  admin_id VARCHAR(36) NOT NULL,
  permission_key VARCHAR(60) NOT NULL,
  granted INT NOT NULL DEFAULT 0,
  updated_by VARCHAR(120) NULL,
  updated_at VARCHAR(30) NOT NULL,
  UNIQUE (admin_id, permission_key)
);

CREATE TABLE IF NOT EXISTS route_stops (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  route_id VARCHAR(36) NOT NULL,
  stop_order INT NOT NULL,
  city_name VARCHAR(60) NOT NULL,
  terminal_name VARCHAR(120) NULL,
  stopover_minutes INT NOT NULL DEFAULT 15,
  offset_minutes INT NOT NULL DEFAULT 0,
  UNIQUE (route_id, stop_order)
);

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
);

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
);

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
);

-- Non-destructive column additions on existing core tables
ALTER TABLE companies ADD COLUMN IF NOT EXISTS address TEXT NULL;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo_url TEXT NULL;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE routes ADD COLUMN IF NOT EXISTS company_id VARCHAR(36) NULL;
ALTER TABLE routes ADD COLUMN IF NOT EXISTS estimated_duration VARCHAR(40) NULL;
ALTER TABLE routes ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL;

ALTER TABLE buses ADD COLUMN IF NOT EXISTS company_id VARCHAR(36) NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS bus_name VARCHAR(100) NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS registration_number VARCHAR(40) NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS model VARCHAR(80) NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS total_seats INT NOT NULL DEFAULT 32;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS seat_layout_id VARCHAR(36) NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS facilities TEXT NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS description TEXT NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS image TEXT NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS maintenance_status VARCHAR(30) NOT NULL DEFAULT 'Operational';
ALTER TABLE buses ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;
ALTER TABLE buses ALTER COLUMN image TYPE TEXT;

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS company_id VARCHAR(36) NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS bus_id VARCHAR(36) NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS seat_layout_id VARCHAR(36) NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS category_fares TEXT NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS schedule_date VARCHAR(20) NOT NULL DEFAULT 'daily';
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS company_id VARCHAR(36) NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_status_note TEXT NULL;

ALTER TABLE security_audit_logs ADD COLUMN IF NOT EXISTS company_id VARCHAR(36) NULL;
ALTER TABLE security_audit_logs ADD COLUMN IF NOT EXISTS entity_type VARCHAR(40) NULL;
ALTER TABLE security_audit_logs ADD COLUMN IF NOT EXISTS entity_id VARCHAR(64) NULL;

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_company_admins_admin ON company_admins (admin_id);
CREATE INDEX IF NOT EXISTS idx_company_admins_company ON company_admins (company_id);
CREATE INDEX IF NOT EXISTS idx_admin_permissions_admin ON admin_permissions (admin_id);
CREATE INDEX IF NOT EXISTS idx_bus_seat_layouts_bus ON bus_seat_layouts (bus_id);
CREATE INDEX IF NOT EXISTS idx_bus_seats_layout ON bus_seats (layout_id);
CREATE INDEX IF NOT EXISTS idx_route_stops_route ON route_stops (route_id);
CREATE INDEX IF NOT EXISTS idx_schedules_company_bus ON schedules (company_id, bus_id);
CREATE INDEX IF NOT EXISTS idx_bookings_company_bus ON bookings (company_id, bus_id);

-- Row Level Security for new tables
DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['company_admins', 'admin_permissions', 'route_stops', 'bus_types', 'bus_seat_layouts', 'bus_seats']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    pol := 'service_role_all_' || tbl;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = pol) THEN
      EXECUTE format('CREATE POLICY %I ON %I FOR ALL TO service_role USING (true) WITH CHECK (true)', pol, tbl);
    END IF;
  END LOOP;
END $$;

REVOKE ALL ON TABLE company_admins, admin_permissions FROM anon;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bus_types' AND policyname = 'public_read_active_bus_types') THEN
    CREATE POLICY public_read_active_bus_types ON bus_types FOR SELECT TO anon, authenticated USING (COALESCE(status, 'Active') = 'Active');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bus_seat_layouts' AND policyname = 'public_read_bus_seat_layouts') THEN
    CREATE POLICY public_read_bus_seat_layouts ON bus_seat_layouts FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bus_seats' AND policyname = 'public_read_bus_seats') THEN
    CREATE POLICY public_read_bus_seats ON bus_seats FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'route_stops' AND policyname = 'public_read_route_stops') THEN
    CREATE POLICY public_read_route_stops ON route_stops FOR SELECT TO anon, authenticated USING (true);
  END IF;
END $$;

-- Idempotent default Bus Types seed
INSERT INTO bus_types (id, name, default_layout_type, default_rows, default_cols, description, is_system, status, created_at)
VALUES
  ('bt-sleeper', 'Sleeper', '2x1', 6, 3, 'Luxury double-deck lower/upper sleeper berths with privacy curtains', 1, 'Active', NOW()::text),
  ('bt-business', 'Business Class', '2x2', 8, 4, 'Spacious reclining executive highway seating with leg rests', 1, 'Active', NOW()::text),
  ('bt-standard', 'Standard', '2x2', 10, 4, 'Comfortable standard air-conditioned highway coach', 1, 'Active', NOW()::text),
  ('bt-executive', 'Executive', '2x1', 8, 3, '2x1 wide leather VIP seats for long intercity routes', 1, 'Active', NOW()::text)
ON CONFLICT (id) DO NOTHING;

-- Backfill existing companies addresses and timestamps
UPDATE companies SET address = COALESCE(address, city_headquarters || ' Head Office Terminal'), created_at = COALESCE(created_at, NOW()::text), updated_at = COALESCE(updated_at, NOW()::text);

-- Backfill existing buses with company_id and seat_layout_id links
UPDATE buses SET company_id = 'comp-1' WHERE company_id IS NULL AND LOWER(operator) LIKE '%munir%';
UPDATE buses SET company_id = 'comp-2' WHERE company_id IS NULL AND LOWER(operator) LIKE '%shandar%';
UPDATE buses SET company_id = 'comp-3' WHERE company_id IS NULL AND LOWER(operator) LIKE '%faisal%';
UPDATE buses SET company_id = 'comp-4' WHERE company_id IS NULL AND LOWER(operator) LIKE '%daewoo%';

-- Backfill schedules with company_id / bus_id where matching
UPDATE schedules SET company_id = 'comp-1', bus_id = COALESCE(bus_id, 'bus-1'), seat_layout_id = COALESCE(seat_layout_id, 'layout-bus-1')
  WHERE LOWER(operator) LIKE '%munir%' AND from_city = 'Quetta';
UPDATE schedules SET company_id = 'comp-1', bus_id = COALESCE(bus_id, 'bus-2'), seat_layout_id = COALESCE(seat_layout_id, 'layout-bus-2')
  WHERE LOWER(operator) LIKE '%munir%' AND from_city = 'Karachi';
UPDATE schedules SET company_id = 'comp-2', bus_id = COALESCE(bus_id, 'bus-3'), seat_layout_id = COALESCE(seat_layout_id, 'layout-bus-3')
  WHERE LOWER(operator) LIKE '%shandar%' AND from_city = 'Quetta';
UPDATE schedules SET company_id = 'comp-2', bus_id = COALESCE(bus_id, 'bus-4'), seat_layout_id = COALESCE(seat_layout_id, 'layout-bus-4')
  WHERE LOWER(operator) LIKE '%shandar%' AND from_city = 'Karachi';

-- Default visual seat layouts for the 4 baseline buses
INSERT INTO bus_seat_layouts (id, company_id, bus_id, name, bus_type, arrangement, rows_count, cols_count, aisle_after_cols, driver_position, door_position, has_upper_deck, config_json, created_at, updated_at)
VALUES
  ('layout-bus-1', 'comp-1', 'bus-1', 'Al Munir Royal Sleeper 2x1', 'Sleeper', '2x1', 6, 3, '[2]', 'left', 'left', 1, '{"frontLabel":"Driver Cabin","seatPrefix":"row"}', NOW()::text, NOW()::text),
  ('layout-bus-2', 'comp-1', 'bus-2', 'Al Munir Royal Sleeper Return 2x1', 'Sleeper', '2x1', 6, 3, '[2]', 'left', 'left', 1, '{"frontLabel":"Driver Cabin","seatPrefix":"row"}', NOW()::text, NOW()::text),
  ('layout-bus-3', 'comp-2', 'bus-3', 'Shandar Business Class 2x2', 'Business Class', '2x2', 8, 4, '[2]', 'left', 'left', 0, '{"frontLabel":"Driver Cabin","seatPrefix":"row"}', NOW()::text, NOW()::text),
  ('layout-bus-4', 'comp-2', 'bus-4', 'Shandar Business Class Return 2x2', 'Business Class', '2x2', 8, 4, '[2]', 'left', 'left', 0, '{"frontLabel":"Driver Cabin","seatPrefix":"row"}', NOW()::text, NOW()::text)
ON CONFLICT (id) DO NOTHING;

UPDATE buses SET seat_layout_id = 'layout-' || id, total_seats = CASE WHEN type = 'Sleeper' THEN 36 ELSE 32 END
WHERE id IN ('bus-1', 'bus-2', 'bus-3', 'bus-4') AND seat_layout_id IS NULL;

-- Backfill route_stops for Quetta <-> Karachi via Khuzdar
INSERT INTO route_stops (id, route_id, stop_order, city_name, terminal_name, stopover_minutes, offset_minutes)
VALUES
  ('rs-1', 'rt-qta-khi', 1, 'Quetta', 'Saryab Road Terminal', 0, 0),
  ('rs-2', 'rt-qta-khi', 2, 'Khuzdar', 'Khuzdar Highway Bypass Stop', 20, 270),
  ('rs-3', 'rt-qta-khi', 3, 'Karachi', 'Cantt Station Terminal', 0, 660),
  ('rs-4', 'rt-khi-qta', 1, 'Karachi', 'Saddar / Cantt Terminal', 0, 0),
  ('rs-5', 'rt-khi-qta', 2, 'Khuzdar', 'Khuzdar Highway Bypass Stop', 20, 390),
  ('rs-6', 'rt-khi-qta', 3, 'Quetta', 'Saryab Road Terminal', 0, 660)
ON CONFLICT (id) DO NOTHING;

-- Backfill company_admins assignments for default sub-admins
INSERT INTO company_admins (id, admin_id, company_id, role, is_primary, created_at)
SELECT 'ca-' || a.id || '-comp-1', a.id, 'comp-1', COALESCE(a.role, 'sub_admin'), 1, NOW()::text
FROM admins a
WHERE LOWER(a.company) LIKE '%munir%' AND COALESCE(a.role, '') <> 'super_admin'
ON CONFLICT (admin_id, company_id) DO NOTHING;

INSERT INTO company_admins (id, admin_id, company_id, role, is_primary, created_at)
SELECT 'ca-' || a.id || '-comp-2', a.id, 'comp-2', COALESCE(a.role, 'sub_admin'), 1, NOW()::text
FROM admins a
WHERE LOWER(a.company) LIKE '%shandar%' AND COALESCE(a.role, '') <> 'super_admin'
ON CONFLICT (admin_id, company_id) DO NOTHING;

-- Record migration 0006 idempotently
INSERT INTO schema_migrations (version, description, checksum, applied_at)
VALUES (
  '202611140006_multi_company_platform_upgrade',
  'Multi-company transport platform, visual seat layouts, route stops, and sub-admin RBAC permissions',
  'migration-0006-multi-company-rbac',
  NOW()::text
)
ON CONFLICT (version) DO NOTHING;
