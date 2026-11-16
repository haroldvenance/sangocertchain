import { ethers } from 'ethers';
import { readFileSync } from 'node:fs';
import { config } from './config.js';

const abi = JSON.parse(readFileSync(new URL('./abi/CertificateRegistry.json', import.meta.url), 'utf8')).abi;
export class ChainUnavailable extends Error { code = 'BLOCKCHAIN_UNAVAILABLE'; }

export const chainConfigured = () => !!(config.chain.rpcUrl && config.chain.contractAddress && config.chain.privateKey);
export const readConfigured = () => !!(config.chain.rpcUrl && config.chain.contractAddress);

export const certIdHash = (publicId: string) => ethers.id(publicId); // keccak256(utf8)
export const toBytes32 = (hex64: string) => '0x' + hex64.replace(/^0x/, '').replace(/^sha256:/, '');
export const reasonHash = (reason: string) => ethers.id(reason);

let provider: ethers.AbstractProvider | undefined;
function getProvider(): ethers.AbstractProvider {
  if (!config.chain.rpcUrl) throw new ChainUnavailable('RPC non configuré');
  if (provider) return provider;
  const opts = config.chain.chainId ? config.chain.chainId : undefined;
  const mk = (u: string) => new ethers.JsonRpcProvider(u, opts, { staticNetwork: opts ? true : false });
  provider = config.chain.rpcFallbackUrl
    ? new ethers.FallbackProvider([{ provider: mk(config.chain.rpcUrl), priority: 1, weight: 1, stallTimeout: 2000 },
        { provider: mk(config.chain.rpcFallbackUrl), priority: 2, weight: 1 }], opts, { quorum: 1 })
    : mk(config.chain.rpcUrl);
  return provider;
}
let wallet: ethers.NonceManager | undefined;
function getSigner() {
  if (!chainConfigured()) throw new ChainUnavailable('Ancrage non configuré (RPC / contrat / clé)');
  wallet ??= new ethers.NonceManager(new ethers.Wallet(config.chain.privateKey!, getProvider()));
  return wallet;
}
const readContract = () => new ethers.Contract(config.chain.contractAddress!, abi, getProvider());
const writeContract = () => new ethers.Contract(config.chain.contractAddress!, abi, getSigner());

const wrap = async <T>(fn: () => Promise<T>): Promise<T> => {
  try { return await fn(); } catch (e: any) {
    if (e instanceof ChainUnavailable) throw e;
    if (e?.code === 'CALL_EXCEPTION' || e?.code === 'INSUFFICIENT_FUNDS') throw e;
    // Phase 4 : NE PAS détruire le NonceManager (`wallet = undefined`). Cela perdrait
    // le cache de nonce et provoquerait un « nonce too low » au prochain appel.
    // `reset()` vide le cache interne en conservant le signer et son adresse.
    wallet?.reset();
    throw new ChainUnavailable(e?.shortMessage ?? e?.message ?? 'RPC error');
  }
};

export interface OnChainRecord { exists: boolean; revoked: boolean; documentHash: string; manifestHash: string; anchoredAt: number; revokedAt: number }
export const getRecord = (publicId: string): Promise<OnChainRecord> => wrap(async () => {
  const r = await readContract().getCertificate(certIdHash(publicId));
  return { exists: Number(r.status) !== 0, revoked: Number(r.status) === 2, documentHash: r.documentHash, manifestHash: r.manifestHash,
    anchoredAt: Number(r.anchoredAt), revokedAt: Number(r.revokedAt) };
});

export const findAnchorTx = (publicId: string): Promise<{ hash: string; block: number } | null> => wrap(async () => {
  const c = readContract();
  const logs = await c.queryFilter(c.filters.CertificateAnchored(certIdHash(publicId)), 0, 'latest');
  return logs.length ? { hash: logs[0].transactionHash, block: logs[0].blockNumber } : null;
});

export const submitAnchor = (publicId: string, docHash: string, manifestHash: string) => wrap(async () => {
  const tx = await writeContract().anchorCertificate(certIdHash(publicId), toBytes32(docHash), toBytes32(manifestHash));
  return tx.hash as string;
});
export const submitRevoke = (publicId: string, reason: string) => wrap(async () => {
  const tx = await writeContract().revokeCertificate(certIdHash(publicId), reasonHash(reason));
  return tx.hash as string;
});

export type TxState = { state: 'PENDING' } | { state: 'FAILED' } | { state: 'MINED'; block: number; confirmations: number; eventOk: boolean };
export const txState = (hash: string, event: 'CertificateAnchored' | 'CertificateRevoked', publicId: string): Promise<TxState> => wrap(async () => {
  const p = getProvider();
  const rc = await p.getTransactionReceipt(hash);
  if (!rc) return { state: 'PENDING' } as TxState;
  if (rc.status === 0) return { state: 'FAILED' } as TxState;
  const head = await p.getBlockNumber();
  const iface = new ethers.Interface(abi);
  const want = certIdHash(publicId);
  const eventOk = rc.logs.some((l) => {
    if (l.address.toLowerCase() !== config.chain.contractAddress!.toLowerCase()) return false;
    try { const parsed = iface.parseLog(l); return parsed?.name === event && parsed.args[0] === want; } catch { return false; }
  });
  return { state: 'MINED', block: rc.blockNumber, confirmations: Math.max(0, head - rc.blockNumber + 1), eventOk } as TxState;
});

export async function chainHealth() {
  if (!readConfigured()) return { configured: false as const };
  try { const n = await getProvider().getBlockNumber(); return { configured: true as const, ok: true, block: n, canSign: chainConfigured() }; }
  catch (e: any) { return { configured: true as const, ok: false, error: String(e?.message ?? e).slice(0, 120) }; }
}
export async function networkChainId(): Promise<number | null> {
  try { return Number((await getProvider().getNetwork()).chainId); } catch { return config.chain.chainId ?? null; }
}