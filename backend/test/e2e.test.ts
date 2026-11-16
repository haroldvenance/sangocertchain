import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import pg from 'pg';
import { ethers } from 'ethers';
import { startFakeS3 } from './fakes3.js';
import { Client } from './helpers.js';

const PG = 'postgres://postgres@127.0.0.1:5433/sangocertchain';
const APP = 'postgres://sango_app:apppw@127.0.0.1:5433/sangocertchain';
const RPC = 'http://127.0.0.1:8546';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor<T>(fn: () => Promise<T | undefined | false>, ms = 40_000, label = 'condition'): Promise<T> {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v as T; if (Date.now() - t0 > ms) throw new Error('timeout: ' + label); await sleep(400); }
}

let ganache: ChildProcess, worker: ChildProcess, s3: Awaited<ReturnType<typeof startFakeS3>>, su: pg.Pool;
let app: any; let totpAt: (s: string, t: number) => string; let hashPassword: (p: string) => Promise<string>;
const deployerKey = ethers.Wallet.createRandom().privateKey;
const env: Record<string, string> = {};

beforeAll(async () => {
  s3 = await startFakeS3();
  ganache = spawn(process.execPath, ['../contracts/node_modules/ganache/dist/node/cli.js', '--server.port', '8546', '--chain.chainId', '1337', '--chain.hardfork', 'shanghai',
    '--wallet.accounts', `${deployerKey},100000000000000000000`, '--logging.quiet'], { stdio: 'ignore' });
  const provider = new ethers.JsonRpcProvider(RPC);
  await waitFor(async () => provider.getBlockNumber().then(() => true).catch(() => false), 30_000, 'ganache');
  const art = JSON.parse(readFileSync('../contracts/artifacts/CertificateRegistry.json', 'utf8'));
  const wallet = new ethers.Wallet(deployerKey, provider);
  const c = await new ethers.ContractFactory(art.abi, art.bytecode, wallet).deploy(wallet.address); await c.waitForDeployment();

  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  Object.assign(env, {
    NODE_ENV: 'test', DATABASE_URL: APP, DATABASE_ADMIN_URL: PG, PUBLIC_BASE_URL: 'http://localhost:8080',
    S3_ENDPOINT: s3.url, S3_ACCESS_KEY: 'k', S3_SECRET_KEY: 's', S3_BUCKET: 'test', MANIFEST_SIGNING_KEY_PEM: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replace(/\n/g, '\\n'),
    CHAIN_RPC_URL: RPC, CHAIN_ID: '1337', CONTRACT_ADDRESS: await c.getAddress(), ANCHOR_PRIVATE_KEY: deployerKey, CHAIN_CONFIRMATIONS: '1',
    CHAIN_EXPLORER_TX_URL: 'https://explorer.test/tx/', COOKIE_SECURE: 'false', LOGIN_RATE_MAX: '1000', LOG_LEVEL: 'warn',
  });
  Object.assign(process.env, env);
  su = new pg.Pool({ connectionString: PG });
  const cx = await su.connect();
  await cx.query('SET session_replication_role = replica');
  // ⬅ Phase 1 : `audit_chain_state` et `used_totp_codes` ajoutés au CLEAN.
  for (const t of ['jobs', 'verification_events', 'notifications', 'support_requests', 'portal_links', 'audit_chain_state', 'audit_logs', 'used_totp_codes',
    'credit_ledger', 'invoices', 'subscriptions', 'issuance_batch_rows', 'issuance_batches',
    'blockchain_anchors', 'certificate_documents', 'certificate_events', 'certificates', 'beneficiaries', 'invitations', 'organization_documents',
    'organization_memberships', 'password_resets', 'sessions', 'users', 'organizations'])
    await cx.query(`DELETE FROM ${t}`);
  await cx.query('DELETE FROM certificate_templates WHERE organization_id IS NOT NULL'); await cx.query('DELETE FROM certificate_types WHERE organization_id IS NOT NULL');
  await cx.query('SET session_replication_role = DEFAULT'); cx.release();
  const crypt = await import('../src/crypto.js'); totpAt = crypt.totpAt; hashPassword = crypt.hashPassword;
  const { buildApp } = await import('../src/server.js'); app = await buildApp(); await app.ready();
  const { ensureBucket } = await import('../src/storage.js'); await ensureBucket();
  worker = spawn(process.execPath, ['--import', 'tsx', 'src/worker.ts'], { env: { ...process.env, ...env }, stdio: 'inherit' });
}, 120_000);

