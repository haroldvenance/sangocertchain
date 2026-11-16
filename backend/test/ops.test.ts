import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { SMTPServer } from 'smtp-server';
import { simpleParser } from 'mailparser';
import pg from 'pg';
import net from 'node:net';
import { Client } from './helpers.js';

const PG = 'postgres://postgres@127.0.0.1:5433/sangocertchain';
const APP = 'postgres://sango_app:apppw@127.0.0.1:5433/sangocertchain';
const OPS = 'ops@sangotech.test';
const PW = 'Sup3r-Secret-Pass';

interface Mail { to: string[]; subject: string; text: string }
const inbox: Mail[] = [];
let smtp: SMTPServer; let smtpPort = 0; let su: pg.Pool; let app: any;
let M: { alerts: typeof import('../src/services/alerts.js'); monitor: typeof import('../src/services/monitor.js'); worker: typeof import('../src/worker.js'); config: typeof import('../src/config.js').config; totpAt: (s: string, t: number) => string; hashPassword: (p: string) => Promise<string> };

const mkSmtp = () => new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS', 'AUTH'], onRcptTo(a, _s, cb) { cb(); },
  onData(stream, session, cb) { const chunks: Buffer[] = []; stream.on('data', (d) => chunks.push(d)); stream.on('end', async () => {
    const p = await simpleParser(Buffer.concat(chunks)); inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), subject: p.subject ?? '', text: p.text ?? '' }); cb(); }); } });
const listen = (s: SMTPServer, port: number) => new Promise<void>((res) => s.listen(port, '127.0.0.1', () => res()));
const freePort = () => new Promise<number>((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => res(p)); }); });
const mails = (s: string) => inbox.filter((m) => m.subject.includes(s));

async function clean() {
  const cx = await su.connect(); await cx.query('SET session_replication_role = replica');
  // ⬅ Phase 1 : `audit_chain_state` et `used_totp_codes` ajoutés au CLEAN.
  for (const t of ['jobs', 'ops_alerts', 'ops_alert_state', 'ops_heartbeat', 'verification_events', 'notifications',
    'audit_chain_state', 'audit_logs', 'used_totp_codes',
    'blockchain_anchors', 'certificate_documents', 'certificate_events', 'certificates',
    'beneficiaries', 'credit_ledger', 'organization_memberships', 'sessions', 'users', 'organizations']) await cx.query(`DELETE FROM ${t}`);
  await cx.query('SET session_replication_role = DEFAULT'); cx.release(); inbox.length = 0;
}
const heartbeat = () => su.query(`INSERT INTO ops_heartbeat(name, beat_at) VALUES ('worker', now()) ON CONFLICT (name) DO UPDATE SET beat_at=now()`);
const failedJobs = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => su.query(`INSERT INTO jobs(type,payload,status,attempts,max_attempts,last_error) VALUES ('NOTIFY_EMAIL','{"to":"x@y.z"}','FAILED',3,3,$1)`, [`smtp refused ${i}`])));
async function seedAnchor(n = 1, jobMax = 2) {
  const org = (await su.query(`INSERT INTO organizations(legal_name, organization_type, email, status) VALUES ('Org Ops Test','Centre','o@x.test','VALIDATED') RETURNING id`)).rows[0].id;
  const ben = (await su.query(`INSERT INTO beneficiaries(organization_id, first_name, last_name) VALUES ($1,'A','B') RETURNING id`, [org])).rows[0].id;
  const type = (await su.query(`SELECT id FROM certificate_types WHERE code='CERT_FORMATION'`)).rows[0].id; const out: { certId: string; publicId: string }[] = [];
  for (let i = 0; i < n; i++) {
    const publicId = `SC-2026-OPS${String(i).padStart(7, '2')}`.slice(0, 18);
    const certId = (await su.query(`INSERT INTO certificates(organization_id,beneficiary_id,certificate_type_id,title,issue_date,signatory_name,signatory_title,business_status,public_id,issued_at)
      VALUES ($1,$2,$3,'T','2026-01-01','S','D','ISSUED',$4,now()) RETURNING id`, [org, ben, type, publicId])).rows[0].id;
    const h = '0x' + 'ab'.repeat(32);
    await su.query(`INSERT INTO blockchain_anchors(organization_id,certificate_id,idempotency_key,certificate_id_hash,document_hash,manifest_hash,manifest_canonical,manifest_signature,signing_key_id) VALUES ($1,$2,$3,$4,$4,$4,'{}','sig','k')`, [org, certId, 'idem' + publicId, h]);
    await su.query(`INSERT INTO jobs(type,payload,max_attempts) VALUES ('ANCHOR_SUBMIT',$1,$2)`, [JSON.stringify({ certificateId: certId, orgId: org }), jobMax]);
    out.push({ certId, publicId });
  }
  return out;
}

