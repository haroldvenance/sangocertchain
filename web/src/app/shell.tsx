import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { get, post, setActiveOrg } from '../api';
import { useAuth, type Me } from '../auth';
import { Alert, Avatar, ErrorBox, Field, Icon, Loading, ROLES, type IconName } from '../ui';
import { ThemeSwitch } from '../theme-toggle';
import { qrDataUrl } from '../public/qr';
import { SkipLink } from '../a11y';
import { useTranslation } from '../i18n';

/** Ferme un popover au clic extérieur ou sur Échap. */
function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, onClose]);
  return ref;
}

interface Notice { id: string; icon: IconName; text: string; to: string; tone: 'amber' | 'red' | 'blue' }

/** Cloche : agrège des alertes réelles (approbations, crédits, ancrages, validations, support). */
function NotificationBell({ me, orgActive }: { me: Me; orgActive: boolean }) {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const [items, setItems] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const loc = useLocation();

  useEffect(() => {
    const c = new AbortController();
    const out: Notice[] = [];
    const jobs: Promise<void>[] = [];
    if (orgActive) {
      jobs.push(
        get<any>('/dashboard', c.signal).then((d) => {
          if (d.pendingApprovals > 0)
            out.push({ id: 'appr', icon: 'clock', tone: 'amber', to: '/app/certificats?status=PENDING_APPROVAL',
              text: fr ? `${d.pendingApprovals} demande(s) attendent votre approbation` : `${d.pendingApprovals} request(s) awaiting your approval` });
          if (typeof d.credits === 'number' && d.credits < 10)
            out.push({ id: 'cred', icon: 'coins', tone: 'red', to: '/app/facturation',
              text: fr ? `Crédits faibles : ${d.credits} restant(s)` : `Low credits: ${d.credits} left` });
          const pend = (d.anchors ?? []).filter((a: any) => a.status !== 'CONFIRMED').reduce((s: number, a: any) => s + a.n, 0);
          if (pend > 0)
            out.push({ id: 'anch', icon: 'anchor', tone: 'blue', to: '/app/certificats',
              text: fr ? `${pend} preuve(s) blockchain en cours` : `${pend} blockchain proof(s) in progress` });
        }).catch(() => undefined),
      );
    }
    if (me.isPlatformAdmin) {
      jobs.push(
        get<any>('/admin/overview', c.signal).then((d) => {
          const n = (rows: any[], s: string) => rows.find((r) => r.status === s)?.n ?? 0;
          if (n(d.organizations, 'IN_REVIEW') > 0)
            out.push({ id: 'org', icon: 'building', tone: 'amber', to: '/app/admin/organismes?status=IN_REVIEW',
              text: fr ? `${n(d.organizations, 'IN_REVIEW')} organisme(s) à valider` : `${n(d.organizations, 'IN_REVIEW')} organization(s) to validate` });
          if (n(d.anchors, 'FAILED') > 0)
            out.push({ id: 'fail', icon: 'alert', tone: 'red', to: '/app/admin/ancrages',
              text: fr ? `${n(d.anchors, 'FAILED')} ancrage(s) en échec` : `${n(d.anchors, 'FAILED')} failed anchor(s)` });
          if (d.openSupport > 0)
            out.push({ id: 'sup', icon: 'lifeBuoy', tone: 'blue', to: '/app/admin/support',
              text: fr ? `${d.openSupport} ticket(s) support ouvert(s)` : `${d.openSupport} open support ticket(s)` });
        }).catch(() => undefined),
      );
    }
    Promise.all(jobs).then(() => { if (!c.signal.aborted) setItems(out); });
    return () => c.abort();
  }, [orgActive, me.isPlatformAdmin, fr, loc.pathname]);

  return (
    <div className="menu-wrap" ref={ref}>
      <button
        type="button"
        className="icon-btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={fr ? `Notifications (${items.length})` : `Notifications (${items.length})`}
      >
        <Icon name="bell" size={20} />
        {items.length > 0 && <span className="bell-dot" aria-hidden="true">{items.length}</span>}
      </button>
      {open && (
        <div className="popover" role="menu">
          <h4>Notifications</h4>
          {items.length === 0 ? (
            <div className="pop-empty">{fr ? 'Rien à signaler pour le moment.' : 'Nothing to report right now.'}</div>
          ) : (
            items.map((n) => (
              <Link key={n.id} to={n.to} className="pop-item" role="menuitem" onClick={() => setOpen(false)}>
                <span className="cell-ico" style={{ color: `var(--tone-${n.tone})` }}><Icon name={n.icon} size={16} /></span>
                <span>{n.text}</span>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function UserMenu({ name, role, onLogout }: { name: string; role: string; onLogout: () => void }) {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="avatar-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open} aria-label={fr ? 'Menu du compte' : 'Account menu'}>
        <Avatar name={name} size={34} />
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="popover" role="menu">
          <div className="user-card">
            <Avatar name={name} size={40} />
            <div className="who">
              <strong>{name}</strong>
              <span>{role}</span>
            </div>
          </div>
          <hr />
          <button type="button" className="pop-item" role="menuitem" onClick={onLogout}>
            <span className="cell-ico ko"><Icon name="logout" size={16} /></span>
            <span>{fr ? 'Se déconnecter' : 'Sign out'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function Shell() {
  const { me, loading, active, can, logout } = useAuth();
  const { t, lang, setLang } = useTranslation();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const fr = lang === 'fr';

  // Le tiroir se referme à chaque navigation, sur Échap, et bloque le défilement du fond.
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  if (loading) return <div className="auth"><Loading /></div>;
  if (!me) return <Navigate to="/connexion" replace />;
  if (me.mustSetupMfa) return <MfaSetup />;

  // `match` : règle d'activation personnalisée (ex. « Certificats » ne doit pas rester
  // allumé sur /nouveau, qui a son propre lien).
  const L = ({ to, icon, children, end, match }: { to: string; icon: IconName; children: ReactNode; end?: boolean; match?: (path: string) => boolean }) => (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => `nav${(match ? match(loc.pathname) : isActive) ? ' active' : ''}`}
    >
      <Icon name={icon} size={19} />
      <span>{children}</span>
    </NavLink>
  );

  const fullName = `${me.user.firstName} ${me.user.lastName}`.trim();
  const roleLabel = active ? ROLES[active.role] ?? active.role : fr ? 'Plateforme' : 'Platform';
  const doLogout = async () => {
    await logout();
    nav('/connexion');
  };

  return (
    <div className="shell">
      <SkipLink />

      {open && <div className="side-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside className={`side ${open ? 'open' : ''}`} id="sidebar" aria-label={fr ? 'Navigation principale' : 'Main navigation'}>
        <Link to="/app" className="brand" aria-label="SangoCertChain">
          <img src="/logo.jpeg" alt="" />
          <span className="brand-txt">
            <strong>SangoCertChain</strong>
            {active && <span className="brand-org" title={active.orgName}>
              <small>{active.orgName}</small>
              {active.orgLogo && <img src={active.orgLogo} alt="" />}
            </span>}
          </span>
        </Link>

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
            <div className="sec" title={active.orgName}>{fr ? 'Mon organisme' : 'My organization'}</div>
            <L to="/app" icon="grid" end>{t('dashboard')}</L>
            {can('certificate.read') && <L to="/app/certificats" icon="file" match={(p) => p.startsWith('/app/certificats') && p !== '/app/certificats/nouveau'}>{t('certificates')}</L>}
            {can('certificate.create') && <L to="/app/certificats/nouveau" icon="filePlus">{t('newCert')}</L>}
            {(can('csv.import') || can('certificate.approve')) && <L to="/app/lots" icon="fileCsv">{t('batches')}</L>}
            {can('beneficiary.read') && <L to="/app/beneficiaires" icon="building">{t('beneficiaries')}</L>}
            {can('organization.manage_users') && <L to="/app/membres" icon="users">{t('members')}</L>}
            {can('billing.read') && <L to="/app/facturation" icon="card">{t('billing')}</L>}
            {can('audit.read') && <L to="/app/journal" icon="list">{t('audit')}</L>}
            {can('organization.manage') && <L to="/app/parametres" icon="settings">{t('settings')}</L>}
          </>
        )}

        {me.isPlatformAdmin && (
          <>
            <div className="sec">{fr ? 'Administration' : 'Administration'}</div>
            <L to="/app/admin" icon="activity" end>{t('admin')}</L>
            <L to="/app/admin/organismes" icon="landmark">{t('orgs')}</L>
            <L to="/app/admin/ancrages" icon="anchor">{t('anchors')}</L>
            <L to="/app/admin/identites" icon="users">{fr ? 'Identités' : 'Identities'}</L>
            <L to="/app/admin/paiements" icon="card">{fr ? 'Paiements' : 'Payments'}</L>
            <L to="/app/admin/exploitation" icon="server">{t('ops')}</L>
            <L to="/app/admin/support" icon="lifeBuoy">{t('support')}</L>
          </>
        )}

        <div style={{ flex: 1 }} />

        <div className="side-footer">
          <div className="side-prefs">
            <ThemeSwitch />
            <select
              className="lang-select"
              aria-label={t('language')}
              value={lang}
              onChange={(e) => setLang(e.target.value === 'en' ? 'en' : 'fr')}
            >
              <option value="fr">FR</option>
              <option value="en">EN</option>
            </select>
          </div>
          <div className="user-card">
            <Avatar name={fullName} size={38} />
            <div className="who">
              <strong>{fullName}</strong>
              <span>{roleLabel}</span>
            </div>
          </div>
          <a
            className="logout"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              doLogout();
            }}
          >
            <Icon name="logout" size={18} />
            {t('logout')}
          </a>
        </div>
      </aside>

      <div className="shell-col">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setOpen(!open)}
              aria-label={open ? (fr ? 'Fermer le menu' : 'Close menu') : fr ? 'Ouvrir le menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="sidebar"
            >
              <Icon name={open ? 'x' : 'menu'} size={22} />
            </button>
            <img src="/logo.jpeg" alt="SangoCertChain" />
          </div>
          <div className="topbar-right">
            <NotificationBell me={me} orgActive={!!active} />
            <UserMenu name={fullName} role={roleLabel} onLogout={doLogout} />
          </div>
        </header>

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
