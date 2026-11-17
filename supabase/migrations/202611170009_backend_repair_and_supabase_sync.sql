-- ============================================================================
-- Ease Traveling Migration 0009: Backend Repair, Trigger Sync & Schema Alignment
-- Strictly non-destructive (CREATE OR REPLACE / IF NOT EXISTS / ALTER). Zero DROP.
-- Fixes:
--   1. et_sync_booking_downstream(): widens v_profile_id VARCHAR(64), v_ticket_num VARCHAR(40),
--      truncates route_summary safely to 120 chars, populates payments.company_id from bookings,
--      and clears active_slot_seat = NULL on Cancelled/Rejected/Archived bookings.
--   2. Widens tickets.route_summary & payments.company_id if older shorter lengths exist.
--   3. Adds missing lower(email) and created_at indexes for fast auth & booking lookups.
-- ============================================================================

DO $$
BEGIN
  ALTER TABLE IF EXISTS tickets ALTER COLUMN route_summary TYPE VARCHAR(160);
EXCEPTION
  WHEN feature_not_supported THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE IF EXISTS payments ALTER COLUMN company_id TYPE VARCHAR(64);
EXCEPTION
  WHEN feature_not_supported THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE IF EXISTS customer_profiles
    ALTER COLUMN id TYPE VARCHAR(64),
    ALTER COLUMN user_id TYPE VARCHAR(64);
EXCEPTION
  WHEN feature_not_supported THEN NULL;
END $$;

-- Re-create downstream booking trigger function cleanly with safe column widths, NOT NULL ticket columns, & active_slot_seat release
CREATE OR REPLACE FUNCTION et_sync_booking_downstream()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now VARCHAR(30);
  v_profile_id VARCHAR(64);
  v_ticket_num VARCHAR(40);
  v_pay_status VARCHAR(30);
  v_route_summary VARCHAR(160);
  v_seats_summary VARCHAR(120);
