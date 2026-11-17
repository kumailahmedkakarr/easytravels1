-- ============================================================================
-- Ease Traveling Migration 0010: Complete User Profile & Account Management
-- Strictly non-destructive (ADD COLUMN IF NOT EXISTS / CREATE POLICY IF NOT EXISTS).
-- Extends existing `users` and `customer_profiles` tables with personal details,
-- notification preferences, verified email change state, avatar storage links,
-- session versioning for cross-session invalidation, and RLS self-update rules.
-- ============================================================================

ALTER TABLE IF EXISTS users
  ADD COLUMN IF NOT EXISTS phone_key VARCHAR(25) NULL,
  ADD COLUMN IF NOT EXISTS session_version INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at VARCHAR(30) NULL;

ALTER TABLE IF EXISTS customer_profiles
  ADD COLUMN IF NOT EXISTS city VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS gender VARCHAR(24) NULL,
  ADD COLUMN IF NOT EXISTS date_of_birth VARCHAR(10) NULL,
  ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS avatar_path VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS notify_booking_email INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS notify_booking_sms INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS notify_promo_updates INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_verified INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS pending_email VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS pending_email_code_hash VARCHAR(128) NULL,
  ADD COLUMN IF NOT EXISTS pending_email_expires_at BIGINT NULL,
  ADD COLUMN IF NOT EXISTS deleted_at VARCHAR(30) NULL;

-- Backfill profile rows for any pre-existing users lacking customer_profiles entries
INSERT INTO customer_profiles (
  id, user_id, full_name, email, phone, phone_key, cnic, current_address, status, created_at, updated_at
)
SELECT
  LEFT('prof-' || u.id, 64),
  u.id,
  u.name,
  LOWER(TRIM(u.email)),
  u.phone,
  COALESCE(NULLIF(u.phone_key, ''), RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '\D', '', 'g'), 10)),
  u.cnic,
  u.current_address,
  COALESCE(u.status, 'Active'),
  COALESCE(NULLIF(TRIM(u.created_at), ''), TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM users u
WHERE NOT EXISTS (
  SELECT 1 FROM customer_profiles cp WHERE cp.user_id = u.id
)
ON CONFLICT (user_id) DO NOTHING;

-- Ensure RLS is enabled on account & activity tables
ALTER TABLE IF EXISTS users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS security_audit_logs ENABLE ROW LEVEL SECURITY;

-- Enforce self-only update policy on customer_profiles for direct authenticated callers;
-- privileged columns (status, email_verified, cnic, deleted_at) are still locked down server-side.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'customer_profiles' AND policyname = 'customer_update_own_profile'
  ) THEN
    CREATE POLICY customer_update_own_profile ON customer_profiles
      FOR UPDATE TO authenticated
      USING (auth.uid()::text = user_id)
      WITH CHECK (auth.uid()::text = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'security_audit_logs' AND policyname = 'customer_select_own_activity'
  ) THEN
    CREATE POLICY customer_select_own_activity ON security_audit_logs
      FOR SELECT TO authenticated
      USING (actor_type = 'customer' AND (actor_id = auth.uid()::text OR LOWER(actor_id) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_customer_profiles_user_id ON customer_profiles (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON security_audit_logs (actor_type, actor_id, created_at DESC);

INSERT INTO schema_migrations (version, description, checksum, applied_at)
VALUES (
  '202611180010_user_profile_and_account_management',
  'Extend users and customer_profiles with profile fields, notification preferences, verified email change, avatar URL, session_version, and self-only RLS policies',
  'profile-v10',
  TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
)
ON CONFLICT (version) DO UPDATE SET
  applied_at = EXCLUDED.applied_at,
  description = EXCLUDED.description;
