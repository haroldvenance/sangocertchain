import { useState } from 'react';
import { get } from '../../api';
import { useAsync } from '../../ui/hooks';
import { ErrorBox, Loading, Pager } from '../../ui';
import { useTranslation } from '../../i18n';

export interface AnchorRow {
  public_id: string;
  title: string;
  business_status: string;
  org_name: string;
  transaction_hash: string;
  confirmed_at: string;
  block_number: number;
}

interface AnchorList {
  total: number;
  page: number;
  pages: number;
  items: AnchorRow[];
}

export function ExplorerRegistry({ explorerBaseUrl }: { explorerBaseUrl: string }) {
  const { t, fmtDateTime } = useTranslation();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const { data: list, error, loading } = useAsync<AnchorList>(
    (signal) => get(`/public/explorer/anchors?page=${page}&q=${encodeURIComponent(q)}`, signal),
    [page, q]
  );

  // Fonction pour tronquer l'adresse
  const truncateHash = (hash: string) => {
    if (!hash) return '—';
    return `${hash.slice(0, 8)}...${hash.slice(-6)}`;
  };

  return (
    <div className="card" style={{ padding: '24px' }}>
      
      {/* Header de la table */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, marginBottom: 24 }}>
        <div>
          <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--color-text-heading)', margin: 0 }}>
            {t('recentAnchors')}
          </h2>
        </div>
        
        {/* Barre de recherche moderne */}
        <div style={{ position: 'relative', width: '100%', maxWidth: 320 }}>
          <svg 
            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" 
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 18, height: 18, color: 'var(--color-text-muted)' }}
          >
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            style={{ paddingLeft: 38, height: 42, borderRadius: 10, border: '1px solid var(--color-border-strong)', width: '100%', fontSize: '14px' }}
            placeholder={t('searchExplorer')}
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      <ErrorBox e={error} />

      {loading && !list ? (
        <Loading rows={5} />
      ) : list && list.items.length === 0 ? (
        <div className="empty" style={{ padding: '40px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          {t('noData')}
        </div>
      ) : list ? (
        <>
          <div className="table-wrap" style={{ border: '1px solid var(--color-border)', borderRadius: 12, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: 'var(--color-bg-subtle)', borderBottom: '1px solid var(--color-border)' }}>
                  <th style={{ padding: '14px 16px', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {t('th_reference')}
                  </th>
                  <th style={{ padding: '14px 16px', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {t('th_org')}
                  </th>
                  <th style={{ padding: '14px 16px', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {t('th_title')}
                  </th>
                  <th style={{ padding: '14px 16px', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {t('th_date')}
                  </th>
                  <th style={{ padding: '14px 16px', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Statut
                  </th>
                  <th style={{ padding: '14px 16px', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>
                    {t('th_tx')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((item) => (
                  <tr key={item.public_id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                    <td style={{ padding: '16px', fontFamily: 'ui-monospace, monospace', fontSize: '13px', fontWeight: 500, color: 'var(--color-primary)' }}>
                      {item.public_id}
                    </td>
                    <td style={{ padding: '16px', fontSize: '14px', color: 'var(--color-text)', fontWeight: 500 }}>
                      {item.org_name}
                    </td>
                    <td style={{ padding: '16px', fontSize: '14px', color: 'var(--color-text)' }}>
                      {item.title}
                    </td>
                    <td style={{ padding: '16px', fontSize: '13px', color: 'var(--color-text-muted)' }}>
                      {fmtDateTime(item.confirmed_at)}
                    </td>
                    <td style={{ padding: '16px' }}>
                      <span className="badge success" style={{ fontSize: '11px', padding: '4px 10px' }}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" width="12" height="12" style={{ marginRight: 4 }}>
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                        {t('st_CONFIRMED')}
                      </span>
                    </td>
                    <td style={{ padding: '16px', textAlign: 'right' }}>
                      <a 
                        href={`${explorerBaseUrl}/tx/${item.transaction_hash}`} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        style={{ 
                          display: 'inline-flex', alignItems: 'center', gap: 6, 
                          fontFamily: 'ui-monospace, monospace', fontSize: '13px', 
                          color: 'var(--color-text-muted)', textDecoration: 'none',
                          background: 'var(--color-bg-subtle)', padding: '6px 10px', borderRadius: 6
                        }}
                        title={item.transaction_hash}
                      >
                        {truncateHash(item.transaction_hash)}
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                          <polyline points="15 3 21 3 21 9"></polyline>
                          <line x1="10" y1="14" x2="21" y2="3"></line>
                        </svg>
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 24 }}>
            <Pager page={page} total={list.total} size={20} onPage={setPage} />
          </div>
        </>
      ) : null}
    </div>
  );
}