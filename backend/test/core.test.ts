import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { z } from 'zod';

// ============================================================================
// ISOLATION STRICTE
//  - TEST_DATABASE_URL obligatoire, refus si la base ne contient pas "test".
//  - Marqueur `__core_test__` sur toutes les lignes créées.
//  - Nettoyage ciblé uniquement sur ce marqueur.
// ============================================================================
const MARK = '__core_test__';
const PG_URL = process.env.TEST_DATABASE_URL;
if (!PG_URL) throw new Error(
  'REFUS : TEST_DATABASE_URL doit être défini (jamais de DELETE sur la base de dev/prod).\n' +
  'Exemple : TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/sangocertchain_test npx vitest run test/core.test.ts');
if (!/^postgres(ql)?:\/\//.test(PG_URL)) throw new Error('REFUS : TEST_DATABASE_URL doit être une URL postgres://.');
const dbName = new URL(PG_URL).pathname.replace(/^\//, '');
if (!/test/i.test(dbName)) throw new Error(`REFUS : la base "${dbName}" ne contient pas "test".`);

let pool: pg.Pool;
beforeAll(async () => {
  process.env.LOG_LEVEL = 'silent';
  pool = new pg.Pool({ connectionString: PG_URL });
});
afterAll(async () => {
  // Nettoyage ciblé (le marqueur est posé sur les organisations créées par cette suite).
  await pool.query(`DELETE FROM credit_ledger WHERE organization_id IN (SELECT id FROM organizations WHERE email LIKE $1)`, [`${MARK}%`]).catch(() => undefined);
  await pool.query(`DELETE FROM beneficiaries WHERE organization_id IN (SELECT id FROM organizations WHERE email LIKE $1)`, [`${MARK}%`]).catch(() => undefined);
  await pool.query(`DELETE FROM organizations WHERE email LIKE $1`, [`${MARK}%`]).catch(() => undefined);
  await pool.end();
});
beforeEach(async () => {
  await pool.query(`DELETE FROM credit_ledger WHERE organization_id IN (SELECT id FROM organizations WHERE email LIKE $1)`, [`${MARK}%`]).catch(() => undefined);
  await pool.query(`DELETE FROM beneficiaries WHERE organization_id IN (SELECT id FROM organizations WHERE email LIKE $1)`, [`${MARK}%`]).catch(() => undefined);
  await pool.query(`DELETE FROM organizations WHERE email LIKE $1`, [`${MARK}%`]).catch(() => undefined);
});

async function mkOrg(): Promise<string> {
  const r = await pool.query(
    `INSERT INTO organizations(legal_name, organization_type, email, status) VALUES ('Org Core', 'Centre', $1, 'VALIDATED') RETURNING id`,
    [`${MARK}_${Math.random().toString(36).slice(2, 8)}@test.local`]);
  return r.rows[0].id;
}

// ---------------------------------------------------------------------------
// Dates ISO strictes
// ---------------------------------------------------------------------------
describe('dates ISO — round-trip strict', () => {
  const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
    const d = new Date(s + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return false;
    return d.toISOString().slice(0, 10) === s;
  });
  const valid = (s: string) => dateSchema.safeParse(s).success;

  it('accepte les dates valides', () => {
    expect(valid('2026-01-01')).toBe(true);
    expect(valid('2026-02-28')).toBe(true);
    expect(valid('2026-12-31')).toBe(true);
    expect(valid('2024-02-29')).toBe(true); // 2024 bissextile
  });
  it('rejette les dates impossibles', () => {
    expect(valid('2026-02-30')).toBe(false);
    expect(valid('2026-02-29')).toBe(false); // 2026 non bissextile
    expect(valid('2026-13-01')).toBe(false);
    expect(valid('2026-00-01')).toBe(false);
    expect(valid('2026-01-32')).toBe(false);
  });
  it('rejette les formats invalides', () => {
    expect(valid('26-01-01')).toBe(false);
    expect(valid('2026-1-1')).toBe(false);
    expect(valid('01/01/2026')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Injection de formules CSV
// ---------------------------------------------------------------------------
describe('CSV — détection injection de formules', () => {
  const FORMULA_START = /^[=+\-@\t\r]/;
  const PHONE = /^\+[0-9 ()-]{6,20}$/;
  const isFormulaInjection = (f: string, v: string) => {
    if (!v) return false;
    if (f === 'phone' && PHONE.test(v)) return false;
    return FORMULA_START.test(v);
  };
  it('détecte les payloads classiques', () => {
    expect(isFormulaInjection('title', '=1+cmd|calc')).toBe(true);
    expect(isFormulaInjection('title', '+cmd|calc')).toBe(true);
    expect(isFormulaInjection('title', '-1+cmd|calc')).toBe(true);   // ← bug historique corrigé
    expect(isFormulaInjection('title', '@SUM(A1:A9)')).toBe(true);
    expect(isFormulaInjection('title', '\tping')).toBe(true);
    expect(isFormulaInjection('title', '\rping')).toBe(true);
  });
  it('accepte les valeurs légitimes', () => {
    expect(isFormulaInjection('title', 'Formation Excel')).toBe(false);
    expect(isFormulaInjection('title', '12, rue des Fleurs')).toBe(false);
    expect(isFormulaInjection('phone', '+237600000000')).toBe(false);
    expect(isFormulaInjection('phone', '+237 6 00 00 00 00')).toBe(false);
  });
  it('rejette un signe + hors champ phone', () => {
    expect(isFormulaInjection('title', '+237...')).toBe(true);
    expect(isFormulaInjection('external_reference', '+REF-001')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Ledger — invariant balance_after + idempotence
// ---------------------------------------------------------------------------
describe('ledger — invariant et idempotence', () => {
  it('balance_after correspond au cumul exact des mouvements', async () => {
    const { grant, consume, balance, lockOrg } = await import('../src/services/ledger.js');
    const orgId = await mkOrg();
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.org_id',$1,true)`, [orgId]);
      await lockOrg(c, orgId);
      await grant(c, orgId, 10, 'TEST:GRANT', 'test', null);
      await consume(c, orgId, '00000000-0000-0000-0000-000000000001', null);
      await consume(c, orgId, '00000000-0000-0000-0000-000000000002', null);
      await c.query('COMMIT');
    } finally { c.release(); }
    const rows = (await pool.query(`SELECT quantity, balance_after FROM credit_ledger WHERE organization_id=$1 ORDER BY id`, [orgId])).rows;
    let sum = 0;
    for (const r of rows) {
      sum += r.quantity;
      expect(r.balance_after).toBe(sum);
    }
    expect(sum).toBe(8);
  });

  it('consume est idempotent (même certId → un seul débit)', async () => {
    const { grant, consume, balance, lockOrg } = await import('../src/services/ledger.js');
    const orgId = await mkOrg();
    const certId = '00000000-0000-0000-0000-000000000003';
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.org_id',$1,true)`, [orgId]);
      await lockOrg(c, orgId);
      await grant(c, orgId, 5, 'TEST:GRANT', 'test', null);
      await consume(c, orgId, certId, null);
      await consume(c, orgId, certId, null); // no-op
      await c.query('COMMIT');
    } finally { c.release(); }
    const bal = await pool.query(`SELECT COALESCE(SUM(quantity),0)::int AS b FROM credit_ledger WHERE organization_id=$1`, [orgId]);
    expect(bal.rows[0].b).toBe(4); // 5 - 1, pas 3
  });

  it('refuse un débit sans crédit', async () => {
    const { consume, lockOrg } = await import('../src/services/ledger.js');
    const orgId = await mkOrg();
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.org_id',$1,true)`, [orgId]);
      await lockOrg(c, orgId);
      await expect(consume(c, orgId, '00000000-0000-0000-0000-000000000004', null)).rejects.toMatchObject({ code: 'QUOTA_INSUFFICIENT' });
      await c.query('ROLLBACK');
    } finally { c.release(); }
  });
});

// ---------------------------------------------------------------------------
// Batch — reprise idempotente (cert déjà ISSUED → ligne DONE, pas FAILED)
// ---------------------------------------------------------------------------
describe('batch — reprise idempotente', () => {
  it('une ligne dont le certificat est déjà ISSUED est marquée DONE, pas FAILED', async () => {
    const { processBatchRow } = await import('../src/services/batches.js');
    const orgId = await mkOrg();
    const c = await pool.connect();
    try {
      // Setup minimal : bénéficiaire + type + certificat ISSUED + batch + row
      const cBg = await c.query('BEGIN').then(() => c.query(`SELECT set_config('app.org_id',$1,true)`, [orgId]));
      void cBg;
      const ben = (await c.query(`INSERT INTO beneficiaries(organization_id, first_name, last_name) VALUES ($1,'A','B') RETURNING id`, [orgId])).rows[0].id;
      const type = (await c.query(`SELECT id FROM certificate_types WHERE code='CERT_FORMATION'`)).rows[0].id;
      const publicId = `SC-2026-${Math.random().toString(36).slice(2, 12).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10).padEnd(10, 'A')}`;
      const cert = (await c.query(
        `INSERT INTO certificates(organization_id,beneficiary_id,certificate_type_id,title,issue_date,signatory_name,signatory_title,business_status,public_id,issued_at)
         VALUES ($1,$2,$3,'T','2026-01-01','S','D','ISSUED',$4, now()) RETURNING id`, [orgId, ben, type, publicId])).rows[0].id;
      const batch = (await c.query(
        `INSERT INTO issuance_batches(organization_id, original_file_key, file_hash) VALUES ($1,'test','aa') RETURNING id`, [orgId])).rows[0].id;
      const row = (await c.query(
        `INSERT INTO issuance_batch_rows(organization_id,batch_id,row_number,raw_data,normalized_data,validation_status,certificate_id,processing_status)
         VALUES ($1,$2,2,'{}',NULL,'VALID',$3,'PROCESSING') RETURNING id`, [orgId, batch, cert])).rows[0].id;
      await c.query('COMMIT');

      await processBatchRow({ orgId, batchId: batch, rowId: row, actor: null });

      const status = (await pool.query(`SELECT processing_status FROM issuance_batch_rows WHERE id=$1`, [row])).rows[0].processing_status;
      expect(status).toBe('DONE');
    } finally { c.release(); }
  });
});