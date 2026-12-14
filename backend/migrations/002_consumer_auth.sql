-- ============================================================================
-- Migration 002: Enable authenticated CONSUMER accounts for product verification
-- ============================================================================

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check CHECK (role IN ('ADMIN', 'MANUFACTURER', 'CONSUMER'));
