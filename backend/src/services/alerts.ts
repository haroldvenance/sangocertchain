import { sys } from '../db.js';
import { config } from '../config.js';
import { sendMail } from './notify.js';
import { log } from '../logger.js';

export type AlertKind = 'FIRING' | 'REMINDER' | 'RESOLVED' | 'EVENT' | 'TEST';
export type Severity = 'INFO' | 'WARNING' | 'CRITICAL';
export interface AlertInput { key: string; kind: AlertKind; severity: Severity; subject: string; body: string; metadata?: Record<string, unknown> }

async function insert(a: AlertInput, status: string, recipient: string | null, error?: string): Promise<number> {
  const subject = `[SangoCertChain · ${a.severity}] ${a.subject}`;
  return sys(async (c) => (await c.query(
    `INSERT INTO ops_alerts(alert_key, kind, severity, subject, body, recipient, status, last_error, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [a.key, a.kind, a.severity, subject, a.body, recipient, status, error ?? null, JSON.stringify(a.metadata ?? {})])).rows[0].id);
}

/**
 * Tente l'envoi d'une alerte déjà journalisée (statut PENDING ou RETRYING).
 * Ne lève jamais. Retourne SENT ou FAILED.
 */
export async function attemptSend(id: number): Promise<'SENT' | 'FAILED'> {
  const row = await sys(async (c) => (await c.query(`SELECT * FROM ops_alerts WHERE id=$1`, [id])).rows[0]);
  if (!row) return 'FAILED';
  try {
    await sendMail({ to: row.recipient, subject: row.subject, text: row.body });
    await sys((c) => c.query(`UPDATE ops_alerts SET status='SENT', attempt_count=attempt_count+1, last_attempt_at=now(), sent_at=now(), last_error=NULL WHERE id=$1`, [id]));
    return 'SENT';
  } catch (e: any) {
    const msg = String(e?.message ?? e).slice(0, 300);
    await sys((c) => c.query(`UPDATE ops_alerts SET status='FAILED', attempt_count=attempt_count+1, last_attempt_at=now(), last_error=$2 WHERE id=$1`, [id, msg]));
    log.error('ops_alert_send_failed', { id, alert: row.alert_key, attempt: row.attempt_count + 1, max: config.ops.alertMaxAttempts, err: msg });
    return 'FAILED';
  }
}

export async function dispatch(a: AlertInput, o: { suppress?: boolean } = {}): Promise<{ id: number; status: string }> {
  const to = config.ops.alertEmail;
  if (o.suppress) {
    log.info('ops_alert_suppressed', { alert: a.key, kind: a.kind, subject: a.subject });
    return { id: await insert(a, 'SUPPRESSED', to || null, 'Limite d’envoi atteinte (anti-répétition)'), status: 'SUPPRESSED' };
  }
  if (!to || !config.smtp.host) {
    const why = !to ? 'OPS_ALERT_EMAIL non configuré' : 'SMTP_HOST non configuré';
    log.warn('ops_alert_not_delivered', { alert: a.key, kind: a.kind, reason: why, subject: a.subject });
    return { id: await insert(a, 'SKIPPED', to || null, why), status: 'SKIPPED' };
  }
  const id = await insert(a, 'PENDING', to);
  const status = await attemptSend(id);
  return { id, status };
}

/**
 * Réessaie les envois en échec.
 *
 * @param opts.limit       Nombre max d'alertes traitées dans CET appel (défaut 20,
 *                          usage manuel). Le monitor passe `config.ops.retryBatchSize`
 *                          (= 3) pour borner la durée du cycle.
 * @param opts.deadlineMs  Budget temps pour CET appel. Si écoulé avant la fin,
 *                          les alertes non traitées sont remises en FAILED et
 *                          seront reprises au prochain cycle (respectant
 *                          ALERT_RETRY_MIN). Le monitor passe
 *                          `config.ops.retryTimeBudgetMs` (~45s pour 60s d'interval).
 *
 * Claim atomique : `FOR UPDATE SKIP LOCKED` + transition FAILED → RETRYING.
 * Deux processus (API + worker) ne peuvent pas réclamer la même alerte.
 * Les RETRYING orphelins (> 5 min, process crashé) sont remis en FAILED.
 */
export async function retryFailedAlerts(
  opts: { limit?: number; deadlineMs?: number } = {}
): Promise<{ processed: number; stoppedByDeadline: boolean }> {
  const limit = opts.limit ?? 20;
  const deadline = opts.deadlineMs !== undefined ? Date.now() + opts.deadlineMs : Infinity;

  // 1. Reset les RETRYING orphelins (process crashé entre claim et attemptSend).
  await sys((c) => c.query(
    `UPDATE ops_alerts SET status='FAILED' WHERE status='RETRYING' AND last_attempt_at < now() - interval '5 minutes'`));

  // 2. Claim atomique.
  const claimed: { id: number }[] = await sys(async (c) => (await c.query(
    `WITH claimed AS (
       SELECT id FROM ops_alerts
       WHERE status='FAILED'
         AND attempt_count < $1
         AND (last_attempt_at IS NULL OR now() - last_attempt_at >= make_interval(mins => $2))
       ORDER BY id
       LIMIT $3
       FOR UPDATE SKIP LOCKED
     )
     UPDATE ops_alerts o SET status='RETRYING', last_attempt_at=now()
     FROM claimed WHERE o.id = claimed.id
     RETURNING o.id`,
    [config.ops.alertMaxAttempts, config.ops.alertRetryMin, limit])).rows);

  // 3. Traitement, avec arrêt sur budget.
  let processed = 0;
  let stoppedByDeadline = false;
  for (const row of claimed) {
    if (Date.now() >= deadline) {
      stoppedByDeadline = true;
      // Remise en FAILED : sera retentée au prochain cycle (respectant le cooldown).
      await sys((c) => c.query(`UPDATE ops_alerts SET status='FAILED' WHERE id=$1 AND status='RETRYING'`, [row.id]));
      continue;
    }
    await attemptSend(row.id);
    processed++;
  }
  if (stoppedByDeadline) {
    log.warn('ops_retry_deadline', { processed, remaining: claimed.length - processed, limit });
  }
  return { processed, stoppedByDeadline };
}

export async function raiseEventAlert(a: Omit<AlertInput, 'kind'>) {
  const n = await sys(async (c) => (await c.query(
    `SELECT count(*)::int AS n FROM ops_alerts WHERE alert_key=$1 AND kind='EVENT' AND status IN ('SENT','PENDING','FAILED','RETRYING') AND created_at > now() - make_interval(mins => $2)`,
    [a.key, config.ops.cooldownMin])).rows[0].n);
  return dispatch({ ...a, kind: 'EVENT' }, { suppress: n >= config.ops.anchorAlertBurst });
}

/**
 * Alerte « état » : FIRING au franchissement, REMINDER après cooldown, RESOLVED.
 * Déduplication multi-workers garantie par `FOR UPDATE` sur `ops_alert_state`.
 */
export async function evaluateState(key: string, active: boolean, value: number, build: (k: 'FIRING' | 'REMINDER' | 'RESOLVED') => AlertInput) {
  const decision = await sys(async (c) => {
    await c.query(`INSERT INTO ops_alert_state(alert_key) VALUES ($1) ON CONFLICT DO NOTHING`, [key]);
    const s = (await c.query(
      `SELECT *, (last_sent_at IS NULL OR now() - last_sent_at >= make_interval(mins => $2)) AS due FROM ops_alert_state WHERE alert_key=$1 FOR UPDATE`, [key, config.ops.cooldownMin])).rows[0];
    let d: 'FIRING' | 'REMINDER' | 'RESOLVED' | null = null;
    if (active) {
      if (!s.active) { d = 'FIRING'; await c.query(`UPDATE ops_alert_state SET active=true, since=now(), last_sent_at=now(), last_value=$2, occurrences=occurrences+1, suppressed=0, updated_at=now() WHERE alert_key=$1`, [key, value]); }
      else if (s.due) { d = 'REMINDER'; await c.query(`UPDATE ops_alert_state SET last_sent_at=now(), last_value=$2, updated_at=now() WHERE alert_key=$1`, [key, value]); }
      else await c.query(`UPDATE ops_alert_state SET suppressed=suppressed+1, last_value=$2, updated_at=now() WHERE alert_key=$1`, [key, value]);
    } else if (s.active) {
      d = config.ops.sendResolved ? 'RESOLVED' : null;
      await c.query(`UPDATE ops_alert_state SET active=false, last_value=$2, updated_at=now() WHERE alert_key=$1`, [key, value]);
    }
    return d;
  });
  if (decision) {
    const r = await dispatch(build(decision));
    log.info('ops_state_alert', { alert: key, kind: decision, status: r.status });
  }
  return decision;
}