import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { post, setActiveOrg } from '../api';
import { useAuth } from '../auth';
import { Alert, ErrorBox, Field, Loading, Logo, ROLES } from '../ui';
import { ThemeToggle } from '../theme-toggle';
import { qrDataUrl } from '../public/qr';
import { SkipLink } from '../a11y';

export function Shell() {
  const { me, loading, active, can, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  if (loading) return <div className="auth"><Loading /></div>;
  if (!me) return <Navigate to="/connexion" replace />;
  if (me.mustSetupMfa) return <MfaSetup />;

  const L = ({ to, children, end }: { to: string; children: ReactNode; end?: boolean }) => (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => `nav${isActive ? ' active' : ''}`}
      onClick={() => setOpen(false)}
    >
      {children}
    </NavLink>
  );

  return (
    <div className="shell">
      <SkipLink />

      <div className="topbar">
        <span className="row"><Logo size={26} /> <strong>SangoCertChain</strong></span>
        <button
          type="button"
          className="btn ghost"
          style={{ color: '#fff' }}
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={open}
          aria-controls="sidebar"
        >
          ☰
        </button>
      </div>

      <aside className={`side ${open ? 'open' : ''}`} id="sidebar">
        <div className="brand"><Logo /> SangoCertChain</div>

        {me.memberships.length > 1 && (
          <select
            aria-label="Organisme actif"
            value={me.activeOrgId ?? ''}
            onChange={(e) => {
              setActiveOrg(e.target.value);
              location.reload();
            }}
            style={{ marginBottom: 8 }}
          >
            {me.memberships.map((m) => (
              <option key={m.orgId} value={m.orgId}>{m.orgName}</option>
            ))}
          </select>
        )}

        {active && (
          <>
            <div className="sec">{active.orgName}</div>
            <L to="/app" end>Tableau de bord</L>
            {can('certificate.read') && <L to="/app/certificats">Certificats</L>}
            {can('certificate.create') && <L to="/app/certificats/nouveau">Nouveau certificat</L>}
            {(can('csv.import') || can('certificate.approve')) && <L to="/app/lots">Imports CSV</L>}
            {can('beneficiary.read') && <L to="/app/beneficiaires">Bénéficiaires</L>}
            {can('organization.manage_users') && <L to="/app/membres">Équipe</L>}
            {can('billing.read') && <L to="/app/facturation">Crédits & facturation</L>}
            {can('audit.read') && <L to="/app/journal">Journal d’activité</L>}
            {can('organization.manage') && <L to="/app/parametres">Paramètres</L>}
          </>
        )}

        {me.isPlatformAdmin && (
          <>
            <div className="sec">SANGOTECH</div>
            <L to="/app/admin" end>Supervision</L>
            <L to="/app/admin/organismes">Organismes</L>
            <L to="/app/admin/ancrages">Ancrages</L>
            <L to="/app/admin/exploitation">Exploitation</L>
            <L to="/app/admin/support">Support</L>
          </>
        )}

        <div style={{ flex: 1 }} />

        <div className="side-footer">
          <ThemeToggle compact />
          <div className="small" style={{ color: '#B8C8DC' }}>
            {me.user.firstName} {me.user.lastName}
            <br />
            {active ? ROLES[active.role] : 'Plateforme'}
          </div>
          <a
            className="nav"
            href="#"
            onClick={async (e) => {
              e.preventDefault();
              await logout();
              nav('/connexion');
            }}
          >
            Se déconnecter
          </a>
        </div>
      </aside>

      <main className="main" id="main-content" tabIndex={-1}>
        {active && active.orgStatus !== 'VALIDATED' && (
          <Alert kind="warning">
            {active.orgStatus === 'IN_REVIEW' ? (
              <>
                Votre organisme est <strong>en cours de validation</strong> par SANGOTECH.
                Déposez vos pièces justificatives dans <Link to="/app/parametres">Paramètres</Link>.
                L’émission sera disponible après validation.
              </>
            ) : active.orgStatus === 'SUSPENDED' ? (
              'Votre organisme est suspendu. Contactez SANGOTECH.'
            ) : (
              'La demande de votre organisme n’a pas été retenue.'
            )}
          </Alert>
        )}
        <Outlet />
      </main>
    </div>
  );
}

function MfaSetup() {
  const { refresh, logout } = useAuth();
  const [s, setS] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [qr, setQr] = useState('');
  const [otp, setOtp] = useState('');
  const [err, setErr] = useState<unknown>(null);

  useEffect(() => {
    post('/auth/mfa/setup')
      .then(async (r) => {
        setS(r);
        setQr(await qrDataUrl(r.otpauthUrl));
      })
      .catch(setErr);
  }, []);

  return (
    <div className="auth">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await post('/auth/mfa/enable', { otp });
            await refresh();
          } catch (x) {
            setErr(x);
          }
        }}
      >
        <h2>Sécurisez votre compte</h2>
        <p>
          Votre rôle exige l’authentification à deux facteurs. Scannez ce QR code
          avec une application d’authentification (Google Authenticator, Microsoft
          Authenticator, Aegis…).
        </p>
        <ErrorBox e={err} />
        {s && (
          <>
            <div style={{ textAlign: 'center' }}>
              {qr && <img src={qr} alt="QR code d’activation MFA" width={200} height={200} />}
              <div className="mono small">{s.secret}</div>
            </div>
            <div className="spacer" />
            <Field label="Code à 6 chiffres">
              <input
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                required
                autoFocus
              />
            </Field>
            <button type="submit" className="btn" style={{ width: '100%' }}>Activer</button>
          </>
        )}
        <p className="small" style={{ marginTop: 14 }}>
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              logout().then(() => location.assign('/connexion'));
            }}
          >
            Se déconnecter
          </a>
        </p>
      </form>
    </div>
  );
}