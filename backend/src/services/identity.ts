/**
 * Identité GLOBALE des bénéficiaires.
 *
 *   persons            : fiche unique par personne (identifiant BEN-xxxxxx)
 *   beneficiaries      : enregistrement d'UN organisme, rattaché à une personne (person_id)
 *   identity_reviews   : demandes « même personne ? » — jamais de fusion automatique
 *
 * Règles :
 *   • même nom (clé insensible casse/accents/ordre) ET même date de naissance → MÊME personne : on RATTACHE, on ne crée pas ;
 *   • même nom, date différente (ou inconnue sur la fiche existante)          → HOMONYME : confirmation explicite requise ;
 *   • date de naissance absente : on crée une nouvelle fiche (pas de blocage) ;
 *   • confidentialité : un organisme ne voit JAMAIS les données d'une personne qu'il n'a pas rattachée
 *     (nom masqué + identifiant + jeton de rapprochement signé, courte durée, lié à l'utilisateur).
 */
import { sys, type Q } from '../db.js';
import { AppError, E } from '../errors.js';
import { audit } from '../audit.js';
import { enqueue } from '../jobs.js';
import { config } from '../config.js';
import { randomToken, sha256Hex } from '../crypto.js';
import { isValidBirthDate, maskName, signMatchToken, verifyMatchToken } from '../identity.js';

export interface Actor { orgId: string; userId: string | null; ip?: string }

export interface Candidate {
  matchToken: string;
  identifier: string;
  maskedName: string;
  linkedToMyOrg: boolean;
  beneficiaryId: string | null;
}
export type IdentityCheck =
  | { status: 'NONE' }
  | { status: 'SAME_PERSON'; candidates: Candidate[] }
  | { status: 'HOMONYM'; candidates: Candidate[] };

export interface NewBeneficiary {
  firstName: string; 
  lastName: string; 
  birthDate?: string; // <-- Rendu optionnel
  email?: string; 
  phone?: string; 
  externalReference?: string;
  homonymConfirmed?: boolean;
}

const dupError = (check: IdentityCheck) =>
  new AppError(409, 'BENEFICIARY_DUPLICATE',
    'Cette personne existe déjà sur la plateforme : rattachez-la à votre organisme au lieu de créer une nouvelle fiche.',
    check.status === 'NONE' ? undefined : { matches: check.candidates });

const homonymError = (check: IdentityCheck) =>
  new AppError(409, 'HOMONYM_NOT_CONFIRMED',
    'Une personne portant le même nom existe : confirmez explicitement qu’il s’agit d’une personne différente.',
    check.status === 'NONE' ? undefined : { matches: check.candidates });

interface PersonRow { id: string; identifier: string; first_name: string; last_name: string; birth_date: string | null; my_id: string | null }

async function findByKey(c: Q, first: string, last: string, orgId: string): Promise<PersonRow[]> {
  return (await c.query(
    `SELECT p.id, p.identifier, p.first_name, p.last_name, p.birth_date::text AS birth_date,
            (SELECT b.id FROM beneficiaries b WHERE b.person_id = p.id AND b.organization_id = $3) AS my_id
       FROM persons p
      WHERE p.status = 'ACTIVE' AND p.identity_key = identity_key($1, $2)
      ORDER BY p.created_at`, [first, last, orgId])).rows;
}

function toCheck(rows: PersonRow[], birth: string | undefined, a: Actor): IdentityCheck {
  // Si pas de date de naissance fournie, on ne peut pas confirmer "même personne".
  // On considère qu'il n'y a pas de correspondance exacte (NONE).
  if (!birth) return { status: 'NONE' };

  const cand = (r: PersonRow, kind: 'S' | 'H'): Candidate => ({
    matchToken: signMatchToken({ personId: r.id, orgId: a.orgId, userId: a.userId ?? '', kind }),
    identifier: r.identifier,
    maskedName: maskName(r.first_name, r.last_name),
    linkedToMyOrg: !!r.my_id,
    beneficiaryId: r.my_id,
  });
  const same = rows.filter((r) => r.birth_date === birth);
  if (same.length) return { status: 'SAME_PERSON', candidates: same.map((r) => cand(r, 'S')) };
  if (rows.length) return { status: 'HOMONYM', candidates: rows.map((r) => cand(r, 'H')) };
  return { status: 'NONE' };
}

