import { Link } from 'react-router-dom';
import { get } from '../../api';
import { useAsync } from '../../ui/hooks';
import { Alert, ErrorBox, Icon, Loading, PageHead, StatCard } from '../../ui';
import { AdminGuard } from './guard';
import { WalletWidget } from './wallet-widget';
import { useTranslation } from '../../i18n';

interface OverviewData {
  organizations: { status: string; n: number }[];
  certificates: { status: string; n: number }[];
  anchors: { status: string; n: number }[];
  jobs: { status: string; n: number }[];
  openSupport: number;
  pendingPaymentProofs: number;
}

const count = (rows: { status: string; n: number }[], s: string) =>
  rows.find((r) => r.status === s)?.n ?? 0;

export function AdminOverview() {
  const { data, error, loading } = useAsync<OverviewData>(
    (s) => get('/admin/overview', s),
    [],
  );
  const { t } = useTranslation();

  return (
    <AdminGuard>
      <PageHead title={t('admin')} sub="Vue d’ensemble de la plateforme SangoCertChain." />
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
          {data.pendingPaymentProofs > 0 && (
            <Alert kind="warning">
              <Link to="/app/admin/paiements">{data.pendingPaymentProofs} preuve(s) de paiement MTN MoMo à vérifier</Link>
            </Alert>
          )}

          <div className="stats">
            <StatCard icon="landmark" tone="violet" value={count(data.organizations, 'VALIDATED')} label={`${t('orgs')} actifs`} to="/app/admin/organismes?status=VALIDATED" />
            <StatCard icon="file" tone="green" value={count(data.certificates, 'ISSUED')} label={`${t('certificates')} émis`} />
            <StatCard icon="layers" tone="blue" value={count(data.anchors, 'PENDING') + count(data.anchors, 'SUBMITTED')} label={`${t('anchors')} en cours`} to="/app/admin/ancrages" />
            <StatCard icon="lifeBuoy" tone="amber" value={data.openSupport} label={`${t('support')} ouverts`} to="/app/admin/support" />
          </div>

          <div className="split even">
            <WalletWidget />

            <div className="card">
              <div className="card-head">
                <h3>File de tâches</h3>
                <span className={`health${count(data.jobs, 'FAILED') > 0 ? ' warn' : ''}`}>
                  {count(data.jobs, 'FAILED') > 0 ? 'À surveiller' : 'Bonne santé'}
                </span>
              </div>
              <div className="queue" role="group" aria-label="Répartition des tâches par statut">
                {([
                  ['PENDING', 'En attente', 'clock', 'violet'],
                  ['RUNNING', 'En cours', 'refresh', 'blue'],
                  ['DONE', 'Terminées', 'checkCircle', 'green'],
                  ['FAILED', 'Échouées', 'xCircle', 'red'],
                ] as const).map(([s, label, ico, tone]) => (
                  <div key={s} className="q" style={{ ['--tone' as any]: `var(--tone-${tone})` }}>
                    <span className="ring"><Icon name={ico} size={18} /></span>
                    <strong>{count(data.jobs, s)}</strong>
                    <span className="l">{label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="spacer" />

          <div className="card">
            <div className="card-head"><h3>État des alertes</h3></div>
            <div className="alert-rows">
              {([
                ['Ancrages en échec', count(data.anchors, 'FAILED'), 'danger', '/app/admin/ancrages'],
                ['Tâches échouées', count(data.jobs, 'FAILED'), 'danger', '/app/admin/exploitation'],
                ['Organismes à valider', count(data.organizations, 'IN_REVIEW'), 'warning', '/app/admin/organismes?status=IN_REVIEW'],
                ['Tickets support ouverts', data.openSupport, 'warning', '/app/admin/support'],
              ] as const).map(([label, n, kind, to]) => (
                <div key={label} className="alert-row">
                  <Link to={to}>{label}</Link>
                  {n === 0 ? (
                    <span className="badge success">Normale</span>
                  ) : (
                    <span className={`badge ${kind}`}>{n} à traiter</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </AdminGuard>
  );
}
