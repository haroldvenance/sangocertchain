import { useState } from 'react';
import { get } from '../../api';
import { useAsync } from '../../ui/hooks';
import { ErrorBox, Loading, PageHead } from '../../ui';
import { useTranslation } from '../../i18n';
import { ExplorerStatsCards } from './stats';
import { ExplorerRegistry } from './registry';

export interface ExplorerStats {
  total_anchored: number;
  total_revoked: number;
  last_activity: string;
  active_orgs: number;
  contractAddress: string;
  explorerBaseUrl: string;
}

export function ExplorerPage() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const { data: stats, error: statsError, loading: statsLoading } = useAsync<ExplorerStats>(
    (signal) => get('/public/explorer/stats', signal), []
  );

  const copyToClipboard = () => {
    if (stats?.contractAddress) {
      navigator.clipboard.writeText(stats.contractAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div style={{ padding: '40px 20px', maxWidth: 1200, margin: '0 auto', width: '100%' }}>
      {/* En-tête de page */}
      <div style={{ textAlign: 'center', marginBottom: 40 }}>
        <h1 style={{ fontSize: '32px', fontWeight: 800, color: 'var(--color-text-heading)', marginBottom: 8 }}>
          {t('explorerTitle')}
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '16px', maxWidth: 600, margin: '0 auto' }}>
          {t('explorerSub')}
        </p>
      </div>

      <ErrorBox e={statsError} />
      
      {statsLoading && !stats ? (
        <Loading rows={2} />
      ) : stats ? (
        <>
          <ExplorerStatsCards stats={stats} />

          {/* Encart Smart Contract */}
          <div 
            className="card" 
            style={{ 
              marginBottom: 32, 
              background: 'linear-gradient(135deg, var(--color-bg-surface) 0%, var(--color-bg-subtle) 100%)',
              border: '1px solid var(--color-border-strong)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 16
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ 
                width: 40, height: 40, borderRadius: 10, 
                background: 'var(--color-primary)', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                </svg>
              </div>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: 2 }}>
                  {t('smartContract')}
                </div>
                <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: '15px', fontWeight: 600, color: 'var(--color-text-heading)', wordBreak: 'break-all' }}>
                  {stats.contractAddress}
                </div>
              </div>
            </div>
            
            <div style={{ display: 'flex', gap: 8 }}>
              <button 
                onClick={copyToClipboard}
                className="btn secondary sm"
                style={{ minWidth: 100 }}
              >
                {copied ? 'Copié !' : t('copy')}
              </button>
              <a 
                href={`${stats.explorerBaseUrl}/address/${stats.contractAddress}`} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="btn sm"
              >
                {t('viewExplorer')}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" style={{ marginLeft: 6 }}>
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                  <polyline points="15 3 21 3 21 9"></polyline>
                  <line x1="10" y1="14" x2="21" y2="3"></line>
                </svg>
              </a>
            </div>
          </div>

          <ExplorerRegistry explorerBaseUrl={stats.explorerBaseUrl} />
        </>
      ) : null}
    </div>
  );
}