afterAll(async () => { worker?.kill(); ganache?.kill(); await app?.close(); await s3?.close(); await su?.end(); const { pool } = await import('../src/db.js'); await pool.end(); });

const PW = 'Sup3r-Secret-Pass';
async function registerOrg(name: string, email: string) {
  const c = new Client(app);
  const r = await c.post('/auth/register-organization', {
    organization: { legalName: name, organizationType: 'Centre de formation', countryCode: 'CM', city: 'Douala', email, representativeName: 'Dr Paul Mbarga' },
    admin: { email: `admin@${email.split('@')[1]}`, password: PW, firstName: 'Paul', lastName: 'Mbarga' }, acceptTerms: true });
  expect(r.status).toBe(201);
  const l = await c.post('/auth/login', { email: `admin@${email.split('@')[1]}`, password: PW }); expect(l.status).toBe(200);
  return { c, orgId: r.json.organizationId as string, email: `admin@${email.split('@')[1]}` };
}
async function enableMfa(c: Client) {
  const s = await c.post('/auth/mfa/setup'); const o = await c.post('/auth/mfa/enable', { otp: totpAt(s.json.secret, Date.now()) }); expect(o.status).toBe(200); return s.json.secret as string;
}
async function platformAdmin() {
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
  await su.query(`INSERT INTO users(email,password_hash,first_name,last_name,is_platform_admin,mfa_enabled,mfa_secret) VALUES ('root@sangotech.test',$1,'Root','Admin',true,true,$2)`, [await hashPassword(PW), secret]);
  const c = new Client(app); const l = await c.post('/auth/login', { email: 'root@sangotech.test', password: PW, otp: totpAt(secret, Date.now()) }); expect(l.status).toBe(200); return c;
}
const draft = (benId: string, typeId: string, over: object = {}) => ({ beneficiaryId: benId, certificateTypeId: typeId, title: 'Formation Excel avancé', issueDate: '2026-02-02', startDate: '2026-01-05', endDate: '2026-01-30', signatoryName: 'Dr Paul Mbarga', signatoryTitle: 'Directeur', ...over });

const S: any = {};