BEGIN
  v_now := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  IF NEW.customer_profile_id IS NOT NULL THEN
    v_profile_id := LEFT(NEW.customer_profile_id, 64);
  ELSIF NEW.user_id IS NOT NULL THEN
    SELECT id INTO v_profile_id
    FROM customer_profiles
    WHERE user_id = NEW.user_id
    LIMIT 1;
  END IF;

  v_pay_status := CASE
    WHEN COALESCE(NEW.is_archived, 0) = 1 THEN 'Archived'
    WHEN NEW.status = 'Rejected' THEN 'Rejected'
    WHEN NEW.status = 'Cancelled' THEN 'Cancelled'
    WHEN NEW.status IN ('Confirmed', 'Completed') AND COALESCE(NEW.payment_verified, 0) = 1 THEN 'Verified'
    ELSE 'Pending Verification'
  END;

  INSERT INTO payments (
    id, booking_id, company_id, customer_profile_id, method, transaction_ref, amount,
    currency, status, verified_at, verified_by, created_at, updated_at
  )
  VALUES (
    LEFT('pay-' || NEW.id, 36),
    NEW.id,
    NEW.company_id,
    v_profile_id,
    COALESCE(NULLIF(TRIM(NEW.payment_method), ''), 'EasyPaisa'),
    NULLIF(TRIM(COALESCE(NEW.transaction_id, '')), ''),
    COALESCE(NEW.total_amount, 0),
    'PKR',
    v_pay_status,
    CASE WHEN v_pay_status = 'Verified' THEN COALESCE(NEW.verified_at, v_now) ELSE NULL END,
    CASE WHEN v_pay_status = 'Verified' THEN NEW.verified_by ELSE NULL END,
    COALESCE(NULLIF(TRIM(NEW.created_at), ''), v_now),
    v_now
  )
  ON CONFLICT (booking_id) DO UPDATE SET
    company_id          = COALESCE(NEW.company_id, payments.company_id),
    customer_profile_id = COALESCE(EXCLUDED.customer_profile_id, payments.customer_profile_id),
    method              = EXCLUDED.method,
    transaction_ref     = COALESCE(EXCLUDED.transaction_ref, payments.transaction_ref),
    amount              = EXCLUDED.amount,
    status              = CASE
                            WHEN payments.status = 'Refunded' THEN 'Refunded'
                            WHEN COALESCE(NEW.is_archived, 0) = 1 THEN 'Archived'
                            WHEN NEW.status IN ('Cancelled', 'Rejected') THEN NEW.status
                            WHEN NEW.status IN ('Confirmed', 'Completed') AND COALESCE(NEW.payment_verified, 0) = 1 THEN 'Verified'
                            ELSE payments.status
                          END,
    verified_at         = CASE
                            WHEN NEW.status IN ('Confirmed', 'Completed') AND COALESCE(NEW.payment_verified, 0) = 1
                              THEN COALESCE(NEW.verified_at, payments.verified_at, v_now)
                            ELSE payments.verified_at
                          END,
    verified_by         = CASE
                            WHEN NEW.status IN ('Confirmed', 'Completed') AND COALESCE(NEW.payment_verified, 0) = 1
                              THEN COALESCE(NEW.verified_by, payments.verified_by)
                            ELSE payments.verified_by
                          END,
    updated_at          = v_now;

  -- Generate or refresh unique ticket record only when confirmed and payment-verified
  IF NEW.status IN ('Confirmed', 'Completed') AND COALESCE(NEW.payment_verified, 0) = 1 AND COALESCE(NEW.is_archived, 0) = 0 THEN
    v_ticket_num := COALESCE(
      NULLIF(TRIM(NEW.ticket_number), ''),
      'TKT-' || TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY') || '-' || UPPER(SUBSTRING(REPLACE(NEW.id, '-', ''), 1, 10))
    );
    v_route_summary := LEFT(COALESCE(NEW.from_city, 'Quetta') || ' -> ' || COALESCE(NEW.to_city, 'Karachi'), 160);
    v_seats_summary := LEFT(REGEXP_REPLACE(COALESCE(NEW.seats, ''), '[\[\]"]', '', 'g'), 120);

    INSERT INTO tickets (
      id, booking_id, ticket_number, customer_profile_id, passenger_name, route_summary,
      travel_date, departure_time, seats_summary, total_amount, status, issued_at, issued_by, created_at, updated_at
    )
    VALUES (
      LEFT('tkt-' || NEW.id, 36),
      NEW.id,
      LEFT(v_ticket_num, 40),
      v_profile_id,
      COALESCE(NULLIF(TRIM(NEW.contact_name), ''), 'Customer'),
      v_route_summary,
      COALESCE(NULLIF(TRIM(NEW.travel_date), ''), TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD')),
      COALESCE(NEW.dep_time, '07:30 AM'),
      COALESCE(NULLIF(v_seats_summary, ''), 'Reserved'),
      COALESCE(NEW.total_amount, 0),
      NEW.status,
      COALESCE(NEW.verified_at, v_now),
      COALESCE(NEW.verified_by, 'system'),
      COALESCE(NULLIF(TRIM(NEW.created_at), ''), v_now),
      v_now
    )
    ON CONFLICT (booking_id) DO UPDATE SET
      ticket_number       = EXCLUDED.ticket_number,
      customer_profile_id = COALESCE(EXCLUDED.customer_profile_id, tickets.customer_profile_id),
      passenger_name      = EXCLUDED.passenger_name,
      route_summary       = EXCLUDED.route_summary,
      travel_date         = EXCLUDED.travel_date,
      departure_time      = EXCLUDED.departure_time,
      seats_summary       = EXCLUDED.seats_summary,
      total_amount        = EXCLUDED.total_amount,
      status              = EXCLUDED.status,
      issued_at           = COALESCE(tickets.issued_at, EXCLUDED.issued_at),
      issued_by           = COALESCE(EXCLUDED.issued_by, tickets.issued_by),
      updated_at          = v_now;
  ELSIF NEW.status IN ('Cancelled', 'Rejected') OR COALESCE(NEW.is_archived, 0) = 1 THEN
    UPDATE booking_seats
    SET is_active = 0,
        active_slot_seat = NULL,
        released_at = COALESCE(released_at, NEW.cancelled_at, NEW.archived_at, v_now)
    WHERE booking_id = NEW.id
      AND (is_active = 1 OR active_slot_seat IS NOT NULL);

    UPDATE seats
    SET status = 'Available',
        booking_id = NULL,
        updated_at = v_now
    WHERE booking_id = NEW.id
      AND status = 'Booked';

    UPDATE tickets
    SET status = CASE WHEN COALESCE(NEW.is_archived, 0) = 1 THEN 'Archived' ELSE NEW.status END,
        updated_at = v_now
    WHERE booking_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

-- Fast case-insensitive auth & booking recency indexes
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users ((LOWER(email)));
CREATE INDEX IF NOT EXISTS idx_admins_email_lower ON admins ((LOWER(email)));
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_company_status ON payments (company_id, status);

INSERT INTO schema_migrations (version, description, checksum, applied_at)
VALUES (
  '202611170009_backend_repair_and_supabase_sync',
  'Fix et_sync_booking_downstream column bounds/company_id/active_slot_seat release and add case-insensitive auth indexes',
  'repair-v9',
  TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
ON CONFLICT (version) DO UPDATE SET
  applied_at = EXCLUDED.applied_at,
  description = EXCLUDED.description;
