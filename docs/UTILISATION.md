# SangoCertChain — guide d’utilisation

Ce guide décrit les écrans présents dans l’application. Les boutons disponibles varient selon votre rôle. Si une action n’apparaît pas, demandez à l’administrateur de votre organisme de vérifier vos permissions.

## 1. Accès aux espaces

- Site public : ouvrez la page d’accueil SangoCertChain.
- Espace organisme : choisissez **Connexion**. Les comptes bénéficiaires ont un lien distinct, **Espace bénéficiaire**.
- Espace bénéficiaire : ouvrez **Espace bénéficiaire**, puis connectez-vous avec l’identifiant et le mot de passe créés lors de l’activation.

Ne communiquez jamais votre mot de passe ou un lien d’activation/réinitialisation. Les invitations et liens de réinitialisation sont temporaires.

## 2. Inscrire un organisme

1. Depuis le site public, choisissez **Inscrire mon organisme**.
2. Remplissez les informations de l’organisme et celles du compte administrateur initial.
3. Choisissez un mot de passe respectant les règles affichées à l’écran et acceptez les conditions présentées.
4. Envoyez la demande.
5. Connectez-vous, activez le MFA si demandé et ouvrez **Paramètres → Pièces justificatives**.
6. Choisissez le type de document, sélectionnez le PDF, PNG ou JPEG demandé et déposez-le.
7. Consultez le statut de validation. L’émission est bloquée tant que l’organisme n’est pas validé.

En cas de rejet ou de suspension, lisez le motif affiché ou contactez le support SANGOTECH.

## 3. Configurer l’organisme

Dans l’espace organisme, ouvrez **Paramètres** :

- **Règles d’émission** : activez ou désactivez l’approbation préalable. Vous pouvez également régler l’affichage public du nom du titulaire dans les informations de vérification.
- **Identité visuelle** : téléversez un logo PNG, JPEG ou SVG (2 Mo maximum), définissez la couleur et le nom commercial affiché.
- **Informations entreprise** : complétez l’adresse et les champs RCCM, NIU, BP et contact utilisés dans les documents.
- **Pièces justificatives** : suivez les documents déposés et leur statut.

Les changements sont enregistrés depuis l’écran. Après un téléversement, vérifiez que le nouveau logo apparaît avant de quitter la page.

## 4. Inviter et gérer les membres

1. Ouvrez **Équipe**.
2. Saisissez l’adresse e-mail du membre et choisissez son rôle.
3. Cliquez sur **Inviter**. Le membre reçoit un courriel contenant le lien d’acceptation.
4. Dans le tableau, contrôlez le rôle, l’état MFA, la dernière connexion et le statut.
5. Un administrateur autorisé peut changer le rôle ou désactiver/réactiver l’accès.

L’invitation expire après la période indiquée par le système (actuellement sept jours). L’organisme doit conserver au moins un administrateur actif ; un administrateur ne peut pas se retirer lui-même ces droits par cette action.

## 5. Ajouter un bénéficiaire et lui ouvrir son espace

1. Ouvrez **Bénéficiaires**, puis choisissez l’action de création.
2. Saisissez au minimum le nom et le prénom ; ajoutez les coordonnées et la référence externe si nécessaire. La date de naissance est facultative dans la création simple.
3. Si l’application signale une correspondance ou un homonyme, suivez l’étape de vérification proposée. Ne créez pas une seconde fiche pour contourner une alerte ; une vérification administrative peut être nécessaire.
4. Enregistrez la fiche.
5. Dans la liste, choisissez **Créer l’accès** ou **Renvoyer l’invitation**. L’adresse e-mail doit être disponible pour recevoir le lien.
6. Le bénéficiaire ouvre le lien, conserve son identifiant affiché et définit un mot de passe conforme aux règles.

Les changements d’identité (nom ou date de naissance déjà enregistrés) sont volontairement restreints. En cas d’erreur, utilisez la procédure de vérification d’identité plutôt que de modifier une identité déjà établie.

## 6. Créer et émettre un certificat

### Création manuelle

