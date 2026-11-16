-- 005_ops_retrying.sql
-- Phase 5 — Claim atomique des retries d'alertes (FOR UPDATE SKIP LOCKED).
-- Un statut intermédiaire RETRYING permet à deux workers concurrents de ne
-- jamais retenter le même envoi d'e-mail.
BEGIN;

ALTER TABLE ops_alerts DROP CONSTRAINT IF EXISTS ops_alerts_status_check;
ALTER TABLE ops_alerts ADD CONSTRAINT ops_alerts_status_check
  CHECK (status IN ('PENDING','SENT','FAILED','SKIPPED','SUPPRESSED','RETRYING'));

CREATE INDEX IF NOT EXISTS ops_alerts_retrying_idx
  ON ops_alerts(last_attempt_at) WHERE status = 'RETRYING';

COMMIT;