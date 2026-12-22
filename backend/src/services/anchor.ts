import { sys } from '../db.js';
import { config } from '../config.js';
import { enqueue } from '../jobs.js';
import { audit } from '../audit.js';
import { PermanentJobError } from '../errors.js';
import * as chain from '../chain.js';
import { raiseEventAlert } from './alerts.js';
import type { Job } from '../jobs.js';

export type HandlerResult = { again: number } | undefined;

async function loadAnchor(certId: string) {
  return sys(async (c) => (await c.query(
    `SELECT a.*, c.public_id, c.business_status, c.revocation_reason FROM blockchain_anchors a JOIN certificates c ON c.id=a.certificate_id WHERE a.certificate_id=$1`, [certId])).rows[0]);
}
const code = (e: any) => String(e?.code ?? 'ERROR').slice(0, 60);

export async function anchorSubmit(p: { certificateId: string; orgId: string }): Promise<HandlerResult> {
  const a = await loadAnchor(p.certificateId); if (!a || a.anchor_status === 'CONFIRMED') return;
  try {
    const existing = await chain.getRecord(a.public_id);
    let hash: string | null = null;
    if (existing.exists) {
      if (existing.documentHash.toLowerCase() !== a.document_hash.toLowerCase()) {
        throw new PermanentJobError('ANCHOR_HASH_CONFLICT', 'Empreinte déjà ancrée avec un hash différent');
      }
      hash = (await chain.findAnchorTx(a.public_id))?.hash ?? null;
    }
    if (!hash) hash = await chain.submitAnchor(a.public_id, a.document_hash, a.manifest_hash);
    const net = await chain.networkChainId();
    await sys(async (c) => {
      await c.query(`UPDATE blockchain_anchors SET anchor_status='SUBMITTED', transaction_hash=$2, network_id=$3, submitted_at=now(), attempt_count=attempt_count+1, last_error_code=NULL WHERE certificate_id=$1`, [p.certificateId, hash, net]);
      await c.query(`INSERT INTO certificate_events(organization_id, certificate_id, event_type, metadata) VALUES ($1,$2,'ANCHOR_SUBMITTED',$3)`, [p.orgId, p.certificateId, JSON.stringify({ tx: hash })]);
      await enqueue(c, 'ANCHOR_CHECK', p, { dedupeKey: `check:${p.certificateId}:${a.attempt_count + 1}`, delaySec: 5, maxAttempts: 12 });
    });
  } catch (e: any) {
    if (e?.permanent) throw e;
    await sys((c) => c.query(`UPDATE blockchain_anchors SET last_error_code=$2, last_checked_at=now() WHERE certificate_id=$1`, [p.certificateId, code(e)]));
    throw e;
  }
}

export async function anchorCheck(p: { certificateId: string; orgId: string }): Promise<HandlerResult> {
  const a = await loadAnchor(p.certificateId); if (!a || a.anchor_status !== 'SUBMITTED' || !a.transaction_hash) return;
  const st = await chain.txState(a.transaction_hash, 'CertificateAnchored', a.public_id);
  await sys(async (c) => c.query(`UPDATE blockchain_anchors SET last_checked_at=now() WHERE certificate_id=$1`, [p.certificateId]));
  if (st.state === 'PENDING') {
    if (a.submitted_at && Date.now() - new Date(a.submitted_at).getTime() > 30 * 60_000) await retryOrFail(p, a, 'TX_STUCK');
    else return { again: 15 };
    return;
  }
  if (st.state === 'FAILED' || (st.state === 'MINED' && !st.eventOk)) { await retryOrFail(p, a, 'TX_FAILED'); return; }
  if (st.state === 'MINED') {
    await sys((c) => c.query(`UPDATE blockchain_anchors SET block_number=$2, confirmation_count=$3 WHERE certificate_id=$1`, [p.certificateId, st.block, st.confirmations]));
    if (st.confirmations < config.chain.confirmations) return { again: 15 };
    await sys(async (c) => {
      // La transition conditionnelle protège l'événement et l'e-mail contre les
      // confirmations traitées deux fois par des workers concurrents.
      const transition = await c.query(
        `UPDATE blockchain_anchors
            SET anchor_status='CONFIRMED', confirmed_at=now(), last_error_code=NULL
          WHERE certificate_id=$1 AND anchor_status='SUBMITTED'
          RETURNING organization_id`,
        [p.certificateId],
      );
      if (!transition.rowCount) return;

      const orgId = transition.rows[0].organization_id as string;
      await c.query(
        `INSERT INTO certificate_events(organization_id, certificate_id, event_type, metadata)
         VALUES ($1,$2,'ANCHOR_CONFIRMED',$3)`,
        [orgId, p.certificateId, JSON.stringify({ block: st.block, confirmations: st.confirmations })],
      );

      const cert = (await c.query(
        `SELECT c.public_id, c.title, b.email, COALESCE(o.trade_name, o.legal_name) AS organization_name
           FROM certificates c
           JOIN beneficiaries b ON b.id=c.beneficiary_id
           JOIN organizations o ON o.id=c.organization_id
          WHERE c.id=$1 AND c.business_status='ISSUED'`,
        [p.certificateId],
      )).rows[0];
      if (cert?.email) {
        await enqueue(c, 'NOTIFY_EMAIL', {
          orgId,
          to: cert.email,
          template: 'certificate_anchored',
          data: { publicId: cert.public_id, title: cert.title, org: cert.organization_name },
        }, { dedupeKey: `notify:anchored:${p.certificateId}` });
      }
    });
  }
}

