import { useEffect, useState } from 'react';
import { fieldErr, get, post } from '../api';
import { ErrorBox, Field, Icon, Modal } from '../ui';
import { useFocusFirstError, useToast } from '../ui/hooks';
import { useTranslation } from '../i18n';

export interface IdentityCandidate {
  matchToken: string;
  identifier: string;
  maskedName: string;
  linkedToMyOrg: boolean;
  beneficiaryId: string | null;
}
export type IdentityCheck =
  | { status: 'NONE' }
  | { status: 'SAME_PERSON'; candidates: IdentityCandidate[] }
  | { status: 'HOMONYM'; candidates: IdentityCandidate[] };

const todayIso = () => new Date().toISOString().slice(0, 10);
const validBirth = (d: string) => !d || (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= '1900-01-01' && d <= todayIso());

export function BeneficiaryModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const { show } = useToast();
  const [f, setF] = useState({
    firstName: '',
    lastName: '',
    birthDate: '',
    email: '',
    phone: '',
    externalReference: '',
  });
  const [err, setErr] = useState<unknown>(null);
  const [check, setCheck] = useState<IdentityCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [homonymOk, setHomonymOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useFocusFirstError(err);

  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    setHomonymOk(false);
    setCheck(null);
    if (f.firstName.trim().length < 2 || f.lastName.trim().length < 2 || !f.birthDate || !validBirth(f.birthDate)) return;
    
    const c = new AbortController();
    const id = window.setTimeout(async () => {
      setChecking(true);
      try {
        const q = new URLSearchParams({ firstName: f.firstName.trim(), lastName: f.lastName.trim(), birthDate: f.birthDate });
        setCheck(await get<IdentityCheck>(`/identities/check?${q}`, c.signal));
      } catch (e) {
        if ((e as Error)?.name !== 'AbortError') setCheck(null);
      } finally {
        setChecking(false);
      }
    }, 400);
    return () => {
      window.clearTimeout(id);
      c.abort();
    };
  }, [f.firstName, f.lastName, f.birthDate]);

  const needHomonymConfirm = check?.status === 'HOMONYM';
  const blocked =
    !f.firstName.trim() || 
    !f.lastName.trim() || 
    checking ||
    check?.status === 'SAME_PERSON' ||
    (needHomonymConfirm && !homonymOk);

  const link = async (c: IdentityCandidate) => {
    setBusy(true);
    setErr(null);
    try {
      if (c.linkedToMyOrg && c.beneficiaryId) {
        onSaved(c.beneficiaryId);
        return;
      }
      const r = await post<{ id: string }>('/beneficiaries/link', { matchToken: c.matchToken });
      show(fr ? 'Personne rattachée à votre organisme.' : 'Person linked to your organization.', 'success');
      onSaved(r.id);
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  const requestReview = async (c: IdentityCandidate) => {
    setBusy(true);
    setErr(null);
    try {
      await post('/identity-reviews', {
        matchToken: c.matchToken,
        firstName: f.firstName.trim(),
        lastName: f.lastName.trim(),
        birthDate: f.birthDate,
      });
      show(
        fr ? 'Demande de vérification transmise à SANGOTECH.' : 'Review request sent to SANGOTECH.',
        'success',
      );
      onClose();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  const reqMark = <span style={{ color: 'var(--color-danger-solid)' }}>*</span>;

  return (
    <Modal title={fr ? 'Nouveau bénéficiaire' : 'New beneficiary'} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (blocked) return;
          setBusy(true);
          setErr(null);
          try {
            // CORRECTION ICI : Utilisation de `undefined` au lieu de `null` pour les champs vides
            const payload = {
              firstName: f.firstName.trim(),
              lastName: f.lastName.trim(),
              birthDate: f.birthDate || undefined, 
              email: f.email || undefined,
              phone: f.phone || undefined,
              externalReference: f.externalReference || undefined,
              homonymConfirmed: needHomonymConfirm && homonymOk ? true : undefined,
            };
            const r = await post<{ id: string }>('/beneficiaries', payload);
            onSaved(r.id);
          } catch (x) {
            setErr(x);
          } finally {
            setBusy(false);
          }
        }}
      >
        <ErrorBox e={err} />
        <div className="grid g2">
          <Field label={<>{fr ? 'Prénom' : 'First name'} {reqMark}</>} htmlFor="ben-first" error={fieldErr(err, 'firstName')}>
            <input id="ben-first" name="firstName" value={f.firstName} onChange={set('firstName')} required autoFocus />
          </Field>
          <Field label={<>{fr ? 'Nom' : 'Last name'} {reqMark}</>} htmlFor="ben-last" error={fieldErr(err, 'lastName')}>
            <input id="ben-last" name="lastName" value={f.lastName} onChange={set('lastName')} required />
          </Field>
        </div>
        <Field
          label={fr ? 'Date de naissance (facultatif)' : 'Date of birth (optional)'}
          htmlFor="ben-birth"
          error={fieldErr(err, 'birthDate')}
          hint={fr ? 'Si fournie, elle permet de distinguer les homonymes.' : 'If provided, it helps distinguish namesakes.'}
        >
          <input id="ben-birth" name="birthDate" type="date" value={f.birthDate} onChange={set('birthDate')} min="1900-01-01" max={todayIso()} />
        </Field>

        {checking && (
          <div className="muted small" aria-live="polite" style={{ marginBottom: 8 }}>
            {fr ? 'Vérification de l’identité…' : 'Checking identity…'}
          </div>
        )}

        {check?.status === 'SAME_PERSON' && (
          <div className="dup-box" role="alert">
            <strong>{fr ? 'Cette personne existe déjà.' : 'This person already exists.'}</strong>{' '}
            {fr
              ? 'Vos certificats seront rattachés à sa fiche unique.'
              : 'Your certificates will be attached to their unique record.'}
            <ul>
              {check.candidates.map((c) => (
                <li key={c.matchToken}>
                  <span>
                    {c.maskedName} · <span className="mono">{c.identifier}</span>
                    {c.linkedToMyOrg && <span className="badge success" style={{ marginLeft: 8 }}>{fr ? 'Déjà chez vous' : 'Already yours'}</span>}
                  </span>
                  <button type="button" className="btn sm" disabled={busy} onClick={() => link(c)}>
                    <Icon name="link" size={14} />
                    {c.linkedToMyOrg ? (fr ? 'Utiliser cette fiche' : 'Use this record') : fr ? 'Rattacher' : 'Link'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {check?.status === 'HOMONYM' && (
          <div className="dup-box" role="alert">
            <strong>{fr ? 'Un homonyme existe.' : 'A namesake exists.'}</strong>{' '}
            {fr
              ? 'Une personne porte le même nom avec une date de naissance différente. Confirmez qu’il s’agit bien d’une personne différente.'
              : 'Someone has the same name with a different date of birth. Confirm this is a different person.'}
            <ul>
              {check.candidates.map((c) => (
                <li key={c.matchToken}>
                  <span>
                    {c.maskedName} · <span className="mono">{c.identifier}</span>
                  </span>
                  <button type="button" className="btn secondary sm" disabled={busy} onClick={() => requestReview(c)}>
                    {fr ? 'Même personne ? Demander vérification' : 'Same person? Request review'}
                  </button>
                </li>
              ))}
            </ul>
            <label className="check" style={{ fontWeight: 400 }}>
              <input type="checkbox" checked={homonymOk} onChange={(e) => setHomonymOk(e.target.checked)} />
              <span>
                {fr
                  ? 'Je confirme qu’il s’agit d’une personne différente (homonyme). Une nouvelle fiche sera créée.'
                  : 'I confirm this is a different person (namesake). A new record will be created.'}
              </span>
            </label>
          </div>
        )}

        <div className="grid g2">
          <Field label="E-mail" error={fieldErr(err, 'email')} htmlFor="ben-email" hint={fr ? 'Pour lui envoyer ses certificats.' : 'To send their certificates.'}>
            <input id="ben-email" name="email" type="email" value={f.email} onChange={set('email')} />
          </Field>
          <Field label={fr ? 'Téléphone' : 'Phone'} htmlFor="ben-phone">
            <input id="ben-phone" name="phone" value={f.phone} onChange={set('phone')} />
          </Field>
        </div>
        <Field label={fr ? 'Référence interne (facultatif)' : 'Internal reference (optional)'} htmlFor="ben-ref">
          <input id="ben-ref" name="externalReference" value={f.externalReference} onChange={set('externalReference')} />
        </Field>

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn secondary" onClick={onClose}>{fr ? 'Annuler' : 'Cancel'}</button>
          <button type="submit" className="btn" disabled={blocked || busy}>
            {fr ? 'Enregistrer' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}