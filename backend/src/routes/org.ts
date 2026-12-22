import '@fastify/rate-limit';
import '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sys, tx } from '../db.js';
import { E, AppError } from '../errors.js';
import { audit } from '../audit.js';
import { enqueue } from '../jobs.js';
import { config } from '../config.js';
import { actorOf, orgOf, requirePerm, authenticate, SENSITIVE_PERMS } from '../auth.js';
import { randomUUID } from 'node:crypto';
import { randomToken, sha256Hex } from '../crypto.js';
import { putObject, getObject, deleteObject } from '../storage.js';
import { balance } from '../services/ledger.js';
import { parse } from './auth.js';
import { checkIdentity, createBeneficiary, inviteBeneficiary, linkPerson, requestReview } from '../services/identity.js';
import { isValidBirthDate } from '../identity.js';

const roleEnum = z.enum(['ORG_ADMIN', 'MANAGER', 'ISSUER', 'APPROVER', 'INTERNAL_VERIFIER', 'ACCOUNTANT', 'READER']);
const benSchema = z.object({
  firstName: z.string().trim().min(1).max(120), lastName: z.string().trim().min(1).max(120),
  email: z.string().email().optional().or(z.literal('').transform(() => undefined)),
  phone: z.string().trim().max(30).optional().or(z.literal('').transform(() => undefined)),
  externalReference: z.string().trim().max(120).optional().or(z.literal('').transform(() => undefined)),
});

// Date de naissance OPTIONNELLE (pour création bénéficiaire)
const birthDate = z
  .string()
  .optional()
  .nullable()
  .transform((v) => v || undefined)
  .refine((v) => v === undefined || isValidBirthDate(v), 'Date de naissance invalide (AAAA-MM-JJ, entre 1900 et aujourd’hui).');

// Date de naissance OBLIGATOIRE (pour demande de vérification d'identité)
const requiredBirthDate = z.string().refine(isValidBirthDate, 'Date de naissance invalide (AAAA-MM-JJ, entre 1900 et aujourd’hui).');

// Création : la date de naissance est OPTIONNELLE.
const benCreateSchema = benSchema.extend({ birthDate, homonymConfirmed: z.boolean().optional() });
const identityQuery = z.object({ firstName: z.string().trim().min(1).max(120), lastName: z.string().trim().min(1).max(120), birthDate });

