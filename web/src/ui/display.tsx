import type { ReactNode } from 'react';
import { ApiError } from '../api';

// ---------------------------------------------------------------------------
// Formatage de dates (fr-FR)
// ---------------------------------------------------------------------------
export const fmtDate = (d?: string | Date | null) =>
  d
    ? new Date(d).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

export const fmtDateTime = (d?: string | Date | null) =>
  d
    ? new Date(d).toLocaleString('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

// ---------------------------------------------------------------------------
// Cartographie des statuts métier → libellé + variante de badge
// ---------------------------------------------------------------------------
export const STATUS: Record<string, [string, string]> = {
  // Certificats
  DRAFT: ['Brouillon', 'neutral'],
  PENDING_APPROVAL: ['En attente d’approbation', 'warning'],
  REJECTED: ['Rejeté', 'danger'],
  ISSUING: ['Émission en cours', 'info'],
  ISSUED: ['Émis', 'success'],
  REVOKED: ['Révoqué', 'danger'],
  REPLACED: ['Remplacé', 'neutral'],
  // Organismes
  IN_REVIEW: ['En cours de validation', 'warning'],
  VALIDATED: ['Validé', 'success'],
  SUSPENDED: ['Suspendu', 'danger'],
  // Ancrages / lots
  PENDING: ['En attente', 'warning'],
  SUBMITTED: ['Transmis', 'info'],
  CONFIRMED: ['Confirmé', 'success'],
  FAILED: ['En échec', 'danger'],
  VALID: ['Valide', 'success'],
  INVALID: ['Invalide', 'danger'],
  DUPLICATE: ['Doublon', 'warning'],
  // Lots
  AWAITING_APPROVAL: ['En attente d’approbation', 'warning'],
  QUEUED: ['En file', 'info'],
  PROCESSING: ['En cours', 'info'],
  COMPLETED: ['Terminé', 'success'],
  COMPLETED_WITH_ERRORS: ['Terminé avec erreurs', 'warning'],
  CANCELLED: ['Annulé', 'neutral'],
  DONE: ['Émis', 'success'],
  // Support
  OPEN: ['Ouvert', 'warning'],
  IN_PROGRESS: ['En cours', 'info'],
  RESOLVED: ['Résolu', 'success'],
  // Utilisateurs
  ACTIVE: ['Actif', 'success'],
  DISABLED: ['Désactivé', 'neutral'],
  // Alertes d'exploitation
  RETRYING: ['Nouvelle tentative', 'info'],
  SKIPPED: ['Ignoré', 'neutral'],
  SUPPRESSED: ['Supprimé (anti-répétition)', 'neutral'],
};

// ---------------------------------------------------------------------------
// Libellés des rôles organisme
// ---------------------------------------------------------------------------
export const ROLES: Record<string, string> = {
  ORG_ADMIN: 'Administrateur',
  MANAGER: 'Gestionnaire',
  ISSUER: 'Émetteur',
  APPROVER: 'Approbateur',
  INTERNAL_VERIFIER: 'Vérificateur interne',
  ACCOUNTANT: 'Comptable',
  READER: 'Lecteur',
};

// ---------------------------------------------------------------------------
// Badge de statut
// ---------------------------------------------------------------------------
export const Badge = ({ s, label }: { s: string; label?: string }) => {
  const [t, k] = STATUS[s] ?? [s, 'neutral'];
  return <span className={`badge ${k}`}>{label ?? t}</span>;
};

// ---------------------------------------------------------------------------
// Bandeau d'alerte (rôle sémantique selon le type)
// ---------------------------------------------------------------------------
export function Alert({
  kind = 'error',
  children,
}: {
  kind?: 'error' | 'info' | 'success' | 'warning';
  children: ReactNode;
}) {
  return (
    <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message d'erreur à partir d'une exception
// ---------------------------------------------------------------------------
export const ErrorBox = ({ e }: { e: unknown }) =>
  e ? (
    <Alert>
      {e instanceof ApiError ? e.message : 'Une erreur est survenue.'}
    </Alert>
  ) : null;

// ---------------------------------------------------------------------------
// Squelette de chargement (respecte prefers-reduced-motion via CSS)
// ---------------------------------------------------------------------------
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="col" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel" style={{ width: `${90 - i * 15}%` }} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// État vide (message + éventuel CTA)
// ---------------------------------------------------------------------------
export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="empty">{children}</div>
);

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------
export function Pager({
  page,
  total,
  size,
  onPage,
}: {
  page: number;
  total: number;
  size: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="row between small" style={{ marginTop: 12 }}>
      <span className="muted">
        {total} résultat{total > 1 ? 's' : ''}
      </span>
      <div className="row">
        <button
          type="button"
          className="btn secondary sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          aria-label="Page précédente"
        >
          Précédent
        </button>
        <span aria-live="polite">
          Page {page} / {pages}
        </span>
        <button
          type="button"
          className="btn secondary sm"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          aria-label="Page suivante"
        >
          Suivant
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// En-tête de page (titre + sous-titre + actions)
// Ajouté en F4, utilisé dans app/* et admin/*.
// ---------------------------------------------------------------------------
export function PageHead({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children?: ReactNode;
}) {
  return (
    <div className="pagehead">
      <div>
        <h1>{title}</h1>
        {sub && <div className="muted">{sub}</div>}
      </div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}