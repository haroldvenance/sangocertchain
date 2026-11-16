import '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sys } from '../db.js';
import { E } from '../errors.js';
import { audit } from '../audit.js';
import { enqueue } from '../jobs.js';
import { config } from '../config.js';
import { requirePlatformAdmin } from '../auth.js';
import { getObject } from '../storage.js';
import { balance, grant, lockOrg } from '../services/ledger.js';
import { parse } from './auth.js';
import { collectMetrics } from '../services/monitor.js';
import { dispatch } from '../services/alerts.js';

export async function adminRoutes(app: FastifyInstance) {
  const pre = { preHandler: requirePlatformAdmin };
  const adminId = (req: any) => req.auth!.userId as string;

  app.get('/admin/overview', pre, async () => sys(async (c) => ({
    organizations: (await c.query(`SELECT status, count(*)::int AS n FROM organizations GROUP BY 1`)).rows,
    certificates: (await c.query(`SELECT business_status AS status, count(*)::int AS n FROM certificates GROUP BY 1`)).rows,
    anchors: (await c.query(`SELECT anchor_status AS status, count(*)::int AS n FROM blockchain_anchors GROUP BY 1`)).rows,
    jobs: (await c.query(`SELECT status, count(*)::int AS n FROM jobs GROUP BY 1`)).rows,
    openSupport: (await c.query(`SELECT count(*)::int AS n FROM support_requests WHERE status<>'RESOLVED'`)).rows[0].n,
  })));

  app.get('/admin/organizations', pre, async (req) => {
    const q = parse(z.object({ status: z.string().max(20).optional(), q: z.string().max(100).optional() }), req.query);
    return sys(async (c) => (await c.query(
      `SELECT o.id, o.legal_name, o.trade_name, o.organization_type, o.country_code, o.city, o.email, o.status, o.created_at,
              (SELECT count(*)::int FROM organization_documents d WHERE d.organization_id=o.id) AS documents,
              (SELECT count(*)::int FROM certificates c WHERE c.organization_id=o.id AND c.business_status='ISSUED') AS issued
       FROM organizations o WHERE ($1::text IS NULL OR o.status=$1) AND ($2::text IS NULL OR o.legal_name ILIKE $2 OR o.email::text ILIKE $2 OR o.registration_number ILIKE $2)
       ORDER BY (o.status='IN_REVIEW') DESC, o.created_at DESC LIMIT 200`, [q.status ?? null, q.q ? `%${q.q.replace(/[%_]/g, '')}%` : null])).rows);
  });
  app.get('/admin/organizations/:id', pre, async (req) => {
    const { id } = req.params as { id: string };
    return sys(async (c) => {
      const o = (await c.query(`SELECT * FROM organizations WHERE id=$1`, [id])).rows[0]; if (!o) throw E.notFound('Organisme');
      return { ...o,
        documents: (await c.query(`SELECT id, document_type, original_filename, mime_type, file_size, review_status, uploaded_at FROM organization_documents WHERE organization_id=$1 ORDER BY uploaded_at DESC`, [id])).rows,
        members: (await c.query(`SELECT u.email, u.first_name, u.last_name, m.role_code, m.status FROM organization_memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1`, [id])).rows,
        credits: await balance(c, id) };
    });
  });
  app.get('/admin/organizations/:id/documents/:docId', pre, async (req, reply) => {
    const { id, docId } = req.params as { id: string; docId: string };
    const d = await sys(async (c) => {
      const r = (await c.query(`SELECT storage_key, original_filename, mime_type FROM organization_documents WHERE id=$1 AND organization_id=$2`, [docId, id])).rows[0];
      if (r) await audit(c, { actor: adminId(req), orgId: id, action: 'admin.document_view', resourceType: 'organization_document', resourceId: docId, ip: req.ip });
      return r;
    });
    if (!d) throw E.notFound('Document');
    return reply.header('content-type', d.mime_type).header('content-disposition', `inline; filename="${d.original_filename.replace(/[^\w.\- ]/g, '_')}"`).send(await getObject(d.storage_key));
  });

  const decide = (action: 'validate' | 'reject' | 'suspend' | 'reactivate') => async (req: any) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ reason: z.string().trim().max(500).optional(), initialCredits: z.number().int().min(0).max(1_000_000).optional(), planId: z.string().uuid().optional() }), req.body ?? {});
    if ((action === 'reject' || action === 'suspend') && !b.reason) throw E.validation(undefined, 'Un motif est obligatoire.');
    const next = { validate: 'VALIDATED', reject: 'REJECTED', suspend: 'SUSPENDED', reactivate: 'VALIDATED' }[action];
    const from = { validate: ['IN_REVIEW', 'REJECTED'], reject: ['IN_REVIEW'], suspend: ['VALIDATED'], reactivate: ['SUSPENDED'] }[action];
    await sys(async (c) => {
      const o = await lockOrg(c, id); if (!o) throw E.notFound('Organisme');
      if (!from.includes(o.status)) throw E.invalidState(`Transition ${o.status} → ${next} impossible.`);
      await c.query(`UPDATE organizations SET status=$2, status_reason=$3, updated_at=now(), validated_at=CASE WHEN $2='VALIDATED' AND validated_at IS NULL THEN now() ELSE validated_at END,
        validated_by=CASE WHEN $2='VALIDATED' THEN $4 ELSE validated_by END WHERE id=$1`, [id, next, b.reason ?? null, adminId(req)]);
      if (action === 'validate') {
        let plan = b.planId ? (await c.query(`SELECT * FROM plans WHERE id=$1 AND is_active`, [b.planId])).rows[0] : (await c.query(`SELECT * FROM plans WHERE is_active ORDER BY price LIMIT 1`)).rows[0];
        if (plan && !(await c.query(`SELECT 1 FROM subscriptions WHERE organization_id=$1`, [id])).rowCount) {
          await c.query(`INSERT INTO subscriptions(organization_id, plan_id) VALUES ($1,$2)`, [id, plan.id]);
          const qty = b.initialCredits ?? plan.included_credits;
          if (qty > 0) await grant(c, id, qty, `PLAN:${plan.id}:INITIAL`, `Crédits du plan « ${plan.name} »`, adminId(req));
        }
        const admins = (await c.query(`SELECT u.email FROM organization_memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1 AND m.role_code='ORG_ADMIN'`, [id])).rows;
        const name = (await c.query(`SELECT legal_name FROM organizations WHERE id=$1`, [id])).rows[0].legal_name;
        for (const a of admins) await enqueue(c, 'NOTIFY_EMAIL', { orgId: id, to: a.email, template: 'org_validated', data: { org: name } }, { dedupeKey: `notify:validated:${id}:${a.email}` });
      }
      if (action === 'reject') {
        const admins = (await c.query(`SELECT u.email FROM organization_memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1 AND m.role_code='ORG_ADMIN'`, [id])).rows;
        const name = (await c.query(`SELECT legal_name FROM organizations WHERE id=$1`, [id])).rows[0].legal_name;
        for (const a of admins) await enqueue(c, 'NOTIFY_EMAIL', { orgId: id, to: a.email, template: 'org_rejected', data: { org: name, reason: b.reason } });
      }
      await audit(c, { actor: adminId(req), orgId: id, action: `admin.organization_${action}`, resourceType: 'organization', resourceId: id, ip: req.ip, metadata: { reason: b.reason } });
    });
    return { status: next };
  };
  for (const a of ['validate', 'reject', 'suspend', 'reactivate'] as const) app.post(`/admin/organizations/:id/${a}`, pre, decide(a));

  app.post('/admin/organizations/:id/credits', pre, async (req) => {
    const { id } = req.params as { id: string };
    const b = parse(z.object({ quantity: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 1_000_000), reason: z.string().trim().min(5).max(300), reference: z.string().max(80).optional() }), req.body);
    return sys(async (c) => {
      await lockOrg(c, id);
      if (b.quantity < 0 && (await balance(c, id)) + b.quantity < 0) throw E.validation(undefined, 'Le solde ne peut pas devenir négatif.');
      const ok = await grant(c, id, b.quantity, b.reference ?? `ADMIN:${Date.now()}:${adminId(req)}`, b.reason, adminId(req));
      await audit(c, { actor: adminId(req), orgId: id, action: 'admin.credits_adjust', resourceType: 'organization', resourceId: id, ip: req.ip, metadata: { quantity: b.quantity, reason: b.reason } });
      return { applied: ok, balance: await balance(c, id) };
    });
  });

  app.get('/admin/anchors', pre, async (req) => {
    const q = parse(z.object({ status: z.string().max(20).default('FAILED') }), req.query);
    return sys(async (c) => (await c.query(
      `SELECT a.certificate_id, a.anchor_status, a.attempt_count, a.last_error_code, a.transaction_hash, a.created_at, a.last_checked_at, c.public_id, o.legal_name
       FROM blockchain_anchors a JOIN certificates c ON c.id=a.certificate_id JOIN organizations o ON o.id=a.organization_id
       WHERE a.anchor_status=$1 OR ($1='ALL') ORDER BY a.created_at DESC LIMIT 200`, [q.status])).rows);
  });
  app.post('/admin/anchors/:certId/retry', pre, async (req) => {
    const { certId } = req.params as { certId: string };
    await sys(async (c) => {
      const r = await c.query(`UPDATE blockchain_anchors SET anchor_status='PENDING', transaction_hash=NULL, attempt_count=0, last_error_code=NULL WHERE certificate_id=$1 AND anchor_status IN ('FAILED','PENDING') RETURNING organization_id`, [certId]);
      if (!r.rowCount) throw E.invalidState('Cet ancrage n’est pas relançable.');
      await enqueue(c, 'ANCHOR_SUBMIT', { certificateId: certId, orgId: r.rows[0].organization_id }, { dedupeKey: `anchor:${certId}:manual:${Date.now()}`, maxAttempts: config.chain.maxAttempts });
      await audit(c, { actor: adminId(req), orgId: r.rows[0].organization_id, action: 'admin.anchor_retry', resourceType: 'certificate', resourceId: certId, ip: req.ip });
    });
    return { ok: true };
  });

  app.get('/admin/support-requests', pre, async () => sys(async (c) => (await c.query(
    `SELECT s.id, s.subject, s.message, s.status, s.created_at, o.legal_name FROM support_requests s LEFT JOIN organizations o ON o.id=s.organization_id ORDER BY (s.status='RESOLVED'), s.created_at DESC LIMIT 100`)).rows));
  // Phase 4 : audit ajouté (gap identifié) — l'opération est désormais tracée.
  app.patch('/admin/support-requests/:id', pre, async (req) => {
    const { id } = req.params as { id: string };
    const { status } = parse(z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']) }), req.body);
    await sys(async (c) => {
      const r = await c.query(`UPDATE support_requests SET status=$2, resolved_at=CASE WHEN $2='RESOLVED' THEN now() END WHERE id=$1 RETURNING organization_id`, [id, status]);
      if (!r.rowCount) throw E.notFound('Demande de support');
      await audit(c, {
        actor: adminId(req),
        orgId: r.rows[0].organization_id ?? null,
        action: 'admin.support_request_update',
        resourceType: 'support_request',
        resourceId: id,
        ip: req.ip,
        metadata: { status },
      });
    });
    return { ok: true };
  });

  // ------------------------------------------------------------ exploitation
  app.get('/admin/ops', pre, async () => {
    const m = await collectMetrics(); const o = config.ops;
    return sys(async (c) => ({
      metrics: m,
      thresholds: { queueFailed: o.queueFailedThreshold, queuePendingAgeMin: o.queuePendingAgeMin, queueStuckMin: o.queueStuckMin, anchorPendingMaxMin: o.anchorPendingMaxMin,
        workerHeartbeatMaxSec: o.workerHeartbeatMaxSec, cooldownMin: o.cooldownMin, anchorAlertBurst: o.anchorAlertBurst },
      delivery: { opsEmailConfigured: !!o.alertEmail, opsEmail: o.alertEmail ? o.alertEmail.replace(/^(.).*(@.*)$/, '$1***$2') : null, smtpConfigured: !!config.smtp.host },
      states: (await c.query(`SELECT alert_key, active, since, last_sent_at, occurrences, suppressed, last_value FROM ops_alert_state ORDER BY alert_key`)).rows,
      alerts: (await c.query(`SELECT id, alert_key, kind, severity, subject, recipient, status, attempt_count, last_error, created_at, sent_at FROM ops_alerts ORDER BY id DESC LIMIT 50`)).rows,
      latency: (await c.query(`SELECT count(*)::int AS n, COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY first_latency_ms),0)::int AS p95_ms FROM jobs WHERE first_claimed_at > now() - interval '24 hours'`)).rows[0],
    }));
  });
  // Phase 4 : rate limit (1/min) — un admin compromis ne peut pas spammer la
  // boîte d'exploitation via cet endpoint.
  app.post('/admin/ops/test-alert', { ...pre, config: { rateLimit: { max: 1, timeWindow: '1 minute' } } }, async (req) => {
    const r = await dispatch({ key: 'test', kind: 'TEST', severity: 'INFO', subject: 'Alerte de test', body: `Ceci est un message de test envoyé depuis la console d’exploitation par ${req.auth!.email}.\nSi vous le recevez, la chaîne d’alerte (SMTP + adresse d’exploitation) fonctionne.` });
    await sys((c) => audit(c, { actor: adminId(req), action: 'admin.test_alert', ip: req.ip, metadata: { status: r.status } }));
    return r;
  });
  app.get('/admin/jobs', pre, async (req) => {
    const q = parse(z.object({ status: z.enum(['FAILED', 'PENDING', 'RUNNING', 'DONE']).default('FAILED'), acknowledged: z.enum(['true', 'false']).default('false') }), req.query);
    return sys(async (c) => (await c.query(
      `SELECT id, type, status, attempts, max_attempts, last_error, run_at, locked_at, created_at, updated_at, acknowledged_at, payload - 'actor' AS payload FROM jobs
       WHERE status=$1 AND ($1<>'FAILED' OR ($2='true') = (acknowledged_at IS NOT NULL)) ORDER BY id DESC LIMIT 100`, [q.status, q.acknowledged])).rows);
  });
  app.post('/admin/jobs/:id/retry', pre, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await sys(async (c) => {
      const j = (await c.query(`SELECT * FROM jobs WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!j) throw E.notFound('Tâche');
      if (j.status !== 'FAILED') throw E.invalidState('Seule une tâche en échec peut être relancée.');
      if (['ANCHOR_SUBMIT', 'ANCHOR_CHECK'].includes(j.type)) throw E.invalidState('Un ancrage se relance depuis « Ancrages » (il revérifie la chaîne pour éviter tout doublon).');
      if (j.type === 'REVOKE_ANCHOR' || j.type === 'REVOKE_CHECK') await c.query(`UPDATE blockchain_anchors SET revoke_status='PENDING' WHERE certificate_id=$1 AND revoke_status='FAILED'`, [j.payload.certificateId]);
      if (j.type === 'BATCH_ROW') {
        await c.query(`UPDATE issuance_batch_rows SET processing_status='PENDING', processing_error=NULL WHERE id=$1 AND processing_status='FAILED'`, [j.payload.rowId]);
        await c.query(`UPDATE issuance_batches SET batch_status='PROCESSING', completed_at=NULL WHERE id=$1 AND batch_status='COMPLETED_WITH_ERRORS'`, [j.payload.batchId]);
      }
      await c.query(`UPDATE jobs SET status='PENDING', attempts=0, run_at=now(), acknowledged_at=NULL, updated_at=now() WHERE id=$1`, [id]);
      await audit(c, { actor: adminId(req), action: 'admin.job_retry', resourceType: 'job', resourceId: String(id), ip: req.ip, metadata: { type: j.type } });
    });
    return { ok: true };
  });
  app.post('/admin/jobs/:id/ack', pre, async (req) => {
    const id = Number((req.params as { id: string }).id); const { note } = parse(z.object({ note: z.string().trim().min(5).max(300) }), req.body);
    await sys(async (c) => {
      const r = await c.query(`UPDATE jobs SET acknowledged_at=now(), acknowledged_by=$2 WHERE id=$1 AND status='FAILED' AND acknowledged_at IS NULL RETURNING type`, [id, adminId(req)]);
      if (!r.rowCount) throw E.invalidState('Tâche introuvable, non échouée ou déjà acquittée.');
      await audit(c, { actor: adminId(req), action: 'admin.job_ack', resourceType: 'job', resourceId: String(id), ip: req.ip, metadata: { note, type: r.rows[0].type } });
    });
    return { ok: true };
  });
  app.post('/admin/anchors/:certId/retry-revoke', pre, async (req) => {
    const { certId } = req.params as { certId: string };
    await sys(async (c) => {
      const r = await c.query(`UPDATE blockchain_anchors SET revoke_status='PENDING' WHERE certificate_id=$1 AND revoke_status='FAILED' RETURNING organization_id`, [certId]);
      if (!r.rowCount) throw E.invalidState('Aucune révocation on-chain en échec pour ce certificat.');
      const why = (await c.query(`SELECT revocation_reason FROM certificates WHERE id=$1`, [certId])).rows[0]?.revocation_reason ?? 'REVOKED';
      await enqueue(c, 'REVOKE_ANCHOR', { certificateId: certId, orgId: r.rows[0].organization_id, reason: why }, { dedupeKey: `revoke:${certId}:manual:${Date.now()}`, maxAttempts: config.chain.maxAttempts });
      await audit(c, { actor: adminId(req), orgId: r.rows[0].organization_id, action: 'admin.revoke_retry', resourceType: 'certificate', resourceId: certId, ip: req.ip });
    });
    return { ok: true };
  });

  app.get('/admin/plans', pre, async () => sys(async (c) => (await c.query(`SELECT * FROM plans ORDER BY price`)).rows));
}