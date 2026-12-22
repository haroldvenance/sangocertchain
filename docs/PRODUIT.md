# SangoCertChain — présentation du produit

## Résumé

SangoCertChain est une plateforme web exploitée par SANGOTECH SARL. Elle permet à des organismes validés de préparer et émettre des certificats numériques, de les remettre à leurs bénéficiaires et de vérifier publiquement si un document correspond au fichier émis.

Chaque certificat émis reçoit une référence publique et un QR code. Le serveur calcule l’empreinte SHA-256 du PDF final et enregistre une preuve sur un réseau blockchain compatible EVM. Le PDF et les données personnelles restent hors chaîne dans les services de l’application.

La preuve établit qu’une empreinte a été enregistrée et permet de détecter une différence entre le PDF présenté et celui qui a été émis. Elle ne certifie pas la véracité des renseignements fournis par l’organisme.

## Utilisateurs

### Organismes émetteurs

Écoles, centres de formation, entreprises, associations et autres organisations peuvent demander un compte. SANGOTECH doit valider leur dossier avant qu’elles puissent émettre des certificats. Un organisme validé gère son profil, son équipe, ses bénéficiaires, ses crédits et ses certificats dans un espace authentifié.

### Membres d’organisme

Les membres partagent l’accès à l’organisme avec des rôles qui déterminent les actions disponibles. Un compte utilisateur peut être rattaché à plusieurs organismes ; les données d’un organisme sont isolées de celles des autres.

### Bénéficiaires

Un organisme peut associer un bénéficiaire à une identité de plateforme et lui créer un accès personnel. Le bénéficiaire active son compte au moyen d’un lien temporaire, choisit son mot de passe, puis consulte et télécharge les certificats qui lui sont destinés.

### Vérificateurs publics

Un employeur, une école ou toute autre personne peut consulter une page de vérification sans compte. Le document PDF complet reste accessible au bénéficiaire authentifié ou au moyen d’un lien de portail valide, selon le parcours utilisé.

### Administrateurs SANGOTECH

Les administrateurs de plateforme examinent les demandes d’organismes et d’identités, modèrent les preuves de paiement, suivent les ancrages blockchain, gèrent certaines opérations et répondent aux demandes de support.

## Fonctions disponibles

### Gestion d’organisme

- Demande d’inscription avec création du premier compte administrateur.
- Dépôt de justificatifs PDF, PNG ou JPEG pour l’examen du dossier.
- Statuts de validation : en cours d’examen, validé, rejeté ou suspendu.
- Paramètres d’émission, informations d’entreprise, nom commercial, couleur et logo.
- Invitation des membres et attribution de rôles.
- Tableau de bord, journal d’activité et suivi des crédits.

### Gestion des bénéficiaires et des identités

- Création et recherche de fiches bénéficiaires.
- Contrôle des correspondances d’identité et traitement des demandes d’homonymie par l’administration ; aucune fusion d’identités n’est automatique.
- Création ou renvoi d’un accès bénéficiaire par invitation à usage limité.
- Réinitialisation du mot de passe bénéficiaire à l’aide d’un lien temporaire.

### Émission et cycle de vie des certificats

- Création manuelle d’un brouillon avec type, titulaire, intitulé, dates et champs applicables au type sélectionné.
- Choix d’un document produit par le modèle du certificat ou import d’un PDF/image personnalisé avec positionnement du QR code lorsque l’écran le permet.
- Aperçu PDF avant enregistrement ou émission.
- Émission directe ou soumission pour approbation selon le réglage de l’organisme et les permissions du membre.
- Consommation d’un crédit à l’émission ; la logique transactionnelle empêche le débit multiple d’une même opération.
- Téléchargement du PDF émis, remplacement et révocation avec motif conservé dans l’historique.
- Notification électronique du bénéficiaire après confirmation de l’ancrage blockchain.

États métier présents dans le parcours : brouillon, en attente d’approbation, émission en cours, émis, rejeté, révoqué et remplacé. L’état métier est distinct de l’état de preuve blockchain : un certificat émis peut encore être en attente de confirmation on-chain.

### Imports par lot

L’utilisateur choisit l’un des trois types standards (stage académique, stage professionnel ou formation), puis télécharge le gabarit Excel `.xlsx` correspondant. Chaque lot contient un seul type. Les colonnes communes sont accompagnées des champs propres au type choisi : établissement/filière, domaine/missions ou durée/niveau/compétences. Le fichier est limité à 500 lignes dans l’interface. Après import, l’utilisateur consulte les lignes valides, invalides et en doublon. Rien n’est émis avant confirmation. Le lot peut aussi suivre une étape d’approbation lorsque la règle de l’organisme l’exige.

### Vérification publique

- Recherche par référence publique, accès par lien/QR code ou dépôt d’un PDF.
- Comparaison de l’empreinte du fichier présenté avec celle du PDF émis.
- Présentation des résultats : authentique et actif, révoqué, remplacé, en attente, altéré, inconnu ou indisponible.
- Affichage de la preuve blockchain et téléchargement du dossier de preuve JSON quand disponible.
- Aperçu public expurgé pour les certificats produits à partir d’un modèle. Le nom du bénéficiaire y reste visible ; les autres champs sensibles sont masqués.