beforeAll(async () => {
  smtpPort = await freePort(); smtp = mkSmtp(); await listen(smtp, smtpPort);
  Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: APP, DATABASE_ADMIN_URL: PG, PUBLIC_BASE_URL: 'http://localhost:8080', S3_ENDPOINT: 'http://127.0.0.1:1', S3_ACCESS_KEY: 'k', S3_SECRET_KEY: 's', COOKIE_SECURE: 'false',
    LOGIN_RATE_MAX: '1000', LOG_LEVEL: 'silent', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtpPort), OPS_ALERT_EMAIL: OPS, QUEUE_FAILED_THRESHOLD: '2', QUEUE_PENDING_AGE_MIN: '10', QUEUE_STUCK_MIN: '10',
    ALERT_COOLDOWN_MIN: '60', ANCHOR_ALERT_BURST: '5', ALERT_RETRY_MIN: '0', ANCHOR_MAX_ATTEMPTS: '2' });
  su = new pg.Pool({ connectionString: PG });
  const c = await import('../src/crypto.js');
  M = { alerts: await import('../src/services/alerts.js'), monitor: await import('../src/services/monitor.js'), worker: await import('../src/worker.js'), config: (await import('../src/config.js')).config, totpAt: c.totpAt, hashPassword: c.hashPassword };
  const { buildApp } = await import('../src/server.js'); app = await buildApp(); await app.ready();
}, 60_000);
afterAll(async () => { await app?.close(); await new Promise((r) => smtp.close(() => r(null))); await su?.end(); const { pool } = await import('../src/db.js'); await pool.end(); });
beforeEach(async () => { await clean(); M.config.ops.alertEmail = OPS; });