1. Ouvrez **Nouveau certificat**.
2. Choisissez le type de certificat. Les champs affichés dépendent du type.
3. Si besoin, téléchargez le gabarit de ce type avec **Télécharger le gabarit de ce type**.
4. Sélectionnez un bénéficiaire existant ou créez-en un depuis le parcours proposé.
5. Renseignez l’intitulé, les dates et les champs spécifiques (par exemple établissement/filière, domaine/missions ou durée/niveau/compétences selon le type).
6. Choisissez la source du document : modèle SangoCertChain ou document personnalisé. Pour un document personnalisé, importez le fichier et positionnez le QR code lorsque l’interface le demande.
7. Complétez le nom du signataire et sa fonction. Activez ou désactivez le cachet selon le document et les règles de l’organisme.
8. Cliquez **Aperçu PDF** et relisez toutes les données, en particulier l’orthographe nom puis prénom, les dates et le type.
9. Enregistrez le brouillon, ou choisissez **Émettre** / **Soumettre** selon votre rôle et les règles d’approbation.

Le plan pilote actif attribue 10 crédits à un nouvel organisme lorsque son dossier est validé, sauf ajustement de l’administrateur. Un crédit est consommé lors de l’émission, pas lors de l’enregistrement du brouillon. Une émission peut être bloquée si le solde est insuffisant, si l’organisme n’est pas validé ou si l’approbation est requise.

### Approbation

Si l’organisme exige une approbation, l’émetteur soumet la demande. Un membre avec la permission d’approbation l’ouvre depuis la liste, vérifie le contenu, puis choisit **Approuver et émettre** ou **Rejeter**. Le rejet doit suivre les informations demandées par l’écran.

### Après émission

Ouvrez le certificat depuis **Certificats** pour consulter son état, l’aperçu privé, télécharger le PDF, copier/ouvrir la référence ou, si votre rôle le permet, le remplacer ou le révoquer. Les actions de remplacement/révocation conservent un motif et changent l’état public du certificat.

L’émission métier peut être terminée avant la confirmation blockchain. Attendez le statut de preuve confirmé avant de présenter la transaction comme ancrée. Le courriel au bénéficiaire est envoyé après confirmation de cet ancrage.

## 7. Émettre plusieurs certificats avec Excel

1. Ouvrez **Import en masse** et choisissez l’un des trois types : stage académique, stage professionnel ou formation.
2. Téléchargez le gabarit propre au type choisi. Il contient les champs communs et les champs adaptés à ce type (établissement/filière, domaine/missions ou durée/niveau/compétences).
3. Remplissez une ligne par certificat sans renommer les colonnes. Respectez les champs obligatoires, notamment la date de naissance demandée pour la résolution d’identité dans ce parcours.
4. Enregistrez le fichier au format `.xlsx`. L’écran accepte jusqu’à 500 lignes par fichier.
5. Importez le fichier. L’application analyse les lignes, puis affiche les valeurs valides, les erreurs et les doublons.
6. Corrigez les erreurs dans votre fichier puis réimportez si nécessaire.
7. Vérifiez l’aperçu ligne par ligne et le solde de crédits.
8. Cliquez sur **Confirmer l’émission** uniquement après contrôle. Rien n’est émis avant cette confirmation.
9. Si l’approbation est exigée, un approbateur termine le lot.
10. Ouvrez le lot pour suivre son traitement et télécharger le rapport disponible.

Évitez de modifier à la main les références ou valeurs calculées du gabarit. Le traitement peut prendre du temps ; la page de lot se met à jour périodiquement.

## 8. Acheter des crédits par MTN MoMo

1. Ouvrez **Crédits & facturation** et vérifiez le solde.
2. Sélectionnez un pack, puis cliquez **Commander ce pack**. Une facture est créée.
3. Dans la fenêtre de paiement, vérifiez le numéro de facture, le nombre de crédits, le montant exact, le réseau et le bénéficiaire affichés à l’écran.
4. Effectuez le transfert MTN MoMo en suivant exactement ces informations. Si possible, indiquez la référence de facture comme motif.
5. Saisissez la référence de transaction, joignez une capture PNG/JPEG/WebP de 5 Mo maximum, puis cliquez **Envoyer la preuve**.
6. Suivez le statut dans la liste des factures. Les crédits ne sont ajoutés qu’après examen et approbation par SANGOTECH.
7. Si la preuve est refusée, lisez le motif, puis utilisez **Renvoyer la preuve** avec des informations corrigées.

Ne payez pas sur la base d’un ancien message ou document : les coordonnées et le montant affichés au moment de la commande dans l’application sont ceux à vérifier.

## 9. Vérifier publiquement un certificat

1. Scannez le QR code ou ouvrez le lien du certificat, ou ouvrez **Vérifier un certificat** depuis le site.
2. Saisissez la référence publique, ou déposez le PDF à contrôler.
3. Lisez le statut affiché et la preuve blockchain. Si le fichier est déposé, regardez aussi le résultat d’intégrité.
4. Téléchargez le dossier de preuve JSON si vous avez besoin des éléments techniques.

