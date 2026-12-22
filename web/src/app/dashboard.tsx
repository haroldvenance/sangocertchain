import { Link } from 'react-router-dom';
import { get } from '../api';
import { useAuth } from '../auth';
import {
  Alert, AreaChart, Badge, Donut, Empty, ErrorBox, Icon, Loading, PageHead, StatCard,
  type IconName,
} from '../ui';
import { useAsync } from '../ui/hooks';
import { useTranslation } from '../i18n';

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

function PromoArt() {
  return (
    <svg className="promo-art" viewBox="0 0 220 150" aria-hidden="true">
      <rect x="18" y="14" width="150" height="104" rx="12" fill="var(--color-bg-surface)" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" transform="rotate(-5 93 66)" />
      <g transform="rotate(-5 93 66)" fill="currentColor">
        <rect x="40" y="40" width="70" height="8" rx="4" opacity=".85" />
        <rect x="40" y="58" width="104" height="6" rx="3" opacity=".3" />
        <rect x="40" y="72" width="94" height="6" rx="3" opacity=".3" />
        <rect x="40" y="86" width="60" height="6" rx="3" opacity=".3" />
      </g>
      <circle cx="168" cy="96" r="26" fill="#F59E0B" />
      <circle cx="168" cy="96" r="19" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="2" />
      <path d="m158 96 7 7 13-14" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M154 117 148 144l20-9 20 9-6-27" fill="#F59E0B" opacity=".9" />
    </svg>
  );
}

