import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get, openBlob, post } from '../api';
import { useAsync } from '../ui/hooks';
import { Alert, Badge, ErrorBox, fmtDate, Loading } from '../ui';

interface PortalCertificate {
  id: string;
  public_id: string;
  title: string;
  issue_date: string;
  business_status: string;
  type_name: string;
}
interface PortalData {
  beneficiary: string;
  organization: string;
  certificates: PortalCertificate[];
}

export function PortalPage() {
  const { token = '' } = useParams();
  const { data, error, loading } = useAsync<PortalData>(
    (signal) => get(`/portal/${token}`, signal),
    [token],
  );
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  return (
    <div className="verify-box">
      <h1>Mes certificats</h1>
      {loading && <Loading />}
      <ErrorBox e={error} />

      {data && (
        <>
          <p className="muted">
            {data.beneficiary} — {data.organization}
          </p>

          <div className="col">
            {data.certificates.length === 0 && (
              <div className="card muted">Aucun certificat disponible pour le moment.</div>
            )}
            {data.certificates.map((c) => (
              <div className="card" key={c.id}>
                <div className="row between">
                  <div>
                    <strong>{c.title}</strong>
                    <div className="muted small">
                      {c.type_name} · {fmtDate(c.issue_date)} ·{' '}
                      <span className="mono">{c.public_id}</span>
                    </div>
                  </div>
                  <Badge s={c.business_status} />
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => openBlob(`/portal/${token}/certificates/${c.id}/document`)}
                  >
                    Ouvrir le PDF
                  </button>
                  <Link className="btn secondary sm" to={`/verify/${c.public_id}`}>
                    Page de vérification
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="card" style={{ marginTop: 20 }}>
            <h3>Signaler une erreur</h3>
            {sent ? (
              <Alert kind="success">Votre signalement a été transmis.</Alert>
            ) : (
              <>
                <ErrorBox e={err} />
                <textarea
                  value={msg}
                  onChange={(e) => setMsg(e.target.value)}
                  placeholder="Décrivez l’erreur constatée (nom, date, intitulé…)"
                  aria-label="Message du signalement"
                />
                <div className="spacer" />
                <button
                  type="button"
                  className="btn secondary"
                  disabled={msg.trim().length < 10}
                  onClick={async () => {
                    try {
                      await post(`/portal/${token}/report`, { message: msg });
                      setSent(true);
                    } catch (e) {
                      setErr(e);
                    }
                  }}
                >
                  Envoyer
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}