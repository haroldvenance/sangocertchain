-- 008_org_logo.sql
BEGIN;

ALTER TABLE organizations ADD COLUMN IF NOT EXISTS logo_url text;

COMMIT;