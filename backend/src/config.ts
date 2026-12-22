const env = process.env;

const bool = (v: string | undefined, d: boolean): boolean => {
  if (v === undefined) return d;
  const s = v.trim().toLowerCase();
  if (s === '') return d;
  return ['1', 'true', 'yes', 'on'].includes(s);
};
const num = (v: string | undefined, d: number): number => {
  if (v === undefined || v === '') return d;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : d;
};

function parseTrustProxy(v: string | undefined): string | boolean | undefined {
  if (v === undefined) return undefined;
  const s = v.trim();
  if (s === '') return undefined;
  if (s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
  for (const p of parts) {
    if (/^(loopback|linklocal|uniquelocal)$/.test(p)) continue;
    if (/^[0-9a-fA-F.:]+\/[0-9]{1,3}$/.test(p)) continue;
    throw new Error(`TRUST_PROXY_CIDR invalide : "${p}" (attendu : CIDR, loopback, linklocal ou uniquelocal).`);
  }
  return parts.join(',');
}

// Parse MANIFEST_SIGNING_PUBLIC_KEYS_JSON — map { keyId: pemPublic } pour
// vérifier les manifestes signés par d'anciennes clés après rotation.
function parsePublicKeysJson(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const s = v.trim();
  if (s === '') return undefined;
  try { JSON.parse(s); return s; }
  catch (e: any) { throw new Error(`MANIFEST_SIGNING_PUBLIC_KEYS_JSON invalide : ${e.message}`); }
}

const monitorIntervalSec = num(env.MONITOR_INTERVAL_SEC, 60);

export const config = {
  env: env.NODE_ENV ?? 'development',
  port: num(env.PORT, 3000),
  trustProxy: parseTrustProxy(env.TRUST_PROXY_CIDR),
  databaseUrl: env.DATABASE_URL ?? 'postgres://sango_app:sango_app@localhost:5432/sangocertchain',
  databaseAdminUrl: env.DATABASE_ADMIN_URL ?? env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/sangocertchain',
  appDbPassword: env.APP_DB_PASSWORD,
  publicBaseUrl: (env.PUBLIC_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, ''),
  corsOrigins: (env.CORS_ORIGINS ?? env.PUBLIC_BASE_URL ?? 'http://localhost:8080').split(',').map((s) => s.trim()).filter(Boolean),
  cookieSecure: bool(env.COOKIE_SECURE, env.NODE_ENV === 'production'),
  cookiePrefixed: bool(env.COOKIE_PREFIXED, env.NODE_ENV === 'production'),
  sessionHours: num(env.SESSION_HOURS, 12),
  enforceMfa: bool(env.ENFORCE_MFA, true),
  db: {
    statementTimeoutMs: num(env.DB_STATEMENT_TIMEOUT_MS, 15_000),
    idleTxTimeoutMs: num(env.DB_IDLE_TX_TIMEOUT_MS, 20_000),
    lockTimeoutMs: num(env.DB_LOCK_TIMEOUT_MS, 5_000),
    poolMax: num(env.DB_POOL_MAX, 20),
  },
  s3: {
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION ?? 'us-east-1',
    bucket: env.S3_BUCKET ?? 'sangocertchain',
    accessKeyId: env.S3_ACCESS_KEY ?? '',
    secretAccessKey: env.S3_SECRET_KEY ?? '',
    forcePathStyle: bool(env.S3_FORCE_PATH_STYLE, true),
  },
  signingKeyPem: env.MANIFEST_SIGNING_KEY_PEM?.replace(/\\n/g, '\n'),
  signingKeyId: env.MANIFEST_SIGNING_KEY_ID ?? 'sct-2026-1',
  signingPublicKeysJson: parsePublicKeysJson(env.MANIFEST_SIGNING_PUBLIC_KEYS_JSON),
  chain: {
    rpcUrl: env.CHAIN_RPC_URL,
    rpcFallbackUrl: env.CHAIN_RPC_FALLBACK_URL,
    chainId: env.CHAIN_ID ? Number(env.CHAIN_ID) : undefined,
    contractAddress: env.CONTRACT_ADDRESS,
    privateKey: env.ANCHOR_PRIVATE_KEY,
    confirmations: num(env.CHAIN_CONFIRMATIONS, 3),
    explorerTxUrl: env.CHAIN_EXPLORER_TX_URL ?? '',
    verifyLive: bool(env.VERIFY_LIVE_CHAIN, true),
    maxAttempts: num(env.ANCHOR_MAX_ATTEMPTS, 10),
  },
  smtp: {
    host: env.SMTP_HOST,
    port: num(env.SMTP_PORT, 587),
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM ?? 'SangoCertChain <no-reply@localhost>',
    // Phase 5 — timeouts bornés pour que retryFailedAlerts() ait une durée
    // prévisible. Voir ops.retryBatchSize / retryTimeBudgetMs ci-dessous.
    connectionTimeoutMs: num(env.SMTP_CONNECTION_TIMEOUT_MS, 10_000),
    socketTimeoutMs: num(env.SMTP_SOCKET_TIMEOUT_MS, 10_000),
  },
  ops: {
    alertEmail: env.OPS_ALERT_EMAIL ?? '',
    cooldownMin: num(env.ALERT_COOLDOWN_MIN, 60),
    monitorIntervalSec,
    // Phase 5 — budget du retry des alertes par cycle de monitor.
    //   retryBatchSize × smtp.socketTimeoutMs doit rester < retryTimeBudgetMs.
    //   retryTimeBudgetMs doit rester < monitorIntervalSec × 1000.
    retryBatchSize: 3,
    retryTimeBudgetMs: num(env.RETRY_TIME_BUDGET_MS, Math.floor(monitorIntervalSec * 0.75 * 1000)),
    queueFailedThreshold: num(env.QUEUE_FAILED_THRESHOLD, 3),
    queuePendingAgeMin: num(env.QUEUE_PENDING_AGE_MIN, 10),
    queueStuckMin: num(env.QUEUE_STUCK_MIN, 10),
    anchorPendingMaxMin: num(env.ANCHOR_PENDING_MAX_MIN, 30),
    workerHeartbeatMaxSec: num(env.WORKER_HEARTBEAT_MAX_SEC, 180),
    anchorAlertBurst: num(env.ANCHOR_ALERT_BURST, 5),
    alertMaxAttempts: num(env.ALERT_MAX_ATTEMPTS, 5),
    alertRetryMin: num(env.ALERT_RETRY_MIN, 5),
    sendResolved: bool(env.ALERT_SEND_RESOLVED, true),
    optional: bool(env.ALERTS_OPTIONAL, false),
  },
  limits: {
    csvMaxBytes: num(env.CSV_MAX_BYTES, 2 * 1024 * 1024),
    csvMaxRows: num(env.CSV_MAX_ROWS, 500),
    xlsxMaxBytes: num(env.XLSX_MAX_BYTES, 5 * 1024 * 1024),
    pdfVerifyMaxBytes: num(env.PDF_VERIFY_MAX_BYTES, 10 * 1024 * 1024),
    docMaxBytes: num(env.ORG_DOC_MAX_BYTES, 5 * 1024 * 1024),
    portalLinkDays: num(env.PORTAL_LINK_DAYS, 30),
    loginPerMinute: num(env.LOGIN_RATE_MAX, 10),
    // Document propre de l'organisme (PDF/PNG/JPEG sur lequel on appose le QR de vérification)
    customDocMaxBytes: num(env.CUSTOM_DOC_MAX_BYTES, 10 * 1024 * 1024),
    customDocMaxPages: num(env.CUSTOM_DOC_MAX_PAGES, 20),
    // Espace bénéficiaire (identité globale)
    portalActivationDays: num(env.PORTAL_ACTIVATION_DAYS, 7),
    portalSessionHours: num(env.PORTAL_SESSION_HOURS, 12),
    identityCheckPerMinute: num(env.IDENTITY_CHECK_RATE_MAX, 30),
    identityTokenMinutes: num(env.IDENTITY_TOKEN_MINUTES, 15),
  },
};

export const SESSION_COOKIE = config.cookiePrefixed ? '__Host-sct_session' : 'sct_session';
export const SESSION_COOKIE_ALIASES = config.cookiePrefixed ? [SESSION_COOKIE, 'sct_session'] : [SESSION_COOKIE];
// Session de l'espace BÉNÉFICIAIRE : cookie distinct, jamais mélangé à la session organisme.
export const PORTAL_COOKIE = config.cookiePrefixed ? '__Host-sct_portal' : 'sct_portal';
export const PORTAL_COOKIE_ALIASES = config.cookiePrefixed ? [PORTAL_COOKIE, 'sct_portal'] : [PORTAL_COOKIE];

export function assertProductionConfig(): string[] {
  const problems: string[] = [];
  if (!config.signingKeyPem) problems.push('MANIFEST_SIGNING_KEY_PEM manquant');
  if (!config.s3.accessKeyId) problems.push('S3_ACCESS_KEY manquant');
  if (config.env === 'production') {
    if (!config.cookieSecure) problems.push('COOKIE_SECURE doit être actif en production');
    if (!config.publicBaseUrl.startsWith('https://')) problems.push('PUBLIC_BASE_URL doit être en https en production');
    if (config.trustProxy === true) problems.push('TRUST_PROXY_CIDR=true interdit en production — spécifier un CIDR, loopback ou uniquelocal');
    if (!config.ops.optional) {
      if (!config.ops.alertEmail) problems.push('OPS_ALERT_EMAIL manquant — ou ALERTS_OPTIONAL=true');
      if (!config.smtp.host) problems.push('SMTP_HOST manquant — ou ALERTS_OPTIONAL=true');
    }
  }
  // Cohérence budget retry (production ET développement).
  const smtpWorstMs = config.ops.retryBatchSize * config.smtp.socketTimeoutMs;
  if (smtpWorstMs > config.ops.retryTimeBudgetMs) {
    problems.push(
      `Budget retry incohérent : retryBatchSize(${config.ops.retryBatchSize}) × smtp.socketTimeoutMs(${config.smtp.socketTimeoutMs}) = ${smtpWorstMs}ms > retryTimeBudgetMs(${config.ops.retryTimeBudgetMs}ms)`
    );
  }
  if (config.ops.retryTimeBudgetMs >= config.ops.monitorIntervalSec * 1000) {
    problems.push(
      `Budget retry incohérent : retryTimeBudgetMs(${config.ops.retryTimeBudgetMs}ms) >= monitorIntervalSec(${config.ops.monitorIntervalSec}s) × 1000`
    );
  }
  return problems;
}