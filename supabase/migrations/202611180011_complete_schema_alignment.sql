-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0011: Complete Schema Alignment
-- Strictly non-destructive (ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).
-- Repairs:
--   1. Adds users.phone_key + backfill + index (prevents 500s on register/phone lookup).
--   2. Adds booking_seats.active_slot_seat + backfill + unique partial index.
--   3. Widens company_id, bus_id, schedule_id, seat_layout_id, from_city, to_city, via
--      to VARCHAR(64)/VARCHAR(60) safely without dropping tables or constraints.
--   4. Aligns bookings.payment_verified column default to 0 for new pending bookings.
--   5. Adds targeted lookup indexes for fast ticket/reference/user booking queries.
-- ============================================================================

-- 1. Align users columns and backfill normalized 10-digit phone_key
ALTER TABLE IF EXISTS users
  ADD COLUMN IF NOT EXISTS phone_key VARCHAR(25) NULL,
  ADD COLUMN IF NOT EXISTS session_version INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

UPDATE users
SET phone_key = RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\D', '', 'g'), 10)
WHERE (phone_key IS NULL OR TRIM(phone_key) = '')
  AND COALESCE(phone, '') <> '';

CREATE INDEX IF NOT EXISTS idx_users_phone_key ON users (phone_key);

-- 2. Align booking_seats columns and active_slot_seat concurrency guard
ALTER TABLE IF EXISTS booking_seats
  ADD COLUMN IF NOT EXISTS is_active INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS released_at VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS active_slot_seat VARCHAR(180) NULL;

UPDATE booking_seats bs
SET active_slot_seat = CASE
  WHEN COALESCE(bs.is_active, 1) = 1
    AND NOT EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = bs.booking_id
        AND (b.status IN ('Cancelled', 'Rejected') OR COALESCE(b.is_archived, 0) = 1)
    )
  THEN LEFT(bs.slot_key || '|' || bs.seat, 180)
  ELSE NULL
END
WHERE (bs.active_slot_seat IS NULL AND COALESCE(bs.is_active, 1) = 1)
   OR EXISTS (
     SELECT 1 FROM bookings b
     WHERE b.id = bs.booking_id
       AND (b.status IN ('Cancelled', 'Rejected') OR COALESCE(b.is_archived, 0) = 1)
       AND (bs.is_active = 1 OR bs.active_slot_seat IS NOT NULL)
   );

CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_seats_active_slot_seat
  ON booking_seats (slot_key, seat)
  WHERE is_active = 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_seats_active_slot_seat_key
  ON booking_seats (active_slot_seat)
  WHERE active_slot_seat IS NOT NULL;

-- 3. Align bookings defaults & idempotency column
ALTER TABLE IF EXISTS bookings
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS company_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS bus_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS schedule_id VARCHAR(64) NULL;

ALTER TABLE IF EXISTS bookings
  ALTER COLUMN payment_verified SET DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_idempotency_key_nonempty
  ON bookings (LOWER(TRIM(idempotency_key)))
  WHERE idempotency_key IS NOT NULL AND TRIM(idempotency_key) <> '' AND is_archived = 0;

-- 4. Safely widen identifier & city columns to avoid string truncation errors
DO $$
BEGIN
  ALTER TABLE IF EXISTS routes ALTER COLUMN company_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS terminals ALTER COLUMN company_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS vehicles ALTER COLUMN company_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS buses ALTER COLUMN company_id TYPE VARCHAR(64), ALTER COLUMN seat_layout_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS schedules ALTER COLUMN company_id TYPE VARCHAR(64), ALTER COLUMN bus_id TYPE VARCHAR(64), ALTER COLUMN seat_layout_id TYPE VARCHAR(64), ALTER COLUMN route_id TYPE VARCHAR(64), ALTER COLUMN vehicle_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS bookings ALTER COLUMN company_id TYPE VARCHAR(64), ALTER COLUMN bus_id TYPE VARCHAR(64), ALTER COLUMN schedule_id TYPE VARCHAR(64), ALTER COLUMN user_id TYPE VARCHAR(64), ALTER COLUMN customer_profile_id TYPE VARCHAR(64), ALTER COLUMN from_city TYPE VARCHAR(60), ALTER COLUMN to_city TYPE VARCHAR(60), ALTER COLUMN via TYPE VARCHAR(60);
  ALTER TABLE IF EXISTS seat_locks ALTER COLUMN schedule_id TYPE VARCHAR(64), ALTER COLUMN user_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS payments ALTER COLUMN company_id TYPE VARCHAR(64), ALTER COLUMN customer_profile_id TYPE VARCHAR(64);
  ALTER TABLE IF EXISTS security_audit_logs ALTER COLUMN company_id TYPE VARCHAR(64);
EXCEPTION
  WHEN feature_not_supported OR undefined_table THEN NULL;
END $$;

-- 5. Fast lookup indexes for ticket search, customer history, and phone matching
CREATE INDEX IF NOT EXISTS idx_bookings_ticket_number_upper
  ON bookings (UPPER(TRIM(ticket_number)))
  WHERE ticket_number IS NOT NULL AND is_archived = 0;

CREATE INDEX IF NOT EXISTS idx_bookings_phone_archived_created
  ON bookings (phone_key, is_archived, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookings_user_id_archived_created
  ON bookings (user_id, is_archived, created_at DESC);

-- 6. Ensure public catalog RLS policies exist across all catalog tables
DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['companies', 'terminals', 'routes', 'vehicles', 'buses', 'cars', 'schedules', 'popular_routes', 'bus_types']
  LOOP
    pol := 'public_read_active_' || tbl;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = pol) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I FOR SELECT TO anon, authenticated USING (COALESCE(status, ''Active'') = ''Active'')',
        pol, tbl
      );
    END IF;
  END LOOP;
END $$;

-- 7. Record migration idempotently
INSERT INTO schema_migrations (version, description, checksum, applied_at)
VALUES (
  '202611180011_complete_schema_alignment',
  'Align users.phone_key, booking_seats.active_slot_seat, VARCHAR(64) IDs, payment_verified default, and customer/ticket lookup indexes',
  'alignment-v11',
  TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
ON CONFLICT (version) DO UPDATE SET
  applied_at = EXCLUDED.applied_at,
  description = EXCLUDED.description;
