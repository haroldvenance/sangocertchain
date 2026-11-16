import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';

// ============================================================================
// ISOLATION STRICTE
//  - TEST_DATABASE_URL obligatoire, base dont le nom contient "test".
//  - Marqueur `__phase4_test__` (regex Postgres `^__phase4_test__`, PAS LIKE :
//    `_` est un wildcard SQL).
//  - Cleanup par pattern regex + par id d'orgId créé en mémoire (défense en profondeur).
// ============================================================================
const MARK = '__phase4_test__';
const MARK_REGEX = '^__phase4_test__'; // `_` littéral en regex Postgres
const PG_URL = process.env.TEST_DATABASE_URL;
if (!PG_URL) throw new Error(
  'REFUS : TEST_DATABASE_URL doit être défini (jamais de DELETE sur la base de dev/prod).\n' +
  'Exemple : TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/sangocertchain_test npx vitest run test/phase4.test.ts');
if (!/^postgres(ql)?:\/\//.test(PG_URL)) throw new Error('REFUS : TEST_DATABASE_URL doit être une URL postgres://.');
const dbName = new URL(PG_URL).pathname.replace(/^\//, '');
if (!/test/i.test(dbName)) throw new Error(`REFUS : la base "${dbName}" ne contient pas "test".`);

let pool: pg.Pool;
let anchorModule: typeof import('../src/services/anchor.js');
let errorsModule: typeof import('../src/errors.js');
let lruModule: typeof import('../src/lru.js');
let verifyModule: typeof import('../src/services/verify.js');
const createdOrgIds = new Set<string>();

beforeAll(async () => {
  process.env.LOG_LEVEL = 'silent';
  process.env.DATABASE_URL = PG_URL;
  pool = new pg.Pool({ connectionString: PG_URL });
  const r = await pool.query(`SELECT 1 FROM information_schema.tables WHERE table_name='blockchain_anchors'`);
  if (r.rowCount === 0) { await pool.end(); throw new Error('REFUS : schéma 001_init non appliqué.'); }
  anchorModule = await import('../src/services/anchor.js');
  errorsModule = await import('../src/errors.js');
  lruModule = await import('../src/lru.js');
  verifyModule = await import('../src/services/verify.js');
});

afterAll(async () => {
  await cleanup();
  await pool.end();
});

beforeEach(async () => {
  await cleanup();
  createdOrgIds.clear();
});

/**
 * Cleanup robuste :
 *  1. Par ID explicite (précis, ne rate rien de ce qu'on a créé).
 *  2. Par regex `^__phase4_test__` sur l'email (couvre les orphelins d'un run
 *     précédent qui aurait crashé avant `afterAll`).
 */
async function cleanup() {
  const ids = Array.from(createdOrgIds);
  if (ids.length) {
    await pool.query(`DELETE FROM blockchain_anchors WHERE organization_id = ANY($1::uuid[])`, [ids]).catch(() => undefined);
    await pool.query(`DELETE FROM certificates WHERE organization_id = ANY($1::uuid[])`, [ids]).catch(() => undefined);
    await pool.query(`DELETE FROM beneficiaries WHERE organization_id = ANY($1::uuid[])`, [ids]).catch(() => undefined);
    await pool.query(`DELETE FROM organizations WHERE id = ANY($1::uuid[])`, [ids]).catch(() => undefined);
  }
  // Rattrapage par regex : couvre les orphelins d'un run crashé.
  await pool.query(
    `DELETE FROM blockchain_anchors WHERE organization_id IN (SELECT id FROM organizations WHERE email ~ $1)`,
    [MARK_REGEX]).catch(() => undefined);
  await pool.query(
    `DELETE FROM certificates WHERE organization_id IN (SELECT id FROM organizations WHERE email ~ $1)`,
    [MARK_REGEX]).catch(() => undefined);
  await pool.query(
    `DELETE FROM beneficiaries WHERE organization_id IN (SELECT id FROM organizations WHERE email ~ $1)`,
    [MARK_REGEX]).catch(() => undefined);
  await pool.query(`DELETE FROM organizations WHERE email ~ $1`, [MARK_REGEX]).catch(() => undefined);
}

async function setupAnchor(anchorStatus: 'PENDING' | 'SUBMITTED' | 'CONFIRMED' | 'FAILED'): Promise<{ orgId: string; certId: string; publicId: string }> {
  const email = `${MARK}_${Math.random().toString(36).slice(2, 8)}@test.local`;
  const orgId = (await pool.query(
    `INSERT INTO organizations(legal_name, organization_type, email, status) VALUES ('Org P4','Centre',$1,'VALIDATED') RETURNING id`, [email])).rows[0].id;
  createdOrgIds.add(orgId);
  const ben = (await pool.query(
    `INSERT INTO beneficiaries(organization_id, first_name, last_name) VALUES ($1,'A','B') RETURNING id`, [orgId])).rows[0].id;
  const type = (await pool.query(`SELECT id FROM certificate_types WHERE code='CERT_FORMATION'`)).rows[0].id;
  const rand = Math.random().toString(36).slice(2, 12).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10).padEnd(10, 'A');
  const publicId = `SC-2026-${rand}`;
  const certId = (await pool.query(
    `INSERT INTO certificates(organization_id, beneficiary_id, certificate_type_id, title, issue_date, signatory_name, signatory_title, business_status, public_id, issued_at)
     VALUES ($1,$2,$3,'Test P4','2026-01-01','S','D','ISSUED',$4, now()) RETURNING id`, [orgId, ben, type, publicId])).rows[0].id;
  await pool.query(
    `INSERT INTO blockchain_anchors(organization_id, certificate_id, idempotency_key, certificate_id_hash, document_hash, manifest_hash, manifest_canonical, manifest_signature, signing_key_id, anchor_status, revoke_status)
     VALUES ($1,$2,$3,$4,$4,$4,'{}','sig','k',$5,'NONE')`,
    [orgId, certId, `anchor:${publicId}`, '0x' + 'ab'.repeat(32), anchorStatus]);
  return { orgId, certId, publicId };
}

// ============================================================================
// anchor.revokeSubmit — fail-fast / retry / alerte
// ============================================================================
describe('phase 4 — anchor.revokeSubmit', () => {
  it('échoue immédiatement (PermanentJobError) si l’ancrage est FAILED', async () => {
    const { certId, orgId } = await setupAnchor('FAILED');
    await expect(anchorModule.revokeSubmit({ certificateId: certId, orgId, reason: 'test' }))
      .rejects.toBeInstanceOf(errorsModule.PermanentJobError);
    const r = (await pool.query(`SELECT revoke_status, last_error_code FROM blockchain_anchors WHERE certificate_id=$1`, [certId])).rows[0];
    expect(r.revoke_status).toBe('FAILED');
    expect(r.last_error_code).toBe('ANCHOR_FAILED');
  });

  it('déclenche une alerte dans ops_alerts même quand revoke_status était NONE', async () => {
    // Ce test couvre le bug identifié : revokeSubmit doit alerter lui-même
    // quand l'ancrage est FAILED, sinon handleFinalFailure ne trouve plus rien
    // à UPDATE (WHERE PENDING/SUBMITTED) et l'échec est silencieux.
    const { certId, orgId } = await setupAnchor('FAILED');
    // revoke_status est 'NONE' après setupAnchor('FAILED').
    await expect(anchorModule.revokeSubmit({ certificateId: certId, orgId, reason: 'test' }))
      .rejects.toBeInstanceOf(errorsModule.PermanentJobError);
    const alerts = (await pool.query(
      `SELECT alert_key, status FROM ops_alerts WHERE alert_key='revoke_failed' ORDER BY id DESC LIMIT 1`)).rows;
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    expect(alerts[0].alert_key).toBe('revoke_failed');
    // Statut SENT ou SKIPPED (SKIPPED si SMTP absent en test, ce qui est le cas ici).
    expect(['SENT', 'SKIPPED', 'SUPPRESSED']).toContain(alerts[0].status);
  });

  it('réessaie (again: 60) si l’ancrage est encore PENDING', async () => {
    const { certId, orgId } = await setupAnchor('PENDING');
    const r = await anchorModule.revokeSubmit({ certificateId: certId, orgId, reason: 'test' });
    expect(r).toEqual({ again: 60 });
    const row = (await pool.query(`SELECT revoke_status FROM blockchain_anchors WHERE certificate_id=$1`, [certId])).rows[0];
    expect(row.revoke_status).toBe('NONE');
  });

  it('réessaie (again: 60) si l’ancrage est SUBMITTED', async () => {
    const { certId, orgId } = await setupAnchor('SUBMITTED');
    const r = await anchorModule.revokeSubmit({ certificateId: certId, orgId, reason: 'test' });
    expect(r).toEqual({ again: 60 });
  });

  it('ne fait rien si la révocation est déjà CONFIRMED', async () => {
    const { certId, orgId } = await setupAnchor('CONFIRMED');
    await pool.query(`UPDATE blockchain_anchors SET revoke_status='CONFIRMED' WHERE certificate_id=$1`, [certId]);
    const r = await anchorModule.revokeSubmit({ certificateId: certId, orgId, reason: 'test' });
    expect(r).toBeUndefined();
  });
});

// ============================================================================
// LruCache — bornes et TTL
// ============================================================================
describe('phase 4 — LruCache', () => {
  it('respecte la taille maximale', () => {
    const c = new lruModule.LruCache<string, number>(3);
    c.set('a', 1); c.set('b', 2); c.set('c', 3);
    c.set('d', 4);
    expect(c.size).toBe(3);
    expect(c.get('a')).toBeUndefined();
    expect(c.get('d')).toBe(4);
  });
  it('un get rafraîchit l’ordre (LRU)', () => {
    const c = new lruModule.LruCache<string, number>(3);
    c.set('a', 1); c.set('b', 2); c.set('c', 3);
    c.get('a'); c.set('d', 4);
    expect(c.get('a')).toBe(1);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('c')).toBe(3);
    expect(c.get('d')).toBe(4);
  });
  it('prune() retire les entrées expirées', () => {
    const c = new lruModule.LruCache<string, { until: number }>(10);
    const now = Date.now();
    c.set('old', { until: now - 1000 });
    c.set('fresh', { until: now + 60_000 });
    c.prune((v) => v.until < now);
    expect(c.size).toBe(1);
  });
  it('delete() et clear() fonctionnent', () => {
    const c = new lruModule.LruCache<string, number>(3);
    c.set('a', 1); c.set('b', 2);
    c.delete('a'); expect(c.size).toBe(1);
    c.clear(); expect(c.size).toBe(0);
  });
});

// ============================================================================
// verify.liveCache borné
// ============================================================================
describe('phase 4 — verify.liveCache borné', () => {
  it('LIVE_CACHE_MAX exposé et cohérent', () => {
    expect(verifyModule.LIVE_CACHE_MAX).toBe(1000);
    expect(verifyModule.__liveCacheSize()).toBeLessThanOrEqual(verifyModule.LIVE_CACHE_MAX);
  });
  it('un certificat en PENDING ne remplit pas le cache', async () => {
    const { publicId } = await setupAnchor('PENDING');
    const before = verifyModule.__liveCacheSize();
    await verifyModule.verifyCertificate(publicId);
    expect(verifyModule.__liveCacheSize()).toBe(before);
  });
});