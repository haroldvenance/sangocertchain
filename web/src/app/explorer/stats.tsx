import { ExplorerStats } from './index';
import { useTranslation } from '../../i18n';

// Icônes SVG intégrées pour éviter les dépendances externes
const Icons = {
  doc: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  ),
  x: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  ),
  building: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
      <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
      <path d="M9 22v-4h6v4" />
      <path d="M8 6h.01" />
      <path d="M16 6h.01" />
      <path d="M12 6h.01" />
      <path d="M12 10h.01" />
      <path d="M12 14h.01" />
      <path d="M16 10h.01" />
      <path d="M16 14h.01" />
      <path d="M8 10h.01" />
      <path d="M8 14h.01" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="24" height="24">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  ),
};

export function ExplorerStatsCards({ stats }: { stats: ExplorerStats }) {
  const { t, fmtDateTime } = useTranslation();

  return (
    <div className="grid g4" style={{ marginBottom: 32 }}>
      <div className="stat-card tone-violet">
        <div className="stat-ico">{Icons.doc}</div>
        <div className="stat-txt">
          <span className="stat-val">{stats.total_anchored}</span>
          <span className="stat-lbl">{t('totalAnchored')}</span>
        </div>
      </div>

      <div className="stat-card tone-red">
        <div className="stat-ico">{Icons.x}</div>
        <div className="stat-txt">
          <span className="stat-val">{stats.total_revoked}</span>
          <span className="stat-lbl">{t('totalRevoked')}</span>
        </div>
      </div>

      <div className="stat-card tone-green">
        <div className="stat-ico">{Icons.building}</div>
        <div className="stat-txt">
          <span className="stat-val">{stats.active_orgs}</span>
          <span className="stat-lbl">{t('activeOrgs')}</span>
        </div>
      </div>

      <div className="stat-card tone-slate">
        <div className="stat-ico">{Icons.clock}</div>
        <div className="stat-txt">
          <span className="stat-val" style={{ fontSize: '18px', marginTop: '4px' }}>
            {stats.last_activity ? fmtDateTime(stats.last_activity) : '—'}
          </span>
          <span className="stat-lbl">{t('lastActivity')}</span>
        </div>
      </div>
    </div>
  );
}