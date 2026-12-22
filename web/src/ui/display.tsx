import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api';
import { useTranslation } from '../i18n';
import { Icon, type IconName } from './icons';

// ---------------------------------------------------------------------------
// Formatage de dates (Compatibilité)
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
// Cartographie des statuts métier
// ---------------------------------------------------------------------------
export const STATUS_KIND: Record<string, string> = {
  DRAFT: 'neutral', PENDING_APPROVAL: 'warning', REJECTED: 'danger', ISSUING: 'info',
  ISSUED: 'success', REVOKED: 'danger', REPLACED: 'neutral', IN_REVIEW: 'warning',
  VALIDATED: 'success', SUSPENDED: 'danger', PENDING: 'warning', SUBMITTED: 'info',
  CONFIRMED: 'success', FAILED: 'danger', VALID: 'success', INVALID: 'danger', DUPLICATE: 'warning',
  AWAITING_APPROVAL: 'warning', QUEUED: 'info', PROCESSING: 'info', COMPLETED: 'success',
  COMPLETED_WITH_ERRORS: 'warning', CANCELLED: 'neutral', DONE: 'success', OPEN: 'warning',
  IN_PROGRESS: 'info', RESOLVED: 'success', ACTIVE: 'success', DISABLED: 'neutral',
  RETRYING: 'info', SKIPPED: 'neutral', SUPPRESSED: 'neutral',
};

// Ancien format pour compatibilité (fichiers qui utilisent STATUS[x][0])
export const STATUS: Record<string, [string, string]> = {
  DRAFT: ['Brouillon', 'neutral'],
  PENDING_APPROVAL: ['En attente d’approbation', 'warning'],
  REJECTED: ['Rejeté', 'danger'],
  ISSUING: ['Émission en cours', 'info'],
  ISSUED: ['Émis', 'success'],
  REVOKED: ['Révoqué', 'danger'],
  REPLACED: ['Remplacé', 'neutral'],
  IN_REVIEW: ['En cours de validation', 'warning'],
  VALIDATED: ['Validé', 'success'],
  SUSPENDED: ['Suspendu', 'danger'],
  PENDING: ['En attente', 'warning'],
  SUBMITTED: ['Transmis', 'info'],
  CONFIRMED: ['Confirmé', 'success'],
  FAILED: ['En échec', 'danger'],
  VALID: ['Valide', 'success'],
  INVALID: ['Invalide', 'danger'],
  DUPLICATE: ['Doublon', 'warning'],
  AWAITING_APPROVAL: ['En attente d’approbation', 'warning'],
  QUEUED: ['En file', 'info'],
  PROCESSING: ['En cours', 'info'],
  COMPLETED: ['Terminé', 'success'],
  COMPLETED_WITH_ERRORS: ['Terminé avec erreurs', 'warning'],
  CANCELLED: ['Annulé', 'neutral'],
  DONE: ['Émis', 'success'],
  OPEN: ['Ouvert', 'warning'],
  IN_PROGRESS: ['En cours', 'info'],
  RESOLVED: ['Résolu', 'success'],
  ACTIVE: ['Actif', 'success'],
  DISABLED: ['Désactivé', 'neutral'],
  RETRYING: ['Nouvelle tentative', 'info'],
  SKIPPED: ['Ignoré', 'neutral'],
  SUPPRESSED: ['Supprimé (anti-répétition)', 'neutral'],
};

export const ROLES: Record<string, string> = {
  ORG_ADMIN: 'Administrateur', MANAGER: 'Gestionnaire', ISSUER: 'Émetteur',
  APPROVER: 'Approbateur', INTERNAL_VERIFIER: 'Vérificateur interne',
  ACCOUNTANT: 'Comptable', READER: 'Lecteur',
};

// ---------------------------------------------------------------------------
// Badge de statut (avec traduction)
// ---------------------------------------------------------------------------
export const Badge = ({ s, label }: { s: string; label?: string }) => {
  const { t } = useTranslation();
  const k = STATUS_KIND[s] ?? 'neutral';
  
  // On cherche la traduction (ex: st_ISSUED), sinon on utilise le libellé par défaut
  const translated = t(`st_${s}` as any);
  const defaultLabel = STATUS[s]?.[0] ?? s;
  const finalLabel = translated && translated !== `st_${s}` ? translated : defaultLabel;

  return <span className={`badge ${k}`}>{label ?? finalLabel}</span>;
};

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'success' | 'warning'; children: ReactNode }) {
  return (
    <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
    </div>
  );
}

export const ErrorBox = ({ e }: { e: unknown }) =>
  e ? (
    <Alert>
      {e instanceof ApiError ? e.message : 'Une erreur est survenue.'}
    </Alert>
  ) : null;

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="col" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel" style={{ width: `${90 - i * 15}%` }} />
      ))}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="empty">{children}</div>
);

