// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title SangoCertChain — registre d'ancrage de certificats
/// @notice Ne stocke que des empreintes. Aucune donnée personnelle.
/// @dev Contrat immuable (pas de proxy). Évolution = nouveau déploiement + migration manuelle.
contract CertificateRegistry {
    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------
    enum Status { None, Active, Revoked }

    struct Record {
        bytes32 documentHash;
        bytes32 manifestHash;
        uint64 anchoredAt;
        uint64 revokedAt;
        bytes32 reasonHash;
        Status status;
    }

    // ---------------------------------------------------------------------
    // État
    // ---------------------------------------------------------------------
    /// @notice Version du contrat (sémantique SemVer).
    string public constant VERSION = "1.1.0";

    /// @notice Limite du batch (Q4). Ajustable selon le coût en gas observé.
    uint256 public constant BATCH_MAX = 50;

    address public admin;
    address public pendingAdmin;
    bool public paused;

    mapping(address => bool) public issuers;
    mapping(address => bool) public revokers;
    mapping(bytes32 => Record) private records;

    // ---------------------------------------------------------------------
    // Événements
    // ---------------------------------------------------------------------
    event Deployed(address indexed admin, string version);
    event CertificateAnchored(bytes32 indexed certIdHash, bytes32 documentHash, bytes32 manifestHash, uint64 timestamp);
    event CertificateRevoked(bytes32 indexed certIdHash, bytes32 reasonHash, uint64 timestamp);
    event IssuerSet(address indexed account, bool allowed);
    event RevokerSet(address indexed account, bool allowed);
    event AdminTransferStarted(address indexed current, address indexed proposed);
    event AdminTransferCancelled(address indexed current, address indexed previous);
    event AdminTransferred(address indexed previous, address indexed current);
    event Paused(address indexed by);
    event Unpaused(address indexed by);

    // ---------------------------------------------------------------------
    // Erreurs (custom errors, gas-efficient)
    // ---------------------------------------------------------------------
    error NotAdmin();
    error NotIssuer();
    error NotRevoker();
    error AlreadyAnchored();
    error NotActive();
    error ZeroValue();
    error EnforcedPause();
    error AlreadyPaused();
    error NotPaused();
    error BatchTooLarge();
    error ArrayLengthMismatch();

    // ---------------------------------------------------------------------
    // Modificateurs
    // ---------------------------------------------------------------------
    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }
    modifier whenNotPaused() {
        if (paused) revert EnforcedPause();
        _;
    }

    // ---------------------------------------------------------------------
    // Construction
    // ---------------------------------------------------------------------
    constructor(address initialAdmin) {
        admin = initialAdmin == address(0) ? msg.sender : initialAdmin;
        issuers[admin] = true;
        revokers[admin] = true;
        emit AdminTransferred(address(0), admin);
        emit Deployed(admin, VERSION);
    }

    // ---------------------------------------------------------------------
    // Pause (Q2) — protection d'urgence des écritures
    // ---------------------------------------------------------------------
    /// @notice Met le contrat en pause. Seul l'admin peut l'appeler.
    /// @dev En pause, `anchorCertificate`, `anchorCertificateBatch` et
    ///      `revokeCertificate` revertent avec `EnforcedPause`. Les fonctions
    ///      de lecture et d'administration restent actives.
    function pause() external onlyAdmin {
        if (paused) revert AlreadyPaused();
        paused = true;
        emit Paused(msg.sender);
    }

    /// @notice Lève la pause. Seul l'admin peut l'appeler.
    function unpause() external onlyAdmin {
        if (!paused) revert NotPaused();
        paused = false;
        emit Unpaused(msg.sender);
    }

    // ---------------------------------------------------------------------
    // Rôles — events systématiques, y compris au retrait
    // ---------------------------------------------------------------------
    function setIssuer(address a, bool allowed) external onlyAdmin {
        issuers[a] = allowed;
        emit IssuerSet(a, allowed);
    }

    function setRevoker(address a, bool allowed) external onlyAdmin {
        revokers[a] = allowed;
        emit RevokerSet(a, allowed);
    }

    // ---------------------------------------------------------------------
    // Admin — transfert en 2 temps (protège d'une mauvaise adresse)
    // ---------------------------------------------------------------------
    function transferAdmin(address proposed) external onlyAdmin {
        pendingAdmin = proposed;
        emit AdminTransferStarted(admin, proposed);
    }

    function acceptAdmin() external {
        if (msg.sender != pendingAdmin) revert NotAdmin();
        address previous = admin;
        admin = msg.sender;
        pendingAdmin = address(0);
        emit AdminTransferred(previous, msg.sender);
    }

    /// @notice Annule un transfert d'admin en cours. Utile si l'adresse
    ///         proposée est incorrecte. Seul l'admin courant peut l'appeler.
    function cancelAdminTransfer() external onlyAdmin {
        address previous = pendingAdmin;
        pendingAdmin = address(0);
        emit AdminTransferCancelled(admin, previous);
    }

    // ---------------------------------------------------------------------
    // Ancrage unitaire (Q2 : whenNotPaused)
    // ---------------------------------------------------------------------
    /// @notice Ancre un certificat. Le hash d'identifiant, le hash du document
    ///         et le hash du manifeste ne doivent pas être nuls.
    /// @dev Ne peut être appelé que par un compte `issuers[msg.sender] == true`.
    ///      Revert `AlreadyAnchored` si le certificat existe déjà (aucun état
    ///      intermédiaire : si l'ancrage a réussi, l'événement est émis).
    function anchorCertificate(
        bytes32 certIdHash,
        bytes32 documentHash,
        bytes32 manifestHash
    ) external whenNotPaused {
        if (!issuers[msg.sender]) revert NotIssuer();
        _anchor(certIdHash, documentHash, manifestHash, uint64(block.timestamp));
    }

    // ---------------------------------------------------------------------
    // Ancrage en lot (Q4) — atomique, max BATCH_MAX
    // ---------------------------------------------------------------------
    /// @notice Ancre plusieurs certificats en une seule transaction.
    /// @dev Atomique : si une entrée est invalide (déjà ancrée, hash nul,
    ///      tableaux de tailles différentes), toute la transaction revert.
    ///      Côté backend, pré-filtrer les entrées déjà ancrées (via
    ///      `getCertificateStatus`) pour que le retry reste idempotent.
    function anchorCertificateBatch(
        bytes32[] calldata certIdHashes,
        bytes32[] calldata documentHashes,
        bytes32[] calldata manifestHashes
    ) external whenNotPaused {
        if (!issuers[msg.sender]) revert NotIssuer();
        uint256 n = certIdHashes.length;
        if (n > BATCH_MAX) revert BatchTooLarge();
        if (n != documentHashes.length || n != manifestHashes.length) revert ArrayLengthMismatch();
        uint64 ts = uint64(block.timestamp);
        for (uint256 i = 0; i < n; i++) {
            _anchor(certIdHashes[i], documentHashes[i], manifestHashes[i], ts);
        }
    }

    /// @dev Logique interne d'ancrage, partagée entre unitaire et batch.
    ///      Conserve la sémantique originale : `anchoredAt` = timestamp courant.
    function _anchor(bytes32 certIdHash, bytes32 documentHash, bytes32 manifestHash, uint64 ts) internal {
        if (certIdHash == 0 || documentHash == 0 || manifestHash == 0) revert ZeroValue();
        Record storage r = records[certIdHash];
        if (r.status != Status.None) revert AlreadyAnchored();
        r.documentHash = documentHash;
        r.manifestHash = manifestHash;
        r.anchoredAt = ts;
        r.status = Status.Active;
        emit CertificateAnchored(certIdHash, documentHash, manifestHash, ts);
    }

    // ---------------------------------------------------------------------
    // Révocation (Q2 : whenNotPaused, Q3 : admin peut révoquer)
    // ---------------------------------------------------------------------
    /// @notice Révoque un certificat actif. Aucun moyen de revenir à Active.
    /// @dev Autorisé pour un `revoker` **ou** l'admin. Filet de sécurité si
    ///      tous les revokers perdent leurs clés (Q3).
    function revokeCertificate(bytes32 certIdHash, bytes32 reasonHash) external whenNotPaused {
        if (!revokers[msg.sender] && msg.sender != admin) revert NotRevoker();
        Record storage r = records[certIdHash];
        if (r.status != Status.Active) revert NotActive();
        r.status = Status.Revoked;
        r.revokedAt = uint64(block.timestamp);
        r.reasonHash = reasonHash;
        emit CertificateRevoked(certIdHash, reasonHash, uint64(block.timestamp));
    }

    // ---------------------------------------------------------------------
    // Lecture — compat (Q6 A) + détaillée (Q6 B)
    // ---------------------------------------------------------------------
    /// @notice Vue compatible avec le backend actuel (Phases 1 à 5).
    /// @return anchored  true si le certificat existe (actif ou révoqué)
    /// @return hashMatches true si le hash fourni correspond
    /// @return revoked    true si le certificat est révoqué
    function verifyCertificate(
        bytes32 certIdHash,
        bytes32 documentHash
    ) external view returns (bool anchored, bool hashMatches, bool revoked) {
        Record storage r = records[certIdHash];
        anchored = r.status != Status.None;
        hashMatches = anchored && r.documentHash == documentHash;
        revoked = r.status == Status.Revoked;
    }

    /// @notice Vue détaillée pour les vérificateurs externes (Q6 B).
    function verifyCertificateDetailed(bytes32 certIdHash) external view returns (
        Status status,
        bytes32 documentHash,
        bytes32 manifestHash,
        uint64 anchoredAt,
        uint64 revokedAt,
        bytes32 reasonHash
    ) {
        Record storage r = records[certIdHash];
        return (r.status, r.documentHash, r.manifestHash, r.anchoredAt, r.revokedAt, r.reasonHash);
    }

    function getCertificate(bytes32 certIdHash) external view returns (Record memory) {
        return records[certIdHash];
    }

    function getCertificateStatus(bytes32 certIdHash) external view returns (Status) {
        return records[certIdHash].status;
    }
}