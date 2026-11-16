import { sys } from '../db.js';
import { config } from '../config.js';
import { PUBLIC_ID_RE, publicKeyPemFor } from '../crypto.js';
import { ChainUnavailable, getRecord, readConfigured, toBytes32 } from '../chain.js';
import { LruCache } from '../lru.js';

export type VerifyStatus = 'AUTHENTIC_ACTIVE' | 'REVOKED' | 'REPLACED' | 'PENDING' | 'ALTERED' | 'UNKNOWN' | 'UNAVAILABLE';
export interface VerifyResult {
  status: VerifyStatus; publicId?: string; integrity: 'CONFIRMED' | 'ALTERED' | 'NOT_CHECKED'; reason?: string;
  issuer?: string; certificateType?: string; issueDate?: string; beneficiaryName?: string; replacedBy?: string;
  proof?: { anchorStatus: string; transactionHash?: string | null; explorerUrl?: string | null; anchoredAt?: string | null; contractAddress?: string | null };
  checkedAt: string;
}

interface CacheEntry { until: number; hash: string; revoked: boolean }
/** Cache LRU borné (1000 entrées max, TTL 60 s géré par la valeur `until`). */
const liveCache = new LruCache<string, CacheEntry>(1000);
const LIVE_CACHE_MAX = 1000;
/** Exposé pour les tests : taille actuelle du cache. */
export const __liveCacheSize = () => liveCache.size;
export { LIVE_CACHE_MAX };

export async function verifyCertificate(publicId: string, fileHashHex?: string, channel = 'WEB'): Promise<VerifyResult> {
  const now = new Date().toISOString();
  const unknown = (reason?: string): VerifyResult => ({ status: 'UNKNOWN', integrity: 'NOT_CHECKED', reason, checkedAt: now });
  if (!PUBLIC_ID_RE.test(publicId)) return unknown();

  const row = await sys(async (c) => (await c.query(
    `SELECT c.id, c.organization_id, c.public_id, c.business_status, c.issue_date, c.replaced_by_certificate_id,
            o.legal_name, o.trade_name, o.disclose_beneficiary_name, ct.name AS type_name, b.first_name, b.last_name,
            d.sha256_hash, a.anchor_status, a.transaction_hash, a.confirmed_at, a.contract_address, r.public_id AS replaced_public_id
     FROM certificates c JOIN organizations o ON o.id=c.organization_id JOIN certificate_types ct ON ct.id=c.certificate_type_id
     JOIN beneficiaries b ON b.id=c.beneficiary_id
     LEFT JOIN certificate_documents d ON d.certificate_id=c.id AND d.is_final
     LEFT JOIN blockchain_anchors a ON a.certificate_id=c.id
     LEFT JOIN certificates r ON r.id=c.replaced_by_certificate_id
     WHERE c.public_id=$1`, [publicId])).rows[0]);
  const log = (outcome: string, r: any) => sys((c) => c.query(
    `INSERT INTO verification_events(organization_id, certificate_id, channel, outcome) VALUES ($1,$2,$3,$4)`,
    [r?.organization_id ?? null, r?.id ?? null, channel, outcome])).catch(() => undefined);

  if (!row || !['ISSUED', 'REVOKED', 'REPLACED'].includes(row.business_status)) { await log('UNKNOWN', row); return unknown(); }

  const base: VerifyResult = {
    status: 'PENDING', publicId: row.public_id, integrity: 'NOT_CHECKED', issuer: row.trade_name || row.legal_name,
    certificateType: row.type_name, issueDate: row.issue_date,
    beneficiaryName: row.disclose_beneficiary_name ? `${row.first_name} ${row.last_name}` : undefined,
    proof: { anchorStatus: row.anchor_status ?? 'PENDING', transactionHash: row.transaction_hash, contractAddress: row.contract_address,
      explorerUrl: row.transaction_hash && config.chain.explorerTxUrl ? config.chain.explorerTxUrl + row.transaction_hash : null,
      anchoredAt: row.confirmed_at?.toISOString?.() ?? null },
    checkedAt: now,
  };
  if (fileHashHex) base.integrity = fileHashHex.toLowerCase() === row.sha256_hash ? 'CONFIRMED' : 'ALTERED';

  let status: VerifyStatus;
  if (row.business_status === 'REVOKED') status = 'REVOKED';
  else if (row.business_status === 'REPLACED') { status = 'REPLACED'; base.replacedBy = row.replaced_public_id; }
  else if (row.anchor_status !== 'CONFIRMED') status = 'PENDING';
  else {
    status = 'AUTHENTIC_ACTIVE';
    if (config.chain.verifyLive) {
      try {
        if (!readConfigured()) throw new ChainUnavailable('non configuré');
        let hit = liveCache.get(publicId);
        if (!hit || hit.until < Date.now()) {
          const rec = await Promise.race([
            getRecord(publicId),
            new Promise<never>((_, rej) => setTimeout(() => rej(new ChainUnavailable('timeout')), 4000)),
          ]);
          if (!rec.exists) { status = 'UNAVAILABLE'; base.reason = 'PROOF_MISMATCH'; }
          else {
            hit = { until: Date.now() + 60_000, hash: rec.documentHash.toLowerCase(), revoked: rec.revoked };
            liveCache.set(publicId, hit);
          }
        }
        if (hit && status === 'AUTHENTIC_ACTIVE') {
          if (hit.hash !== toBytes32(row.sha256_hash)) { status = 'UNAVAILABLE'; base.reason = 'PROOF_MISMATCH'; }
          else if (hit.revoked) { status = 'REVOKED'; }
        }
      } catch { status = 'UNAVAILABLE'; base.reason = 'BLOCKCHAIN_UNAVAILABLE'; }
    }
  }
  if (base.integrity === 'ALTERED') { base.reason = 'DOCUMENT_HASH_MISMATCH'; status = 'ALTERED'; }
  base.status = status;
  await log(status, row);
  return base;
}

