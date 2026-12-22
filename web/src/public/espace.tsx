import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiError, download, fieldErr, get, post } from '../api';
import { Alert, Avatar, Badge, Empty, ErrorBox, Field, Icon, Loading, StatCard } from '../ui';
import { useAsync, useToast } from '../ui/hooks';
import { useTranslation } from '../i18n';
import { PdfPreview } from '../ui/pdf-preview';

/**
 * Espace personnel du BÉNÉFICIAIRE (distinct de l'espace des organismes).
 * Un identifiant unique (ex. BEN-000123) est lié à une seule personne (nom complet).
 * L'accès est créé par l'organisme ; le bénéficiaire active son compte via un lien d'invitation.
 * Contrat d'API : voir docs/BACKEND-CONTRACT.md (section « Espace bénéficiaire »).
 */

interface PortalMe {
  identifier: string;
  firstName: string;
  lastName: string;
  email: string | null;
}
interface PortalCert {
  id: string;
  publicId: string;
  title: string;
  typeName: string;
  organizationName: string;
  issueDate: string;
  status: string; // ISSUED | REVOKED | REPLACED …
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------
export function EspaceLoginPage() {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const nav = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await post('/portal/auth/login', { identifier: identifier.trim().toUpperCase(), password });
      nav('/espace');
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <h2>{fr ? 'Mon espace bénéficiaire' : 'My beneficiary space'}</h2>
        <p className="muted small">
          {fr
            ? 'Retrouvez et téléchargez vos certificats avec votre identifiant personnel.'
            : 'Find and download your certificates with your personal identifier.'}
        </p>
        <ErrorBox e={err} />
        <Field label={fr ? 'Identifiant' : 'Identifier'} htmlFor="esp-id" hint={fr ? 'Ex. BEN-000123 (reçu dans votre invitation)' : 'E.g. BEN-000123 (from your invitation)'}>
          <input id="esp-id" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required autoFocus maxLength={40} placeholder="BEN-000123" />
        </Field>
        <Field label={fr ? 'Mot de passe' : 'Password'} htmlFor="esp-pw">
          <input id="esp-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required maxLength={100} />
        </Field>
        <button type="submit" className="btn block" disabled={busy}>
          {busy ? '…' : fr ? 'Se connecter' : 'Log in'}
        </button>
        <p className="small muted" style={{ marginTop: 14 }}>
          {fr
            ? 'Pas encore d’accès ? Demandez une invitation à votre organisme.'
            : 'No access yet? Ask your organization for an invitation.'}
        </p>
        <p className="small"><Link to="/espace/mot-de-passe-oublie">{fr ? 'Mot de passe oublié ?' : 'Forgot password?'}</Link></p>
        <p className="small">
          <Link to="/connexion">{fr ? 'Vous représentez un organisme ? Connexion organisme' : 'Organization? Organization login'}</Link>
        </p>
      </form>
    </div>
  );
}

export function EspaceForgotPage() {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const [identifier, setIdentifier] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await post('/portal/auth/password/forgot', { identifier: identifier.trim().toUpperCase() }); setSent(true); }
    catch (x) { setErr(x); }
    finally { setBusy(false); }
  };
  return <div className="auth"><form className="card" onSubmit={submit}>
    <h2>{fr ? 'Mot de passe oublié' : 'Forgot password'}</h2>
    <ErrorBox e={err} />
    {sent ? <Alert kind="success">{fr ? 'Si un compte actif correspond à cet identifiant, un lien de réinitialisation sera envoyé à son adresse e-mail.' : 'If an active account matches this identifier, a reset link will be sent to its email address.'}</Alert> : <>
      <Field label={fr ? 'Identifiant bénéficiaire' : 'Beneficiary identifier'} htmlFor="portal-forgot-id">
        <input id="portal-forgot-id" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required maxLength={40} placeholder="BEN-000123" autoFocus />
      </Field>
      <button type="submit" className="btn" disabled={busy}>{busy ? '…' : fr ? 'Envoyer le lien' : 'Send reset link'}</button>
    </>}
    <p className="small" style={{ marginTop: 14 }}><Link to="/espace/connexion">{fr ? 'Retour à la connexion bénéficiaire' : 'Back to beneficiary login'}</Link></p>
  </form></div>;
}