describe('alertes d’échec définitif d’ancrage', () => {
  it('un ancrage qui épuise ses tentatives passe en FAILED et déclenche UN e-mail journalisé', async () => {
    const [a] = await seedAnchor(1, 2);
    await M.worker.run(['ANCHOR_SUBMIT'], 1);                                    // tentative 1 : RPC absent -> reprogrammée
    expect((await su.query(`SELECT anchor_status FROM blockchain_anchors WHERE certificate_id=$1`, [a.certId])).rows[0].anchor_status).toBe('PENDING');
    expect(mails('Échec définitif')).toHaveLength(0);                            // pas d'alerte tant que des tentatives restent
    await su.query(`UPDATE jobs SET run_at=now()`);
    await M.worker.run(['ANCHOR_SUBMIT'], 1);                                    // tentative 2 : définitif
    const anc = (await su.query(`SELECT anchor_status, last_error_code FROM blockchain_anchors WHERE certificate_id=$1`, [a.certId])).rows[0];
    expect(anc.anchor_status).toBe('FAILED'); expect(anc.last_error_code).toBeTruthy();
    const m = mails('Échec définitif d’ancrage'); expect(m).toHaveLength(1);
    expect(m[0].to).toEqual([OPS]); expect(m[0].subject).toContain(a.publicId); expect(m[0].text).toContain('docs/EXPLOITATION.md');
    const row = (await su.query(`SELECT kind, status, attempt_count, recipient FROM ops_alerts WHERE alert_key='anchor_failed'`)).rows;
    expect(row).toEqual([{ kind: 'EVENT', status: 'SENT', attempt_count: 1, recipient: OPS }]);
    expect((await su.query(`SELECT 1 FROM audit_logs WHERE action='anchor.failed'`)).rowCount).toBe(1);
  });

  it('anti-tempête : au-delà du plafond, les alertes sont journalisées SUPPRESSED, pas envoyées', async () => {
    const list = await seedAnchor(8, 1);
    for (let i = 0; i < 8; i++) await M.worker.run(['ANCHOR_SUBMIT'], 1);
    expect((await su.query(`SELECT count(*)::int n FROM blockchain_anchors WHERE anchor_status='FAILED'`)).rows[0].n).toBe(list.length);
    const st = (await su.query(`SELECT status, count(*)::int n FROM ops_alerts WHERE alert_key='anchor_failed' GROUP BY 1 ORDER BY 1`)).rows;
    expect(st).toEqual([{ status: 'SENT', n: 5 }, { status: 'SUPPRESSED', n: 3 }]);
    expect(mails('Échec définitif')).toHaveLength(5);
  });

  it('SMTP indisponible : échec journalisé, puis renvoi automatique quand SMTP revient', async () => {
    await new Promise((r) => smtp.close(() => r(null)));
    const r = await M.alerts.dispatch({ key: 'anchor_failed', kind: 'EVENT', severity: 'CRITICAL', subject: 'Test SMTP coupé', body: 'corps' });
    expect(r.status).toBe('FAILED');
    const f = (await su.query(`SELECT status, attempt_count, last_error FROM ops_alerts WHERE id=$1`, [r.id])).rows[0];
    expect(f.status).toBe('FAILED'); expect(f.attempt_count).toBe(1); expect(f.last_error).toBeTruthy();
    smtp = mkSmtp(); await listen(smtp, smtpPort);
    expect(await M.alerts.retryFailedAlerts()).toBe(1);
    const ok = (await su.query(`SELECT status, attempt_count, last_error FROM ops_alerts WHERE id=$1`, [r.id])).rows[0];
    expect(ok).toEqual({ status: 'SENT', attempt_count: 2, last_error: null }); expect(mails('Test SMTP coupé')).toHaveLength(1);
    expect(await M.alerts.retryFailedAlerts()).toBe(0);                          // plus rien à rejouer
  });

  it('abandon après le nombre maximal d’essais (pas de boucle infinie)', async () => {
    await new Promise((r) => smtp.close(() => r(null)));
    const r = await M.alerts.dispatch({ key: 'x', kind: 'EVENT', severity: 'WARNING', subject: 'Perdu', body: 'b' });
    for (let i = 0; i < 10; i++) await M.alerts.retryFailedAlerts();
    const row = (await su.query(`SELECT status, attempt_count FROM ops_alerts WHERE id=$1`, [r.id])).rows[0];
    expect(row).toEqual({ status: 'FAILED', attempt_count: M.config.ops.alertMaxAttempts });
    smtp = mkSmtp(); await listen(smtp, smtpPort);
  });

  it('sans adresse d’exploitation : statut SKIPPED explicite, jamais silencieux', async () => {
    M.config.ops.alertEmail = '';
    const r = await M.alerts.dispatch({ key: 'anchor_failed', kind: 'EVENT', severity: 'CRITICAL', subject: 'Sans destinataire', body: 'b' });
    expect(r.status).toBe('SKIPPED');
    expect((await su.query(`SELECT last_error FROM ops_alerts WHERE id=$1`, [r.id])).rows[0].last_error).toContain('OPS_ALERT_EMAIL'); expect(inbox).toHaveLength(0);
  });
});