export async function findPublicIdByHash(hashHex: string): Promise<string | null> {
  return sys(async (c) => (await c.query(
    `SELECT c.public_id FROM certificate_documents d JOIN certificates c ON c.id=d.certificate_id
     WHERE d.sha256_hash=$1 AND d.is_final LIMIT 1`,
    [hashHex.toLowerCase()])).rows[0]?.public_id ?? null);
}

/**
 * Dossier de preuve complet d'un certificat.
 *
 * Phase 5 : retourne la clé publique correspondant au `signing_key_id` du
 * certificat (et non la clé courante). Cela permet de vérifier un ancien
 * manifeste après une rotation de clé, tant que la clé publique a été
 * archivée dans `MANIFEST_SIGNING_PUBLIC_KEYS_JSON`.
 *
 * `publicKeyAvailable: false` signale qu'une clé archivée est manquante — le
 * vérificateur peut alors choisir de refuser la vérification ou de la
 * signaler comme « preuve partielle ».
 */
export async function proofBundle(publicId: string) {
  const r = await sys(async (c) => (await c.query(
    `SELECT a.*, d.sha256_hash, c.business_status FROM blockchain_anchors a JOIN certificates c ON c.id=a.certificate_id
     LEFT JOIN certificate_documents d ON d.certificate_id=c.id AND d.is_final WHERE c.public_id=$1`,
    [publicId])).rows[0]);
  if (!r || !['ISSUED', 'REVOKED', 'REPLACED'].includes(r.business_status)) return null;

  let publicKeyPemValue = '';
  try { publicKeyPemValue = publicKeyPemFor(r.signing_key_id); }
  catch { publicKeyPemValue = ''; } // clé archivée absente — signal explicite au client

  return {
    certificateId: publicId,
    documentSha256: r.sha256_hash,
    manifest: JSON.parse(r.manifest_canonical),
    manifestCanonical: r.manifest_canonical,
    manifestSha256: r.manifest_hash,
    manifestSignature: {
      algorithm: 'Ed25519',
      keyId: r.signing_key_id,
      value: r.manifest_signature,
      publicKeyPem: publicKeyPemValue,
      publicKeyAvailable: publicKeyPemValue.length > 0,
    },
    blockchain: {
      status: r.anchor_status,
      chainId: r.network_id,
      contractAddress: r.contract_address,
      certIdHash: r.certificate_id_hash,
      transactionHash: r.transaction_hash,
      blockNumber: r.block_number,
      explorerUrl: r.transaction_hash && config.chain.explorerTxUrl ? config.chain.explorerTxUrl + r.transaction_hash : null,
    },
    howToVerify:
      'sha256(fichier PDF) = documentSha256 ; sha256(manifestCanonical) = manifestSha256 ; ' +
      'vérifier la signature Ed25519 avec la clé publique correspondant à keyId (champ publicKeyPem) ; ' +
      'lire getCertificate(keccak256(certificateId)) sur le contrat pour confirmer l\'ancrage on-chain.',
  };
}