/**
 * Identité globale — utilitaires purs (masquage, jetons de rapprochement, dates).
 * La CLÉ d'identité elle-même est calculée par la base (fonction SQL `identity_key`) : source unique de vérité.
 */
import crypto from 'node:crypto';
import { config } from './config.js';
import { AppError } from './errors.js';

/** « Aïcha Kamga » → « A**** K**** » : jamais la longueur réelle, jamais plus d'une lettre. */
export const maskName = (first: string, last: string): string =>
  [first, last].map((s) => s.trim().split(/\s+/).filter(Boolean).map((w) => `${[...w][0]}****`).join(' ')).join(' ');

/** Date de naissance valide (YYYY-MM-DD, réelle, entre 1900-01-01 et aujourd'hui). */
export function isValidBirthDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return false; // 2026-02-31 refusé
  return v >= '1900-01-01' && v <= new Date().toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ jetons de rapprochement
// Courte durée, signés, liés à (personne, organisme, utilisateur) et à un TYPE :
//   S = même personne (nom + date identiques) → autorise le RATTACHEMENT
//   H = homonyme (même nom, date différente/inconnue) → autorise UNIQUEMENT une demande de vérification
export type MatchKind = 'S' | 'H';
interface MatchPayload { p: string; o: string; u: string; k: MatchKind; e: number }

let ephemeralSecret: Buffer | undefined;
function secret(): Buffer {
  const base = process.env.IDENTITY_TOKEN_SECRET || config.signingKeyPem;
  if (base) return crypto.createHash('sha256').update(`identity-match:${base}`).digest();
  // Dev sans clé : secret par processus (les jetons expirent de toute façon en quelques minutes).
  return (ephemeralSecret ??= crypto.randomBytes(32));
}
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export function signMatchToken(p: { personId: string; orgId: string; userId: string; kind: MatchKind }): string {
  const body: MatchPayload = { p: p.personId, o: p.orgId, u: p.userId, k: p.kind, e: Date.now() + config.limits.identityTokenMinutes * 60_000 };
  const data = b64(JSON.stringify(body));
  return `${data}.${b64(crypto.createHmac('sha256', secret()).update(data).digest())}`;
}

const badToken = () => new AppError(404, 'MATCH_NOT_FOUND', 'Correspondance introuvable ou expirée. Relancez la vérification.');

export function verifyMatchToken(token: string, ctx: { orgId: string; userId: string }): { personId: string; kind: MatchKind } {
  const [data, sig] = String(token).split('.');
  if (!data || !sig) throw badToken();
  const expected = crypto.createHmac('sha256', secret()).update(data).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw badToken();
  let p: MatchPayload;
  try { p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')); } catch { throw badToken(); }
  if (p.e < Date.now() || p.o !== ctx.orgId || p.u !== ctx.userId) throw badToken();
  return { personId: p.p, kind: p.k };
}
