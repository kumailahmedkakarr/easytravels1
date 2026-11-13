-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0003: Row Level Security (RLS)
-- Strictly protects private passenger, CNIC, phone, OTP, payment & admin data.
-- Anonymous callers may ONLY read public catalog tables & insert contact messages.
-- Authenticated customers may ONLY read their own profile, bookings, tickets,
-- passengers, and payments. Service role handles server API orchestration.
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'schema_migrations', 'admins', 'users', 'customer_profiles', 'companies', 'terminals',
    'routes', 'vehicles', 'buses', 'cars', 'schedules', 'popular_routes',
    'bookings', 'passengers', 'seats', 'booking_seats', 'seat_locks',
    'payments', 'tickets', 'ticket_otps', 'security_audit_logs', 'messages', 'settings'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- 1. Service-role full access policies (backend Express/Node server)
DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'schema_migrations', 'admins', 'users', 'customer_profiles', 'companies', 'terminals',
    'routes', 'vehicles', 'buses', 'cars', 'schedules', 'popular_routes',
    'bookings', 'passengers', 'seats', 'booking_seats', 'seat_locks',
    'payments', 'tickets', 'ticket_otps', 'security_audit_logs', 'messages', 'settings'
  ]
  LOOP
    pol := 'service_role_all_' || tbl;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = pol) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I FOR ALL TO service_role USING (true) WITH CHECK (true)',
        pol, tbl
      );
    END IF;
  END LOOP;
END $$;

-- 2. Public catalog read-only policies (no private user or payment fields exist here)
DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['companies', 'terminals', 'routes', 'vehicles', 'buses', 'cars', 'schedules', 'popular_routes']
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

-- 3. Authenticated customer self-only read policies (ZERO cross-customer / anon leaks)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'customer_select_own_user') THEN
    CREATE POLICY customer_select_own_user ON users
      FOR SELECT TO authenticated
      USING (auth.uid()::text = id OR LOWER(COALESCE(auth.jwt() ->> 'email', '')) = LOWER(email));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'customer_profiles' AND policyname = 'customer_select_own_profile') THEN
    CREATE POLICY customer_select_own_profile ON customer_profiles
      FOR SELECT TO authenticated
      USING (auth.uid()::text = user_id OR LOWER(COALESCE(auth.jwt() ->> 'email', '')) = LOWER(email));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bookings' AND policyname = 'customer_select_own_bookings') THEN
    CREATE POLICY customer_select_own_bookings ON bookings
      FOR SELECT TO authenticated
      USING (
        is_archived = 0 AND (
          auth.uid()::text = user_id
          OR (COALESCE(auth.jwt() ->> 'email', '') <> '' AND LOWER(auth.jwt() ->> 'email') = LOWER(COALESCE(user_email, '')))
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'passengers' AND policyname = 'customer_select_own_passengers') THEN
    CREATE POLICY customer_select_own_passengers ON passengers
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.id = passengers.booking_id
            AND b.is_archived = 0
            AND (
              auth.uid()::text = b.user_id
              OR (COALESCE(auth.jwt() ->> 'email', '') <> '' AND LOWER(auth.jwt() ->> 'email') = LOWER(COALESCE(b.user_email, '')))
            )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'payments' AND policyname = 'customer_select_own_payments') THEN
    CREATE POLICY customer_select_own_payments ON payments
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.id = payments.booking_id
            AND b.is_archived = 0
            AND (
              auth.uid()::text = b.user_id
              OR (COALESCE(auth.jwt() ->> 'email', '') <> '' AND LOWER(auth.jwt() ->> 'email') = LOWER(COALESCE(b.user_email, '')))
            )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tickets' AND policyname = 'customer_select_own_tickets') THEN
    CREATE POLICY customer_select_own_tickets ON tickets
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.id = tickets.booking_id
            AND b.is_archived = 0
            AND (
              auth.uid()::text = b.user_id
              OR (COALESCE(auth.jwt() ->> 'email', '') <> '' AND LOWER(auth.jwt() ->> 'email') = LOWER(COALESCE(b.user_email, '')))
            )
        )
      );
  END IF;

  -- Contact messages: anonymous visitors may submit a contact message, never read others' messages
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages' AND policyname = 'public_insert_contact_messages') THEN
    CREATE POLICY public_insert_contact_messages ON messages
      FOR INSERT TO anon, authenticated
      WITH CHECK (LENGTH(TRIM(name)) >= 2 AND LENGTH(TRIM(email)) >= 5 AND LENGTH(TRIM(message)) >= 2);
  END IF;
END $$;

-- 4. Revoke direct anonymous access on sensitive tables and restrict RPC grants
REVOKE ALL ON TABLE admins, users, customer_profiles, bookings, passengers, booking_seats, payments, tickets, ticket_otps, security_audit_logs, settings FROM anon;
GRANT EXECUTE ON FUNCTION get_slot_taken_seats(VARCHAR) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION get_public_booking_summary(VARCHAR) TO anon, authenticated, service_role;
