-- ============================================================================
-- Migration 0009: Schema Parity & Customer/Admin Auth Hardening
-- Strictly non-destructive (ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS)
-- ============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_key VARCHAR(25) NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Active';

UPDATE users
SET phone_key = RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\D', '', 'g'), 10)
WHERE phone_key IS NULL
  AND phone IS NOT NULL
  AND LENGTH(REGEXP_REPLACE(phone, '\D', '', 'g')) >= 7;

ALTER TABLE booking_seats ADD COLUMN IF NOT EXISTS active_slot_seat VARCHAR(180) NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(80) NULL;

CREATE INDEX IF NOT EXISTS idx_users_phone_key ON users (phone_key);
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_bookings_user_created ON bookings (user_id, created_at DESC);
