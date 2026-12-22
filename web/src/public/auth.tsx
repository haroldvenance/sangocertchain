import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fieldErr, post } from '../api';
import { useAuth } from '../auth';
import { Alert, ErrorBox, Field } from '../ui';
import { useTranslation } from '../i18n';

export function LoginPage() {
  const { refresh } = useAuth();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [needOtp, setNeedOtp] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await post<any>('/auth/login', { email, password, otp: needOtp ? otp : undefined });
      if (r.mfaRequired) { setNeedOtp(true); return; }
      await refresh();
      nav(sp.get('next') ?? '/app');
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <h2>{t('login')}</h2>
        <ErrorBox e={err} />
        <Field label={t('email')}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus maxLength={100} />
        </Field>
        <Field label={t('password')}>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required maxLength={100} />
        </Field>
        {needOtp && (
          <Field label="Code à 6 chiffres" hint="Ouvrez votre application d’authentification.">
            <input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} autoComplete="one-time-code" required autoFocus />
          </Field>
        )}
        <button type="submit" className="btn" style={{ width: '100%' }} disabled={busy}>
          {busy ? '...' : needOtp ? 'Valider' : t('submit')}
        </button>
        <p className="small" style={{ marginTop: 14 }}>
          <Link to="/mot-de-passe-oublie">{t('forgotPw')}</Link> · <Link to="/inscription">{t('registerOrg')}</Link>
        </p>
        <p className="small muted" style={{ marginTop: 10 }}>
          Vous êtes bénéficiaire d’un certificat ? <Link to="/espace/connexion">Accédez à votre espace personnel</Link>
        </p>
      </form>
    </div>
  );
}

export function RegisterPage() {
  const nav = useNavigate();
  const { t } = useTranslation();
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [f, setF] = useState({
    legalName: '', tradeName: '', organizationType: 'Centre de formation', city: '', email: '', phone: '',
    registrationNumber: '', representativeName: '', aFirst: '', aLast: '', aEmail: '', aPassword: '', terms: false,
  });
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const PW_RULES = [
    { test: (p: string) => p.length >= 12, label: t('rule_length') },
    { test: (p: string) => /[A-Z]/.test(p), label: t('rule_upper') },
    { test: (p: string) => /[a-z]/.test(p), label: t('rule_lower') },
    { test: (p: string) => /[0-9]/.test(p), label: t('rule_digit') },
    { test: (p: string) => /[^A-Za-z0-9]/.test(p), label: t('rule_special') },
  ];
  const checks = PW_RULES.map((r) => ({ ...r, ok: r.test(f.aPassword) }));
  const allChecksOk = checks.every((c) => c.ok);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await post('/auth/register-organization', {
        organization: {
          legalName: f.legalName, tradeName: f.tradeName || undefined, organizationType: f.organizationType,
          countryCode: 'CM', city: f.city || undefined, email: f.email, phone: f.phone || undefined,
          registrationNumber: f.registrationNumber || undefined, representativeName: f.representativeName,
        },
        admin: { email: f.aEmail, password: f.aPassword, firstName: f.aFirst, lastName: f.aLast },
        acceptTerms: f.terms,
      });
      setDone(true);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="verify-box card">
        <Alert kind="success">Demande enregistrée.</Alert>
        <p>Votre organisme est <strong>en cours de validation</strong>. Connectez-vous pour activer le MFA et déposer vos pièces.</p>
        <button className="btn" onClick={() => nav('/connexion')}>Se connecter</button>
      </div>
    );
  }

  return (
    <form className="verify-box card" onSubmit={submit}>
      <h1>{t('registerOrg')}</h1>
      <p className="muted">La validation par SANGOTECH est requise avant toute émission.</p>
      <ErrorBox e={err} />

      <h3 style={{ marginTop: 20 }}>1. Organisme</h3>
      <div className="grid g2">
        <Field label={t('legalName')} error={fieldErr(err, 'organization.legalName')}>
          <input value={f.legalName} onChange={set('legalName')} required name="legalName" maxLength={150} />
        </Field>
        <Field label={t('tradeName')}>
          <input value={f.tradeName} onChange={set('tradeName')} name="tradeName" maxLength={150} />
        </Field>
        <Field label={t('orgType')}>
          <select value={f.organizationType} onChange={set('organizationType')}>
            {['Centre de formation', 'Établissement scolaire', 'Université / Institut', 'Entreprise', 'Association / ONG', 'Autre'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
        <Field label={t('city')}><input value={f.city} onChange={set('city')} name="city" maxLength={100} /></Field>
        <Field label={t('orgEmail')} error={fieldErr(err, 'organization.email')}>
          <input type="email" value={f.email} onChange={set('email')} required name="email" maxLength={100} />
        </Field>
        <Field label={t('phone')}><input value={f.phone} onChange={set('phone')} name="phone" maxLength={20} /></Field>
        <Field label={t('regNum')}><input value={f.registrationNumber} onChange={set('registrationNumber')} name="registrationNumber" maxLength={50} /></Field>
        <Field label={t('repName')}><input value={f.representativeName} onChange={set('representativeName')} required name="representativeName" maxLength={100} /></Field>
      </div>

      <h3 style={{ marginTop: 24 }}>2. {t('adminAccount')}</h3>
      <div className="grid g2">
        <Field label={t('firstName')}><input value={f.aFirst} onChange={set('aFirst')} required name="aFirst" maxLength={50} /></Field>
        <Field label={t('lastName')}><input value={f.aLast} onChange={set('aLast')} required name="aLast" maxLength={50} /></Field>
        <Field label={t('email')} error={fieldErr(err, 'admin.email')}>
          <input type="email" value={f.aEmail} onChange={set('aEmail')} required autoComplete="username" name="aEmail" maxLength={100} />
        </Field>
        <Field label={t('password')} error={fieldErr(err, 'admin.password')}>
          <input type="password" value={f.aPassword} onChange={set('aPassword')} required autoComplete="new-password" minLength={12} name="aPassword" maxLength={100} />
          {f.aPassword.length > 0 && (
            <ul className="pw-checks">
              {checks.map((c) => <li key={c.label} className={c.ok ? 'ok' : 'ko'}>{c.ok ? '✓' : '○'} {c.label}</li>)}
            </ul>
          )}
        </Field>
      </div>

      <label className="check" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={f.terms} onChange={set('terms')} required />
        <span>{t('acceptTerms')}</span>
      </label>

      <div className="spacer" />
      <button type="submit" className="btn" disabled={busy || !f.terms || !allChecksOk}>
        {busy ? 'Envoi…' : t('submit')}
      </button>
    </form>
  );
}