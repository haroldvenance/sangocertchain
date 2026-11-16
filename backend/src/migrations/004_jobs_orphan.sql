-- 004_jobs_orphan.sql
-- Phase 2 — Reprise des tâches orphelines.
-- Distingue « worker crashé » (RUNNING verrouillée trop longtemps) de
-- « tâche qui échoue » (attempts épuisés). Trois orphelinages consécutifs
-- marquent la tâche FAILED avec last_error='ORPHAN_LIMIT_EXCEEDED'.
BEGIN;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS orphan_count int NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS jobs_orphan_idx ON jobs(status, locked_at) WHERE status = 'RUNNING';
COMMIT;