import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get, openBlob, post } from '../api';
import { useAsync } from '../ui/hooks';
import { Alert, Badge, ErrorBox, Loading } from '../ui';
import { useTranslation } from '../i18n';

export function PortalPage() {
  const { token = '' } = useParams();
  const { t, fmtDate } = useTranslation();
  const { data, error, loading } = useAsync<any>((signal) => get(`/portal/${token}`, signal), [token]);
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  return (
    <div className="verify-box">
      <h1>{t('myCerts')}</h1>
      {loading && <Loading />}
      <ErrorBox e={error} />

      {data && (
        <>
          <p className="muted">{data.beneficiary} — {data.organization}</p>
          <div className="col">
            {data.certificates.length === 0 && <div className="card muted">{t('noCerts')}</div>}
            {data.certificates.map((c: any) => (
              <div className="card" key={c.id}>
                <div className="row between">
                  <div>
                    <strong>{c.title}</strong>
                    <div className="muted small">{c.type_name} · {fmtDate(c.issue_date)} · <span className="mono">{c.public_id}</span></div>
                  </div>
                  <Badge s={c.business_status} />
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <button type="button" className="btn sm" onClick={() => openBlob(`/portal/${token}/certificates/${c.id}/document`)}>{t('openPdf')}</button>
                  <Link className="btn secondary sm" to={`/verify/${c.public_id}`}>{t('viewPublicPage')}</Link>
                </div>
              </div>
            ))}
          </div>

          <div className="card" style={{ marginTop: 20 }}>
            <h3>{t('reportError')}</h3>
            {sent ? <Alert kind="success">{t('reportSuccess')}</Alert> : (
              <>
                <ErrorBox e={err} />
                <textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t('reportPlaceholder')} maxLength={1000} />
                <div className="spacer" />
                <button type="button" className="btn secondary" disabled={msg.trim().length < 10} onClick={async () => {
                  try { await post(`/portal/${token}/report`, { message: msg }); setSent(true); } catch (e) { setErr(e); }
                }}>{t('reportSend')}</button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}