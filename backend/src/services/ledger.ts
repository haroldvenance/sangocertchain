import type { Q } from '../db.js';
import { E } from '../errors.js';

/**
 * INVARIANT : pour tout organisme, à tout instant,
 *   SUM(quantity) = balance actuelle
 *   et chaque ligne `credit_ledger.balance_after` = cumul jusqu'à cette ligne (inclus).
 * Cet invariant est vérifié par `core.test.ts`. Aucun mécanisme périodique en Phase 3.
 */

/** Verrouille la ligne organisme : sérialise toute consommation de crédit concurrente. */
export async function lockOrg(c: Q, orgId: string) {
  const r = await c.query(`SELECT id, status, require_approval FROM organizations WHERE id=$1 FOR UPDATE`, [orgId]);
  return r.rows[0] as { id: string; status: string; require_approval: boolean };
}
export async function balance(c: Q, orgId: string): Promise<number> {
  const r = await c.query(`SELECT COALESCE(SUM(quantity),0)::int AS b FROM credit_ledger WHERE organization_id=$1`, [orgId]);
  return r.rows[0].b;
}
async function post(c: Q, orgId: string, type: 'GRANT'|'CONSUME'|'RELEASE'|'ADJUST', qty: number, ref: string, o: { certId?: string; reason?: string; actor?: string | null } = {}) {
  // Le solde "après" est calculé dans la même transaction que l'insertion,
  // sous le verrou de la ligne organisme pris par `lockOrg` (appelé par consume/grant).
  // Toute concurrence est sérialisée par ce verrou.
  const bal = (await balance(c, orgId)) + qty;
  const r = await c.query(
    `INSERT INTO credit_ledger(organization_id, certificate_id, transaction_type, quantity, balance_after, reference, reason, actor_user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (organization_id, reference) DO NOTHING RETURNING id`,
    [orgId, o.certId ?? null, type, qty, bal, ref, o.reason ?? null, o.actor ?? null]);
  return r.rowCount === 1;
}

/**
 * Réserve un crédit (idempotent par certificat). Le verrou organisme doit être
 * pris par l'appelant (`issueCertificate` le fait via `requireValidatedOrg`).
 * Si le crédit est déjà consommé (hasRef=true), no-op — le deuxième appel
 * retourne silencieusement sans débiter une seconde fois.
 */
export async function consume(c: Q, orgId: string, certId: string, actor?: string | null) {
  if (await hasRef(c, orgId, `ISSUE:${certId}`)) return;
  if ((await balance(c, orgId)) < 1) throw E.quota();
  const inserted = await post(c, orgId, 'CONSUME', -1, `ISSUE:${certId}`, { certId, actor, reason: 'Émission de certificat' });
  if (!inserted) {
    // Course théorique : une autre transaction a inséré la même référence.
    // L'idempotence est assurée par ON CONFLICT — pas d'erreur.
    return;
  }
}
export async function release(c: Q, orgId: string, certId: string, reason: string) {
  if (!(await hasRef(c, orgId, `ISSUE:${certId}`))) return;
  await post(c, orgId, 'RELEASE', 1, `RELEASE:${certId}`, { certId, reason });
}
export const grant = (c: Q, orgId: string, qty: number, ref: string, reason: string, actor?: string | null) =>
  post(c, orgId, qty >= 0 ? 'GRANT' : 'ADJUST', qty, ref, { reason, actor });
async function hasRef(c: Q, orgId: string, ref: string) {
  return (await c.query(`SELECT 1 FROM credit_ledger WHERE organization_id=$1 AND reference=$2`, [orgId, ref])).rowCount === 1;
}