**Limite de l’aperçu public :** le service de prévisualisation renvoie actuellement aucun PDF public lorsqu’un certificat utilise un document importé (`CUSTOM`). Le certificat peut toujours être vérifié avec sa référence ou par dépôt du PDF. L’aperçu complet est destiné à l’espace du bénéficiaire.

### Espace bénéficiaire

- Connexion avec l’identifiant personnel et le mot de passe choisis à l’activation.
- Liste et filtrage des certificats par organisme.
- Aperçu complet du PDF, téléchargement et partage du lien public.
- Signalement d’une erreur auprès de l’organisme concerné.
- Parcours « mot de passe oublié ».

### Crédits et paiement

Les offres affichées actuellement dans le code sont :

| Pack | Crédits | Prix en XAF | Équivalent USD indicatif affiché |
|---|---:|---:|---:|
| Essentiel | 25 | 15 400 | 25 $ |
| Standard | 100 | 52 200 | 85 $ |
| Pro | 500 | 215 000 | 350 $ |
| Institution | 2 000 | 675 600 | 1 100 $ |

Le plan pilote actif attribue 10 crédits à un nouvel organisme lors de sa validation, sauf ajustement administratif. Le paiement des packs est manuel via MTN MoMo : l’écran affiche les instructions et le montant de la facture, puis l’utilisateur transmet une référence et une capture PNG, JPEG ou WebP (5 Mo maximum). La preuve est vérifiée par un administrateur SANGOTECH ; les crédits sont ajoutés après approbation. Le dépôt d’une preuve ne vaut pas validation automatique. Les coordonnées de paiement sont affichées dans l’application et peuvent évoluer.

## Rôles d’organisme

Les permissions sont appliquées par le serveur. Les libellés ci-dessous résument les permissions de base enregistrées par les migrations ; un administrateur d’organisme possède l’ensemble des permissions prévues.

| Rôle | Principales permissions de base |
|---|---|
| Administrateur organisme (`ORG_ADMIN`) | Gestion complète, dont organisme, membres, certificats, bénéficiaires, facturation et audit. |
| Gestionnaire (`MANAGER`) | Gestion opérationnelle étendue : certificats, bénéficiaires, imports, modèles, révocation/remplacement et journal. |
| Émetteur (`ISSUER`) | Création/émission de certificats, bénéficiaires et imports. |
| Approbateur (`APPROVER`) | Consultation, approbation/rejet et lecture du journal. |
| Vérificateur interne (`INTERNAL_VERIFIER`) | Consultation des certificats et bénéficiaires. |
| Comptable (`ACCOUNTANT`) | Facturation/crédits et lecture des certificats. |
| Lecteur (`READER`) | Lecture autorisée des certificats et bénéficiaires. |

Le comportement précis dépend des permissions retournées par la version déployée. Les rôles se gèrent depuis **Équipe**.

## Parcours d’un certificat et preuve

```text
Brouillon → (approbation éventuelle) → Émis / émission en cours
                                         │
                                         ├─ PDF final + SHA-256 + manifeste signé Ed25519
                                         └─ tâche worker → transaction EVM → confirmation
```

Le worker persiste les tâches dans PostgreSQL, reprend les tâches échouées selon une stratégie de nouvelle tentative et vérifie les confirmations. Les opérations de révocation sont également ancrées. Le contrat Solidity stocke des identifiants/empreintes et l’état de révocation, pas le PDF ou le nom du bénéficiaire.

## Protection et périmètre

Le produit comprend des sessions révocables, des permissions par rôle, la séparation des données d’organisme par RLS PostgreSQL, des protections CSRF, des limites de débit, la validation des entrées et des fichiers, des journaux d’audit et des réponses privées sans cache pour certains documents.

La sécurité dépend aussi de l’exploitation : configuration des services, gestion des secrets, accès aux comptes administrateurs, sauvegardes, mises à jour et supervision. Les mécanismes applicatifs ne remplacent ni la vérification du contenu émis par l’organisme ni un audit de sécurité externe.

## Fonctions non fournies par le parcours actuel

- Paiement en ligne automatisé par carte ou Mobile Money : la preuve est examinée manuellement.
- Éditeur visuel complet de modèles : le formulaire dispose de types et champs prévus par le produit, mais cela ne correspond pas à un éditeur graphique libre.
- Aperçu PDF public masqué pour les certificats basés sur un fichier personnalisé.
- Application mobile native.
- Garantie de classement dans les moteurs de recherche ou de confirmation automatique d’une information métier par la blockchain.

## Références techniques

- API et règles métier : `backend/src/routes/` et `backend/src/services/`.
- Schéma et évolutions : `backend/src/migrations/`.
- Pages web : `web/src/public/` et `web/src/app/`.
- Contrat : `contracts/src/CertificateRegistry.sol`.
- Exploitation : `docs/EXPLOITATION.md`.

