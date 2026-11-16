import { useState } from 'react';
import { get, patch } from '../../api';
import { useAsync, useToast } from '../../ui/hooks';
import { Badge, Empty, ErrorBox, Loading, PageHead, fmtDateTime } from '../../ui';
import { AdminGuard } from './guard';

interface SupportRow {
  id: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
  legal_name: string | null;
}

const NEXT_STATUS: Record<string, string> = {
  OPEN: 'En cours',
  IN_PROGRESS: 'Ouvert',
  RESOLVED: 'Ouvert',
};
const STATUS_LABEL: Record<string, string> = {
  OPEN: 'Ouvert',
  IN_PROGRESS: 'En cours',
  RESOLVED: 'Résolu',
};

export function AdminSupport() {
  const { data, error, loading, reload } = useAsync<SupportRow[]>(
    (s) => get('/admin/support-requests', s),
    [],
  );
  const [err, setErr] = useState<unknown>(null);
  const { show } = useToast();

  return (
    <AdminGuard>
      <PageHead title="Support" sub="Demandes des organismes et des bénéficiaires." />

      <ErrorBox e={error ?? err} />

      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <div className="card">
          <Empty>Aucune demande pour l’instant.</Empty>
        </div>
      ) : data ? (
        <div className="col">
          {data.map((s) => (
            <div key={s.id} className="card">
              <div className="row between">
                <strong>{s.subject}</strong>
                <Badge s={s.status} />
              </div>
              <div className="muted small">
                {s.legal_name ?? '—'} · {fmtDateTime(s.created_at)}
              </div>
              <p style={{ marginTop: 8 }}>{s.message}</p>
              <div className="row">
                {(['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const)
                  .filter((x) => x !== s.status)
                  .map((x) => (
                    <button
                      key={x}
                      type="button"
                      className="btn secondary sm"
                      onClick={async () => {
                        setErr(null);
                        try {
                          await patch(`/admin/support-requests/${s.id}`, { status: x });
                          show(`Marquée « ${STATUS_LABEL[x]} ».`, 'success');
                          reload();
                        } catch (e) {
                          setErr(e);
                        }
                      }}
                    >
                      Marquer « {STATUS_LABEL[x]} »
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </AdminGuard>
  );
}