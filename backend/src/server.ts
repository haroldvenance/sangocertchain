import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { config, assertProductionConfig, SESSION_COOKIE_ALIASES, PORTAL_COOKIE_ALIASES } from './config.js';
import { AppError, E } from './errors.js';
import { authRoutes } from './routes/auth.js';
import { orgRoutes } from './routes/org.js';
import { certRoutes } from './routes/certs.js';
import { publicRoutes } from './routes/public.js';
import { portalSpaceRoutes } from './routes/portal-space.js';
import { adminRoutes } from './routes/admin.js';
import { ensureBucket } from './storage.js';
import { pool } from './db.js';
import { startMonitor } from './services/monitor.js';

export async function buildApp() {
  const app = Fastify({
    trustProxy: config.trustProxy ?? false,
    bodyLimit: 1024 * 1024,
    genReqId: () => randomUUID(),
    logger: { level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.cookie', 'req.headers.authorization'] },
  });
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } });
  await app.register(cors, { origin: config.corsOrigins, credentials: true });
  await app.register(cookie);
  await app.register(multipart, { limits: { files: 1, fields: 5, parts: 8 } });
  await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });

  /**
   * CSRF : deux couches pour les requêtes mutantes authentifiées par cookie.
   *   (1) en-tête `x-requested-with: sangocertchain` (contrat frontend, non
   *       ajoutable cross-origin sans preflight CORS qui échouerait).
   *   (2) Origin/Referer strictement dans CORS_ORIGINS.
   * Une requête non authentifiée (pas de cookie de session) n'a pas besoin de CSRF.
   */
  app.addHook('onRequest', async (req) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
    const cookies = req.cookies ?? {};
    const hasSession = [...SESSION_COOKIE_ALIASES, ...PORTAL_COOKIE_ALIASES].some((n) => typeof cookies[n] === 'string' && cookies[n]);
    if (!hasSession) return;

    const hasCustomHeader = req.headers['x-requested-with'] === 'sangocertchain';

    const originHeader = req.headers.origin ?? req.headers.referer;
    let originOk = false;
    if (originHeader) {
      try { originOk = config.corsOrigins.includes(new URL(String(originHeader)).origin); } catch { originOk = false; }
    }
    if (!hasCustomHeader && !originOk) throw E.csrfRejected();
  });

  app.addHook('onSend', async (_req, reply) => { reply.header('x-request-id', _req.id); });

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, details: err.details, requestId: req.id } });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Les données fournies sont invalides.', details: err.issues, requestId: req.id } });
    }
    if (err.statusCode === 429) return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Trop de requêtes. Réessayez dans un instant.', requestId: req.id } });
    if (err.code === 'FST_REQ_FILE_TOO_LARGE' || err.code === 'FST_FILES_LIMIT') return reply.code(413).send({ error: { code: 'FILE_TOO_LARGE', message: 'Fichier trop volumineux.', requestId: req.id } });
    // Trigger d'immutabilité : P0001 avec message CERT_IMMUTABLE (voir 001_init.sql).
    if (err.code === 'P0001' && String(err.message).includes('CERT_IMMUTABLE')) {
      return reply.code(409).send({ error: { code: 'CERT_IMMUTABLE', message: 'Ce certificat ne peut plus être modifié.', requestId: req.id } });
    }
    if (['ECONNREFUSED', 'ETIMEDOUT', '57P01', '57P03', '08006', '08001'].includes(err.code)) {
      req.log.error({ err }, 'dependency unavailable');
      return reply.code(503).send({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service momentanément indisponible. Réessayez dans un instant.', requestId: req.id } });
    }
    if (err.code === '23505') return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Cette ressource existe déjà.', requestId: req.id } });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: { code: 'BAD_REQUEST', message: 'Requête invalide.', requestId: req.id } });
    req.log.error({ err }, 'unhandled');
    return reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue.', requestId: req.id } });
  });
  app.setNotFoundHandler((req, reply) => reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Route introuvable.', requestId: req.id } }));

  await app.register(async (api) => {
    await api.register(publicRoutes); await api.register(portalSpaceRoutes); await api.register(authRoutes); await api.register(orgRoutes);
    await api.register(certRoutes); await api.register(adminRoutes);
  }, { prefix: '/api' });

  if (config.env === 'production' && !config.cookiePrefixed) {
    app.log.warn('COOKIE_PREFIXED=false en production : cookies émis sans préfixe __Host-.');
  }
  return app;
}

if (process.argv[1]?.endsWith('server.js') || process.argv[1]?.endsWith('server.ts')) {
  const problems = assertProductionConfig();
  if (problems.length) { console.error('Configuration invalide :', problems.join(' ; ')); process.exit(1); }
  const app = await buildApp();
  await ensureBucket().catch((e) => app.log.warn({ err: e?.message }, 'bucket check failed'));
  await app.listen({ port: config.port, host: '0.0.0.0' });
  startMonitor('api');
  const stop = () => app.close().then(() => pool.end()).then(() => process.exit(0));
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}