export async function orgRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------ organisme
  app.get('/organization', { preHandler: authenticate() }, async (req) => {
    if (!req.auth!.active) throw E.forbidden('Aucun organisme actif.');
    const orgId = orgOf(req);
    return tx({ orgId }, async (c) => {
      const o = (await c.query(`SELECT id, legal_name, trade_name, organization_type, country_code, city, address, phone, email, website, registration_number,
        representative_name, status, status_reason, require_approval, disclose_beneficiary_name, brand_color, rccm, niu, bp, contact, logo_url, created_at, validated_at FROM organizations WHERE id=$1`, [orgId])).rows[0];
      const docs = (await c.query(`SELECT id, document_type, original_filename, review_status, review_comment, uploaded_at FROM organization_documents WHERE organization_id=$1 ORDER BY uploaded_at DESC`, [orgId])).rows;
      return { ...o, documents: docs };
    });
  });
  
  app.patch('/organization', { preHandler: requirePerm('organization.manage') }, async (req) => {
    const b = parse(z.object({ 
      tradeName: z.string().max(200).optional(), 
      phone: z.string().max(30).optional(), 
      website: z.string().max(200).optional(), 
      address: z.string().max(300).optional(),
      city: z.string().max(120).optional(), 
      requireApproval: z.boolean().optional(), 
      discloseBeneficiaryName: z.boolean().optional(),
      brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      rccm: z.string().max(100).optional(),
      niu: z.string().max(100).optional(),
      bp: z.string().max(100).optional(),
      contact: z.string().max(100).optional(),
    }), req.body);
    const orgId = orgOf(req);
    await tx({ orgId }, async (c) => {
      await c.query(`UPDATE organizations SET 
        trade_name=COALESCE($2,trade_name), phone=COALESCE($3,phone), website=COALESCE($4,website), address=COALESCE($5,address), city=COALESCE($6,city),
        require_approval=COALESCE($7,require_approval), disclose_beneficiary_name=COALESCE($8,disclose_beneficiary_name), brand_color=COALESCE($9,brand_color), 
        rccm=COALESCE($10,rccm), niu=COALESCE($11,niu), bp=COALESCE($12,bp), contact=COALESCE($13,contact),
        updated_at=now() WHERE id=$1`,
        [orgId, b.tradeName, b.phone, b.website, b.address, b.city, b.requireApproval, b.discloseBeneficiaryName, b.brandColor, b.rccm, b.niu, b.bp, b.contact]);
      await audit(c, { actor: req.auth!.userId, orgId, action: 'organization.update', resourceType: 'organization', resourceId: orgId, ip: req.ip, metadata: b });
    });
    return { ok: true };
  });

  // NOUVELLE ROUTE : Upload du logo
  app.post('/organization/logo', { preHandler: requirePerm('organization.manage') }, async (req, reply) => {
    const f = await req.file({ limits: { fileSize: 2 * 1024 * 1024 } }); // 2 MB max
    if (!f) throw E.validation(undefined, 'Fichier requis.');
    if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(f.mimetype)) throw E.validation(undefined, 'Formats acceptés : PNG, JPEG, SVG.');
    const buf = await f.toBuffer();
    if (f.file.truncated) throw E.validation(undefined, 'Fichier trop volumineux.');
    const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const isPng = buf.length >= 8 && buf.subarray(0, 8).equals(pngSignature);
    const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const svg = f.mimetype === 'image/svg+xml' ? buf.toString('utf8') : '';
    const isSafeSvg = f.mimetype === 'image/svg+xml' &&
      /^\s*(?:<\?xml\b[^?]*\?>\s*)?<svg\b[\s\S]*<\/svg>\s*$/i.test(svg) &&
      !/<(?:script|foreignObject|iframe|object|embed)\b|<!DOCTYPE|<!ENTITY|\bon[a-z][\w:-]*\s*=|(?:xlink:)?href\s*=|url\s*\(|@import|javascript\s*:/i.test(svg);
    if ((f.mimetype === 'image/png' && !isPng) || (f.mimetype === 'image/jpeg' && !isJpeg) || (f.mimetype === 'image/svg+xml' && !isSafeSvg)) {
      throw E.validation([{ field: 'logo', message: 'Le contenu du logo ne correspond pas à une image acceptée.' }]);
    }
    const orgId = orgOf(req); 
    const ext = f.mimetype === 'image/png' ? 'png' : f.mimetype === 'image/jpeg' ? 'jpg' : 'svg';
    const key = `${orgId}/logo-${Date.now()}.${ext}`;
    
    await putObject(key, buf, f.mimetype);
    // ✅ L'URL pointe maintenant vers la route publique définie dans public.ts
    const logoUrl = `${config.publicBaseUrl}/api/public/storage/${key}`; 
    
    try {
      await tx({ orgId }, async (c) => {
        await c.query(`UPDATE organizations SET logo_url=$2, updated_at=now() WHERE id=$1`, [orgId, logoUrl]);
        await audit(c, { actor: req.auth!.userId, orgId, action: 'organization.logo_update', ip: req.ip });
      });
    } catch (error) {
      await deleteObject(key).catch(() => undefined);
      throw error;
    }
    return reply.code(201).send({ ok: true, logoUrl });
  });

  app.post('/organization/documents', { preHandler: requirePerm('organization.manage') }, async (req, reply) => {
    const f = await req.file({ limits: { fileSize: config.limits.docMaxBytes } });
    if (!f) throw E.validation(undefined, 'Fichier requis.');
    const type = String((f.fields.documentType as any)?.value ?? 'AUTRE').slice(0, 50);
    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(f.mimetype)) throw E.validation(undefined, 'Formats acceptés : PDF, PNG, JPEG.');
    const buf = await f.toBuffer(); if (f.file.truncated) throw E.validation(undefined, 'Fichier trop volumineux.');
    const isPdf = buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
    const isPng = buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if ((f.mimetype === 'application/pdf' && !isPdf) || (f.mimetype === 'image/png' && !isPng) || (f.mimetype === 'image/jpeg' && !isJpeg)) {
      throw E.validation(undefined, 'Contenu du fichier non reconnu.');
    }
    const orgId = orgOf(req); const key = `${orgId}/org-docs/${randomToken(12)}`;
    await putObject(key, buf, f.mimetype);
    try {
      await tx({ orgId }, async (c) => {
        await c.query(`INSERT INTO organization_documents(organization_id, document_type, storage_key, original_filename, mime_type, file_size, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [orgId, type, key, f.filename.replace(/[\r\n"\\]/g, '_').slice(0, 200), f.mimetype, buf.length, req.auth!.userId]);
        await audit(c, { actor: req.auth!.userId, orgId, action: 'organization.document_upload', ip: req.ip });
      });
    } catch (error) {
      await deleteObject(key).catch(() => undefined);
      throw error;
    }
    return reply.code(201).send({ ok: true });
  });

  // ------------------------------------------------------------ membres
  app.get('/members', { preHandler: requirePerm('organization.manage_users') }, async (req) => {
    const orgId = orgOf(req);
    return tx({ orgId }, async (c) => ({
      members: (await c.query(`SELECT m.id, m.role_code, m.status, u.email, u.first_name, u.last_name, u.mfa_enabled, u.last_login_at
        FROM organization_memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1 ORDER BY u.last_name`, [orgId])).rows,
      invitations: (await c.query(`SELECT id, email, role_code, expires_at, created_at FROM invitations WHERE organization_id=$1 AND accepted_at IS NULL AND expires_at>now() ORDER BY created_at DESC`, [orgId])).rows,
    }));
  });
  app.post('/members/invite', { preHandler: requirePerm('organization.manage_users') }, async (req, reply) => {
    const b = parse(z.object({ email: z.string().email(), role: roleEnum }), req.body);
    const orgId = orgOf(req); const token = randomToken(32);
    await tx({ orgId }, async (c) => {
      await c.query(`INSERT INTO invitations(organization_id, email, role_code, token_hash, invited_by, expires_at) VALUES ($1,$2,$3,$4,$5, now()+interval '7 days')`, [orgId, b.email, b.role, sha256Hex(token), req.auth!.userId]);
      await enqueue(c, 'NOTIFY_EMAIL', { orgId, to: b.email, template: 'invitation', data: { org: req.auth!.active!.orgName, token } });
      await audit(c, { actor: req.auth!.userId, orgId, action: 'member.invite', ip: req.ip, metadata: { email: b.email, role: b.role } });
    });
    return reply.code(201).send({ ok: true });
  });
  app.patch('/members/:id', { preHandler: requirePerm('organization.manage_users') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ role: roleEnum.optional(), status: z.enum(['ACTIVE', 'DISABLED']).optional() }), req.body);
    const orgId = orgOf(req);
    await tx({ orgId }, async (c) => {
      const m = (await c.query(`SELECT * FROM organization_memberships WHERE id=$1 AND organization_id=$2 FOR UPDATE`, [id, orgId])).rows[0];
      if (!m) throw E.notFound('Membre');
      const nextRole = b.role ?? m.role_code, nextStatus = b.status ?? m.status;
      if (m.user_id === req.auth!.userId && (nextRole !== 'ORG_ADMIN' || nextStatus !== 'ACTIVE')) throw E.conflict('Vous ne pouvez pas retirer vos propres droits d’administration.');
      if (m.role_code === 'ORG_ADMIN' && (nextRole !== 'ORG_ADMIN' || nextStatus !== 'ACTIVE')) {
        const n = (await c.query(`SELECT count(*)::int AS n FROM organization_memberships WHERE organization_id=$1 AND role_code='ORG_ADMIN' AND status='ACTIVE' AND id<>$2`, [orgId, id])).rows[0].n;
        if (n < 1) throw E.conflict('L’organisme doit conserver au moins un administrateur actif.');
      }
      await c.query(`UPDATE organization_memberships SET role_code=$2, status=$3 WHERE id=$1`, [id, nextRole, nextStatus]);
      if (nextStatus === 'DISABLED') await c.query(`UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [m.user_id]);
      await audit(c, { actor: req.auth!.userId, orgId, action: 'member.update', resourceType: 'membership', resourceId: id, ip: req.ip, metadata: b });
    });
    return { ok: true };
  });

  // ------------------------------------------------------------ bénéficiaires
  app.get('/beneficiaries', { preHandler: requirePerm('beneficiary.read') }, async (req) => {
    const q = parse(z.object({ q: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) }), req.query);
    const orgId = orgOf(req); const like = q.q ? `%${q.q.replace(/[%_]/g, '')}%` : null;
    return sys(async (c) => {
      const where = `b.organization_id=$1 AND ($2::text IS NULL OR b.first_name ILIKE $2 OR b.last_name ILIKE $2 OR b.email::text ILIKE $2 OR b.external_reference ILIKE $2 OR p.identifier ILIKE $2)`;
      const from = `FROM beneficiaries b JOIN persons p ON p.id=b.person_id LEFT JOIN person_accounts pa ON pa.person_id=p.id`;
      const total = (await c.query(`SELECT count(*)::int AS n ${from} WHERE ${where}`, [orgId, like])).rows[0].n;
      const rows = (await c.query(`SELECT b.*, p.identifier, p.birth_date::text AS birth_date, COALESCE(pa.status,'NONE') AS account_status,
          (SELECT count(*)::int FROM certificates c WHERE c.beneficiary_id=b.id AND c.business_status='ISSUED') AS issued_count
        ${from} WHERE ${where} ORDER BY b.last_name, b.first_name LIMIT $3 OFFSET $4`,
        [orgId, like, q.pageSize, (q.page - 1) * q.pageSize])).rows;
      return { total, page: q.page, items: rows };
    });
  });

  app.get('/identities/check', { preHandler: requirePerm('beneficiary.manage'), config: { rateLimit: { max: config.limits.identityCheckPerMinute, timeWindow: '1 minute' } } }, async (req) => {
    const q = parse(identityQuery, req.query);
    return checkIdentity({ orgId: orgOf(req), userId: req.auth!.userId, ip: req.ip }, q.firstName, q.lastName, q.birthDate);
  });
  app.post('/beneficiaries/link', { preHandler: requirePerm('beneficiary.manage') }, async (req, reply) => {
    const b = parse(z.object({ matchToken: z.string().min(10).max(600) }), req.body);
    return reply.code(201).send(await linkPerson({ orgId: orgOf(req), userId: req.auth!.userId, ip: req.ip }, b.matchToken));
  });
  app.post('/identity-reviews', { preHandler: requirePerm('beneficiary.manage') }, async (req, reply) => {
    const b = parse(z.object({ matchToken: z.string().min(10).max(600), firstName: z.string().trim().min(1).max(120), lastName: z.string().trim().min(1).max(120), birthDate: requiredBirthDate }), req.body);
    return reply.code(201).send(await requestReview({ orgId: orgOf(req), userId: req.auth!.userId, ip: req.ip }, b));
  });
  app.post('/beneficiaries', { preHandler: requirePerm('beneficiary.manage') }, async (req, reply) => {
    const b = parse(benCreateSchema, req.body);
    const r = await createBeneficiary({ orgId: orgOf(req), userId: req.auth!.userId, ip: req.ip }, b);
    return reply.code(201).send(r);
  });
  app.patch('/beneficiaries/:id', { preHandler: requirePerm('beneficiary.manage') }, async (req) => {
    const { id } = req.params as { id: string }; const b = parse(benSchema.partial().extend({ birthDate }), req.body); const orgId = orgOf(req);
    await sys(async (c) => {
      const cur = (await c.query(`SELECT b.first_name, b.last_name, b.person_id, p.birth_date::text AS birth_date, p.identity_key
        FROM beneficiaries b JOIN persons p ON p.id=b.person_id WHERE b.id=$1 AND b.organization_id=$2 FOR UPDATE OF b`, [id, orgId])).rows[0];
      if (!cur) throw E.notFound('Bénéficiaire');
      if (b.firstName !== undefined || b.lastName !== undefined) {
        const k = (await c.query(`SELECT identity_key($1,$2) AS k`, [b.firstName ?? cur.first_name, b.lastName ?? cur.last_name])).rows[0].k;
        if (k !== cur.identity_key) throw new AppError(409, 'IDENTITY_LOCKED', 'Le nom identifie la personne sur toute la plateforme : il ne peut pas être modifié ici. Demandez une vérification d’identité.');
      }
      if (b.birthDate !== undefined && b.birthDate !== cur.birth_date) {
        if (cur.birth_date) throw new AppError(409, 'IDENTITY_LOCKED', 'La date de naissance est déjà enregistrée et ne peut pas être modifiée.');
        try { await c.query(`UPDATE persons SET birth_date=$2, updated_at=now() WHERE id=$1`, [cur.person_id, b.birthDate]); }
        catch (e: any) { if (e?.code === '23505') throw new AppError(409, 'BENEFICIARY_DUPLICATE', 'Une fiche identique (même nom et même date de naissance) existe déjà.'); throw e; }
      }
      await c.query(`UPDATE beneficiaries SET first_name=COALESCE($3,first_name), last_name=COALESCE($4,last_name), email=COALESCE($5,email), phone=COALESCE($6,phone),
        external_reference=COALESCE($7,external_reference), updated_at=now() WHERE id=$1 AND organization_id=$2`, [id, orgId, b.firstName, b.lastName, b.email, b.phone, b.externalReference]);
      await audit(c, { actor: req.auth!.userId, orgId, action: 'beneficiary.update', resourceType: 'beneficiary', resourceId: id, ip: req.ip });
    });
    return { ok: true };
  });
  app.post('/beneficiaries/:id/account', { preHandler: requirePerm('beneficiary.manage') }, async (req) => {
    const { id } = req.params as { id: string };
    return inviteBeneficiary({ orgId: orgOf(req), userId: req.auth!.userId, ip: req.ip }, id, req.auth!.active!.orgName);
  });
  app.post('/beneficiaries/:id/portal-link', { preHandler: requirePerm('beneficiary.manage') }, async (req) => {
    const { id } = req.params as { id: string }; const orgId = orgOf(req); const token = randomToken(32);
    const exp = new Date(Date.now() + config.limits.portalLinkDays * 86400_000);
    const ben = await tx({ orgId }, async (c) => {
      const b = (await c.query(`SELECT email FROM beneficiaries WHERE id=$1 AND organization_id=$2`, [id, orgId])).rows[0];
      if (!b) throw E.notFound('Bénéficiaire');
      await c.query(`INSERT INTO portal_links(organization_id, beneficiary_id, token_hash, expires_at, created_by) VALUES ($1,$2,$3,$4,$5)`, [orgId, id, sha256Hex(token), exp, req.auth!.userId]);
      if (b.email) await enqueue(c, 'NOTIFY_EMAIL', { orgId, to: b.email, template: 'portal_link', data: { org: req.auth!.active!.orgName, token, expires: exp.toLocaleDateString('fr-FR') } });
      await audit(c, { actor: req.auth!.userId, orgId, action: 'beneficiary.portal_link', resourceType: 'beneficiary', resourceId: id, ip: req.ip });
      return b;
    });
    return { url: `${config.publicBaseUrl}/mes-certificats/${token}`, expiresAt: exp, emailed: !!ben.email };
  });
  app.delete('/beneficiaries/:id/portal-links', { preHandler: requirePerm('beneficiary.manage') }, async (req) => {
    const { id } = req.params as { id: string }; const orgId = orgOf(req);
    await tx({ orgId }, (c) => c.query(`UPDATE portal_links SET revoked_at=now() WHERE beneficiary_id=$1 AND organization_id=$2 AND revoked_at IS NULL`, [id, orgId]));
    return { ok: true };
  });

  // ------------------------------------------------------------ types, modèles
  app.get('/certificate-types', { preHandler: authenticate() }, async (req) => {
    const orgId = orgOf(req);
    return tx({ orgId }, async (c) => (await c.query(`SELECT id, name, code, description, organization_id IS NULL AS is_global FROM certificate_types WHERE is_active ORDER BY name`)).rows);
  });
  app.post('/certificate-types', { preHandler: requirePerm('template.manage') }, async (req, reply) => {
    const b = parse(z.object({ name: z.string().trim().min(3).max(120), code: z.string().regex(/^[A-Z0-9_]{3,40}$/), description: z.string().max(500).optional() }), req.body);
    const orgId = orgOf(req);
    const id = await tx({ orgId }, async (c) => {
      const r = await c.query(`INSERT INTO certificate_types(organization_id, name, code, description) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, [orgId, b.name, b.code, b.description ?? null]);
      if (!r.rowCount) throw E.conflict('Ce code existe déjà.');
      const t = r.rows[0].id;
      await c.query(`INSERT INTO certificate_templates(organization_id, certificate_type_id, name, status, published_at, template_definition, created_by)
        VALUES ($1,$2,$3,'PUBLISHED', now(), '{"headline":"CERTIFICAT","footer":"Authenticité vérifiable en ligne via le QR code."}', $4)`, [orgId, t, `Modèle — ${b.name}`, req.auth!.userId]);
      await audit(c, { actor: req.auth!.userId, orgId, action: 'type.create', resourceType: 'certificate_type', resourceId: t, ip: req.ip });
      return t;
    });
    return reply.code(201).send({ id });
  });

  // ------------------------------------------------------------ tableau de bord, journal, facturation
  app.get('/dashboard', { preHandler: authenticate() }, async (req) => {
    if (!req.auth!.active) throw E.forbidden('Aucun organisme actif.');
    const orgId = orgOf(req); const perms = req.auth!.active!.permissions;
    return tx({ orgId }, async (c) => {
      const byStatus = (await c.query(`SELECT business_status AS status, count(*)::int AS n FROM certificates WHERE organization_id=$1 GROUP BY 1`, [orgId])).rows;
      const anchors = (await c.query(`SELECT anchor_status AS status, count(*)::int AS n FROM blockchain_anchors WHERE organization_id=$1 GROUP BY 1`, [orgId])).rows;
      const trend = (await c.query(`SELECT to_char(d::date,'YYYY-MM-DD') AS day, COALESCE(n,0)::int AS n FROM generate_series(current_date-29, current_date, '1 day') d
        LEFT JOIN (SELECT issued_at::date AS day, count(*) AS n FROM certificates WHERE organization_id=$1 AND issued_at IS NOT NULL GROUP BY 1) t ON t.day=d::date ORDER BY d`, [orgId])).rows;
      const verifications = (await c.query(`SELECT count(*)::int AS n FROM verification_events WHERE organization_id=$1 AND created_at > now()-interval '30 days'`, [orgId])).rows[0].n;
      const pendingApprovals = perms.includes('certificate.approve')
        ? (await c.query(`SELECT (SELECT count(*) FROM certificates WHERE organization_id=$1 AND business_status='PENDING_APPROVAL')::int + (SELECT count(*) FROM issuance_batches WHERE organization_id=$1 AND batch_status='AWAITING_APPROVAL')::int AS n`, [orgId])).rows[0].n : null;
      const recent = (await c.query(`SELECT c.id, c.public_id, c.title, c.business_status, c.created_at, b.first_name, b.last_name FROM certificates c JOIN beneficiaries b ON b.id=c.beneficiary_id
        WHERE c.organization_id=$1 ORDER BY c.created_at DESC LIMIT 6`, [orgId])).rows;
      return { byStatus, anchors, trend, verifications30d: verifications, pendingApprovals, credits: await balance(c, orgId), recent };
    });
  });
  app.get('/audit-logs', { preHandler: requirePerm('audit.read') }, async (req) => {
    const q = parse(z.object({ page: z.coerce.number().int().min(1).default(1), action: z.string().max(60).optional() }), req.query); const orgId = orgOf(req);
    return tx({ orgId }, async (c) => (await c.query(
      `SELECT a.id, a.action, a.resource_type, a.resource_id, a.result, a.created_at, u.email AS actor_email FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id
       WHERE a.organization_id=$1 AND ($2::text IS NULL OR a.action ILIKE $2) ORDER BY a.id DESC LIMIT 50 OFFSET $3`, [orgId, q.action ? `${q.action}%` : null, (q.page - 1) * 50])).rows);
  });
  app.get('/billing', { preHandler: requirePerm('billing.read') }, async (req) => {
    const orgId = orgOf(req);
    return tx({ orgId }, async (c) => ({
      credits: await balance(c, orgId),
      subscription: (await c.query(`SELECT s.status, s.start_date, s.end_date, p.name AS plan, p.included_credits FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.organization_id=$1 ORDER BY s.start_date DESC LIMIT 1`, [orgId])).rows[0] ?? null,
      ledger: (await c.query(`SELECT id, transaction_type, quantity, balance_after, reason, created_at FROM credit_ledger WHERE organization_id=$1 ORDER BY id DESC LIMIT 100`, [orgId])).rows,
      invoices: (await c.query(`SELECT i.id, i.invoice_number, i.amount, i.currency, i.status, i.issued_at, i.paid_at, i.credits_quantity,
        p.status AS proof_status, p.review_note
        FROM invoices i LEFT JOIN LATERAL (
          SELECT status, review_note FROM invoice_payment_proofs WHERE invoice_id=i.id ORDER BY submitted_at DESC LIMIT 1
        ) p ON true WHERE i.organization_id=$1 ORDER BY i.issued_at DESC NULLS LAST LIMIT 50`, [orgId])).rows,
    }));
  });

  // Demande d'achat manuelle : les crédits sont accordés uniquement après validation admin.
  app.post('/billing/orders', { preHandler: requirePerm('billing.read') }, async (req, reply) => {
    const b = parse(z.object({ packId: z.string() }), req.body);
    const orgId = orgOf(req);
    
    const PACKS: Record<string, { credits: number; amountXaf: number }> = {
      'p25': { credits: 25, amountXaf: 15400 },
      'p100': { credits: 100, amountXaf: 52200 },
      'p500': { credits: 500, amountXaf: 215000 },
      'p2000': { credits: 2000, amountXaf: 675600 },
    };
    
    const pack = PACKS[b.packId];
    if (!pack) throw E.validation([{ field: 'packId', message: 'Pack inconnu.' }]);

    const order = await tx({ orgId }, async (c) => {
      const invNumber = `INV-${new Date().getFullYear()}-${randomToken(4).toUpperCase()}`;
      const inv = (await c.query(
        `INSERT INTO invoices(organization_id, invoice_number, amount, currency, status, issued_at, pack_id, credits_quantity)
         VALUES ($1, $2, $3, 'XAF', 'ISSUED', now(), $4, $5) RETURNING id`,
        [orgId, invNumber, pack.amountXaf, b.packId, pack.credits])).rows[0];
      await audit(c, { actor: req.auth!.userId, orgId, action: 'billing.order', ip: req.ip, metadata: { packId: b.packId, invNumber } });
      return { id: inv.id, invoiceNumber: invNumber, amount: pack.amountXaf, currency: 'XAF', credits: pack.credits };
    });
    return reply.code(201).send(order);
  });

  app.post('/billing/invoices/:id/proof', { preHandler: requirePerm('billing.read') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw E.notFound('Facture');
    if (!req.isMultipart()) throw E.validation(undefined, 'Un formulaire de dépôt de preuve est requis.');
    let transactionReference = '';
    let file: { buf: Buffer; mimetype: string; filename: string; truncated: boolean } | undefined;
    for await (const part of req.parts({ limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2, parts: 3 } })) {
      if (part.type === 'file') {
        file = { buf: await part.toBuffer(), mimetype: part.mimetype, filename: part.filename, truncated: part.file.truncated };
      } else if (part.fieldname === 'transactionReference') transactionReference = String(part.value ?? '').trim();
    }
    const fields = parse(z.object({ transactionReference: z.string().trim().min(3).max(120) }), { transactionReference });
    if (!file || file.truncated) throw E.validation([{ field: 'proof', message: 'Capture requise (PNG, JPEG ou WebP, 5 Mo maximum).' }]);
    const signatures: Record<string, (buf: Buffer) => boolean> = {
      'image/jpeg': (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
      'image/png': (buf) => buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      'image/webp': (buf) => buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP',
    };
    if (!signatures[file.mimetype]?.(file.buf)) throw E.validation([{ field: 'proof', message: 'Formats acceptés : PNG, JPEG ou WebP.' }]);
    const orgId = orgOf(req);
    const invoice = await tx({ orgId }, async (c) => (await c.query(
      `SELECT id FROM invoices WHERE id=$1 AND organization_id=$2 AND status='ISSUED'`, [id, orgId])).rows[0]);
    if (!invoice) throw E.notFound('Facture payable');

    const proofId = randomUUID();
    const ext = file.mimetype === 'image/jpeg' ? 'jpg' : file.mimetype === 'image/png' ? 'png' : 'webp';
    const key = `${orgId}/billing/${id}/proof/${proofId}.${ext}`;
    await putObject(key, file.buf, file.mimetype);
    try {
      await tx({ orgId }, async (c) => {
        const current = (await c.query(`SELECT id FROM invoices WHERE id=$1 AND organization_id=$2 AND status='ISSUED' FOR UPDATE`, [id, orgId])).rows[0];
        if (!current) throw E.invalidState('Cette facture n’est plus en attente de paiement.');
        const pending = await c.query(`SELECT 1 FROM invoice_payment_proofs WHERE invoice_id=$1 AND status='PENDING'`, [id]);
        if (pending.rowCount) throw E.invalidState('Une preuve de paiement est déjà en cours de vérification.');
        await c.query(
          `INSERT INTO invoice_payment_proofs(id, invoice_id, organization_id, transaction_reference, storage_key, original_filename, mime_type)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [proofId, id, orgId, fields.transactionReference, key, file!.filename.replace(/[^\w.\- ]/g, '_').slice(0, 180), file!.mimetype]);
        await audit(c, { actor: req.auth!.userId, orgId, action: 'billing.payment_proof_submit', resourceType: 'invoice', resourceId: id, ip: req.ip, metadata: { proofId } });
        if (config.ops.alertEmail) await enqueue(c, 'NOTIFY_EMAIL', { orgId, to: config.ops.alertEmail, template: 'billing_proof_received', data: { invoiceNumber: (await c.query(`SELECT invoice_number FROM invoices WHERE id=$1`, [id])).rows[0].invoice_number, org: req.auth!.active!.orgName } });
      });
    } catch (error) {
      await deleteObject(key).catch(() => undefined);
      if ((error as { code?: string; constraint?: string })?.constraint === 'invoice_payment_proofs_tx_ref_active_idx') {
        throw E.validation([{ field: 'transactionReference', message: 'Cette référence de transaction est déjà utilisée.' }]);
      }
      throw error;
    }
    return reply.code(201).send({ ok: true, status: 'PENDING' });
  });

  void SENSITIVE_PERMS; void getObject; void AppError; void sys; void actorOf;
}
