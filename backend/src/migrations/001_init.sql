-- SangoCertChain — schéma initial (V3.2)
-- Isolation multi-organisme : organization_id + Row-Level Security (FORCE).
-- Contexte de requête : set_config('app.org_id', <uuid>, true) ou set_config('app.bypass','on', true)

CREATE EXTENSION IF NOT EXISTS citext;

-- ---------------------------------------------------------------- fonctions RLS
CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.org_id', true), '')::uuid
$$;
CREATE OR REPLACE FUNCTION app_bypass() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.bypass', true), '') = 'on'
$$;

-- ---------------------------------------------------------------- organisations
CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL,
  trade_name text,
  organization_type text NOT NULL,
  country_code char(2) NOT NULL DEFAULT 'CM',
  city text,
  address text,
  phone text,
  email citext NOT NULL,
  website text,
  registration_number text,
  representative_name text,
  status text NOT NULL DEFAULT 'IN_REVIEW'
    CHECK (status IN ('IN_REVIEW','VALIDATED','REJECTED','SUSPENDED')),
  status_reason text,
  require_approval boolean NOT NULL DEFAULT false,
  disclose_beneficiary_name boolean NOT NULL DEFAULT false,
  logo_key text,
  brand_color text NOT NULL DEFAULT '#173B67',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  validated_at timestamptz,
  validated_by uuid
);
CREATE INDEX organizations_status_idx ON organizations(status);
CREATE INDEX organizations_legal_name_idx ON organizations(lower(legal_name));
CREATE INDEX organizations_email_idx ON organizations(email);
CREATE INDEX organizations_reg_idx ON organizations(registration_number);

-- ---------------------------------------------------------------- utilisateurs
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
  is_platform_admin boolean NOT NULL DEFAULT false,
  mfa_enabled boolean NOT NULL DEFAULT false,
  mfa_secret text,
  failed_attempts int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  mfa_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

-- ---------------------------------------------------------------- rôles & permissions
CREATE TABLE roles (
  code text PRIMARY KEY,
  label text NOT NULL,
  description text
);
CREATE TABLE permissions (
  code text PRIMARY KEY,
  description text NOT NULL
);
CREATE TABLE role_permissions (
  role_code text NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

CREATE TABLE organization_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  user_id uuid NOT NULL REFERENCES users(id),
  role_code text NOT NULL REFERENCES roles(code),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
  invited_by uuid REFERENCES users(id),
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);
CREATE INDEX memberships_user_idx ON organization_memberships(user_id);

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  email citext NOT NULL,
  role_code text NOT NULL REFERENCES roles(code),
  token_hash text NOT NULL UNIQUE,
  message text,
  invited_by uuid REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organization_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  document_type text NOT NULL,
  storage_key text NOT NULL,
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  file_size int NOT NULL,
  uploaded_by uuid REFERENCES users(id),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING','ACCEPTED','REJECTED')),
  review_comment text
);

-- ---------------------------------------------------------------- bénéficiaires
CREATE TABLE beneficiaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  first_name text NOT NULL,
  last_name text NOT NULL,
  email citext,
  phone text,
  external_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX beneficiaries_org_email_uq ON beneficiaries(organization_id, email) WHERE email IS NOT NULL;
CREATE INDEX beneficiaries_org_name_idx ON beneficiaries(organization_id, lower(last_name), lower(first_name));

-- ---------------------------------------------------------------- types & modèles
CREATE TABLE certificate_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES organizations(id),
  name text NOT NULL,
  code text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX certificate_types_global_code_uq ON certificate_types(code) WHERE organization_id IS NULL;
CREATE UNIQUE INDEX certificate_types_org_code_uq ON certificate_types(organization_id, code) WHERE organization_id IS NOT NULL;

CREATE TABLE certificate_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES organizations(id),
  certificate_type_id uuid NOT NULL REFERENCES certificate_types(id),
  name text NOT NULL,
  version int NOT NULL DEFAULT 1,
  template_definition jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX templates_org_type_idx ON certificate_templates(organization_id, certificate_type_id, status);