export function Dashboard() {
  const { can, active } = useAuth();
  const { t, lang, fmtDate } = useTranslation();
  const fr = lang === 'fr';
  const { data, error, loading } = useAsync<DashboardData>(
    (signal) => get('/dashboard', signal),
    [],
  );

  if (loading) return <Loading rows={5} />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;

  const n = (s: string) => data.byStatus.find((x) => x.status === s)?.n ?? 0;
  const pend = data.anchors
    .filter((a) => a.status !== 'CONFIRMED')
    .reduce((s, a) => s + a.n, 0);

  const issued = n('ISSUED');
  const waiting = n('PENDING_APPROVAL');
  const revoked = n('REVOKED');
  const total = data.byStatus.reduce((s, x) => s + x.n, 0);
  const others = Math.max(0, total - issued - waiting - revoked);

  const trend = data.trend.map((x) => x.n);
  const hasTrend = trend.some((v) => v > 0);
  const trendLabels = data.trend.length
    ? [data.trend[0].day, data.trend[Math.floor(data.trend.length / 2)].day, data.trend[data.trend.length - 1].day].map((d) => fmtDate(d))
    : [];

  const quick: { to: string; icon: IconName; label: string; show: boolean }[] = [
    { to: '/app/beneficiaires', icon: 'userPlus', label: fr ? 'Ajouter un bénéficiaire' : 'Add a beneficiary', show: can('beneficiary.manage') },
    { to: '/app/membres', icon: 'users', label: fr ? 'Gérer l’équipe' : 'Manage the team', show: can('organization.manage_users') },
    { to: '/app/facturation', icon: 'card', label: fr ? 'Consulter mes crédits' : 'View my credits', show: can('billing.read') },
    { to: '/app/journal', icon: 'list', label: fr ? 'Journal d’activité' : 'Activity log', show: can('audit.read') },
  ];
  const quickShown = quick.filter((q) => q.show);

  return (
    <>
      {/* En-tête avec Logo Organisme */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
        <div style={{ 
          width: 56, height: 56, borderRadius: 12, 
          background: 'var(--color-bg-subtle)', border: '1px solid var(--color-border)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'hidden', flexShrink: 0
        }}>
          {active?.orgLogo ? (
            <img src={active.orgLogo} alt={active.orgName} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          ) : (
            <Icon name="building" size={28} color="var(--color-primary)" />
          )}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--color-text-heading)' }}>
            {active?.orgName || 'Tableau de bord'}
          </h1>
          <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: 14 }}>
            {fr ? 'Bienvenue sur votre espace organisation' : 'Welcome to your organization workspace'}
          </p>
        </div>
        <div>
           <Link to="/app/parametres" className="btn secondary sm">
             <Icon name="settings" size={16} />
             {fr ? 'Modifier le profil' : 'Edit profile'}
           </Link>
        </div>
      </div>

      {data.credits < 10 && active?.orgStatus === 'VALIDATED' && (
        <Alert kind="warning">
          Il vous reste {data.credits} crédit{data.credits > 1 ? 's' : ''} d’émission. <Link to="/app/facturation">Recharger</Link>
        </Alert>
      )}

      {data.pendingApprovals !== null && data.pendingApprovals > 0 && (
        <Alert kind="info">
          <Link to="/app/certificats?status=PENDING_APPROVAL">
            {data.pendingApprovals} demande(s) attendent votre approbation
          </Link>
        </Alert>
      )}

      <div className="stats">
        <StatCard icon="file" tone="green" value={issued} label={t('issued')} />
        <StatCard icon="eye" tone="violet" value={data.verifications30d} label={fr ? 'Vérifications (30 j)' : 'Verifications (30 d)'} />
        <StatCard icon="layers" tone="blue" value={data.credits} label={t('creditsLeft')} to={can('billing.read') ? '/app/facturation' : undefined} />
        <StatCard icon="clock" tone="amber" value={pend} label={t('pendingProofs')} />
      </div>

      <div className="split">
        <div className="promo">
          <div>
            <h2>{fr ? 'Émettez vos certificats en quelques clics' : 'Issue your certificates in a few clicks'}</h2>
            <p>
              {fr
                ? 'Créez une attestation, un certificat ou importez une liste en masse avec un gabarit Excel.'
                : 'Create an attestation or certificate, or import a whole list with an Excel template.'}
            </p>
            <div className="row">
              {can('certificate.create') && (
                <Link className="btn" to="/app/certificats/nouveau">
                  <Icon name="plus" size={18} />
                  {t('newCert')}
                </Link>
              )}
              {can('csv.import') && (
                <Link className="btn secondary" to="/app/lots">
                  <Icon name="upload" size={18} />
                  {fr ? 'Import en masse' : 'Bulk import'}
                </Link>
              )}
            </div>
          </div>
          <PromoArt />
        </div>

        <div className="card">
          <div className="card-head">
            <h3>{fr ? 'Répartition' : 'Breakdown'}</h3>
          </div>
          {total === 0 ? (
            <Empty>{t('noData')}</Empty>
          ) : (
            <div className="donut-row">
              <Donut
                total={total}
                label="Total"
                segments={[
                  { value: issued, tone: 'green', label: 'Validés' },
                  { value: waiting, tone: 'amber', label: 'En attente' },
                  { value: revoked, tone: 'red', label: 'Révoqués' },
                  { value: others, tone: 'slate', label: 'Autres' },
                ]}
              />
              <ul className="legend">
                <li><span className="dot green" />{fr ? 'Validés' : 'Valid'}<b>{issued}</b></li>
                <li><span className="dot amber" />{fr ? 'En attente' : 'Pending'}<b>{waiting}</b></li>
                <li><span className="dot red" />{fr ? 'Révoqués' : 'Revoked'}<b>{revoked}</b></li>
                {others > 0 && <li><span className="dot slate" />{fr ? 'Autres' : 'Other'}<b>{others}</b></li>}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="spacer" />

      <div className="split">
        <div className="card">
          <div className="card-head">
            <h3>{fr ? 'Derniers certificats' : 'Latest certificates'}</h3>
            {data.recent.length > 0 && (
              <Link className="link-more" to="/app/certificats">
                {fr ? 'Voir tout' : 'View all'} <Icon name="arrowRight" size={14} />
              </Link>
            )}
          </div>
          {data.recent.length === 0 ? (
            <Empty>
              {t('noData')}{' '}
              {can('certificate.create') && (
                <Link to="/app/certificats/nouveau">Créer le premier</Link>
              )}
            </Empty>
          ) : (
            <div className="table-wrap" style={{ boxShadow: 'none' }}>
              <table aria-label={fr ? 'Derniers certificats' : 'Latest certificates'}>
                <thead>
                  <tr>
                    <th scope="col">{fr ? 'Bénéficiaire' : 'Beneficiary'}</th>
                    <th scope="col">{fr ? 'Intitulé' : 'Title'}</th>
                    <th scope="col">Date</th>
                    <th scope="col">{fr ? 'Statut' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent.map((r) => (
                    <tr key={r.id}>
                      <td><Link to={`/app/certificats/${r.id}`}>{r.first_name} {r.last_name}</Link></td>
                      <td>{r.title}</td>
                      <td>{fmtDate(r.created_at)}</td>
                      <td><Badge s={r.business_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head"><h3>{fr ? 'Actions rapides' : 'Quick actions'}</h3></div>
          {quickShown.length === 0 ? (
            <Empty>—</Empty>
          ) : (
            <div className="qa-list">
              {quickShown.map((q) => (
                <Link key={q.to} to={q.to} className="qa">
                  <span className="cell-ico"><Icon name={q.icon} size={17} /></span>
                  {q.label}
                  <Icon name="chevronRight" size={16} className="chev" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="spacer" />

      <div className="card">
        <div className="card-head">
          <h3>{fr ? 'Émissions des 30 derniers jours' : 'Issuances over the last 30 days'}</h3>
        </div>
        {hasTrend ? (
          <AreaChart data={trend} labels={trendLabels} />
        ) : (
          <Empty>{t('noData')}</Empty>
        )}
      </div>
    </>
  );
}