describe('surveillance de la file de tâches', () => {
  it('cycle complet : FIRING → silence → RAPPEL après cooldown → RÉSOLU après acquittement', async () => {
    await heartbeat(); await failedJobs(3);                                       // seuil = 2
    await M.monitor.runMonitorOnce();
    expect(mails('3 tâche(s) en échec')).toHaveLength(1); expect(mails('3 tâche(s) en échec')[0].to).toEqual([OPS]);
    await M.monitor.runMonitorOnce(); await M.monitor.runMonitorOnce();           // condition persistante : pas de nouvel e-mail
    expect(mails('en échec')).toHaveLength(1);
    const st = (await su.query(`SELECT active, occurrences, suppressed FROM ops_alert_state WHERE alert_key='queue_failed'`)).rows[0];
    expect(st).toMatchObject({ active: true, occurrences: 1, suppressed: 2 });
    await su.query(`UPDATE ops_alert_state SET last_sent_at = now() - interval '61 minutes' WHERE alert_key='queue_failed'`);
    await M.monitor.runMonitorOnce(); expect(mails('Rappel — File de tâches')).toHaveLength(1);
    await su.query(`UPDATE jobs SET acknowledged_at=now() WHERE status='FAILED'`);
    await M.monitor.runMonitorOnce(); expect(mails('Résolu — File de tâches')).toHaveLength(1);
    await M.monitor.runMonitorOnce(); expect(mails('Résolu')).toHaveLength(1);    // pas de répétition du « résolu »
    const kinds = (await su.query(`SELECT kind FROM ops_alerts WHERE alert_key='queue_failed' ORDER BY id`)).rows.map((r) => r.kind);
    expect(kinds).toEqual(['FIRING', 'REMINDER', 'RESOLVED']);
  });

  it('en dessous du seuil : aucune alerte', async () => {
    await heartbeat(); await failedJobs(1);
    await M.monitor.runMonitorOnce(); expect(mails('en échec')).toHaveLength(0);
  });

  it('tâche en attente trop longtemps (ancienneté)', async () => {
    await heartbeat();
    await su.query(`INSERT INTO jobs(type,payload,status,run_at) VALUES ('NOTIFY_EMAIL','{}','PENDING', now() - interval '30 minutes')`);
    await su.query(`INSERT INTO jobs(type,payload,status,run_at) VALUES ('NOTIFY_EMAIL','{}','PENDING', now() + interval '2 hours')`); // future (backoff) : ignorée
    await M.monitor.runMonitorOnce(); const m = mails('attend depuis'); expect(m).toHaveLength(1); expect(m[0].subject).toMatch(/30 min/); expect(m[0].text).toContain('§3.2');
  });

  it('tâche bloquée en exécution (RUNNING verrouillée trop longtemps)', async () => {
    await heartbeat();
    await su.query(`INSERT INTO jobs(type,payload,status,locked_at) VALUES ('BATCH_ROW','{}','RUNNING', now() - interval '25 minutes')`);
    await M.monitor.runMonitorOnce(); expect(mails('bloquée(s) en cours d’exécution')).toHaveLength(1);
  });

  it('worker arrêté : alerte, puis résolution quand il bat de nouveau', async () => {
    await su.query(`INSERT INTO ops_heartbeat(name, beat_at) VALUES ('worker', now() - interval '10 minutes')`);
    await M.monitor.runMonitorOnce(); expect(mails('Worker : aucun battement')).toHaveLength(1);
    await heartbeat(); await M.monitor.runMonitorOnce(); expect(mails('Résolu — Worker')).toHaveLength(1);
  });

  it('ancrages en échec non résolus : rappel périodique tant qu’ils existent', async () => {
    await heartbeat(); const [a] = await seedAnchor(1); await su.query(`DELETE FROM jobs`);
    await su.query(`UPDATE blockchain_anchors SET anchor_status='FAILED' WHERE certificate_id=$1`, [a.certId]);
    await M.monitor.runMonitorOnce(); expect(mails('ancrage(s) en échec définitif')).toHaveLength(1);
    await su.query(`UPDATE blockchain_anchors SET anchor_status='CONFIRMED'`); await M.monitor.runMonitorOnce(); expect(mails('Résolu — Blockchain')).toHaveLength(1);
  });

  it('un monitor concurrent (API + worker) n’envoie qu’un seul e-mail', async () => {
    await heartbeat(); await failedJobs(3);
    await Promise.all([M.alerts.evaluateState('queue_failed', true, 3, () => ({ key: 'queue_failed', kind: 'FIRING', severity: 'CRITICAL', subject: 'Concurrence', body: 'b' })),
      M.alerts.evaluateState('queue_failed', true, 3, () => ({ key: 'queue_failed', kind: 'FIRING', severity: 'CRITICAL', subject: 'Concurrence', body: 'b' }))]);
    expect(mails('Concurrence')).toHaveLength(1);
  });

  it('la latence de prise en charge est mesurée', async () => {
    await su.query(`INSERT INTO jobs(type,payload,run_at) VALUES ('NOTIFY_EMAIL','{"to":"a@b.c","template":"password_reset","data":{}}', now() - interval '2 seconds')`);
    await M.worker.run(['NOTIFY_EMAIL'], 4);
    const l = (await su.query(`SELECT first_latency_ms FROM jobs`)).rows[0].first_latency_ms; expect(l).toBeGreaterThanOrEqual(2000);
  });
});

