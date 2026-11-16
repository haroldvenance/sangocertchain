import { sys } from '../db.js';
import { config } from '../config.js';
import { log } from '../logger.js';
import { evaluateState, retryFailedAlerts, type AlertInput, type Severity } from './alerts.js';

export interface Metrics {
  failedJobs: number; dueJobs: number; oldestPendingSec: number; stuckJobs: number; workerHeartbeatAgeSec: number | null;
  anchorsFailed: number; anchorsLagging: number; issuingStuck: number;
}

export async function collectMetrics(): Promise<Metrics> {
  const r = await sys(async (c) => (await c.query(
    `SELECT
      (SELECT count(*) FROM jobs WHERE status='FAILED' AND acknowledged_at IS NULL)::int AS failed_jobs,
      (SELECT count(*) FROM jobs WHERE status='PENDING' AND run_at <= now())::int AS due_jobs,
      (SELECT COALESCE(EXTRACT(EPOCH FROM (now() - min(run_at))), 0) FROM jobs WHERE status='PENDING' AND run_at <= now())::int AS oldest_pending_sec,
      (SELECT count(*) FROM jobs WHERE status='RUNNING' AND locked_at < now() - make_interval(mins => $1))::int AS stuck_jobs,
      (SELECT EXTRACT(EPOCH FROM (now() - max(beat_at))) FROM ops_heartbeat WHERE name='worker')::int AS hb_age,
      (SELECT count(*) FROM blockchain_anchors WHERE anchor_status='FAILED')::int AS anchors_failed,
      (SELECT count(*) FROM blockchain_anchors WHERE anchor_status IN ('PENDING','SUBMITTED') AND created_at < now() - make_interval(mins => $2))::int AS anchors_lagging,
      (SELECT count(*) FROM certificates WHERE business_status='ISSUING' AND issuing_started_at < now() - interval '15 minutes')::int AS issuing_stuck`,
    [config.ops.queueStuckMin, config.ops.anchorPendingMaxMin])).rows[0]);
  return {
    failedJobs: r.failed_jobs, dueJobs: r.due_jobs, oldestPendingSec: r.oldest_pending_sec, stuckJobs: r.stuck_jobs,
    workerHeartbeatAgeSec: r.hb_age, anchorsFailed: r.anchors_failed, anchorsLagging: r.anchors_lagging, issuingStuck: r.issuing_stuck,
  };
}

export const beat = (name: string, info: object = {}) => sys((c) => c.query(
  `INSERT INTO ops_heartbeat(name, beat_at, info) VALUES ($1, now(), $2) ON CONFLICT (name) DO UPDATE SET beat_at=now(), info=EXCLUDED.info`,
  [name, JSON.stringify(info)]));

const link = () => `${config.publicBaseUrl}/app/admin/exploitation`;
const RUNBOOK = 'docs/EXPLOITATION.md';

