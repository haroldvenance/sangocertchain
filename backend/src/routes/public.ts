import '@fastify/rate-limit';
import '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sys } from '../db.js';
import { E, AppError } from '../errors.js';
import { config } from '../config.js';
import { sha256Hex, publicKeyPem, PUBLIC_ID_RE } from '../crypto.js';
import { findPublicIdByHash, proofBundle, verifyCertificate } from '../services/verify.js';
import { publicCertificatePreview } from '../services/issue.js';
import { getObject, storageHealthy } from '../storage.js';
import { chainHealth } from '../chain.js';
import { parse } from './auth.js';

export async function publicRoutes(app: FastifyInstance) {
  // ... (toutes vos routes existantes pour verify, proof, explorer, etc.)
  app.get('/public/verify/:publicId', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { publicId } = req.params as { publicId: string };
    reply.header('cache-control', 'no-store');
    return verifyCertificate(publicId.trim().toUpperCase(), undefined, 'WEB');
  });

  app.get('/public/preview/:publicId', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const publicId = (req.params as { publicId: string }).publicId.trim().toUpperCase();
    if (!PUBLIC_ID_RE.test(publicId)) throw E.certNotFound();
    const pdf = await publicCertificatePreview(publicId);
    if (!pdf) throw E.certNotFound();
    return reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff')
      .header('content-type', 'application/pdf').header('content-disposition', `inline; filename="${publicId}-apercu.pdf"`).send(pdf);
  });

  app.post('/public/verify-file', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const f = await req.file({ limits: { fileSize: config.limits.pdfVerifyMaxBytes } });
    if (!f) throw E.validation(undefined, 'Fichier requis.');
    const buf = await f.toBuffer();
    if (f.file.truncated) throw E.validation(undefined, 'Fichier trop volumineux.');
    if (buf.subarray(0, 5).toString() !== '%PDF-') throw E.validation(undefined, 'Seuls les fichiers PDF sont acceptés.');
    const hash = sha256Hex(buf);
    const hinted = String((f.fields.publicId as any)?.value ?? '').trim().toUpperCase();
    if (hinted) {
      if (!PUBLIC_ID_RE.test(hinted)) throw E.validation(undefined, 'Identifiant public invalide.');
      return verifyCertificate(hinted, hash, 'FILE');
    }
    const pid = await findPublicIdByHash(hash);
    if (!pid) return { status: 'UNKNOWN', integrity: 'NOT_CHECKED', reason: 'NO_REFERENCE_DOCUMENT', checkedAt: new Date().toISOString() };
    return verifyCertificate(pid, hash, 'FILE');
  });

  app.get('/public/proof/:publicId', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const p = await proofBundle((req.params as { publicId: string }).publicId.toUpperCase());
    if (!p) throw E.certNotFound(); return p;
  });

  app.get('/public/signing-key', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async () => ({ keyId: config.signingKeyId, algorithm: 'Ed25519', publicKeyPem: publicKeyPem() }));

  // Sert uniquement le logo actuellement publié d'un organisme.
  // Les autres objets (reçus, documents, certificats) doivent passer par
  // leurs routes authentifiées ou par leurs liens publics dédiés.
  app.get('/public/storage/*', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }, async (req, reply) => {
    const key = (req.params as any)['*'];
    const match = typeof key === 'string'
      ? key.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/logo-[0-9]+\.(png|jpg|svg)$/i)
      : null;
    if (!match) throw E.notFound('Fichier');

    // Autorise seulement la clé référencée dans organizations.logo_url.
    // Cela ferme l'accès direct aux autres préfixes du bucket, notamment
    // billing/*/proof/* et org-docs/*.
    const logoUrl = `${config.publicBaseUrl}/api/public/storage/${key}`;
    const isCurrentLogo = await sys(async (c) => (await c.query(
      'SELECT 1 FROM organizations WHERE id=$1 AND logo_url=$2 LIMIT 1', [match[1], logoUrl],
    )).rowCount);
    if (!isCurrentLogo) throw E.notFound('Fichier');

    try {
      const buf = await getObject(key);
      const ext = match[2].toLowerCase();
      const mime = ext === 'png' ? 'image/png' : ext === 'jpg' ? 'image/jpeg' : 'image/svg+xml';
      reply.header('cache-control', 'public, max-age=300, must-revalidate')
        .header('x-content-type-options', 'nosniff')
        .header('content-type', mime);
      if (ext === 'svg') reply.header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      return reply.send(buf);
    } catch {
      throw E.notFound('Fichier introuvable');
    }
  });

  // ... (le reste : espace bénéficiaire, explorateur, santé)
  // Je le remets pour que vous ayez le fichier complet
  async function portal(token: string) {
    const l = await sys(async (c) => (await c.query(
      `SELECT l.beneficiary_id, l.organization_id, b.first_name, b.last_name, o.trade_name, o.legal_name
       FROM portal_links l JOIN beneficiaries b ON b.id=l.beneficiary_id JOIN organizations o ON o.id=l.organization_id
       WHERE l.token_hash=$1 AND l.revoked_at IS NULL AND l.expires_at>now()`, [sha256Hex(token)])).rows[0]);
    if (!l) throw new AppError(404, 'TOKEN_INVALID', 'Lien invalide ou expiré.');
    return l;
  }

  app.get('/portal/:token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const l = await portal((req.params as any).token);
    const certs = await sys(async (c) => (await c.query(
      `SELECT c.id, c.public_id, c.title, c.issue_date, c.business_status, t.name AS type_name
       FROM certificates c JOIN certificate_types t ON t.id=c.certificate_type_id
       WHERE c.beneficiary_id=$1 AND c.organization_id=$2 AND c.business_status IN ('ISSUED','REVOKED','REPLACED') ORDER BY c.issued_at DESC`, [l.beneficiary_id, l.organization_id])).rows);
    return reply.header('cache-control', 'private, no-store')
      .send({ beneficiary: `${l.first_name} ${l.last_name}`, organization: l.trade_name || l.legal_name, certificates: certs });
  });

  app.get('/portal/:token/certificates/:id/document', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { token, id } = req.params as { token: string; id: string };
    const l = await portal(token);
    const d = await sys(async (c) => (await c.query(
      `SELECT d.storage_key, d.file_name FROM certificate_documents d JOIN certificates c ON c.id=d.certificate_id
       WHERE c.id=$1 AND c.beneficiary_id=$2 AND c.organization_id=$3 AND d.is_final AND c.business_status IN ('ISSUED','REVOKED','REPLACED')`, [id, l.beneficiary_id, l.organization_id])).rows[0]);
    if (!d) throw E.notFound('Document');
    const filename = String(d.file_name).replace(/["\\\r\n]/g, '_');
    return reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff')
      .header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${filename}"`).send(await getObject(d.storage_key));
  });

  app.post('/portal/:token/report', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (req, reply) => {
    const l = await portal((req.params as any).token);
    const b = parse(z.object({ certificateId: z.string().uuid().optional(), message: z.string().trim().min(10).max(2000) }), req.body);
    if (b.certificateId) {
      const owns = await sys(async (c) => (await c.query(
        `SELECT 1 FROM certificates WHERE id=$1 AND beneficiary_id=$2 AND organization_id=$3`,
        [b.certificateId, l.beneficiary_id, l.organization_id])).rowCount);
      if (!owns) throw E.forbidden('Certificat non autorisé pour ce lien.');
    }
    await sys((c) => c.query(
      `INSERT INTO support_requests(organization_id, beneficiary_id, certificate_id, subject, message) VALUES ($1,$2,$3,$4,$5)`,
      [l.organization_id, l.beneficiary_id, b.certificateId ?? null, 'Signalement bénéficiaire', b.message]));
    return reply.code(201).send({ ok: true });
  });

  app.get('/public/explorer/stats', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async () => {
    return sys(async (c) => {
      const r = await c.query(`
        SELECT 
          (SELECT count(*)::int FROM blockchain_anchors WHERE anchor_status = 'CONFIRMED') AS total_anchored,
          (SELECT count(*)::int FROM certificates WHERE business_status = 'REVOKED') AS total_revoked,
          (SELECT max(confirmed_at) FROM blockchain_anchors) AS last_activity,
          (SELECT count(distinct organization_id)::int FROM certificates WHERE business_status = 'ISSUED') AS active_orgs
      `);
      return {
        ...r.rows[0],
        contractAddress: config.chain.contractAddress,
        explorerBaseUrl: config.chain.explorerTxUrl?.split('/tx/')[0] || 'https://polygonscan.com'
      };
    });
  });

  app.get('/public/explorer/anchors', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const { page = 1, limit = 20, q = '' } = req.query as any;
    const offset = (Number(page) - 1) * Number(limit);
    
    return sys(async (c) => {
      let whereClause = `WHERE a.anchor_status = 'CONFIRMED'`;
      const params: any[] = [];
      
      if (q) {
        whereClause += ` AND (c.public_id ILIKE $1 OR a.transaction_hash ILIKE $1)`;
        params.push(`%${q}%`);
      }

      const countRes = await c.query(`
        SELECT count(*)::int FROM blockchain_anchors a
        JOIN certificates c ON c.id = a.certificate_id
        ${whereClause}
      `, params);

      const dataRes = await c.query(`
        SELECT 
          c.public_id, c.title, c.business_status,
          o.trade_name AS org_name,
          a.transaction_hash, a.confirmed_at, a.block_number
        FROM blockchain_anchors a
        JOIN certificates c ON c.id = a.certificate_id
        JOIN organizations o ON o.id = c.organization_id
        ${whereClause}
        ORDER BY a.confirmed_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `, [...params, Number(limit), offset]);

      return {
        total: countRes.rows[0].count,
        page: Number(page),
        pages: Math.ceil(countRes.rows[0].count / Number(limit)),
        items: dataRes.rows
      };
    });
  });

  app.get('/health/live', async () => ({ ok: true }));
  app.get('/health/ready', async (_req, reply) => {
    const db = await sys((c) => c.query('SELECT 1')).then(() => true).catch(() => false);
    const storage = await storageHealthy();
    const chain = await chainHealth();
    const ok = db && storage;
    return reply.code(ok ? 200 : 503).send({ ok, db, storage, chain });
  });
}
