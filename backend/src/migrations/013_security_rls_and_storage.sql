BEGIN;

-- Les organisations ne sont visibles/modifiables que dans le contexte du tenant,
-- sauf pour les opérations système explicites (app_bypass = on).
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organizations
  USING (app_bypass() OR id = app_org_id())
  WITH CHECK (app_bypass() OR id = app_org_id());

-- Les comptes globaux ne sont visibles qu'aux organismes dont la personne est
-- membre. Les écritures sur users restent réservées aux transactions système.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY member_user_read ON users FOR SELECT
  USING (
    app_bypass() OR EXISTS (
      SELECT 1 FROM organization_memberships m
      WHERE m.user_id = users.id AND m.organization_id = app_org_id()
    )
  );
CREATE POLICY system_user_write ON users FOR ALL
  USING (app_bypass()) WITH CHECK (app_bypass());

-- Les sessions n'ont pas de tenant propre (elles sont globales au compte).
-- Elles restent accessibles au système et aux transactions du tenant auquel
-- appartient le compte, notamment lors de la désactivation d'un membre.
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY member_session_access ON sessions
  USING (
    app_bypass() OR EXISTS (
      SELECT 1 FROM organization_memberships m
      WHERE m.user_id = sessions.user_id AND m.organization_id = app_org_id()
    )
  )
  WITH CHECK (
    app_bypass() OR EXISTS (
      SELECT 1 FROM organization_memberships m
      WHERE m.user_id = sessions.user_id AND m.organization_id = app_org_id()
    )
  );

-- Les jetons de réinitialisation sont manipulés uniquement dans les transactions
-- système du flux de mot de passe.
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_resets FORCE ROW LEVEL SECURITY;
CREATE POLICY system_only ON password_resets
  USING (app_bypass()) WITH CHECK (app_bypass());

-- Les tâches d'outbox émises dans une transaction tenant sont scoppées par
-- payload.orgId; les tâches globales sont exclusivement gérées en mode système.
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_job_access ON jobs
  USING (app_bypass() OR payload->>'orgId' = app_org_id()::text)
  WITH CHECK (app_bypass() OR payload->>'orgId' = app_org_id()::text);

-- Chaîne d'audit : un tenant ne voit et ne modifie que son propre état de chaîne.
ALTER TABLE audit_chain_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_chain_state FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_audit_chain_access ON audit_chain_state
  USING (app_bypass() OR chain_key = app_org_id()::text)
  WITH CHECK (app_bypass() OR chain_key = app_org_id()::text);

-- Les alertes opérationnelles et les compteurs TOTP sont réservés au système.
ALTER TABLE ops_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ops_alerts FORCE ROW LEVEL SECURITY;
CREATE POLICY system_only ON ops_alerts
  USING (app_bypass()) WITH CHECK (app_bypass());

ALTER TABLE ops_alert_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE ops_alert_state FORCE ROW LEVEL SECURITY;
CREATE POLICY system_only ON ops_alert_state
  USING (app_bypass()) WITH CHECK (app_bypass());

ALTER TABLE ops_heartbeat ENABLE ROW LEVEL SECURITY;
ALTER TABLE ops_heartbeat FORCE ROW LEVEL SECURITY;
CREATE POLICY system_only ON ops_heartbeat
  USING (app_bypass()) WITH CHECK (app_bypass());

ALTER TABLE used_totp_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE used_totp_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY system_only ON used_totp_codes
  USING (app_bypass()) WITH CHECK (app_bypass());

COMMIT;