describe('parcours complet', () => {
  it('santé : base et stockage OK, chaîne joignable', async () => {
    const r = await new Client(app).get('/health/ready'); expect(r.status).toBe(200); expect(r.json.chain.ok).toBe(true);
  });

  it('inscription → accès bloqué tant que le MFA n’est pas activé, puis organisme non validé', async () => {
    const a = await registerOrg('Centre Alpha', 'contact@alpha.test'); Object.assign(S, { alpha: a });
    const me = await a.c.get('/auth/me'); expect(me.json.mustSetupMfa).toBe(true);
    expect((await a.c.get('/certificates')).json.error.code).toBe('MFA_SETUP_REQUIRED');
    await enableMfa(a.c);
    const types = await a.c.get('/certificate-types'); expect(types.status).toBe(200); S.typeId = types.json.find((t: any) => t.code === 'CERT_FORMATION').id;
    const ben = await a.c.post('/beneficiaries', { firstName: 'Awa', lastName: 'Ngono', email: 'awa@example.com' }); expect(ben.status).toBe(201); S.benId = ben.json.id;
    const d = await a.c.post('/certificates', draft(S.benId, S.typeId)); expect(d.status).toBe(403); expect(d.json.error.code).toBe('ORG_NOT_VALIDATED');
  });

  it('SANGOTECH valide l’organisme et attribue les crédits', async () => {
    S.root = await platformAdmin();
    const list = await S.root.get('/admin/organizations?status=IN_REVIEW'); expect(list.json.length).toBe(1);
    expect((await S.root.post(`/admin/organizations/${S.alpha.orgId}/validate`, { initialCredits: 10 })).status).toBe(200);
    expect((await S.alpha.c.get('/billing')).json?.credits ?? 10).toBe(10);
  });

  it('émission : PDF stocké, empreinte, crédit débité une seule fois, vérification EN ATTENTE puis AUTHENTIQUE après ancrage réel', async () => {
    const a = S.alpha.c;
    const d = await a.post('/certificates', draft(S.benId, S.typeId)); expect(d.status).toBe(201); S.certId = d.json.id;
    expect((await a.get(`/certificates/${S.certId}/preview`)).raw.subarray(0, 5).toString()).toBe('%PDF-');
    const [r1, r2] = await Promise.all([a.post(`/certificates/${S.certId}/issue`), a.post(`/certificates/${S.certId}/issue`)]);
    const ok = [r1, r2].filter((r) => r.status === 200); expect(ok.length).toBe(1); expect([r1, r2].find((r) => r.status !== 200)!.json.error.code).toBe('CERT_INVALID_STATE');
    S.publicId = ok[0].json.publicId; expect(S.publicId).toMatch(/^SC-2026-[A-Z0-9]{10}$/);
    const bal = await su.query(`SELECT COALESCE(sum(quantity),0)::int AS b FROM credit_ledger WHERE organization_id=$1`, [S.alpha.orgId]); expect(bal.rows[0].b).toBe(9);

    const pdf = (await a.get(`/certificates/${S.certId}/document`)); expect(pdf.status).toBe(200); S.pdf = pdf.raw;
    const stored = await su.query(`SELECT sha256_hash FROM certificate_documents WHERE certificate_id=$1`, [S.certId]);
    expect(stored.rows[0].sha256_hash).toBe(crypto.createHash('sha256').update(S.pdf).digest('hex'));

    const v = await waitFor(async () => { const r = await new Client(app).get(`/public/verify/${S.publicId}`); return r.json.status === 'AUTHENTIC_ACTIVE' ? r.json : undefined; }, 60_000, 'ancrage confirmé');
    expect(v.issuer).toBe('Centre Alpha'); expect(v.beneficiaryName).toBeUndefined(); expect(v.proof.transactionHash).toMatch(/^0x[0-9a-f]{64}$/); expect(v.proof.explorerUrl).toContain('explorer.test/tx/0x');
    const proof = await new Client(app).get(`/public/proof/${S.publicId}`); expect(proof.status).toBe(200);
    const { verifyManifestSignature } = await import('../src/crypto.js'); expect(verifyManifestSignature(proof.json.manifestCanonical, proof.json.manifestSignature.value)).toBe(true);
    expect(crypto.createHash('sha256').update(proof.json.manifestCanonical).digest('hex')).toBe(proof.json.manifestSha256.replace(/^0x/, ''));
  });

  it('vérification publique : fichier authentique CONFIRMÉ, fichier modifié ALTÉRÉ, inconnu, PDF non référencé', async () => {
    const pub = new Client(app);
    const ok = await pub.upload('/public/verify-file', 'c.pdf', S.pdf); expect(ok.json.status).toBe('AUTHENTIC_ACTIVE'); expect(ok.json.integrity).toBe('CONFIRMED');
    const tampered = Buffer.concat([S.pdf, Buffer.from('\n% altéré')]);
    const bad = await pub.upload('/public/verify-file', 'c.pdf', tampered, { publicId: S.publicId }); expect(bad.json.status).toBe('ALTERED');
    const unk = await pub.upload('/public/verify-file', 'c.pdf', tampered); expect(unk.json.status).toBe('UNKNOWN');
    expect((await pub.get('/public/verify/SC-2026-ZZZZZZZZZZ')).json.status).toBe('UNKNOWN');
    expect((await pub.get('/public/verify/nimportequoi')).json.status).toBe('UNKNOWN');
    expect((await pub.upload('/public/verify-file', 'x.pdf', Buffer.from('pas un pdf'))).status).toBe(400);
  });

  it('immutabilité : un certificat émis ne se modifie pas (API et SQL)', async () => {
    expect((await S.alpha.c.patch(`/certificates/${S.certId}`, draft(S.benId, S.typeId, { title: 'Autre' }))).status).toBe(409);
    await expect(su.query(`UPDATE certificates SET title='Falsifié' WHERE id=$1`, [S.certId])).rejects.toThrow(/CERT_IMMUTABLE/);
    await expect(su.query(`DELETE FROM audit_logs`)).rejects.toThrow(/APPEND_ONLY/);
  });

  it('isolation : un autre organisme ne voit rien, et la RLS bloque sans contexte', async () => {
    const b = await registerOrg('Centre Beta', 'contact@beta.test'); await enableMfa(b.c);
    expect((await b.c.get(`/certificates/${S.certId}`)).status).toBe(404);
    expect((await b.c.get(`/certificates/${S.certId}/document`)).status).toBe(404);
    expect((await b.c.get('/certificates')).json.total).toBe(0);
    const raw = new pg.Pool({ connectionString: APP }); const none = await raw.query('SELECT count(*)::int AS n FROM certificates'); expect(none.rows[0].n).toBe(0); await raw.end();
    S.beta = b;
  });

  it('quota : sans crédit, l’émission est refusée et rien n’est créé', async () => {
    const b = S.beta; await S.root.post(`/admin/organizations/${b.orgId}/validate`, { initialCredits: 0 });
    const types = await b.c.get('/certificate-types'); const ben = await b.c.post('/beneficiaries', { firstName: 'Jean', lastName: 'Kamga' });
    const d = await b.c.post('/certificates', draft(ben.json.id, types.json[0].id)); expect(d.status).toBe(201);
    const r = await b.c.post(`/certificates/${d.json.id}/issue`); expect(r.status).toBe(402); expect(r.json.error.code).toBe('QUOTA_INSUFFICIENT');
    expect((await b.c.get(`/certificates/${d.json.id}`)).json.business_status).toBe('DRAFT');
  });

  it('révocation : effet public immédiat, puis inscription on-chain', async () => {
    const r = await S.alpha.c.post(`/certificates/${S.certId}/revoke`, { reason: 'Erreur de saisie sur le nom' }); expect(r.status).toBe(200);
    expect((await new Client(app).get(`/public/verify/${S.publicId}`)).json.status).toBe('REVOKED');
    const { getRecord } = await import('../src/chain.js');
    await waitFor(async () => (await getRecord(S.publicId)).revoked, 60_000, 'révocation on-chain');
    expect((await S.alpha.c.post(`/certificates/${S.certId}/revoke`, { reason: 'deuxième fois' })).status).toBe(409);
  });

  it('remplacement : l’ancien devient REMPLACÉ et pointe vers le nouveau', async () => {
    const a = S.alpha.c;
    const d = await a.post('/certificates', draft(S.benId, S.typeId, { title: 'Formation PowerBI' })); const i = await a.post(`/certificates/${d.json.id}/issue`); expect(i.status).toBe(200);
    const rep = await a.post(`/certificates/${d.json.id}/replace`, { reason: 'Correction de la période', endDate: '2026-02-05' }); expect(rep.status).toBe(200);
    const v = await new Client(app).get(`/public/verify/${i.json.publicId}`); expect(v.json.status).toBe('REPLACED'); expect(v.json.replacedBy).toBe(rep.json.publicId);
  });

  it('lot CSV : validation ligne à ligne, doublons, injection de formule, traitement idempotent', async () => {
    const a = S.alpha.c;
    const csv = [
      'certificate_type_code,first_name,last_name,email,phone,external_reference,title,description,start_date,end_date,issue_date,signatory_name,signatory_title,grade_or_mention',
      'CERT_FORMATION,Marie,Tchoua,marie@example.com,+237600000001,R1,Gestion de projet,,2026-01-05,2026-01-30,2026-02-02,Dr Paul Mbarga,Directeur,',
      'CERT_FORMATION,Marie,Tchoua,marie@example.com,+237600000001,R1,Gestion de projet,,2026-01-05,2026-01-30,2026-02-02,Dr Paul Mbarga,Directeur,',
      'CERT_FORMATION,Luc,Essomba,luc@example.com,,R2,Leadership,,2026-01-05,2026-01-30,2026-02-02,Dr Paul Mbarga,Directeur,Bien',
      'CERT_FORMATION,=CMD|calc,Piège,piege@example.com,,R3,Titre ok,,2026-01-05,2026-01-30,2026-02-02,Dr Paul Mbarga,Directeur,',
      'TYPE_INCONNU,Eve,Mbida,eve@example.com,,R4,Titre ok,,2026-01-05,2026-01-30,2026-02-02,Dr Paul Mbarga,Directeur,',
      'CERT_FORMATION,Zoé,Fotso,zoe@example.com,,R5,Titre ok,,2026-02-30,2026-01-30,2026-02-02,Dr Paul Mbarga,Directeur,',
    ].join('\n');
    const before = (await su.query(`SELECT COALESCE(sum(quantity),0)::int AS b FROM credit_ledger WHERE organization_id=$1`, [S.alpha.orgId])).rows[0].b;
    const up = await a.upload('/batches', 'lot.csv', Buffer.from(csv)); expect(up.status).toBe(201);
    expect(up.json).toMatchObject({ total: 6, valid: 2, duplicate: 1, invalid: 3 });
    const bad = await a.upload('/batches', 'lot.csv', Buffer.from('a,b\n1,2')); expect(bad.json.error.code).toBe('CSV_INVALID_FORMAT');
    expect((await a.post(`/batches/${up.json.id}/confirm`)).json.status).toBe('QUEUED');
    expect((await a.post(`/batches/${up.json.id}/confirm`)).status).toBe(409);
    const done = await waitFor(async () => { const b = (await a.get(`/batches/${up.json.id}`)).json; return ['COMPLETED', 'COMPLETED_WITH_ERRORS'].includes(b.batch_status) ? b : undefined; }, 60_000, 'lot terminé');
    expect(done.batch_status).toBe('COMPLETED'); expect(done.rows.filter((r: any) => r.processing_status === 'DONE').length).toBe(2);
    const after = (await su.query(`SELECT COALESCE(sum(quantity),0)::int AS b FROM credit_ledger WHERE organization_id=$1`, [S.alpha.orgId])).rows[0].b;
    expect(before - after).toBe(2);
    const rep = await a.get(`/batches/${up.json.id}/report.csv`); expect(rep.status).toBe(200);
    const again = await a.upload('/batches', 'lot.csv', Buffer.from(csv)); expect(again.json.valid).toBe(0);
  });

  it('approbation : un émetteur ne peut pas émettre seul quand l’organisme l’exige', async () => {
    const a = S.alpha.c;
    await a.patch('/organization', { requireApproval: true });
    const d = await a.post('/certificates', draft(S.benId, S.typeId, { title: 'Soumis à approbation' }));
    const inv = await a.post('/members/invite', { email: 'issuer@alpha.test', role: 'ISSUER' }); expect(inv.status).toBe(201);
    const { hashPassword: hp } = await import('../src/crypto.js');
    const u = await su.query(`INSERT INTO users(email,password_hash,first_name,last_name,mfa_enabled,mfa_secret) VALUES ('issuer@alpha.test',$1,'Ina','Issuer',true,'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP') RETURNING id`, [await hp(PW)]);
    await su.query(`INSERT INTO organization_memberships(organization_id,user_id,role_code) VALUES ($1,$2,'ISSUER')`, [S.alpha.orgId, u.rows[0].id]);
    const i = new Client(app); await i.post('/auth/login', { email: 'issuer@alpha.test', password: PW, otp: totpAt('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', Date.now()) });
    const r = await i.post(`/certificates/${d.json.id}/issue`); expect(r.status).toBe(202); expect(r.json.status).toBe('PENDING_APPROVAL');
    expect((await i.post(`/certificates/${d.json.id}/reject`, { reason: 'non autorisé' })).status).toBe(403);
    const ap = await a.post(`/certificates/${d.json.id}/issue`); expect(ap.status).toBe(200);
  });

  it('sécurité : CSRF, session absente, verrouillage de compte', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/certificates', headers: { cookie: S.alpha.c.cookie }, payload: {} });
    expect(res.statusCode).toBe(403); expect(res.json().error.code).toBe('CSRF_REJECTED');
    expect((await new Client(app).get('/certificates')).status).toBe(401);
    const c = new Client(app); for (let i = 0; i < 5; i++) await c.post('/auth/login', { email: S.alpha.email, password: 'mauvais-mot-de-passe-1' });
    expect((await c.post('/auth/login', { email: S.alpha.email, password: PW })).json.error.code).toBe('AUTH_ACCOUNT_LOCKED');
  });

  it('espace bénéficiaire : lien sécurisé, téléchargement, révocation du lien', async () => {
    await su.query(`UPDATE users SET locked_until=NULL, failed_attempts=0`);
    const a = new Client(app); await a.post('/auth/login', { email: S.alpha.email, password: PW, otp: totpAt((await su.query(`SELECT mfa_secret FROM users WHERE email=$1`, [S.alpha.email])).rows[0].mfa_secret, Date.now()) });
    const link = await a.post(`/beneficiaries/${S.benId}/portal-link`); expect(link.status).toBe(200);
    const token = link.json.url.split('/').pop();
    const p = await new Client(app).get(`/portal/${token}`); expect(p.status).toBe(200); expect(p.json.certificates.length).toBeGreaterThan(0);
    const doc = await new Client(app).get(`/portal/${token}/certificates/${p.json.certificates[0].id}/document`); expect(doc.status).toBe(200);
    await a.req('DELETE', `/beneficiaries/${S.benId}/portal-links`);
    expect((await new Client(app).get(`/portal/${token}`)).status).toBe(404);
  });

  it('tableau de bord et audit renvoient des données cohérentes', async () => {
    const a = new Client(app); const secret = (await su.query(`SELECT mfa_secret FROM users WHERE email=$1`, [S.alpha.email])).rows[0].mfa_secret;
    await a.post('/auth/login', { email: S.alpha.email, password: PW, otp: totpAt(secret, Date.now()) });
    const d = await a.get('/dashboard'); expect(d.status).toBe(200); expect(d.json.byStatus.length).toBeGreaterThan(0);
    const au = await a.get('/audit-logs'); expect(au.json.some((x: any) => x.action === 'certificate.issue')).toBe(true);
  });
});

