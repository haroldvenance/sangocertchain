import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// ======================================================
// DICTIONNAIRE DE TRADUCTION FR / EN
// ======================================================

const dict = {
  fr: {
    // ---------- Navigation / Dashboard ----------
    dashboard: 'Tableau de bord',
    certificates: 'Certificats',
    batches: 'Import en masse',
    beneficiaries: 'Bénéficiaires',
    members: 'Équipe',
    billing: 'Crédits & Facturation',
    audit: 'Journal',
    settings: 'Paramètres',
    admin: 'Supervision',
    orgs: 'Organismes',
    anchors: 'Ancrages',
    ops: 'Exploitation',
    support: 'Support',
    logout: 'Se déconnecter',
    language: 'Langue',
    theme: 'Thème',
    walletAddress: 'Adresse Polygon',
    walletBalance: 'Solde du compte',
    copy: 'Copier',
    viewExplorer: 'Voir sur Polygonscan',
    newCert: 'Nouveau certificat',
    issued: 'Certificats émis',
    creditsLeft: 'Crédits restants',
    pendingProofs: 'Preuves en cours',
    recentActivity: 'Dernières activités',
    noData: 'Aucune donnée pour le moment.',

    // ---------- Status ----------
    st_DRAFT: 'Brouillon',
    st_PENDING_APPROVAL: 'En attente d’approbation',
    st_REJECTED: 'Rejeté',
    st_ISSUING: 'Émission en cours',
    st_ISSUED: 'Émis',
    st_REVOKED: 'Révoqué',
    st_REPLACED: 'Remplacé',
    st_IN_REVIEW: 'En cours de validation',
    st_VALIDATED: 'Validé',
    st_SUSPENDED: 'Suspendu',
    st_PENDING: 'En attente',
    st_SUBMITTED: 'Transmis',
    st_CONFIRMED: 'Confirmé',
    st_FAILED: 'En échec',
    st_VALID: 'Valide',
    st_INVALID: 'Invalide',
    st_DUPLICATE: 'Doublon',
    st_AWAITING_APPROVAL: 'En attente',
    st_QUEUED: 'En file',
    st_PROCESSING: 'En cours',
    st_COMPLETED: 'Terminé',
    st_COMPLETED_WITH_ERRORS: 'Erreurs',
    st_CANCELLED: 'Annulé',
    st_DONE: 'Émis',
    st_OPEN: 'Ouvert',
    st_IN_PROGRESS: 'En cours',
    st_RESOLVED: 'Résolu',
    st_ACTIVE: 'Actif',
    st_DISABLED: 'Désactivé',
    st_RETRYING: 'Nouvelle tentative',
    st_SKIPPED: 'Ignoré',
    st_SUPPRESSED: 'Supprimé',

    // ---------- Auth & Public ----------
    login: 'Connexion',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    submit: 'Valider',
    forgotPw: 'Mot de passe oublié ?',
    registerOrg: 'Inscrire mon organisme',
    legalName: 'Raison sociale',
    tradeName: 'Nom commercial (facultatif)',
    orgType: 'Type d’organisme',
    city: 'Ville',
    orgEmail: 'E-mail de l’organisme',
    phone: 'Téléphone',
    regNum: 'N° d’immatriculation',
    repName: 'Représentant légal',
    adminAccount: 'Compte administrateur',
    firstName: 'Prénom',
    lastName: 'Nom',
    acceptTerms: 'J’accepte les conditions d’utilisation et la politique de confidentialité.',
    rule_length: '12 caractères min.',
    rule_upper: 'une majuscule',
    rule_lower: 'une minuscule',
    rule_digit: 'un chiffre',
    rule_special: 'un symbole',
    forgotPwTitle: 'Mot de passe oublié',
    sendLink: 'Envoyer le lien',
    backToLogin: '← Retour à la connexion',
    resetPwTitle: 'Nouveau mot de passe',
    save: 'Enregistrer',
    joinOrg: 'Rejoindre un organisme',

    // ---------- Verification ----------
    verifyTitle: 'Vérifiez l’authenticité d’un certificat',
    verifySub: 'Saisissez la référence imprimée sur le certificat, scannez son QR code ou déposez le fichier PDF. Le résultat est instantané et gratuit.',
    tabId: 'Par référence',
    tabFile: 'Par fichier PDF',
    refLabel: 'Référence du certificat',
    verifyBtn: 'Vérifier',
    dropFile: 'Déposez le PDF ici',
    fileHint: 'Le fichier n’est pas conservé : seule son empreinte est comparée.',
    chooseFile: 'Choisir un fichier',
    howItWorks: 'Comment ça marche ?',
    step1: 'Vous scannez le QR code du document ou saisissez sa référence.',
    step2: 'SangoCertChain recherche le certificat et vérifie son statut.',
    step3: 'La blockchain confirme que l’empreinte du document existait bien à la date d’émission.',
    privacyInfo: 'Aucune donnée personnelle n’est inscrite sur la blockchain. Seule une empreinte cryptographique du PDF y est publiée.',
    checkFile: 'Contrôler le fichier PDF en votre possession',
    checkFileHint: 'Déposez le PDF pour confirmer qu’il est strictement identique à l’original émis.',
    printResult: 'Imprimer le résultat',
    otherCert: '← Vérifier un autre certificat',

    // ---------- Verify Results ----------
    v_AUTHENTIC_ACTIVE: 'Certificat authentique',
    v_AUTHENTIC_ACTIVE_sub: 'Ce certificat existe, il est actif et sa preuve d’authenticité est confirmée.',
    v_REVOKED: 'Certificat révoqué',
    v_REVOKED_sub: 'L’organisme émetteur a révoqué ce certificat. Il n’est plus valide.',
    v_REPLACED: 'Certificat remplacé',
    v_REPLACED_sub: 'Ce certificat a été remplacé par une version plus récente.',
    v_PENDING: 'Vérification en attente',
    v_PENDING_sub: 'Le certificat est enregistré mais sa preuve est encore en cours de confirmation.',
    v_ALTERED: 'Document altéré',
    v_ALTERED_sub: 'Le fichier présenté ne correspond pas au document émis. Ne lui accordez aucune confiance.',
    v_UNKNOWN: 'Certificat introuvable',
    v_UNKNOWN_sub: 'Aucun certificat ne correspond à cette référence ou à ce document.',
    v_UNAVAILABLE: 'Indisponible',
    v_UNAVAILABLE_sub: 'Nous ne pouvons pas confirmer ce certificat pour le moment.',
    v_issuer: 'Organisme émetteur',
    v_type: 'Type',
    v_issueDate: 'Date d’émission',
    v_beneficiary: 'Titulaire',
    v_integrity: 'Intégrité du fichier',
    v_intact: 'Fichier identique à l’original',
    v_altered: 'Fichier différent',
    v_proof: 'Preuve blockchain',
    v_viewTx: 'Voir la transaction',
    v_downloadProof: 'Télécharger le dossier de preuve (JSON)',
    v_checkedAt: 'Vérifié le',
    v_ref: 'Référence',
    v_publicInfo: 'Informations publiques',

    // ---------- Portal ----------
    myCerts: 'Mes certificats',
    openPdf: 'Ouvrir le PDF',
    viewPublicPage: 'Page de vérification',
    reportError: 'Signaler une erreur',
    reportPlaceholder: 'Décrivez l’erreur constatée (nom, date, intitulé…)',
    reportSend: 'Envoyer',
    reportSuccess: 'Votre signalement a été transmis.',
    noCerts: 'Aucun certificat disponible pour le moment.',

    // ---------- Explorer ----------
    explorerNav: 'Explorateur',
    explorerTitle: 'Registre public',
    explorerSub: 'Consultez l’historique infalsifiable des certificats ancrés sur la blockchain Polygon.',
    totalAnchored: 'Certificats ancrés',
    totalRevoked: 'Certificats révoqués',
    activeOrgs: 'Organismes émetteurs',
    lastActivity: 'Dernière activité',
    smartContract: 'Contrat intelligent :',
    recentAnchors: 'Derniers ancrages',
    searchExplorer: 'Rechercher un ID ou Hash...',
    th_reference: 'Référence',
    th_org: 'Organisme',
    th_title: 'Intitulé',
    th_date: 'Date d’ancrage',
    th_tx: 'Transaction',

    // ======================================================
    // NOUVELLE LANDING PAGE
    // ======================================================

    // ---------- Header / Navigation ----------
    nav_features: 'Fonctionnalités',
    nav_how: 'Comment ça marche',
    nav_for_orgs: 'Pour les organismes',
    nav_pricing: 'Tarifs',
    nav_create_account: 'Créer un compte',

    // ---------- Hero ----------
    hero_title_start: 'Vos attestations méritent',
    hero_title_gradient: 'une confiance vérifiable.',
    hero_sub: 'Créez, délivrez et vérifiez des certificats numériques protégés par une preuve blockchain.',
    hero_cta_primary: 'Créer mon compte gratuitement',
    hero_cta_secondary: 'Vérifier un certificat',
    hero_micro: 'Sans carte bancaire. Prêt en 5 minutes.',
    hero_trust1: 'Authenticité garantie',
    hero_trust2: 'Infalsifiable',
    hero_trust3: 'Vérification instantanée',
    hero_trust4: 'Gestion centralisée',

    // ---------- Bandeau audiences ----------
    solution_adapted: 'Une solution adaptée à :',
    audience_bar_1: 'Centres de formation',
    audience_bar_2: 'Écoles & universités',
    audience_bar_3: 'Entreprises',
    audience_bar_4: 'Organismes de certification',

    // ---------- Vérification ----------
    verify_title_new: 'Vérifiez un certificat en quelques secondes',
    verify_sub_new: 'Assurez-vous de l’authenticité d’une attestation ou d’un certificat grâce à son identifiant ou son QR Code.',
    verify_panel_title: 'Vérifiez un certificat',
    verify_panel_sub: 'Saisissez la référence ou déposez le fichier PDF.',
    doc_authentic_title: 'Document authentique',
    doc_row_id: 'Identifiant',
    doc_row_emetteur: 'Émetteur',
    doc_row_type: 'Type',
    doc_row_date: 'Date d’émission',
    doc_row_preuve: 'Preuve blockchain',

    // ---------- Comment ça marche ----------
    how_title_new: 'De l’émission à la vérification, tout est simple',
    how_s1_title: 'Émettez vos certificats',
    how_s1_text: 'Créez des attestations et certificats professionnels, individuellement ou en lot.',
    how_s2_title: 'Sécurisez avec la blockchain',
    how_s2_text: 'Une preuve cryptographique (empreinte) est enregistrée sur la blockchain pour garantir l’intégrité du document.',
    how_s3_title: 'Vérifiez par QR Code',
    how_s3_text: 'Toute personne autorisée peut vérifier l’authenticité du certificat via le QR Code ou son identifiant unique.',

    // ---------- Dashboard ----------
    dashboard_title: 'Toute votre gestion de certification au même endroit',
    dashboard_sub: 'Un espace complet et intuitif pour créer, suivre et gérer vos certificats, vos bénéficiaires et vos crédits.',
    dashboard_b1: 'Tableau de bord clair et évolutif',
    dashboard_b2: 'Émission individuelle ou en masse (Excel)',
    dashboard_b3: 'Suivi des certificats et des statuts',
    dashboard_b4: 'Gestion de votre équipe et des droits d’accès',
    dashboard_cta: 'Découvrir la plateforme',

    // ---------- Fonctionnalités ----------
    features_title_new: 'Des fonctionnalités pensées pour vos besoins',
    feat2_emission_t: 'Émettez individuellement et en masse',
    feat2_emission_d: 'Créez un ou plusieurs certificats en quelques clics, y compris via un gabarit Excel.',
    feat2_modeles_t: 'Modèles personnalisés',
    feat2_modeles_d: 'Créez des modèles de certificats à l’image de votre organisme (logo, couleurs, mentions).',
    feat2_qr_t: 'QR Code unique',
    feat2_qr_d: 'Chaque certificat dispose d’un QR Code pour une vérification rapide et sécurisée.',
    feat2_empreinte_t: 'Empreinte SHA-256',
    feat2_empreinte_d: 'Une empreinte cryptographique unique garantit l’intégrité du document.',
    feat2_revocation_t: 'Révocation traçable',
    feat2_revocation_d: 'Révoquez un certificat si nécessaire, avec un historique conservé et vérifiable.',
    feat2_portefeuille_t: 'Portefeuille bénéficiaire',
    feat2_portefeuille_d: 'Les bénéficiaires peuvent consulter et partager leurs certificats dans un espace dédié (à venir).',

    // ---------- Sécurité ----------
    security_title_new: 'La blockchain prouve. Vos données restent protégées.',
    security_sub_new: 'Seule une preuve cryptographique et les événements importants sont enregistrés sur la blockchain. Les informations personnelles et le document PDF restent sécurisés sur la plateforme.',
    sec_doc_title: 'Données et document',
    sec_chain_title: 'Preuve sur blockchain',

    // ---------- Tarifs ----------
    pricing2_title: 'Une offre adaptée à chaque organisme',
    pricing2_lead: 'Choisissez le plan qui correspond à vos besoins. La vérification est toujours gratuite.',

    pricing2_free_name: 'Gratuit',
    pricing2_free_desc: 'Pour découvrir la plateforme et émettre vos premiers certificats.',
    pricing2_free_f1: 'Nombre limité de certificats',
    pricing2_free_f2: 'Fonctionnalités essentielles',
    pricing2_free_f3: 'Vérification publique (QR / ID)',
    pricing2_free_cta: 'Commencer gratuitement',

    pricing2_pro_name: 'Professionnel',
    pricing2_pro_desc: 'Pour les structures qui émettent régulièrement des certificats.',
    pricing2_pro_f1: 'Volume de certificats plus élevé',
    pricing2_pro_f2: 'Modèles personnalisés',
    pricing2_pro_f3: 'Support prioritaire',
    pricing2_pro_f4: 'Intégration API',
    pricing2_pro_cta: 'Obtenir un devis',

    pricing2_org_name: 'Organisation',
    pricing2_org_desc: 'Pour les grands établissements, réseaux et organismes de certification.',
    pricing2_org_f1: 'Offre sur mesure',
    pricing2_org_f2: 'Volumes importants d’émissions',
    pricing2_org_f3: 'Accompagnement et intégration',
    pricing2_org_f4: 'Fonctionnalités avancées (API, SSO, etc.)',
    pricing2_org_cta: 'Nous contacter',

    // ---------- CTA final ----------
    final_title_new: 'Votre prochaine attestation peut être vérifiable.',
    final_sub_new: 'Rejoignez les organismes qui font confiance à SangoCertChain pour sécuriser et valoriser leurs certifications.',

    // ---------- FAQ ----------
    faq_sub: 'Retrouvez les réponses aux questions les plus courantes sur SangoCertChain.',

    // ======================================================
    // ANCIENNE LANDING PAGE (CONSERVÉE)
    // ======================================================

    hero_title: 'Des attestations que personne ne peut falsifier.',
    problem_title: 'Un faux diplôme coûte cher. Une vérification lente aussi.',
    problem_intro: 'Aujourd’hui, une attestation en papier ou en PDF se copie, se modifie et se falsifie en quelques minutes. Les employeurs, les partenaires et les écoles n’ont aucun moyen simple de savoir si elle est authentique.',
    problem_b1: 'Votre réputation est exposée dès qu’un faux circule sous votre nom.',
    problem_b2: 'Votre secrétariat perd des heures à répondre aux demandes de confirmation par e-mail ou par téléphone.',
    problem_b3: 'Vos anciens apprenants n’ont aucune preuve fiable à présenter, surtout à l’international.',
    problem_transition: 'Il existe une solution simple : rendre chaque attestation vérifiable par tous, sans passer par vous.',

    how_title: 'Trois étapes, aucune complexité',
    how_s1_title_old: 'Vous émettez.',
    how_s1_text_old: 'Saisissez les informations du bénéficiaire, ou importez tout un fichier CSV d’un coup. Le certificat reçoit un code unique et un PDF avec QR code, prêt à envoyer ou à imprimer.',
    how_s2_title_old: 'Nous l’ancrons sur la blockchain.',
    how_s2_text_old: 'Les certificats sont regroupés et leur empreinte numérique est inscrite sur la blockchain Polygon. Elle ne peut plus être modifiée ni effacée.',
    how_s3_title_old: 'Tout le monde peut vérifier.',
    how_s3_text_old: 'Un employeur scanne le QR code : la page affiche en quelques secondes si le certificat est authentique, en attente, révoqué ou falsifié.',
    how_cta: 'Essayer avec mon premier certificat',

    features_title: 'Tout ce qu’il faut pour certifier, sans développeur',
    features_col_name: 'Fonctionnalité',
    features_col_desc: 'Description',
    feat_emission_t: 'Émission simple ou en lot',
    feat_emission_d: 'Créez un certificat en 30 secondes, ou importez des centaines de bénéficiaires depuis un gabarit Excel.',
    feat_pdf_t: 'PDF professionnel avec QR code',
    feat_pdf_d: 'Chaque certificat est téléchargeable, prêt à imprimer, aux couleurs de votre organisme.',
    feat_verify_t: 'Vérification publique instantanée',
    feat_verify_d: 'Vos partenaires vérifient eux-mêmes, sans vous solliciter et sans créer de compte.',
    feat_revoke_t: 'Révocation en un clic',
    feat_revoke_d: 'Une erreur ou une annulation ? Révoquez le certificat : la page de vérification l’indique aussitôt.',
    feat_team_t: 'Travail en équipe',
    feat_team_d: 'Invitez vos collaborateurs avec des rôles adaptés : administrateur ou émetteur.',
    feat_api_t: 'Intégration par API',
    feat_api_d: 'Connectez SangoCertChain à votre site ou à votre logiciel de gestion avec une clé API.',
    feat_history_t: 'Historique et suivi',
    feat_history_d: 'Retrouvez tous vos certificats, leur statut et leur preuve blockchain dans un tableau de bord clair.',
    feat_benefit1_t: 'Protégez votre réputation',
    feat_benefit1_d: 'Un faux est détecté immédiatement.',
    feat_benefit2_t: 'Gagnez du temps',
    feat_benefit2_d: 'Fini les confirmations par e-mail et par téléphone.',
    feat_benefit3_t: 'Valorisez vos diplômés',
    feat_benefit3_d: 'Une preuve reconnue partout, à vie.',

    audience_title: 'Conçu pour les organismes qui délivrent des preuves',
    audience_1: 'Centres de formation et académies : attestations de formation, certificats de réussite, parcours certifiants.',
    audience_2: 'Écoles et universités : diplômes, relevés, attestations de scolarité.',
    audience_3: 'Entreprises : certificats de travail, attestations de stage, de compétence ou de partenariat.',
    audience_4: 'Associations, ONG et programmes de bourses : attestations de participation, de bénévolat, de financement.',
    audience_5: 'Organisateurs d’événements et de concours : certificats de participation et de prix.',
    audience_tagline: 'Si vous remettez un document dont d’autres doivent pouvoir se fier, SangoCertChain est fait pour vous.',

    security_title: 'La blockchain prouve. Vos données restent protégées.',
    security_intro: 'Nous n’inscrivons jamais de nom, d’e-mail ni de document sur la blockchain. Seule une empreinte numérique, c’est-à-dire une suite de caractères impossible à relier à une personne, y est enregistrée.',
    security_chain_title: 'Sur la blockchain',
    security_db_title: 'Chez nous (base sécurisée)',
    security_chain_1: 'Une empreinte cryptographique du lot de certificats',
    security_chain_2: 'La date et l’heure d’inscription, non modifiables',
    security_chain_3: 'Aucune donnée personnelle',
    security_db_1: 'Les informations du certificat (nom, intitulé, date)',
    security_db_2: 'Votre compte, votre équipe et vos clés API',
    security_db_3: 'La possibilité de révoquer un certificat',
    security_g1_t: 'Infalsifiable',
    security_g1_d: 'Modifier un seul caractère d’un certificat le rend invalide.',
    security_g2_t: 'Indépendant de nous',
    security_g2_d: 'N’importe qui peut vérifier avec les preuves publiques, même sans notre site.',
    security_g3_t: 'Respect de la vie privée',
    security_g3_d: 'Données personnelles hors blockchain, empreinte protégée par un code aléatoire propre à chaque certificat.',
    security_g4_t: 'Accès maîtrisé',
    security_g4_d: 'Rôles d’équipe, clés API révocables, journal des actions sensibles.',

    // ---------- Ancienne tarification ----------
    pricing_title: 'Commencez gratuitement, passez à l’échelle quand vous voulez',
    pricing_lead: 'Tarifs : 1 crédit = 1 certificat émis. Vérification d’un certificat : toujours gratuite.',
    pricing_col_offer: 'Pack',
    pricing_col_credits: 'Crédits',
    pricing_col_price: 'Prix',
    pricing_col_unit: 'Par certificat',
    pricing_col_fcfa: '= en FCFA',
    pricing_o1_name: 'Découverte',
    pricing_o1_credits: '10',
    pricing_o1_price: 'Gratuit',
    pricing_o1_unit: '0 $',
    pricing_o1_fcfa: 'Offert à l’ouverture du compte',
    pricing_o2_name: 'Essentiel',
    pricing_o2_credits: '25',
    pricing_o2_price: '25 $',
    pricing_o2_unit: '1,00 $',
    pricing_o2_fcfa: '15 000 F',
    pricing_o3_name: 'Standard',
    pricing_o3_credits: '100',
    pricing_o3_price: '85 $',
    pricing_o3_unit: '0,85 $ (−15 %)',
    pricing_o3_fcfa: '51 000 F',
    pricing_o4_name: 'Pro',
    pricing_o4_credits: '500',
    pricing_o4_price: '350 $',
    pricing_o4_unit: '0,70 $ (−30 %)',
    pricing_o4_fcfa: '210 000 F',
    pricing_o5_name: 'Institution',
    pricing_o5_credits: '2 000',
    pricing_o5_price: '1 100 $',
    pricing_o5_unit: '0,55 $ (−45 %)',
    pricing_o5_fcfa: '660 000 F',
    pricing_o6_name: 'Sur mesure',
    pricing_o6_credits: '5 000 et +',
    pricing_o6_price: 'Sur devis',
    pricing_o6_unit: 'dès 0,40 $',
    pricing_o6_fcfa: 'API, marque blanche, contrat annuel',
    pricing_note_1: 'Vérification d’un certificat : toujours gratuite',
    pricing_note_2: 'Crédits achetés valables 12 mois',
    pricing_note_3: 'Remplacement gratuit sous 7 jours en cas d’erreur',
    pricing_note_4: 'Révocation d’un certificat : gratuite',
    pricing_note_5: 'Paiement Mobile Money, carte ou virement',
    pricing_note_6: 'Offre découverte réservée aux organismes validés',
    pricing_cta: 'Créer mon compte et émettre 10 certificats gratuits',

    final_title: 'Votre prochaine attestation peut déjà être infalsifiable.',
    final_text: 'Créez votre compte en 5 minutes, émettez votre premier certificat et testez-le avec votre téléphone.',
    final_btn: 'Créer mon compte gratuitement',
    final_advisor: 'Parler à un conseiller',

    faq_title: 'Questions fréquentes',
    faq_q1: 'Faut-il connaître la blockchain pour utiliser SangoCertChain ?',
    faq_a1: 'Non. Vous remplissez un formulaire ou importez un fichier. La technologie fonctionne en arrière-plan.',
    faq_q2: 'Mes bénéficiaires doivent-ils créer un compte ?',
    faq_a2: 'Non. Ils reçoivent un PDF avec QR code. Les personnes qui vérifient n’ont pas besoin de compte non plus.',
    faq_q3: 'Que se passe-t-il si je me trompe sur un certificat ?',
    faq_a3: 'Vous le révoquez en un clic et vous en émettez un nouveau. La page de vérification du premier indique qu’il est révoqué.',
    faq_q4: 'Les données personnelles de mes apprenants sont-elles publiées ?',
    faq_a4: 'Non. Seule une empreinte numérique sans lien identifiable avec la personne est inscrite sur la blockchain.',
    faq_q5: 'Pourquoi mon certificat est-il « en attente d’ancrage » juste après l’émission ?',
    faq_a5: 'Les certificats sont regroupés par lots avant d’être inscrits sur la blockchain. Pendant ce court délai, le certificat reste reconnu comme authentique par notre système.',
    faq_q6: 'Puis-je intégrer SangoCertChain à mon site ou à mon logiciel ?',
    faq_a6: 'Oui, grâce à l’API et aux clés API disponibles dans votre tableau de bord.',
    faq_q7: 'Mon organisme peut-il avoir son nom et ses couleurs ?',
    faq_a7: 'Oui, le nom et la couleur de votre organisme figurent sur vos certificats.',

    footer_company: 'SangoCertChain — un service de SANGOTECH SARL, Douala, Cameroun',
    footer_verify: 'Vérifier un certificat',
    footer_register: 'Créer un compte',
    footer_login: 'Se connecter',
    footer_contact: 'Contact',
    footer_legal: 'Mentions légales',
    footer_privacy: 'Politique de confidentialité',
    footer_terms: 'Conditions d’utilisation',
  },

  // ======================================================
  // ENGLISH
  // ======================================================

  en: {
    // ---------- Navigation / Dashboard ----------
    dashboard: 'Dashboard',
    certificates: 'Certificates',
    batches: 'Bulk import',
    beneficiaries: 'Beneficiaries',
    members: 'Team',
    billing: 'Credits & Billing',
    audit: 'Audit Log',
    settings: 'Settings',
    admin: 'Supervision',
    orgs: 'Organizations',
    anchors: 'Anchors',
    ops: 'Operations',
    support: 'Support',
    logout: 'Log out',
    language: 'Language',
    theme: 'Theme',
    walletAddress: 'Polygon Address',
    walletBalance: 'Account Balance',
    copy: 'Copy',
    viewExplorer: 'View on Polygonscan',
    newCert: 'New certificate',
    issued: 'Issued certificates',
    creditsLeft: 'Credits left',
    pendingProofs: 'Pending proofs',
    recentActivity: 'Recent activity',
    noData: 'No data for now.',

    // ---------- Status ----------
    st_DRAFT: 'Draft',
    st_PENDING_APPROVAL: 'Pending approval',
    st_REJECTED: 'Rejected',
    st_ISSUING: 'Issuing',
    st_ISSUED: 'Issued',
    st_REVOKED: 'Revoked',
    st_REPLACED: 'Replaced',
    st_IN_REVIEW: 'Under review',
    st_VALIDATED: 'Validated',
    st_SUSPENDED: 'Suspended',
    st_PENDING: 'Pending',
    st_SUBMITTED: 'Submitted',
    st_CONFIRMED: 'Confirmed',
    st_FAILED: 'Failed',
    st_VALID: 'Valid',
    st_INVALID: 'Invalid',
    st_DUPLICATE: 'Duplicate',
    st_AWAITING_APPROVAL: 'Awaiting approval',
    st_QUEUED: 'Queued',
    st_PROCESSING: 'Processing',
    st_COMPLETED: 'Completed',
    st_COMPLETED_WITH_ERRORS: 'With errors',
    st_CANCELLED: 'Cancelled',
    st_DONE: 'Done',
    st_OPEN: 'Open',
    st_IN_PROGRESS: 'In progress',
    st_RESOLVED: 'Resolved',
    st_ACTIVE: 'Active',
    st_DISABLED: 'Disabled',
    st_RETRYING: 'Retrying',
    st_SKIPPED: 'Skipped',
    st_SUPPRESSED: 'Suppressed',

    // ---------- Auth & Public ----------
    login: 'Login',
    email: 'Email address',
    password: 'Password',
    submit: 'Submit',
    forgotPw: 'Forgot password?',
    registerOrg: 'Register my organization',
    legalName: 'Legal name',
    tradeName: 'Trade name (optional)',
    orgType: 'Organization type',
    city: 'City',
    orgEmail: 'Organization email',
    phone: 'Phone',
    regNum: 'Registration number',
    repName: 'Legal representative',
    adminAccount: 'Admin account',
    firstName: 'First name',
    lastName: 'Last name',
    acceptTerms: 'I accept the terms of use and privacy policy.',
    rule_length: '12 chars min.',
    rule_upper: 'one uppercase',
    rule_lower: 'one lowercase',
    rule_digit: 'one digit',
    rule_special: 'one symbol',
    forgotPwTitle: 'Forgot password',
    sendLink: 'Send link',
    backToLogin: '← Back to login',
    resetPwTitle: 'New password',
    save: 'Save',
    joinOrg: 'Join an organization',

    // ---------- Verification ----------
    verifyTitle: 'Verify the authenticity of a certificate',
    verifySub: 'Enter the reference printed on the certificate, scan its QR code, or drop the PDF file. The result is instant and free.',
    tabId: 'By reference',
    tabFile: 'By PDF file',
    refLabel: 'Certificate reference',
    verifyBtn: 'Verify',
    dropFile: 'Drop PDF here',
    fileHint: 'The file is not kept: only its hash is compared.',
    chooseFile: 'Choose a file',
    howItWorks: 'How does it work?',
    step1: 'You scan the QR code or enter the reference.',
    step2: 'SangoCertChain looks up the certificate and checks its status.',
    step3: 'The blockchain confirms the document hash existed at the issue date.',
    privacyInfo: 'No personal data is written on the blockchain. Only a cryptographic hash of the PDF is published.',
    checkFile: 'Check the PDF file you have',
    checkFileHint: 'Drop the PDF to confirm it is strictly identical to the original issued document.',
    printResult: 'Print result',
    otherCert: '← Verify another certificate',

    // ---------- Verify Results ----------
    v_AUTHENTIC_ACTIVE: 'Authentic certificate',
    v_AUTHENTIC_ACTIVE_sub: 'This certificate exists, is active, and its proof is confirmed.',
    v_REVOKED: 'Revoked certificate',
    v_REVOKED_sub: 'The issuing organization has revoked this certificate. It is no longer valid.',
    v_REPLACED: 'Replaced certificate',
    v_REPLACED_sub: 'This certificate has been replaced by a newer version.',
    v_PENDING: 'Verification pending',
    v_PENDING_sub: 'The certificate is registered but its proof is still being confirmed.',
    v_ALTERED: 'Altered document',
    v_ALTERED_sub: 'The file presented does not match the issued document. Do not trust it.',
    v_UNKNOWN: 'Certificate not found',
    v_UNKNOWN_sub: 'No certificate matches this reference or document.',
    v_UNAVAILABLE: 'Unavailable',
    v_UNAVAILABLE_sub: 'We cannot confirm this certificate at the moment.',
    v_issuer: 'Issuing organization',
    v_type: 'Type',
    v_issueDate: 'Issue date',
    v_beneficiary: 'Beneficiary',
    v_integrity: 'File integrity',
    v_intact: 'File identical to original',
    v_altered: 'File different from original',
    v_proof: 'Blockchain proof',
    v_viewTx: 'View transaction',
    v_downloadProof: 'Download proof bundle (JSON)',
    v_checkedAt: 'Checked on',
    v_ref: 'Reference',
    v_publicInfo: 'Public information',

    // ---------- Portal ----------
    myCerts: 'My certificates',
    openPdf: 'Open PDF',
    viewPublicPage: 'Verification page',
    reportError: 'Report an error',
    reportPlaceholder: 'Describe the error (name, date, title…)',
    reportSend: 'Send',
    reportSuccess: 'Your report has been sent.',
    noCerts: 'No certificates available at the moment.',

    // ---------- Explorer ----------
    explorerNav: 'Explorer',
    explorerTitle: 'Public Registry',
    explorerSub: 'Browse the immutable history of certificates anchored on the Polygon blockchain.',
    totalAnchored: 'Anchored certificates',
    totalRevoked: 'Revoked certificates',
    activeOrgs: 'Issuing organizations',
    lastActivity: 'Last activity',
    smartContract: 'Smart Contract:',
    recentAnchors: 'Recent anchors',
    searchExplorer: 'Search ID or Hash...',
    th_reference: 'Reference',
    th_org: 'Organization',
    th_title: 'Title',
    th_date: 'Anchor date',
    th_tx: 'Transaction',

    // ======================================================
    // NEW LANDING PAGE
    // ======================================================

    // ---------- Header / Navigation ----------
    nav_features: 'Features',
    nav_how: 'How it works',
    nav_for_orgs: 'For organizations',
    nav_pricing: 'Pricing',
    nav_create_account: 'Create an account',

    // ---------- Hero ----------
    hero_title_start: 'Your certificates deserve',
    hero_title_gradient: 'verifiable trust.',
    hero_sub: 'Create, deliver and verify digital certificates protected by a blockchain proof.',
    hero_cta_primary: 'Create my free account',
    hero_cta_secondary: 'Verify a certificate',
    hero_micro: 'No credit card. Ready in 5 minutes.',
    hero_trust1: 'Guaranteed authenticity',
    hero_trust2: 'Tamper-proof',
    hero_trust3: 'Instant verification',
    hero_trust4: 'Centralized management',

    // ---------- Audience bar ----------
    solution_adapted: 'A solution tailored to:',
    audience_bar_1: 'Training centres',
    audience_bar_2: 'Schools & universities',
    audience_bar_3: 'Companies',
    audience_bar_4: 'Certification bodies',

    // ---------- Verification ----------
    verify_title_new: 'Verify a certificate in seconds',
    verify_sub_new: 'Confirm the authenticity of a certificate using its reference or QR code.',
    verify_panel_title: 'Verify a certificate',
    verify_panel_sub: 'Enter the reference or upload the PDF file.',
    doc_authentic_title: 'Authentic document',
    doc_row_id: 'Identifier',
    doc_row_emetteur: 'Issuer',
    doc_row_type: 'Type',
    doc_row_date: 'Issue date',
    doc_row_preuve: 'Blockchain proof',

    // ---------- How it works ----------
    how_title_new: 'From issuance to verification, everything is simple',
    how_s1_title: 'Issue your certificates',
    how_s1_text: 'Create professional certificates individually or in bulk.',
    how_s2_title: 'Secure with blockchain',
    how_s2_text: 'A cryptographic fingerprint is recorded on the blockchain to guarantee the document integrity.',
    how_s3_title: 'Verify by QR code',
    how_s3_text: 'Anyone authorized can verify the certificate authenticity via its QR code or unique identifier.',

    // ---------- Dashboard ----------
    dashboard_title: 'All your certification management in one place',
    dashboard_sub: 'A complete and intuitive workspace to create, track and manage your certificates, beneficiaries and credits.',
    dashboard_b1: 'Clear and scalable dashboard',
    dashboard_b2: 'Single or bulk issuance (Excel)',
    dashboard_b3: 'Certificate and status tracking',
    dashboard_b4: 'Team and access rights management',
    dashboard_cta: 'Discover the platform',

    // ---------- Features ----------
    features_title_new: 'Features designed for your needs',
    feat2_emission_t: 'Issue individually and in bulk',
    feat2_emission_d: 'Create one or many certificates in a few clicks, including via an Excel template.',
    feat2_modeles_t: 'Custom templates',
    feat2_modeles_d: 'Design certificate templates matching your organization (logo, colors, mentions).',
    feat2_qr_t: 'Unique QR Code',
    feat2_qr_d: 'Each certificate has a QR Code for fast and secure verification.',
    feat2_empreinte_t: 'SHA-256 fingerprint',
    feat2_empreinte_d: 'A unique cryptographic fingerprint guarantees the document integrity.',
    feat2_revocation_t: 'Traceable revocation',
    feat2_revocation_d: 'Revoke a certificate if needed, with a preserved and verifiable history.',
    feat2_portefeuille_t: 'Beneficiary wallet',
    feat2_portefeuille_d: 'Beneficiaries can view and share their certificates in a dedicated space (coming soon).',

    // ---------- Security ----------
    security_title_new: 'The blockchain proves. Your data stays protected.',
    security_sub_new: 'Only a cryptographic proof and key events are recorded on the blockchain. Personal information and the PDF document remain secured on the platform.',
    sec_doc_title: 'Data and document',
    sec_chain_title: 'Blockchain proof',

    // ---------- Pricing ----------
    pricing2_title: 'A plan for every organization',
    pricing2_lead: 'Choose the plan that fits your needs. Verification is always free.',

    pricing2_free_name: 'Free',
    pricing2_free_desc: 'To discover the platform and issue your first certificates.',
    pricing2_free_f1: 'Limited number of certificates',
    pricing2_free_f2: 'Essential features',
    pricing2_free_f3: 'Public verification (QR / ID)',
    pricing2_free_cta: 'Start for free',

    pricing2_pro_name: 'Professional',
    pricing2_pro_desc: 'For organizations issuing certificates on a regular basis.',
    pricing2_pro_f1: 'Higher certificate volume',
    pricing2_pro_f2: 'Custom templates',
    pricing2_pro_f3: 'Priority support',
    pricing2_pro_f4: 'API integration',
    pricing2_pro_cta: 'Get a quote',

    pricing2_org_name: 'Organization',
    pricing2_org_desc: 'For large institutions, networks and certification bodies.',
    pricing2_org_f1: 'Custom offer',
    pricing2_org_f2: 'High issuance volumes',
    pricing2_org_f3: 'Onboarding and integration',
    pricing2_org_f4: 'Advanced features (API, SSO, etc.)',
    pricing2_org_cta: 'Contact us',

    // ---------- Final CTA ----------
    final_title_new: 'Your next certificate can be verifiable.',
    final_sub_new: 'Join the organizations that trust SangoCertChain to secure and promote their certifications.',

    // ---------- FAQ ----------
    faq_sub: 'Find answers to the most common questions about SangoCertChain.',

    // ======================================================
    // OLD LANDING PAGE (PRESERVED)
    // ======================================================

    hero_title: 'Certificates that no one can forge.',
    problem_title: 'A fake diploma is expensive. A slow verification too.',
    problem_intro: 'Today, a paper or PDF certificate can be copied, modified and forged in minutes. Employers, partners and schools have no simple way to know if it is authentic.',
    problem_b1: 'Your reputation is exposed as soon as a fake circulates under your name.',
    problem_b2: 'Your front office wastes hours answering confirmation requests by email or phone.',
    problem_b3: 'Your former learners have no reliable proof to show, especially internationally.',
    problem_transition: 'There is a simple solution: make every certificate verifiable by anyone, without going through you.',

    how_title: 'Three steps, no complexity',
    how_s1_title_old: 'You issue.',
    how_s1_text_old: 'Enter the beneficiary information, or import an entire CSV file at once. The certificate gets a unique code and a PDF with QR code, ready to send or print.',
    how_s2_title_old: 'We anchor it on the blockchain.',
    how_s2_text_old: 'Certificates are grouped and their digital fingerprint is written on the Polygon blockchain. It can no longer be modified or erased.',
    how_s3_title_old: 'Anyone can verify.',
    how_s3_text_old: 'An employer scans the QR code: the page shows in seconds whether the certificate is authentic, pending, revoked or altered.',
    how_cta: 'Try with my first certificate',

    features_title: 'Everything you need to certify, without a developer',
    features_col_name: 'Feature',
    features_col_desc: 'Description',
    feat_emission_t: 'Single or batch issuance',
    feat_emission_d: 'Create a certificate in 30 seconds, or import hundreds of beneficiaries from an Excel template.',
    feat_pdf_t: 'Professional PDF with QR code',
    feat_pdf_d: 'Each certificate is downloadable, print-ready, in your organization’s colors.',
    feat_verify_t: 'Instant public verification',
    feat_verify_d: 'Your partners verify on their own, without contacting you and without creating an account.',
    feat_revoke_t: 'One-click revocation',
    feat_revoke_d: 'A mistake or a cancellation? Revoke the certificate: the verification page shows it immediately.',
    feat_team_t: 'Teamwork',
    feat_team_d: 'Invite your collaborators with adapted roles: administrator or issuer.',
    feat_api_t: 'API integration',
    feat_api_d: 'Connect SangoCertChain to your website or management software with an API key.',
    feat_history_t: 'History and tracking',
    feat_history_d: 'Find all your certificates, their status and their blockchain proof in a clear dashboard.',
    feat_benefit1_t: 'Protect your reputation',
    feat_benefit1_d: 'A fake is detected immediately.',
    feat_benefit2_t: 'Save time',
    feat_benefit2_d: 'No more email or phone confirmations.',
    feat_benefit3_t: 'Showcase your graduates',
    feat_benefit3_d: 'A proof recognized everywhere, for life.',

    audience_title: 'Built for organizations that issue proofs',
    audience_1: 'Training centres and academies: training attestations, certificates of achievement, certified programs.',
    audience_2: 'Schools and universities: diplomas, transcripts, proof of enrolment.',
    audience_3: 'Companies: work certificates, internship, skill or partnership attestations.',
    audience_4: 'Associations, NGOs and scholarship programs: participation, volunteering or funding attestations.',
    audience_5: 'Event and contest organizers: participation and prize certificates.',
    audience_tagline: 'If you hand out a document that others must be able to trust, SangoCertChain is for you.',

    security_title: 'The blockchain proves. Your data stays protected.',
    security_intro: 'We never write names, emails or documents on the blockchain. Only a digital fingerprint, i.e. a string of characters that cannot be linked to a person, is recorded there.',
    security_chain_title: 'On the blockchain',
    security_db_title: 'With us (secure database)',
    security_chain_1: 'A cryptographic fingerprint of the batch of certificates',
    security_chain_2: 'The registration date and time, unmodifiable',
    security_chain_3: 'No personal data',
    security_db_1: 'Certificate information (name, title, date)',
    security_db_2: 'Your account, your team and your API keys',
    security_db_3: 'The ability to revoke a certificate',
    security_g1_t: 'Tamper-proof',
    security_g1_d: 'Changing a single character of a certificate makes it invalid.',
    security_g2_t: 'Independent from us',
    security_g2_d: 'Anyone can verify using the public proofs, even without our website.',
    security_g3_t: 'Privacy-respecting',
    security_g3_d: 'Personal data outside the blockchain, fingerprint protected by a random code unique to each certificate.',
    security_g4_t: 'Controlled access',
    security_g4_d: 'Team roles, revocable API keys, audit log of sensitive actions.',

    // ---------- Old Pricing ----------
    pricing_title: 'Start for free, scale when you want',
    pricing_lead: 'Pricing: 1 credit = 1 certificate issued. Certificate verification: always free.',
    pricing_col_offer: 'Pack',
    pricing_col_credits: 'Credits',
    pricing_col_price: 'Price',
    pricing_col_unit: 'Per certificate',
    pricing_col_fcfa: '= in FCFA',
    pricing_o1_name: 'Discovery',
    pricing_o1_credits: '10',
    pricing_o1_price: 'Free',
    pricing_o1_unit: '$0',
    pricing_o1_fcfa: 'Offered when opening the account',
    pricing_o2_name: 'Essential',
    pricing_o2_credits: '25',
    pricing_o2_price: '$25',
    pricing_o2_unit: '$1.00',
    pricing_o2_fcfa: '15,000 F',
    pricing_o3_name: 'Standard',
    pricing_o3_credits: '100',
    pricing_o3_price: '$85',
    pricing_o3_unit: '$0.85 (−15%)',
    pricing_o3_fcfa: '51,000 F',
    pricing_o4_name: 'Pro',
    pricing_o4_credits: '500',
    pricing_o4_price: '$350',
    pricing_o4_unit: '$0.70 (−30%)',
    pricing_o4_fcfa: '210,000 F',
    pricing_o5_name: 'Institution',
    pricing_o5_credits: '2,000',
    pricing_o5_price: '$1,100',
    pricing_o5_unit: '$0.55 (−45%)',
    pricing_o5_fcfa: '660,000 F',
    pricing_o6_name: 'Custom',
    pricing_o6_credits: '5,000 and up',
    pricing_o6_price: 'Custom quote',
    pricing_o6_unit: 'from $0.40',
    pricing_o6_fcfa: 'API, white-label, annual contract',
    pricing_note_1: 'Certificate verification: always free',
    pricing_note_2: 'Purchased credits valid for 12 months',
    pricing_note_3: 'Free replacement within 7 days in case of error',
    pricing_note_4: 'Certificate revocation: free',
    pricing_note_5: 'Mobile Money, card or bank transfer',
    pricing_note_6: 'Discovery offer reserved for validated organizations',
    pricing_cta: 'Create my account and issue 10 free certificates',

    final_title: 'Your next certificate can already be tamper-proof.',
    final_text: 'Create your account in 5 minutes, issue your first certificate and test it with your phone.',
    final_btn: 'Create my free account',
    final_advisor: 'Talk to an advisor',

    faq_title: 'Frequently asked questions',
    faq_q1: 'Do I need to know about blockchain to use SangoCertChain?',
    faq_a1: 'No. You fill in a form or import a file. The technology works in the background.',
    faq_q2: 'Do my beneficiaries need to create an account?',
    faq_a2: 'No. They receive a PDF with a QR code. People who verify do not need an account either.',
    faq_q3: 'What happens if I make a mistake on a certificate?',
    faq_a3: 'You revoke it with one click and issue a new one. The verification page of the first one indicates that it is revoked.',
    faq_q4: 'Are my learners’ personal data published?',
    faq_a4: 'No. Only a digital fingerprint with no identifiable link to the person is written on the blockchain.',
    faq_q5: 'Why is my certificate "pending anchoring" right after issuance?',
    faq_a5: 'Certificates are grouped into batches before being written on the blockchain. During this short delay, the certificate is still recognized as authentic by our system.',
    faq_q6: 'Can I integrate SangoCertChain with my website or software?',
    faq_a6: 'Yes, through the API and API keys available in your dashboard.',
    faq_q7: 'Can my organization have its own name and colors?',
    faq_a7: 'Yes, your organization’s name and color appear on your certificates.',

    footer_company: 'SangoCertChain — a service by SANGOTECH SARL, Douala, Cameroon',
    footer_verify: 'Verify a certificate',
    footer_register: 'Create an account',
    footer_login: 'Log in',
    footer_contact: 'Contact',
    footer_legal: 'Legal notice',
    footer_privacy: 'Privacy policy',
    footer_terms: 'Terms of use',
  },
};

