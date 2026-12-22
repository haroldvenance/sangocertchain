import './legal.css';
import { useTranslation } from '../i18n';

const META = {
  editor: 'SANGOTECH SARL',
  address: 'Akwa-Douala, Cameroun',
  rccm: 'CM-DLA-03-2026-B13-00332',
  niu: 'M032618496749B',
  email: 'contact@sangotech.net',
  phone: '670807955',
  site: 'https://sangocertchain.sangotech.net',
  host: 'Hostinger (Lituanie)',
  updated: '21 novembre 2026',
  version: '1.0',
};

function LangNotice() {
  const { lang } = useTranslation();
  if (lang === 'fr') return null;
  return (
    <div className="legal-notice" role="note">
      Ce document juridique n’existe qu’en français, version qui fait foi.
    </div>
  );
}

/* ============================================================
   Politique de confidentialité
   ============================================================ */
export function PrivacyPage() {
  return (
    <article className="legal">
      <h1>Politique de confidentialité de SangoCertChain</h1>
      <p className="legal-meta">
        Version {META.version} · Dernière mise à jour : {META.updated}
      </p>
      <LangNotice />

      <h2 id="resp">1. Qui est responsable de vos données</h2>
      <p>
        La Plateforme SangoCertChain ({META.site}) est éditée par {META.editor},{' '}
        Douala Cameroun, RCCM n° {META.rccm}, NIU : {META.niu}. Contact pour toute
        question sur les données personnelles :{' '}
        <a href={`mailto:${META.email}`}>{META.email}</a>.
      </p>
      <p>Nos rôles dépendent de la donnée concernée :</p>
      <table>
        <thead>
          <tr>
            <th>Données</th>
            <th>Rôle de SANGOTECH</th>
            <th>Rôle de l’Organisme</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Compte de l’Organisme et de ses utilisateurs (identifiants, rôle, journal de connexion)</td>
            <td>Responsable du traitement</td>
            <td>Fournit les données de ses utilisateurs</td>
          </tr>
          <tr>
            <td>Certificats et bénéficiaires (nom, intitulé, dates, e-mail éventuel)</td>
            <td>Sous-traitant : nous agissons sur instruction de l’Organisme</td>
            <td>Responsable du traitement : il choisit qui reçoit un certificat et pourquoi</td>
          </tr>
          <tr>
            <td>Journaux de sécurité et de fonctionnement</td>
            <td>Responsable du traitement</td>
            <td>—</td>
          </tr>
        </tbody>
      </table>
      <p>
        Si vous êtes bénéficiaire d’un certificat, l’organisme qui vous l’a délivré
        est votre premier interlocuteur pour exercer vos droits (voir section 7).
      </p>

      <h2 id="data">2. Les données que nous traitons</h2>
      <ul>
        <li>
          <strong>Organisme et utilisateurs :</strong> nom de l’Organisme, type, ville,
          pièces justificatives de validation (par exemple les statuts), nom et prénom,
          adresse e-mail, rôle, mot de passe (conservé sous forme chiffrée), paramètres
          de double authentification, date de dernière connexion.
        </li>
        <li>
          <strong>Certificats et bénéficiaires :</strong> nom du bénéficiaire, intitulé
          et description du certificat, dates de début, de fin et d’émission, signataire
          et fonction, mention éventuelle, code unique du certificat, état (valide, en
          attente, révoqué) et, selon les options de l’Organisme, adresse e-mail du
          bénéficiaire.
        </li>
        <li>
          <strong>Facturation :</strong> solde et mouvements de crédits, formule choisie.
        </li>
        <li>
          <strong>Données techniques :</strong> adresse IP, type de navigateur, dates
          et actions (journal d’activité), nombre de vérifications d’un certificat.
        </li>
      </ul>
      <p>
        Nous ne demandons pas de données sensibles (santé, opinions, origine, etc.) et
        nous demandons aux Organismes de ne pas en saisir.
      </p>

      <h2 id="why">3. Pourquoi nous les utilisons</h2>
      <table>
        <thead>
          <tr>
            <th>Finalité</th>
            <th>Base juridique</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Créer et gérer le compte, valider l’Organisme</td>
            <td>Exécution du contrat ; vérification d’identité de nos clients</td>
          </tr>
          <tr>
            <td>Émettre, conserver, révoquer et faire vérifier les certificats</td>
            <td>
              Exécution du contrat avec l’Organisme ; intérêt légitime de protéger les
              bénéficiaires contre les faux
            </td>
          </tr>
          <tr>
            <td>Facturer, gérer les crédits</td>
            <td>Exécution du contrat ; obligations comptables</td>
          </tr>
          <tr>
            <td>Sécuriser la plateforme, détecter les abus et les pannes, envoyer des alertes</td>
            <td>Intérêt légitime ; obligation de sécurité</td>
          </tr>
          <tr>
            <td>Support et communication de service</td>
            <td>Exécution du contrat</td>
          </tr>
          <tr>
            <td>Informations sur nos offres (si vous les acceptez)</td>
            <td>Consentement, retirable à tout moment</td>
          </tr>
        </tbody>
      </table>
      <p>
        Nous ne vendons pas vos données et ne les utilisons pas pour de la publicité
        ciblée.
      </p>

      <h2 id="blockchain">4. Blockchain et vérification publique</h2>
      <p>
        <strong>Ce qui est inscrit sur la blockchain :</strong> uniquement l’empreinte
        numérique d’un lot de certificats (une suite de caractères calculée à partir
        des données du certificat et d’un code aléatoire propre à chacun). Aucun nom,
        e-mail ou document lisible n’y figure.
      </p>
      <p>
        <strong>Conséquence :</strong> une inscription blockchain est publique et ne
        peut pas être effacée. Si une personne obtient la suppression de ses données
        chez nous, l’empreinte restante ne permet plus de retrouver son identité ni son
        certificat. Nous la considérons donc, dans ces conditions, comme ne révélant
        aucune donnée personnelle.
      </p>
      <p>
        <strong>Page publique de vérification :</strong> toute personne disposant du
        code ou du QR code voit l’organisme émetteur, le type et l’intitulé du
        certificat, sa date d’émission, son état et la preuve blockchain. Le nom du
        bénéficiaire n’est affiché que si l’organisme a activé cette option ; elle est
        désactivée par défaut. Nous comptons les vérifications pour l’organisme
        (nombre, date) sans identifier le vérificateur.
      </p>

      <h2 id="recipients">5. Qui reçoit vos données, où elles sont hébergées</h2>
      <ul>
        <li>
          L’organisme émetteur accède aux données de ses propres certificats et
          utilisateurs, jamais à celles d’un autre organisme.
        </li>
        <li>
          Notre personnel habilité (administration de la plateforme, support) accède
          aux données dans la limite de ses missions ; les actions sensibles sont
          journalisées.
        </li>
        <li>
          Nos prestataires techniques : hébergement du serveur et de la base de données
          ({META.host}), envoi d’e-mails (Gmail), réseau blockchain Polygon et
          fournisseur d’accès à ce réseau. Ils n’agissent que sur nos instructions.
        </li>
        <li>Les autorités, uniquement lorsque la loi l’impose.</li>
      </ul>
      <p>
        <strong>Transferts hors du Cameroun :</strong> si notre hébergeur ou un
        prestataire est situé à l’étranger, nous appliquons les garanties exigées par
        la loi camerounaise n° 2024/017 du 23 décembre 2024, notamment l’autorisation
        préalable de l’Autorité de protection des données à caractère personnel
        lorsqu’elle est requise.
      </p>

      <h2 id="retention">6. Combien de temps nous conservons les données</h2>
      <table>
        <thead>
          <tr>
            <th>Données</th>
            <th>Durée</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Compte et utilisateurs</td>
            <td>Durée du contrat, puis 12 mois avant suppression, sauf obligation légale</td>
          </tr>
          <tr>
            <td>Certificats et bénéficiaires</td>
            <td>Tant que l’organisme les conserve, puis 5 mois, ou suppression sur demande de l’organisme</td>
          </tr>
          <tr>
            <td>Facturation et pièces comptables</td>
            <td>10 ans</td>
          </tr>
          <tr>
            <td>Journaux de sécurité et d’activité</td>
            <td>12 mois</td>
          </tr>
          <tr>
            <td>Pièces justificatives de validation</td>
            <td>Durée de la relation commerciale + 12 mois</td>
          </tr>
          <tr>
            <td>Sauvegardes</td>
            <td>30 jours après la suppression en base</td>
          </tr>
        </tbody>
      </table>
      <p>
        Les inscriptions déjà faites sur la blockchain ne peuvent pas être supprimées
        (voir section 4).
      </p>

      <h2 id="rights">7. Vos droits</h2>
      <p>
        Vous pouvez demander à tout moment : l’accès à vos données, leur rectification,
        leur suppression, la limitation du traitement, ou vous opposer à un traitement
        pour des raisons liées à votre situation ; et, lorsque la loi le prévoit, la
        portabilité de vos données. Si le traitement repose sur votre consentement,
        vous pouvez le retirer sans effet rétroactif.
      </p>
      <ul>
        <li>
          <strong>Compte d’un organisme ou d’un utilisateur :</strong> écrivez à{' '}
          <a href={`mailto:${META.email}`}>{META.email}</a>. Nous répondons sous 10 jours.
        </li>
        <li>
          <strong>Bénéficiaire d’un certificat :</strong> adressez-vous d’abord à
          l’organisme qui vous l’a délivré, responsable de vos données. Vous pouvez
          aussi nous écrire : nous transmettons la demande à l’organisme et l’aidons à
          y répondre.
        </li>
        <li>
          Pour votre sécurité, nous pouvons demander un justificatif d’identité avant
          d’agir sur une demande.
        </li>
        <li>
          Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir
          l’Autorité de protection des données à caractère personnel du Cameroun.
        </li>
      </ul>

      <h2 id="security">8. Sécurité</h2>
      <p>
        Nous protégeons les données par : chiffrement des connexions (HTTPS), mots de
        passe conservés sous forme chiffrée, double authentification, rôles et
        cloisonnement entre organismes, journal d’activité, surveillance et alertes,
        sauvegardes, limitation du nombre de tentatives. Aucune méthode n’est
        infaillible. En cas de violation de données présentant un risque pour les
        personnes, nous prévenons l’organisme concerné sans délai, et l’Autorité ainsi
        que les personnes lorsque la loi l’exige.
      </p>

      <h2 id="cookies">9. Cookies et stockage local</h2>
      <p>
        La Plateforme utilise uniquement ce qui est nécessaire à son fonctionnement :
        session de connexion, préférence de langue et de thème. Vous pouvez effacer ces
        données dans votre navigateur ; la connexion sera alors perdue.
      </p>

      <h2 id="minors">10. Mineurs</h2>
      <p>
        La Plateforme s’adresse à des organismes. Les certificats peuvent concerner des
        élèves ou des étudiants mineurs : l’organisme doit alors s’assurer de
        l’autorisation de leurs représentants légaux lorsque la loi l’exige et protéger
        leur identité (l’affichage du nom sur la page publique est à déconseiller).
      </p>

      <h2 id="changes">11. Modifications et contact</h2>
      <p>
        Nous pouvons mettre à jour cette politique ; la date de dernière mise à jour
        figure en bas de page et les organismes sont prévenus des changements
        importants.
      </p>
      <p>
        {META.editor}, Douala,{' '}
        <a href={`mailto:${META.email}`}>{META.email}</a>, tel/whatsapp : {META.phone}.
      </p>
      <p className="legal-updated">
        Dernière mise à jour : {META.updated}. Version {META.version}.
      </p>
    </article>
  );
}

