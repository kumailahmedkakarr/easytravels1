-- ============================================================================
-- EasyTravel Supabase PostgreSQL Migration 0008
-- Non-Destructive Query Indexes & RLS InitPlan Policy Optimization
-- Idempotent across fresh and existing Supabase deployments.
-- ============================================================================

-- 1. High-impact indexes for seat locking, active seat availability, user lists & email lookups
CREATE INDEX IF NOT EXISTS idx_seat_locks_schedule_expires ON seat_locks (schedule_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_booking_seats_slot_active ON booking_seats (slot_key, is_active);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments (booking_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user_email_archived ON bookings (LOWER(user_email), is_archived, created_at);

-- 2. Optimize RLS policies with initplan scalar subqueries ((select auth.uid()), (select auth.jwt()))
--    so PostgreSQL evaluates auth context once per statement instead of per row.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'customer_select_own_user') THEN
    ALTER POLICY customer_select_own_user ON users
      USING ((select auth.uid())::text = id OR LOWER(COALESCE((select auth.jwt()) ->> 'email', '')) = LOWER(email));
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'customer_profiles' AND policyname = 'customer_select_own_profile') THEN
    ALTER POLICY customer_select_own_profile ON customer_profiles
      USING ((select auth.uid())::text = user_id OR LOWER(COALESCE((select auth.jwt()) ->> 'email', '')) = LOWER(email));
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'bookings' AND policyname = 'customer_select_own_bookings') THEN
    ALTER POLICY customer_select_own_bookings ON bookings
      USING (
        is_archived = 0 AND (
          (select auth.uid())::text = user_id
          OR (COALESCE((select auth.jwt()) ->> 'email', '') <> '' AND LOWER((select auth.jwt()) ->> 'email') = LOWER(COALESCE(user_email, '')))
        )
      );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'passengers' AND policyname = 'customer_select_own_passengers') THEN
    ALTER POLICY customer_select_own_passengers ON passengers
      USING (
        EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.id = passengers.booking_id
            AND b.is_archived = 0
            AND (
              (select auth.uid())::text = b.user_id
              OR (COALESCE((select auth.jwt()) ->> 'email', '') <> '' AND LOWER((select auth.jwt()) ->> 'email') = LOWER(COALESCE(b.user_email, '')))
            )
        )
      );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'payments' AND policyname = 'customer_select_own_payments') THEN
    ALTER POLICY customer_select_own_payments ON payments
      USING (
        EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.id = payments.booking_id
            AND b.is_archived = 0
            AND (
              (select auth.uid())::text = b.user_id
              OR (COALESCE((select auth.jwt()) ->> 'email', '') <> '' AND LOWER((select auth.jwt()) ->> 'email') = LOWER(COALESCE(b.user_email, '')))
            )
        )
      );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tickets' AND policyname = 'customer_select_own_tickets') THEN
    ALTER POLICY customer_select_own_tickets ON tickets
      USING (
        EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.id = tickets.booking_id
            AND b.is_archived = 0
            AND (
              (select auth.uid())::text = b.user_id
              OR (COALESCE((select auth.jwt()) ->> 'email', '') <> '' AND LOWER((select auth.jwt()) ->> 'email') = LOWER(COALESCE(b.user_email, '')))
            )
        )
      );
  END IF;
END $$;

-- 3. Record Migration 0008 idempotently
INSERT INTO schema_migrations (version, description, checksum, applied_at)
VALUES (
  '202611150008_query_and_rls_performance',
  'Non-destructive seat lock, booking seat, user, payment indexes and RLS initplan optimization',
  'migration-0008-perf-rls',
  NOW()::text
)
ON CONFLICT (version) DO NOTHING;
