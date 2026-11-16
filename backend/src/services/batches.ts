import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { tx, type Q } from '../db.js';
import { config } from '../config.js';
import { E } from '../errors.js';
import { audit } from '../audit.js';
import { enqueue } from '../jobs.js';
import { putObject } from '../storage.js';
import { sha256Hex } from '../crypto.js';
import { createDraft, issueCertificate, requireValidatedOrg, type Actor } from './issue.js';
import { balance } from './ledger.js';

export const CSV_COLUMNS = ['certificate_type_code', 'first_name', 'last_name', 'email', 'phone', 'external_reference', 'title', 'description',
  'start_date', 'end_date', 'issue_date', 'signatory_name', 'signatory_title', 'grade_or_mention'] as const;
export const CSV_TEMPLATE = CSV_COLUMNS.join(',') + '\nCERT_FORMATION,Awa,Ngono,awa@example.com,+237600000000,REF-001,Formation Excel avancé,,2026-01-05,2026-01-30,2026-02-02,Dr Paul Mbarga,Directeur,\n';

/** Round-trip ISO strict : rejette 2026-02-30, 2026-13-01, 2026-02-29 (2026 non bissextile), etc. */
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format AAAA-MM-JJ attendu').refine((s) => {
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return false;
  return d.toISOString().slice(0, 10) === s;
}, 'Date invalide (round-trip ISO)');
const optDate = z.string().trim().transform((s) => s || undefined).pipe(date.optional());
const optStr = z.string().trim().max(2000).transform((s) => s || undefined);

/** Débuts de valeur interdits : Excel les interprète comme formules. */
export const FORMULA_START = /^[=+\-@\t\r]/;
/** Exception : le champ `phone` accepte un format international `+digits`. */
export const PHONE_FORMAT = /^\+[0-9 ()-]{6,20}$/;

/**
 * Vrai si le couple (field, value) constitue une tentative d'injection de formule
 * dans un tableur. Exporté pour être testé en isolation (voir core.test.ts).
 */
export function isFormulaInjection(field: string, value: string): boolean {
  if (!value) return false;
  if (field === 'phone' && PHONE_FORMAT.test(value)) return false;
  return FORMULA_START.test(value);
}

const rowSchema = z.object({
  certificate_type_code: z.string().trim().min(1, 'Type requis'),
  first_name: z.string().trim().min(1, 'Prénom requis').max(120), last_name: z.string().trim().min(1, 'Nom requis').max(120),
  email: z.string().trim().transform((s) => s || undefined).pipe(z.string().email('E-mail invalide').optional()),
  phone: z.string().trim().transform((s) => s || undefined).pipe(z.string().regex(/^\+?[0-9 ()-]{6,20}$/, 'Téléphone invalide').optional()),
  external_reference: optStr, title: z.string().trim().min(3, 'Intitulé requis').max(300), description: optStr,
  start_date: optDate, end_date: optDate, issue_date: date,
  signatory_name: z.string().trim().min(2, 'Signataire requis').max(160), signatory_title: z.string().trim().min(2, 'Fonction du signataire requise').max(160),
  grade_or_mention: optStr,
}).refine((r) => !r.start_date || !r.end_date || r.end_date >= r.start_date, { message: 'La date de fin précède la date de début', path: ['end_date'] });

export interface RowError { field: string; code: string; message: string }

