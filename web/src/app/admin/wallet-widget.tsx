import { useEffect, useState } from 'react';
import { get } from '../../api';
import { useTranslation } from '../../i18n';
import { toast } from '../../ui/overlay';
import { Icon } from '../../ui/icons';

interface WalletInfo {
  address: string;
  balance: string;
  network: string;
  explorerUrl: string;
}

export function WalletWidget() {
  const [info, setInfo] = useState<WalletInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const { t } = useTranslation();

  useEffect(() => {
    get<WalletInfo>('/admin/wallet')
      .then(setInfo)
      // Correction ici : utilisation de la fonction toast(message, kind)
      .catch(() => toast('Impossible de charger le wallet', 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="card" style={{ minHeight: 180 }}>Chargement...</div>;
  if (!info) return <div className="card" style={{ minHeight: 180, borderColor: 'var(--color-danger-border)' }}>Erreur de connexion au wallet</div>;

  const copyAddress = () => {
    navigator.clipboard.writeText(info.address);
    // Correction ici
    toast(t('copy') + ' !', 'success');
  };

  return (
    <div className="wallet-card">
      <div className="row between">
        <h3 style={{ margin: 0, color: '#fff' }}>{t('walletBalance')} (Polygon)</h3>
        <img src="/polygon.png" alt="Polygon" width={26} height={26} />
      </div>
      <div className="balance">{parseFloat(info.balance).toFixed(4)} POL</div>
      <div className="small" style={{ opacity: 0.8, marginTop: 4 }}>{t('walletAddress')}</div>
      <div className="address">{info.address}</div>

      <div className="row" style={{ marginTop: 14, gap: 8 }}>
        <button
          type="button"
          className="btn sm"
          onClick={copyAddress}
          style={{ background: 'rgba(255,255,255,0.18)', boxShadow: 'none' }}
        >
          <Icon name="copy" size={15} />
          {t('copy')}
        </button>
        <a
          href={info.explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn sm"
          style={{ background: 'transparent', boxShadow: 'none', border: '1px solid rgba(255,255,255,0.4)' }}
        >
          {t('viewExplorer')}
          <Icon name="external" size={14} />
        </a>
      </div>
    </div>
  );
}
