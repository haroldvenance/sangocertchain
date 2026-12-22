BEGIN;

CREATE TABLE person_password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES persons(id),
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX person_password_resets_person_idx ON person_password_resets(person_id);
CREATE INDEX person_password_resets_expiry_idx ON person_password_resets(expires_at) WHERE used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE person_password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE person_password_resets FORCE ROW LEVEL SECURITY;
CREATE POLICY system_only ON person_password_resets
  USING (app_bypass()) WITH CHECK (app_bypass());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sango_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON person_password_resets TO sango_app;
  END IF;
END $$;

COMMIT;