interface Def { key: string; active: boolean; value: number; severity: Severity; title: string; detail: string; runbook: string }
export function definitions(m: Metrics): Def[] {
  const o = config.ops;
  const min = (s: number) => Math.round(s / 60);
  return [
    { key: 'queue_failed', active: o.queueFailedThreshold > 0 && m.failedJobs >= o.queueFailedThreshold, value: m.failedJobs, severity: 'CRITICAL',
      title: `File de tâches : ${m.failedJobs} tâche(s) en échec (seuil ${o.queueFailedThreshold})`,
      detail: `Des tâches ont épuisé leurs tentatives (e-mails, lots CSV, ancrages) et ne seront plus rejouées automatiquement.`, runbook: '§3.1 Tâches en échec' },
    { key: 'queue_pending_age', active: m.dueJobs > 0 && m.oldestPendingSec >= o.queuePendingAgeMin * 60, value: m.oldestPendingSec, severity: 'WARNING',
      title: `File de tâches : une tâche attend depuis ${min(m.oldestPendingSec)} min (seuil ${o.queuePendingAgeMin} min)`,
      detail: `${m.dueJobs} tâche(s) échue(s) non prises en charge. Le worker est probablement arrêté, bloqué ou débordé.`, runbook: '§3.2 Tâches en attente trop longtemps' },
    { key: 'queue_stuck', active: m.stuckJobs >= 1, value: m.stuckJobs, severity: 'WARNING',
      title: `File de tâches : ${m.stuckJobs} tâche(s) bloquée(s) en cours d’exécution depuis plus de ${o.queueStuckMin} min`,
      detail: `Une tâche verrouillée par un worker n’a ni abouti ni échoué. Elle est normalement reprise automatiquement après 5 min si un worker tourne.`, runbook: '§3.3 Tâches bloquées' },
    { key: 'worker_down', active: m.workerHeartbeatAgeSec === null || m.workerHeartbeatAgeSec > o.workerHeartbeatMaxSec, value: m.workerHeartbeatAgeSec ?? -1, severity: 'CRITICAL',
      title: m.workerHeartbeatAgeSec === null ? 'Worker : aucun battement de cœur enregistré' : `Worker : aucun battement depuis ${m.workerHeartbeatAgeSec} s (seuil ${o.workerHeartbeatMaxSec} s)`,
      detail: `Sans worker, aucun ancrage, aucun e-mail et aucun lot CSV ne sont traités.`, runbook: '§3.4 Worker arrêté' },
    { key: 'anchors_failed_open', active: m.anchorsFailed >= 1, value: m.anchorsFailed, severity: 'CRITICAL',
      title: `Blockchain : ${m.anchorsFailed} ancrage(s) en échec définitif non résolu(s)`,
      detail: `Ces certificats restent « en attente » côté public tant que l’ancrage n’est pas relancé.`, runbook: '§2 Échec d’ancrage' },
    { key: 'anchors_lagging', active: m.anchorsLagging >= 1, value: m.anchorsLagging, severity: 'WARNING',
      title: `Blockchain : ${m.anchorsLagging} ancrage(s) non confirmé(s) depuis plus de ${o.anchorPendingMaxMin} min`,
      detail: `Causes fréquentes : RPC indisponible, compte d’ancrage sans gas, réseau congestionné.`, runbook: '§2 Échec d’ancrage' },
    { key: 'issuing_stuck', active: m.issuingStuck >= 1, value: m.issuingStuck, severity: 'WARNING',
      title: `Émission : ${m.issuingStuck} certificat(s) bloqué(s) en « Émission en cours » depuis plus de 15 min`,
      detail: `La reprise automatique du worker n’a pas abouti (stockage indisponible ?).`, runbook: '§3.5 Émission bloquée' },
  ];
}

export function buildAlert(d: Def, kind: 'FIRING' | 'REMINDER' | 'RESOLVED', m: Metrics): AlertInput {
  const prefix = kind === 'RESOLVED' ? 'Résolu — ' : kind === 'REMINDER' ? 'Rappel — ' : '';
  const body = kind === 'RESOLVED'
    ? `La condition « ${d.title} » est revenue à la normale.\n\nConsole : ${link()}`
    : `${d.title}\n\n${d.detail}\n\nIndicateurs au moment de l’alerte :\n${JSON.stringify(m, null, 2)}\n\nConsole d’exploitation : ${link()}\nProcédure : ${RUNBOOK} ${d.runbook}\n${kind === 'REMINDER' ? '\n(Rappel : la condition persiste. Prochain rappel dans ' + config.ops.cooldownMin + ' min.)\n' : ''}`;
  return { key: d.key, kind, severity: kind === 'RESOLVED' ? 'INFO' : d.severity, subject: prefix + d.title, body, metadata: { value: d.value } };
}

/**
 * Taille du batch de retry par cycle de monitor.
 * Borné pour que la durée du cycle reste prévisible :
 *   retryBatchSize × smtp.socketTimeoutMs < retryTimeBudgetMs < monitorIntervalSec × 1000.
 * Les valeurs sont validées au démarrage par `assertProductionConfig()`.
 */
export const RETRY_BATCH_SIZE = config.ops.retryBatchSize;
export const RETRY_TIME_BUDGET_MS = config.ops.retryTimeBudgetMs;

let running = false;
export async function runMonitorOnce(): Promise<Metrics | null> {
  if (running) return null;
  running = true;
  try {
    const m = await collectMetrics();
    await Promise.all(
      definitions(m).map((d) =>
        evaluateState(d.key, d.active, d.value, (k) => buildAlert(d, k, m))
          .catch((e) => log.error('monitor_eval_error', { key: d.key, err: String(e?.message ?? e).slice(0, 200) }))));
    await retryFailedAlerts({ limit: RETRY_BATCH_SIZE, deadlineMs: RETRY_TIME_BUDGET_MS });
    return m;
  } finally { running = false; }
}

export function startMonitor(label: string): NodeJS.Timeout {
  const tick = () => runMonitorOnce()
    .catch((e) => log.error('monitor_error', { svc: label, err: String(e?.message ?? e) }));
  setTimeout(tick, 5_000);
  return setInterval(tick, config.ops.monitorIntervalSec * 1000);
}