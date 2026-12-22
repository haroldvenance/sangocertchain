import '@fastify/rate-limit';
import '@fastify/cookie';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sys } from '../db.js';
import { E, AppError } from '../errors.js';
import { audit } from '../audit.js';
import { config, SESSION_COOKIE_ALIASES } from '../config.js';
import { enqueue } from '../jobs.js';
import { authenticate, createSession, verifyTotpOnce } from '../auth.js';
import { hashPassword, newTotpSecret, passwordPolicyError, randomToken, sha256Hex, verifyPassword } from '../crypto.js';

const pw = z.string().superRefine((v, ctx) => { const e = passwordPolicyError(v); if (e) ctx.addIssue({ code: 'custom', message: e }); });
const DUMMY = 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
export const parse = <T extends z.ZodTypeAny>(s: T, v: unknown): z.infer<T> => {
  const r = s.safeParse(v); if (!r.success) throw E.validation(r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }))); return r.data;
};

export async function authRoutes(app: FastifyInstance) {
  app.post('/auth/register-organization', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const b = parse(z.object({
      organization: z.object({ legalName: z.string().trim().min(2).max(200), tradeName: z.string().trim().max(200).optional(), organizationType: z.string().trim().min(2).max(80),
        countryCode: z.string().length(2).default('CM'), city: z.string().trim().max(120).optional(), address: z.string().trim().max(300).optional(), phone: z.string().trim().max(30).optional(),
        email: z.string().email(), website: z.string().trim().max(200).optional(), registrationNumber: z.string().trim().max(80).optional(), representativeName: z.string().trim().min(2).max(160) }),
      admin: z.object({ email: z.string().email(), password: pw, firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().min(1).max(100) }),
      acceptTerms: z.literal(true),
    }), req.body);
    const o = b.organization;
    const id = await sys(async (c) => {
      if ((await c.query(`SELECT 1 FROM users WHERE email=$1`, [b.admin.email])).rowCount) throw E.conflict('Cette adresse e-mail est déjà utilisée.');
      const org = (await c.query(
        `INSERT INTO organizations(legal_name, trade_name, organization_type, country_code, city, address, phone, email, website, registration_number, representative_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [o.legalName, o.tradeName ?? null, o.organizationType, o.countryCode.toUpperCase(), o.city ?? null, o.address ?? null, o.phone ?? null, o.email, o.website ?? null, o.registrationNumber ?? null, o.representativeName])).rows[0].id;
      const u = (await c.query(`INSERT INTO users(email, password_hash, first_name, last_name) VALUES ($1,$2,$3,$4) RETURNING id`,
        [b.admin.email, await hashPassword(b.admin.password), b.admin.firstName, b.admin.lastName])).rows[0].id;
      await c.query(`INSERT INTO organization_memberships(organization_id, user_id, role_code) VALUES ($1,$2,'ORG_ADMIN')`, [org, u]);
      await audit(c, { actor: u, orgId: org, action: 'organization.register', resourceType: 'organization', resourceId: org, ip: req.ip });
      return org as string;
    });
    return reply.code(201).send({ organizationId: id, status: 'IN_REVIEW' });
  });

  app.post('/auth/login', { config: { rateLimit: { max: config.limits.loginPerMinute, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = parse(z.object({ email: z.string().email(), password: z.string().min(1), otp: z.string().optional() }), req.body);
    const u = await sys(async (c) => (await c.query(`SELECT * FROM users WHERE email=$1`, [b.email])).rows[0]);
    const okPw = await verifyPassword(b.password, u?.password_hash ?? DUMMY);
    const fail = async (why: string) => {
      await sys(async (c) => {
        if (u) await c.query(`UPDATE users SET failed_attempts=failed_attempts+1, locked_until=CASE WHEN failed_attempts+1>=5 THEN now()+interval '15 minutes' ELSE locked_until END WHERE id=$1`, [u.id]);
        await audit(c, { actor: u?.id, action: 'auth.login', result: 'FAILURE', ip: req.ip, ua: String(req.headers['user-agent'] ?? ''), metadata: { why } });
      });
      throw E.invalidCreds();
    };
    if (!u || u.status !== 'ACTIVE') return fail('unknown_or_disabled');
    if (u.locked_until && new Date(u.locked_until) > new Date()) throw new AppError(423, 'AUTH_ACCOUNT_LOCKED', 'Compte temporairement verrouillé. Réessayez dans quelques minutes.');
    if (!okPw) return fail('bad_password');
    if (u.mfa_enabled) {
      if (!b.otp) return reply.code(200).send({ mfaRequired: true });
      if (!u.mfa_secret || !await verifyTotpOnce(u.id, u.mfa_secret, b.otp)) return fail('bad_otp');
    }
    await sys(async (c) => {
      await c.query(`UPDATE users SET failed_attempts=0, locked_until=NULL, last_login_at=now() WHERE id=$1`, [u.id]);
      await audit(c, { actor: u.id, action: 'auth.login', ip: req.ip, ua: String(req.headers['user-agent'] ?? '') });
    });
    await createSession(u.id, reply, u.mfa_enabled);
    return { ok: true };
  });

  app.post('/auth/logout', async (req, reply) => {
    const tokens = SESSION_COOKIE_ALIASES.map((name) => req.cookies?.[name]).filter((value): value is string => typeof value === 'string' && value.length > 0);
    if (tokens.length) await sys((c) => c.query(
      `UPDATE sessions SET revoked_at=now() WHERE token_hash=ANY($1::text[])`, [tokens.map(sha256Hex)],
    ));
    const clearOptions = { path: '/', secure: config.cookiePrefixed || config.cookieSecure };
    for (const name of SESSION_COOKIE_ALIASES) reply.clearCookie(name, clearOptions);
    return { ok: true };
  });

  app.get('/auth/me', { preHandler: authenticate(true) }, async (req) => {
    const a = req.auth!;
    return {
      user: { id: a.userId, email: a.email, firstName: a.firstName, lastName: a.lastName }, isPlatformAdmin: a.isPlatformAdmin,
      mfaEnabled: a.mfaEnabled, mustSetupMfa: a.mustSetupMfa, memberships: a.memberships, activeOrgId: a.active?.orgId ?? null,
    };
  });

  app.post('/auth/mfa/setup', { preHandler: authenticate(true) }, async (req) => {
    const a = req.auth!; if (a.mfaEnabled) throw E.conflict('MFA déjà activé.');
    const secret = newTotpSecret();
    await sys((c) => c.query(`UPDATE users SET mfa_secret=$2 WHERE id=$1`, [a.userId, secret]));
    return { secret, otpauthUrl: `otpauth://totp/SangoCertChain:${encodeURIComponent(a.email)}?secret=${secret}&issuer=SangoCertChain&digits=6&period=30` };
  });
  app.post('/auth/mfa/enable', { preHandler: authenticate(true), config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const { otp } = parse(z.object({ otp: z.string() }), req.body);
    const u = await sys(async (c) => (await c.query(`SELECT mfa_secret FROM users WHERE id=$1`, [req.auth!.userId])).rows[0]);
    if (!u?.mfa_secret || !await verifyTotpOnce(req.auth!.userId, u.mfa_secret, otp)) throw new AppError(400, 'MFA_INVALID_CODE', 'Code invalide ou déjà utilisé.');
    await sys(async (c) => {
      await c.query(`UPDATE users SET mfa_enabled=true WHERE id=$1`, [req.auth!.userId]);
      await c.query(`UPDATE sessions SET mfa_verified=true WHERE id=$1`, [req.auth!.sessionId]);
      await audit(c, { actor: req.auth!.userId, action: 'auth.mfa_enabled', ip: req.ip });
    });
    return { ok: true };
  });

  app.post('/auth/password/forgot', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (req) => {
    const { email } = parse(z.object({ email: z.string().email() }), req.body);
    await sys(async (c) => {
      const u = (await c.query(`SELECT id FROM users WHERE email=$1 AND status='ACTIVE'`, [email])).rows[0];
      if (!u) return;
      const token = randomToken(32);
      await c.query(`INSERT INTO password_resets(user_id, token_hash, expires_at) VALUES ($1,$2, now()+interval '1 hour')`, [u.id, sha256Hex(token)]);
      await enqueue(c, 'NOTIFY_EMAIL', { to: email, template: 'password_reset', data: { token } });
    });
    return { ok: true }; // réponse identique que le compte existe ou non
  });
  app.post('/auth/password/reset', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req) => {
    const b = parse(z.object({ token: z.string().min(20), password: pw }), req.body);
    await sys(async (c) => {
      const r = (await c.query(`UPDATE password_resets SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() RETURNING user_id`, [sha256Hex(b.token)])).rows[0];
      if (!r) throw new AppError(400, 'TOKEN_INVALID', 'Lien invalide ou expiré.');
      await c.query(`UPDATE users SET password_hash=$2, failed_attempts=0, locked_until=NULL WHERE id=$1`, [r.user_id, await hashPassword(b.password)]);
      await c.query(`UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [r.user_id]);
      await audit(c, { actor: r.user_id, action: 'auth.password_reset', ip: req.ip });
    });
    return { ok: true };
  });

  app.get('/auth/invitation/:token', async (req) => {
    const { token } = req.params as { token: string };
    const i = await sys(async (c) => (await c.query(
      `SELECT i.email, i.role_code, o.legal_name, o.trade_name FROM invitations i JOIN organizations o ON o.id=i.organization_id
       WHERE i.token_hash=$1 AND i.accepted_at IS NULL AND i.expires_at>now()`, [sha256Hex(token)])).rows[0]);
    if (!i) throw new AppError(404, 'TOKEN_INVALID', 'Invitation invalide ou expirée.');
    return { email: i.email, role: i.role_code, organization: i.trade_name || i.legal_name };
  });
  app.post('/auth/invitation/:token/accept', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const { token } = req.params as { token: string };
    const b = parse(z.object({ password: pw.optional(), firstName: z.string().trim().min(1).optional(), lastName: z.string().trim().min(1).optional() }), req.body);
    await sys(async (c) => {
      const i = (await c.query(`SELECT * FROM invitations WHERE token_hash=$1 AND accepted_at IS NULL AND expires_at>now() FOR UPDATE`, [sha256Hex(token)])).rows[0];
      if (!i) throw new AppError(404, 'TOKEN_INVALID', 'Invitation invalide ou expirée.');
      let u = (await c.query(`SELECT id FROM users WHERE email=$1`, [i.email])).rows[0];
      if (!u) {
        if (!b.password || !b.firstName || !b.lastName) throw E.validation(undefined, 'Prénom, nom et mot de passe requis pour créer le compte.');
        u = (await c.query(`INSERT INTO users(email, password_hash, first_name, last_name) VALUES ($1,$2,$3,$4) RETURNING id`, [i.email, await hashPassword(b.password), b.firstName, b.lastName])).rows[0];
      }
      await c.query(`INSERT INTO organization_memberships(organization_id, user_id, role_code, invited_by) VALUES ($1,$2,$3,$4)
                     ON CONFLICT (organization_id, user_id) DO UPDATE SET role_code=EXCLUDED.role_code, status='ACTIVE'`, [i.organization_id, u.id, i.role_code, i.invited_by]);
      await c.query(`UPDATE invitations SET accepted_at=now() WHERE id=$1`, [i.id]);
      await audit(c, { actor: u.id, orgId: i.organization_id, action: 'member.accept_invitation', ip: req.ip });
    });
    return reply.send({ ok: true });
  });
}
