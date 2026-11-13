-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0005:
-- Booking Idempotency, Column Guards, and Legacy PK Compatibility
-- Strictly non-destructive: zero data deletion.
-- ============================================================================

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS ticket_number VARCHAR(40) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS via VARCHAR(60) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS class_label VARCHAR(80) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS phone_key VARCHAR(25) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(80) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS user_email VARCHAR(120) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_lat DOUBLE PRECISION NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pickup_lng DOUBLE PRECISION NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_at VARCHAR(30) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS route_id VARCHAR(36) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS vehicle_id VARCHAR(36) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS schedule_id VARCHAR(36) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slot_key VARCHAR(150) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(80) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_profile_id VARCHAR(64) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_verified INT NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_at VARCHAR(30) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS verified_by VARCHAR(120) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS is_archived INT NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS archived_at VARCHAR(30) NULL;

DO $$
DECLARE
  stmt TEXT;
  alter_stmts TEXT[] := ARRAY[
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
    'ALTER TABLE bookings ALTER COLUMN user_id TYPE VARCHAR(64)',
    'ALTER TABLE bookings ALTER COLUMN customer_profile_id TYPE VARCHAR(64)',
    'ALTER TABLE users ALTER COLUMN id TYPE VARCHAR(64)',
    'ALTER TABLE customer_profiles ALTER COLUMN id TYPE VARCHAR(64)',
    'ALTER TABLE customer_profiles ALTER COLUMN user_id TYPE VARCHAR(64)',
    'ALTER TABLE seat_locks ALTER COLUMN user_id TYPE VARCHAR(64)',
    'ALTER TABLE payments ALTER COLUMN customer_profile_id TYPE VARCHAR(64)',
    'ALTER TABLE tickets ALTER COLUMN customer_profile_id TYPE VARCHAR(64)',
    'ALTER TABLE tickets ALTER COLUMN ticket_number TYPE VARCHAR(40)'
  ];
BEGIN
  FOREACH stmt IN ARRAY alter_stmts LOOP
    BEGIN
      EXECUTE stmt;
    EXCEPTION
      WHEN feature_not_supported THEN
        RAISE NOTICE 'Skipped policy-referenced alter (%): %', stmt, SQLERRM;
    END;
  END LOOP;
END $$;

ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS is_active INT NOT NULL DEFAULT 1;
ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS released_at VARCHAR(30) NULL;

-- Ensure booking_seats primary key includes booking_id so released (is_active = 0)
-- history is preserved when another customer rebooks the same seat.
DO $$
DECLARE
  v_pk_name TEXT;
  v_pk_cols INT;
BEGIN
  SELECT c.conname, array_length(c.conkey, 1)
    INTO v_pk_name, v_pk_cols
  FROM pg_constraint c
  WHERE c.conrelid = 'booking_seats'::regclass
    AND c.contype = 'p'
  LIMIT 1;

  IF v_pk_name IS NOT NULL AND COALESCE(v_pk_cols, 0) < 3 THEN
    EXECUTE format('ALTER TABLE booking_seats DROP CONSTRAINT %I', v_pk_name);
    ALTER TABLE booking_seats ADD PRIMARY KEY (slot_key, seat, booking_id);
  ELSIF v_pk_name IS NULL THEN
    ALTER TABLE booking_seats ADD PRIMARY KEY (slot_key, seat, booking_id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_idempotency_key_nonempty
  ON bookings (LOWER(TRIM(idempotency_key)))
  WHERE idempotency_key IS NOT NULL AND TRIM(idempotency_key) <> '' AND is_archived = 0;

CREATE INDEX IF NOT EXISTS idx_bookings_slot_key ON bookings (slot_key);
CREATE INDEX IF NOT EXISTS idx_seat_locks_schedule ON seat_locks (schedule_id, expires_at);
