-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0002: Triggers & Automatic DB Ops
-- 1. Customer registration auto-inserts/syncs customer_profiles records.
-- 2. Confirmed + payment-verified bookings auto-generate unique ticket records.
-- 3. Booking status updates sync payment records & release seats safely.
-- 4. Append-only / no-physical-delete enforcement on all transactional tables.
-- 5. Safe public non-PII RPC helpers for seat availability & booking status.
-- ============================================================================

-- Helper function: sync customer_profiles whenever users row is inserted or updated
CREATE OR REPLACE FUNCTION et_sync_customer_profile_from_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone_key VARCHAR(20);
  v_now VARCHAR(30);
BEGIN
  v_now := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_phone_key := RIGHT(REGEXP_REPLACE(COALESCE(NEW.phone, ''), '\D', '', 'g'), 10);

  INSERT INTO customer_profiles (
    id, user_id, full_name, email, phone, phone_key, cnic, current_address, status, created_at, updated_at
  ) VALUES (
    'prof-' || NEW.id,
    NEW.id,
    NEW.name,
    LOWER(TRIM(NEW.email)),
    NEW.phone,
    v_phone_key,
    NEW.cnic,
    NEW.current_address,
    COALESCE(NEW.status, 'Active'),
    COALESCE(NULLIF(TRIM(NEW.created_at), ''), v_now),
    v_now
  )
  ON CONFLICT (user_id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    phone = EXCLUDED.phone,
    phone_key = EXCLUDED.phone_key,
    cnic = EXCLUDED.cnic,
    current_address = EXCLUDED.current_address,
    status = EXCLUDED.status,
    updated_at = v_now;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_users_sync_customer_profile') THEN
    CREATE TRIGGER trg_users_sync_customer_profile
      AFTER INSERT OR UPDATE ON users
      FOR EACH ROW
      EXECUTE FUNCTION et_sync_customer_profile_from_user();
  END IF;
END $$;

-- Helper function: auto-sync payments, unique tickets, and seat state on booking changes
CREATE OR REPLACE FUNCTION et_sync_booking_downstream()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now VARCHAR(30);
  v_ticket_num VARCHAR(30);
  v_profile_id VARCHAR(36);
  v_pay_status VARCHAR(30);
  v_seats_summary VARCHAR(120);
BEGIN
  v_now := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  IF NEW.customer_profile_id IS NOT NULL THEN
    v_profile_id := NEW.customer_profile_id;
  ELSIF NEW.user_id IS NOT NULL THEN
    SELECT id INTO v_profile_id FROM customer_profiles WHERE user_id = NEW.user_id LIMIT 1;
  END IF;

  v_pay_status := CASE
    WHEN NEW.is_archived = 1 THEN 'Archived'
    WHEN NEW.status = 'Cancelled' THEN 'Cancelled'
    WHEN NEW.status = 'Rejected' THEN 'Rejected'
    WHEN NEW.status IN ('Confirmed', 'Completed') AND NEW.payment_verified = 1 THEN 'Verified'
    ELSE COALESCE(NULLIF(TRIM(NEW.status), ''), 'Pending Verification')
  END;

  INSERT INTO payments (
    id, booking_id, customer_profile_id, method, transaction_ref, amount, currency,
    status, verified_at, verified_by, created_at, updated_at
  ) VALUES (
    'pay-' || NEW.id,
    NEW.id,
    v_profile_id,
    COALESCE(NULLIF(TRIM(NEW.payment_method), ''), 'EasyPaisa'),
    NULLIF(TRIM(COALESCE(NEW.transaction_id, '')), ''),
    NEW.total_amount,
    'PKR',
    v_pay_status,
    NEW.verified_at,
    NEW.verified_by,
    COALESCE(NULLIF(TRIM(NEW.created_at), ''), v_now),
    v_now
  )
  ON CONFLICT (booking_id) DO UPDATE SET
    customer_profile_id = COALESCE(EXCLUDED.customer_profile_id, payments.customer_profile_id),
    method = EXCLUDED.method,
    transaction_ref = COALESCE(EXCLUDED.transaction_ref, payments.transaction_ref),
    amount = EXCLUDED.amount,
    status = EXCLUDED.status,
    verified_at = COALESCE(EXCLUDED.verified_at, payments.verified_at),
    verified_by = COALESCE(EXCLUDED.verified_by, payments.verified_by),
    updated_at = v_now;

  -- Generate unique ticket record when confirmed and payment-verified
  IF NEW.status IN ('Confirmed', 'Completed') AND NEW.payment_verified = 1 AND NEW.is_archived = 0 THEN
    v_ticket_num := COALESCE(NULLIF(TRIM(NEW.ticket_number), ''), 'TKT-' || TO_CHAR(NOW(), 'YYYY') || '-' || UPPER(SUBSTRING(REPLACE(NEW.id, '-', ''), 1, 10)));
    v_seats_summary := LEFT(REGEXP_REPLACE(COALESCE(NEW.seats, ''), '[\[\]"]', '', 'g'), 120);

    INSERT INTO tickets (
      id, booking_id, ticket_number, customer_profile_id, passenger_name, route_summary,
      travel_date, departure_time, seats_summary, total_amount, status, issued_at, issued_by, created_at, updated_at
    ) VALUES (
      'tkt-' || NEW.id,
      NEW.id,
      v_ticket_num,
      v_profile_id,
      NEW.contact_name,
      NEW.from_city || ' -> ' || NEW.to_city,
      NEW.travel_date,
      NEW.dep_time,
      v_seats_summary,
      NEW.total_amount,
      NEW.status,
      COALESCE(NEW.verified_at, v_now),
      COALESCE(NEW.verified_by, 'system'),
      COALESCE(NULLIF(TRIM(NEW.created_at), ''), v_now),
      v_now
    )
    ON CONFLICT (booking_id) DO UPDATE SET
      status = EXCLUDED.status,
      issued_at = COALESCE(tickets.issued_at, EXCLUDED.issued_at),
      issued_by = COALESCE(EXCLUDED.issued_by, tickets.issued_by),
      updated_at = v_now;
  ELSIF NEW.status IN ('Cancelled', 'Rejected') OR NEW.is_archived = 1 THEN
    UPDATE booking_seats
      SET is_active = 0, released_at = COALESCE(released_at, NEW.cancelled_at, NEW.archived_at, v_now)
      WHERE booking_id = NEW.id AND is_active = 1;

    UPDATE seats
      SET status = 'Available', booking_id = NULL, updated_at = v_now
      WHERE booking_id = NEW.id AND status = 'Booked';

    UPDATE tickets
      SET status = CASE WHEN NEW.is_archived = 1 THEN 'Archived' ELSE NEW.status END,
          updated_at = v_now
      WHERE booking_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_bookings_sync_downstream') THEN
    CREATE TRIGGER trg_bookings_sync_downstream
      AFTER INSERT OR UPDATE ON bookings
      FOR EACH ROW
      EXECUTE FUNCTION et_sync_booking_downstream();
  END IF;
END $$;

-- Never physically delete historical / transactional records
CREATE OR REPLACE FUNCTION et_prevent_record_deletion()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Physical deletion is disabled on table %. Use status archiving instead.', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE FUNCTION et_prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'security_audit_logs is strictly append-only and cannot be modified or deleted.'
    USING ERRCODE = '42501';
END;
$$;

DO $$
DECLARE
  tbl TEXT;
  t_name TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'admins', 'users', 'customer_profiles', 'companies', 'terminals', 'routes', 'vehicles',
    'buses', 'cars', 'schedules', 'popular_routes', 'bookings', 'passengers',
    'booking_seats', 'payments', 'tickets', 'ticket_otps', 'messages'
  ]
  LOOP
    t_name := 'trg_no_delete_' || tbl;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = t_name) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION et_prevent_record_deletion()',
        t_name, tbl
      );
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_immutable_audit_delete') THEN
    CREATE TRIGGER trg_immutable_audit_delete
      BEFORE DELETE ON security_audit_logs
      FOR EACH ROW EXECUTE FUNCTION et_prevent_audit_log_mutation();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_immutable_audit_update') THEN
    CREATE TRIGGER trg_immutable_audit_update
      BEFORE UPDATE ON security_audit_logs
      FOR EACH ROW EXECUTE FUNCTION et_prevent_audit_log_mutation();
  END IF;
END $$;

-- Non-PII public RPCs for Supabase client reads (no passenger or payment data exposed)
CREATE OR REPLACE FUNCTION get_slot_taken_seats(p_slot_key VARCHAR)
RETURNS TABLE (seat VARCHAR)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT bs.seat
  FROM booking_seats bs
  WHERE bs.slot_key = p_slot_key AND bs.is_active = 1;
$$;

CREATE OR REPLACE FUNCTION get_public_booking_summary(p_booking_ref VARCHAR)
RETURNS TABLE (
  booking_ref VARCHAR,
  booking_type VARCHAR,
  status VARCHAR,
  from_city VARCHAR,
  to_city VARCHAR,
  travel_date CHAR(10),
  dep_time VARCHAR,
  operator_name VARCHAR,
  payment_verified INT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id, b.booking_type, b.status, b.from_city, b.to_city, b.travel_date, b.dep_time, b.operator_name, b.payment_verified
  FROM bookings b
  WHERE UPPER(b.id) = UPPER(TRIM(p_booking_ref)) AND b.is_archived = 0
  LIMIT 1;
$$;