/* ============================================================
   Conditions générales d'utilisation
   ============================================================ */
export function TermsPage() {
  return (
    <article className="legal">
      <h1>Conditions générales d’utilisation de SangoCertChain</h1>
      <p className="legal-meta">
        Version {META.version} · Dernière mise à jour : {META.updated}
      </p>
      <LangNotice />

      <h2 id="part1">Partie 1 — Le service et votre compte</h2>

      <h3 id="art1">Article 1 — Objet et éditeur</h3>
      <p>
        Les présentes conditions règlent l’utilisation de la plateforme SangoCertChain,
        accessible à l’adresse {META.site}, éditée par {META.editor}, société de droit
        camerounais dont le siège est à {META.address}, RCCM n° {META.rccm}, NIU :{' '}
        {META.niu}, représentée par son Directeur Général, ci-après « SANGOTECH ».
      </p>

      <h3 id="art2">Article 2 — Définitions</h3>
      <ul>
        <li><strong>Plateforme :</strong> le service SangoCertChain, ses interfaces web et son API.</li>
        <li>
          <strong>Organisme :</strong> l’entreprise, l’école, le centre de formation,
          l’association ou l’institution qui ouvre un compte pour émettre des certificats.
        </li>
        <li>
          <strong>Utilisateur :</strong> toute personne autorisée par l’Organisme à se
          connecter (administrateur, émetteur, approbateur ou autre rôle proposé par la
          Plateforme).
        </li>
        <li><strong>Bénéficiaire :</strong> la personne à qui un certificat est délivré.</li>
        <li>
          <strong>Certificat :</strong> toute attestation, tout certificat ou diplôme
          émis par un Organisme via la Plateforme, avec son code unique et son QR code.
        </li>
        <li>
          <strong>Preuve blockchain :</strong> l’inscription, sur la blockchain Polygon,
          de l’empreinte numérique d’un lot de Certificats.
        </li>
        <li><strong>Crédit :</strong> unité de compte consommée lors de l’émission d’un Certificat.</li>
        <li>
          <strong>Vérificateur :</strong> toute personne qui consulte la page publique
          de vérification d’un Certificat.
        </li>
      </ul>

      <h3 id="art3">Article 3 — Acceptation</h3>
      <p>
        L’Organisme accepte les présentes conditions en cochant la case prévue lors de
        l’inscription, puis en utilisant la Plateforme. La personne qui crée le compte
        déclare avoir le pouvoir d’engager l’Organisme. La Plateforme est réservée à un
        usage professionnel et institutionnel ; elle n’est pas destinée aux particuliers
        ni aux mineurs agissant en leur nom propre.
      </p>

      <h3 id="art4">Article 4 — Description du service</h3>
      <p>
        La Plateforme permet à un Organisme de : créer des Certificats unitairement ou
        par import CSV, générer leur PDF avec QR code, les faire inscrire par lots sur
        la blockchain, les révoquer ou les remplacer, gérer ses bénéficiaires et son
        équipe, et consulter son historique. Toute personne peut vérifier un Certificat
        gratuitement, sans compte, sur la page publique de vérification.
      </p>
      <p>
        SANGOTECH peut faire évoluer les fonctionnalités, notamment pour des raisons
        techniques, de sécurité ou légales.
      </p>

      <h3 id="art5">Article 5 — Compte et validation de l’Organisme</h3>
      <ol>
        <li>
          L’inscription exige des informations exactes et à jour (nom de l’Organisme,
          type, ville, contact) et, pour la validation, des pièces justificatives, par
          exemple les statuts ou un document d’immatriculation.
        </li>
        <li>
          Le compte est activé après validation par SANGOTECH. SANGOTECH peut refuser
          ou retarder une validation, notamment en cas de documents insuffisants,
          incohérents ou suspects, sans que ce refus ouvre droit à indemnité.
        </li>
        <li>
          L’Organisme informe SANGOTECH sans délai de tout changement important (raison
          sociale, représentant, perte d’agrément).
        </li>
      </ol>

      <h3 id="art6">Article 6 — Utilisateurs, rôles et sécurité des accès</h3>
      <ol>
        <li>
          L’administrateur de l’Organisme invite les Utilisateurs et leur attribue un
          rôle. Il reste responsable des droits qu’il accorde et retire sans délai les
          accès des personnes qui quittent l’Organisme.
        </li>
        <li>
          Chaque Utilisateur garde ses identifiants confidentiels et active la double
          authentification lorsqu’elle est proposée. Tout acte accompli avec ses
          identifiants est réputé accompli par l’Organisme.
        </li>
        <li>
          Les clés d’API sont strictement personnelles à l’Organisme ; en cas de perte
          ou de fuite, il les révoque aussitôt et prévient SANGOTECH.
        </li>
      </ol>

      <h2 id="part2">Partie 2 — Crédits, émission et preuve blockchain</h2>

      <h3 id="art7">Article 7 — Crédits et tarifs</h3>
      <ol>
        <li>
          L’émission d’un Certificat consomme 1 crédit. Le solde et l’historique des
          mouvements sont visibles dans la page « Crédits et facturation ».
        </li>
        <li>
          Les formules, quotas et prix en vigueur sont communiqués sur le site et/ou par
          devis en FCFA ou USD TTC. Les crédits d’une formule pilote ou promotionnelle
          sont fournis à titre gracieux, pour la durée et le volume indiqués.
        </li>
        <li>
          Tant que le paiement en ligne n’est pas activé, la recharge se fait sur
          demande auprès de SANGOTECH.
        </li>
        <li>Les crédits achetés sont valables à l’utilisation et non remboursables.</li>
      </ol>

      <h3 id="art8">Article 8 — Émission des Certificats</h3>
      <ol>
        <li>
          L’émission est définitive : le contenu d’un Certificat émis ne peut plus être
          modifié, il peut seulement être révoqué ou remplacé.
        </li>
        <li>
          L’Organisme vérifie l’exactitude des informations avant d’émettre ; l’aperçu
          PDF et, le cas échéant, la validation par un approbateur servent à cela.
        </li>
        <li>
          Pour les imports CSV, l’Organisme contrôle le résultat de l’analyse avant de
          confirmer ; seules les lignes confirmées sont émises.
        </li>
        <li>
          Un Certificat émis reçoit un code unique. Il est reconnu authentique par la
          Plateforme dès son émission, puis reçoit sa preuve blockchain après un délai
          de traitement qui peut aller de quelques minutes à 1 h grand max.
        </li>
      </ol>

      <h3 id="art9">Article 9 — Révocation et remplacement</h3>
      <p>
        L’Organisme peut révoquer un Certificat (erreur, annulation, fraude, retrait de
        qualification) en indiquant un motif ; la page de vérification affiche alors le
        statut « révoqué ». La révocation est enregistrée sur la Plateforme et non sur
        la blockchain. Elle est irréversible. Un Certificat rectifié est émis sous un
        nouveau code.
      </p>

      <h3 id="art10">Article 10 — Blockchain : ce qu’elle prouve et ce qu’elle ne prouve pas</h3>
      <ol>
        <li>
          SANGOTECH inscrit sur la blockchain Polygon l’empreinte numérique d’un lot de
          Certificats. Aucune donnée personnelle lisible n’y figure.
        </li>
        <li>
          L’inscription est publique, permanente et ne peut ni être modifiée ni effacée
          par SANGOTECH ni par l’Organisme.
        </li>
        <li>
          La Preuve blockchain atteste qu’un Certificat portant ce contenu a été
          enregistré par un compte de la Plateforme à une date donnée et qu’il n’a pas
          été modifié depuis. Elle n’atteste pas la réalité de la formation ou du
          diplôme, l’agrément de l’Organisme, ni l’identité du porteur du document.
        </li>
        <li>
          SANGOTECH ne contrôle pas le réseau Polygon et ne répond pas de ses
          interruptions, de ses frais ni de ses évolutions. En cas d’indisponibilité,
          l’inscription est retardée puis reprise automatiquement.
        </li>
      </ol>

      <h3 id="art11">Article 11 — Vérification publique</h3>
      <p>
        Toute personne peut vérifier un Certificat par son code ou son QR code. La page
        affiche : le code, l’Organisme émetteur, le type et l’intitulé, la date
        d’émission, l’état du Certificat et les éléments de la preuve blockchain. Le nom
        du bénéficiaire n’apparaît que si l’Organisme a activé cette option dans ses
        paramètres, après avoir informé les bénéficiaires. Le Vérificateur s’interdit de
        collecter ces informations en masse.
      </p>

      <h3 id="art12">Article 12 — Obligations de l’Organisme</h3>
      <p>
        L’Organisme garantit : (a) qu’il a le droit d’émettre les Certificats qu’il crée
        et d’utiliser son nom, son logo et sa signature ; (b) que les informations
        saisies sont exactes ; (c) qu’il a une base légale pour traiter les données des
        bénéficiaires et qu’il les a informés, notamment de l’existence de la
        vérification publique et de l’inscription blockchain ; (d) qu’il répond aux
        demandes de ses bénéficiaires sur leurs données ; (e) qu’il respecte les lois
        applicables à son activité, y compris les règles d’agrément de formation. Les
        conditions de traitement des données sont précisées dans la Politique de
        confidentialité et, si vous le souhaitez, dans un accord de sous-traitance.
      </p>

      <h3 id="art13">Article 13 — Usages interdits</h3>
      <p>
        Il est interdit d’utiliser la Plateforme pour : émettre un faux certificat ou un
        certificat pour une formation qui n’a pas eu lieu ; usurper l’identité d’un
        organisme ; saisir des données sensibles ou des données de personnes sans base
        légale ; tenter d’accéder aux données d’un autre Organisme ; deviner des codes
        par essais automatiques ; contourner les quotas, les limites techniques ou la
        sécurité ; surcharger le service ; revendre l’accès sans accord écrit de
        SANGOTECH ; porter atteinte à la loi ou aux droits de tiers.
      </p>

      <h2 id="part3">Partie 3 — Responsabilités et dispositions finales</h2>

      <h3 id="art14">Article 14 — Responsabilité</h3>
      <ol>
        <li>
          SANGOTECH met en œuvre les moyens raisonnables pour assurer un service sûr et
          fiable ; elle est tenue d’une obligation de moyens.
        </li>
        <li>
          SANGOTECH n’est pas responsable du contenu des Certificats, de leur exactitude,
          ni de l’usage qu’en font les Organismes, les Bénéficiaires ou les Vérificateurs.
        </li>
        <li>
          SANGOTECH n’est pas responsable des dommages indirects (perte de client, de
          réputation, d’opportunité) ni des conséquences d’une interruption du réseau
          blockchain, d’un fournisseur tiers ou d’un cas de force majeure.
        </li>
        <li>
          Dans la mesure permise par la loi, la responsabilité totale de SANGOTECH
          envers un Organisme est limitée aux sommes que celui-ci a payées au cours des
          5 mois précédant le fait générateur. Cette limite ne s’applique pas en cas de
          faute lourde ou intentionnelle.
        </li>
        <li>
          L’Organisme garantit SANGOTECH contre toute réclamation d’un tiers liée aux
          Certificats qu’il émet ou à un manquement à l’article 12 ou 13.
        </li>
      </ol>

      <h3 id="art15">Article 15 — Disponibilité et maintenance</h3>
      <p>
        La Plateforme est accessible en continu, sauf maintenance ou incident. SANGOTECH
        s’efforce de prévenir à l’avance des opérations planifiées. Objectif de
        disponibilité : 90 % par mois, sans engagement ferme. SANGOTECH sauvegarde ses
        données régulièrement.
      </p>

      <h3 id="art16">Article 16 — Propriété intellectuelle</h3>
      <p>
        La Plateforme, ses logiciels, son interface, sa marque et sa documentation
        restent la propriété de SANGOTECH. L’Organisme reçoit un droit d’usage personnel,
        non exclusif et non transférable pendant la durée de son compte. L’Organisme
        reste propriétaire de ses données, de ses marques et de ses contenus, et accorde
        à SANGOTECH le droit de les traiter pour fournir le service, notamment de les
        afficher sur les Certificats et sur la page de vérification.
      </p>

      <h3 id="art17">Article 17 — Suspension et résiliation</h3>
      <ol>
        <li>L’Organisme peut clôturer son compte à tout moment, sur demande écrite.</li>
        <li>
          SANGOTECH peut suspendre ou fermer un compte, immédiatement en cas de fraude,
          de manquement grave ou de risque pour la sécurité, et après mise en demeure
          restant sans effet 15 jours dans les autres cas.
        </li>
        <li>
          Après clôture, l’Organisme peut récupérer ses données pendant 30 jours. Les
          Certificats déjà émis restent vérifiables, sauf obligation légale contraire ;
          les inscriptions déjà faites sur la blockchain subsistent par nature.
        </li>
        <li>
          Les crédits non utilisés ne sont pas remboursés en cas de fermeture pour
          manquement de l’Organisme.
        </li>
      </ol>

      <h3 id="art18">Article 18 — Modification des conditions</h3>
      <p>
        SANGOTECH peut modifier ces conditions. Les Organismes sont prévenus par e-mail
        ou par message dans la Plateforme au moins 10 jours avant l’entrée en vigueur.
        L’usage de la Plateforme après cette date vaut acceptation ; à défaut,
        l’Organisme peut clôturer son compte.
      </p>

      <h3 id="art19">Article 19 — Droit applicable et litiges</h3>
      <p>
        Les présentes conditions sont soumises au droit camerounais. Les parties
        cherchent d’abord une solution amiable. À défaut, les tribunaux de Douala sont
        compétents. Option : médiation ou arbitrage préalable.
      </p>

      <h3 id="art20">Article 20 — Dispositions diverses et contact</h3>
      <p>
        Si une clause est déclarée nulle, les autres restent valables. Le fait de ne pas
        appliquer une clause n’est pas une renonciation. Les présentes sont rédigées en
        français, qui fait foi. Contact : {META.editor}, Douala,{' '}
        <a href={`mailto:${META.email}`}>{META.email}</a>, tel/whatsapp : {META.phone}.
      </p>
      <p className="legal-updated">
        Dernière mise à jour : {META.updated}. Version {META.version}.
      </p>
    </article>
  );
}

