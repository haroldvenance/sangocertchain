BEGIN;

ALTER TABLE invoices
  ADD COLUMN pack_id text,
  ADD COLUMN credits_quantity integer NOT NULL DEFAULT 0 CHECK (credits_quantity >= 0);

CREATE TABLE invoice_payment_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES invoices(id),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  transaction_reference text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  original_filename text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  review_note text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES users(id)
);

CREATE INDEX invoice_payment_proofs_org_idx ON invoice_payment_proofs(organization_id, submitted_at DESC);
CREATE INDEX invoice_payment_proofs_review_idx ON invoice_payment_proofs(status, submitted_at DESC);
CREATE UNIQUE INDEX invoice_payment_proofs_one_pending_idx ON invoice_payment_proofs(invoice_id) WHERE status='PENDING';
CREATE UNIQUE INDEX invoice_payment_proofs_tx_ref_active_idx ON invoice_payment_proofs(transaction_reference) WHERE status IN ('PENDING','APPROVED');

ALTER TABLE invoice_payment_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_payment_proofs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON invoice_payment_proofs
  USING (app_bypass() OR organization_id = app_org_id())
  WITH CHECK (app_bypass() OR organization_id = app_org_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sango_app') THEN
    GRANT SELECT, INSERT, UPDATE ON invoice_payment_proofs TO sango_app;
  END IF;
END $$;

COMMIT;
