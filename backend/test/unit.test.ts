import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  canonicalize, generatePublicId, PUBLIC_ID_RE, newTotpSecret, totpAt, verifyTotp,
  hashPassword, verifyPassword, passwordPolicyError, buildManifest, totpCounter,
} from '../src/crypto.js';

// ============================================================================
// Crypto — Phase 1
// ============================================================================
describe('crypto', () => {
  it('canonicalise indépendamment de l’ordre des clés', () => {
    expect(canonicalize({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } })).toBe('{"a":{"c":[3,{"y":2,"z":1}],"d":2},"b":1}');
    expect(canonicalize({ a: 1, b: undefined })).toBe('{"a":1}');
  });

  it('génère des identifiants publics conformes et uniques', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => generatePublicId(2026)));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(PUBLIC_ID_RE);
  });

  it('TOTP : vecteur RFC 6238 (SHA-1) et fenêtre de tolérance', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
    expect(totpAt(secret, 59_000)).toBe('287082');
    expect(totpAt(secret, 1_111_111_109_000)).toBe('081804');
    const s = newTotpSecret(); const now = Date.now();
    expect(verifyTotp(s, totpAt(s, now), now)).toBe(true);
    expect(verifyTotp(s, totpAt(s, now - 30_000), now)).toBe(true);
    expect(verifyTotp(s, totpAt(s, now - 120_000), now)).toBe(false);
  });

  it('totpCounter : fenêtre de 30 s', () => {
    expect(totpCounter(0)).toBe(0);
    expect(totpCounter(29_999)).toBe(0);
    expect(totpCounter(30_000)).toBe(1);
    expect(totpCounter(59_999)).toBe(1);
    expect(totpCounter(60_000)).toBe(2);
  });

  it('mot de passe : hachage, vérification, politique', async () => {
    const h = await hashPassword('Correct-Horse-9');
    expect(await verifyPassword('Correct-Horse-9', h)).toBe(true);
    expect(await verifyPassword('autre-chose-1234', h)).toBe(false);
    expect(passwordPolicyError('court1')).toBeTruthy();
    expect(passwordPolicyError('uniquementdeslettres')).toBeTruthy();
    expect(passwordPolicyError('Assez-long-123')).toBeNull();
  });

  it('politique renforcée : majuscule, minuscule, chiffre, symbole exigés', () => {
    expect(passwordPolicyError('Assez-long-maiS')).toBeNull();
    expect(passwordPolicyError('tout-minuscule-123')).toMatch(/majuscule/);
    expect(passwordPolicyError('TOUT-MAJUSCULE-123')).toMatch(/minuscule/);
    expect(passwordPolicyError('Assez-Long-SansChiffre')).toMatch(/chiffre/);
    expect(passwordPolicyError('AssezLong12345678')).toMatch(/symbole/);
  });

  it('verifyPassword : robuste aux hash malformés (aucun crash)', async () => {
    expect(await verifyPassword('x', '')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$only')).toBe(false);
    expect(await verifyPassword('x', 'bcrypt$abc$def')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$$')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$AAAA$AAAA')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$' + 'A'.repeat(20) + '$' + 'B'.repeat(2000))).toBe(false);
  });

  it('manifeste : forme stable', () => {
    const m = buildManifest({ publicId: 'SC-2026-ABCDEFGHJK', documentSha256: 'ab'.repeat(32), organizationId: 'o1', issuedAt: new Date('2026-03-01T10:00:00.123Z') });
    expect(canonicalize(m)).toBe(
      '{"certificateId":"SC-2026-ABCDEFGHJK","documentHash":"sha256:' + 'ab'.repeat(32) +
      '","documentVersion":"1","issuedAt":"2026-03-01T10:00:00Z","organizationReference":"o1","schemaVersion":"1"}');
  });
});

