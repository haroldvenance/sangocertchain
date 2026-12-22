import '@fastify/rate-limit';
import '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { tx } from '../db.js';
import { E } from '../errors.js';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { actorOf, can, orgOf, requirePerm } from '../auth.js';
import { getObject } from '../storage.js';
import { parse } from './auth.js';
import { randomUUID } from 'node:crypto';
import { checkPlacement, normalizeSource, placementSchema } from '../customdoc.js';
import { deleteObject, putObject } from '../storage.js';
import { approveBatch, confirmBatch, CSV_TEMPLATE, uploadBatch } from '../services/batches.js';
import { buildBatchReport, buildImportTemplate, IMPORT_TYPE_CODES, XLSX_MIME } from '../services/spreadsheet.js';
import { certificateTypeTemplatePdf, createDraft, issueCertificate, previewPdf, rejectCertificate, replaceCertificate, revokeCertificate, submitForApproval, requireValidatedOrg, quotaOk } from '../services/issue.js';

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format AAAA-MM-JJ attendu').refine((s) => {
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return false;
  return d.toISOString().slice(0, 10) === s;
}, 'Date invalide (round-trip ISO)');
const date = dateSchema;

const nz = (s: z.ZodTypeAny) => z.union([s, z.literal('').transform(() => undefined)]).optional();
const draftBase = z.object({
  beneficiaryId: z.string().uuid(), certificateTypeId: z.string().uuid(), title: z.string().trim().min(3).max(300), description: nz(z.string().max(2000)),
  issueDate: date, startDate: nz(date), endDate: nz(date), gradeOrMention: nz(z.string().max(120)),
  signatoryName: z.string().trim().min(2).max(160), signatoryTitle: z.string().trim().min(2).max(160), internalReference: nz(z.string().max(120)),
  domain: nz(z.string().max(200)),
  missions: nz(z.string().max(2000)),
  academicInstitution: nz(z.string().max(300)),
  academicMajor: nz(z.string().max(200)),
  duration: nz(z.string().max(100)),
  level: nz(z.string().max(100)),
  skills: nz(z.string().max(2000)),
  showStamp: z.boolean().optional(),
});
const datesOk = { fn: (d: { startDate?: string | null; endDate?: string | null }) => !d.startDate || !d.endDate || d.endDate >= d.startDate, msg: { message: 'La date de fin précède la date de début', path: ['endDate'] } };
const draftSchema = draftBase.refine(datesOk.fn, datesOk.msg);
const customBase = draftBase.extend({
  signatoryName: z.string().trim().max(160).optional().or(z.literal('').transform(() => undefined)),
  signatoryTitle: z.string().trim().max(160).optional().or(z.literal('').transform(() => undefined)),
  documentSource: z.literal('CUSTOM'),
});
const customDraftSchema = customBase.refine(datesOk.fn, datesOk.msg);

async function readCustomMultipart(req: any): Promise<{ fields: Record<string, string>; file: Buffer | undefined }> {
  const fields: Record<string, string> = {};
  let file: Buffer | undefined;
  for await (const part of req.parts({ limits: { fileSize: config.limits.customDocMaxBytes, files: 1, fields: 5, parts: 8 } })) {
    if (part.type === 'file') {
      const buf = await part.toBuffer();
      if (part.fieldname === 'document') file = buf;
    } else fields[part.fieldname] = String(part.value ?? '');
  }
  return { fields, file };
}
const jsonField = (raw: string | undefined, name: string) => {
  try { return JSON.parse(raw ?? ''); } catch { throw E.validation([{ field: name, message: 'JSON invalide.' }]); }
};

const idParam = (req: any) => (req.params as { id: string }).id;

