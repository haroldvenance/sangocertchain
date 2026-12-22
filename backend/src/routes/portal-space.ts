import '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { sys } from '../db.js';
import { AppError, E } from '../errors.js';
import { audit } from '../audit.js';
import { config, PORTAL_COOKIE, PORTAL_COOKIE_ALIASES } from '../config.js';
import { hashPassword, passwordPolicyError, randomToken, sha256Hex, verifyPassword } from '../crypto.js';
import { getObject } from '../storage.js';
import { parse } from './auth.js';
import { enqueue } from '../jobs.js';

/**
 * Espace personnel du BÉNÉFICIAIRE (identité globale).
 * Session SÉPARÉE de celle des organismes (cookie `sct_portal`) : un compte bénéficiaire ne peut jamais
 * accéder à l'API organisme, ni l'inverse. Toutes les lectures sont filtrées par la personne connectée.
 */
const DUMMY = 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
const invalidToken = () => new AppError(404, 'INVALID_TOKEN', 'Ce lien d’activation est invalide, expiré ou déjà utilisé.');

export interface PortalCtx { sessionId: string; personId: string; identifier: string; firstName: string; lastName: string; email: string | null }

export async function loadPortalAuth(req: FastifyRequest): Promise<PortalCtx | null> {
  const cookies = req.cookies ?? {};
  const token = PORTAL_COOKIE_ALIASES.map((n) => cookies[n]).find((v) => typeof v === 'string' && v);
  if (!token) return null;
  return sys(async (c) => {
    const r = (await c.query(
      `SELECT s.id, s.person_id, p.identifier, p.first_name, p.last_name, pa.email
         FROM person_sessions s
         JOIN persons p ON p.id = s.person_id AND p.status = 'ACTIVE'
         JOIN person_accounts pa ON pa.person_id = p.id AND pa.status = 'ACTIVE'
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`, [sha256Hex(token)])).rows[0];
    if (!r) return null;
    await c.query(`UPDATE person_sessions SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '1 minute'`, [r.id]);
    return { sessionId: r.id, personId: r.person_id, identifier: r.identifier, firstName: r.first_name, lastName: r.last_name, email: r.email };
  });
}
async function requirePortal(req: FastifyRequest): Promise<PortalCtx> {
  const p = await loadPortalAuth(req);
  if (!p) throw E.unauth();
  return p;
}

async function createPortalSession(personId: string, reply: FastifyReply) {
  const token = randomToken(32);
  await sys((c) => c.query(
    `INSERT INTO person_sessions(person_id, token_hash, expires_at) VALUES ($1,$2, now() + make_interval(hours => $3))`,
    [personId, sha256Hex(token), config.limits.portalSessionHours]));
  reply.setCookie(PORTAL_COOKIE, token, {
    httpOnly: true, secure: config.cookiePrefixed || config.cookieSecure, sameSite: 'lax', path: '/', maxAge: config.limits.portalSessionHours * 3600,
  });
  if (config.cookiePrefixed) reply.clearCookie('sct_portal', { path: '/', secure: config.cookiePrefixed || config.cookieSecure });
}

