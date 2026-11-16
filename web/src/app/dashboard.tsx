import { Link } from 'react-router-dom';
import { get } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Empty, ErrorBox, Loading, PageHead } from '../ui';
import { useAsync } from '../ui/hooks';

interface DashboardData {
  byStatus: { status: string; n: number }[];
  anchors: { status: string; n: number }[];
  trend: { day: string; n: number }[];
  verifications30d: number;
  pendingApprovals: number | null;
  credits: number;
  recent: {
    id: string;
    public_id?: string;
    title: string;
    business_status: string;
    created_at: string;
    first_name: string;
    last_name: string;
  }[];
}

export function Dashboard() {
  const { can, active } = useAuth();
  const { data, error, loading } = useAsync<DashboardData>(
    (signal) => get('/dashboard', signal),
    [],
  );

  if (loading) return <Loading rows={5} />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;

  const n = (s: string) => data.byStatus.find((x) => x.status === s)?.n ?? 0;
  const max = Math.max(1, ...data.trend.map((t) => t.n));
  const pend = data.anchors
    .filter((a) => a.status !== 'CONFIRMED')
    .reduce((s, a) => s + a.n, 0);

  return (
    <>
      <PageHead title="Tableau de bord" sub={active?.orgName}>
        {can('certificate.create') && (
          <Link className="btn" to="/app/certificats/nouveau">Nouveau certificat</Link>
        )}
      </PageHead>

      {data.credits < 10 && active?.orgStatus === 'VALIDATED' && (
        <Alert kind="warning">
          Il vous reste {data.credits} crédit{data.credits > 1 ? 's' : ''} d’émission.
          Contactez SANGOTECH pour recharger.
        </Alert>
      )}

      {data.pendingApprovals !== null && data.pendingApprovals > 0 && (
        <Alert kind="info">
          <Link to="/app/certificats?status=PENDING_APPROVAL">
            {data.pendingApprovals} demande(s) attendent votre approbation
          </Link>
        </Alert>
      )}

      <div className="grid g4">
        <div className="card stat">
          <span className="n">{n('ISSUED')}</span>
          <span className="l">Certificats émis</span>
        </div>
        <div className="card stat">
          <span className="n">{data.credits}</span>
          <span className="l">Crédits restants</span>
        </div>
        <div className="card stat">
          <span className="n">{data.verifications30d}</span>
          <span className="l">Vérifications (30 j)</span>
        </div>
        <div className="card stat">
          <span className="n">{pend}</span>
          <span className="l">Preuves en cours</span>
        </div>
      </div>

      <div className="spacer" />

      <div className="grid g2">
        <div className="card">
          <h3>Émissions des 30 derniers jours</h3>
          {data.trend.every((t) => t.n === 0) ? (
            <Empty>Aucune émission sur la période.</Empty>
          ) : (
            <div className="bars" role="img" aria-label="Histogramme des émissions">
              {data.trend.map((t) => (
                <span
                  key={t.day}
                  title={`${t.day} : ${t.n}`}
                  style={{ height: `${Math.max(3, (t.n / max) * 100)}%` }}
                />
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h3>Dernières activités</h3>
          {data.recent.length === 0 ? (
            <Empty>
              Aucun certificat pour l’instant.{' '}
              {can('certificate.create') && (
                <Link to="/app/certificats/nouveau">Créer le premier</Link>
              )}
            </Empty>
          ) : (
            data.recent.map((r) => (
              <div
                key={r.id}
                className="row between"
                style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}
              >
                <Link to={`/app/certificats/${r.id}`}>
                  {r.first_name} {r.last_name} — {r.title}
                </Link>
                <Badge s={r.business_status} />
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}