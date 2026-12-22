BEGIN;

-- Aligne les types globaux attendus par le formulaire, sans désactiver les
-- anciens types auxquels des certificats ou remplacements peuvent être liés.
UPDATE certificate_types ct
   SET name=v.name, description=v.description, is_active=true
  FROM (VALUES
    ('Attestation de stage académique','STAGE_ACAD','Gabarit d’attestation de stage académique'),
    ('Attestation de stage professionnel','STAGE_PRO','Gabarit d’attestation de stage professionnel'),
    ('Attestation de formation','FORMATION','Gabarit d’attestation de formation')
  ) AS v(name, code, description)
 WHERE ct.organization_id IS NULL AND ct.code=v.code;

INSERT INTO certificate_types(organization_id, name, code, description)
SELECT NULL, v.name, v.code, v.description
  FROM (VALUES
    ('Attestation de stage académique','STAGE_ACAD','Gabarit d’attestation de stage académique'),
    ('Attestation de stage professionnel','STAGE_PRO','Gabarit d’attestation de stage professionnel'),
    ('Attestation de formation','FORMATION','Gabarit d’attestation de formation')
  ) AS v(name, code, description)
 WHERE NOT EXISTS (
   SELECT 1 FROM certificate_types ct WHERE ct.organization_id IS NULL AND ct.code=v.code
 );

INSERT INTO certificate_templates(organization_id, certificate_type_id, name, version, template_definition, status, published_at)
SELECT NULL, ct.id, 'Modèle standard — ' || ct.name, 1,
       '{"headline":"CERTIFICAT","footer":"Authenticité vérifiable en ligne via le QR code."}'::jsonb,
       'PUBLISHED', now()
  FROM certificate_types ct
 WHERE ct.organization_id IS NULL AND ct.code IN ('STAGE_ACAD','STAGE_PRO','FORMATION')
   AND NOT EXISTS (
     SELECT 1 FROM certificate_templates t
      WHERE t.certificate_type_id=ct.id AND t.status='PUBLISHED'
        AND (t.organization_id IS NULL OR t.organization_id IS NOT DISTINCT FROM ct.organization_id)
   );

COMMIT;
