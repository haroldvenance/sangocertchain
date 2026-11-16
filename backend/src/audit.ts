import type { Q } from './db.js';
import { canonicalize, sha256Hex } from './crypto.js';
import { sys } from './db.js';

export interface AuditEvent {
  actor?: string | null;
  orgId?: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  result?: string;
  ip?: string;
  ua?: string;
  metadata?: Record<string, unknown>;
}

export async function audit(c: Q, e: AuditEvent): Promise<void> {
  const chainKey = e.orgId ?? 'system';
  await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`audit_chain:${chainKey}`]);
  const state = (await c.query(`SELECT last_hash FROM audit_chain_state WHERE chain_key = $1`, [chainKey])).rows[0];
  const prevHash = (state?.last_hash as string | undefined) ?? 'GENESIS';
  const content = {
    actor: e.actor ?? null,
    orgId: e.orgId ?? null,
    action: e.action,
    resourceType: e.resourceType ?? null,
    resourceId: e.resourceId ?? null,
    result: e.result ?? 'SUCCESS',
    ip: e.ip ?? null,
    ua: e.ua ? e.ua.slice(0, 200) : null,
    metadata: e.metadata ?? {},
  };
  const rowHash = sha256Hex(prevHash + '|' + canonicalize(content));
  const ins = await c.query(
    `INSERT INTO audit_logs(actor_user_id, organization_id, action, resource_type, resource_id, result, ip_address, user_agent, metadata, prev_hash, row_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [e.actor ?? null, e.orgId ?? null, e.action, e.resourceType ?? null, e.resourceId ?? null,
     e.result ?? 'SUCCESS', e.ip ?? null, content.ua, JSON.stringify(e.metadata ?? {}), prevHash, rowHash]);
  await c.query(
    `INSERT INTO audit_chain_state(chain_key, last_hash, last_id) VALUES ($1,$2,$3)
     ON CONFLICT (chain_key) DO UPDATE SET last_hash = EXCLUDED.last_hash, last_id = EXCLUDED.last_id, updated_at = now()`,
    [chainKey, rowHash, ins.rows[0].id]);
}

export interface AuditChainReport {
  chainKey: string;
  ok: boolean;
  rowsChecked: number;
  firstBrokenId?: number;
}

export async function verifyAuditChain(orgId: string | null = null): Promise<AuditChainReport> {
  const chainKey = orgId ?? 'system';
  return sys(async (c) => {
    const rows = (await c.query(
      `SELECT id, actor_user_id, organization_id, action, resource_type, resource_id, result, ip_address, user_agent, metadata, prev_hash, row_hash
       FROM audit_logs
       WHERE COALESCE(organization_id::text, 'system') = $1 AND row_hash IS NOT NULL
       ORDER BY id ASC`, [chainKey])).rows;
    let isFirst = true;
    let expected: string | undefined = undefined;
    for (const r of rows) {
      if (!isFirst && r.prev_hash !== expected) {
        return { chainKey, ok: false, rowsChecked: rows.length, firstBrokenId: r.id };
      }
      const content = {
        actor: r.actor_user_id, orgId: r.organization_id, action: r.action,
        resourceType: r.resource_type, resourceId: r.resource_id, result: r.result,
        ip: r.ip_address, ua: r.user_agent, metadata: r.metadata ?? {},
      };
      const computed = sha256Hex(r.prev_hash + '|' + canonicalize(content));
      if (computed !== r.row_hash) {
        return { chainKey, ok: false, rowsChecked: rows.length, firstBrokenId: r.id };
      }
      expected = r.row_hash;
      isFirst = false;
    }
    return { chainKey, ok: true, rowsChecked: rows.length };
  });
}

export async function verifyAllAuditChains(): Promise<{ ok: boolean; chains: AuditChainReport[] }> {
  const keys: string[] = await sys(async (c) => (await c.query(
    `SELECT chain_key FROM audit_chain_state ORDER BY chain_key`)).rows.map((r: { chain_key: string }) => r.chain_key));
  const chains = await Promise.all(keys.map((k) => verifyAuditChain(k === 'system' ? null : k)));
  return { ok: chains.every((c) => c.ok), chains };
}