-- ---------------------------------------------------------------- certificats
CREATE TABLE certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  beneficiary_id uuid NOT NULL REFERENCES beneficiaries(id),
  certificate_type_id uuid NOT NULL REFERENCES certificate_types(id),
  template_id uuid REFERENCES certificate_templates(id),
  template_version int,
  public_id text,
  internal_reference text,
  title text NOT NULL,
  description text,
  issue_date date NOT NULL,
  start_date date,
  end_date date,
  expiry_date date,
  grade_or_mention text,
  signatory_name text NOT NULL,
  signatory_title text NOT NULL,
  business_status text NOT NULL DEFAULT 'DRAFT'
    CHECK (business_status IN ('DRAFT','PENDING_APPROVAL','REJECTED','ISSUING','ISSUED','REVOKED','REPLACED')),
  created_by uuid REFERENCES users(id),
  submitted_by uuid REFERENCES users(id),
  issued_by uuid REFERENCES users(id),
  issued_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  revocation_reason text,
  replaced_by_certificate_id uuid REFERENCES certificates(id),
  replaces_certificate_id uuid REFERENCES certificates(id),
  rejection_reason text,
  issuing_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (replaced_by_certificate_id IS NULL OR replaced_by_certificate_id <> id),
  CHECK (replaces_certificate_id IS NULL OR replaces_certificate_id <> id),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE UNIQUE INDEX certificates_public_id_uq ON certificates(public_id) WHERE public_id IS NOT NULL;
CREATE INDEX certificates_org_status_idx ON certificates(organization_id, business_status, created_at DESC);
CREATE INDEX certificates_beneficiary_idx ON certificates(beneficiary_id);

-- Un certificat émis ne se modifie plus : seules les transitions de statut sont permises.
CREATE OR REPLACE FUNCTION certificates_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.business_status IN ('ISSUED','REVOKED','REPLACED') THEN
    IF OLD.business_status = 'ISSUED' AND NEW.business_status IN ('REVOKED','REPLACED') THEN
      IF (NEW.title, NEW.description, NEW.issue_date, NEW.start_date, NEW.end_date, NEW.signatory_name,
          NEW.signatory_title, NEW.beneficiary_id, NEW.organization_id, NEW.public_id, NEW.certificate_type_id)
         IS DISTINCT FROM
         (OLD.title, OLD.description, OLD.issue_date, OLD.start_date, OLD.end_date, OLD.signatory_name,
          OLD.signatory_title, OLD.beneficiary_id, OLD.organization_id, OLD.public_id, OLD.certificate_type_id) THEN
        RAISE EXCEPTION 'CERT_IMMUTABLE: le contenu d''un certificat émis ne peut pas être modifié';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.business_status = OLD.business_status AND
       (NEW.title, NEW.description, NEW.issue_date, NEW.signatory_name, NEW.public_id, NEW.beneficiary_id)
       IS NOT DISTINCT FROM
       (OLD.title, OLD.description, OLD.issue_date, OLD.signatory_name, OLD.public_id, OLD.beneficiary_id) THEN
      RETURN NEW; -- ex. lien replaced_by posé après coup, updated_at
    END IF;
    RAISE EXCEPTION 'CERT_IMMUTABLE: certificat % non modifiable', OLD.business_status;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER certificates_immutable_trg BEFORE UPDATE ON certificates
  FOR EACH ROW EXECUTE FUNCTION certificates_immutable();

CREATE TABLE certificate_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  certificate_id uuid NOT NULL REFERENCES certificates(id),
  document_type text NOT NULL DEFAULT 'CERTIFICATE_PDF',
  storage_key text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  file_size int NOT NULL,
  sha256_hash char(64) NOT NULL,
  document_version int NOT NULL DEFAULT 1,
  generated_at timestamptz NOT NULL DEFAULT now(),
  is_final boolean NOT NULL DEFAULT true
);
CREATE INDEX certificate_documents_hash_idx ON certificate_documents(sha256_hash);
CREATE UNIQUE INDEX certificate_documents_final_uq ON certificate_documents(certificate_id) WHERE is_final;

