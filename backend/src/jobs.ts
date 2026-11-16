import type { Q } from './db.js';
import { log } from './logger.js';

export type JobType = 'ANCHOR_SUBMIT' | 'ANCHOR_CHECK' | 'REVOKE_ANCHOR' | 'REVOKE_CHECK' | 'BATCH_ROW' | 'NOTIFY_EMAIL';

/** Tâche RUNNING verrouillée depuis plus de N minutes = orpheline (worker crashé ou bloqué). */
export const ORPHAN_STUCK_MIN = 5;
/** Nombre d'orphelinages tolérés avant de déclarer la tâche FAILED. */
export const ORPHAN_MAX_BEFORE_FAIL = 3;

export async function enqueue(
  c: Q,
  type: JobType,
  payload: Record<string, unknown>,
  opts: { dedupeKey?: string; delaySec?: number; maxAttempts?: number } = {}
): Promise<{ inserted: boolean; id: number | null }> {
  const r = await c.query(
    `INSERT INTO jobs(type, payload, dedupe_key, run_at, max_attempts)
     VALUES ($1,$2,$3, now() + make_interval(secs => $4), $5)
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [type, JSON.stringify(payload), opts.dedupeKey ?? null, opts.delaySec ?? 0, opts.maxAttempts ?? 8]);
  return { inserted: r.rowCount === 1, id: r.rows[0]?.id ?? null };
}

export interface Job { id: number; type: JobType; payload: any; attempts: number; max_attempts: number }

/**
 * Réclame jusqu'à `limit` tâches échues.
 * 1. Orphelines (RUNNING verrouillées > ORPHAN_STUCK_MIN) → PENDING ou FAILED.
 * 2. Réclamation des PENDING échues (SKIP LOCKED : plusieurs workers concurrents).
 */
export async function claim(c: Q, types: JobType[], limit: number): Promise<Job[]> {
  const orphans = await c.query(
    `UPDATE jobs
     SET orphan_count = orphan_count + 1,
         status = CASE WHEN orphan_count + 1 >= $2 THEN 'FAILED' ELSE 'PENDING' END,
         last_error = CASE WHEN orphan_count + 1 >= $2 THEN 'ORPHAN_LIMIT_EXCEEDED' ELSE last_error END,
         locked_at = NULL,
         updated_at = now()
     WHERE status = 'RUNNING' AND locked_at < now() - make_interval(mins => $1)
     RETURNING id, type, orphan_count, status`,
    [ORPHAN_STUCK_MIN, ORPHAN_MAX_BEFORE_FAIL]);
  for (const r of orphans.rows) {
    log.warn('job_orphan_recovered', { id: r.id, type: r.type, orphan_count: r.orphan_count, new_status: r.status });
  }

  const r = await c.query(
    `UPDATE jobs SET status='RUNNING', locked_at=now(), attempts=attempts+1, updated_at=now(),
       first_claimed_at = COALESCE(first_claimed_at, now()),
       first_latency_ms = COALESCE(first_latency_ms, GREATEST(0, EXTRACT(EPOCH FROM (now() - run_at)) * 1000)::int)
     WHERE id IN (SELECT id FROM jobs WHERE status='PENDING' AND run_at <= now() AND type = ANY($1)
                  ORDER BY run_at LIMIT $2 FOR UPDATE SKIP LOCKED)
     RETURNING id, type, payload, attempts, max_attempts`,
    [types, limit]);
  return r.rows;
}

export const done = (c: Q, id: number) =>
  c.query(`UPDATE jobs SET status='DONE', locked_at=NULL, updated_at=now() WHERE id=$1`, [id]);

export const again = (c: Q, id: number, secs: number) =>
  c.query(`UPDATE jobs SET status='PENDING', attempts=GREATEST(attempts-1,0), run_at=now()+make_interval(secs=>$2), locked_at=NULL, updated_at=now() WHERE id=$1`, [id, secs]);

export async function fail(c: Q, j: Job, err: string) {
  const final = j.attempts >= j.max_attempts;
  const backoff = Math.min(3600, 15 * 2 ** (j.attempts - 1));
  await c.query(
    `UPDATE jobs SET status=$2, last_error=$3, run_at=now()+make_interval(secs=>$4), locked_at=NULL, updated_at=now() WHERE id=$1`,
    [j.id, final ? 'FAILED' : 'PENDING', err.slice(0, 500), backoff]);
}

/** Échec définitif : aucune reprise, aucune nouvelle tentative, marqué FAILED immédiatement. */
export const failPermanent = (c: Q, j: Job, err: string) =>
  c.query(
    `UPDATE jobs SET status='FAILED', last_error=$2, locked_at=NULL, updated_at=now() WHERE id=$1`,
    [j.id, `PERMANENT:${err.slice(0, 400)}`]);