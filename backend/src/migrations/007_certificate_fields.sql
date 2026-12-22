-- 007_certificate_fields.sql
BEGIN;

-- 1. Informations de l'entreprise pour l'en-tête des certificats
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS rccm text,
  ADD COLUMN IF NOT EXISTS niu text,
  ADD COLUMN IF NOT EXISTS bp text,
  ADD COLUMN IF NOT EXISTS contact text;

-- 2. Champs dynamiques pour les différents types de certificats
ALTER TABLE certificates
  ADD COLUMN IF NOT EXISTS domain text,
  ADD COLUMN IF NOT EXISTS missions text,
  ADD COLUMN IF NOT EXISTS academic_institution text,
  ADD COLUMN IF NOT EXISTS academic_major text,
  ADD COLUMN IF NOT EXISTS duration text,
  ADD COLUMN IF NOT EXISTS level text,
  ADD COLUMN IF NOT EXISTS skills text;

COMMIT;