-- 006_global_identity.sql
-- Identité GLOBALE : une personne = une seule fiche sur toute la plateforme.
--   • persons               : fiche unique (identifiant BEN-xxxxxx, nom, date de naissance)
--   • beneficiaries.person_id : chaque organisme rattache SES enregistrements à la fiche globale
--   • person_accounts / person_activation_tokens / person_sessions : espace personnel du bénéficiaire
--   • identity_reviews      : demandes « même personne ? » — AUCUNE fusion automatique, validation SANGOTECH
--   • certificates.document_source / source_document_* / qr_placement : document propre de l'organisme
-- Décisions : date de naissance obligatoire (nouvelles fiches) ; homonymes = même nom, date différente.
BEGIN;

CREATE EXTENSION IF NOT EXISTS unaccent;

-- ---------------------------------------------------------------- clé d'identité (source de vérité = la base)
-- Insensible à la casse, aux accents, à la ponctuation et à l'ORDRE prénom/nom (jetons triés).
-- ex. identity_key('Aïcha','KAMGA') = identity_key('kamga','aicha') = 'aicha kamga'
CREATE OR REPLACE FUNCTION identity_key(first_name text, last_name text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT COALESCE(string_agg(t, ' ' ORDER BY t COLLATE "C"), '')
  FROM (
    SELECT unnest(string_to_array(
      btrim(regexp_replace(regexp_replace(
        lower(public.unaccent('public.unaccent', coalesce(first_name,'') || ' ' || coalesce(last_name,''))),
        '[’''`´_.\-]', ' ', 'g'), '[^a-z0-9 ]', '', 'g'), ' '), ' ')) AS t
  ) s WHERE t <> ''
$$;

-- ---------------------------------------------------------------- personnes
CREATE SEQUENCE IF NOT EXISTS person_identifier_seq START 1;

CREATE TABLE persons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL UNIQUE DEFAULT ('BEN-' || lpad(nextval('person_identifier_seq')::text, 6, '0')),
  first_name text NOT NULL,
  last_name text NOT NULL,
  -- NULL uniquement pour les fiches HISTORIQUES (créées avant cette migration) : à compléter par l'organisme.
  birth_date date CHECK (birth_date IS NULL OR birth_date >= DATE '1900-01-01'),
  identity_key text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','MERGED')),
  merged_into uuid REFERENCES persons(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (merged_into IS NULL OR merged_into <> id)
);
CREATE INDEX persons_identity_key_idx ON persons(identity_key);
-- Garantie FINALE en base : même nom ET même date de naissance = une seule fiche active.
CREATE UNIQUE INDEX persons_identity_uq ON persons(identity_key, birth_date) WHERE status = 'ACTIVE' AND birth_date IS NOT NULL;

-- ---------------------------------------------------------------- rattachement org ↔ personne
ALTER TABLE beneficiaries ADD COLUMN person_id uuid REFERENCES persons(id);

-- Reprise de l'existant : une fiche par bénéficiaire historique (jamais de fusion automatique).
ALTER TABLE persons ADD COLUMN legacy_beneficiary_id uuid;
INSERT INTO persons(first_name, last_name, identity_key, legacy_beneficiary_id, created_at)
  SELECT first_name, last_name, identity_key(first_name, last_name), id, created_at FROM beneficiaries ORDER BY created_at, id;
UPDATE beneficiaries b SET person_id = p.id FROM persons p WHERE p.legacy_beneficiary_id = b.id;
ALTER TABLE persons DROP COLUMN legacy_beneficiary_id;
ALTER TABLE beneficiaries ALTER COLUMN person_id SET NOT NULL;
CREATE INDEX beneficiaries_person_idx ON beneficiaries(person_id);
CREATE UNIQUE INDEX beneficiaries_org_person_uq ON beneficiaries(organization_id, person_id);

-- ---------------------------------------------------------------- espace personnel du bénéficiaire
CREATE TABLE person_accounts (
  person_id uuid PRIMARY KEY REFERENCES persons(id),
  status text NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACTIVE','SUSPENDED')),
  password_hash text,
  email citext,
  failed_attempts int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE person_activation_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES persons(id),
  organization_id uuid REFERENCES organizations(id),
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX person_activation_person_idx ON person_activation_tokens(person_id);
CREATE TABLE person_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES persons(id),
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX person_sessions_person_idx ON person_sessions(person_id);

-- ---------------------------------------------------------------- demandes de vérification d'identité
CREATE TABLE identity_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','MERGED','REJECTED')),
  requested_by_org uuid NOT NULL REFERENCES organizations(id),
  requested_by_user uuid REFERENCES users(id),
  submitted_first_name text NOT NULL,
  submitted_last_name text NOT NULL,
  submitted_birth_date date NOT NULL,
  existing_person_id uuid NOT NULL REFERENCES persons(id),
  decision_note text,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX identity_reviews_pending_uq
  ON identity_reviews(requested_by_org, existing_person_id, submitted_birth_date) WHERE status = 'PENDING';
CREATE INDEX identity_reviews_status_idx ON identity_reviews(status, created_at DESC);

-- ---------------------------------------------------------------- document propre de l'organisme
ALTER TABLE certificates
  ADD COLUMN document_source text NOT NULL DEFAULT 'TEMPLATE' CHECK (document_source IN ('TEMPLATE','CUSTOM')),
  ADD COLUMN source_document_key text,
  ADD COLUMN source_document_name text,
  ADD COLUMN source_document_mime text,
  ADD COLUMN qr_placement jsonb,
  ADD CONSTRAINT certificates_custom_requires_source
    CHECK (document_source = 'TEMPLATE' OR (source_document_key IS NOT NULL AND qr_placement IS NOT NULL));

-- ---------------------------------------------------------------- Row-Level Security
-- Les données d'identité sont GLOBALES : aucun accès direct côté organisme (sauf lecture des personnes
-- que l'organisme a lui-même rattachées). Toute opération inter-organismes passe par le contexte système,
-- et n'expose que des données masquées (voir services/identity.ts).
ALTER TABLE persons ENABLE ROW LEVEL SECURITY;
ALTER TABLE persons FORCE ROW LEVEL SECURITY;
CREATE POLICY person_read ON persons FOR SELECT
  USING (app_bypass() OR EXISTS (SELECT 1 FROM beneficiaries b WHERE b.person_id = persons.id AND b.organization_id = app_org_id()));
CREATE POLICY person_write ON persons FOR ALL USING (app_bypass()) WITH CHECK (app_bypass());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['person_accounts','person_activation_tokens','person_sessions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_only ON %I USING (app_bypass()) WITH CHECK (app_bypass())', t);
  END LOOP;
  ALTER TABLE identity_reviews ENABLE ROW LEVEL SECURITY;
  ALTER TABLE identity_reviews FORCE ROW LEVEL SECURITY;
  CREATE POLICY review_read ON identity_reviews FOR SELECT USING (app_bypass() OR requested_by_org = app_org_id());
  CREATE POLICY review_write ON identity_reviews FOR ALL USING (app_bypass()) WITH CHECK (app_bypass());
END $$;

-- ---------------------------------------------------------------- droits du rôle applicatif
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sango_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON persons, person_accounts, person_activation_tokens, person_sessions, identity_reviews TO sango_app;
    GRANT USAGE, SELECT ON SEQUENCE person_identifier_seq TO sango_app;
  END IF;
END $$;

COMMIT;
