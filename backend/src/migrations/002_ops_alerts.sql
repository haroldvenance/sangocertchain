-- Alertes d'exploitation, surveillance de la file de tâches, indicateurs de latence.

ALTER TABLE jobs
  ADD COLUMN acknowledged_at timestamptz,        -- échec pris en compte par un opérateur (n'alimente plus l'alerte)
  ADD COLUMN acknowledged_by uuid REFERENCES users(id),
  ADD COLUMN first_claimed_at timestamptz,
  ADD COLUMN first_latency_ms int;               -- délai entre l'échéance (run_at) et la 1re prise en charge
CREATE INDEX jobs_failed_idx ON jobs(status) WHERE status = 'FAILED';

-- État des alertes « persistantes » (condition active tant que le seuil est franchi) : évite les envois répétés.
CREATE TABLE ops_alert_state (
  alert_key text PRIMARY KEY,
  active boolean NOT NULL DEFAULT false,
  since timestamptz,
  last_sent_at timestamptz,
  last_value numeric,
  occurrences int NOT NULL DEFAULT 0,
  suppressed int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Journal de TOUTES les alertes (envoyées, échouées, ignorées, supprimées).
CREATE TABLE ops_alerts (
  id bigserial PRIMARY KEY,
  alert_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('FIRING','REMINDER','RESOLVED','EVENT','TEST')),
  severity text NOT NULL CHECK (severity IN ('INFO','WARNING','CRITICAL')),
  subject text NOT NULL,
  body text NOT NULL,
  recipient text,
  status text NOT NULL CHECK (status IN ('PENDING','SENT','FAILED','SKIPPED','SUPPRESSED')),
  attempt_count int NOT NULL DEFAULT 0,
  last_error text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_attempt_at timestamptz,
  sent_at timestamptz
);
CREATE INDEX ops_alerts_key_idx ON ops_alerts(alert_key, created_at DESC);
CREATE INDEX ops_alerts_retry_idx ON ops_alerts(status) WHERE status = 'FAILED';

-- Battement de cœur des processus (détection d'un worker arrêté).
CREATE TABLE ops_heartbeat (
  name text PRIMARY KEY,
  beat_at timestamptz NOT NULL DEFAULT now(),
  info jsonb NOT NULL DEFAULT '{}'
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sango_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ops_alert_state, ops_alerts, ops_heartbeat TO sango_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sango_app;
  END IF;
END $$;