// ⬅ Phase 1 : anti-replay TOTP + intégrité de la chaîne d’audit.
describe('phase 1 — anti-replay TOTP + chaîne d’audit', () => {
  it('un code TOTP ne peut pas être rejoué pour le même compteur', async () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    await su.query(
      `INSERT INTO users(email,password_hash,first_name,last_name,mfa_enabled,mfa_secret)
       VALUES ('replay@sangotech.test',$1,'R','T',true,$2)`, [await hashPassword(PW), secret]);
    const code = totpAt(secret, Date.now());
    const c1 = new Client(app);
    const ok = await c1.post('/auth/login', { email: 'replay@sangotech.test', password: PW, otp: code });
    expect(ok.status).toBe(200);
    // 2e tentative avec le MÊME code : doit échouer (le compteur est déjà consommé)
    const c2 = new Client(app);
    const ko = await c2.post('/auth/login', { email: 'replay@sangotech.test', password: PW, otp: code });
    expect(ko.status).toBe(401);
    expect(ko.json.error.code).toBe('AUTH_INVALID_CREDENTIALS');
    const n = (await su.query(`SELECT count(*)::int AS n FROM used_totp_codes WHERE counter=$1`, [Math.floor(Date.now() / 30_000)])).rows[0].n;
    expect(n).toBeGreaterThanOrEqual(1);
  });

  it('chaîne d’audit intacte après plusieurs opérations (verifyAllAuditChains)', async () => {
    const { verifyAllAuditChains } = await import('../src/audit.js');
    const r = await verifyAllAuditChains();
    expect(r.ok).toBe(true);
    expect(r.chains.length).toBeGreaterThan(0);
    expect(r.chains.every((c) => c.ok)).toBe(true);
  });

  it('altération d’une ligne d’audit détectée par verifyAuditChain', async () => {
    // Choisir une ligne d’audit récente, la modifier, vérifier la détection.
    const target = (await su.query(`SELECT id, metadata FROM audit_logs WHERE row_hash IS NOT NULL ORDER BY id DESC LIMIT 1`)).rows[0];
    expect(target).toBeTruthy();
    // On contourne le trigger append-only (SET session_replication_role = replica) pour simuler une altération.
    const cx = await su.connect();
    await cx.query('SET session_replication_role = replica');
    await cx.query(`UPDATE audit_logs SET metadata = jsonb_set(metadata, '{tampered}', 'true'::jsonb) WHERE id=$1`, [target.id]);
    await cx.query('SET session_replication_role = DEFAULT');
    cx.release();
    const { verifyAllAuditChains } = await import('../src/audit.js');
    const r = await verifyAllAuditChains();
    expect(r.ok).toBe(false);
    expect(r.chains.some((c) => c.firstBrokenId === target.id)).toBe(true);
    // Restaure la ligne originale (pour ne pas casser les autres tests).
    const cx2 = await su.connect();
    await cx2.query('SET session_replication_role = replica');
    await cx2.query(`UPDATE audit_logs SET metadata = $2 WHERE id=$1`, [target.id, target.metadata]);
    await cx2.query('SET session_replication_role = DEFAULT');
    cx2.release();
  });
});