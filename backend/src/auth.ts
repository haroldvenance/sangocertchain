import '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sys } from './db.js';
import { config, SESSION_COOKIE, SESSION_COOKIE_ALIASES } from './config.js';
import { E } from './errors.js';
import { randomToken, sha256Hex, totpAt, totpCounter, verifyTotp } from './crypto.js';

/** Conservé pour compatibilité avec les imports existants (`import { COOKIE } from '../auth.js'`). */
export const COOKIE = SESSION_COOKIE;

export const SENSITIVE_PERMS = [
  'certificate.issue', 'certificate.revoke', 'certificate.approve',
  'organization.manage_users', 'organization.manage',
];

export interface Membership { orgId: string; orgName: string; orgLogo: string | null; orgStatus: string; role: string; permissions: string[]; requireApproval: boolean }
export interface AuthCtx {
  userId: string; sessionId: string; email: string; firstName: string; lastName: string; isPlatformAdmin: boolean;
  mfaEnabled: boolean; memberships: Membership[]; active?: Membership; mustSetupMfa: boolean;
}
declare module 'fastify' { interface FastifyRequest { auth?: AuthCtx } }

/** Lit le cookie de session parmi les alias connus (transition `__Host-`). */
function readSessionToken(cookies: Record<string, string | undefined>): string | undefined {
  for (const name of SESSION_COOKIE_ALIASES) {
    const v = cookies[name];
    if (typeof v === 'string' && v.length > 0) return v;
  }
  return undefined;
}

export async function createSession(userId: string, reply: FastifyReply, mfaVerified: boolean) {
  const token = randomToken(32);
  await sys((c) => c.query(
    `INSERT INTO sessions(user_id, token_hash, mfa_verified, expires_at) VALUES ($1,$2,$3, now() + make_interval(hours => $4))`,
    [userId, sha256Hex(token), mfaVerified, config.sessionHours]));

  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    // __Host- exige Secure. Sans préfixe, on respecte COOKIE_SECURE.
    secure: config.cookiePrefixed || config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: config.sessionHours * 3600,
  });
  // En prod : invalidité contrôlée de l'ancien cookie (nom historique).
  if (config.cookiePrefixed) reply.clearCookie('sct_session', { path: '/', secure: config.cookiePrefixed || config.cookieSecure });
}

export async function loadAuth(req: FastifyRequest): Promise<AuthCtx | null> {
  const token = readSessionToken(req.cookies ?? {});
  if (!token) return null;
  const s = await sys(async (c) => {
    const r = (await c.query(
      `SELECT s.id AS sid, u.id, u.email, u.first_name, u.last_name, u.is_platform_admin, u.mfa_enabled, u.status
       FROM sessions s JOIN users u ON u.id=s.user_id
       WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at > now()`, [sha256Hex(token)])).rows[0];
    if (!r || r.status !== 'ACTIVE') return null;
    const m = (await c.query(
      `SELECT m.organization_id, o.legal_name, o.trade_name, o.logo_url, o.status, o.require_approval, m.role_code,
              COALESCE((SELECT array_agg(permission_code) FROM role_permissions rp WHERE rp.role_code=m.role_code),'{}') AS perms
       FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id
       WHERE m.user_id=$1 AND m.status='ACTIVE' ORDER BY m.created_at`, [r.id])).rows;
    return { r, m };
  });
  if (!s) return null;
  const memberships: Membership[] = s.m.map((x: any) => ({
    orgId: x.organization_id, orgName: x.trade_name || x.legal_name, orgLogo: x.logo_url, orgStatus: x.status,
    role: x.role_code, permissions: x.perms, requireApproval: x.require_approval,
  }));
  const wanted = req.headers['x-org-id'];
  const active = (typeof wanted === 'string' && memberships.find((m) => m.orgId === wanted)) || memberships[0];
  const sensitive = s.r.is_platform_admin || memberships.some((m) => m.permissions.some((p) => SENSITIVE_PERMS.includes(p)));
  return {
    userId: s.r.id, sessionId: s.r.sid, email: s.r.email, firstName: s.r.first_name, lastName: s.r.last_name,
    isPlatformAdmin: s.r.is_platform_admin, mfaEnabled: s.r.mfa_enabled, memberships, active,
    mustSetupMfa: config.enforceMfa && sensitive && !s.r.mfa_enabled,
  };
}

export const authenticate = (allowMfaSetup = false) => async (req: FastifyRequest) => {
  const a = await loadAuth(req);
  if (!a) throw E.unauth();
  if (a.mustSetupMfa && !allowMfaSetup) throw E.mfaSetup();
  req.auth = a;
};
export const requirePerm = (...perms: string[]) => async (req: FastifyRequest) => {
  await authenticate()(req);
  const a = req.auth!;
  if (!a.active) throw E.forbidden('Aucun organisme actif.');
  if (!perms.some((p) => a.active!.permissions.includes(p))) throw E.forbidden();
};
export const requirePlatformAdmin = async (req: FastifyRequest) => {
  await authenticate()(req);
  if (!req.auth!.isPlatformAdmin) throw E.forbidden();
};
export const orgOf = (req: FastifyRequest) => req.auth!.active!.orgId;
export const actorOf = (req: FastifyRequest) => ({ userId: req.auth!.userId, ip: req.ip, ua: String(req.headers['user-agent'] ?? '') });
export const can = (req: FastifyRequest, p: string) => !!req.auth?.active?.permissions.includes(p);

/**
 * Vérifie le code TOTP puis consomme le compteur en base pour empêcher le rejeu.
 * À appeler à la place de `verifyTotp()` quand on authentifie (login, activation MFA).
 *
 * @returns true si le code est valide ET n'a jamais été utilisé pour ce compteur.
 */
export async function verifyTotpOnce(userId: string, secret: string, code: string): Promise<boolean> {
  if (!verifyTotp(secret, code)) return false;
  const now = Date.now();
  for (const w of [-1, 0, 1]) {
    const counter = totpCounter(now + w * 30_000);
    if (totpAt(secret, counter * 30_000) !== code) continue;
    const r = await sys((c) => c.query(
      `INSERT INTO used_totp_codes(user_id, counter) VALUES ($1,$2) ON CONFLICT (user_id, counter) DO NOTHING RETURNING 1`,
      [userId, counter]));
    return r.rowCount === 1;
  }
  return false;
}

/** Purge des codes TOTP plus vieux que 5 min (largement > 3 fenêtres de 30 s). */
export const purgeOldTotpCodes = () => sys((c) => c.query(
  `DELETE FROM used_totp_codes WHERE used_at < now() - interval '5 minutes'`));
