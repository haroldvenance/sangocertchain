import { tx, sys, type Q } from '../db.js';
import { E } from '../errors.js';
import { audit } from '../audit.js';
import { enqueue } from '../jobs.js';
import { putObject } from '../storage.js';
import { renderCertificatePdf } from '../pdf.js';
import { buildManifest, canonicalize, generatePublicId, sha256Hex, signManifest } from '../crypto.js';
import { config } from '../config.js';
import { certIdHash, toBytes32 } from '../chain.js';
import { balance, consume, lockOrg, release } from './ledger.js';

export interface DraftInput {
  beneficiaryId: string; certificateTypeId: string; title: string; description?: string | null;
  issueDate: string; startDate?: string | null; endDate?: string | null; gradeOrMention?: string | null;
  signatoryName: string; signatoryTitle: string; internalReference?: string | null;
}
export interface Actor { userId: string | null; ip?: string; ua?: string }

export async function pickTemplate(c: Q, orgId: string, typeId: string) {
  const r = await c.query(
    `SELECT id, version, template_definition FROM certificate_templates
     WHERE certificate_type_id=$1 AND status='PUBLISHED' AND (organization_id=$2 OR organization_id IS NULL)
     ORDER BY (organization_id IS NULL), version DESC LIMIT 1`, [typeId, orgId]);
  if (!r.rows[0]) throw E.validation(undefined, 'Aucun modèle publié pour ce type de certificat.');
  return r.rows[0] as { id: string; version: number; template_definition: any };
}
export async function requireValidatedOrg(c: Q, orgId: string) {
  const o = await lockOrg(c, orgId);
  if (!o) throw E.notFound('Organisme');
  if (o.status === 'SUSPENDED') throw E.orgSuspended();
  if (o.status !== 'VALIDATED') throw E.orgNotValidated();
  return o;
}