export function EspaceResetPage() {
  const { token = '' } = useParams();
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await post('/portal/auth/password/reset', { token, password }); nav('/espace/connexion'); }
    catch (x) { setErr(x); }
    finally { setBusy(false); }
  };
  return <div className="auth"><form className="card" onSubmit={submit}>
    <h2>{fr ? 'Choisir un nouveau mot de passe' : 'Choose a new password'}</h2>
    <ErrorBox e={err} />
    <Field label={fr ? 'Nouveau mot de passe' : 'New password'} hint={fr ? '12 caractères minimum avec majuscule, minuscule, chiffre et symbole.' : 'At least 12 characters with upper and lower case, a digit, and a symbol.'}>
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={12} maxLength={100} autoComplete="new-password" autoFocus />
    </Field>
    <button type="submit" className="btn" disabled={busy}>{busy ? '…' : fr ? 'Réinitialiser le mot de passe' : 'Reset password'}</button>
  </form></div>;
}

// ---------------------------------------------------------------------------
// Activation du compte (lien d'invitation)
// ---------------------------------------------------------------------------
export function EspaceActivationPage() {
  const { token = '' } = useParams();
  const { t, lang } = useTranslation();
  const fr = lang === 'fr';
  const nav = useNavigate();
  const { data, error, loading } = useAsync<{ identifier: string; fullName: string; organization: string }>(
    (s) => get(`/portal/auth/activation/${token}`, s),
    [token],
  );
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const rules = [
    { ok: pw.length >= 12, label: t('rule_length') },
    { ok: /[A-Z]/.test(pw), label: t('rule_upper') },
    { ok: /[a-z]/.test(pw), label: t('rule_lower') },
    { ok: /[0-9]/.test(pw), label: t('rule_digit') },
    { ok: /[^A-Za-z0-9]/.test(pw), label: t('rule_special') },
  ];
  const valid = rules.every((r) => r.ok) && pw === pw2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setErr(null);
    try {
      await post('/portal/auth/activate', { token, password: pw });
      nav('/espace');
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="auth"><Loading /></div>;
  if (error || !data)
    return (
      <div className="auth">
        <div className="card">
          <h2>{fr ? 'Lien invalide ou expiré' : 'Invalid or expired link'}</h2>
          <ErrorBox e={error} />
          <p className="muted">
            {fr ? 'Demandez une nouvelle invitation à votre organisme.' : 'Ask your organization for a new invitation.'}
          </p>
          <Link className="btn secondary" to="/espace/connexion">{fr ? 'Aller à la connexion' : 'Go to login'}</Link>
        </div>
      </div>
    );

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <h2>{fr ? 'Activez votre espace' : 'Activate your space'}</h2>
        <p>
          {fr ? 'Bonjour' : 'Hello'} <strong>{data.fullName}</strong>, {data.organization}{' '}
          {fr ? 'vous a créé un accès personnel.' : 'created a personal access for you.'}
        </p>
        <div className="file-pill">
          <span className="cell-ico"><Icon name="key" size={18} /></span>
          <div className="meta">
            <span className="muted small">{fr ? 'Votre identifiant (à conserver)' : 'Your identifier (keep it)'}</span>
            <strong className="mono">{data.identifier}</strong>
          </div>
        </div>
        <ErrorBox e={err} />
        <Field label={fr ? 'Choisissez un mot de passe' : 'Choose a password'} htmlFor="act-pw" error={fieldErr(err, 'password')}>
          <input id="act-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" required minLength={12} maxLength={100} autoFocus />
          {pw.length > 0 && (
            <ul className="pw-checks">
              {rules.map((r) => <li key={r.label} className={r.ok ? 'ok' : 'ko'}>{r.ok ? '✓' : '○'} {r.label}</li>)}
            </ul>
          )}
        </Field>
        <Field
          label={fr ? 'Confirmez le mot de passe' : 'Confirm the password'}
          htmlFor="act-pw2"
          error={pw2 && pw !== pw2 ? (fr ? 'Les mots de passe ne correspondent pas.' : 'Passwords do not match.') : undefined}
        >
          <input id="act-pw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required maxLength={100} />
        </Field>
        <button type="submit" className="btn block" disabled={busy || !valid}>
          {busy ? '…' : fr ? 'Activer mon compte' : 'Activate my account'}
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mon espace : mes certificats
// ---------------------------------------------------------------------------
export function EspacePage() {
  const { lang, fmtDate } = useTranslation();
  const fr = lang === 'fr';
  const nav = useNavigate();
  const { show } = useToast();
  const me = useAsync<PortalMe>((s) => get('/portal/me', s), []);
  const certs = useAsync<{ items: PortalCert[] }>((s) => get('/portal/certificates', s), []);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [org, setOrg] = useState<string>(''); // filtre par organisme émetteur

  // Non connecté → page de connexion bénéficiaire
  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/espace/connexion" replace />;
  if (me.loading) return <div className="space"><Loading rows={4} /></div>;
  if (me.error || !me.data) return <div className="space"><ErrorBox e={me.error} /></div>;

  const u = me.data;
  const all = certs.data?.items ?? [];
  // Une seule fiche pour toute la plateforme : les certificats de TOUS les organismes arrivent ici.
  const orgs = Array.from(new Set(all.map((c) => c.organizationName))).sort();
  const items = org ? all.filter((c) => c.organizationName === org) : all;
  const valid = all.filter((c) => c.status === 'ISSUED').length;
  const fullName = `${u.firstName} ${u.lastName}`;

  const logout = async () => {
    await post('/portal/auth/logout').catch(() => undefined);
    nav('/espace/connexion');
  };

  const share = async (c: PortalCert) => {
    const url = `${location.origin}/verify/${c.publicId}`;
    try {
      await navigator.clipboard.writeText(url);
      show(fr ? 'Lien de vérification copié.' : 'Verification link copied.', 'success');
    } catch {
      show(url, 'info');
    }
  };

  return (
    <div className="space">
      <div className="space-head">
        <Avatar name={fullName} size={56} />
        <div className="who">
          <h1>{fr ? 'Bonjour' : 'Hello'}, {u.firstName}</h1>
          <span className="id-chip"><Icon name="key" size={13} />{u.identifier}</span>
        </div>
        <button type="button" className="btn secondary sm" onClick={logout}>
          <Icon name="logout" size={16} />
          {fr ? 'Se déconnecter' : 'Log out'}
        </button>
      </div>

      <div className="stats s3">
        <StatCard icon="award" tone="violet" value={all.length} label={fr ? 'Mes certificats' : 'My certificates'} />
        <StatCard icon="checkCircle" tone="green" value={valid} label={fr ? 'Valides' : 'Valid'} />
        <StatCard icon="landmark" tone="blue" value={orgs.length} label={fr ? 'Organismes' : 'Organizations'} />
      </div>

      {orgs.length > 1 && (
        <div className="tabs" role="group" aria-label={fr ? 'Filtrer par organisme' : 'Filter by organization'}>
          <button type="button" aria-selected={org === ''} onClick={() => setOrg('')}>{fr ? 'Tous' : 'All'}</button>
          {orgs.map((o) => (
            <button key={o} type="button" aria-selected={org === o} onClick={() => setOrg(o)}>{o}</button>
          ))}
        </div>
      )}

      <ErrorBox e={certs.error ?? err} />
      {certs.loading ? (
        <Loading rows={3} />
      ) : items.length === 0 ? (
        <div className="card">
          <Empty>{fr ? 'Aucun certificat n’est encore associé à votre nom.' : 'No certificate is associated with your name yet.'}</Empty>
        </div>
      ) : (
        <div className="col">
          {items.map((c) => (
            <div className="card cert-card" key={c.id}>
              <span className="cell-ico"><Icon name="award" size={22} /></span>
              <div className="body">
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <strong>{c.title}</strong>
                    <div className="muted small">
                      {c.organizationName} · {c.typeName} · {fmtDate(c.issueDate)}
                    </div>
                    <div className="mono muted">{c.publicId}</div>
                  </div>
                  <Badge s={c.status} />
                </div>
                {c.status !== 'ISSUED' && (
                  <Alert kind="warning">
                    {fr ? 'Ce certificat n’est plus valide (révoqué ou remplacé).' : 'This certificate is no longer valid (revoked or replaced).'}
                  </Alert>
                )}
                <div className="actions">
                  <button
                    type="button"
                    className="btn secondary sm"
                    aria-expanded={previewId === c.id}
                    onClick={() => setPreviewId((id) => id === c.id ? null : c.id)}
                  >
                    {previewId === c.id ? (fr ? 'Fermer l’aperçu' : 'Close preview') : (fr ? 'Aperçu complet' : 'Full preview')}
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    disabled={busyId === c.id}
                    onClick={async () => {
                      setBusyId(c.id);
                      setErr(null);
                      try {
                        await download(`/portal/certificates/${c.id}/document`, `${c.publicId}.pdf`);
                      } catch (x) {
                        setErr(x);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <Icon name="download" size={16} />
                    {fr ? 'Télécharger' : 'Download'}
                  </button>
                  <Link className="btn secondary sm" to={`/verify/${c.publicId}`}>
                    <Icon name="shieldCheck" size={16} />
                    {fr ? 'Page de vérification' : 'Verification page'}
                  </Link>
                  <button type="button" className="btn secondary sm" onClick={() => share(c)}>
                    <Icon name="link" size={16} />
                    {fr ? 'Copier le lien' : 'Copy link'}
                  </button>
                </div>
                {previewId === c.id && (
                  <PdfPreview
                    title={`${c.title} — aperçu complet`}
                    src={`/api/portal/certificates/${encodeURIComponent(c.id)}/preview`}
                    className="portal-certificate-preview"
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
