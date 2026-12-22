BEGIN;

-- Garde le plan historique lié aux abonnements existants avec son quota initial.
-- Le nouveau plan pilote attribue 10 crédits aux organismes validés à partir de maintenant.
UPDATE plans SET is_active=false WHERE name='Pilote' AND included_credits=100;

INSERT INTO plans(name, description, price, currency, included_credits, max_members, billing_period, is_active)
VALUES ('Pilote 10','Plan provisoire pour le pilote — tarifs à définir par la grille commerciale', 0, 'XAF', 10, 10, 'ONE_TIME', true)
ON CONFLICT (name) DO UPDATE SET included_credits=10, is_active=true;

COMMIT;
