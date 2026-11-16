# SangoCertChain — plateforme de certificats vérifiables

Émission de certificats PDF par des organismes validés, ancrage de leur empreinte sur blockchain, vérification publique (référence, QR code ou dépôt du PDF).
Réalisé d'après les spécifications V3 / V3.1 / V3.2 / V3.3 fournies.

```
sangocertchain/
├── contracts/   Contrat Solidity CertificateRegistry (+ compilation, déploiement, tests)
├── backend/     API Fastify/TypeScript + worker (ancrage, lots CSV, e-mails) + migrations SQL
├── web/         Application React (site public, espace organisme, console SANGOTECH)
├── docs/        Exploitation (alertes, reprises) et choix techniques (critères de migration)
├── deploy/      Caddyfile (TLS), script de sauvegarde
├── docker-compose.yml  /  docker-compose.prod.yml  /  .env.example
```

## 1. Ce qui est livré et vérifié

| Domaine | Contenu | Vérification réalisée |
|---|---|---|
| **Contrat** | Ancrage d'empreintes uniquement (aucune donnée personnelle), révocation, rôles émetteur/révocateur, transfert d'admin en 2 temps | 12 contrôles sur chaîne EVM locale |
| **Émission** | Brouillon → approbation optionnelle → émission. Réservation de crédit transactionnelle et idempotente, PDF avec QR, SHA-256, manifeste signé Ed25519 | Test de double émission concurrente : 1 seul succès, 1 seul crédit débité |
| **Ancrage** | Worker avec reprise, vérification des confirmations, détection d'un ancrage déjà fait, échec jamais « authentique par défaut » | Ancrage et révocation réellement inscrits sur une chaîne EVM locale |
| **Vérification publique** | 7 résultats : authentique, révoqué, remplacé, en attente, altéré, inconnu, indisponible ; contrôle du fichier par empreinte (le PDF n'est pas conservé) ; dossier de preuve téléchargeable | Fichier original, fichier modifié, référence inconnue, faux PDF |
| **Multi-organismes** | `organization_id` partout **+ Row-Level Security PostgreSQL forcée** | Un organisme tiers reçoit 404 ; une requête SQL sans contexte renvoie 0 ligne |
| **Immutabilité** | Triggers SQL : certificat émis non modifiable ; journaux d'audit, événements et crédits en écriture seule | Tentatives de modification/suppression rejetées |
| **Lots CSV** | Validation ligne à ligne, doublons, protection injection de formules, traitement idempotent, rapport CSV | Lot mixte de 6 lignes, ré-import détecté en doublon |
| **Comptes** | Rôles/permissions, MFA TOTP obligatoire pour les rôles sensibles, verrouillage, sessions révocables, CSRF, limitation de débit, invitations, réinitialisation de mot de passe | Parcours testés (MFA bloquant, verrouillage, CSRF) |
| **Espace bénéficiaire** | Lien sécurisé expirant et révocable, téléchargement, signalement d'erreur | Parcours testé |
| **Console SANGOTECH** | Validation/rejet/suspension des organismes, pièces justificatives, crédits, ancrages en échec avec relance, support | Validation et crédits testés |
| **Frontend** | Plus de 20 écrans (public, organisme, administration), conçus pour le clavier, le contraste et le mobile | Compilation TypeScript + build de production **uniquement** (voir §6) |

Tests automatisés (exécutés dans mon environnement, **pas** une validation opérationnelle — voir la fiche de recette pilote livrée avec ce dépôt) : 36 tests backend (5 unitaires, 15 de parcours complet sur vraie base PostgreSQL / vraie chaîne EVM locale / vrai worker, 16 d'alertes et de surveillance avec un vrai serveur SMTP de test) + 12 contrôles de contrat.

## 2. Démarrage rapide (local, 5 minutes)

Prérequis : Docker ≥ 24 avec Compose ≥ 2.24.

```bash
cp .env.example .env
docker compose run --rm --no-deps -e NODE_ENV=production api node dist/scripts/gen-keys.js   # (1re fois : build) → copier MANIFEST_SIGNING_KEY_PEM et ANCHOR_PRIVATE_KEY dans .env
# renseigner aussi les mots de passe CHANGER_MOI_* dans .env
docker compose up -d --build
docker compose run --rm api node dist/scripts/create-admin.js admin@votre-domaine.com 'MotDePasse-12+' Prénom Nom
```

Ouvrir http://localhost:8080 . Sans blockchain configurée, tout fonctionne mais les certificats restent « en attente » côté public (comportement voulu, jamais de faux « authentique »).

## 3. Mise en production

1. **Serveur** Linux avec Docker, un nom de domaine pointant dessus.
2. `.env` : `PUBLIC_BASE_URL=https://votre-domaine`, `CORS_ORIGINS` identique, `COOKIE_SECURE=true`, `DOMAIN=votre-domaine`, secrets générés, SMTP renseigné.
3. Lancer avec TLS automatique :
   `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`
4. Stockage : remplacer MinIO par un S3 managé (renseigner `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_FORCE_PATH_STYLE=false`) et retirer le service `minio`.
5. Sauvegardes : planifier `deploy/backup.sh` + copie hors serveur. **Tester une restauration avant d'ouvrir.**
6. Créer le compte administrateur SANGOTECH (commande du §2), se connecter, activer le MFA.

## 4. Blockchain — à faire avant l'ouverture

Le réseau n'est pas imposé par vos documents ; c'est une décision à valider (coût, juridiction, pérennité). Le code est compatible avec tout réseau EVM.

```bash
cd contracts && npm ci && npm run build && npm test
CHAIN_RPC_URL=https://… DEPLOYER_PRIVATE_KEY=0x… ANCHOR_ADDRESS=<adresse du compte d'ancrage> npm run deploy
```
Reporter `CONTRACT_ADDRESS`, `CHAIN_ID`, `CHAIN_RPC_URL` (+ `CHAIN_RPC_FALLBACK_URL`), `CHAIN_EXPLORER_TX_URL` dans `.env`, puis **alimenter le compte d'ancrage en jetons de gas**.
Recommandation : valider d'abord tout le parcours sur un **réseau de test** pendant le pilote. Pour la production, la clé d'ancrage devrait être dans un KMS/HSM (ici : variable d'environnement).

## 5. Décisions ouvertes — non tranchées par vos documents

Ces points ne sont **pas** inventés dans le code ; ils ont des valeurs provisoires signalées :

- **Tarifs / grille commerciale** : un plan « Pilote » à 0 XAF / 100 crédits est créé comme valeur provisoire (`plans`).
- **Paiement en ligne** (mobile money, carte) : **non implémenté** ; les crédits sont attribués par SANGOTECH (console → Ajuster les crédits). Factures : tables prêtes, pas de génération.
- **Réseau blockchain**, hébergeur, fournisseur e-mail (SMTP), nom de domaine.
- **Nom du titulaire sur la page publique** : désactivé par défaut (option par organisme, à valider juridiquement — données personnelles).
- **Textes légaux** (CGU, confidentialité) : la case est présente, les textes sont à fournir.
- **Rétention** des journaux, documents et lots CSV : aucune purge automatique n'est codée.

## 6. Limites connues — à lire avant de dire « prêt »

Honnêtement, voici ce que je **n'ai pas pu** vérifier ici :

- **Les images Docker n'ont pas été construites** dans mon environnement (pas de démon Docker). Les Dockerfiles et le compose sont écrits d'après les builds qui, eux, ont réussi (`npm run build` backend et web). Le premier `docker compose up --build` est votre premier vrai test d'intégration de l'empaquetage.
- **L'interface n'a pas été testée dans un navigateur** (compilation et build seulement). Prévoir une recette manuelle des écrans, en particulier mobile et lecture d'écran.
- **Pas testé contre un vrai MinIO/S3, un vrai SMTP, ni un réseau public** (chaîne EVM locale et faux S3 en test).
- **Les alertes ont été validées avec un serveur SMTP de test et une base locale**, pas avec votre SMTP ni votre environnement : la recette doit confirmer la réception réelle (critères C2 et C10 de la fiche).
- **La procédure de restauration de sauvegarde n'a pas été exécutée** (critère C6) ; `deploy/backup.sh` et la commande de restauration sont à valider.
- **Pages légales absentes du code** : la case d'acceptation des conditions n'est liée à aucun texte ; CGU, confidentialité et mentions légales sont à intégrer après rédaction et validation juridique (critère C11).
- Les montées en charge (objectifs de latence de la spec) n'ont **pas** été mesurées.
- Un **audit de sécurité externe** et un test d'intrusion restent nécessaires avant la production.

Non inclus dans cette livraison (présents dans vos spécifications, hors périmètre MVP implémenté) : éditeur visuel de modèles de certificats (un modèle par type, couleur et nom personnalisables), explorateur public de registre, tickets de support bidirectionnels, tableaux de bord de facturation avancés, export de journal, i18n (français uniquement), génération de factures, intégration paiement.

## 7. Exploitation

Guide détaillé, alertes et procédures de reprise : **docs/EXPLOITATION.md**. Critères de migration technique : **docs/CHOIX_TECHNIQUES.md**.
En production l'API refuse de démarrer sans `OPS_ALERT_EMAIL` et `SMTP_HOST` (sauf `ALERTS_OPTIONAL=true`).

- **Santé** : `GET /api/health/ready` (base + stockage ; la blockchain dégrade sans bloquer).
- **Ancrage en échec** : console SANGOTECH → Ancrages → Relancer (après correction : gas, RPC, clé).
- **Émission bloquée en « Émission en cours »** : reprise automatique par le worker après 5 minutes.
- **Logs** : JSON sur la sortie standard (`docker compose logs -f api worker`) ; cookies et en-têtes d'authentification masqués.
- **Rotation de la clé de signature** : changer `MANIFEST_SIGNING_KEY_ID` + clé ; les anciens manifestes conservent leur `signing_key_id` (conserver les anciennes clés publiques).
- **Mises à jour** : `docker compose up -d --build` ; les migrations s'exécutent seules (service `migrate`).

## 8. Développement

```bash
cd backend && npm ci && npm run typecheck && npx vitest run test/unit.test.ts
# e2e : nécessite PostgreSQL (port 5433, base sangocertchain, migrations appliquées) — voir test/e2e.test.ts
cd web && npm ci && npm run dev     # proxy /api → localhost:3000
```

Sécurité : signaler toute vulnérabilité de façon privée à SANGOTECH. Ne jamais committer `.env`.
