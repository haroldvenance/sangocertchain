import { useState } from 'react';
import { get, post } from '../../api';
import { useAsync, useToast } from '../../ui/hooks';
import { Badge, Empty, ErrorBox, Loading, PageHead, fmtDateTime } from '../../ui';
import { AdminGuard } from './guard';

interface AnchorRow {
  certificate_id: string;
  anchor_status: string;
  attempt_count: number;
  last_error_code: string | null;
  transaction_hash: string | null;
  created_at: string;
  last_checked_at: string | null;
  public_id: string;
  legal_name: string;
}

const STATUSES = ['FAILED', 'PENDING', 'SUBMITTED', 'CONFIRMED', 'ALL'] as const;

export function AdminAnchors() {
  const [status, setStatus] = useState<string>('FAILED');
  const [err, setErr] = useState<unknown>(null);
  const { show } = useToast();
  const { data, error, loading, reload } = useAsync<AnchorRow[]>(
    (s) => get(`/admin/anchors?status=${status}`, s),
    [status],
  );

  return (
    <AdminGuard>
      <PageHead title="Ancrages blockchain" sub="Suivi des preuves et reprises manuelles." />

      <select
        style={{ maxWidth: 220, marginBottom: 14 }}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        aria-label="Filtrer par statut d’ancrage"
      >
        {STATUSES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>

      <ErrorBox e={error ?? err} />

      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <div className="card">
          <Empty>Aucun ancrage dans cet état.</Empty>
        </div>
      ) : data ? (
        <div className="table-wrap">
          <table aria-label="Liste des ancrages blockchain">
            <thead>
              <tr>
                <th scope="col">Certificat</th>
                <th scope="col">Organisme</th>
                <th scope="col">Statut</th>
                <th scope="col">Tentatives</th>
                <th scope="col">Dernière erreur</th>
                <th scope="col">Contrôlé</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.certificate_id}>
                  <td className="mono">{a.public_id}</td>
                  <td>{a.legal_name}</td>
                  <td><Badge s={a.anchor_status} /></td>
                  <td>{a.attempt_count}</td>
                  <td className="mono small">{a.last_error_code ?? '—'}</td>
                  <td>{fmtDateTime(a.last_checked_at)}</td>
                  <td>
                    {['FAILED', 'PENDING'].includes(a.anchor_status) && (
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={async () => {
                          setErr(null);
                          try {
                            await post(`/admin/anchors/${a.certificate_id}/retry`);
                            show('Ancrage relancé.', 'success');
                            reload();
                          } catch (e) {
                            setErr(e);
                          }
                        }}
                      >
                        Relancer
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </AdminGuard>
  );
}