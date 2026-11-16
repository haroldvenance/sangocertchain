## 4. `docs/CHOIX_TECHNIQUES.md` (complet)

```markdown
# SangoCertChain — Choix techniques

Ce document consigne les décisions architecturales, avec leur contexte et les
alternatives considérées. Il sert de référence pour les futures évolutions et
les revues de code.

**Dernière mise à jour** : Phase 5.

---

## Sommaire

1. [Backend : Fastify](#1-backend--fastify)
2. [File de tâches : PostgreSQL](#2-file-de-tâches--postgresql)
3. [Frontend : React + Vite](#3-frontend--react--vite)
4. [Isolation multi-organisme : RLS](#4-isolation-multi-organisme--rls)
5. [Hachage des mots de passe : scrypt](#5-hachage-des-mots-de-passe--scrypt)
6. [Signature des manifestes : Ed25519](#6-signature-des-manifestes--ed25519)
7. [Anti-replay TOTP](#7-anti-replay-totp)
8. [Chaîne de hash d'audit](#8-chaîne-de-hash-daudit)
9. [Cache LRU borné](#9-cache-lru-borné)
10. [Healthcheck PostgreSQL en TCP](#10-healthcheck-postgresql-en-tcp)
11. [Identifiant public séparé de l'UUID](#11-identifiant-public-séparé-de-luuid)
12. [Statut métier et statut d'ancrage séparés](#12-statut-métier-et-statut-dancrage-séparés)
13. [Reprise des émissions bloquées](#13-reprise-des-émissions-bloquées)
14. [Alertes d'exploitation](#14-alertes-dexploitation)
15. [Cache de santé S3](#15-cache-de-santé-s3)
16. [Claim atomique des retries d'alertes](#16-claim-atomique-des-retries-dalertes)
17. [Rotation des clés de signature](#17-rotation-des-clés-de-signature)
18. [Génération PDF](#18-génération-pdf)
19. [Déploiement Docker](#19-déploiement-docker)

---

## 1. Backend : Fastify

**Décision** : Fastify 4.x.

**Contexte** : Le cahier des charges V3.2 recommandait NestJS.

**Raisons** :
- **Performance** : Fastify est ~2–3× plus rapide que NestJS sur les endpoints
  JSON triviaux (benchmarks publics, `fastify-benchmarks`).
- **Légèreté** : ~30 dépendances transitives contre ~100 pour NestJS.
- **Plugin system** : `@fastify/cookie`, `@fastify/multipart`,
  `@fastify/rate-limit`, `@fastify/helmet`, `@fastify/cors` — tous officiels,
  maintenus par l'équipe Fastify.
- **Contrôle** : pas d'injection de dépendances magique, la lecture du code
  est directe.

**Compromis** : NestJS offre une structure `modules/services/controllers` plus
normative. Nous compensons par une organisation stricte :

```
src/
├── routes/        # endpoints HTTP (un fichier par domaine)
├── services/      # logique métier réutilisable
├── migrations/    # SQL pur, versionné
├── scripts/       # CLI (create-admin, gen-keys)
├── abi/           # ABI du contrat Solidity
└── *.ts           # utilitaires (crypto, db, auth, audit, chain, config, logger)
```

**Code concerné** : `src/server.ts`, `src/routes/*.ts`.

---

## 2. File de tâches : PostgreSQL

**Décision** : table `jobs` dans PostgreSQL, `SELECT … FOR UPDATE SKIP LOCKED`
pour la concurrence.

**Contexte** : V3.2 recommandait Redis + BullMQ.

**Raisons** :
- **Simplicité opérationnelle** : un seul système à sauvegarder (déjà fait
  pour la DB), pas de Redis à monitorer, pas de perte de jobs si Redis
  redémarre sans persistance.
- **Transactionnalité** : `enqueue()` peut être dans la même transaction que
  l'INSERT du certificat. Si la transaction rollback, le job n'est pas créé.
- **Idempotence** : `ON CONFLICT (dedupe_key)` natif, sans coordination externe.
- **Volume cible** : le pilote vise < 10 000 certificats/mois. Redis + BullMQ
  est surdimensionné.

**Compromis** : pour > 1M jobs/jour ou des besoins de priorisation fine, Redis
serait nécessaire. Migration possible sans casser l'API (le contrat
`claim()` / `done()` / `fail()` est stable).

**Détails d'implémentation** (Phase 2 + 5) :
- `claim()` traite d'abord les orphelines (`RUNNING` verrouillées > 5 min) :
  `orphan_count` incrémenté, `FAILED` après 3 orphelinages
  (`ORPHAN_LIMIT_EXCEEDED`).
- `failPermanent()` : statut `FAILED` immédiat, `last_error` préfixé
  `PERMANENT:`. Utilisé pour les `PermanentJobError` (ex. `ANCHOR_FAILED`,
  template de notification inconnu).
- Backoff exponentiel : 15 s, 30 s, 60 s, …, plafonné à 1 h.

**Code concerné** : `src/jobs.ts`, `src/worker.ts`.

---

## 3. Frontend : React + Vite

**Décision** : SPA React + Vite, servie par nginx.

**Contexte** : V3.2 recommandait Next.js.

**Raisons** :
- **Pas de besoin SSR** : la vérification publique est appelée depuis un QR
  code scanné — le SEO n'est pas un canal d'acquisition.
- **Simplicité** : pas de serveur Node séparé pour le frontend, pas de
  `getServerSideProps`, pas d'ISR, pas de middleware Next.
- **Build** : `vite build` produit du statique pur, servi par nginx (déjà
  dans le `docker-compose.yml`).
- **Coût** : un conteneur de moins, un service de moins à monitorer.

**Compromis** : si un jour le SEO devient stratégique (ex. page vitrine
SANGOTECH), on ajoutera Next.js en amont ou on pré-générera les pages statiques.

**Code concerné** : `web/`, `web/nginx.conf`.

---

## 4. Isolation multi-organisme : RLS

**Décision** : Row-Level Security PostgreSQL forcée (`FORCE ROW LEVEL SECURITY`),
avec `set_config('app.org_id', …, true)` par transaction.

**Alternatives considérées** :
- **Filtre applicatif** : trop fragile, un oubli de `WHERE organization_id = $1`
  suffit à casser l'isolation.
- **Schéma par tenant** : complexe à migrer, surdimensionné pour < 1000 organismes.
- **Base par tenant** : opérationnellement lourd (migrations × N, backups × N).

**Garantie** : même une requête SQL directe sans contexte renvoie 0 ligne
(testé dans `e2e.test.ts`).

**Détails** (Phase 1) :
- `app_org_id()` et `app_bypass()` sont des fonctions SQL `STABLE` lues par
  les policies.
- `tx({ orgId })` pose `app.org_id` ; `tx({ system: true })` pose `app.bypass='on'`
  (réservé aux opérations plateforme : cron, migration, health check).
- `pg_advisory_xact_lock` sérialise les insertions d'audit par chaîne (voir §8).

**Code concerné** : `src/db.ts`, `src/migrations/001_init.sql` (section RLS).

---

## 5. Hachage des mots de passe : scrypt

**Décision** : scrypt (`N=2^15, r=8, p=1`), sans dépendance native.

**Alternatives** :
- **Argon2id** : recommandation OWASP 2024+, mais ajoute un module natif
  (`@node-rs/argon2` ou `argon2`) → complexifie l'image Docker (compilation
  native, multi-arch).
- **bcrypt** : ancien standard, moins résistant aux GPU modernes (mais reste
  acceptable).

**Paramètres** :
- `N=2^15` (32 MiB), `r=8`, `p=1` : compromis mémoire/temps, ~100 ms par hash
  sur un CPU moderne.
- `maxmem=128 MiB` : garde-fou contre les attaques mémoire.

**Robustesse** (Phase 1) : `verifyPassword()` retourne `false` sur hash
malformé (`split('$').length !== 3`, `expected.length === 0`, etc.) au lieu
de crasher. Comparaison à temps constant (`crypto.timingSafeEqual`).

**Plan de migration vers Argon2id** : le préfixe `scrypt$` permet de détecter
l'algorithme au moment du login, et on rehash sur succès — migration
transparente possible sans invalider les sessions.

**Code concerné** : `src/crypto.ts`.

---

## 6. Signature des manifestes : Ed25519

**Décision** : Ed25519 (`crypto.sign(null, data, key)`).

**Alternatives** :
- **ECDSA P-256** : plus lourd, plus lent, courbes plus complexes à parser.
- **RSA-2048** : ~10× plus gros (clé + signature), plus lent.

**Standard** : Ed25519 est utilisé par SSH, Signal, Tor. Les signatures sont
déterministes (pas de nonce aléatoire), la vérification est rapide.

**Manifeste** (Phase 1) : JSON canonique (`canonicalize()` trie les clés,
supprime les `undefined`), signé par `signManifest()`. Le hash SHA-256 du
manifeste est stocké dans `blockchain_anchors.manifest_hash`.

**Rotation** (Phase 5) : voir §17.

**Code concerné** : `src/crypto.ts`, `src/services/issue.ts`.

---

## 7. Anti-replay TOTP

**Décision** : stocker `(user_id, counter)` dans `used_totp_codes`, purge
après 5 min.

**Alternative** : cache mémoire. **Rejeté** : perdu au redémarrage → un code
pourrait être rejoué dans la fenêtre de 90 s après un redéploiement.

**Coût** : 1 INSERT par login MFA (~2 ms). Négligeable.

**Fenêtre de tolérance** : ±1 fenêtre de 30 s (`verifyTotp` teste les
compteurs `now-30s`, `now`, `now+30s`).

**Purge** : worker toutes les 5 min (`purgeOldTotpCodes`).

**Code concerné** : `src/crypto.ts` (`verifyTotp`, `totpCounter`, `totpAt`),
`src/auth.ts` (`verifyTotpOnce`, `purgeOldTotpCodes`).

---

## 8. Chaîne de hash d'audit

**Décision** : chaque ligne `audit_logs` porte `prev_hash` et `row_hash`.
`row_hash = sha256(prev_hash + '|' + canonical_content)`.

**Alternative** : Merkle tree (plus efficace pour de gros volumes). **Rejeté** :
complexité inutile pour ~1 M lignes/an. Une chaîne linéaire est auditable en
O(n) et détecte toute altération.

**Sérialisation** : `pg_advisory_xact_lock(hashtext('audit_chain:<chainKey>'))`
sérialise les insertions d'une même chaîne (par organisme, ou `'system'` pour
les événements globaux) sans bloquer les autres chaînes.

**Vérification** : job worker toutes les 30 min, `verifyAllAuditChains()`.
Alerte si `ok: false`. La première ligne de chaque chaîne peut partir d'un
`prev_hash` arbitraire (l'ancrage de départ est en base de confiance).

**Code concerné** : `src/audit.ts`, `src/migrations/003_security_hardening.sql`.

---

## 9. Cache LRU borné

**Décision** : `LruCache<string, CacheEntry>(1000)` pour `liveCache` (cache
des preuves on-chain dans `verify.ts`), TTL 60 s.

**Alternative** : `Map` sans borne. **Rejeté** : fuite mémoire sous charge de
vérification (10 000 vérifications/heure = 10 000 entrées/heure).

**Compromis** : à 1000 entrées, on a ~1 % de hit rate loss par rapport à un
cache non borné, mais on a une borne stricte.

**Implémentation** : `Map` réordonnée à chaque `get`/`set` (O(1) amorti).
`prune()` retire les entrées expirées (`until < Date.now()`).

**Code concerné** : `src/lru.ts`, `src/services/verify.ts`.

---

## 10. Healthcheck PostgreSQL en TCP

**Décision** : `pg_isready -h localhost` (TCP) + `start_period: 20s`.

**Alternative** : `pg_isready -U postgres` (socket). **Rejeté** : le healthcheck
passe pendant l'`initdb` temporaire (socket only), avant que le serveur TCP
ne soit prêt → race condition sur `migrate`.

**Détail** : au tout premier démarrage, l'entrypoint PostgreSQL lance un
serveur temporaire en socket-only pour l'`initdb`, puis bascule sur le serveur
définitif (TCP). Le `start_period: 20s` laisse le temps à la transition.

**Code concerné** : `docker-compose.yml` (service `db`).

---

## 11. Identifiant public séparé de l'UUID

**Décision** : `certificates.id` (UUID v4) + `certificates.public_id`
(`SC-2026-XXXXXXXXXX`).

**Raisons** :
- L'UUID fuite la cardinalité (ordre de création).
- `public_id` contient l'année → lisible humainement.
- Alphabet sans caractères ambigus (`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`) →
  10 caractères = 32^10 ≈ 10^15 combinaisons, largement suffisant.
- Format vérifié par `PUBLIC_ID_RE = /^SC-\d{4}-[2-9A-HJ-NP-Z]{10}$/`.

**Génération** : `generatePublicId(year)` avec détection de collision
(5 tentatives, re-génération si déjà pris).

**Code concerné** : `src/crypto.ts`, `src/services/issue.ts`.

---

## 12. Statut métier et statut d'ancrage séparés

**Décision** : `business_status` sur `certificates`, `anchor_status` sur
`blockchain_anchors`.

**Raisons** :
- Un certificat peut être `ISSUED` (métier) ET `PENDING` (ancrage).
- Une panne blockchain ne doit pas bloquer l'émission métier (V3 §5.2).
- La vérification publique lit les deux et compose le statut final :
  - `business_status = 'REVOKED'` → statut final `REVOKED`, quel que soit
    l'ancrage.
  - `business_status = 'ISSUED'` et `anchor_status = 'CONFIRMED'` → statut
    final `AUTHENTIC_ACTIVE`.
  - `business_status = 'ISSUED'` et `anchor_status ≠ 'CONFIRMED'` → statut
    final `PENDING` (jamais `AUTHENTIC_ACTIVE` avant confirmation).

**Composition** : voir `verifyCertificate()` dans `src/services/verify.ts`.

**Code concerné** : `src/migrations/001_init.sql`, `src/services/verify.ts`.

---

## 13. Reprise des émissions bloquées

**Décision** : worker toutes les 60 s, sélectionne les `ISSUING` > 5 min,
trace d'audit `certificate.recover_issuing`, appelle `finalizeIssue`.

**Alternative** : verrou consultatif `pg_advisory_lock` sur le certificat.
**Rejeté** : `finalizeIssue` fait déjà `SELECT … FOR UPDATE` sur
`certificates` dans sa transaction — un second verrou serait redondant.

**Idempotence** :
- `consume()` est idempotent par `ISSUE:<certId>`.
- `finalizeIssue` vérifie `business_status === 'ISSUING'` avant UPDATE final.
- En cas d'échec avant `ISSUED`, le crédit est libéré (`release()`) et le
  certificat repasse `DRAFT`.

**Code concerné** : `src/services/issue.ts` (`finalizeIssue`,
`sweepStaleIssuing`), `src/worker.ts`.

---

## 14. Alertes d'exploitation

**Décision** : deux tables — `ops_alert_state` (une ligne par clé d'alerte,
avec `active`, `last_sent_at`, `suppressed`) et `ops_alerts` (journal de tous
les envois, y compris échoués, avec statut `SENT`, `FAILED`, `SKIPPED`,
`SUPPRESSED`, `RETRYING`).

**Raisons** :
- `ops_alert_state` : évite le spam (cooldown 60 min, rappel après cooldown
  tant que la condition persiste).
- `ops_alerts` : audit complet pour investigation post-incident.

**Non-alternatives** : pas d'alerting externe (Prometheus, Grafana) pour le
MVP — la console SANGOTECH `/app/admin/exploitation` suffit pour < 50 organismes.

**Types d'alertes** :
- **`FIRING`** : franchissement du seuil.
- **`REMINDER`** : rappel après `ALERT_COOLDOWN_MIN` tant que la condition persiste.
- **`RESOLVED`** : retour à la normale.
- **`EVENT`** : événement ponctuel (échec définitif d'ancrage, échec de
  révocation), plafonné par `ANCHOR_ALERT_BURST` par fenêtre de cooldown.

**Déduplication multi-workers** : `FOR UPDATE` sur `ops_alert_state` sérialise
les `evaluateState()` concurrents.

**Code concerné** : `src/services/alerts.ts`, `src/services/monitor.ts`,
`src/migrations/002_ops_alerts.sql`.

---

## 15. Cache de santé S3

**Décision** : 30 s de cache sur `HeadBucket`, invalidation sur échec.

**Raisons** :
- Monitoring appelle `/health/ready` toutes les 5–10 s (Caddy, uptime-checker).
- Sans cache : ~10 000 HeadBucket/jour inutiles, coût S3 et latence.
- 30 s : détecte une indisponibilité en < 30 s, sans saturer S3.

**Ne cache pas les échecs** : un HeadBucket qui échoue est retenté au prochain
appel (`value = null`), pour détecter rapidement la reprise du service.

**Testabilité** (Phase 5) : `__setStorageCheckFn()` injecte une fonction de
vérification, permettant des tests déterministes sans bucket réel.

**Code concerné** : `src/storage.ts`.

---

## 16. Claim atomique des retries d'alertes

**Décision** : statut intermédiaire `RETRYING` + `FOR UPDATE SKIP LOCKED` pour
réclamer les alertes à retenter.

**Problème résolu** (Phase 5) : sans claim, deux processus (API + worker)
pouvaient sélectionner la même alerte `FAILED` et envoyer deux fois le même
e-mail.

**Mécanisme** :
1. `UPDATE ops_alerts SET status='RETRYING'` avec `FOR UPDATE SKIP LOCKED`
   sur la sous-requête.
2. Traitement (`attemptSend`), puis `SENT` ou `FAILED`.
3. Si un process crash, le `RETRYING` > 5 min est remis en `FAILED` au cycle
   suivant (`retryFailedAlerts` appelle `UPDATE … WHERE status='RETRYING' AND
   last_attempt_at < now() - interval '5 minutes'`).

**Budget temps** : `RETRY_TIME_BUDGET_MS` (45 s par défaut) borne la durée du
retry. Si dépassé, les alertes non traitées sont remises en `FAILED` (seront
reprises au prochain cycle).

**Contrainte de démarrage** :
`retryBatchSize(3) × SMTP_SOCKET_TIMEOUT_MS(10s) < RETRY_TIME_BUDGET_MS(45s) <
MONITOR_INTERVAL_SEC(60s) × 1000`. Vérifiée par `assertProductionConfig()`.

**Code concerné** : `src/services/alerts.ts` (`retryFailedAlerts`),
`src/migrations/005_ops_retrying.sql`.

---

## 17. Rotation des clés de signature

**Décision** : archivage des clés publiques dans
`MANIFEST_SIGNING_PUBLIC_KEYS_JSON`, résolution par `signing_key_id`.

**Problème résolu** (Phase 5) : sans archive, `verifyManifestSignature`
(ancienne version) ne connaissait que la clé courante → les anciens manifestes
n'étaient plus vérifiables après une rotation.

**Mécanisme** :
- `MANIFEST_SIGNING_KEY_ID` : ID de la clé courante (ex. `sct-2026-2`).
- `MANIFEST_SIGNING_PUBLIC_KEYS_JSON` : objet JSON `{ keyId: pemPublic }`
  contenant les clés archivées (toutes les clés précédentes).
- `publicKeyPemFor(keyId)` : retourne la clé publique associée à un ID
  (courante si `keyId === MANIFEST_SIGNING_KEY_ID`, sinon depuis l'archive).
- `verifyManifestSignature(canonical, sig, keyId?)` : essaie la clé courante
  puis les archivées (ou seulement `keyId` si fourni).
- `proofBundle()` : retourne `manifestSignature.publicKeyPem` correspondant
  au `signing_key_id` du certificat.

**Procédure détaillée** : voir `docs/EXPLOITATION.md` §7.

**Code concerné** : `src/config.ts` (`parsePublicKeysJson`), `src/crypto.ts`
(`publicKeyPemFor`, `verifyManifestSignature`), `src/services/verify.ts`
(`proofBundle`).

---

## 18. Génération PDF

**Décision** : `pdfkit` + `qrcode`, layout A4 paysage.

**Alternatives** :
- **Puppeteer** : rendu HTML/CSS plus flexible, mais 300 Mo d'image Docker et
  ~2 s par PDF.
- **LibreOffice headless** : 500 Mo, lent, orienté bureautique.

**Choix** : `pdfkit` (2 Mo, ~50 ms par PDF, dépendances minimales).
Suffisant pour un layout fixe (titre, bénéficiaire, signature, QR).

**Aperçu vs émis** (Phase 3) : en aperçu (`preview: true`), pas de QR
scannable (placeholder visuel), et watermark `APERÇU`. Le PDF final est figé
(hash SHA-256 stocké).

**Code concerné** : `src/pdf.ts`.

---

## 19. Déploiement Docker

**Décision** : Docker Compose, deux fichiers (`docker-compose.yml` pour dev,
`docker-compose.prod.yml` pour prod avec Caddy).

**Services** :
- `db` : PostgreSQL 16 (healthcheck TCP, `start_period`).
- `minio` : MinIO (dev uniquement, S3 managé en prod).
- `migrate` : applique les migrations, sort après succès.
- `api` : Fastify (port 3000 interne).
- `worker` : file de tâches (pas d'exposition réseau).
- `web` : nginx (build Vite), port configurable (`WEB_PORT`).
- `caddy` : TLS automatique (prod uniquement).

**Environnements** :
- Dev : `docker compose up -d --build` + `docker-compose.yml`.
- Prod : `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`.

**Sauvegardes** : `deploy/backup.sh` (cron recommandé toutes les 6 h).

**Code concerné** : `docker-compose.yml`, `docker-compose.prod.yml`,
`deploy/Caddyfile`, `deploy/backup.sh`.
```
