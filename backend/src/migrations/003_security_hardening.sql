-- 003_security_hardening.sql
-- Phase 1 — Sécurité fondamentale
--   • Chaîne de hash sur audit_logs (prev_hash, row_hash) + état par chaîne
--   • Anti-replay TOTP (used_totp_codes)
BEGIN;

-- ---------------------------------------------------------------- chaîne d'audit
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS prev_hash text;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS row_hash  text;

CREATE TABLE IF NOT EXISTS audit_chain_state (
  chain_key   text PRIMARY KEY,
  last_hash   text NOT NULL,
  last_id     bigint NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- anti-replay TOTP
CREATE TABLE IF NOT EXISTS used_totp_codes (
  user_id   uuid   NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counter   bigint NOT NULL,
  used_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, counter)
);
CREATE INDEX IF NOT EXISTS idx_used_totp_codes_used_at ON used_totp_codes(used_at);

-- ---------------------------------------------------------------- droits du rôle applicatif
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sango_app') THEN
    GRANT SELECT, INSERT, UPDATE ON audit_chain_state TO sango_app;
    GRANT SELECT, INSERT, DELETE ON used_totp_codes  TO sango_app;
  END IF;
END $$;

COMMIT;