export async function createDraft(orgId: string, a: Actor, d: DraftInput, extra: { replacesId?: string } = {}): Promise<string> {
  return tx({ orgId }, async (c) => {
    await requireValidatedOrg(c, orgId);
    const b = await c.query(`SELECT 1 FROM beneficiaries WHERE id=$1 AND organization_id=$2`, [d.beneficiaryId, orgId]);
    if (!b.rowCount) throw E.validation([{ field: 'beneficiaryId', message: 'Bénéficiaire inconnu.' }]);
    const t = await c.query(`SELECT 1 FROM certificate_types WHERE id=$1 AND is_active AND (organization_id IS NULL OR organization_id=$2)`, [d.certificateTypeId, orgId]);
    if (!t.rowCount) throw E.validation([{ field: 'certificateTypeId', message: 'Type de certificat non autorisé.' }]);
    const tpl = await pickTemplate(c, orgId, d.certificateTypeId);
    const r = await c.query(
      `INSERT INTO certificates(organization_id, beneficiary_id, certificate_type_id, template_id, template_version, internal_reference,
         title, description, issue_date, start_date, end_date, grade_or_mention, signatory_name, signatory_title, created_by, replaces_certificate_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [orgId, d.beneficiaryId, d.certificateTypeId, tpl.id, tpl.version, d.internalReference ?? null, d.title, d.description ?? null,
        d.issueDate, d.startDate ?? null, d.endDate ?? null, d.gradeOrMention ?? null, d.signatoryName, d.signatoryTitle, a.userId, extra.replacesId ?? null]);
    const id = r.rows[0].id as string;
    await event(c, orgId, id, 'CREATED', null, 'DRAFT', a.userId);
    await audit(c, { actor: a.userId, orgId, action: 'certificate.create', resourceType: 'certificate', resourceId: id, ip: a.ip, ua: a.ua });
    return id;
  });
}

export const event = (c: Q, orgId: string, certId: string, type: string, prev: string | null, next: string | null, actor: string | null, reason?: string, meta: object = {}) =>
  c.query(`INSERT INTO certificate_events(organization_id, certificate_id, event_type, previous_status, new_status, actor_user_id, reason, metadata)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [orgId, certId, type, prev, next, actor, reason ?? null, JSON.stringify(meta)]);

async function loadForRender(c: Q, orgId: string, certId: string) {
  const r = await c.query(
    `SELECT c.*, b.first_name, b.last_name, o.legal_name, o.trade_name, o.brand_color, ct.name AS type_name, t.template_definition
     FROM certificates c JOIN beneficiaries b ON b.id=c.beneficiary_id JOIN organizations o ON o.id=c.organization_id
     JOIN certificate_types ct ON ct.id=c.certificate_type_id LEFT JOIN certificate_templates t ON t.id=c.template_id
     WHERE c.id=$1 AND c.organization_id=$2`, [certId, orgId]);
  return r.rows[0];
}
const renderInput = (r: any, publicId: string, preview = false) => ({
  publicId, organizationName: r.trade_name || r.legal_name, brandColor: r.brand_color,
  headline: r.template_definition?.headline ?? 'CERTIFICAT', footer: r.template_definition?.footer ?? '',
  typeName: r.type_name, beneficiaryName: `${r.first_name} ${r.last_name}`.trim(), title: r.title, description: r.description,
  startDate: r.start_date, endDate: r.end_date, issueDate: r.issue_date, signatoryName: r.signatory_name,
  signatoryTitle: r.signatory_title, grade: r.grade_or_mention, preview,
});

export async function previewPdf(orgId: string, certId: string): Promise<Buffer> {
  const r = await tx({ orgId }, (c) => loadForRender(c, orgId, certId));
  if (!r) throw E.certNotFound();
  return renderCertificatePdf(renderInput(r, 'SC-APERCU', true));
}

/** Étape 1 : contrôles, réservation du crédit, identifiant public. Étape 2/3 : finalizeIssue. */
export async function issueCertificate(orgId: string, certId: string, a: Actor): Promise<{ publicId: string }> {
  const publicId = await tx({ orgId }, async (c) => {
    await requireValidatedOrg(c, orgId);
    const r = await c.query(`SELECT * FROM certificates WHERE id=$1 AND organization_id=$2 FOR UPDATE`, [certId, orgId]);
    const cert = r.rows[0]; if (!cert) throw E.certNotFound();
    if (!['DRAFT', 'PENDING_APPROVAL'].includes(cert.business_status)) throw E.invalidState('Seul un brouillon ou une demande en attente peut être émis.');
    await consume(c, orgId, certId, a.userId);
    let pid: string = cert.public_id;
    for (let i = 0; !pid && i < 5; i++) {
      const cand = generatePublicId();
      if (!(await c.query(`SELECT 1 FROM certificates WHERE public_id=$1`, [cand])).rowCount) pid = cand;
    }
    if (!pid) throw new Error('public_id non généré');
    await c.query(`UPDATE certificates SET business_status='ISSUING', public_id=$2, issued_by=$3, issuing_started_at=now(), updated_at=now() WHERE id=$1`, [certId, pid, a.userId]);
    await event(c, orgId, certId, 'ISSUING', cert.business_status, 'ISSUING', a.userId);
    return pid;
  });
  await finalizeIssue(orgId, certId, a);
  return { publicId };
}

export async function finalizeIssue(orgId: string, certId: string, a: Actor): Promise<void> {
  try {
    const r = await tx({ orgId }, (c) => loadForRender(c, orgId, certId));
    if (!r || r.business_status !== 'ISSUING') return;
    const pdf = await renderCertificatePdf(renderInput(r, r.public_id));
    const hash = sha256Hex(pdf);
    const key = `${orgId}/certificates/${certId}/v1.pdf`;
    await putObject(key, pdf, 'application/pdf');
    const issuedAt = new Date();
    const manifest = buildManifest({ publicId: r.public_id, documentSha256: hash, organizationId: orgId, issuedAt });
    const canonical = canonicalize(manifest);
    const manifestHash = sha256Hex(canonical);
    const signature = signManifest(canonical);

    await tx({ orgId }, async (c) => {
      const cur = await c.query(`SELECT business_status, replaces_certificate_id FROM certificates WHERE id=$1 FOR UPDATE`, [certId]);
      if (cur.rows[0]?.business_status !== 'ISSUING') return;
      await c.query(`INSERT INTO certificate_documents(organization_id, certificate_id, storage_key, file_name, file_size, sha256_hash)
                     VALUES ($1,$2,$3,$4,$5,$6)`, [orgId, certId, key, `${r.public_id}.pdf`, pdf.length, hash]);
      await c.query(
        `INSERT INTO blockchain_anchors(organization_id, certificate_id, idempotency_key, certificate_id_hash, document_hash, manifest_hash,
           manifest_canonical, manifest_signature, signing_key_id, contract_address)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [orgId, certId, `anchor:${r.public_id}`, certIdHash(r.public_id), toBytes32(hash), toBytes32(manifestHash), canonical, signature,
          config.signingKeyId, config.chain.contractAddress ?? null]);
      await c.query(`UPDATE certificates SET business_status='ISSUED', issued_at=$2, updated_at=now() WHERE id=$1`, [certId, issuedAt]);
      await event(c, orgId, certId, 'ISSUED', 'ISSUING', 'ISSUED', a.userId, undefined, { sha256: hash });
      await event(c, orgId, certId, 'ANCHOR_PENDING', null, null, null);
      await audit(c, { actor: a.userId, orgId, action: 'certificate.issue', resourceType: 'certificate', resourceId: certId, ip: a.ip, ua: a.ua, metadata: { publicId: r.public_id } });
      await enqueue(c, 'ANCHOR_SUBMIT', { certificateId: certId, orgId }, { dedupeKey: `anchor:${certId}`, maxAttempts: config.chain.maxAttempts });

      const oldId = cur.rows[0].replaces_certificate_id as string | null;
      if (oldId) {
        const old = await c.query(`UPDATE certificates SET business_status='REPLACED', replaced_by_certificate_id=$2, updated_at=now()
                                   WHERE id=$1 AND business_status='ISSUED' RETURNING id`, [oldId, certId]);
        if (old.rowCount) {
          await event(c, orgId, oldId, 'REPLACED', 'ISSUED', 'REPLACED', a.userId, undefined, { replacedBy: certId });
          await c.query(`UPDATE blockchain_anchors SET revoke_status='PENDING' WHERE certificate_id=$1`, [oldId]);
          await enqueue(c, 'REVOKE_ANCHOR', { certificateId: oldId, orgId, reason: `REPLACED_BY:${r.public_id}` }, { dedupeKey: `revoke:${oldId}`, maxAttempts: config.chain.maxAttempts });
        }
      }
      const email = (await c.query(`SELECT email FROM beneficiaries WHERE id=$1`, [r.beneficiary_id])).rows[0]?.email;
      if (email) await enqueue(c, 'NOTIFY_EMAIL', { orgId, to: email, template: 'certificate_issued', data: { publicId: r.public_id, title: r.title, org: r.trade_name || r.legal_name } }, { dedupeKey: `notify:issued:${certId}` });
    });
  } catch (err) {
    await tx({ orgId }, async (c) => {
      await lockOrg(c, orgId);
      const cur = await c.query(`SELECT business_status FROM certificates WHERE id=$1 FOR UPDATE`, [certId]);
      if (cur.rows[0]?.business_status === 'ISSUING') {
        await release(c, orgId, certId, 'Échec technique de génération');
        await c.query(`UPDATE certificates SET business_status='DRAFT', updated_at=now() WHERE id=$1`, [certId]);
        await event(c, orgId, certId, 'ISSUE_FAILED', 'ISSUING', 'DRAFT', a.userId, String((err as Error).message).slice(0, 200));
      }
    }).catch(() => undefined);
    throw err;
  }
}

/**
 * Reprise des émissions restées en ISSUING (crash entre les étapes).
 * Trace d'audit `certificate.recover_issuing` AVANT la reprise, pour que
 * l'historique montre que le certificat a été repris par le worker.
 */
export async function sweepStaleIssuing() {
  const stale = await sys(async (c) => (await c.query(
    `SELECT id, organization_id, issued_by FROM certificates WHERE business_status='ISSUING' AND issuing_started_at < now() - interval '5 minutes' LIMIT 20`)).rows);
  for (const s of stale) {
    await sys((c) => audit(c, {
      action: 'certificate.recover_issuing',
      orgId: s.organization_id,
      resourceType: 'certificate',
      resourceId: s.id,
      metadata: { issued_by: s.issued_by, source: 'worker_sweep' },
    })).catch(() => undefined);
    await finalizeIssue(s.organization_id, s.id, { userId: s.issued_by }).catch(() => undefined);
  }
  return stale.length;
}

export async function submitForApproval(orgId: string, certId: string, a: Actor) {
  await tx({ orgId }, async (c) => {
    await requireValidatedOrg(c, orgId);
    const r = await c.query(`UPDATE certificates SET business_status='PENDING_APPROVAL', submitted_by=$3, updated_at=now() WHERE id=$1 AND organization_id=$2 AND business_status='DRAFT' RETURNING id`, [certId, orgId, a.userId]);
    if (!r.rowCount) throw E.invalidState('Seul un brouillon peut être soumis.');
    await event(c, orgId, certId, 'SUBMITTED', 'DRAFT', 'PENDING_APPROVAL', a.userId);
    await audit(c, { actor: a.userId, orgId, action: 'certificate.submit', resourceType: 'certificate', resourceId: certId, ip: a.ip, ua: a.ua });
  });
}
export async function rejectCertificate(orgId: string, certId: string, a: Actor, reason: string) {
  await tx({ orgId }, async (c) => {
    const r = await c.query(`UPDATE certificates SET business_status='REJECTED', rejection_reason=$3, updated_at=now() WHERE id=$1 AND organization_id=$2 AND business_status='PENDING_APPROVAL' RETURNING id`, [certId, orgId, reason]);
    if (!r.rowCount) throw E.invalidState('Aucune demande en attente.');
    await event(c, orgId, certId, 'REJECTED', 'PENDING_APPROVAL', 'REJECTED', a.userId, reason);
    await audit(c, { actor: a.userId, orgId, action: 'certificate.reject', resourceType: 'certificate', resourceId: certId, ip: a.ip, ua: a.ua });
  });
}

export async function revokeCertificate(orgId: string, certId: string, a: Actor, reason: string) {
  await tx({ orgId }, async (c) => {
    await requireValidatedOrg(c, orgId);
    const r = await c.query(`SELECT id, public_id FROM certificates WHERE id=$1 AND organization_id=$2 AND business_status='ISSUED' FOR UPDATE`, [certId, orgId]);
    if (!r.rowCount) throw E.invalidState('Seul un certificat émis peut être révoqué.');
    await c.query(`UPDATE certificates SET business_status='REVOKED', revoked_at=now(), revoked_by=$2, revocation_reason=$3, updated_at=now() WHERE id=$1`, [certId, a.userId, reason]);
    await c.query(`UPDATE blockchain_anchors SET revoke_status='PENDING' WHERE certificate_id=$1`, [certId]);
    await event(c, orgId, certId, 'REVOKED', 'ISSUED', 'REVOKED', a.userId, reason);
    await audit(c, { actor: a.userId, orgId, action: 'certificate.revoke', resourceType: 'certificate', resourceId: certId, ip: a.ip, ua: a.ua, metadata: { reason } });
    await enqueue(c, 'REVOKE_ANCHOR', { certificateId: certId, orgId, reason }, { dedupeKey: `revoke:${certId}`, maxAttempts: config.chain.maxAttempts });
  });
}

export async function replaceCertificate(orgId: string, oldId: string, a: Actor, overrides: Partial<DraftInput>): Promise<string> {
  const old = await tx({ orgId }, async (c) => (await c.query(`SELECT * FROM certificates WHERE id=$1 AND organization_id=$2`, [oldId, orgId])).rows[0]);
  if (!old) throw E.certNotFound();
  if (old.business_status !== 'ISSUED') throw E.invalidState('Seul un certificat émis peut être remplacé.');
  const d: DraftInput = {
    beneficiaryId: old.beneficiary_id, certificateTypeId: old.certificate_type_id, title: old.title, description: old.description,
    issueDate: new Date().toISOString().slice(0, 10), startDate: old.start_date, endDate: old.end_date, gradeOrMention: old.grade_or_mention,
    signatoryName: old.signatory_name, signatoryTitle: old.signatory_title, internalReference: old.internal_reference, ...overrides,
  };
  return createDraft(orgId, a, d, { replacesId: oldId });
}

export async function quotaOk(orgId: string, needed: number) { return tx({ orgId }, async (c) => (await balance(c, orgId)) >= needed); }