// ======================================================
// TYPESCRIPT TYPES
// ======================================================

type Lang = 'fr' | 'en';

export type DictKey = keyof typeof dict.fr;

// ======================================================
// CONTEXT
// ======================================================

const I18nContext = createContext<{
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: DictKey) => string;
  fmtDate: (d: string | Date | null | undefined) => string;
  fmtDateTime: (d: string | Date | null | undefined) => string;
}>({
  lang: 'fr',
  setLang: () => {},
  t: (k) => k,
  fmtDate: () => '—',
  fmtDateTime: () => '—',
});

// ======================================================
// I18N PROVIDER
// ======================================================

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    if (typeof window === 'undefined') return 'fr';
    if (document.getElementById('root')?.getAttribute('data-prerendered') === 'true') return 'fr';

    const savedLang = localStorage.getItem('sct_lang');

    return savedLang === 'en' ? 'en' : 'fr';
  });

  useEffect(() => {
    if (document.getElementById('root')?.getAttribute('data-prerendered') !== 'true') return;
    try {
      setLangState(localStorage.getItem('sct_lang') === 'en' ? 'en' : 'fr');
    } catch {
      setLangState('fr');
    }
  }, []);

  // Change language
  const setLang = (l: Lang) => {
    setLangState(l);

    if (typeof window !== 'undefined') {
      localStorage.setItem('sct_lang', l);
    }
  };

  // Translation function
  const t = (k: DictKey): string => {
    return dict[lang][k] || k;
  };

  // Date formatting
  const fmtDate = (d?: string | Date | null): string => {
    if (!d) return '—';

    const date = new Date(d);

    if (isNaN(date.getTime())) return '—';

    return date.toLocaleDateString(
      lang === 'fr' ? 'fr-FR' : 'en-US',
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }
    );
  };

  // Date and time formatting
  const fmtDateTime = (d?: string | Date | null): string => {
    if (!d) return '—';

    const date = new Date(d);

    if (isNaN(date.getTime())) return '—';

    return date.toLocaleString(
      lang === 'fr' ? 'fr-FR' : 'en-US',
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }
    );
  };

  return (
    <I18nContext.Provider
      value={{
        lang,
        setLang,
        t,
        fmtDate,
        fmtDateTime,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

// ======================================================
// CUSTOM HOOK
// ======================================================

export const useTranslation = () => useContext(I18nContext);
