import { pool, sys } from './db.js';
import { claim, done, again, fail, failPermanent, type Job, type JobType } from './jobs.js';
import { anchorSubmit, anchorCheck, revokeSubmit, revokeCheck, handleFinalFailure, type HandlerResult } from './services/anchor.js';
import { beat, startMonitor } from './services/monitor.js';
import { processBatchRow, refreshBatch } from './services/batches.js';
import { sweepStaleIssuing } from './services/issue.js';
import { sendNotification } from './services/notify.js';
import { assertProductionConfig } from './config.js';
import { ensureBucket } from './storage.js';
import { purgeOldTotpCodes } from './auth.js';
import { verifyAllAuditChains } from './audit.js';
import { log as L } from './logger.js';

const CHAIN: JobType[] = ['ANCHOR_SUBMIT', 'ANCHOR_CHECK', 'REVOKE_ANCHOR', 'REVOKE_CHECK'];
const OTHER: JobType[] = ['BATCH_ROW', 'NOTIFY_EMAIL'];

export async function handle(j: Job): Promise<HandlerResult> {
  switch (j.type) {
    case 'ANCHOR_SUBMIT': return anchorSubmit(j.payload);
    case 'ANCHOR_CHECK': return anchorCheck(j.payload);
    case 'REVOKE_ANCHOR': return revokeSubmit(j.payload);
    case 'REVOKE_CHECK': return revokeCheck(j.payload);
    case 'BATCH_ROW': return processBatchRow(j.payload, j.attempts >= j.max_attempts).then(() => undefined);
    case 'NOTIFY_EMAIL': await sendNotification(j.payload); return;
  }
}

export async function run(types: JobType[], limit: number) {
  const jobs = await sys((c) => claim(c, types, limit));
  await Promise.all(jobs.map(async (j) => {
    try {
      const r = await handle(j);
      await sys(async (c) => {
        if (r && 'again' in r) {
          await again(c, j.id, r.again);
        } else {
          await done(c, j.id);
        }
      });
      if (!r && j.type === 'NOTIFY_EMAIL') {
        await sys(async (c) => {
          await c.query(`UPDATE jobs SET payload='{}' WHERE id=$1`, [j.id]);
        });
      }
    } catch (e: any) {
      const msg = String(e?.code ?? e?.message ?? e);
      const isPermanent = e?.permanent === true;
      L.error('job_failed', { id: j.id, type: j.type, attempts: j.attempts, permanent: isPermanent, err: msg.slice(0, 160) });
      await sys(async (c) => {
        if (isPermanent) await failPermanent(c, j, msg);
        else await fail(c, j, msg);
      });
      if (isPermanent || j.attempts >= j.max_attempts) {
        await handleFinalFailure(j, msg).catch((x: unknown) => L.error('final_failure_hook_error', { id: j.id, err: String((x as Error)?.message ?? x) }));
      }
      if (j.type === 'BATCH_ROW' && (isPermanent || j.attempts >= j.max_attempts)) {
        await refreshBatch(j.payload.orgId, j.payload.batchId).catch(() => undefined);
      }
    }
  }));
  return jobs.length;
}

let stopping = false;
async function loop(types: JobType[], limit: number) {
  while (!stopping) {
    let n = 0;
    try {
      n = await run(types, limit);
    } catch (e: unknown) {
      L.error('loop_error', { err: String((e as Error)?.message ?? e) });
    }
    if (!n) await new Promise((r) => setTimeout(r, 1500));
  }
}

async function main() {
  const problems = assertProductionConfig();
  if (problems.length) {
    console.error('Configuration invalide :', problems.join(' ; '));
    process.exit(1);
  }
  await ensureBucket().catch((e: unknown) => L.warn('bucket_check_failed', { err: String((e as Error)?.message ?? e) }));
  L.info('worker_started', { pid: process.pid });

  const hb = setInterval(() => { beat('worker', { pid: process.pid }).catch(() => undefined); }, 30_000);
  await beat('worker', { pid: process.pid }).catch((e: unknown) => L.error('heartbeat_error', { err: String((e as Error)?.message ?? e) }));
  const monitor = startMonitor('worker');
  const sweeper = setInterval(() => { sweepStaleIssuing().catch((e: unknown) => L.error('sweep_error', { err: String((e as Error)?.message ?? e) })); }, 60_000);
  const totpPurge = setInterval(() => { purgeOldTotpCodes().catch((e: unknown) => L.error('totp_purge_error', { err: String((e as Error)?.message ?? e) })); }, 5 * 60_000);
  const auditCheck = setInterval(() => {
    verifyAllAuditChains()
      .then((r) => {
        if (!r.ok) L.error('audit_chain_broken', { chains: r.chains.filter((c) => !c.ok) });
      })
      .catch((e: unknown) => L.error('audit_check_error', { err: String((e as Error)?.message ?? e) }));
  }, 30 * 60_000);

  process.on('SIGTERM', () => {
    stopping = true;
    clearInterval(sweeper); clearInterval(hb); clearInterval(monitor); clearInterval(totpPurge); clearInterval(auditCheck);
    setTimeout(() => { pool.end().then(() => process.exit(0)); }, 3000);
  });
  process.on('SIGINT', () => process.emit('SIGTERM'));

  await Promise.all([loop(CHAIN, 1), loop(OTHER, 4)]);
}

if (process.argv[1]?.endsWith('worker.js') || process.argv[1]?.endsWith('worker.ts')) main();