export function Pager({
  page, total, size, onPage, noun,
}: {
  page: number; total: number; size: number; onPage: (p: number) => void;
  /** Libellé pluriel affiché dans « Affichage de 1 à 5 sur 128 … » */
  noun?: string;
}) {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(total, page * size);

  // 1 … 4 5 6 … 26 : fenêtre autour de la page courante
  const items: (number | '…')[] = [];
  const add = (n: number | '…') => items.push(n);
  const win = new Set<number>([1, pages, page - 1, page, page + 1]);
  let prev = 0;
  [...win].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b).forEach((n) => {
    if (prev && n - prev > 1) add('…');
    add(n);
    prev = n;
  });

  return (
    <nav className="pager" aria-label={fr ? 'Pagination' : 'Pagination'}>
      <span className="pager-info">
        {fr
          ? `Affichage de ${from} à ${to} sur ${total}${noun ? ` ${noun}` : ''}`
          : `Showing ${from} to ${to} of ${total}${noun ? ` ${noun}` : ''}`}
      </span>
      <div className="pager-ctl">
        <button type="button" className="pg" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={fr ? 'Page précédente' : 'Previous page'}>
          <Icon name="chevronLeft" size={16} />
        </button>
        {items.map((n, i) =>
          n === '…' ? (
            <span key={`e${i}`} className="pg-gap" aria-hidden="true">…</span>
          ) : (
            <button
              key={n}
              type="button"
              className={`pg${n === page ? ' on' : ''}`}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => onPage(n)}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" className="pg" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={fr ? 'Page suivante' : 'Next page'}>
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </nav>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="pagehead">
      <div className="pagehead-text">
        <h1>{title}</h1>
        {sub && <p className="pagehead-sub">{sub}</p>}
      </div>
      {children && <div className="pagehead-actions">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cartes de statistiques (icône colorée + valeur + libellé)
// ---------------------------------------------------------------------------
export type Tone = 'violet' | 'green' | 'amber' | 'red' | 'blue' | 'slate';

export function StatCard({
  icon, tone = 'violet', value, label, to,
}: {
  icon: IconName; tone?: Tone; value: ReactNode; label: ReactNode; to?: string;
}) {
  const body = (
    <>
      <span className="stat-ico" aria-hidden="true"><Icon name={icon} size={22} /></span>
      <span className="stat-txt">
        <span className="stat-val">{value}</span>
        <span className="stat-lbl">{label}</span>
      </span>
    </>
  );
  return to ? (
    <Link to={to} className={`stat-card tone-${tone} is-link`}>{body}</Link>
  ) : (
    <div className={`stat-card tone-${tone}`}>{body}</div>
  );
}

// ---------------------------------------------------------------------------
// Avatar à initiales (couleur stable selon le nom)
// ---------------------------------------------------------------------------
const AVATAR_TONES: Tone[] = ['violet', 'blue', 'green', 'amber', 'red'];
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const tone = AVATAR_TONES[h % AVATAR_TONES.length];
  return (
    <span className={`avatar tone-${tone}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Stepper (Fichier → Validation → Aperçu → Émission, etc.)
// ---------------------------------------------------------------------------
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="stepper" aria-label="Progression">
      {steps.map((label, i) => {
        const n = i + 1;
        const state = n < current ? 'done' : n === current ? 'now' : 'todo';
        return (
          <li key={label} className={`step ${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="step-dot">{state === 'done' ? <Icon name="check" size={14} strokeWidth={3} /> : n}</span>
            <span className="step-lbl">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Graphiques légers (SVG, sans dépendance)
// ---------------------------------------------------------------------------
export function Donut({
  segments, total, label,
}: {
  segments: { value: number; tone: Tone; label: string }[];
  total: number;
  label: string;
}) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const sum = segments.reduce((a, s) => a + s.value, 0);
  let acc = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={`${label} : ${total}`}>
        <circle className="donut-track" cx="70" cy="70" r={R} fill="none" strokeWidth="14" />
        {sum > 0 &&
          segments.filter((s) => s.value > 0).map((s) => {
            const len = (s.value / sum) * C;
            const el = (
              <circle
                key={s.label}
                className={`donut-seg seg-${s.tone}`}
                cx="70" cy="70" r={R} fill="none" strokeWidth="14"
                strokeDasharray={`${Math.max(0, len - 3)} ${C}`}
                strokeDashoffset={-acc}
                transform="rotate(-90 70 70)"
                strokeLinecap="round"
              />
            );
            acc += len;
            return el;
          })}
      </svg>
      <div className="donut-center">
        <strong>{total}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function AreaChart({ data, labels }: { data: number[]; labels?: string[] }) {
  const W = 600, H = 160, pad = 8;
  const max = Math.max(1, ...data);
  const n = Math.max(2, data.length);
  const pts = data.map((v, i) => [pad + (i * (W - pad * 2)) / (n - 1), H - pad - (v / max) * (H - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${H} L${pts[0][0].toFixed(1)} ${H} Z`;
  return (
    <div className="areachart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Évolution">
        <defs>
          <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--tone-violet)" stopOpacity="0.45" />
            <stop offset="1" stopColor="var(--tone-violet)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} className="area-grid" x1="0" x2={W} y1={H * g} y2={H * g} />
        ))}
        <path d={area} fill="url(#areaFill)" />
        <path d={line} className="area-line" fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      {labels && (
        <div className="area-labels">
          {labels.map((l) => <span key={l}>{l}</span>)}
        </div>
      )}
    </div>
  );
}