/** Contrôle d'identité (lecture seule). Trace les correspondances (anti-énumération). */
export async function checkIdentity(a: Actor, first: string, last: string, birth: string | undefined): Promise<IdentityCheck> {
  return sys(async (c) => {
    const res = toCheck(await findByKey(c, first, last, a.orgId), birth, a);
    if (res.status !== 'NONE')
      await audit(c, { actor: a.userId, orgId: a.orgId, action: 'identity.check', result: res.status, ip: a.ip, metadata: { candidates: res.candidates.length } });
    return res;
  });
}

async function insertLink(c: Q, a: Actor, personId: string, d: { firstName: string; lastName: string; email?: string; phone?: string; externalReference?: string }): Promise<string> {
  if (d.email && (await c.query(`SELECT 1 FROM beneficiaries WHERE organization_id=$1 AND email=$2`, [a.orgId, d.email])).rowCount)
    throw E.conflict('Un bénéficiaire avec cet e-mail existe déjà.');
  return (await c.query(
    `INSERT INTO beneficiaries(organization_id, person_id, first_name, last_name, email, phone, external_reference)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [a.orgId, personId, d.firstName, d.lastName, d.email ?? null, d.phone ?? null, d.externalReference ?? null])).rows[0].id;
}

/** Création d'une NOUVELLE personne + rattachement à l'organisme (règles d'identité appliquées côté serveur). */
export async function createBeneficiary(a: Actor, b: NewBeneficiary): Promise<{ id: string; identifier: string }> {
  try {
    return await sys(async (c) => {
      // Sérialise les créations concurrentes de la même identité (l'index unique reste la garantie finale).
      const key = (await c.query(`SELECT identity_key($1,$2) AS k`, [b.firstName, b.lastName])).rows[0].k as string;
      if (!key) throw E.validation([{ field: 'lastName', message: 'Nom invalide.' }]);
      await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`identity:${key}`]);

      // Si une date de naissance est fournie, on vérifie l'identité. Sinon, on crée directement.
      if (b.birthDate) {
        const check = toCheck(await findByKey(c, b.firstName, b.lastName, a.orgId), b.birthDate, a);
        if (check.status === 'SAME_PERSON') throw dupError(check);
        if (check.status === 'HOMONYM' && !b.homonymConfirmed) throw homonymError(check);
      }

      const p = (await c.query(
        `INSERT INTO persons(first_name, last_name, birth_date, identity_key) VALUES ($1,$2,$3,$4) RETURNING id, identifier`,
        [b.firstName, b.lastName, b.birthDate || null, key])).rows[0];
      const id = await insertLink(c, a, p.id, b);
      await audit(c, {
        actor: a.userId, orgId: a.orgId, action: 'beneficiary.create', resourceType: 'beneficiary', resourceId: id, ip: a.ip,
        metadata: { personId: p.id, identifier: p.identifier, homonymConfirmed: b.homonymConfirmed },
      });
      return { id, identifier: p.identifier as string };
    });
  } catch (e: any) {
    // Course perdue contre une création concurrente identique : l'index unique a tranché.
    if (e?.code === '23505' && String(e.constraint ?? '').includes('persons_identity_uq'))
      throw new AppError(409, 'BENEFICIARY_DUPLICATE', 'Cette personne existe déjà sur la plateforme : rattachez-la à votre organisme.');
    throw e;
  }
}

/** Rattachement EXPLICITE d'une personne existante (jeton « même personne » uniquement). */
export async function linkPerson(a: Actor, matchToken: string): Promise<{ id: string; identifier: string }> {
  const { personId, kind } = verifyMatchToken(matchToken, { orgId: a.orgId, userId: a.userId ?? '' });
  if (kind !== 'S')
    throw new AppError(409, 'LINK_NOT_ALLOWED', 'Un homonyme ne peut pas être rattaché : demandez une vérification d’identité.');
  return sys(async (c) => {
    const p = (await c.query(`SELECT id, identifier, first_name, last_name FROM persons WHERE id=$1 AND status='ACTIVE'`, [personId])).rows[0];
    if (!p) throw new AppError(404, 'MATCH_NOT_FOUND', 'Correspondance introuvable ou expirée. Relancez la vérification.');
    const existing = (await c.query(`SELECT id FROM beneficiaries WHERE organization_id=$1 AND person_id=$2`, [a.orgId, personId])).rows[0];
    if (existing) return { id: existing.id as string, identifier: p.identifier as string }; // idempotent
    const id = await insertLink(c, a, personId, { firstName: p.first_name, lastName: p.last_name });
    await audit(c, { actor: a.userId, orgId: a.orgId, action: 'beneficiary.link', resourceType: 'beneficiary', resourceId: id, ip: a.ip, metadata: { personId, identifier: p.identifier } });
    return { id, identifier: p.identifier as string };
  });
}

/** Demande « même personne ? » : n'a AUCUN effet tant qu'un administrateur plateforme n'a pas statué. */
export async function requestReview(a: Actor, d: { matchToken: string; firstName: string; lastName: string; birthDate: string }): Promise<{ id: string }> {
  const { personId } = verifyMatchToken(d.matchToken, { orgId: a.orgId, userId: a.userId ?? '' }); // S ou H
  return sys(async (c) => {
    const p = (await c.query(`SELECT 1 FROM persons WHERE id=$1 AND status='ACTIVE'`, [personId])).rowCount;
    if (!p) throw new AppError(404, 'MATCH_NOT_FOUND', 'Correspondance introuvable ou expirée. Relancez la vérification.');
    try {
      const id = (await c.query(
        `INSERT INTO identity_reviews(requested_by_org, requested_by_user, submitted_first_name, submitted_last_name, submitted_birth_date, existing_person_id)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [a.orgId, a.userId, d.firstName, d.lastName, d.birthDate, personId])).rows[0].id as string;
      await audit(c, { actor: a.userId, orgId: a.orgId, action: 'identity.review_requested', resourceType: 'identity_review', resourceId: id, ip: a.ip });
      return { id };
    } catch (e: any) {
      if (e?.code === '23505') throw E.conflict('Une demande de vérification est déjà en cours pour cette personne.');
      throw e;
    }
  });
}