Le fichier déposé pour vérification sert à calculer son empreinte et n’est pas conservé par ce parcours. Un résultat « indisponible » ou « en attente » n’est pas une confirmation d’authenticité.

L’aperçu public masque des champs du certificat, mais laisse le nom du bénéficiaire visible conformément au parcours public. Il n’est généré actuellement que pour les certificats produits à partir du modèle de la plateforme. Le PDF importé sur mesure n’est pas servi comme aperçu public.

## 10. Utiliser l’espace bénéficiaire

### Première activation

1. Ouvrez le lien d’activation reçu par e-mail.
2. Vérifiez le nom et l’organisme affichés.
3. Notez l’identifiant bénéficiaire montré à l’écran.
4. Choisissez un mot de passe respectant les règles, confirmez-le et activez le compte.

### Connexion et certificats

1. Ouvrez **Espace bénéficiaire** puis **Connexion bénéficiaire**.
2. Utilisez l’identifiant et le mot de passe créés à l’activation.
3. Filtrez vos certificats par organisme si nécessaire.
4. Cliquez **Aperçu complet** pour visualiser le certificat, puis **Télécharger** pour récupérer le PDF.
5. Utilisez la page de vérification ou le partage pour transmettre le lien public.
6. Pour signaler une erreur, décrivez précisément le problème dans le formulaire associé au certificat.

### Mot de passe oublié

Depuis la connexion bénéficiaire, ouvrez **Mot de passe oublié ?**, saisissez l’identifiant et demandez le lien. Si un compte actif correspond, un message est envoyé à l’adresse enregistrée. Suivez le lien rapidement, puis choisissez un nouveau mot de passe. Si aucun e-mail n’arrive, vérifiez les courriers indésirables et contactez l’organisme émetteur.

## 11. Journal et tableau de bord

Le **Tableau de bord** résume les certificats par état, les ancrages, l’activité récente, les crédits et les approbations en attente lorsque le rôle le permet. Le **Journal** présente les actions sensibles de l’organisme ; il est en lecture seule et filtrable selon les options visibles.

## 12. Administration SANGOTECH

Ces fonctions sont réservées aux comptes administrateurs de plateforme :

- **Organismes** : examiner les dossiers, accepter/refuser, suspendre/réactiver, consulter les justificatifs et ajuster les crédits avec motif.
- **Identités** : examiner les demandes de correspondance/homonymie et choisir de fusionner les fiches ou confirmer qu’il s’agit de personnes différentes.
- **Paiements** : ouvrir une preuve privée, confirmer le paiement ou la refuser avec motif. La confirmation attribue les crédits prévus.
- **Ancrages** : suivre les preuves et relancer un ancrage après analyse de sa cause.
- **Exploitation** : voir tâches, erreurs, alertes e-mail et état des composants ; relancer ou acquitter selon l’interface.
- **Support** : suivre et mettre à jour les demandes des organismes et bénéficiaires.

N’effectuez pas de relance ou d’ajustement de crédit sans contrôler l’organisme, la facture, la preuve et le motif.

## 13. Problèmes courants

| Situation | Vérification / action |
|---|---|
| Impossible d’émettre | Vérifier validation de l’organisme, permission, crédits et approbation en attente. |
| Le bénéficiaire ne reçoit pas son invitation | Contrôler l’adresse e-mail, les spams et le statut de l’invitation ; un membre autorisé peut la renvoyer. |
| Aucun crédit après paiement | Le dépôt de la capture n’ajoute pas de crédit immédiatement ; consulter le statut de la preuve ou contacter SANGOTECH. |
| Ancrage toujours en attente | Vérifier l’état de la preuve dans le certificat ; l’ancrage passe par le worker et les confirmations du réseau. Signaler à l’administrateur si cela dure. |
| Aperçu public indisponible | Pour un PDF personnalisé, l’aperçu public masqué n’est pas produit. Vérifier avec la référence ou déposer le PDF ; le bénéficiaire connecté a accès à l’aperçu complet autorisé. |
| Mot de passe bénéficiaire oublié | Utiliser le parcours de réinitialisation de l’espace bénéficiaire, distinct de celui des comptes organisme. |
| Accès ou action absente | Demander à l’administrateur de vérifier le rôle du compte dans le bon organisme. |

Pour contacter l’assistance, transmettre la référence publique ou le numéro de facture et l’heure approximative du problème. Ne transmettre ni mot de passe, ni code MFA, ni cookie, ni clé privée, ni capture contenant des informations qui ne sont pas nécessaires.