/* ============================================================
   Mentions légales
   ============================================================ */
export function LegalNoticePage() {
  return (
    <article className="legal">
      <h1>Mentions légales</h1>
      <p className="legal-meta">
        Version {META.version} · Dernière mise à jour : {META.updated}
      </p>
      <LangNotice />

      <h2>Éditeur du site</h2>
      <p>
        <strong>{META.editor}</strong>
        <br />
        Société de droit camerounais
        <br />
        Siège social : {META.address}
        <br />
        RCCM : {META.rccm}
        <br />
        NIU : {META.niu}
        <br />
        Représentée par son Directeur Général
      </p>
      <p>
        Contact : <a href={`mailto:${META.email}`}>{META.email}</a> · tél/WhatsApp :{' '}
        {META.phone}
      </p>
      <p>
        Site : <a href={META.site}>{META.site}</a>
      </p>

      <h2>Directeur de la publication</h2>
      <p>Le Directeur Général de {META.editor}.</p>

      <h2>Hébergement</h2>
      <p>
        Le serveur et la base de données de la Plateforme sont hébergés par{' '}
        {META.host}. Les inscriptions de preuve sont opérées sur le réseau blockchain
        public Polygon.
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>
        La Plateforme, ses logiciels, son interface, sa marque et sa documentation
        restent la propriété exclusive de {META.editor}. Toute reproduction ou
        représentation, totale ou partielle, sans autorisation écrite préalable est
        interdite.
      </p>

      <h2>Documents contractuels</h2>
      <ul>
        <li>
          <a href="/confidentialite">Politique de confidentialité</a>
        </li>
        <li>
          <a href="/conditions">Conditions générales d’utilisation</a>
        </li>
      </ul>

      <p className="legal-updated">
        Dernière mise à jour : {META.updated}. Version {META.version}.
      </p>
    </article>
  );
}