// ------------------------------------------------------------------ administration plateforme
export async function listReviews(done: boolean) {
  return sys(async (c) => (await c.query(
    `SELECT r.id, r.status, r.created_at AS "createdAt", r.decision_note AS note,
            jsonb_build_object('orgName', COALESCE(o.trade_name, o.legal_name), 'userEmail', u.email) AS "requestedBy",
            jsonb_build_object('firstName', r.submitted_first_name, 'lastName', r.submitted_last_name, 'birthDate', r.submitted_birth_date::text) AS submitted,
            jsonb_build_object('identifier', p.identifier, 'firstName', p.first_name, 'lastName', p.last_name, 'birthDate', p.birth_date::text,
              'organizations', COALESCE((SELECT jsonb_agg(DISTINCT COALESCE(o2.trade_name, o2.legal_name)) FROM beneficiaries b JOIN organizations o2 ON o2.id=b.organization_id WHERE b.person_id=p.id), '[]'::jsonb),
              'certificates', (SELECT count(*)::int FROM certificates ce JOIN beneficiaries b ON b.id=ce.beneficiary_id WHERE b.person_id=p.id AND ce.business_status='ISSUED')) AS existing
       FROM identity_reviews r
       JOIN organizations o ON o.id=r.requested_by_org
       LEFT JOIN users u ON u.id=r.requested_by_user
       JOIN persons p ON p.id=r.existing_person_id
      WHERE ${done ? `r.status <> 'PENDING'` : `r.status = 'PENDING'`}
      ORDER BY r.created_at DESC LIMIT 200`)).rows);
}

/**
 * Décision d'un administrateur.
 *   MERGE     : même personne → l'organisme demandeur est rattaché à la fiche EXISTANTE (aucune donnée n'est écrasée).
 *   DIFFERENT : personnes distinctes (homonymes) → l'organisme peut créer la fiche avec confirmation explicite.
 */