// ============================================================================
// Phase 3 — Dates ISO strictes (round-trip)
// ============================================================================
describe('phase 3 — dates ISO strictes', () => {
  // Même schéma que certs.ts et batches.ts
  const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format AAAA-MM-JJ attendu').refine((s) => {
    const d = new Date(s + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return false;
    return d.toISOString().slice(0, 10) === s;
  }, 'Date invalide (round-trip ISO)');
  const valid = (s: string) => dateSchema.safeParse(s).success;

  it('accepte les dates valides', () => {
    expect(valid('2026-01-01')).toBe(true);
    expect(valid('2026-02-28')).toBe(true);
    expect(valid('2026-12-31')).toBe(true);
    expect(valid('2024-02-29')).toBe(true); // 2024 est bissextile
  });

  it('rejette les dates impossibles (normalisées silencieusement par Date)', () => {
    expect(valid('2026-02-30')).toBe(false); // Date parse → 2026-03-02
    expect(valid('2026-02-29')).toBe(false); // 2026 n'est pas bissextile
    expect(valid('2026-13-01')).toBe(false);
    expect(valid('2026-00-01')).toBe(false);
    expect(valid('2026-01-32')).toBe(false);
  });

  it('rejette les formats invalides', () => {
    expect(valid('26-01-01')).toBe(false);
    expect(valid('2026-1-1')).toBe(false);
    expect(valid('01/01/2026')).toBe(false);
    expect(valid('2026/01/01')).toBe(false);
    expect(valid('')).toBe(false);
  });
});

// ============================================================================
// Phase 3 — Détection d'injection de formules CSV
// ============================================================================
describe('phase 3 — détection injection de formules CSV', () => {
  // Même logique que isFormulaInjection() de batches.ts
  const FORMULA_START = /^[=+\-@\t\r]/;
  const PHONE_FORMAT = /^\+[0-9 ()-]{6,20}$/;
  const isFormulaInjection = (field: string, value: string): boolean => {
    if (!value) return false;
    if (field === 'phone' && PHONE_FORMAT.test(value)) return false;
    return FORMULA_START.test(value);
  };

  it('détecte les payloads classiques (= + - @ et tabulation/CR en tête)', () => {
    expect(isFormulaInjection('title', '=1+cmd|calc')).toBe(true);
    expect(isFormulaInjection('title', '+cmd|calc')).toBe(true);
    expect(isFormulaInjection('title', '-1+cmd|calc')).toBe(true); // ← bug historique corrigé
    expect(isFormulaInjection('title', '@SUM(A1:A9)')).toBe(true);
    expect(isFormulaInjection('title', '\t=cmd')).toBe(true);
    expect(isFormulaInjection('title', '\r=cmd')).toBe(true);
  });

  it('accepte les valeurs légitimes', () => {
    expect(isFormulaInjection('title', 'Formation Excel avancé')).toBe(false);
    expect(isFormulaInjection('title', '12, rue des Fleurs')).toBe(false);
    expect(isFormulaInjection('description', 'Une formation de qualité')).toBe(false);
    expect(isFormulaInjection('title', '')).toBe(false);
  });

  it('accepte les numéros de téléphone au format international', () => {
    expect(isFormulaInjection('phone', '+237600000000')).toBe(false);
    expect(isFormulaInjection('phone', '+237 6 00 00 00 00')).toBe(false);
    expect(isFormulaInjection('phone', '+33 1 23 45 67 89')).toBe(false);
  });

  it('rejette le préfixe + sur les champs non-phone', () => {
    expect(isFormulaInjection('title', '+237600000000')).toBe(true);
    expect(isFormulaInjection('external_reference', '+REF-001')).toBe(true);
    expect(isFormulaInjection('signatory_name', '+Dr Smith')).toBe(true);
  });

  it('rejette un + suivi de non-chiffres sur phone', () => {
    // + suivi de lettres → pas un numéro de téléphone valide → détecté comme formule
    expect(isFormulaInjection('phone', '+cmd|calc')).toBe(true);
    expect(isFormulaInjection('phone', '+A1')).toBe(true);
  });
});