CREATE TABLE certificate_events (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id),
  certificate_id uuid NOT NULL REFERENCES certificates(id),
  event_type text NOT NULL,
  previous_status text,
  new_status text,
  actor_user_id uuid REFERENCES users(id),
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX certificate_events_cert_idx ON certificate_events(certificate_id, created_at);

-- ---------------------------------------------------------------- ancrage blockchain
CREATE TABLE blockchain_anchors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  certificate_id uuid NOT NULL UNIQUE REFERENCES certificates(id),
  idempotency_key text NOT NULL UNIQUE,
  network_id bigint,
  contract_address text,
  certificate_id_hash char(66) NOT NULL,
  document_hash char(66) NOT NULL,
  manifest_hash char(66) NOT NULL,
  manifest_canonical text NOT NULL,
  manifest_signature text NOT NULL,
  signing_key_id text NOT NULL,
  transaction_hash text,
  block_number bigint,
  confirmation_count int NOT NULL DEFAULT 0,
  anchor_status text NOT NULL DEFAULT 'PENDING'
    CHECK (anchor_status IN ('PENDING','SUBMITTED','CONFIRMED','FAILED')),
  revoke_status text NOT NULL DEFAULT 'NONE'
    CHECK (revoke_status IN ('NONE','PENDING','SUBMITTED','CONFIRMED','FAILED')),
  revoke_transaction_hash text,
  submitted_at timestamptz,
  confirmed_at timestamptz,
  last_checked_at timestamptz,
  attempt_count int NOT NULL DEFAULT 0,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX anchors_status_idx ON blockchain_anchors(anchor_status);

-- ---------------------------------------------------------------- émissions groupées
CREATE TABLE issuance_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  uploaded_by uuid REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  original_filename text,
  original_file_key text NOT NULL,
  file_hash char(64) NOT NULL,
  total_rows int NOT NULL DEFAULT 0,
  valid_rows int NOT NULL DEFAULT 0,
  invalid_rows int NOT NULL DEFAULT 0,
  duplicate_rows int NOT NULL DEFAULT 0,
  batch_status text NOT NULL DEFAULT 'VALIDATED'
    CHECK (batch_status IN ('VALIDATED','AWAITING_APPROVAL','QUEUED','PROCESSING','COMPLETED','COMPLETED_WITH_ERRORS','REJECTED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz
);
CREATE INDEX batches_org_idx ON issuance_batches(organization_id, created_at DESC);

CREATE TABLE issuance_batch_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  batch_id uuid NOT NULL REFERENCES issuance_batches(id) ON DELETE CASCADE,
  row_number int NOT NULL,
  raw_data jsonb NOT NULL,
  normalized_data jsonb,
  validation_status text NOT NULL CHECK (validation_status IN ('VALID','INVALID','DUPLICATE')),
  error_details jsonb NOT NULL DEFAULT '[]',
  certificate_id uuid REFERENCES certificates(id),
  processing_status text NOT NULL DEFAULT 'PENDING'
    CHECK (processing_status IN ('PENDING','PROCESSING','DONE','FAILED','SKIPPED')),
  processing_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (batch_id, row_number)
);

-- ---------------------------------------------------------------- facturation / quotas
CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  price numeric(14,2) NOT NULL DEFAULT 0,
  currency char(3) NOT NULL DEFAULT 'XAF',
  included_credits int NOT NULL,
  max_members int,
  billing_period text NOT NULL DEFAULT 'MONTHLY' CHECK (billing_period IN ('MONTHLY','YEARLY','ONE_TIME')),
  is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  plan_id uuid NOT NULL REFERENCES plans(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAST_DUE','CANCELLED','EXPIRED')),
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  renewal_date date
);
CREATE TABLE credit_ledger (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id),
  certificate_id uuid REFERENCES certificates(id),
  transaction_type text NOT NULL CHECK (transaction_type IN ('GRANT','CONSUME','RELEASE','ADJUST')),
  quantity int NOT NULL,
  balance_after int NOT NULL,
  reference text NOT NULL,
  reason text,
  actor_user_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, reference)
);
CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  invoice_number text NOT NULL UNIQUE,
  amount numeric(14,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'XAF',
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ISSUED','PAID','VOID')),
  issued_at timestamptz,
  due_at timestamptz,
  paid_at timestamptz
);