export async function portalSpaceRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- activation
  app.get('/portal/auth/activation/:token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { token } = req.params as { token: string };
    const r = await sys(async (c) => (await c.query(
      `SELECT p.identifier, p.first_name, p.last_name, COALESCE(o.trade_name, o.legal_name) AS org
         FROM person_activation_tokens t
         JOIN persons p ON p.id = t.person_id AND p.status = 'ACTIVE'
         JOIN person_accounts pa ON pa.person_id = p.id AND pa.status = 'INVITED'
         LEFT JOIN organizations o ON o.id = t.organization_id
        WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.revoked_at IS NULL AND t.expires_at > now()`, [sha256Hex(token)])).rows[0]);
    if (!r) throw invalidToken();
    return reply.header('cache-control', 'no-store').send({ identifier: r.identifier, fullName: `${r.first_name} ${r.last_name}`, organization: r.org ?? 'SangoCertChain' });
  });

  app.post('/portal/auth/activate', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const b = parse(z.object({ token: z.string().min(10).max(200), password: z.string().min(1).max(200) }), req.body);
    const pwErr = passwordPolicyError(b.password);
    if (pwErr) throw E.validation([{ field: 'password', message: pwErr }], pwErr);
    const hash = await hashPassword(b.password);
    const personId = await sys(async (c) => {
      const t = (await c.query(
        `SELECT t.id, t.person_id, t.organization_id FROM person_activation_tokens t
           JOIN person_accounts pa ON pa.person_id = t.person_id AND pa.status = 'INVITED'
          WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.revoked_at IS NULL AND t.expires_at > now() FOR UPDATE OF t`, [sha256Hex(b.token)])).rows[0];
      if (!t) throw invalidToken();
      await c.query(`UPDATE person_accounts SET password_hash=$2, status='ACTIVE', activated_at=now(), failed_attempts=0, locked_until=NULL, updated_at=now() WHERE person_id=$1`, [t.person_id, hash]);
      await c.query(`UPDATE person_activation_tokens SET used_at = now() WHERE id = $1`, [t.id]);
      await c.query(`UPDATE person_activation_tokens SET revoked_at = now() WHERE person_id = $1 AND used_at IS NULL AND revoked_at IS NULL`, [t.person_id]);
      await audit(c, { orgId: t.organization_id, action: 'portal.activate', resourceType: 'person', resourceId: t.person_id, ip: req.ip, ua: String(req.headers['user-agent'] ?? '') });
      return t.person_id as string;
    });
    await createPortalSession(personId, reply);
    return { ok: true };
  });

  // ---------------------------------------------------------------- connexion / déconnexion
  app.post('/portal/auth/login', { config: { rateLimit: { max: config.limits.loginPerMinute, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = parse(z.object({ identifier: z.string().trim().min(3).max(40), password: z.string().min(1).max(200) }), req.body);
    const identifier = b.identifier.toUpperCase();
    const acc = await sys(async (c) => (await c.query(
      `SELECT pa.person_id, pa.status, pa.password_hash, pa.locked_until FROM persons p JOIN person_accounts pa ON pa.person_id = p.id
        WHERE p.identifier = $1 AND p.status = 'ACTIVE'`, [identifier])).rows[0]);
    const ok = await verifyPassword(b.password, acc?.password_hash ?? DUMMY); // même coût, que l'identifiant existe ou non
    const fail = async (why: string) => {
      await sys(async (c) => {
        if (acc) await c.query(`UPDATE person_accounts SET failed_attempts=failed_attempts+1, locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE locked_until END WHERE person_id=$1`, [acc.person_id]);
        await audit(c, { action: 'portal.login', result: 'FAILURE', ip: req.ip, ua: String(req.headers['user-agent'] ?? ''), metadata: { why } });
      });
      throw E.invalidCreds(); // message générique : ne révèle ni l'existence de l'identifiant, ni son état
    };
    if (!acc || acc.status !== 'ACTIVE' || !acc.password_hash) return fail('unknown_or_inactive');
    if (acc.locked_until && new Date(acc.locked_until) > new Date()) throw new AppError(423, 'AUTH_ACCOUNT_LOCKED', 'Compte temporairement verrouillé. Réessayez dans quelques minutes.');
    if (!ok) return fail('bad_password');
    await sys(async (c) => {
      await c.query(`UPDATE person_accounts SET failed_attempts=0, locked_until=NULL, last_login_at=now() WHERE person_id=$1`, [acc.person_id]);
      await audit(c, { action: 'portal.login', resourceType: 'person', resourceId: acc.person_id, ip: req.ip, ua: String(req.headers['user-agent'] ?? '') });
    });
    await createPortalSession(acc.person_id, reply);
    return { ok: true };
  });

  // ------------------------------------------------ réinitialisation du mot de passe bénéficiaire
  app.post('/portal/auth/password/forgot', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (req) => {
    const { identifier } = parse(z.object({ identifier: z.string().trim().min(3).max(40) }), req.body);
    await sys(async (c) => {
      const account = (await c.query(
        `SELECT p.id, pa.email FROM persons p JOIN person_accounts pa ON pa.person_id=p.id
          WHERE p.identifier=$1 AND p.status='ACTIVE' AND pa.status='ACTIVE' AND pa.email IS NOT NULL`,
        [identifier.toUpperCase()],
      )).rows[0];
      if (!account) return;
      await c.query(`UPDATE person_password_resets SET revoked_at=now() WHERE person_id=$1 AND used_at IS NULL AND revoked_at IS NULL`, [account.id]);
      const token = randomToken(32);
      await c.query(
        `INSERT INTO person_password_resets(person_id, token_hash, expires_at) VALUES ($1,$2,now()+interval '1 hour')`,
        [account.id, sha256Hex(token)],
      );
      await enqueue(c, 'NOTIFY_EMAIL', { to: account.email, template: 'portal_password_reset', data: { token } });
    });
    // Réponse identique que l'identifiant existe ou non.
    return { ok: true };
  });

  app.post('/portal/auth/password/reset', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req) => {
    const b = parse(z.object({ token: z.string().min(20).max(200), password: z.string().min(1).max(200) }), req.body);
    const pwErr = passwordPolicyError(b.password);
    if (pwErr) throw E.validation([{ field: 'password', message: pwErr }], pwErr);
    const hash = await hashPassword(b.password);
    await sys(async (c) => {
      const reset = (await c.query(
        `UPDATE person_password_resets SET used_at=now()
          WHERE token_hash=$1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>now()
          RETURNING person_id`,
        [sha256Hex(b.token)],
      )).rows[0];
      if (!reset) throw new AppError(400, 'TOKEN_INVALID', 'Lien invalide ou expiré.');
      const updated = await c.query(
        `UPDATE person_accounts SET password_hash=$2, failed_attempts=0, locked_until=NULL, updated_at=now()
          WHERE person_id=$1 AND status='ACTIVE'`, [reset.person_id, hash],
      );
      if (!updated.rowCount) throw new AppError(400, 'TOKEN_INVALID', 'Lien invalide ou expiré.');
      await c.query(`UPDATE person_sessions SET revoked_at=now() WHERE person_id=$1 AND revoked_at IS NULL`, [reset.person_id]);
      await c.query(`UPDATE person_password_resets SET revoked_at=now() WHERE person_id=$1 AND used_at IS NULL AND revoked_at IS NULL`, [reset.person_id]);
      await audit(c, { action: 'portal.password_reset', resourceType: 'person', resourceId: reset.person_id, ip: req.ip, ua: String(req.headers['user-agent'] ?? '') });
    });
    return { ok: true };
  });

  app.post('/portal/auth/logout', async (req, reply) => {
    const cookies = req.cookies ?? {};
    const tokens = PORTAL_COOKIE_ALIASES.map((name) => cookies[name]).filter((value): value is string => typeof value === 'string' && value.length > 0);
    if (tokens.length) await sys((c) => c.query(
      `UPDATE person_sessions SET revoked_at = now() WHERE token_hash=ANY($1::text[])`, [tokens.map(sha256Hex)],
    ));
    const clearOptions = { path: '/', secure: config.cookiePrefixed || config.cookieSecure };
    for (const name of PORTAL_COOKIE_ALIASES) reply.clearCookie(name, clearOptions);
    return { ok: true };
  });

  // ---------------------------------------------------------------- mon espace
  app.get('/portal/me', async (req, reply) => {
    const p = await requirePortal(req);
    return reply.header('cache-control', 'private, no-store').send({ identifier: p.identifier, firstName: p.firstName, lastName: p.lastName, email: p.email });
  });

  // TOUS les certificats de la personne, tous organismes confondus (c'est tout l'intérêt de l'identité globale).
  app.get('/portal/certificates', async (req, reply) => {
    const p = await requirePortal(req);
    const items = await sys(async (c) => (await c.query(
      `SELECT ce.id, ce.public_id AS "publicId", ce.title, ct.name AS "typeName",
              COALESCE(o.trade_name, o.legal_name) AS "organizationName", ce.issue_date::text AS "issueDate", ce.business_status AS status
         FROM certificates ce
         JOIN beneficiaries b ON b.id = ce.beneficiary_id
         JOIN organizations o ON o.id = ce.organization_id
         JOIN certificate_types ct ON ct.id = ce.certificate_type_id
        WHERE b.person_id = $1 AND ce.business_status IN ('ISSUED','REVOKED','REPLACED')
        ORDER BY ce.issued_at DESC NULLS LAST, ce.created_at DESC`, [p.personId])).rows);
    return reply.header('cache-control', 'private, no-store').send({ items });
  });

  app.get('/portal/certificates/:id/document', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const p = await requirePortal(req);
    const { id } = req.params as { id: string };
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw E.notFound('Document');
    const d = await sys(async (c) => {
      // Contrôle d'appartenance : le certificat doit être rattaché à CETTE personne (jamais d'accès par id seul).
      const r = (await c.query(
        `SELECT d.storage_key, d.file_name, ce.organization_id FROM certificate_documents d
           JOIN certificates ce ON ce.id = d.certificate_id
           JOIN beneficiaries b ON b.id = ce.beneficiary_id
          WHERE ce.id = $1 AND b.person_id = $2 AND d.is_final AND ce.business_status IN ('ISSUED','REVOKED','REPLACED')`, [id, p.personId])).rows[0];
      if (r) await audit(c, { orgId: r.organization_id, action: 'portal.download', resourceType: 'certificate', resourceId: id, ip: req.ip, metadata: { personId: p.personId } });
      return r;
    });
    if (!d) throw E.notFound('Document');
    const filename = String(d.file_name).replace(/["\\\r\n]/g, '_');
    return reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff')
      .header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${filename}"`).send(await getObject(d.storage_key));
  });

  app.get('/portal/certificates/:id/preview', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const p = await requirePortal(req);
    const { id } = req.params as { id: string };
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw E.notFound('Document');
    const d = await sys(async (c) => {
      const r = (await c.query(
        `SELECT d.storage_key, d.file_name, ce.organization_id FROM certificate_documents d
           JOIN certificates ce ON ce.id=d.certificate_id
           JOIN beneficiaries b ON b.id=ce.beneficiary_id
          WHERE ce.id=$1 AND b.person_id=$2 AND d.is_final AND ce.business_status IN ('ISSUED','REVOKED','REPLACED')`,
        [id, p.personId],
      )).rows[0];
      if (r) await audit(c, { orgId: r.organization_id, action: 'portal.preview', resourceType: 'certificate', resourceId: id, ip: req.ip, metadata: { personId: p.personId } });
      return r;
    });
    if (!d) throw E.notFound('Document');
    const filename = String(d.file_name).replace(/["\\\r\n]/g, '_');
    return reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff')
      .header('content-type', 'application/pdf').header('content-disposition', `inline; filename="${filename}"`).send(await getObject(d.storage_key));
  });
}