export async function certRoutes(app: FastifyInstance) {
  app.get('/certificates', { preHandler: requirePerm('certificate.read') }, async (req) => {
    const q = parse(z.object({ q: z.string().trim().max(100).optional(), status: z.string().max(30).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) }), req.query);
    const orgId = orgOf(req); const like = q.q ? `%${q.q.replace(/[%_]/g, '')}%` : null;
    return tx({ orgId }, async (c) => {
      const from = `FROM certificates c JOIN beneficiaries b ON b.id=c.beneficiary_id JOIN certificate_types t ON t.id=c.certificate_type_id
        LEFT JOIN blockchain_anchors a ON a.certificate_id=c.id
        WHERE c.organization_id=$1 AND ($2::text IS NULL OR c.business_status=$2) AND ($3::text IS NULL OR c.public_id ILIKE $3 OR c.title ILIKE $3 OR b.first_name ILIKE $3 OR b.last_name ILIKE $3 OR c.internal_reference ILIKE $3)`;
      const total = (await c.query(`SELECT count(*)::int AS n ${from}`, [orgId, q.status ?? null, like])).rows[0].n;
      const items = (await c.query(`SELECT c.id, c.public_id, c.title, c.business_status, c.issue_date, c.issued_at, c.created_at, b.first_name, b.last_name, t.name AS type_name, a.anchor_status
        ${from} ORDER BY c.created_at DESC LIMIT $4 OFFSET $5`, [orgId, q.status ?? null, like, q.pageSize, (q.page - 1) * q.pageSize])).rows;
      return { total, page: q.page, items };
    });
  });

  app.post('/certificates', { preHandler: requirePerm('certificate.create') }, async (req, reply) => {
    const orgId = orgOf(req);
    if (req.isMultipart()) {
      const { fields, file } = await readCustomMultipart(req);
      if (!file) throw E.validation([{ field: 'document', message: 'Document requis.' }]);
      const d = parse(customDraftSchema, jsonField(fields.payload, 'payload'));
      const placement = parse(placementSchema, jsonField(fields.qrPlacement, 'qrPlacement'));
      const src = await normalizeSource(file);
      checkPlacement(placement, src.pages);
      const docId = randomUUID();
      const key = `${orgId}/certificates/${docId}/source.pdf`;
      await putObject(key, src.pdf, 'application/pdf');
      const { documentSource: _ds, ...rest } = d;
      let id: string;
      try {
        id = await createDraft(orgId, actorOf(req), { ...rest, signatoryName: rest.signatoryName ?? '', signatoryTitle: rest.signatoryTitle ?? '' }, {
          custom: { id: docId, key, name: 'document-source.pdf', mime: src.mime, placement } });
      } catch (error) {
        await deleteObject(key).catch(() => undefined);
        throw error;
      }
      return reply.code(201).send({ id });
    }
    const body = req.body as any;
    if (body?.documentSource === 'CUSTOM') throw E.validation([{ field: 'document', message: 'Un document propre doit être envoyé en multipart (document + qrPlacement).' }]);
    const { documentSource: _d, ...clean } = (body ?? {}) as Record<string, unknown>;
    const id = await createDraft(orgId, actorOf(req), parse(draftSchema, clean));
    return reply.code(201).send({ id });
  });

  app.get('/certificates/:id', { preHandler: requirePerm('certificate.read') }, async (req) => {
    const orgId = orgOf(req); const id = idParam(req);
    return tx({ orgId }, async (c) => {
      const r = (await c.query(
        `SELECT c.*, b.first_name, b.last_name, b.email AS beneficiary_email, t.name AS type_name, d.sha256_hash, d.file_size, a.anchor_status, a.transaction_hash, a.block_number,
                a.confirmation_count, a.confirmed_at, a.last_error_code, a.revoke_status, a.attempt_count, rp.public_id AS replaced_by_public_id, op.public_id AS replaces_public_id
         FROM certificates c JOIN beneficiaries b ON b.id=c.beneficiary_id JOIN certificate_types t ON t.id=c.certificate_type_id
         LEFT JOIN certificate_documents d ON d.certificate_id=c.id AND d.is_final LEFT JOIN blockchain_anchors a ON a.certificate_id=c.id
         LEFT JOIN certificates rp ON rp.id=c.replaced_by_certificate_id LEFT JOIN certificates op ON op.id=c.replaces_certificate_id
         WHERE c.id=$1 AND c.organization_id=$2`, [id, orgId])).rows[0];
      if (!r) throw E.certNotFound();
      const events = (await c.query(`SELECT e.event_type, e.previous_status, e.new_status, e.reason, e.created_at, u.email AS actor FROM certificate_events e LEFT JOIN users u ON u.id=e.actor_user_id WHERE e.certificate_id=$1 ORDER BY e.id`, [id])).rows;
      const { source_document_key: _k, ...pub } = r;
      return { ...pub, explorerUrl: r.transaction_hash && config.chain.explorerTxUrl ? config.chain.explorerTxUrl + r.transaction_hash : null, events };
    });
  });

  app.patch('/certificates/:id', { preHandler: requirePerm('certificate.create') }, async (req) => {
    const orgId = orgOf(req); const id = idParam(req);
    const { documentSource: _d, ...raw } = (req.body ?? {}) as Record<string, unknown>;
    await tx({ orgId }, async (c) => {
      const cur = (await c.query(`SELECT document_source FROM certificates WHERE id=$1 AND organization_id=$2 AND business_status='DRAFT' FOR UPDATE`, [id, orgId])).rows[0];
      if (!cur) throw E.invalidState('Seul un brouillon est modifiable.');
      const b = cur.document_source === 'CUSTOM' ? parse(customDraftSchema, { ...raw, documentSource: 'CUSTOM' }) : parse(draftSchema, raw) as any;
      await c.query(`UPDATE certificates SET beneficiary_id=$3, certificate_type_id=$4, title=$5, description=$6, issue_date=$7, start_date=$8, end_date=$9, grade_or_mention=$10,
        signatory_name=$11, signatory_title=$12, internal_reference=$13, domain=$14, missions=$15, academic_institution=$16, academic_major=$17, duration=$18, level=$19, skills=$20, show_stamp=$21, updated_at=now() WHERE id=$1 AND organization_id=$2`,
        [id, orgId, b.beneficiaryId, b.certificateTypeId, b.title, b.description ?? null, b.issueDate, b.startDate ?? null, b.endDate ?? null, b.gradeOrMention ?? null, 
         b.signatoryName ?? '', b.signatoryTitle ?? '', b.internalReference ?? null, b.domain ?? null, b.missions ?? null, b.academicInstitution ?? null, b.academicMajor ?? null, b.duration ?? null, b.level ?? null, b.skills ?? null, b.showStamp ?? true]);
      await audit(c, { actor: req.auth!.userId, orgId, action: 'certificate.update', resourceType: 'certificate', resourceId: id, ip: req.ip });
    });
    return { ok: true };
  });
  app.delete('/certificates/:id', { preHandler: requirePerm('certificate.create') }, async (req) => {
    const orgId = orgOf(req); const id = idParam(req);
    await tx({ orgId }, async (c) => {
      const r = await c.query(`UPDATE certificates SET business_status='REJECTED', rejection_reason='Brouillon abandonné', updated_at=now() WHERE id=$1 AND organization_id=$2 AND business_status='DRAFT' RETURNING id`, [id, orgId]);
      if (!r.rowCount) throw E.invalidState('Seul un brouillon peut être abandonné.');
      await audit(c, { actor: req.auth!.userId, orgId, action: 'certificate.discard', resourceType: 'certificate', resourceId: id, ip: req.ip });
    });
    return { ok: true };
  });

  app.get('/certificates/:id/preview', { preHandler: requirePerm('certificate.read') }, async (req, reply) => {
    const pdf = await previewPdf(orgOf(req), idParam(req));
    return reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff')
      .header('content-type', 'application/pdf').header('content-disposition', 'inline; filename="apercu.pdf"').send(pdf);
  });

  app.post('/certificates/:id/submit', { preHandler: requirePerm('certificate.create') }, async (req) => {
    await submitForApproval(orgOf(req), idParam(req), actorOf(req)); return { status: 'PENDING_APPROVAL' };
  });

  app.post('/certificates/:id/issue', { preHandler: requirePerm('certificate.issue', 'certificate.approve') }, async (req, reply) => {
    const orgId = orgOf(req); const id = idParam(req);
    const st = await tx({ orgId }, async (c) => ({ org: await requireValidatedOrg(c, orgId), cert: (await c.query(`SELECT business_status FROM certificates WHERE id=$1 AND organization_id=$2`, [id, orgId])).rows[0] }));
    if (!st.cert) throw E.certNotFound();
    const approver = can(req, 'certificate.approve');
    if (st.cert.business_status === 'PENDING_APPROVAL' && !approver) throw E.forbidden('Seul un approbateur peut émettre une demande en attente.');
    if (st.org.require_approval && st.cert.business_status === 'DRAFT' && !approver) { await submitForApproval(orgId, id, actorOf(req)); return reply.code(202).send({ status: 'PENDING_APPROVAL' }); }
    if (!can(req, 'certificate.issue') && st.cert.business_status === 'DRAFT') throw E.forbidden();
    const r = await issueCertificate(orgId, id, actorOf(req));
    return { status: 'ISSUED', publicId: r.publicId };
  });
  app.post('/certificates/:id/reject', { preHandler: requirePerm('certificate.approve') }, async (req) => {
    const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(500) }), req.body);
    await rejectCertificate(orgOf(req), idParam(req), actorOf(req), reason); return { status: 'REJECTED' };
  });
  app.post('/certificates/:id/revoke', { preHandler: requirePerm('certificate.revoke') }, async (req) => {
    const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(500) }), req.body);
    await revokeCertificate(orgOf(req), idParam(req), actorOf(req), reason); return { status: 'REVOKED' };
  });
  app.post('/certificates/:id/replace', { preHandler: requirePerm('certificate.replace') }, async (req, reply) => {
    const o = parse(z.object({ title: z.string().trim().min(3).max(300).optional(), description: nz(z.string().max(2000)), issueDate: date.optional(), startDate: nz(date), endDate: nz(date),
      gradeOrMention: nz(z.string().max(120)), signatoryName: z.string().trim().min(2).optional(), signatoryTitle: z.string().trim().min(2).optional(), reason: z.string().trim().min(5).max(500) }), req.body);
    const { reason, ...overrides } = o; const orgId = orgOf(req);
    const newId = await replaceCertificate(orgId, idParam(req), actorOf(req), overrides as any);
    const needsApproval = await tx({ orgId }, async (c) => (await c.query(`SELECT require_approval FROM organizations WHERE id=$1`, [orgId])).rows[0].require_approval);
    if (needsApproval && !can(req, 'certificate.approve')) { await submitForApproval(orgId, newId, actorOf(req)); return reply.code(202).send({ id: newId, status: 'PENDING_APPROVAL' }); }
    if (!can(req, 'certificate.issue')) throw E.forbidden();
    const r = await issueCertificate(orgId, newId, actorOf(req));
    await tx({ orgId }, (c) => audit(c, { actor: req.auth!.userId, orgId, action: 'certificate.replace', resourceType: 'certificate', resourceId: idParam(req), metadata: { reason, newId } }));
    return { id: newId, publicId: r.publicId };
  });

  app.get('/certificates/:id/document', { preHandler: requirePerm('certificate.read') }, async (req, reply) => {
    const orgId = orgOf(req); const id = idParam(req);
    const d = await tx({ orgId }, async (c) => {
      const r = (await c.query(`SELECT storage_key, file_name FROM certificate_documents WHERE certificate_id=$1 AND organization_id=$2 AND is_final`, [id, orgId])).rows[0];
      if (r) await audit(c, { actor: req.auth!.userId, orgId, action: 'certificate.download', resourceType: 'certificate', resourceId: id, ip: req.ip });
      return r;
    });
    if (!d) throw E.notFound('Document');
    const filename = String(d.file_name).replace(/["\\\r\n]/g, '_');
    return reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff')
      .header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${filename}"`).send(await getObject(d.storage_key));
  });

  app.get('/batches/template.csv', { preHandler: requirePerm('csv.import') }, async (_req, reply) =>
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', 'attachment; filename="modele-import.csv"').send('\uFEFF' + CSV_TEMPLATE));
  app.get('/certificate-types/:id/template.pdf', { preHandler: requirePerm('certificate.create'), config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const pdf = await certificateTypeTemplatePdf(orgOf(req), idParam(req));
    const type = String(idParam(req)).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40);
    return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="gabarit-${type}.pdf"`).send(pdf);
  });
  app.get('/import-templates/beneficiaries.xlsx', { preHandler: requirePerm('csv.import') }, async (req, reply) => {
    const orgId = orgOf(req);
    const { types, orgName } = await tx({ orgId }, async (c) => ({
      types: (await c.query(`SELECT code, name FROM certificate_types WHERE is_active AND (organization_id IS NULL OR organization_id=$1) ORDER BY organization_id NULLS FIRST, name`, [orgId])).rows as { code: string; name: string }[],
      orgName: (await c.query(`SELECT COALESCE(trade_name, legal_name) AS n FROM organizations WHERE id=$1`, [orgId])).rows[0]?.n as string,
    }));
    return reply.header('content-type', XLSX_MIME).header('content-disposition', 'attachment; filename="gabarit-import-sangocertchain.xlsx"').send(await buildImportTemplate({ orgName, types }));
  });
  app.get('/import-templates/:typeCode.xlsx', { preHandler: requirePerm('csv.import') }, async (req, reply) => {
    const orgId = orgOf(req); const typeCode = String((req.params as any).typeCode).toUpperCase();
    if (!IMPORT_TYPE_CODES.includes(typeCode)) throw E.notFound('Type de certificat');
    const data = await tx({ orgId }, async (c) => ({
      types: (await c.query(`SELECT code, name FROM certificate_types WHERE is_active AND (organization_id IS NULL OR organization_id=$1) AND code=$2`, [orgId, typeCode])).rows as { code: string; name: string }[],
      orgName: (await c.query(`SELECT COALESCE(trade_name, legal_name) AS n FROM organizations WHERE id=$1`, [orgId])).rows[0]?.n as string,
    }));
    if (!data.types.length) throw E.notFound('Type de certificat');
    const name = typeCode.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    return reply.header('content-type', XLSX_MIME).header('content-disposition', `attachment; filename="gabarit-${name}.xlsx"`)
      .send(await buildImportTemplate({ ...data, typeCode }));
  });
  app.post('/batches', { preHandler: requirePerm('csv.import') }, async (req, reply) => {
    const query = parse(z.object({ certificateTypeCode: z.enum(['STAGE_ACAD', 'STAGE_PRO', 'FORMATION']).optional() }), req.query);
    const f = await req.file({ limits: { fileSize: config.limits.xlsxMaxBytes } });
    if (!f) throw E.validation(undefined, 'Fichier requis (gabarit Excel .xlsx).');
    if (/\.(xlsm|xlsb|xltx|xltm)$/i.test(f.filename)) throw E.validation(undefined, 'Les fichiers avec macros ou modèles ne sont pas acceptés : enregistrez au format Excel (.xlsx).');
    if (!/\.(xlsx|xls|csv)$/i.test(f.filename)) throw E.validation(undefined, 'Le fichier doit être un classeur Excel (.xlsx).');
    const buf = await f.toBuffer(); if (f.file.truncated) throw E.validation(undefined, 'Fichier trop volumineux.');
    return reply.code(201).send(await uploadBatch(orgOf(req), actorOf(req), buf, f.filename, query.certificateTypeCode));
  });
  app.get('/batches', { preHandler: requirePerm('csv.import', 'certificate.approve') }, async (req) => {
    const orgId = orgOf(req);
    return tx({ orgId }, async (c) => (await c.query(`SELECT id, original_filename, total_rows, valid_rows, invalid_rows, duplicate_rows, batch_status, created_at, completed_at FROM issuance_batches WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 50`, [orgId])).rows);
  });
  app.get('/batches/:id', { preHandler: requirePerm('csv.import', 'certificate.approve') }, async (req) => {
    const orgId = orgOf(req); const id = idParam(req);
    return tx({ orgId }, async (c) => {
      const b = (await c.query(`SELECT * FROM issuance_batches WHERE id=$1 AND organization_id=$2`, [id, orgId])).rows[0]; if (!b) throw E.notFound('Lot');
      const rows = (await c.query(`SELECT row_number, normalized_data, raw_data, validation_status, error_details, processing_status, processing_error, certificate_id FROM issuance_batch_rows WHERE batch_id=$1 ORDER BY row_number LIMIT 600`, [id])).rows;
      return { ...b, rows, creditsAvailable: (await c.query(`SELECT COALESCE(SUM(quantity),0)::int AS b FROM credit_ledger WHERE organization_id=$1`, [orgId])).rows[0].b };
    });
  });
  app.post('/batches/:id/confirm', { preHandler: requirePerm('csv.import') }, async (req) => confirmBatch(orgOf(req), idParam(req), actorOf(req), can(req, 'certificate.approve')));
  app.post('/batches/:id/approve', { preHandler: requirePerm('certificate.approve') }, async (req) => {
    const { approve } = parse(z.object({ approve: z.boolean() }), req.body); return approveBatch(orgOf(req), idParam(req), actorOf(req), approve);
  });
  app.get('/batches/:id/report.csv', { preHandler: requirePerm('csv.import', 'certificate.approve') }, async (req, reply) => {
    const orgId = orgOf(req); const id = idParam(req);
    const rows = await tx({ orgId }, async (c) => (await c.query(`SELECT r.row_number, r.validation_status, r.processing_status, r.error_details, r.processing_error, c.public_id FROM issuance_batch_rows r LEFT JOIN certificates c ON c.id=r.certificate_id WHERE r.batch_id=$1 AND r.organization_id=$2 ORDER BY r.row_number`, [id, orgId])).rows);
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = ['ligne,validation,traitement,identifiant_public,erreurs', ...rows.map((r) => [r.row_number, r.validation_status, r.processing_status, r.public_id ?? '', (r.error_details as any[]).map((e) => e.message).concat(r.processing_error ?? []).join(' | ')].map(esc).join(','))].join('\n');
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', 'attachment; filename="rapport-lot.csv"').send('\uFEFF' + csv);
  });
  app.get('/batches/:id/report.xlsx', { preHandler: requirePerm('csv.import', 'certificate.approve') }, async (req, reply) => {
    const orgId = orgOf(req); const id = idParam(req);
    const { rows, orgName } = await tx({ orgId }, async (c) => {
      if (!(await c.query(`SELECT 1 FROM issuance_batches WHERE id=$1 AND organization_id=$2`, [id, orgId])).rowCount) throw E.notFound('Lot');
      return {
        rows: (await c.query(`SELECT r.row_number, r.raw_data, r.normalized_data, r.validation_status, r.error_details, r.processing_status, r.processing_error, c.public_id FROM issuance_batch_rows r LEFT JOIN certificates c ON c.id=r.certificate_id WHERE r.batch_id=$1 AND r.organization_id=$2 ORDER BY r.row_number`, [id, orgId])).rows,
        orgName: (await c.query(`SELECT COALESCE(trade_name, legal_name) AS n FROM organizations WHERE id=$1`, [orgId])).rows[0]?.n as string,
      };
    });
    return reply.header('content-type', XLSX_MIME).header('content-disposition', 'attachment; filename="rapport-import.xlsx"').send(await buildBatchReport(rows, orgName));
  });
  app.get('/credits/check', { preHandler: requirePerm('certificate.issue', 'csv.import') }, async (req) => {
    const n = parse(z.object({ needed: z.coerce.number().int().min(1).default(1) }), req.query).needed; return { sufficient: await quotaOk(orgOf(req), n) };
  });
}
