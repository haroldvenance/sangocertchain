import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, get } from '../api';
import { useAsync } from '../ui/hooks';
import { Empty, ErrorBox, Loading } from '../ui';
import { ResultCard } from './verify-result';
import { PrintButton } from '../a11y';
import type { VerifyResult } from './types';

export function VerifyPage() {
  const { publicId = '' } = useParams();
  const { data, error, loading } = useAsync<VerifyResult>(
    (signal) => get(`/public/verify/${encodeURIComponent(publicId)}`, signal),
    [publicId],
  );
  const [file, setFile] = useState<VerifyResult | null>(null);
  const [ferr, setFerr] = useState<unknown>(null);

  const check = async (f: File) => {
    setFerr(null);
    try {
      const fd = new FormData();
      fd.append('file', f);
      fd.append('publicId', publicId);
      setFile(await api<VerifyResult>('POST', '/public/verify-file', fd));
    } catch (e) {
      setFerr(e);
    }
  };

  const showPrint = data && data.status !== 'UNKNOWN' && data.status !== 'UNAVAILABLE';

  return (
    <div className="verify-box">
      {loading && <Loading rows={4} />}
      <ErrorBox e={error} />

      <div role="status" aria-live="polite" aria-atomic="true">
        {!loading && data && <ResultCard r={file ?? data} />}
        {!loading && !data && !error && (
          <Empty>Référence introuvable ou invalide.</Empty>
        )}
      </div>

      {showPrint && (
        <div className="card no-print" style={{ marginTop: 18 }}>
          <h3>Contrôler le fichier PDF en votre possession</h3>
          <p className="muted small">
            Déposez le PDF pour confirmer qu’il est strictement identique à l’original émis.
          </p>
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => e.target.files?.[0] && check(e.target.files[0])}
            aria-label="Déposer le fichier PDF à contrôler"
          />
          <ErrorBox e={ferr} />
        </div>
      )}

      <div className="row between no-print" style={{ marginTop: 20 }}>
        <Link to="/">← Vérifier un autre certificat</Link>
        {showPrint && <PrintButton label="Imprimer le résultat" />}
      </div>
    </div>
  );
}