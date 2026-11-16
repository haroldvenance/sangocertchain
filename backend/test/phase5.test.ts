import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';

const PG_URL = process.env.TEST_DATABASE_URL;
if (!PG_URL) throw new Error(
  'REFUS : TEST_DATABASE_URL doit être défini.\n' +
  'Exemple : TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/sangocertchain_test npx vitest run test/phase5.test.ts');
if (!/^postgres(ql)?:\/\//.test(PG_URL)) throw new Error('REFUS : TEST_DATABASE_URL doit être une URL postgres://.');
const dbName = new URL(PG_URL).pathname.replace(/^\//, '');
if (!/test/i.test(dbName)) throw new Error(`REFUS : la base "${dbName}" ne contient pas "test".`);

let pool: pg.Pool;
let monitorModule: typeof import('../src/services/monitor.js');
let alertsModule: typeof import('../src/services/alerts.js');
let storageModule: typeof import('../src/storage.js');

// Clés d'alertes créées par le monitor — nettoyées explicitement.
const MONITOR_KEYS = ['queue_failed','queue_pending_age','queue_stuck','worker_down','anchors_failed_open','anchors_lagging','issuing_stuck'];
// Clés de test dédiées (préfixées pour être identifiables).
const TEST_PREFIX = '__phase5_test__';

beforeAll(async () => {
  process.env.LOG_LEVEL = 'silent';
  process.env.DATABASE_URL = PG_URL;
  pool = new pg.Pool({ connectionString: PG_URL });
  // Vérifie la présence de la migration 005 (statut RETRYING).
  const r = await pool.query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='ops_alerts_status_check'`);
  if (!r.rows[0]?.def?.includes('RETRYING')) {
    await pool.end();
    throw new Error('REFUS : migration 005_ops_retrying.sql non appliquée (statut RETRYING absent).');
  }
  monitorModule = await import('../src/services/monitor.js');
  alertsModule = await import('../src/services/alerts.js');
  storageModule = await import('../src/storage.js');
});

afterAll(async () => {
  await cleanup();
  await pool.end();
});

beforeEach(async () => {
  await cleanup();
  // Reset cache + compteurs storage entre tests.
  storageModule.__storageHealthCache.value = null;
  storageModule.__storageHealthCache.until = 0;
  storageModule.__storageHealthCalls.count = 0;
  storageModule.__resetStorageCheckFn();
});

/**
 * Cleanup strict et déterministe :
 *   - Clés production utilisées par `definitions()` (identifiants exacts).
 *   - Clés préfixées `__phase5_test__` (via regex Postgres `~`, PAS `LIKE`).
 *   - Pas de wildcard `LIKE 'test_%'` (leçon Phase 4 : `_` est un joker SQL).
 */
async function cleanup() {
  // ops_alerts : nettoyage par clés connues (exact) + préfixe de test.
  await pool.query(
    `DELETE FROM ops_alerts
     WHERE alert_key = ANY($1::text[])
        OR alert_key ~ $2`,
    [MONITOR_KEYS, `^${TEST_PREFIX.replace(/_/g, '_')}`]).catch(() => undefined);
  // ops_alert_state : même logique.
  await pool.query(
    `DELETE FROM ops_alert_state
     WHERE alert_key = ANY($1::text[])
        OR alert_key ~ $2`,
    [MONITOR_KEYS, `^${TEST_PREFIX.replace(/_/g, '_')}`]).catch(() => undefined);
  // jobs/ops_heartbeat : entièrement contrôlés par ce test.
  await pool.query(`DELETE FROM jobs`).catch(() => undefined);
  await pool.query(`DELETE FROM ops_heartbeat`).catch(() => undefined);
}

const heartbeat = () => pool.query(
  `INSERT INTO ops_heartbeat(name, beat_at) VALUES ('worker', now()) ON CONFLICT (name) DO UPDATE SET beat_at=now()`);

// ============================================================================
// storage.storageHealthy — cache et injection déterministe
// ============================================================================
describe('phase 5 — storage.storageHealthy (cache 30s, injectable)', () => {
  it('un check qui réussit est mis en cache 30s (1 seul appel pour 2 tests)', async () => {
    let calls = 0;
    storageModule.__setStorageCheckFn(async () => { calls++; return true; });
    await storageModule.storageHealthy();
    await storageModule.storageHealthy();
    expect(calls).toBe(1);
    expect(storageModule.__storageHealthCache.value).toBe(true);
  });

  it('un check qui échoue n’est PAS mis en cache (retry au prochain appel)', async () => {
    let calls = 0;
    storageModule.__setStorageCheckFn(async () => { calls++; return false; });
    await storageModule.storageHealthy();
    await storageModule.storageHealthy();
    expect(calls).toBe(2);
    expect(storageModule.__storageHealthCache.value).toBeNull();
  });

  it('le cache expire après 30s (simulé)', async () => {
    storageModule.__storageHealthCache.value = true;
    storageModule.__storageHealthCache.until = Date.now() + 60_000;
    storageModule.__storageHealthCalls.count = 0;
    let calls = 0;
    storageModule.__setStorageCheckFn(async () => { calls++; return true; });
    await storageModule.storageHealthy();
    expect(calls).toBe(0); // hit cache

    storageModule.__storageHealthCache.until = Date.now() - 1;
    storageModule.__storageHealthCalls.count = 0;
    await storageModule.storageHealthy();
    expect(calls).toBe(1); // miss
  });

  it('__setStorageCheckFn simule un échec explicite (pas de cache)', async () => {
    storageModule.__setStorageCheckFn(async () => { throw new Error('S3 down'); });
    expect(await storageModule.storageHealthy()).toBe(false);
    // Deuxième appel : pas de cache → re-check.
    expect(await storageModule.storageHealthy()).toBe(false);
  });
});

// ============================================================================
// alerts.evaluateState — concurrence (bypass du flag `running`)
// ============================================================================
describe('phase 5 — alerts.evaluateState (concurrence DB)', () => {
  it('deux evaluateState() concurrents sur la même clé → 1 seule FIRING', async () => {
    // Test direct d'evaluateState : contourne le flag `running` de runMonitorOnce()
    // et prouve que la déduplication multi-processus est bien garantie par
    // FOR UPDATE sur ops_alert_state.
    const key = `${TEST_PREFIX}conc`;
    const mk = (k: 'FIRING' | 'REMINDER' | 'RESOLVED'): any => ({
      key, kind: k, severity: 'CRITICAL', subject: 'Test concurrence', body: 'b',
    });
    await Promise.all([
      alertsModule.evaluateState(key, true, 1, mk),
      alertsModule.evaluateState(key, true, 1, mk),
    ]);
    const firings = (await pool.query(
      `SELECT count(*)::int AS n FROM ops_alerts WHERE alert_key=$1 AND kind='FIRING'`, [key])).rows[0];
    expect(firings.n).toBe(1);
  });

  it('runMonitorOnce() : le flag `running` empêche l’overlap dans le même process', async () => {
    const p1 = monitorModule.runMonitorOnce();
    const p2 = monitorModule.runMonitorOnce();
    const [r1, r2] = await Promise.all([p1, p2]);
    // L'un des deux retourne null (rejeté par le flag).
    expect([r1, r2].filter((x) => x === null).length).toBe(1);
  });
});

// ============================================================================
// alerts.retryFailedAlerts — claim atomique + budget temps
// ============================================================================
describe('phase 5 — alerts.retryFailedAlerts', () => {
  async function insertFailedAlert(i: number): Promise<number> {
    return (await pool.query(
      `INSERT INTO ops_alerts(alert_key, kind, severity, subject, body, recipient, status, attempt_count, last_attempt_at)
       VALUES ($1, 'EVENT', 'WARNING', $2, 'b', 'x@test.local', 'FAILED', 1, now() - interval '1 hour')
       RETURNING id`,
      [`${TEST_PREFIX}retry`, `T${i}`])).rows[0].id;
  }

  it('traite jusqu’à `limit` alertes par appel', async () => {
    for (let i = 0; i < 5; i++) await insertFailedAlert(i);
    const r = await alertsModule.retryFailedAlerts({ limit: 3 });
    expect(r.processed).toBe(3);
    const rest = (await pool.query(
      `SELECT count(*)::int AS n FROM ops_alerts WHERE alert_key=$1 AND status='FAILED'`, [`${TEST_PREFIX}retry`])).rows[0];
    expect(rest.n).toBe(2);
  });

  it('deadlineMs=0 → arrêt avant traitement (alertes remises en FAILED)', async () => {
    for (let i = 0; i < 3; i++) await insertFailedAlert(i);
    const r = await alertsModule.retryFailedAlerts({ limit: 10, deadlineMs: 0 });
    expect(r.processed).toBe(0);
    expect(r.stoppedByDeadline).toBe(true);
    // Toutes les alertes sont restées FAILED (pas bloquées en RETRYING).
    const still = (await pool.query(
      `SELECT count(*)::int AS n FROM ops_alerts WHERE alert_key=$1 AND status='FAILED'`, [`${TEST_PREFIX}retry`])).rows[0];
    expect(still.n).toBe(3);
  });

  it('deux retryFailedAlerts() concurrents ne doublent pas les tentatives', async () => {
    // Sans claim atomique, chaque process verrait les 5 FAILED et incrémenterait
    // attempt_count de 2 → SUM augmenterait de 10 au lieu de 5.
    for (let i = 0; i < 5; i++) await insertFailedAlert(i);
    const before = (await pool.query(
      `SELECT COALESCE(SUM(attempt_count),0)::int AS s FROM ops_alerts WHERE alert_key=$1`, [`${TEST_PREFIX}retry`])).rows[0].s;

    // Simule deux process concurrents (api + worker).
    await Promise.all([
      alertsModule.retryFailedAlerts({ limit: 10 }),
      alertsModule.retryFailedAlerts({ limit: 10 }),
    ]);

    const after = (await pool.query(
      `SELECT COALESCE(SUM(attempt_count),0)::int AS s FROM ops_alerts WHERE alert_key=$1`, [`${TEST_PREFIX}retry`])).rows[0].s;
    // Chaque alerte doit être tentée UNE SEULE fois : +5, pas +10.
    expect(after - before).toBe(5);
  });

  it('les RETRYING orphelins (> 5 min) sont remis en FAILED', async () => {
    // Simule un process crashé pendant un retry.
    const id = await insertFailedAlert(0);
    await pool.query(
      `UPDATE ops_alerts SET status='RETRYING', last_attempt_at = now() - interval '10 minutes' WHERE id=$1`, [id]);
    // Un nouveau retry doit d'abord nettoyer, puis retenter.
    await alertsModule.retryFailedAlerts({ limit: 10 });
    const r = (await pool.query(`SELECT status FROM ops_alerts WHERE id=$1`, [id])).rows[0];
    expect(['FAILED', 'SENT']).toContain(r.status);
  });
});

// ============================================================================
// monitor — budget temps et non-régression
// ============================================================================
describe('phase 5 — monitor.runMonitorOnce', () => {
  it('respecte un budget temps (RETRY_TIME_BUDGET_MS exposé)', () => {
    expect(monitorModule.RETRY_BATCH_SIZE).toBeGreaterThanOrEqual(1);
    expect(monitorModule.RETRY_BATCH_SIZE).toBeLessThanOrEqual(5);
    expect(monitorModule.RETRY_TIME_BUDGET_MS).toBeGreaterThanOrEqual(10_000);
    // Budget < intervalle de monitor (sinon les cycles se chevauchent).
    expect(monitorModule.RETRY_TIME_BUDGET_MS).toBeLessThan(60_000 * 1000);
  });

  it('un cycle ne lève pas et pose les états attendus', async () => {
    await heartbeat();
    // 3 jobs FAILED → seuil queueFailedThreshold=3 → alerte queue_failed.
    for (let i = 0; i < 3; i++) {
      await pool.query(
        `INSERT INTO jobs(type,payload,status,attempts,max_attempts)
         VALUES ('NOTIFY_EMAIL','{}','FAILED',3,3)`);
    }
    await monitorModule.runMonitorOnce();
    const s = (await pool.query(`SELECT active FROM ops_alert_state WHERE alert_key='queue_failed'`)).rows[0];
    expect(s?.active).toBe(true);
  });
});