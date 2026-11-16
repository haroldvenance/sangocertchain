import { useState } from 'react';
import { get } from '../api';
import { ErrorBox, Loading, PageHead, Pager, fmtDateTime } from '../ui';
import { useAsync } from '../ui/hooks';

interface AuditRow {
  id: string;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  result: string;
  created_at: string;
  actor_email: string | null;
}

export function AuditLog() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useAsync<AuditRow[]>(
    (s) => get(`/audit-logs?page=${page}`, s),
    [page],
  );

  return (
    <>
      <PageHead
        title="Journal d’activité"
        sub="Traçabilité des actions sensibles de votre organisme."
      />
      <ErrorBox e={error} />
      {loading && !data ? (
        <Loading />
      ) : data ? (
        <>
          <div className="table-wrap">
            <table aria-label="Journal d’activité">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Utilisateur</th>
                  <th scope="col">Action</th>
                  <th scope="col">Ressource</th>
                  <th scope="col">Résultat</th>
                </tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id}>
                    <td>{fmtDateTime(a.created_at)}</td>
                    <td>{a.actor_email ?? '—'}</td>
                    <td className="mono">{a.action}</td>
                    <td className="mono small">
                      {a.resource_type ?? ''} {String(a.resource_id ?? '').slice(0, 8)}
                    </td>
                    <td>{a.result === 'SUCCESS' ? '✓' : '✕'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            page={page}
            total={data.length < 50 ? (page - 1) * 50 + data.length : page * 50 + 1}
            size={50}
            onPage={setPage}
          />
        </>
      ) : null}
    </>
  );
}