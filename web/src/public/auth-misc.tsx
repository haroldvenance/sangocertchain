import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api';
import { useAsync } from '../ui/hooks';
import { Alert, ErrorBox, Field } from '../ui';

export function ForgotPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  return (
    <div className="auth">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await post('/auth/password/forgot', { email });
            setSent(true);
          } catch (x) {
            setErr(x);
          }
        }}
      >
        <h2>Mot de passe oublié</h2>
        <ErrorBox e={err} />
        {sent ? (
          <Alert kind="success">
            Si ce compte existe, un lien de réinitialisation vient d’être envoyé.
          </Alert>
        ) : (
          <>
            <Field label="Adresse e-mail">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                autoComplete="username"
              />
            </Field>
            <button type="submit" className="btn">
              Envoyer le lien
            </button>
          </>
        )}
        <p className="small" style={{ marginTop: 14 }}>
          <Link to="/connexion">← Retour à la connexion</Link>
        </p>
      </form>
    </div>
  );
}

export function ResetPage() {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<unknown>(null);

  return (
    <div className="auth">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await post('/auth/password/reset', { token, password: pw });
            nav('/connexion');
          } catch (x) {
            setErr(x);
          }
        }}
      >
        <h2>Nouveau mot de passe</h2>
        <ErrorBox e={err} />
        <Field
          label="Nouveau mot de passe"
          hint="Au moins 12 caractères, majuscule, minuscule, chiffre et symbole."
        >
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            minLength={12}
            required
            autoComplete="new-password"
          />
        </Field>
        <button type="submit" className="btn">
          Enregistrer
        </button>
      </form>
    </div>
  );
}

interface Invitation {
  email: string;
  role: string;
  organization: string;
}

export function InvitationPage() {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const { data, error } = useAsync<Invitation>(
    (signal) => get(`/auth/invitation/${token}`, signal),
    [token],
  );
  const [f, setF] = useState({ firstName: '', lastName: '', password: '' });
  const [err, setErr] = useState<unknown>(null);

  return (
    <div className="auth">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await post(`/auth/invitation/${token}/accept`, {
              firstName: f.firstName || undefined,
              lastName: f.lastName || undefined,
              password: f.password || undefined,
            });
            nav('/connexion');
          } catch (x) {
            setErr(x);
          }
        }}
      >
        <h2>Rejoindre un organisme</h2>
        <ErrorBox e={error ?? err} />
        {data && (
          <>
            <p>
              Vous êtes invité(e) à rejoindre <strong>{data.organization}</strong> ({data.email}).
            </p>
            <div className="grid g2">
              <Field label="Prénom">
                <input
                  value={f.firstName}
                  onChange={(e) => setF({ ...f, firstName: e.target.value })}
                />
              </Field>
              <Field label="Nom">
                <input
                  value={f.lastName}
                  onChange={(e) => setF({ ...f, lastName: e.target.value })}
                />
              </Field>
            </div>
            <Field
              label="Mot de passe"
              hint="Laissez vide si vous avez déjà un compte. Sinon 12 caractères minimum."
            >
              <input
                type="password"
                value={f.password}
                onChange={(e) => setF({ ...f, password: e.target.value })}
                autoComplete="new-password"
                minLength={12}
              />
            </Field>
            <button type="submit" className="btn">
              Activer mon accès
            </button>
          </>
        )}
      </form>
    </div>
  );
}