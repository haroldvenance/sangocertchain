import crypto from 'node:crypto';
import { config } from './config.js';

export const sha256Hex = (data: Buffer | string) => crypto.createHash('sha256').update(data).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// ---- mots de passe
export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await new Promise<Buffer>((res, rej) =>
    crypto.scrypt(pw, salt, 64, { N: 2 ** 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, s, k] = parts;
    if (!s || !k) return false;
    const expected = Buffer.from(k, 'base64');
    if (expected.length === 0 || expected.length > 256) return false;
    const key = await new Promise<Buffer>((res, rej) =>
      crypto.scrypt(pw, Buffer.from(s, 'base64'), expected.length, { N: 2 ** 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 },
        (e, d) => (e ? rej(e) : res(d))));
    if (key.length !== expected.length) return false;
    return crypto.timingSafeEqual(key, expected);
  } catch { return false; }
}
export function passwordPolicyError(pw: string): string | null {
  if (pw.length < 12) return 'Le mot de passe doit contenir au moins 12 caractères.';
  if (!/[A-Z]/.test(pw)) return 'Le mot de passe doit contenir au moins une majuscule.';
  if (!/[a-z]/.test(pw)) return 'Le mot de passe doit contenir au moins une minuscule.';
  if (!/[0-9]/.test(pw)) return 'Le mot de passe doit contenir au moins un chiffre.';
  if (!/[^A-Za-z0-9]/.test(pw)) return 'Le mot de passe doit contenir au moins un symbole (ex : ! @ # $ %).';
  return null;
}

// ---- identifiant public
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function generatePublicId(year = new Date().getUTCFullYear()): string {
  const bytes = crypto.randomBytes(10);
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return `SC-${year}-${s}`;
}
export const PUBLIC_ID_RE = /^SC-\d{4}-[2-9A-HJ-NP-Z]{10}$/;

// ---- canonicalisation
export function canonicalize(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalize).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalize(o[k])}`).join(',')}}`;
}
export interface Manifest {
  schemaVersion: '1';
  certificateId: string;
  documentHash: string;
  organizationReference: string;
  issuedAt: string;
  documentVersion: string;
}
export function buildManifest(p: { publicId: string; documentSha256: string; organizationId: string; issuedAt: Date; version?: number }): Manifest {
  return {
    schemaVersion: '1', certificateId: p.publicId, documentHash: `sha256:${p.documentSha256}`,
    organizationReference: p.organizationId, issuedAt: p.issuedAt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    documentVersion: String(p.version ?? 1),
  };
}

// ---- signature Ed25519 + archive des clés publiques
let cachedPrivateKey: crypto.KeyObject | undefined;
function currentPrivateKey(): crypto.KeyObject {
  if (cachedPrivateKey) return cachedPrivateKey;
  if (!config.signingKeyPem) throw new Error('MANIFEST_SIGNING_KEY_PEM non configuré');
  cachedPrivateKey = crypto.createPrivateKey(config.signingKeyPem);
  return cachedPrivateKey;
}
let cachedArchivedKeys: Map<string, crypto.KeyObject> | undefined;
function loadArchivedKeys(): Map<string, crypto.KeyObject> {
  if (cachedArchivedKeys) return cachedArchivedKeys;
  cachedArchivedKeys = new Map();
  const json = config.signingPublicKeysJson;
  if (!json) return cachedArchivedKeys;
  try {
    const parsed = JSON.parse(json);
    for (const [id, pem] of Object.entries(parsed)) {
      if (typeof pem === 'string' && pem.includes('BEGIN PUBLIC KEY')) {
        try { cachedArchivedKeys.set(id, crypto.createPublicKey(pem)); } catch { /* skip malformed */ }
      }
    }
  } catch { /* parsePublicKeysJson validated already */ }
  return cachedArchivedKeys;
}
export function signManifest(canonical: string): string {
  return crypto.sign(null, Buffer.from(canonical), currentPrivateKey()).toString('base64');
}
export function publicKeyPem(): string {
  return crypto.createPublicKey(currentPrivateKey()).export({ type: 'spki', format: 'pem' }).toString();
}
/**
 * Clé publique associée à un `signing_key_id`. Si c'est la clé courante, retourne
 * `publicKeyPem()`. Sinon, cherche dans l'archive `MANIFEST_SIGNING_PUBLIC_KEYS_JSON`.
 * Lance une erreur si l'ID est inconnu — préférer la transparence à un faux négatif.
 */
export function publicKeyPemFor(keyId: string): string {
  if (keyId === config.signingKeyId) return publicKeyPem();
  const k = loadArchivedKeys().get(keyId);
  if (!k) throw new Error(`Clé publique inconnue : ${keyId}`);
  return k.export({ type: 'spki', format: 'pem' }).toString();
}
/**
 * Vérifie une signature de manifeste. Essaie d'abord la clé courante, puis
 * les clés archivées (si `keyId` est fourni, uniquement celle-là ; sinon toutes).
 * Compatible avec l'ancien appel `verifyManifestSignature(canonical, sig)`.
 */
export function verifyManifestSignature(canonical: string, sigB64: string, keyId?: string): boolean {
  const data = Buffer.from(canonical);
  const sig = Buffer.from(sigB64, 'base64');
  try {
    if (crypto.verify(null, data, crypto.createPublicKey(currentPrivateKey()), sig)) return true;
  } catch { /* ignore */ }
  const archived = loadArchivedKeys();
  if (keyId) {
    const k = archived.get(keyId);
    if (k) { try { return crypto.verify(null, data, k, sig); } catch { return false; } }
    return false;
  }
  for (const k of archived.values()) {
    try { if (crypto.verify(null, data, k, sig)) return true; } catch { /* ignore */ }
  }
  return false;
}

// ---- TOTP
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret(): string {
  const b = crypto.randomBytes(20); let bits = ''; let out = '';
  for (const x of b) bits += x.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32decode(s: string): Buffer {
  let bits = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const out: number[] = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
export const totpCounter = (atMs: number = Date.now()) => Math.floor(atMs / 30_000);
export function totpAt(secret: string, atMs: number): string {
  const counter = totpCounter(atMs);
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h[o] & 0x7f) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1_000_000;
  return code.toString().padStart(6, '0');
}
export function verifyTotp(secret: string, code: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  return [-1, 0, 1].some((w) => {
    const a = Buffer.from(totpAt(secret, now + w * 30_000)); const b = Buffer.from(code);
    return crypto.timingSafeEqual(a, b);
  });
}