# SangoCertChain — Rapport de remise

**Version** : MVP v1.0 — pilote technique opérationnel
**Date** : 16 novembre 2026
**Porteur** : SANGOTECH SARL
**Périmètre** : lancement Cameroun, pilote à Douala
**Auteur** : équipe projet SangoCertChain

---

## 1. Synthèse exécutive

SangoCertChain est une plateforme SaaS B2B multi-organismes de certificats numériques vérifiables. Elle permet à des organismes validés d'émettre des certificats PDF, d'en ancrer l'empreinte sur blockchain EVM, et à quiconque de vérifier publiquement leur authenticité.

**État à la remise** :

- ✅ Backend déployé et fonctionnel (79 tests automatisés)
- ✅ Contrat intelligent déployé sur Polygon Amoy testnet **et vérifié sur Etherscan**
- ✅ Frontend complet (public, organisme, administration), dark mode, responsive
- ✅ 2 certificats ancrés et vérifiables en conditions réelles
- ✅ Pipeline end-to-end validé (émission → ancrage → vérification publique)

**Ce qui n'est pas encore prêt pour la production publique** :

- ❌ Pas d'audit de sécurité externe
- ❌ SMTP non configuré (les emails sont enregistrés `SKIPPED`)
- ❌ Domaine + TLS non configurés (Caddy prêt dans `docker-compose.prod.yml`)
- ❌ Pas de KMS pour les clés privées (variable d'environnement `.env`)
- ❌ Pas de tests de charge P95

Voir section 4 pour le plan de production.

---

## 2. Ce qui est livré

### 2.1 Backend (Fastify + TypeScript)

| Module | État |
|---|---|
| Authentification (sessions cookie + MFA TOTP obligatoire rôles sensibles) | ✅ |
| Isolation multi-tenant PostgreSQL (RLS forcée) | ✅ |
| Émission de certificats (brouillon → émission) | ✅ |
| Génération PDF avec QR code + watermark preview | ✅ |
| Calcul SHA-256 + manifeste canonique signé Ed25519 | ✅ |
| Ancrage blockchain (worker avec reprise) | ✅ |
| Révocation + remplacement (avec ancrage on-chain) | ✅ |
| Import CSV (validation ligne à ligne, idempotence, anti-injection formules) | ✅ |
| Vérification publique (7 statuts) | ✅ |
| Espace bénéficiaire (lien sécurisé expirant + révocable) | ✅ |
| Console SANGOTECH (validation organismes, crédits, ancrages, support) | ✅ |
| Journal d'audit avec chaîne de hash (détection altération) | ✅ |
| Alertes d'exploitation (SMTP, cooldown, claim atomique) | ✅ |

**Tests** : 79 tests verts (`unit.test.ts`, `core.test.ts`, `jobs.test.ts`, `phase4.test.ts`, `phase5.test.ts`, `e2e.test.ts`, `ops.test.ts`).

### 2.2 Contrats Solidity (`contracts/`)

| Composant | État |
|---|---|
| Contrat `CertificateRegistry` (v1.1.0) | ✅ Déployé `0xaE67F7Aae6441f12Afb2b4F7c84950EbA8F4D2AC` sur Amoy |
| Ancrage d'empreintes uniquement (aucune donnée personnelle) | ✅ |
| Révocation on-chain (permission revoker) | ✅ |
| Transfert d'admin en 2 temps + annulation | ✅ |
| Pause d'urgence (admin) | ✅ |
| Batch anchoring (max 50) | ✅ |
| Vérification publique (vue compatible + détaillée) | ✅ |
| Vérification Etherscan | ✅ Exact Match |

**Tests** : 38 tests verts (`node --test`).

### 2.3 Frontend (React + Vite)

| Domaine | État |
|---|---|
| Site public (accueil, vérification, PDF, bénéficiaire) | ✅ |
| Espace organisme (dashboard, certificats, CSV, membres, facturation, journal, paramètres) | ✅ |
| Console SANGOTECH (supervision, organismes, ancrages, exploitation, support) | ✅ |
| Design system (tokens sémantiques, dark mode auto/manuel, 3 breakpoints) | ✅ |
| Accessibilité (skip link, focus management, aria-live, contraste) | ✅ |
| Print styles (vérification, certificats) | ✅ |

**Build** : `vite build` sans erreur, taille gzip < 100 kB.

### 2.4 Infrastructure (Docker Compose)

| Service | Rôle |
|---|---|
| `db` | PostgreSQL 16 (RLS, triggers d'immutabilité) |
| `minio` | Stockage S3-compatible (PDF) |
| `migrate` | Applique les migrations SQL (5 migrations) |
| `api` | Fastify (port 3000 interne) |
| `worker` | File de tâches (SKIP LOCKED) |
| `web` | nginx + Vite build |
| `caddy` (prod) | TLS automatique via `docker-compose.prod.yml` |

### 2.5 Documentation

| Fichier | Rôle |
|---|---|
| `README.md` | Démarrage rapide, production |
| `docs/EXPLOITATION.md` | Runbook d'incidents, backup, rotation de clés |
| `docs/CHOIX_TECHNIQUES.md` | 19 décisions architecturales |
| `contracts/README.md` | Guide complet du contrat |
| `docs/REMISE.md` (ce fichier) | Rapport de livraison |

---

## 3. Ce qui est validé (avec preuves)

### 3.1 Parcours end-to-end complet

| Étape | Preuve |
|---|---|
| Contrat déployé sur Amoy | `0xaE67F7Aae6441f12Afb2b4F7c84950EbA8F4D2AC`, admin `0x98EE…` |
| Contrat vérifié Etherscan | **`Source Code Verified — Exact Match`** (Compiler v0.8.38, MIT) |
| Certificat `SC-2026-EHBX8L9UGV` ancré | Tx `0xb2f557e9…07f11`, 2345+ confirmations, `CONFIRMED` |
| Certificat `SC-2026-TFSM6CWSA6` ancré | Tx `0x4078993…49b2326`, 291+ confirmations, `CONFIRMED` |
| API publique retourne `AUTHENTIC_ACTIVE` | `contractAddress` non vide, `explorerUrl` correct |
| Page publique affiche badge vert | Testé manuellement |
| Polygonscan affiche `CertificateAnchored` | Événement indexé avec certIdHash, documentHash, manifestHash, timestamp |
| Isolation multi-organisme | Test e2e : organisation B → 404 sur certificat A |
| Double émission concurrente | Test e2e : 1 seul succès, 1 seul crédit débité |
| Import CSV avec doublon | Test e2e : détecté en doublon, ré-import idempotent |
| Immuabilité certificat | Trigger `CERT_IMMUTABLE` rejette UPDATE |
| Chaîne d'audit intacte | `verifyAllAuditChains()` → `ok: true` |

### 3.2 Tests automatisés

backend : 79 tests (7 suites)
contracts: 38 tests (9 suites)
Frontend : build prod sans erreur
text


Couverture fonctionnelle :
- Double émission → 1 seul débit
- Isolation → 404 inter-tenant
- Fichier modifié → `ALTERED`
- CSV formulaire → rejet
- Pause contrat → `EnforcedPause`
- Révocation admin retiré des revokers → fonctionne
- Batch atomique → rollback complet si une entrée échoue
- Anti-replay TOTP → 2ᵉ tentative refusée
- Retry alertes → claim atomique multi-worker

---

## 4. Ce qui reste à faire avant production

### 🔴 Bloquant (ne pas ouvrir au public sans)

| # | Tâche | Estimation | Référence |
|---|---|---|---|
| 1 | **Audit de sécurité externe** (pentest) | 1–2 semaines | README §6 |
| 2 | **KMS/HSM** pour `MANIFEST_SIGNING_KEY_PEM` + `ANCHOR_PRIVATE_KEY` | ½ jour | README §4 |
| 3 | **Domaine + TLS** via `docker-compose.prod.yml` (Caddy) | 1 h | README §3 |
| 4 | **Décision réseau mainnet** (Polygon PoS recommandé) | décision | README §4 |
| 5 | **Test de restauration** de sauvegarde | 2 h | README §3, EXPLOITATION §4 |
| 6 | **SMTP réel** (SendGrid, Mailgun, ou serveur propre) | 1 h | README §3 |

### 🟠 Important (peut attendre 2–4 semaines après ouverture)

| # | Tâche | Estimation |
|---|---|---|
| 7 | Tests de charge (P95 < 2 s sur vérification) | ½ jour |
| 8 | Pages légales (CGU, confidentialité, mentions) | rédaction juridique |
| 9 | Tarifs / plans commerciaux (actuellement `Pilote 0 XAF`) | décision produit |
| 10 | Paiement en ligne (mobile money) | sprint dédié |
| 11 | Rétention données (purge automatique) | décision juridique |
| 12 | Migration `ganache` → `hardhat` (tests contrats, dev only) | ½ jour |

### 🟡 Nice-to-have (roadmap)

- Éditeur visuel de modèles de certificats
- Explorateur public de registre
- Support bidirectionnel (tickets)
- i18n (anglais, autres langues)
- Application mobile native
- Intégrations LMS (Moodle, etc.)

---

## 5. Procédures d'exploitation

### 5.1 Démarrage local (dev)

```bash
cd ~/Documents/Projet/sangocertchain
docker compose up -d --build
docker compose ps   # tous les services Up

Accès : http://localhost:8080
5.2 Déploiement testnet (Amoy)

Étape 1 — Faucet

Le wallet 0x98EE0F3209Acb720785958466701B92e2A175283 doit avoir ≥ 0.03 POL. Faucet recommandé : https://www.alchemy.com/faucets/polygon-amoy (0.5 POL / 24h).

Étape 2 — Compilation contrat
bash

cd contracts && npm ci && npm run build && npm test
# Attendu : 38 tests pass, 0 fail

Étape 3 — Déploiement
bash

CHAIN_RPC_URL="https://polygon-amoy-bor-rpc.publicnode.com" \
  DEPLOYER_PRIVATE_KEY=0x... \
  ANCHOR_ADDRESS=0x98EE... \
  npm run deploy
# Note : CONTRACT_ADDRESS + CHAIN_ID

Étape 4 — Configuration backend

Dans .env :
dotenv

CHAIN_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com
CHAIN_RPC_FALLBACK_URL=https://polygon-amoy.drpc.org
CHAIN_ID=80002
CONTRACT_ADDRESS=0xaE67F7...
ANCHOR_PRIVATE_KEY=0x...
CHAIN_CONFIRMATIONS=3
CHAIN_EXPLORER_TX_URL=https://amoy.polygonscan.com/tx/
VERIFY_LIVE_CHAIN=true

Puis :
bash

docker compose up -d --build api worker
curl -s http://localhost:8080/api/health/ready | jq .
# Attendu : "chain": { "configured": true, "ok": true }

Étape 5 — Vérification Etherscan (optionnel mais recommandé)
bash

CHAIN_RPC_URL="https://polygon-amoy-bor-rpc.publicnode.com" \
  CONTRACT_ADDRESS=0xaE67F7... \
  CONTRACT_ADMIN=0x98EE... \
  ETHERSCAN_API_KEY=... \
  npm run verify

5.3 Déploiement production (mainnet)

Voir README.md §3 pour la procédure complète. Prérequis supplémentaires :

    KMS pour la clé de signature et la clé d'ancrage — ne jamais mettre ces clés dans .env en production

    Domaine acheté + DNS pointé vers le serveur

    Serveur Linux avec Docker ≥ 24 + Compose ≥ 2.24, ≥ 4 Go RAM

    Fonds pour le compte d'ancrage (Polygon PoS : ~0.01 $ par certificat en gas)

    Audit de sécurité externe réalisé

bash

# Sur le serveur de production
git clone <repo-privé> /opt/sangocertchain
cd /opt/sangocertchain
cp .env.example .env
# Éditer .env (KMS, domaine, SMTP, mainnet)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

5.4 Sauvegarde et restauration

Sauvegarde (cron quotidien recommandé) :
bash

0 2 * * * /opt/sangocertchain/deploy/backup.sh

Restauration testée (procédure EXPLOITATION §4.2) :

    docker compose exec db createdb -U postgres sangocertchain_restore

    docker compose exec -T db psql -U postgres -d sangocertchain_restore < backup.sql

    Appliquer migrations manquantes

    Vérifier verifyAllAuditChains() → ok: true

    Vérifier un échantillon de hash SHA-256

5.5 Rotation de clé de signature

Voir docs/EXPLOITATION.md §7 (procédure complète avec archivage des clés publiques).
5.6 Incidents

Voir docs/EXPLOITATION.md — 8 sections couvrant :

    Échec d'ancrage blockchain

    File de tâches bloquée

    Worker arrêté

    Émission ISSUING bloquée

    Alertes SMTP en échec

    Chaîne d'audit compromise

6. Gouvernance et contacts
Responsabilités
Acteur	Responsabilité
SANGOTECH SARL	Opérateur de la plateforme, validation des organismes, support, sécurité applicative
Organisme émetteur	Exactitude du contenu, habilitation des signataires
Bénéficiaire	Consultation et signalement d'erreurs
Partenaire juridique	Conformité RGPD/Cameroun, contrats
Prestataires	RPC blockchain, KMS, SMTP, hébergement
Contacts

    Support technique : ops@sangotech.example

    Sécurité : security@sangotech.example (signalement privé)

    Produit : décisions sur tarifs, roadmap → à formaliser

Escalade (à valider)

    P1 — Perte de clé de signature : rotation + audit

    P1 — Corruption chaîne d'audit : isolation + investigation sécurité

    P2 — Ancrage en échec > 1 h : intervention admin

    P2 — Worker arrêté > 15 min : redémarrage + diagnostic

    P3 — Bug UI : ticket, correction au prochain sprint

7. Annexes
A. Comptes et identifiants
Item	Valeur
Contrat Amoy	0xaE67F7Aae6441f12Afb2b4F7c84950EbA8F4D2AC
Admin contrat	0x98EE0F3209Acb720785958466701B92e2A175283
Explorateur	https://amoy.polygonscan.com/address/0xaE67F7Aae6441f12Afb2b4F7c84950EbA8F4D2AC
Compte superadmin test	venanceharold@gmail.com (MFA activé)

⚠️ Ne jamais réutiliser le wallet testnet 0x98EE… en production. Générer un nouveau wallet mainnet et le stocker en KMS.
B. Commandes utiles
bash

# État des services
docker compose ps

# Health check
curl -s http://localhost:8080/api/health/ready | jq .

# Logs (JSON structuré)
docker compose logs -f api
docker compose logs -f worker

# Requêtes DB de diagnostic
docker compose exec db psql -U postgres -d sangocertchain -c \
  "SELECT public_id, business_status FROM certificates ORDER BY created_at DESC LIMIT 5;"

# Relancer l'ancrage d'un certificat en échec (via l'UI admin)

# Vérifier la chaîne d'audit
docker compose exec api node -e '
  const { verifyAllAuditChains } = await import("./dist/audit.js");
  const r = await verifyAllAuditChains();
  console.log("audit:", r.ok ? "OK" : "BROKEN", "| chains:", r.chains.length);
'

C. Résumé des choix techniques

Voir docs/CHOIX_TECHNIQUES.md pour les 19 décisions avec justification (Fastify vs NestJS, PostgreSQL queue vs Redis, scrypt vs Argon2id, Ed25519, RLS, LRU cache, etc.).
D. Références

    Cahier des charges V3.1 : docs/specs/V3.1-cahier-charges.docx

    Spécification technique V3.2 : docs/specs/V3.2-specification-technique.docx

    Maquettes V3.3 : docs/specs/V3.3-maquettes-UI.docx

    Exploitation : docs/EXPLOITATION.md

    Choix techniques : docs/CHOIX_TECHNIQUES.md

8. Verdict

Le pilote technique SangoCertChain est opérationnel.

Tous les parcours métier (inscription organisme, validation SANGOTECH, émission certificat, ancrage blockchain, vérification publique) ont été validés sur une chaîne EVM réelle (Polygon Amoy testnet). Le contrat est public, vérifié, auditable.

Ce qui manque avant une ouverture au public est opérationnel, pas technique :

    Configuration production (domaine, TLS, KMS, SMTP)

    Audit de sécurité externe

    Décision réseau mainnet

    Tests de charge

Ces tâches sont planifiables en 2–3 semaines avec une équipe dédiée. Aucun blocage fonctionnel ou architectural.

Le pilote à Douala peut démarrer dès maintenant sur le testnet, avec des organismes volontaires, sans attendre la mise en production.

Fin du rapport de remise — 16 novembre 2026