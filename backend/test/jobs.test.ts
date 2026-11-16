import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { claim, done, enqueue, fail, ORPHAN_MAX_BEFORE_FAIL, ORPHAN_STUCK_MIN, type Job } from '../src/jobs.js';

// ============================================================================
// ISOLATION — RÈGLES STRICTES
//  1. Ce test refuse de démarrer si TEST_DATABASE_URL n'est pas défini.
//  2. Il refuse de démarrer si le nom de la base ne contient pas "test".
//  3. Il refuse de démarrer si la migration 004 n'est pas appliquée.
//  4. Toutes les lignes créées portent `payload->>'__marker' = '__jobs_test__'`.
//  5. Le nettoyage ne supprime QUE ces lignes — jamais les autres.
//  6. Les claims sont filtrés par marqueur avant toute assertion de compte.
// ============================================================================
const MARK = '__jobs_test__';
const PG_URL = process.env.TEST_DATABASE_URL;

if (!PG_URL) {
  throw new Error(
    'REFUS : TEST_DATABASE_URL doit être défini (jamais de DELETE sur la base de dev/prod).\n' +
    'Exemple : TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/sangocertchain_test npx vitest run test/jobs.test.ts'
  );
}
if (!/^postgres(ql)?:\/\//.test(PG_URL)) {
  throw new Error('REFUS : TEST_DATABASE_URL doit être une URL postgres://.');
}
const dbName = new URL(PG_URL).pathname.replace(/^\//, '');
if (!/test/i.test(dbName)) {
  throw new Error(`REFUS : la base "${dbName}" ne contient pas "test" — refus de lancer jobs.test.ts.`);
}

let pool: pg.Pool;

beforeAll(async () => {
  process.env.LOG_LEVEL = 'silent';
  pool = new pg.Pool({ connectionString: PG_URL });
  const r = await pool.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name='jobs' AND column_name='orphan_count'`);
  if (r.rowCount === 0) {
    await pool.end();
    throw new Error('REFUS : migration 004_jobs_orphan.sql non appliquée sur TEST_DATABASE_URL.');
  }
});

afterAll(async () => {
  await pool.query(`DELETE FROM jobs WHERE payload->>'__marker' = $1`, [MARK]).catch(() => undefined);
  await pool.end();
});

beforeEach(async () => {
  // Ne supprime QUE les lignes de cette suite.
  await pool.query(`DELETE FROM jobs WHERE payload->>'__marker' = $1`, [MARK]);
});

const insertJob = (status: 'PENDING' | 'RUNNING', opts: { lockedAtMin?: number; orphanCount?: number; attempts?: number } = {}) =>
  pool.query(
    `INSERT INTO jobs(type, payload, status, locked_at, orphan_count, attempts, max_attempts)
     VALUES ('NOTIFY_EMAIL', jsonb_build_object('__marker', $1::text), $2,
             CASE WHEN $3::int IS NULL THEN NULL ELSE now() - make_interval(mins => $3::int) END,
             $4, $5, 8)
     RETURNING id`,
    [MARK, status, opts.lockedAtMin ?? null, opts.orphanCount ?? 0, opts.attempts ?? 0]);

describe('jobs — reprise des tâches orphelines (isolation stricte)', () => {
  it('enqueue retourne inserted:true pour un nouveau, inserted:false sur dédup', async () => {
    const c = await pool.connect();
    try {
      const a = await enqueue(c, 'NOTIFY_EMAIL', { to: 'x', __marker: MARK }, { dedupeKey: `${MARK}:k1` });
      expect(a.inserted).toBe(true);
      expect(a.id).not.toBeNull();
      const b = await enqueue(c, 'NOTIFY_EMAIL', { to: 'x', __marker: MARK }, { dedupeKey: `${MARK}:k1` });
      expect(b.inserted).toBe(false);
      expect(b.id).toBeNull();
    } finally { c.release(); }
  });

  it('une tâche RUNNING verrouillée > seuil est ramenée en PENDING puis réclamée', async () => {
    await insertJob('RUNNING', { lockedAtMin: ORPHAN_STUCK_MIN + 1 });
    const c = await pool.connect();
    try {
      const claimed = await claim(c, ['NOTIFY_EMAIL'], 10);
      const mine = claimed.filter((j) => (j.payload as any)?.__marker === MARK);
      expect(mine.length).toBe(1);
      const r = (await c.query(`SELECT orphan_count, status FROM jobs WHERE id=$1`, [mine[0].id])).rows[0];
      expect(r.orphan_count).toBe(1);
      expect(r.status).toBe('RUNNING');
    } finally { c.release(); }
  });

  it(`après ${ORPHAN_MAX_BEFORE_FAIL} orphelinages, la tâche est marquée FAILED avec ORPHAN_LIMIT_EXCEEDED`, async () => {
    const { id } = (await insertJob('RUNNING', {
      lockedAtMin: ORPHAN_STUCK_MIN + 1,
      orphanCount: ORPHAN_MAX_BEFORE_FAIL - 1,
    })).rows[0];
    const c = await pool.connect();
    try { await claim(c, ['NOTIFY_EMAIL'], 10); } finally { c.release(); }
    const r = (await pool.query(`SELECT orphan_count, status, last_error FROM jobs WHERE id=$1`, [id])).rows[0];
    expect(r.orphan_count).toBe(ORPHAN_MAX_BEFORE_FAIL);
    expect(r.status).toBe('FAILED');
    expect(r.last_error).toBe('ORPHAN_LIMIT_EXCEEDED');
  });

  it('fail() nettoie locked_at et programme un backoff', async () => {
    const { id } = (await insertJob('RUNNING', { attempts: 1 })).rows[0];
    const c = await pool.connect();
    try {
      const j: Job = { id, type: 'NOTIFY_EMAIL', payload: { __marker: MARK }, attempts: 1, max_attempts: 8 };
      await fail(c, j, 'transient error');
    } finally { c.release(); }
    const r = (await pool.query(`SELECT status, locked_at, last_error FROM jobs WHERE id=$1`, [id])).rows[0];
    expect(r.status).toBe('PENDING');
    expect(r.locked_at).toBeNull();
    expect(r.last_error).toBe('transient error');
  });

  it('done() nettoie locked_at', async () => {
    const { id } = (await insertJob('RUNNING')).rows[0];
    const c = await pool.connect();
    try { await done(c, id); } finally { c.release(); }
    const r = (await pool.query(`SELECT status, locked_at FROM jobs WHERE id=$1`, [id])).rows[0];
    expect(r.status).toBe('DONE');
    expect(r.locked_at).toBeNull();
  });

  it('deux workers concurrents ne récupèrent pas la même tâche (SKIP LOCKED)', async () => {
    await insertJob('PENDING');
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      const [a, b] = await Promise.all([
        claim(c1, ['NOTIFY_EMAIL'], 10),
        claim(c2, ['NOTIFY_EMAIL'], 10),
      ]);
      const mineA = a.filter((j) => (j.payload as any)?.__marker === MARK);
      const mineB = b.filter((j) => (j.payload as any)?.__marker === MARK);
      expect(mineA.length + mineB.length).toBe(1);
    } finally { c1.release(); c2.release(); }
  });
});