export async function uploadBatch(orgId: string, a: Actor, file: Buffer, filename: string) {
  if (file.length > config.limits.csvMaxBytes) throw E.validation(undefined, 'Fichier trop volumineux.');
  let records: Record<string, string>[];
  try {
    records = parse(file, { columns: (h: string[]) => h.map((x) => x.trim().toLowerCase().replace(/^\uFEFF/, '')), skip_empty_lines: true, bom: true, relax_column_count: false, trim: true });
  } catch { throw new (await import('../errors.js')).AppError(400, 'CSV_INVALID_FORMAT', 'Le fichier CSV est illisible (séparateur virgule, UTF-8, en-têtes attendus).'); }
  if (!records.length) throw E.validation(undefined, 'Le fichier ne contient aucune ligne.');
  if (records.length > config.limits.csvMaxRows) throw E.validation(undefined, `Maximum ${config.limits.csvMaxRows} lignes par lot.`);
  const cols = Object.keys(records[0]);
  const missing = CSV_COLUMNS.filter((c) => !cols.includes(c));
  if (missing.length) throw new (await import('../errors.js')).AppError(400, 'CSV_INVALID_FORMAT', `Colonnes manquantes : ${missing.join(', ')}`);

  const key = `${orgId}/batches/${sha256Hex(file).slice(0, 16)}-${Date.now()}.csv`;
  await putObject(key, file, 'text/csv');

  return tx({ orgId }, async (c) => {
    await requireValidatedOrg(c, orgId);
    const types = new Map((await c.query(`SELECT id, code FROM certificate_types WHERE is_active AND (organization_id IS NULL OR organization_id=$1)`, [orgId])).rows.map((r) => [r.code, r.id]));
    const batch = (await c.query(
      `INSERT INTO issuance_batches(organization_id, uploaded_by, original_filename, original_file_key, file_hash, total_rows)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [orgId, a.userId, filename.slice(0, 200), key, sha256Hex(file), records.length])).rows[0].id as string;
    const seen = new Set<string>();
    let valid = 0, invalid = 0, dup = 0;
    for (let i = 0; i < records.length; i++) {
      const raw = records[i]; const errors: RowError[] = [];
      // 1) Détection d'injection de formules AVANT tout autre traitement.
      for (const [k, v] of Object.entries(raw)) {
        if (isFormulaInjection(k, v)) errors.push({ field: k, code: 'CSV_FORMULA_INJECTION', message: 'Valeur interdite (commence par = + - @ ou tabulation).' });
      }
      // 2) Validation Zod (indépendante, s'ajoute aux erreurs).
      const parsed = rowSchema.safeParse(raw);
      if (!parsed.success) for (const is of parsed.error.issues) errors.push({ field: String(is.path[0] ?? ''), code: 'CSV_FIELD_INVALID', message: is.message });
      let status: 'VALID' | 'INVALID' | 'DUPLICATE' = errors.length ? 'INVALID' : 'VALID';
      let normalized: any = null;
      if (parsed.success && !errors.length) {
        normalized = parsed.data;
        if (!types.has(normalized.certificate_type_code)) { status = 'INVALID'; errors.push({ field: 'certificate_type_code', code: 'CSV_TYPE_UNKNOWN', message: 'Type de certificat inconnu.' }); }
        else {
          const k = [normalized.certificate_type_code, (normalized.email ?? `${normalized.first_name}|${normalized.last_name}|${normalized.external_reference ?? ''}`).toLowerCase(), normalized.title.toLowerCase(), normalized.issue_date].join('#');
          const inDb = await c.query(
            `SELECT 1 FROM certificates ce JOIN beneficiaries b ON b.id=ce.beneficiary_id JOIN certificate_types t ON t.id=ce.certificate_type_id
             WHERE ce.organization_id=$1 AND t.code=$2 AND lower(ce.title)=lower($3) AND ce.issue_date=$4 AND ce.business_status IN ('ISSUED','ISSUING','PENDING_APPROVAL')
               AND (($5::text IS NOT NULL AND b.email=$5) OR ($5::text IS NULL AND lower(b.first_name)=lower($6) AND lower(b.last_name)=lower($7))) LIMIT 1`,
            [orgId, normalized.certificate_type_code, normalized.title, normalized.issue_date, normalized.email ?? null, normalized.first_name, normalized.last_name]);
          if (seen.has(k) || inDb.rowCount) { status = 'DUPLICATE'; errors.push({ field: '', code: 'CSV_DUPLICATE', message: seen.has(k) ? 'Doublon dans le fichier.' : 'Certificat identique déjà existant.' }); }
          seen.add(k);
        }
      }
      if (status === 'VALID') valid++; else if (status === 'INVALID') invalid++; else dup++;
      await c.query(
        `INSERT INTO issuance_batch_rows(organization_id, batch_id, row_number, raw_data, normalized_data, validation_status, error_details)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`, [orgId, batch, i + 2, JSON.stringify(raw), normalized ? JSON.stringify(normalized) : null, status, JSON.stringify(errors)]);
    }
    await c.query(`UPDATE issuance_batches SET valid_rows=$2, invalid_rows=$3, duplicate_rows=$4 WHERE id=$1`, [batch, valid, invalid, dup]);
    await audit(c, { actor: a.userId, orgId, action: 'batch.upload', resourceType: 'batch', resourceId: batch, ip: a.ip, ua: a.ua, metadata: { total: records.length, valid, invalid, dup } });
    return { id: batch, total: records.length, valid, invalid, duplicate: dup };
  });
}

export async function confirmBatch(orgId: string, batchId: string, a: Actor, canApprove: boolean) {
  return tx({ orgId }, async (c) => {
    const org = await requireValidatedOrg(c, orgId);
    const b = (await c.query(`SELECT * FROM issuance_batches WHERE id=$1 AND organization_id=$2 FOR UPDATE`, [batchId, orgId])).rows[0];
    if (!b) throw E.notFound('Lot');
    if (b.batch_status !== 'VALIDATED') throw E.invalidState('Ce lot a déjà été confirmé.');
    if (b.valid_rows < 1) throw E.validation(undefined, 'Aucune ligne valide à émettre.');
    if ((await balance(c, orgId)) < b.valid_rows) throw E.quota();
    if (org.require_approval && !canApprove) {
      await c.query(`UPDATE issuance_batches SET batch_status='AWAITING_APPROVAL' WHERE id=$1`, [batchId]);
      await audit(c, { actor: a.userId, orgId, action: 'batch.submit', resourceType: 'batch', resourceId: batchId });
      return { status: 'AWAITING_APPROVAL' };
    }
    await startBatch(c, orgId, batchId, a.userId);
    return { status: 'QUEUED' };
  });
}
export async function startBatch(c: Q, orgId: string, batchId: string, approver: string | null) {
  await c.query(`UPDATE issuance_batches SET batch_status='QUEUED', approved_by=$2, started_at=now() WHERE id=$1`, [batchId, approver]);
  const rows = (await c.query(`SELECT id FROM issuance_batch_rows WHERE batch_id=$1 AND validation_status='VALID' ORDER BY row_number`, [batchId])).rows;
  for (const r of rows) await enqueue(c, 'BATCH_ROW', { orgId, batchId, rowId: r.id, actor: approver }, { dedupeKey: `batchrow:${r.id}`, maxAttempts: 3 });
  await audit(c, { actor: approver, orgId, action: 'batch.start', resourceType: 'batch', resourceId: batchId });
}
export async function approveBatch(orgId: string, batchId: string, a: Actor, approve: boolean) {
  return tx({ orgId }, async (c) => {
    await requireValidatedOrg(c, orgId);
    const b = (await c.query(`SELECT * FROM issuance_batches WHERE id=$1 AND organization_id=$2 FOR UPDATE`, [batchId, orgId])).rows[0];
    if (!b || b.batch_status !== 'AWAITING_APPROVAL') throw E.invalidState('Aucun lot en attente d’approbation.');
    if (!approve) { await c.query(`UPDATE issuance_batches SET batch_status='REJECTED' WHERE id=$1`, [batchId]); return { status: 'REJECTED' }; }
    if ((await balance(c, orgId)) < b.valid_rows) throw E.quota();
    await startBatch(c, orgId, batchId, a.userId);
    return { status: 'QUEUED' };
  });
}

/**
 * Traitement d'une ligne par le worker — idempotent : une reprise ne crée ni doublon
 * ni second débit. Si le certificat est déjà ISSUED/REVOKED/REPLACED (reprise après
 * crash entre l'UPDATE ISSUED et l'UPDATE row DONE), la ligne est marquée DONE.
 */
export async function processBatchRow(p: { orgId: string; batchId: string; rowId: string; actor: string | null }, lastAttempt = true) {
  const { orgId, batchId, rowId } = p; const a: Actor = { userId: p.actor };
  const row = await tx({ orgId }, async (c) => {
    await c.query(`UPDATE issuance_batches SET batch_status='PROCESSING' WHERE id=$1 AND batch_status='QUEUED'`, [batchId]);
    return (await c.query(`SELECT * FROM issuance_batch_rows WHERE id=$1 FOR UPDATE`, [rowId])).rows[0];
  });
  if (!row || row.processing_status === 'DONE') return;

  let certId: string | null = row.certificate_id;
  try {
    if (!certId) {
      const n = row.normalized_data;
      const ids = await tx({ orgId }, async (c) => {
        let ben = n.email ? (await c.query(`SELECT id FROM beneficiaries WHERE organization_id=$1 AND email=$2`, [orgId, n.email])).rows[0] : undefined;
        if (!ben) ben = (await c.query(
          `INSERT INTO beneficiaries(organization_id, first_name, last_name, email, phone, external_reference) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [orgId, n.first_name, n.last_name, n.email ?? null, n.phone ?? null, n.external_reference ?? null])).rows[0];
        const t = (await c.query(`SELECT id FROM certificate_types WHERE code=$1 AND (organization_id IS NULL OR organization_id=$2) LIMIT 1`, [n.certificate_type_code, orgId])).rows[0];
        return `${ben.id}|${t.id}`;
      });
      const [beneficiaryId, certificateTypeId] = ids.split('|');
      certId = await createDraft(orgId, a, {
        beneficiaryId, certificateTypeId, title: n.title, description: n.description, issueDate: n.issue_date, startDate: n.start_date, endDate: n.end_date,
        gradeOrMention: n.grade_or_mention, signatoryName: n.signatory_name, signatoryTitle: n.signatory_title, internalReference: n.external_reference });
      await tx({ orgId }, (c) => c.query(`UPDATE issuance_batch_rows SET certificate_id=$2, processing_status='PROCESSING' WHERE id=$1`, [rowId, certId]));
    }
    const st = await tx({ orgId }, async (c) => (await c.query(`SELECT business_status FROM certificates WHERE id=$1`, [certId])).rows[0]?.business_status);
    if (st === 'DRAFT' || st === 'ISSUING') {
      if (st === 'ISSUING') { const { finalizeIssue } = await import('./issue.js'); await finalizeIssue(orgId, certId!, a); }
      else await issueCertificate(orgId, certId!, a);
    } else if (st !== 'ISSUED' && st !== 'REVOKED' && st !== 'REPLACED') {
      // PENDING_APPROVAL / REJECTED : ne devrait pas arriver ici (voir confirmBatch),
      // mais si c'est le cas, on refuse de marquer DONE.
      throw new (await import('../errors.js')).AppError(409, 'CERT_INVALID_STATE', `Statut de certificat inattendu : ${st}`);
    }
    await tx({ orgId }, (c) => c.query(`UPDATE issuance_batch_rows SET processing_status='DONE', processed_at=now(), processing_error=NULL WHERE id=$1`, [rowId]));
  } catch (e: any) {
    // Reprise idempotente : si le certificat est finalement émis, la ligne doit
    // être DONE (avec note d'erreur informative), pas FAILED — sinon un réessai
    // pourrait réémettre.
    const cur = certId
      ? await tx({ orgId }, async (c) => (await c.query(`SELECT business_status FROM certificates WHERE id=$1`, [certId])).rows[0]?.business_status).catch(() => undefined)
      : undefined;
    const alreadyDone = cur === 'ISSUED' || cur === 'REVOKED' || cur === 'REPLACED';
    const note = String(e.code ?? e.message).slice(0, 200);
    await tx({ orgId }, (c) => c.query(
      `UPDATE issuance_batch_rows SET processing_status=$3, processing_error=$2, processed_at=CASE WHEN $3='DONE' THEN now() ELSE processed_at END WHERE id=$1`,
      [rowId, note, alreadyDone ? 'DONE' : (lastAttempt ? 'FAILED' : 'PROCESSING')]));
    if (!alreadyDone) throw e;
  } finally { await refreshBatch(orgId, batchId); }
}
export async function refreshBatch(orgId: string, batchId: string) {
  await tx({ orgId }, async (c) => {
    const r = (await c.query(
      `SELECT count(*) FILTER (WHERE processing_status='PENDING' OR processing_status='PROCESSING')::int AS open,
              count(*) FILTER (WHERE processing_status='FAILED')::int AS failed
       FROM issuance_batch_rows WHERE batch_id=$1 AND validation_status='VALID'`, [batchId])).rows[0];
    if (r.open === 0) await c.query(
      `UPDATE issuance_batches SET batch_status=CASE WHEN $2>0 THEN 'COMPLETED_WITH_ERRORS' ELSE 'COMPLETED' END, completed_at=now()
       WHERE id=$1 AND batch_status IN ('QUEUED','PROCESSING')`, [batchId, r.failed]);
  });
}