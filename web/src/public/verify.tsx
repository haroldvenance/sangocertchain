import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, get } from '../api';
import { useAsync } from '../ui/hooks';
import { Empty, ErrorBox, Loading } from '../ui';
import { ResultCard } from './verify-result';
import { PrintButton } from '../a11y';
import type { VerifyResult } from './types';
import { useTranslation } from '../i18n';

export function VerifyPage() {
  const { publicId = '' } = useParams();
  const { t } = useTranslation();
  const { data, error, loading } = useAsync<VerifyResult>((signal) => get(`/public/verify/${encodeURIComponent(publicId)}`, signal), [publicId]);
  const [file, setFile] = useState<VerifyResult | null>(null);
  const [ferr, setFerr] = useState<unknown>(null);

  const check = async (f: File) => {
    if (f.size > 10 * 1024 * 1024) { setFerr(new Error("Fichier > 10 Mo.")); return; }
    setFerr(null);
    try {
      const fd = new FormData(); fd.append('file', f); fd.append('publicId', publicId);
      setFile(await api<VerifyResult>('POST', '/public/verify-file', fd));
    } catch (e) { setFerr(e); }
  };

  const showPrint = data && data.status !== 'UNKNOWN' && data.status !== 'UNAVAILABLE';

  return (
    <div className="verify-box">
      {loading && <Loading rows={4} />}
      <ErrorBox e={error} />

      <div role="status" aria-live="polite" aria-atomic="true">
        {!loading && data && <ResultCard r={file ?? data} />}
        {!loading && !data && !error && <Empty>{t('v_UNKNOWN')}</Empty>}
      </div>

      {showPrint && (
        <div className="card no-print" style={{ marginTop: 18 }}>
          <h3>{t('checkFile')}</h3>
          <p className="muted small">{t('checkFileHint')}</p>
          <input type="file" accept="application/pdf" onChange={(e) => e.target.files?.[0] && check(e.target.files[0])} aria-label="Déposer le fichier PDF" />
          <ErrorBox e={ferr} />
        </div>
      )}

      <div className="row between no-print" style={{ marginTop: 20 }}>
        <Link to="/">{t('otherCert')}</Link>
        {showPrint && <PrintButton label={t('printResult')} />}
      </div>
    </div>
  );
}