export async function resolveReview(adminUserId: string, id: string, decision: 'MERGE' | 'DIFFERENT', note: string | undefined, ip?: string) {
  return sys(async (c) => {
    const r = (await c.query(`SELECT * FROM identity_reviews WHERE id=$1 FOR UPDATE`, [id])).rows[0];
    if (!r) throw E.notFound('Demande');
    if (r.status !== 'PENDING') throw E.conflict('Cette demande a déjà été traitée.');
    let beneficiaryId: string | null = null;
    if (decision === 'MERGE') {
      const p = (await c.query(`SELECT id, status FROM persons WHERE id=$1`, [r.existing_person_id])).rows[0];
      if (!p || p.status !== 'ACTIVE') throw E.conflict('La fiche existante n’est plus active.');
      const ex = (await c.query(`SELECT id FROM beneficiaries WHERE organization_id=$1 AND person_id=$2`, [r.requested_by_org, p.id])).rows[0];
      beneficiaryId = ex?.id ?? await insertLink(c, { orgId: r.requested_by_org, userId: adminUserId }, p.id, { firstName: r.submitted_first_name, lastName: r.submitted_last_name });
    }
    await c.query(`UPDATE identity_reviews SET status=$2, decision_note=$3, resolved_by=$4, resolved_at=now() WHERE id=$1`,
      [id, decision === 'MERGE' ? 'MERGED' : 'REJECTED', note ?? null, adminUserId]);
    await audit(c, { actor: adminUserId, orgId: null, action: 'identity.review_resolved', resourceType: 'identity_review', resourceId: id, ip, metadata: { decision, requestedByOrg: r.requested_by_org } });
    await audit(c, { actor: adminUserId, orgId: r.requested_by_org, action: 'identity.review_resolved', resourceType: 'identity_review', resourceId: id, ip, metadata: { decision, beneficiaryId } });
    const u = r.requested_by_user ? (await c.query(`SELECT email FROM users WHERE id=$1`, [r.requested_by_user])).rows[0] : null;
    if (u?.email)
      await enqueue(c, 'NOTIFY_EMAIL', { orgId: r.requested_by_org, to: u.email, template: 'identity_review_resolved', data: { decision, name: `${r.submitted_first_name} ${r.submitted_last_name}`, note: note ?? '' } }, { dedupeKey: `notify:identity:${id}` });
    return { ok: true, beneficiaryId };
  });
}

// ------------------------------------------------------------------ accès à l'espace personnel
/**
 * Crée l'invitation à l'espace personnel de la personne rattachée à ce bénéficiaire.
 * Un compte est PAR PERSONNE : s'il est déjà actif (par un autre organisme ou non), aucune invitation n'est nécessaire.
 */
export async function inviteBeneficiary(a: Actor, beneficiaryId: string, orgName: string): Promise<{ identifier: string; activationUrl: string; emailSent: boolean; emailQueued: boolean }> {
  return sys(async (c) => {
    const b = (await c.query(
      `SELECT b.person_id, b.email, p.identifier, p.first_name, p.last_name
         FROM beneficiaries b JOIN persons p ON p.id=b.person_id WHERE b.id=$1 AND b.organization_id=$2`, [beneficiaryId, a.orgId])).rows[0];
    if (!b) throw E.notFound('Bénéficiaire');
    const acc = (await c.query(`SELECT status FROM person_accounts WHERE person_id=$1 FOR UPDATE`, [b.person_id])).rows[0];
    if (acc?.status === 'ACTIVE') throw new AppError(409, 'ACCOUNT_ALREADY_ACTIVE', 'Cette personne a déjà un espace personnel actif : ses certificats y apparaissent automatiquement.');
    if (acc?.status === 'SUSPENDED') throw new AppError(409, 'ACCOUNT_SUSPENDED', 'L’accès de cette personne est suspendu. Contactez SANGOTECH.');
    if (!acc) await c.query(`INSERT INTO person_accounts(person_id, email) VALUES ($1,$2)`, [b.person_id, b.email]);
    else if (b.email) await c.query(`UPDATE person_accounts SET email=COALESCE(email,$2), updated_at=now() WHERE person_id=$1`, [b.person_id, b.email]);

    // Un seul lien valide à la fois : on révoque les précédents.
    await c.query(`UPDATE person_activation_tokens SET revoked_at=now() WHERE person_id=$1 AND used_at IS NULL AND revoked_at IS NULL`, [b.person_id]);
    const token = randomToken(32);
    await c.query(
      `INSERT INTO person_activation_tokens(person_id, organization_id, token_hash, expires_at, created_by)
       VALUES ($1,$2,$3, now() + make_interval(days => $4), $5)`, [b.person_id, a.orgId, sha256Hex(token), config.limits.portalActivationDays, a.userId]);
    await audit(c, { actor: a.userId, orgId: a.orgId, action: 'beneficiary.account_invite', resourceType: 'beneficiary', resourceId: beneficiaryId, ip: a.ip, metadata: { identifier: b.identifier } });

    const activationUrl = `${config.publicBaseUrl}/espace/activation/${token}`;
    let emailQueued = false;
    if (b.email) {
      await enqueue(c, 'NOTIFY_EMAIL', { orgId: a.orgId, to: b.email, template: 'portal_activation', data: { org: orgName, identifier: b.identifier, name: `${b.first_name} ${b.last_name}`, token, days: config.limits.portalActivationDays } });
      emailQueued = true;
    }
    // emailSent reste présent pour compatibilité ; emailQueued décrit le statut réel.
    return { identifier: b.identifier as string, activationUrl, emailSent: emailQueued, emailQueued };
  });
}

