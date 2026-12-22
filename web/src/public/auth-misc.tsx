import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api';
import { useAsync } from '../ui/hooks';
import { Alert, ErrorBox, Field } from '../ui';
import { useTranslation } from '../i18n';

export function ForgotPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const { t } = useTranslation();

  return (
    <div className="auth">
      <form className="card" onSubmit={async (e) => {
        e.preventDefault(); setErr(null);
        try { await post('/auth/password/forgot', { email }); setSent(true); } catch (x) { setErr(x); }
      }}>
        <h2>{t('forgotPwTitle')}</h2>
        <ErrorBox e={err} />
        {sent ? <Alert kind="success">Si ce compte existe, un lien de réinitialisation vient d’être envoyé.</Alert> : (
          <>
            <Field label={t('email')}>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="username" maxLength={100} />
            </Field>
            <button type="submit" className="btn">{t('sendLink')}</button>
          </>
        )}
        <p className="small" style={{ marginTop: 14 }}><Link to="/connexion">{t('backToLogin')}</Link></p>
      </form>
    </div>
  );
}

export function ResetPage() {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const { t } = useTranslation();

  return (
    <div className="auth">
      <form className="card" onSubmit={async (e) => {
        e.preventDefault(); setErr(null);
        try { await post('/auth/password/reset', { token, password: pw }); nav('/connexion'); } catch (x) { setErr(x); }
      }}>
        <h2>{t('resetPwTitle')}</h2>
        <ErrorBox e={err} />
        <Field label={t('password')} hint="12 caractères min., majuscule, minuscule, chiffre et symbole.">
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={12} required autoComplete="new-password" maxLength={100} />
        </Field>
        <button type="submit" className="btn">{t('save')}</button>
      </form>
    </div>
  );
}

export function InvitationPage() {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const { data, error } = useAsync<any>((signal) => get(`/auth/invitation/${token}`, signal), [token]);
  const [f, setF] = useState({ firstName: '', lastName: '', password: '' });
  const [err, setErr] = useState<unknown>(null);
  const { t } = useTranslation();

  return (
    <div className="auth">
      <form className="card" onSubmit={async (e) => {
        e.preventDefault(); setErr(null);
        try { await post(`/auth/invitation/${token}/accept`, { firstName: f.firstName || undefined, lastName: f.lastName || undefined, password: f.password || undefined }); nav('/connexion'); } catch (x) { setErr(x); }
      }}>
        <h2>{t('joinOrg')}</h2>
        <ErrorBox e={error ?? err} />
        {data && (
          <>
            <p>Vous êtes invité(e) à rejoindre <strong>{data.organization}</strong> ({data.email}).</p>
            <div className="grid g2">
              <Field label={t('firstName')}><input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} maxLength={50} /></Field>
              <Field label={t('lastName')}><input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} maxLength={50} /></Field>
            </div>
            <Field label={t('password')} hint="Laissez vide si vous avez déjà un compte.">
              <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" minLength={12} maxLength={100} />
            </Field>
            <button type="submit" className="btn">{t('submit')}</button>
          </>
        )}
      </form>
    </div>
  );
}