export async function alertChainFailure(kind: 'anchor' | 'revoke', certId: string, why: string) {
  const r = await sys(async (c) => (await c.query(
    `SELECT c.public_id, o.legal_name, a.attempt_count, a.transaction_hash, a.revoke_transaction_hash FROM blockchain_anchors a JOIN certificates c ON c.id=a.certificate_id JOIN organizations o ON o.id=a.organization_id WHERE a.certificate_id=$1`, [certId])).rows[0]);
  if (!r) return;
  const what = kind === 'anchor' ? 'd’ancrage' : 'de révocation on-chain';
  await raiseEventAlert({
    key: kind === 'anchor' ? 'anchor_failed' : 'revoke_failed', severity: 'CRITICAL',
    subject: `Échec définitif ${what} — ${r.public_id}`,
    body: `Le certificat ${r.public_id} (organisme : ${r.legal_name}) n’a pas pu être ${kind === 'anchor' ? 'ancré' : 'révoqué'} sur la blockchain après plusieurs tentatives.

Cause : ${why}
Tentatives d’ancrage : ${r.attempt_count}
Transaction : ${(kind === 'anchor' ? r.transaction_hash : r.revoke_transaction_hash) ?? '—'}

Impact : ${kind === 'anchor' ? 'le certificat reste « en attente » côté public.' : 'la révocation est déjà effective côté public ; seule la preuve on-chain manque.'}

Action : console SANGOTECH → Exploitation / Ancrages → Relancer (après correction : gaz du compte d’ancrage, RPC, clé).
${config.publicBaseUrl}/app/admin/ancrages
Procédure : docs/EXPLOITATION.md §2`,
    metadata: { certificateId: certId, publicId: r.public_id, why },
  });
}

export async function handleFinalFailure(j: Job, err: string) {
  const certId: string | undefined = j.payload?.certificateId; if (!certId) return;
  const why = err.slice(0, 120);
  if (j.type === 'ANCHOR_SUBMIT' || j.type === 'ANCHOR_CHECK') {
    const r = await sys(async (c) => {
      const u = await c.query(`UPDATE blockchain_anchors SET anchor_status='FAILED', last_error_code=$2 WHERE certificate_id=$1 AND anchor_status IN ('PENDING','SUBMITTED') RETURNING organization_id`, [certId, why.slice(0, 60)]);
      if (u.rowCount) await audit(c, { orgId: u.rows[0].organization_id, action: 'anchor.failed', resourceType: 'certificate', resourceId: certId, result: 'FAILURE', metadata: { why, job: j.id } });
      return u.rowCount;
    });
    if (r) await alertChainFailure('anchor', certId, why);
  } else if (j.type === 'REVOKE_ANCHOR' || j.type === 'REVOKE_CHECK') {
    // Cas nominal : transition PENDING/SUBMITTED → FAILED + alerte.
    // Cas déjà-FAILED (revokeSubmit a posé l'état et alerté lui-même) : 0 ligne, pas de double alerte.
    const r = await sys((c) => c.query(
      `UPDATE blockchain_anchors SET revoke_status='FAILED', last_error_code=$2 WHERE certificate_id=$1 AND revoke_status IN ('PENDING','SUBMITTED') RETURNING 1`,
      [certId, why.slice(0, 60)]));
    if (r.rowCount) await alertChainFailure('revoke', certId, why);
  }
}

