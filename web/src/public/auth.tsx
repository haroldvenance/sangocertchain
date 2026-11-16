import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fieldErr, post } from '../api';
import { useAuth } from '../auth';
import { Alert, ErrorBox, Field } from '../ui';

interface LoginResponse {
  ok?: true;
  mfaRequired?: true;
}

export function LoginPage() {
  const { refresh } = useAuth();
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
      const r = await post<LoginResponse>('/auth/login', {
        email,
        password,
        otp: needOtp ? otp : undefined,
      });
      if (r.mfaRequired) {
        setNeedOtp(true);
        return;
      }
      await refresh();
      nav(sp.get('next') ?? '/app');
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <h2>Connexion</h2>
        <ErrorBox e={err} />

        <Field label="Adresse e-mail">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            required
            autoFocus
          />
        </Field>

        <Field label="Mot de passe">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </Field>

        {needOtp && (
          <Field label="Code à 6 chiffres" hint="Ouvrez votre application d’authentification.">
            <input
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              autoComplete="one-time-code"
              required
              autoFocus
            />
          </Field>
        )}

        <button type="submit" className="btn" style={{ width: '100%' }} disabled={busy}>
          {busy ? 'Connexion…' : needOtp ? 'Valider le code' : 'Se connecter'}
        </button>

        <p className="small" style={{ marginTop: 14 }}>
          <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link> ·{' '}
          <Link to="/inscription">Inscrire mon organisme</Link>
        </p>
      </form>
    </div>
  );
}

const PW_RULES = [
  { test: (p: string) => p.length >= 12, label: '12 caractères minimum' },
  { test: (p: string) => /[A-Z]/.test(p), label: 'une majuscule' },
  { test: (p: string) => /[a-z]/.test(p), label: 'une minuscule' },
  { test: (p: string) => /[0-9]/.test(p), label: 'un chiffre' },
  { test: (p: string) => /[^A-Za-z0-9]/.test(p), label: 'un symbole' },
];

export function RegisterPage() {
  const nav = useNavigate();
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [f, setF] = useState({
    legalName: '',
    tradeName: '',
    organizationType: 'Centre de formation',
    city: '',
    email: '',
    phone: '',
    registrationNumber: '',
    representativeName: '',
    aFirst: '',
    aLast: '',
    aEmail: '',
    aPassword: '',
    terms: false,
  });
  const set = (k: keyof typeof f) => (e: any) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const checks = PW_RULES.map((r) => ({ ...r, ok: r.test(f.aPassword) }));
  const allChecksOk = checks.every((c) => c.ok);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await post('/auth/register-organization', {
        organization: {
          legalName: f.legalName,
          tradeName: f.tradeName || undefined,
          organizationType: f.organizationType,
          countryCode: 'CM',
          city: f.city || undefined,
          email: f.email,
          phone: f.phone || undefined,
          registrationNumber: f.registrationNumber || undefined,
          representativeName: f.representativeName,
        },
        admin: {
          email: f.aEmail,
          password: f.aPassword,
          firstName: f.aFirst,
          lastName: f.aLast,
        },
        acceptTerms: f.terms,
      });
      setDone(true);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="verify-box card">
        <Alert kind="success">Demande enregistrée.</Alert>
        <p>
          Votre organisme est <strong>en cours de validation</strong> par SANGOTECH.
          Connectez-vous pour activer l’authentification à deux facteurs et déposer vos pièces
          justificatives (statuts, immatriculation, pièce d’identité du représentant).
        </p>
        <div className="row">
          <button className="btn" onClick={() => nav('/connexion')}>
            Se connecter
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="verify-box card" onSubmit={submit}>
      <h1>Inscrire mon organisme</h1>
      <p className="muted">
        La validation par SANGOTECH est requise avant toute émission de certificat.
      </p>
      <ErrorBox e={err} />

      <h3 style={{ marginTop: 20 }}>1. Organisme</h3>
      <div className="grid g2">
        <Field label="Raison sociale" error={fieldErr(err, 'organization.legalName')}>
          <input value={f.legalName} onChange={set('legalName')} required name="legalName" />
        </Field>
        <Field label="Nom commercial (facultatif)">
          <input value={f.tradeName} onChange={set('tradeName')} name="tradeName" />
        </Field>
        <Field label="Type d’organisme">
          <select value={f.organizationType} onChange={set('organizationType')}>
            {[
              'Centre de formation',
              'Établissement scolaire',
              'Université / Institut',
              'Entreprise',
              'Association / ONG',
              'Autre',
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Field label="Ville">
          <input value={f.city} onChange={set('city')} name="city" />
        </Field>
        <Field label="E-mail de l’organisme" error={fieldErr(err, 'organization.email')}>
          <input type="email" value={f.email} onChange={set('email')} required name="email" />
        </Field>
        <Field label="Téléphone">
          <input value={f.phone} onChange={set('phone')} name="phone" />
        </Field>
        <Field label="N° d’immatriculation (RCCM / autre)">
          <input
            value={f.registrationNumber}
            onChange={set('registrationNumber')}
            name="registrationNumber"
          />
        </Field>
        <Field label="Représentant légal">
          <input
            value={f.representativeName}
            onChange={set('representativeName')}
            required
            name="representativeName"
          />
        </Field>
      </div>

      <h3 style={{ marginTop: 24 }}>2. Compte administrateur</h3>
      <div className="grid g2">
        <Field label="Prénom">
          <input value={f.aFirst} onChange={set('aFirst')} required name="aFirst" />
        </Field>
        <Field label="Nom">
          <input value={f.aLast} onChange={set('aLast')} required name="aLast" />
        </Field>
        <Field label="E-mail professionnel" error={fieldErr(err, 'admin.email')}>
          <input
            type="email"
            value={f.aEmail}
            onChange={set('aEmail')}
            required
            autoComplete="username"
            name="aEmail"
          />
        </Field>
        <Field
          label="Mot de passe"
          error={fieldErr(err, 'admin.password')}
          hint="Au moins 12 caractères, majuscule, minuscule, chiffre et symbole."
        >
          <input
            type="password"
            value={f.aPassword}
            onChange={set('aPassword')}
            required
            autoComplete="new-password"
            minLength={12}
            name="aPassword"
          />
          {f.aPassword.length > 0 && (
            <ul className="pw-checks">
              {checks.map((c) => (
                <li key={c.label} className={c.ok ? 'ok' : 'ko'}>
                  {c.ok ? '✓' : '○'} {c.label}
                </li>
              ))}
            </ul>
          )}
        </Field>
      </div>

      <label className="check" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={f.terms} onChange={set('terms')} required />
        <span>
          J’accepte les conditions d’utilisation et la politique de confidentialité.
        </span>
      </label>

      <div className="spacer" />
      <button
        type="submit"
        className="btn"
        disabled={busy || !f.terms || !allChecksOk}
        title={!allChecksOk ? 'Le mot de passe ne respecte pas encore toutes les règles.' : undefined}
      >
        {busy ? 'Envoi…' : 'Envoyer ma demande'}
      </button>
    </form>
  );
}