-- ---------------------------------------------------------------- audit / support / accès bénéficiaire
CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id),
  organization_id uuid REFERENCES organizations(id),
  action text NOT NULL,
  resource_type text,
  resource_id text,
  result text NOT NULL DEFAULT 'SUCCESS',
  ip_address text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_org_idx ON audit_logs(organization_id, created_at DESC);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES organizations(id),
  recipient_email citext NOT NULL,
  notification_type text NOT NULL,
  channel text NOT NULL DEFAULT 'EMAIL',
  payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','FAILED','SKIPPED')),
  attempt_count int NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE portal_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  beneficiary_id uuid NOT NULL REFERENCES beneficiaries(id),
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES organizations(id),
  beneficiary_id uuid REFERENCES beneficiaries(id),
  certificate_id uuid REFERENCES certificates(id),
  category text NOT NULL DEFAULT 'ERROR_REPORT',
  subject text NOT NULL,
  message text NOT NULL,
  contact_email citext,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE verification_events (
  id bigserial PRIMARY KEY,
  organization_id uuid REFERENCES organizations(id),
  certificate_id uuid REFERENCES certificates(id),
  channel text NOT NULL,
  outcome text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verification_events_org_idx ON verification_events(organization_id, created_at DESC);

-- ---------------------------------------------------------------- file de tâches (outbox / workers)
CREATE TABLE jobs (
  id bigserial PRIMARY KEY,
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  dedupe_key text UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','DONE','FAILED')),
  run_at timestamptz NOT NULL DEFAULT now(),
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 8,
  locked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_pending_idx ON jobs(status, run_at);

-- ---------------------------------------------------------------- append-only
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'APPEND_ONLY: % est en écriture seule', TG_TABLE_NAME; END $$;
CREATE TRIGGER certificate_events_append_only BEFORE UPDATE OR DELETE ON certificate_events
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER credit_ledger_append_only BEFORE UPDATE OR DELETE ON credit_ledger
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ---------------------------------------------------------------- Row-Level Security
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'beneficiaries','certificates','certificate_documents','certificate_events','blockchain_anchors',
    'issuance_batches','issuance_batch_rows','credit_ledger','invoices','subscriptions',
    'organization_memberships','portal_links','organization_documents','invitations'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_bypass() OR organization_id = app_org_id())
      WITH CHECK (app_bypass() OR organization_id = app_org_id())$p$, t);
  END LOOP;

  -- tables où organization_id peut être NULL (global / plateforme)
  FOREACH t IN ARRAY ARRAY['certificate_types','certificate_templates'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_read ON %I FOR SELECT
      USING (app_bypass() OR organization_id IS NULL OR organization_id = app_org_id())$p$, t);
    EXECUTE format($p$CREATE POLICY tenant_write ON %I FOR ALL
      USING (app_bypass() OR organization_id = app_org_id())
      WITH CHECK (app_bypass() OR organization_id = app_org_id())$p$, t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['audit_logs','support_requests','notifications','verification_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_read ON %I FOR SELECT
      USING (app_bypass() OR organization_id = app_org_id())$p$, t);
    EXECUTE format($p$CREATE POLICY tenant_insert ON %I FOR INSERT
      WITH CHECK (app_bypass() OR organization_id IS NULL OR organization_id = app_org_id())$p$, t);
    EXECUTE format($p$CREATE POLICY tenant_update ON %I FOR UPDATE
      USING (app_bypass() OR organization_id = app_org_id())$p$, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------- données de référence
INSERT INTO permissions(code, description) VALUES
 ('certificate.read','Consulter les certificats'),
 ('certificate.create','Préparer des certificats'),
 ('certificate.issue','Émettre des certificats'),
 ('certificate.approve','Approuver ou rejeter des émissions'),
 ('certificate.revoke','Révoquer des certificats'),
 ('certificate.replace','Remplacer des certificats'),
 ('beneficiary.read','Consulter les bénéficiaires'),
 ('beneficiary.manage','Gérer les bénéficiaires'),
 ('csv.import','Importer des lots CSV'),
 ('template.manage','Gérer types et modèles'),
 ('organization.manage','Gérer les paramètres de l''organisme'),
 ('organization.manage_users','Gérer les membres et rôles'),
 ('billing.read','Consulter abonnement et factures'),
 ('audit.read','Consulter le journal d''activité');

INSERT INTO roles(code, label, description) VALUES
 ('ORG_ADMIN','Administrateur organisme','Gestion complète de l''organisme'),
 ('MANAGER','Gestionnaire','Gestion opérationnelle des certificats'),
 ('ISSUER','Émetteur','Création et émission selon permission'),
 ('APPROVER','Approbateur','Validation des émissions sensibles'),
 ('INTERNAL_VERIFIER','Vérificateur interne','Consultation et vérification'),
 ('ACCOUNTANT','Comptable','Abonnement, factures et crédits'),
 ('READER','Lecteur','Consultation autorisée');

INSERT INTO role_permissions(role_code, permission_code)
SELECT 'ORG_ADMIN', code FROM permissions;
INSERT INTO role_permissions(role_code, permission_code) VALUES
 ('MANAGER','certificate.read'),('MANAGER','certificate.create'),('MANAGER','certificate.issue'),
 ('MANAGER','certificate.revoke'),('MANAGER','certificate.replace'),('MANAGER','beneficiary.read'),
 ('MANAGER','beneficiary.manage'),('MANAGER','csv.import'),('MANAGER','template.manage'),('MANAGER','audit.read'),
 ('ISSUER','certificate.read'),('ISSUER','certificate.create'),('ISSUER','certificate.issue'),
 ('ISSUER','beneficiary.read'),('ISSUER','beneficiary.manage'),('ISSUER','csv.import'),
 ('APPROVER','certificate.read'),('APPROVER','certificate.approve'),('APPROVER','audit.read'),('APPROVER','beneficiary.read'),
 ('INTERNAL_VERIFIER','certificate.read'),('INTERNAL_VERIFIER','beneficiary.read'),
 ('ACCOUNTANT','billing.read'),('ACCOUNTANT','certificate.read'),
 ('READER','certificate.read'),('READER','beneficiary.read');

-- Types globaux du MVP (V3 §1.4)
INSERT INTO certificate_types(organization_id, name, code, description) VALUES
 (NULL,'Certificat de formation','CERT_FORMATION','Certificat de formation'),
 (NULL,'Attestation de fin de formation','ATTEST_FIN_FORMATION','Attestation de fin de formation'),
 (NULL,'Attestation de stage','ATTEST_STAGE','Attestation de stage');

-- Modèles PDF par défaut (un par type, publiés)
INSERT INTO certificate_templates(organization_id, certificate_type_id, name, version, template_definition, status, published_at)
SELECT NULL, id, 'Modèle standard — ' || name, 1,
  '{"headline":"CERTIFICAT","footer":"Authenticité vérifiable en ligne via le QR code."}'::jsonb, 'PUBLISHED', now()
FROM certificate_types WHERE organization_id IS NULL;

-- Plan pilote : valeurs PROVISOIRES. Les tarifs définitifs relèvent de la grille commerciale (V3 §10.2).
INSERT INTO plans(name, description, price, currency, included_credits, max_members, billing_period)
VALUES ('Pilote 10','Plan provisoire pour le pilote — tarifs à définir par la grille commerciale', 0, 'XAF', 10, 10, 'ONE_TIME');

-- ---------------------------------------------------------------- droits du rôle applicatif
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sango_app') THEN
    GRANT USAGE ON SCHEMA public TO sango_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sango_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sango_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sango_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sango_app;
  END IF;
END $$;