async function retryOrFail(p: { certificateId: string; orgId: string }, a: any, why: string) {
  let failed = false;
  await sys(async (c) => {
    if (a.attempt_count >= config.chain.maxAttempts) {
      failed = true;
      await c.query(`UPDATE blockchain_anchors SET anchor_status='FAILED', last_error_code=$2 WHERE certificate_id=$1`, [p.certificateId, why]);
      await audit(c, { orgId: p.orgId, action: 'anchor.failed', resourceType: 'certificate', resourceId: p.certificateId, result: 'FAILURE', metadata: { why } });
    } else {
      await c.query(`UPDATE blockchain_anchors SET anchor_status='PENDING', transaction_hash=NULL, last_error_code=$2 WHERE certificate_id=$1`, [p.certificateId, why]);
      await enqueue(c, 'ANCHOR_SUBMIT', p, { dedupeKey: `anchor:${p.certificateId}:r${a.attempt_count}`, delaySec: 60, maxAttempts: config.chain.maxAttempts });
    }
  });
  if (failed) await alertChainFailure('anchor', p.certificateId, why);
}

/**
 * Révocation on-chain d'un certificat déjà ancré.
 *
 * Si l'ancrage est `FAILED`, la révocation ne peut pas aboutir. On pose
 * `revoke_status='FAILED'` ET on déclenche l'alerte **ici** (avant le throw) :
 * sinon `handleFinalFailure` (appelé par le worker sur PermanentJobError) ne
 * trouverait plus rien à UPDATE — son WHERE cible PENDING/SUBMITTED — et
 * l'échec resterait silencieux.
 *
 * `raiseEventAlert` a son propre cooldown (`ALERT_COOLDOWN_MIN`) et son
 * plafond (`ANCHOR_ALERT_BURST`) : une relance admin ne produit pas de
 * tempête d'e-mails.
 */
export async function revokeSubmit(p: { certificateId: string; orgId: string; reason: string }): Promise<HandlerResult> {
  const a = await loadAnchor(p.certificateId);
  if (!a || a.revoke_status === 'CONFIRMED') return;

  if (a.anchor_status === 'FAILED') {
    await sys((c) => c.query(
      `UPDATE blockchain_anchors SET revoke_status='FAILED', last_error_code='ANCHOR_FAILED' WHERE certificate_id=$1 AND revoke_status <> 'CONFIRMED'`,
      [p.certificateId]));
    await alertChainFailure('revoke', p.certificateId, 'ANCHOR_FAILED');
    throw new PermanentJobError('ANCHOR_FAILED', 'Révocation impossible : ancrage en échec');
  }

  if (a.anchor_status !== 'CONFIRMED') return { again: 60 };

  const rec = await chain.getRecord(a.public_id);
  if (rec.revoked) {
    await sys((c) => c.query(`UPDATE blockchain_anchors SET revoke_status='CONFIRMED' WHERE certificate_id=$1`, [p.certificateId]));
    return;
  }
  const hash = await chain.submitRevoke(a.public_id, p.reason);
  await sys(async (c) => {
    await c.query(`UPDATE blockchain_anchors SET revoke_status='SUBMITTED', revoke_transaction_hash=$2 WHERE certificate_id=$1`, [p.certificateId, hash]);
    await enqueue(c, 'REVOKE_CHECK', p, { dedupeKey: `rcheck:${p.certificateId}:${hash}`, delaySec: 5, maxAttempts: 5 });
  });
}
export async function revokeCheck(p: { certificateId: string; orgId: string }): Promise<HandlerResult> {
  const a = await loadAnchor(p.certificateId); if (!a || a.revoke_status !== 'SUBMITTED' || !a.revoke_transaction_hash) return;
  const st = await chain.txState(a.revoke_transaction_hash, 'CertificateRevoked', a.public_id);
  if (st.state === 'PENDING') return { again: 15 };
  if (st.state === 'FAILED' || (st.state === 'MINED' && !st.eventOk)) {
    await sys((c) => c.query(`UPDATE blockchain_anchors SET revoke_status='FAILED', last_error_code='REVOKE_TX_FAILED' WHERE certificate_id=$1`, [p.certificateId]));
    await alertChainFailure('revoke', p.certificateId, 'REVOKE_TX_FAILED');
    return;
  }
  if (st.state === 'MINED') {
    if (st.confirmations < config.chain.confirmations) return { again: 15 };
    await sys(async (c) => {
      await c.query(`UPDATE blockchain_anchors SET revoke_status='CONFIRMED' WHERE certificate_id=$1`, [p.certificateId]);
      await c.query(`INSERT INTO certificate_events(organization_id, certificate_id, event_type) VALUES ($1,$2,'REVOKE_ANCHOR_CONFIRMED')`, [p.orgId, p.certificateId]);
    });
  }
}