// ------------------------------------------------------------------ import en masse
export interface RowIdentity { status: 'NONE' | 'SAME_PERSON' | 'HOMONYM'; identifier?: string }

/** Statut d'identité d'une ligne d'import (lecture seule, sans jeton ni donnée d'un autre organisme). */
export async function previewIdentity(orgId: string, first: string, last: string, birth: string | undefined): Promise<RowIdentity> {
  if (!birth) return { status: 'NONE' };
  return sys(async (c) => {
    const rows = await findByKey(c, first, last, orgId);
    const same = rows.find((r) => r.birth_date === birth);
    if (same) return { status: 'SAME_PERSON', identifier: same.identifier };
    return rows.length ? { status: 'HOMONYM' } : { status: 'NONE' };
  });
}

/**
 * Résout le bénéficiaire d'une ligne d'import au moment du traitement :
 * nouvelle personne → créée ; même personne (nom + date) → rattachée ; homonyme → refus (jamais de choix implicite).
 */
export async function ensureBeneficiary(a: Actor, b: Omit<NewBeneficiary, 'homonymConfirmed'>): Promise<{ id: string; identifier: string }> {
  try {
    return await sys(async (c) => {
      const key = (await c.query(`SELECT identity_key($1,$2) AS k`, [b.firstName, b.lastName])).rows[0].k as string;
      await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`identity:${key}`]);
      
      // Si pas de date de naissance, on crée directement une nouvelle personne
      if (!b.birthDate) {
        const p = (await c.query(`INSERT INTO persons(first_name, last_name, birth_date, identity_key) VALUES ($1,$2,$3,$4) RETURNING id, identifier`, [b.firstName, b.lastName, null, key])).rows[0];
        const id = await insertLink(c, a, p.id, b);
        await audit(c, { actor: a.userId, orgId: a.orgId, action: 'beneficiary.create', resourceType: 'beneficiary', resourceId: id, ip: a.ip, metadata: { personId: p.id, identifier: p.identifier, via: 'import' } });
        return { id, identifier: p.identifier as string };
      }

      const rows = await findByKey(c, b.firstName, b.lastName, a.orgId);
      const same = rows.find((r) => r.birth_date === b.birthDate);
      if (same) {
        if (same.my_id) return { id: same.my_id, identifier: same.identifier };
        const id = await insertLink(c, a, same.id, b);
        await audit(c, { actor: a.userId, orgId: a.orgId, action: 'beneficiary.link', resourceType: 'beneficiary', resourceId: id, ip: a.ip, metadata: { personId: same.id, identifier: same.identifier, via: 'import' } });
        return { id, identifier: same.identifier };
      }
      if (rows.length) throw new AppError(409, 'CSV_IDENTITY_HOMONYM', 'Un homonyme existe (même nom, autre date de naissance) : créez d’abord la fiche dans « Bénéficiaires » en confirmant l’homonymie.');
      const p = (await c.query(`INSERT INTO persons(first_name, last_name, birth_date, identity_key) VALUES ($1,$2,$3,$4) RETURNING id, identifier`, [b.firstName, b.lastName, b.birthDate, key])).rows[0];
      const id = await insertLink(c, a, p.id, b);
      await audit(c, { actor: a.userId, orgId: a.orgId, action: 'beneficiary.create', resourceType: 'beneficiary', resourceId: id, ip: a.ip, metadata: { personId: p.id, identifier: p.identifier, via: 'import' } });
      return { id, identifier: p.identifier as string };
    });
  } catch (e: any) {
    if (e?.code === '23505' && String(e.constraint ?? '').includes('persons_identity_uq')) throw new AppError(409, 'BENEFICIARY_DUPLICATE', 'Création concurrente de la même personne : réessayez.');
    throw e;
  }
}
