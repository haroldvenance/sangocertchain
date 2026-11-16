export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) { super(message); }
  get safeToExpose(): boolean { return this.status < 500; }
}

/** Erreur de tâche définitive : ne sera pas retentée par le worker. */
export class PermanentJobError extends Error {
  readonly permanent = true as const;
  constructor(public code: string, message: string) { super(message); }
}

export const E = {
  invalidCreds: () => new AppError(401, 'AUTH_INVALID_CREDENTIALS', 'Identifiants invalides.'),
  unauth: () => new AppError(401, 'AUTH_SESSION_EXPIRED', 'Session expirée ou absente.'),
  forbidden: (m = 'Permission insuffisante.') => new AppError(403, 'AUTH_FORBIDDEN', m),
  mfaSetup: () => new AppError(403, 'MFA_SETUP_REQUIRED', 'Activez l’authentification à deux facteurs pour continuer.'),
  mfaCodeInvalid: () => new AppError(400, 'MFA_INVALID_CODE', 'Code invalide.'),
  mfaCodeReplayed: () => new AppError(400, 'MFA_CODE_REPLAYED', 'Ce code a déjà été utilisé. Attendez le suivant.'),
  csrfRejected: (why = 'Requête refusée (CSRF).') => new AppError(403, 'CSRF_REJECTED', why),
  orgNotValidated: () => new AppError(403, 'ORG_NOT_VALIDATED', 'Votre organisme n’a pas encore été validé.'),
  orgSuspended: () => new AppError(403, 'ORG_SUSPENDED', 'Votre organisme est suspendu.'),
  certNotFound: () => new AppError(404, 'CERT_NOT_FOUND', 'Certificat introuvable.'),
  notFound: (w = 'Ressource') => new AppError(404, 'NOT_FOUND', `${w} introuvable.`),
  invalidState: (m = 'État incompatible avec cette opération.') => new AppError(409, 'CERT_INVALID_STATE', m),
  quota: () => new AppError(402, 'QUOTA_INSUFFICIENT', 'Crédits d’émission insuffisants.'),
  validation: (details?: unknown, m = 'Les données fournies sont invalides.') => new AppError(400, 'VALIDATION_ERROR', m, details),
  conflict: (m: string) => new AppError(409, 'CONFLICT', m),
  rate: () => new AppError(429, 'RATE_LIMITED', 'Trop de requêtes. Réessayez dans un instant.'),
  storage: () => new AppError(503, 'STORAGE_UNAVAILABLE', 'Stockage momentanément indisponible.'),
  serviceUnavailable: (m = 'Service momentanément indisponible. Réessayez dans un instant.') => new AppError(503, 'SERVICE_UNAVAILABLE', m),
};