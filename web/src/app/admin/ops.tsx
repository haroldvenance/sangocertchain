import { useState } from 'react';
import { get, post } from '../../api';
import { useAsync, useToast } from '../../ui/hooks';
import {
  Alert, Badge, Empty, ErrorBox, Field, Loading, Modal, PageHead, fmtDateTime,
} from '../../ui';
import { AdminGuard } from './guard';

// ---------------------------------------------------------------------------
// Libellés
// ---------------------------------------------------------------------------
const STATE_LABEL: Record<string, string> = {
  queue_failed: 'Tâches en échec',
  queue_pending_age: 'Tâches en attente trop longtemps',
  queue_stuck: 'Tâches bloquées',
  worker_down: 'Worker arrêté',
  anchors_failed_open: 'Ancrages en échec',
  anchors_lagging: 'Ancrages non confirmés',
  issuing_stuck: 'Émissions bloquées',
};

const ALERT_STATUS_LABEL: Record<string, [string, string]> = {
  SENT: ['Envoyée', 'success'],
  FAILED: ['Échec d’envoi', 'danger'],
  SKIPPED: ['Non envoyée (config.)', 'warning'],
  SUPPRESSED: ['Supprimée (anti-répétition)', 'neutral'],
  PENDING: ['En cours', 'info'],
  RETRYING: ['Nouvelle tentative', 'info'],
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Metrics {
  failedJobs: number;
  dueJobs: number;
  oldestPendingSec: number;
  stuckJobs: number;
  workerHeartbeatAgeSec: number | null;
  anchorsFailed: number;
  anchorsLagging: number;
  issuingStuck: number;
}
interface Thresholds {
  queueFailed: number;
  queuePendingAgeMin: number;
  queueStuckMin: number;
  anchorPendingMaxMin: number;
  workerHeartbeatMaxSec: number;
  cooldownMin: number;
  anchorAlertBurst: number;
}
interface Delivery {
  opsEmailConfigured: boolean;
  opsEmail: string | null;
  smtpConfigured: boolean;
}
interface AlertState {
  alert_key: string;
  active: boolean;
  since: string | null;
  last_sent_at: string | null;
  occurrences: number;
  suppressed: number;
  last_value: number | null;
}
interface AlertLog {
  id: number;
  alert_key: string;
  kind: string;
  severity: string;
  subject: string;
  recipient: string | null;
  status: string;
  attempt_count: number;
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
}
interface OpsData {
  metrics: Metrics;
  thresholds: Thresholds;
  delivery: Delivery;
  states: AlertState[];
  alerts: AlertLog[];
  latency: { n: number; p95_ms: number };
}
interface JobRow {
  id: number;
  type: string;
  status: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  run_at: string;
  locked_at: string | null;
  created_at: string;
  updated_at: string;
  acknowledged_at: string | null;
  payload: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Composant
// ---------------------------------------------------------------------------
export function AdminOps() {
  const { data, error, loading, reload } = useAsync<OpsData>(
    (s) => get('/admin/ops', s),
    [],
  );
  const jobs = useAsync<JobRow[]>((s) => get('/admin/jobs?status=FAILED', s), []);

  const [err, setErr] = useState<unknown>(null);
  const { show } = useToast();
  const [ack, setAck] = useState<JobRow | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    reload();
    jobs.reload();
  };

  if (loading && !data) return <Loading rows={6} />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;

  const m = data.metrics;
  const t = data.thresholds;

  const Tile = ({
    n,
    l,
    bad,
    th,
  }: {
    n: string | number;
    l: string;
    bad: boolean;
    th: string;
  }) => (
    <div
      className="card stat"
      style={bad ? { borderColor: 'var(--color-danger-solid)' } : undefined}
    >
      <span
        className="n"
        style={bad ? { color: 'var(--color-danger-fg)' } : undefined}
      >
        {n}
      </span>
      <span className="l">{l}</span>
      <span className="small muted">{th}</span>
    </div>
  );

  return (
    <AdminGuard>
      <PageHead title="Exploitation" sub="File de tâches, ancrages et alertes e-mail.">
        <button type="button" className="btn secondary" onClick={refresh}>
          Actualiser
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={busy}
          onClick={async () => {
            setErr(null);
            setBusy(true);
            try {
              const r = await post('/admin/ops/test-alert');
              show(
                r.status === 'SENT'
                  ? 'Alerte de test envoyée.'
                  : `Alerte de test : ${ALERT_STATUS_LABEL[r.status]?.[0] ?? r.status}`,
                r.status === 'SENT' ? 'success' : 'warning',
              );
              reload();
            } catch (e) {
              setErr(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          Envoyer une alerte de test
        </button>
      </PageHead>

      <ErrorBox e={err} />

      {(!data.delivery.opsEmailConfigured || !data.delivery.smtpConfigured) && (
        <Alert kind="error">
          Les alertes <strong>ne peuvent pas être envoyées</strong> :{' '}
          {!data.delivery.opsEmailConfigured && 'OPS_ALERT_EMAIL non configuré. '}
          {!data.delivery.smtpConfigured && 'SMTP non configuré.'}
        </Alert>
      )}
      {data.delivery.opsEmailConfigured && data.delivery.smtpConfigured && (
        <p className="muted small">Destinataire des alertes : {data.delivery.opsEmail}</p>
      )}

      <div className="grid g4">
        <Tile
          n={m.failedJobs}
          l="Tâches en échec"
          bad={t.queueFailed > 0 && m.failedJobs >= t.queueFailed}
          th={`seuil : ${t.queueFailed}`}
        />
        <Tile
          n={m.dueJobs > 0 ? `${Math.round(m.oldestPendingSec / 60)} min` : '0'}
          l="Plus ancienne tâche en attente"
          bad={m.dueJobs > 0 && m.oldestPendingSec >= t.queuePendingAgeMin * 60}
          th={`seuil : ${t.queuePendingAgeMin} min · ${m.dueJobs} échue(s)`}
        />
        <Tile
          n={m.stuckJobs}
          l="Tâches bloquées"
          bad={m.stuckJobs >= 1}
          th={`> ${t.queueStuckMin} min en cours`}
        />
        <Tile
          n={m.workerHeartbeatAgeSec === null ? '—' : `${m.workerHeartbeatAgeSec} s`}
          l="Dernier battement du worker"
          bad={
            m.workerHeartbeatAgeSec === null ||
            m.workerHeartbeatAgeSec > t.workerHeartbeatMaxSec
          }
          th={`seuil : ${t.workerHeartbeatMaxSec} s`}
        />
        <Tile
          n={m.anchorsFailed}
          l="Ancrages en échec"
          bad={m.anchorsFailed >= 1}
          th="seuil : 1"
        />
        <Tile
          n={m.anchorsLagging}
          l="Ancrages non confirmés"
          bad={m.anchorsLagging >= 1}
          th={`> ${t.anchorPendingMaxMin} min`}
        />
        <Tile
          n={m.issuingStuck}
          l="Émissions bloquées"
          bad={m.issuingStuck >= 1}
          th="> 15 min"
        />
        <Tile
          n={`${data.latency.p95_ms} ms`}
          l="Latence de prise en charge (p95, 24 h)"
          bad={false}
          th={`${data.latency.n} tâche(s)`}
        />
      </div>

      <div className="spacer" />

      <h2>Tâches en échec à traiter</h2>
      {jobs.loading && !jobs.data ? (
        <Loading rows={3} />
      ) : jobs.data && jobs.data.length === 0 ? (
        <div className="card">
          <Empty>Aucune tâche en échec non acquittée.</Empty>
        </div>
      ) : jobs.data ? (
        <div className="table-wrap">
          <table aria-label="Tâches en échec">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Type</th>
                <th scope="col">Tentatives</th>
                <th scope="col">Dernière erreur</th>
                <th scope="col">Mise à jour</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {jobs.data.map((j) => (
                <tr key={j.id}>
                  <td>{j.id}</td>
                  <td className="mono">{j.type}</td>
                  <td>{j.attempts}/{j.max_attempts}</td>
                  <td className="small">{j.last_error ?? '—'}</td>
                  <td>{fmtDateTime(j.updated_at)}</td>
                  <td>
                    <div className="row">
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={async () => {
                          setErr(null);
                          try {
                            await post(`/admin/jobs/${j.id}/retry`);
                            show('Tâche relancée.', 'success');
                            refresh();
                          } catch (e) {
                            setErr(e);
                          }
                        }}
                      >
                        Relancer
                      </button>
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => {
                          setAck(j);
                          setNote('');
                        }}
                      >
                        Acquitter
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="spacer" />

      <h2>État des alertes</h2>
      <div className="table-wrap">
        <table aria-label="État des alertes d’exploitation">
          <thead>
            <tr>
              <th scope="col">Alerte</th>
              <th scope="col">État</th>
              <th scope="col">Depuis</th>
              <th scope="col">Dernier envoi</th>
              <th scope="col">Déclenchements</th>
              <th scope="col">Envois évités</th>
            </tr>
          </thead>
          <tbody>
            {data.states.map((s) => (
              <tr key={s.alert_key}>
                <td>{STATE_LABEL[s.alert_key] ?? s.alert_key}</td>
                <td>
                  {s.active ? (
                    <Badge s="FAILED" label="Active" />
                  ) : (
                    <Badge s="CONFIRMED" label="Normale" />
                  )}
                </td>
                <td>{s.active ? fmtDateTime(s.since) : '—'}</td>
                <td>{fmtDateTime(s.last_sent_at)}</td>
                <td>{s.occurrences}</td>
                <td>{s.suppressed}</td>
              </tr>
            ))}
            {data.states.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  Aucune évaluation encore enregistrée.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="spacer" />

      <h2>Journal des alertes</h2>
      <div className="table-wrap">
        <table aria-label="Journal des alertes envoyées">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Type</th>
              <th scope="col">Objet</th>
              <th scope="col">Statut</th>
              <th scope="col">Essais</th>
              <th scope="col">Erreur</th>
            </tr>
          </thead>
          <tbody>
            {data.alerts.map((a) => (
              <tr key={a.id}>
                <td>{fmtDateTime(a.created_at)}</td>
                <td className="small">{a.kind}</td>
                <td>{a.subject}</td>
                <td>
                  <span
                    className={`badge ${
                      ALERT_STATUS_LABEL[a.status]?.[1] ?? 'neutral'
                    }`}
                  >
                    {ALERT_STATUS_LABEL[a.status]?.[0] ?? a.status}
                  </span>
                </td>
                <td>{a.attempt_count}</td>
                <td className="small">{a.last_error ?? ''}</td>
              </tr>
            ))}
            {data.alerts.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  Aucune alerte.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {ack && (
        <Modal title={`Acquitter la tâche #${ack.id}`} onClose={() => setAck(null)}>
          <p className="muted small">
            L’acquittement signale que la cause a été analysée ; la tâche ne compte plus
            dans l’alerte. Il est journalisé.
          </p>
          <Field label="Note (cause, action menée)" htmlFor="ack-note">
            <textarea
              id="ack-note"
              name="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              autoFocus
            />
          </Field>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn secondary"
              onClick={() => setAck(null)}
            >
              Annuler
            </button>
            <button
              type="button"
              className="btn"
              disabled={note.trim().length < 5 || busy}
              onClick={async () => {
                setErr(null);
                setBusy(true);
                try {
                  await post(`/admin/jobs/${ack.id}/ack`, { note });
                  setAck(null);
                  show('Tâche acquittée.', 'success');
                  refresh();
                } catch (e) {
                  setErr(e);
                  setAck(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Acquitter
            </button>
          </div>
        </Modal>
      )}
    </AdminGuard>
  );
}