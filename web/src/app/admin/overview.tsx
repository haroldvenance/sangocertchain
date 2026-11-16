import { Link } from 'react-router-dom';
import { get } from '../../api';
import { useAsync } from '../../ui/hooks';
import { Alert, ErrorBox, Loading, PageHead } from '../../ui';
import { AdminGuard } from './guard';

interface OverviewData {
  organizations: { status: string; n: number }[];
  certificates: { status: string; n: number }[];
  anchors: { status: string; n: number }[];
  jobs: { status: string; n: number }[];
  openSupport: number;
}

const count = (rows: { status: string; n: number }[], s: string) =>
  rows.find((r) => r.status === s)?.n ?? 0;

export function AdminOverview() {
  const { data, error, loading } = useAsync<OverviewData>(
    (s) => get('/admin/overview', s),
    [],
  );

  return (
    <AdminGuard>
      <PageHead title="Supervision" sub="Vue d’ensemble de la plateforme." />
      {loading && !data && <Loading rows={5} />}
      <ErrorBox e={error} />
      {data && (
        <>
          {count(data.organizations, 'IN_REVIEW') > 0 && (
            <Alert kind="warning">
              <Link to="/app/admin/organismes?status=IN_REVIEW">
                {count(data.organizations, 'IN_REVIEW')} organisme(s) attendent une validation
              </Link>
            </Alert>
          )}
          {count(data.anchors, 'FAILED') > 0 && (
            <Alert kind="error">
              <Link to="/app/admin/ancrages">
                {count(data.anchors, 'FAILED')} ancrage(s) en échec nécessitent une intervention
              </Link>
            </Alert>
          )}

          <div className="grid g4">
            <div className="card stat">
              <span className="n">{count(data.organizations, 'VALIDATED')}</span>
              <span className="l">Organismes actifs</span>
            </div>
            <div className="card stat">
              <span className="n">{count(data.certificates, 'ISSUED')}</span>
              <span className="l">Certificats émis</span>
            </div>
            <div className="card stat">
              <span className="n">
                {count(data.anchors, 'PENDING') + count(data.anchors, 'SUBMITTED')}
              </span>
              <span className="l">Ancrages en cours</span>
            </div>
            <div className="card stat">
              <span className="n">{data.openSupport}</span>
              <span className="l">Demandes support ouvertes</span>
            </div>
          </div>

          <div className="spacer" />

          <div className="card">
            <h3>File de tâches</h3>
            <div className="row" aria-label="Répartition des tâches par statut">
              {(['PENDING', 'RUNNING', 'DONE', 'FAILED'] as const).map((s) => (
                <span key={s}>
                  <strong>{count(data.jobs, s)}</strong>{' '}
                  <span className="muted small">{s}</span>
                </span>
              ))}
            </div>
          </div>
        </>
      )}
    </AdminGuard>
  );
}