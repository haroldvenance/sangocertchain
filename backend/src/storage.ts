import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand, CreateBucketCommand } from '@aws-sdk/client-s3';
import { config } from './config.js';
import { E } from './errors.js';
import { log } from './logger.js';

const s3 = new S3Client({
  region: config.s3.region, endpoint: config.s3.endpoint, forcePathStyle: config.s3.forcePathStyle,
  credentials: { accessKeyId: config.s3.accessKeyId, secretAccessKey: config.s3.secretAccessKey },
});

// --- État de santé avec injection de check (Phase 5)
export const __storageHealthCalls = { count: 0 };
export const __storageHealthCache = { value: null as boolean | null, until: 0 };
const HEALTH_CACHE_MS = 30_000;

type StorageCheckFn = () => Promise<boolean>;
let _checkFn: StorageCheckFn = async () => {
  await s3.send(new HeadBucketCommand({ Bucket: config.s3.bucket }));
  return true;
};

/**
 * Injecte une fonction de vérification de santé. Utilisé par les tests pour
 * simuler succès/échec/expiration sans dépendre d'un bucket réel.
 *
 * @example
 *   __setStorageCheckFn(async () => true);   // succès
 *   __setStorageCheckFn(async () => { throw new Error('down'); }); // échec
 *   __setStorageCheckFn(() => Promise.resolve(false)); // échec explicite
 */
export function __setStorageCheckFn(fn: StorageCheckFn): void {
  _checkFn = fn;
}

export function __resetStorageCheckFn(): void {
  _checkFn = async () => {
    await s3.send(new HeadBucketCommand({ Bucket: config.s3.bucket }));
    return true;
  };
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  try {
    await s3.send(new PutObjectCommand({ Bucket: config.s3.bucket, Key: key, Body: body, ContentType: contentType, ServerSideEncryption: config.s3.endpoint ? undefined : 'AES256' }));
  } catch { throw E.storage(); }
}
export async function getObject(key: string): Promise<Buffer> {
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: config.s3.bucket, Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  } catch { throw E.storage(); }
}
export async function deleteObject(key: string): Promise<void> {
  try { await s3.send(new DeleteObjectCommand({ Bucket: config.s3.bucket, Key: key })); }
  catch { throw E.storage(); }
}
export async function ensureBucket(): Promise<void> {
  try { await s3.send(new HeadBucketCommand({ Bucket: config.s3.bucket })); }
  catch { await s3.send(new CreateBucketCommand({ Bucket: config.s3.bucket })); }
}

/**
 * Vérifie la santé S3. Cache de 30 s sur succès ; les échecs ne sont PAS cachés
 * (le prochain appel refera un vrai check pour détecter la reprise rapidement).
 * Le check lui-même est injectable via `__setStorageCheckFn()` (tests).
 */
export async function storageHealthy(): Promise<boolean> {
  const now = Date.now();
  if (__storageHealthCache.value !== null && __storageHealthCache.until > now) {
    return __storageHealthCache.value;
  }
  __storageHealthCalls.count++;
  try {
    const ok = await _checkFn();
    __storageHealthCache.value = ok;
    __storageHealthCache.until = now + HEALTH_CACHE_MS;
    return ok;
  } catch (e: any) {
    log.warn('storage_health_failed', { err: String(e?.message ?? e).slice(0, 200) });
    return false;
  }
}
