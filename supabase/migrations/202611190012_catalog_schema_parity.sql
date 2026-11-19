-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0012: Catalog Schema Parity
-- Strictly non-destructive (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
-- Repairs:
--   1. Ensures bus_types, bus_seat_layouts, bus_seats, route_stops exist with all columns.
--   2. Adds all extended catalog columns on companies, terminals, routes, buses, schedules, cars.
--   3. Safely widens route_id & vehicle_id on schedules to VARCHAR(64) if narrower.
--   4. Ensures RLS service_role and public read policies exist on all catalog tables.
-- ============================================================================

-- 1. Create catalog tables if missing
CREATE TABLE IF NOT EXISTS bus_types (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  category VARCHAR(40) NOT NULL DEFAULT 'Standard',
  default_layout_type VARCHAR(40) NOT NULL DEFAULT '2x2 Standard',
  seat_count INT NOT NULL DEFAULT 40,
  facilities TEXT NULL,
  description VARCHAR(300) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NULL,
  updated_at VARCHAR(30) NULL
);

CREATE TABLE IF NOT EXISTS bus_seat_layouts (
  id VARCHAR(64) PRIMARY KEY,
  company_id VARCHAR(64) NULL,
  bus_id VARCHAR(64) NULL,
  name VARCHAR(120) NOT NULL,
  layout_type VARCHAR(40) NOT NULL DEFAULT '2x2 Standard',
  total_seats INT NOT NULL DEFAULT 32,
  rows_count INT NOT NULL DEFAULT 8,
  cols_count INT NOT NULL DEFAULT 5,
  aisle_after_col INT NOT NULL DEFAULT 2,
  config_json TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  created_at VARCHAR(30) NULL,
  updated_at VARCHAR(30) NULL
);

CREATE TABLE IF NOT EXISTS bus_seats (
  id VARCHAR(80) PRIMARY KEY,
  layout_id VARCHAR(64) NOT NULL,
  bus_id VARCHAR(64) NULL,
  seat_code VARCHAR(16) NOT NULL,
  row_no INT NOT NULL DEFAULT 1,
  col_no INT NOT NULL DEFAULT 1,
  seat_type VARCHAR(30) NOT NULL DEFAULT 'Standard',
  deck VARCHAR(20) NOT NULL DEFAULT 'Lower',
  price_override INT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Available',
  notes VARCHAR(160) NULL,
  updated_at VARCHAR(30) NULL
);

CREATE TABLE IF NOT EXISTS route_stops (
  id VARCHAR(64) PRIMARY KEY,
  route_id VARCHAR(64) NOT NULL,
  stop_order INT NOT NULL DEFAULT 1,
  city VARCHAR(80) NOT NULL,
  terminal_id VARCHAR(64) NULL,
  terminal_name VARCHAR(120) NULL,
  arrival_offset_min INT NOT NULL DEFAULT 0,
  fare_from_origin INT NULL
);

-- 2. Non-destructive column additions across catalog tables
ALTER TABLE IF EXISTS companies
  ADD COLUMN IF NOT EXISTS code VARCHAR(24) NULL,
  ADD COLUMN IF NOT EXISTS slug VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS email VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS phone VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS city_headquarters VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS address VARCHAR(240) NULL,
  ADD COLUMN IF NOT EXISTS logo_url VARCHAR(300) NULL,
  ADD COLUMN IF NOT EXISTS description TEXT NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS terminals
  ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS city VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS name VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS address VARCHAR(240) NULL,
  ADD COLUMN IF NOT EXISTS phone VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS map_url VARCHAR(300) NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS routes
  ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS from_city VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS to_city VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS via VARCHAR(80) NULL DEFAULT 'Direct',
  ADD COLUMN IF NOT EXISTS distance_km INT NULL,
  ADD COLUMN IF NOT EXISTS estimated_duration VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS base_fare INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stops_json TEXT NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS route_stops
  ADD COLUMN IF NOT EXISTS route_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS stop_order INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS city VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS terminal_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS terminal_name VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS arrival_offset_min INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fare_from_origin INT NULL;

ALTER TABLE IF EXISTS bus_types
  ADD COLUMN IF NOT EXISTS name VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS category VARCHAR(40) NOT NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS default_layout_type VARCHAR(40) NOT NULL DEFAULT '2x2 Standard',
  ADD COLUMN IF NOT EXISTS seat_count INT NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS facilities TEXT NULL,
  ADD COLUMN IF NOT EXISTS description VARCHAR(300) NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS bus_seat_layouts
  ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS name VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS layout_type VARCHAR(40) NOT NULL DEFAULT '2x2 Standard',
  ADD COLUMN IF NOT EXISTS total_seats INT NOT NULL DEFAULT 32,
  ADD COLUMN IF NOT EXISTS rows_count INT NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS cols_count INT NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS aisle_after_col INT NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS config_json TEXT NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS bus_seats
  ADD COLUMN IF NOT EXISTS layout_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS seat_code VARCHAR(16) NULL,
  ADD COLUMN IF NOT EXISTS row_no INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS col_no INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS seat_type VARCHAR(30) NOT NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS deck VARCHAR(20) NOT NULL DEFAULT 'Lower',
  ADD COLUMN IF NOT EXISTS price_override INT NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(24) NOT NULL DEFAULT 'Available',
  ADD COLUMN IF NOT EXISTS notes VARCHAR(160) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS buses
  ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS bus_name VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS registration_number VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS bus_type VARCHAR(40) NOT NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS model VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS seat_layout_type VARCHAR(40) NOT NULL DEFAULT '2x2 Standard',
  ADD COLUMN IF NOT EXISTS seat_layout_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS total_seats INT NOT NULL DEFAULT 32,
  ADD COLUMN IF NOT EXISTS facilities TEXT NULL,
  ADD COLUMN IF NOT EXISTS image_url VARCHAR(300) NULL,
  ADD COLUMN IF NOT EXISTS maintenance_status VARCHAR(24) NOT NULL DEFAULT 'Operational',
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS schedules
  ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS route_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS seat_layout_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS from_city VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS to_city VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS via VARCHAR(80) NULL DEFAULT 'Direct',
  ADD COLUMN IF NOT EXISTS category VARCHAR(40) NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS bus_type VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS seat_layout VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS ticket_price INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS operator VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS departure_time VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS arrival_time VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS schedule_date VARCHAR(20) NULL DEFAULT 'daily',
  ADD COLUMN IF NOT EXISTS seats_available INT NOT NULL DEFAULT 32,
  ADD COLUMN IF NOT EXISTS category_fares TEXT NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS created_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS cars
  ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS name VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS model VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS category VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS seats INT NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS ac INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS transmission VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS fuel VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS image VARCHAR(300) NULL,
  ADD COLUMN IF NOT EXISTS plate_no VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS fares TEXT NULL,
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

-- 3. Safely widen schedules/route_stops identifiers if narrower
DO $$
BEGIN
  ALTER TABLE IF EXISTS schedules ALTER COLUMN route_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS schedules ALTER COLUMN vehicle_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS route_stops ALTER COLUMN route_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS bus_seats ALTER COLUMN layout_id TYPE VARCHAR(64);
EXCEPTION
  WHEN feature_not_supported OR undefined_table THEN NULL;
END $$;

-- 4. Catalog lookup indexes
CREATE INDEX IF NOT EXISTS idx_bus_seats_layout_id ON bus_seats (layout_id, row_no, col_no);
CREATE INDEX IF NOT EXISTS idx_bus_seat_layouts_bus_id ON bus_seat_layouts (bus_id);
CREATE INDEX IF NOT EXISTS idx_route_stops_route_order ON route_stops (route_id, stop_order);

-- 5. Enable RLS and ensure service_role + public read policies on catalog tables
DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['companies', 'terminals', 'routes', 'route_stops', 'bus_types', 'bus_seat_layouts', 'bus_seats', 'buses', 'schedules', 'cars']
  LOOP
    EXECUTE format('ALTER TABLE IF EXISTS %I ENABLE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = tbl || '_service_role_all') THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I FOR ALL TO service_role USING (true) WITH CHECK (true)',
        tbl || '_service_role_all', tbl
      );
    END IF;
    pol := 'public_read_active_' || tbl;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = pol) THEN
      IF tbl IN ('route_stops', 'bus_seats') THEN
        EXECUTE format(
          'CREATE POLICY %I ON %I FOR SELECT TO anon, authenticated USING (true)',
          pol, tbl
        );
      ELSE
        EXECUTE format(
          'CREATE POLICY %I ON %I FOR SELECT TO anon, authenticated USING (COALESCE(status, ''Active'') = ''Active'')',
          pol, tbl
        );
      END IF;
    END IF;
  END LOOP;
END $$;

-- 6. Record migration idempotently
INSERT INTO schema_migrations (version, description, checksum, applied_at)
VALUES (
  '202611190012_catalog_schema_parity',
  'Ensure all catalog tables and extended columns exist non-destructively across companies, terminals, routes, route_stops, bus_types, bus_seat_layouts, bus_seats, buses, schedules, and cars',
  'catalog-parity-v12',
  TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
ON CONFLICT (version) DO UPDATE SET
  applied_at = EXCLUDED.applied_at,
  description = EXCLUDED.description;