describe('console d’exploitation (API admin)', () => {
  async function admin() {
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    await su.query(`INSERT INTO users(email,password_hash,first_name,last_name,is_platform_admin,mfa_enabled,mfa_secret) VALUES ('root@sangotech.test',$1,'R','A',true,true,$2)`, [await M.hashPassword(PW), secret]);
    const c = new Client(app); expect((await c.post('/auth/login', { email: 'root@sangotech.test', password: PW, otp: M.totpAt(secret, Date.now()) })).status).toBe(200); return c;
  }
  it('accès réservé à l’administrateur plateforme', async () => {
    expect((await new Client(app).get('/admin/ops')).status).toBe(401);
  });
  it('indicateurs, alerte de test, relance et acquittement journalisés', async () => {
    const c = await admin(); await heartbeat(); await failedJobs(2);
    const ops = await c.get('/admin/ops'); expect(ops.status).toBe(200);
    expect(ops.json.metrics.failedJobs).toBe(2); expect(ops.json.thresholds.queueFailed).toBe(2); expect(ops.json.delivery).toMatchObject({ opsEmailConfigured: true, smtpConfigured: true });
    const t = await c.post('/admin/ops/test-alert'); expect(t.json.status).toBe('SENT'); expect(mails('Alerte de test')).toHaveLength(1);
    const jobs = await c.get('/admin/jobs?status=FAILED'); expect(jobs.json).toHaveLength(2);
    const [j1, j2] = jobs.json;
    expect((await c.post(`/admin/jobs/${j1.id}/retry`)).status).toBe(200);
    expect((await su.query(`SELECT status, attempts FROM jobs WHERE id=$1`, [j1.id])).rows[0]).toEqual({ status: 'PENDING', attempts: 0 });
    expect((await c.post(`/admin/jobs/${j2.id}/ack`, { note: 'ok' })).status).toBe(400);                 // note trop courte
    expect((await c.post(`/admin/jobs/${j2.id}/ack`, { note: 'SMTP du pilote corrigé' })).status).toBe(200);
    expect((await c.get('/admin/jobs?status=FAILED')).json).toHaveLength(0);
    expect((await c.post(`/admin/jobs/${j2.id}/ack`, { note: 'deuxième fois' })).status).toBe(409);
    const acts = (await su.query(`SELECT action FROM audit_logs WHERE action LIKE 'admin.%' ORDER BY id`)).rows.map((r) => r.action);
    expect(acts).toEqual(expect.arrayContaining(['admin.test_alert', 'admin.job_retry', 'admin.job_ack']));
  });
  it('un ancrage en échec se relance depuis la console, jamais par la relance générique', async () => {
    const c = await admin(); const [a] = await seedAnchor(1); await su.query(`DELETE FROM jobs`);
    await su.query(`UPDATE blockchain_anchors SET anchor_status='FAILED' WHERE certificate_id=$1`, [a.certId]);
    await su.query(`INSERT INTO jobs(type,payload,status,attempts,max_attempts) VALUES ('ANCHOR_SUBMIT','{}','FAILED',2,2)`);
    const jid = (await c.get('/admin/jobs?status=FAILED')).json[0].id;
    expect((await c.post(`/admin/jobs/${jid}/retry`)).status).toBe(409);
    expect((await c.post(`/admin/anchors/${a.certId}/retry`)).status).toBe(200);
    expect((await su.query(`SELECT anchor_status FROM blockchain_anchors WHERE certificate_id=$1`, [a.certId])).rows[0].anchor_status).toBe('PENDING');
    expect((await su.query(`SELECT count(*)::int n FROM jobs WHERE type='ANCHOR_SUBMIT' AND status='PENDING'`)).rows[0].n).toBe(1);
  });
});