# SangoCertChain — Contrat CertificateRegistry

Registre d'ancrage de certificats sur blockchain EVM. Ne stocke que des **empreintes cryptographiques** — aucune donnée personnelle.

**Version** : 1.1.0 (voir `VERSION` on-chain)
**Compilateur** : Solidity 0.8.24+ (pragma), solc 0.8.28 (artefact)
**EVM** : `paris` (compatible toutes chaînes EVM post-merge)
**Taille bytecode** : ~4 475 octets (limite EVM : 24 576)
**Licence** : MIT

---

## Sommaire

1. [Architecture](#1-architecture)
2. [Modèle de données](#2-modèle-de-données)
3. [Rôles et permissions](#3-rôles-et-permissions)
4. [Référence des fonctions](#4-référence-des-fonctions)
5. [Événements](#5-événements)
6. [Décisions de sécurité](#6-décisions-de-sécurité)
7. [Déploiement](#7-déploiement)
8. [Vérification Etherscan](#8-vérification-etherscan)
9. [Procédures d'exploitation](#9-procédures-dexploitation)
10. [Tests](#10-tests)
11. [Limites connues](#11-limites-connues)

---

## 1. Architecture
Émetteur (issuer) ──anchor──▶ CertificateRegistry ◀──revoke── Révocateur (revoker)
│
│ (bytes32 seulement)
▼
{ documentHash, manifestHash, anchoredAt, status }
text


- **Un contrat immuable**, pas de proxy. Une évolution = nouveau déploiement + migration manuelle des rôles.
- **Aucune donnée personnelle** : seuls des `bytes32` (hashes keccak256 / sha256) sont inscrits.
- **Pas de suppression** : un certificat est soit `Active`, soit `Revoked`. L'historique est permanent.

---

## 2. Modèle de données

```solidity
struct Record {
    bytes32 documentHash;   // SHA-256 du PDF, bytes32
    bytes32 manifestHash;   // SHA-256 du manifeste canonique signé
    uint64  anchoredAt;     // timestamp d'ancrage (block.timestamp)
    uint64  revokedAt;      // timestamp de révocation (0 si actif)
    bytes32 reasonHash;     // hash du motif de révocation
    Status  status;         // None (0) | Active (1) | Revoked (2)
}

Mapping : mapping(bytes32 => Record) indexé par keccak256(publicId) — le backend envoie certIdHash = keccak256("SC-2026-XXXX").
3. Rôles et permissions
Rôle	Attribution	Permissions
Admin	Constructor + transferAdmin / acceptAdmin	Toutes + pause/unpause + setIssuer/setRevoker + transferAdmin + revokeCertificate
Issuer	setIssuer(addr, true) par admin	anchorCertificate, anchorCertificateBatch
Revoker	setRevoker(addr, true) par admin	revokeCertificate
Public	—	verifyCertificate, verifyCertificateDetailed, getCertificate, getCertificateStatus

Note : l'admin est automatiquement issuer ET revoker au déploiement. Il conserve le droit de révoquer même si retiré des revokers (filet de sécurité — voir Q3).
4. Référence des fonctions
Écriture
Fonction	Rôle requis	Description
anchorCertificate(bytes32, bytes32, bytes32)	Issuer	Ancre un certificat (Active). Revert si déjà ancré ou hash nul.
anchorCertificateBatch(bytes32[], bytes32[], bytes32[])	Issuer	Ancre jusqu'à 50 certificats. Atomique (revert complet si un seul échoue).
revokeCertificate(bytes32, bytes32)	Revoker ou Admin	Révoque un certificat Active. Revert si déjà révoqué.
pause() / unpause()	Admin	Bloque/débloque les 3 écritures ci-dessus.
setIssuer(address, bool)	Admin	Attribue/retire le rôle issuer.
setRevoker(address, bool)	Admin	Attribue/retire le rôle revoker.
transferAdmin(address)	Admin	Démarre le transfert (le nouveau doit accepter).
acceptAdmin()	pendingAdmin uniquement	Finalise le transfert.
cancelAdminTransfer()	Admin	Annule un transfert en cours.
Lecture
Fonction	Description
verifyCertificate(bytes32, bytes32) → (bool, bool, bool)	Retourne (anchored, hashMatches, revoked). Compatible backend actuel.
verifyCertificateDetailed(bytes32) → (Status, bytes32, bytes32, uint64, uint64, bytes32)	Vue détaillée pour vérificateurs externes.
getCertificate(bytes32) → Record	Struct complète.
getCertificateStatus(bytes32) → Status	Enum seulement (plus léger).
admin(), pendingAdmin(), issuers(address), revokers(address), paused(), VERSION(), BATCH_MAX()	Accesseurs publics.
5. Événements
Événement	Déclenché par	Champs indexés
Deployed(address, string)	Constructor	admin
CertificateAnchored(bytes32 indexed, bytes32, bytes32, uint64)	anchorCertificate / batch	certIdHash
CertificateRevoked(bytes32 indexed, bytes32, uint64)	revokeCertificate	certIdHash
IssuerSet(address indexed, bool)	setIssuer	account
RevokerSet(address indexed, bool)	setRevoker	account
AdminTransferStarted(address indexed, address indexed)	transferAdmin	current, proposed
AdminTransferred(address indexed, address indexed)	Constructor + acceptAdmin	previous, current
AdminTransferCancelled(address indexed, address indexed)	cancelAdminTransfer	current, previous
Paused(address indexed)	pause	by
Unpaused(address indexed)	unpause	by

Tous ces événements sont indexables par un indexeur (The Graph, Ponder, ou un queryFilter du backend).
6. Décisions de sécurité
Q2 — Pause d'urgence

pause protège les 3 écritures (anchorCertificate, anchorCertificateBatch, revokeCertificate). L'admin conserve le droit de gérer les rôles et de transférer l'admin pendant la pause (indispensable si la clé admin elle-même est compromise et doit être changée).

Scenario d'usage : une faille est détectée dans la génération de manifeste → pause → investigation → unpause après correction.
Q3 — Admin peut révoquer

Même si revokers[admin] = false, l'admin peut toujours révoquer. Filet de sécurité si tous les revokers perdent leurs clés simultanément. Le test admin peut révoquer même si retiré des revokers couvre ce cas.
Q4 — Batch limité à 50

BATCH_MAX = 50. Au-delà de 50, BatchTooLarge. Justification : un lot de 50 transactions anchorCertificate coûte ~1.5M gas ; au-delà, le risque de dépasser la limite de bloc (30M gas) augmente sur les réseaux congestionnés. À ajuster après mesures de gas réelles.

Atomique : si une seule entrée du batch échoue (AlreadyAnchored, hash nul, tailles incohérentes), toute la transaction revert. Le backend doit pré-filtrer les entrées déjà ancrées (via getCertificateStatus).
Q5 — Version et événement de déploiement

VERSION = "1.1.0" permet au backend de détecter une incompatibilité d'ABI. event Deployed(admin, version) trace chaque déploiement dans les logs — indispensable pour un audit post-déploiement.
Q6 — Compatibilité + vue détaillée

verifyCertificate(bytes32, bytes32) → (bool, bool, bool) reste identique à la version 1.0.0 — aucun changement d'ABI pour le backend actuel.

verifyCertificateDetailed(bytes32) ajoute une vue pour les vérificateurs publics qui ont besoin de l'anchoredAt, du reasonHash, etc.
7. Déploiement
Variables requises
bash

CHAIN_RPC_URL=https://...              # RPC du réseau cible
DEPLOYER_PRIVATE_KEY=0x...             # Compte qui déploie
CONTRACT_ADMIN=0x...                   # (optionnel) admin initial ; défaut = déployeur
ANCHOR_ADDRESS=0x...                   # (optionnel) compte d'ancrage à autoriser

Procédure
bash

cd contracts
npm ci
npm run build

# 1. Test local (Ganache)
npm test

# 2. Déploiement test (Amoy, Sepolia…)
CHAIN_RPC_URL=https://rpc-amoy.polygon.technology \
  DEPLOYER_PRIVATE_KEY=0x... \
  ANCHOR_ADDRESS=0x... \
  npm run deploy
# → affiche CONTRACT_ADDRESS et CHAIN_ID

# 3. Reporter dans .env backend
CONTRACT_ADDRESS=0x...        # sortie du deploy
CHAIN_ID=80002
CHAIN_RPC_URL=https://rpc-amoy.polygon.technology
CHAIN_CONFIRMATIONS=3
CHAIN_EXPLORER_TX_URL=https://amoy.polygonscan.com/tx/

# 4. Redémarrer le backend
docker compose up -d --build api worker

Le worker retente automatiquement les ancrages PENDING et les fait passer CONFIRMED en ~30 s.
8. Vérification Etherscan
bash

CHAIN_RPC_URL=https://rpc-amoy.polygon.technology \
  CONTRACT_ADDRESS=0x... \
  CONTRACT_ADMIN=0x... \
  ETHERSCAN_API_KEY=... \
  npm run verify

Supporte : Ethereum, Sepolia, Polygon, Amoy, Arbitrum, Optimism, Base (mainnets + testnets).

Le script envoie la source, la version du compilateur, les options d'optimisation (200 runs, EVM paris), et le constructor arg. Il poll jusqu'à confirmation (max 5 min).

Si CONTRACT_ADMIN a changé depuis le déploiement, le passer explicitement (CONTRACT_ADMIN=0x... = adresse initiale du constructor, pas l'admin actuel).
9. Procédures d'exploitation

Toutes les actions passent par scripts/migrate.mjs. Aucune ne nécessite de manipuler directement un wallet ou Etherscan.
État courant
bash

CHAIN_RPC_URL=... CONTRACT_ADDRESS=... npm run migrate -- status

Ajouter un issuer (compte d'ancrage backend)
bash

CHAIN_RPC_URL=... CONTRACT_ADDRESS=... ADMIN_PRIVATE_KEY=0x... \
  npm run migrate -- grant-issuer --to 0xANCHOR_ADDRESS

Retirer un issuer compromis
bash

CHAIN_RPC_URL=... CONTRACT_ADDRESS=... ADMIN_PRIVATE_KEY=0x... \
  npm run migrate -- revoke-issuer --to 0xCOMPROMISED --yes

Rotation d'admin (2 temps)
bash

# 1. Ancien admin initie
CHAIN_RPC_URL=... CONTRACT_ADDRESS=... ADMIN_PRIVATE_KEY=0x_ancien \
  npm run migrate -- transfer-admin --to 0xNOUVEAU --yes

# 2. Nouveau admin accepte (nouveau wallet, clé différente)
CHAIN_RPC_URL=... CONTRACT_ADDRESS=... NEW_ADMIN_PRIVATE_KEY=0x_nouveau \
  npm run migrate -- accept-admin

Ne jamais utiliser le même wallet pour les deux étapes sur la même machine — utiliser un poste distinct ou un KMS pour l'étape 2.
Annuler un transfert en cours
bash

CHAIN_RPC_URL=... CONTRACT_ADDRESS=... ADMIN_PRIVATE_KEY=0x_ancien \
  npm run migrate -- cancel-admin-transfer

Pause d'urgence
bash

CHAIN_RPC_URL=... CONTRACT_ADDRESS=... ADMIN_PRIVATE_KEY=0x... \
  npm run migrate -- pause --yes

Reprise après incident
bash

CHAIN_RPC_URL=... CONTRACT_ADDRESS=... ADMIN_PRIVATE_KEY=0x... \
  npm run migrate -- unpause

Dry-run

Toutes les actions supportent --dry-run : affiche la commande sans envoyer la transaction.
bash

npm run migrate -- pause --dry-run

10. Tests
bash

npm test

38 tests organisés en 9 sections :

    Déploiement (3) — admin, version, événements du constructor

    Rôles (5) — attribution/retrait, contrôle d'accès

    Ancrage unitaire (5) — succès, doublon, hash nul, mauvais rôle, événement

    Ancrage en lot (5) — succès 3, >50, tailles incohérentes, atomicité, mauvais rôle

    Révocation (5) — revoker, admin même retiré, mauvais rôle, déjà révoqué, non ancré

    Pause (7) — activation, contrôle admin, blocage des 3 écritures, reprise, double pause

    Transfert d'admin (3) — 2 temps, refus non-désigné, annulation

    Vérification (4) — vue compatible, vue détaillée, id inconnu (les deux vues)

    Fermeture (1)

Utilise node:test natif (Node 22) + Ganache en mémoire. Aucun Docker requis.
11. Limites connues
Décodage des custom errors avec Ganache

Ganache ne propage pas les custom errors des transactions minées avec status=0. Seules les transactions dont l'estimation de gas échoue (comme NotAdmin sur un modifier) sont décodées par ethers v6. Le helper rejects() du test accepte un revert status=0 comme équivalent pour les cas concernés (AlreadyAnchored, AlreadyPaused).

Impact : nul sur la sécurité du contrat. Migration recommandée : Hardhat (qui simule mieux le staticCall) rétablirait la rigueur complète sur ces 2 assertions.
Pas de mise à jour du contrat

Contrat immuable. Toute évolution = nouveau déploiement + migration manuelle (transfert d'admin, ré-inscription des issuer/revoker). Prévoir une procédure de recouvrement documentée pour chaque upgrade.
Gas sur batch

BATCH_MAX = 50 est une estimation prudente. À ajuster après mesure sur le réseau cible. Le batch reste atomique : si une entrée est rejetée, toute la transaction revert — le backend doit donc pré-filtrer les entrées déjà ancrées.
Vulnérabilités dev-dependencies

npm audit signale 35 vulnérabilités dans ganache et ses dépendances (webpack, solc bundling). Aucune n'affecte le contrat ou le runtime — Ganache n'est utilisé que pour les tests locaux. À traiter lors de la migration Hardhat.
Changelog
1.1.0 (Phase C1+C2+C3)

    Ajout pause/unpause + whenNotPaused sur les écritures

    Ajout anchorCertificateBatch (max 50, atomique)

    Ajout cancelAdminTransfer (annulation d'un transfert en cours)

    Ajout VERSION + event Deployed

    Ajout verifyCertificateDetailed

    Admin peut révoquer même sans rôle revoker

    IssuerSet(false) / RevokerSet(false) garantis (retrait tracé)

1.0.0

    Version initiale : ancrage, révocation, transfert d'admin 2 temps, vérification

text


---

## Instructions

```bash
cd ~/Documents/Projet/sangocertchain/contracts

# Créer les 2 scripts + le README
# Remplacer package.json

# Vérifications
npm run build                    # → OK
npm test                         # → pass 38, fail 0

# Test rapide des nouveaux scripts (sans réseau)
node scripts/migrate.mjs         # → usage + exit 1
CHAIN_RPC_URL=http://127.0.0.1:8545 CONTRACT_ADDRESS=0x0000000000000000000000000000000000000000 \
  node scripts/migrate.mjs -- version  # → revert, mais script bien chargé

# Tests avec un réseau réel
CHAIN_RPC_URL=... CONTRACT_ADDRESS=... npm run migrate -- status

