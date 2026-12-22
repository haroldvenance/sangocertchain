import { Link } from 'react-router-dom';
import { Badge } from '../ui';
import type { VerifyResult } from './types';
import { useTranslation } from '../i18n';
import { PdfPreview } from '../ui/pdf-preview';

export function ResultCard({ r }: { r: VerifyResult }) {
  const { t, fmtDate, fmtDateTime } = useTranslation();

  const OUT: Record<string, { k: 'success' | 'warning' | 'danger' | 'neutral'; icon: string }> = {
    AUTHENTIC_ACTIVE: { k: 'success', icon: '✓' },
    REVOKED: { k: 'danger', icon: '✕' },
    REPLACED: { k: 'warning', icon: '↻' },
    PENDING: { k: 'warning', icon: '…' },
    ALTERED: { k: 'danger', icon: '!' },
    UNKNOWN: { k: 'neutral', icon: '?' },
    UNAVAILABLE: { k: 'neutral', icon: '⏸' },
  };

  const o = OUT[r.status] ?? OUT.UNKNOWN;
  const title = t(`v_${r.status}` as any);
  const sub = t(`v_${r.status}_sub` as any);

  return (
    <div className="col" style={{ gap: 18 }}>
      <div className={`result ${o.k}`} role="group" aria-labelledby="verify-title">
        <div className="ico" aria-hidden="true">{o.icon}</div>
        <div className="big" id="verify-title">{title}</div>
        <p style={{ margin: 0 }}>{sub}</p>
      </div>

      {r.issuer && (
        <div className="card">
          <h3>Aperçu public du certificat</h3>
          <dl className="kv">
            <dt>{t('v_ref')}</dt><dd className="mono">{r.publicId}</dd>
            <dt>{t('v_issuer')}</dt><dd>{r.issuer}</dd>
            <dt>{t('v_type')}</dt><dd>{r.certificateType}</dd>
            <dt>{t('v_issueDate')}</dt><dd>{fmtDate(r.issueDate)}</dd>
            {r.replacedBy && <><dt>Remplacé par</dt><dd><Link to={`/verify/${r.replacedBy}`}>{r.replacedBy}</Link></dd></>}
            <dt>{t('v_integrity')}</dt>
            <dd>
              {r.integrity === 'CONFIRMED' ? <Badge s="CONFIRMED" label={t('v_intact')} /> :
               r.integrity === 'ALTERED' ? <Badge s="REVOKED" label={t('v_altered')} /> :
               <span className="muted">—</span>}
            </dd>
            <dt>{t('v_proof')}</dt>
            <dd>
              <Badge s={r.proof?.anchorStatus ?? 'PENDING'} />
              {r.proof?.explorerUrl && <>{' · '}<a href={r.proof.explorerUrl} target="_blank" rel="noopener noreferrer">{t('v_viewTx')}</a></>}
            </dd>
            <dt>Preuve technique</dt>
            <dd><a href={`/api/public/proof/${r.publicId}`} target="_blank" rel="noopener noreferrer">{t('v_downloadProof')}</a></dd>
            <dt>{t('v_checkedAt')}</dt><dd>{fmtDateTime(r.checkedAt)}</dd>
          </dl>
        </div>
      )}
      {r.publicPreviewAvailable && r.publicId && (
        <div className="card">
          <h3>Aperçu du document</h3>
          <p className="muted small">Le nom du bénéficiaire, l’organisme, le type et la référence restent visibles. Les autres données sensibles sont masquées.</p>
          <PdfPreview
            title="Aperçu public du certificat avec informations masquées"
            src={`/api/public/preview/${encodeURIComponent(r.publicId)}`}
            className="public-certificate-preview"
          />
        </div>
      )}
    </div>
  );
}
