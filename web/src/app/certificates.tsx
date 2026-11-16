import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { download, fieldErr, get, openBlob, patch, post } from '../api';
import { useAuth } from '../auth';
import {
  Alert, Badge, Empty, ErrorBox, Field, Loading, Modal, PageHead, Pager,
  fmtDate, fmtDateTime,
} from '../ui';
import { useAsync, useFocusFirstError, useToast } from '../ui/hooks';

// ---------------------------------------------------------------------------
// Liste des certificats
// ---------------------------------------------------------------------------
interface CertItem {
  id: string;
  public_id: string | null;
  title: string;
  business_status: string;
  issue_date: string;
  issued_at: string | null;
  created_at: string;
  first_name: string;
  last_name: string;
  type_name: string;
  anchor_status: string | null;
}
interface CertList {
  total: number;
  page: number;
  items: CertItem[];
}

export function CertificateList() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(
    new URLSearchParams(location.search).get('status') ?? '',
  );
  const [page, setPage] = useState(1);
  const nav = useNavigate();

  const { data, error, loading } = useAsync<CertList>(
    (signal) =>
      get(
        `/certificates?page=${page}&q=${encodeURIComponent(q)}${
          status ? `&status=${status}` : ''
        }`,
        signal,
      ),
    [page, q, status],
  );

  return (
    <>
      <PageHead title="Certificats">
        <Link className="btn" to="/app/certificats/nouveau">Nouveau certificat</Link>
      </PageHead>

      <div className="row" style={{ marginBottom: 14 }}>
        <input
          style={{ maxWidth: 340 }}
          placeholder="Rechercher (nom, référence, intitulé)…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          aria-label="Rechercher"
        />
        <select
          style={{ maxWidth: 220 }}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filtrer par statut"
        >
          <option value="">Tous les statuts</option>
          {(['DRAFT', 'PENDING_APPROVAL', 'ISSUED', 'REVOKED', 'REPLACED', 'REJECTED'] as const).map(
            (s) => (
              <option key={s} value={s}>
                {
                  {
                    DRAFT: 'Brouillon',
                    PENDING_APPROVAL: 'En attente d’approbation',
                    ISSUED: 'Émis',
                    REVOKED: 'Révoqué',
                    REPLACED: 'Remplacé',
                    REJECTED: 'Rejeté',
                  }[s]
                }
              </option>
            ),
          )}
        </select>
      </div>

      <ErrorBox e={error} />

      {loading && !data ? (
        <Loading rows={5} />
      ) : data && data.items.length === 0 ? (
        <div className="card">
          <Empty>
            Aucun certificat ne correspond.
            {q || status ? (
              <>
                {' '}
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    setQ('');
                    setStatus('');
                    setPage(1);
                  }}
                >
                  Réinitialiser les filtres
                </button>
              </>
            ) : null}
          </Empty>
        </div>
      ) : data ? (
        <>
          <div className="table-wrap">
            <table aria-label="Liste des certificats">
              <thead>
                <tr>
                  <th scope="col">Référence</th>
                  <th scope="col">Bénéficiaire</th>
                  <th scope="col">Intitulé</th>
                  <th scope="col">Date</th>
                  <th scope="col">Statut</th>
                  <th scope="col">Preuve</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((c) => (
                  <tr
                    key={c.id}
                    className="click"
                    onClick={() => nav(`/app/certificats/${c.id}`)}
                  >
                    <td className="mono">{c.public_id ?? '—'}</td>
                    <td>{c.first_name} {c.last_name}</td>
                    <td>
                      {c.title}
                      <div className="muted small">{c.type_name}</div>
                    </td>
                    <td>{fmtDate(c.issue_date)}</td>
                    <td><Badge s={c.business_status} /></td>
                    <td>{c.anchor_status ? <Badge s={c.anchor_status} /> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} size={25} onPage={setPage} />
        </>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Création d'un certificat
// ---------------------------------------------------------------------------
interface Beneficiary {
  id: string;
  first_name: string;
  last_name: string;
  email?: string | null;
  phone?: string | null;
  external_reference?: string | null;
}
interface BeneficiaryList {
  total: number;
  page: number;
  items: Beneficiary[];
}
interface CertType { id: string; name: string; code: string }

const EMPTY_DRAFT = {
  beneficiaryId: '',
  certificateTypeId: '',
  title: '',
  description: '',
  issueDate: new Date().toISOString().slice(0, 10),
  startDate: '',
  endDate: '',
  gradeOrMention: '',
  signatoryName: '',
  signatoryTitle: '',
};

export function CertificateNew() {
  const nav = useNavigate();
  const { can, active } = useAuth();
  const { show } = useToast();

  const types = useAsync<CertType[]>((s) => get('/certificate-types', s), []);
  const bens = useAsync<BeneficiaryList>(
    (s) => get('/beneficiaries?pageSize=100', s),
    [],
  );

  const [f, setF] = useState(EMPTY_DRAFT);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [newBen, setNewBen] = useState(false);
  useFocusFirstError(err);

  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  const save = async (): Promise<string | null> => {
    setErr(null);
    try {
      const r = await post('/certificates', {
        ...f,
        description: f.description || undefined,
        startDate: f.startDate || undefined,
        endDate: f.endDate || undefined,
        gradeOrMention: f.gradeOrMention || undefined,
      });
      return r.id;
    } catch (e) {
      setErr(e);
      return null;
    }
  };

  const run = (mode: 'draft' | 'preview' | 'issue') => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const id = await save();
    if (id) {
      try {
        if (mode === 'preview') {
          await openBlob(`/certificates/${id}/preview`);
          nav(`/app/certificats/${id}`);
        } else if (mode === 'issue') {
          const r = await post(`/certificates/${id}/issue`);
          show(
            r.status === 'PENDING_APPROVAL'
              ? 'Demande envoyée pour approbation.'
              : 'Certificat émis.',
            r.status === 'PENDING_APPROVAL' ? 'warning' : 'success',
          );
          nav(`/app/certificats/${id}`);
        } else {
          nav(`/app/certificats/${id}`);
        }
      } catch (x) {
        setErr(x);
        nav(`/app/certificats/${id}`);
      }
    }
    setBusy(false);
  };

  const canIssue = can('certificate.issue') || can('certificate.approve');

  return (
    <>
      <PageHead
        title="Nouveau certificat"
        sub="Renseignez les informations, contrôlez l’aperçu, puis émettez."
      />
      <form className="card" style={{ maxWidth: 820 }} onSubmit={run('draft')} noValidate>
        <ErrorBox e={err} />

        <div className="grid g2">
          <Field
            label="Type de certificat"
            error={fieldErr(err, 'certificateTypeId')}
            htmlFor="certificateTypeId"
          >
            <select
              id="certificateTypeId"
              name="certificateTypeId"
              value={f.certificateTypeId}
              onChange={set('certificateTypeId')}
              required
            >
              <option value="">— Choisir —</option>
              {types.data?.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </Field>

          <Field
            label="Bénéficiaire"
            error={fieldErr(err, 'beneficiaryId')}
            htmlFor="beneficiaryId"
          >
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <select
                id="beneficiaryId"
                name="beneficiaryId"
                value={f.beneficiaryId}
                onChange={set('beneficiaryId')}
                required
              >
                <option value="">— Choisir —</option>
                {bens.data?.items.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.last_name} {b.first_name}
                    {b.email ? ` (${b.email})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn secondary sm"
                onClick={() => setNewBen(true)}
              >
                + Nouveau
              </button>
            </div>
          </Field>
        </div>

        <Field label="Intitulé" error={fieldErr(err, 'title')} htmlFor="title">
          <input
            id="title"
            name="title"
            value={f.title}
            onChange={set('title')}
            required
            placeholder="Ex. Formation Excel avancé"
          />
        </Field>

        <Field label="Description (facultatif)" htmlFor="description">
          <textarea id="description" name="description" value={f.description} onChange={set('description')} />
        </Field>

        <div className="grid g3">
          <Field label="Date de début" htmlFor="startDate">
            <input
              id="startDate"
              name="startDate"
              type="date"
              value={f.startDate}
              onChange={set('startDate')}
            />
          </Field>
          <Field label="Date de fin" error={fieldErr(err, 'endDate')} htmlFor="endDate">
            <input
              id="endDate"
              name="endDate"
              type="date"
              value={f.endDate}
              onChange={set('endDate')}
            />
          </Field>
          <Field label="Date d’émission" htmlFor="issueDate">
            <input
              id="issueDate"
              name="issueDate"
              type="date"
              value={f.issueDate}
              onChange={set('issueDate')}
              required
            />
          </Field>
        </div>

        <div className="grid g3">
          <Field label="Signataire" htmlFor="signatoryName">
            <input
              id="signatoryName"
              name="signatoryName"
              value={f.signatoryName}
              onChange={set('signatoryName')}
              required
            />
          </Field>
          <Field label="Fonction du signataire" htmlFor="signatoryTitle">
            <input
              id="signatoryTitle"
              name="signatoryTitle"
              value={f.signatoryTitle}
              onChange={set('signatoryTitle')}
              required
            />
          </Field>
          <Field label="Mention (facultatif)" htmlFor="gradeOrMention">
            <input
              id="gradeOrMention"
              name="gradeOrMention"
              value={f.gradeOrMention}
              onChange={set('gradeOrMention')}
            />
          </Field>
        </div>

        <Alert kind="info">
          L’émission consomme <strong>1 crédit</strong> et est <strong>définitive</strong> :
          le contenu ne pourra plus être modifié (seulement révoqué ou remplacé).
        </Alert>

        <div className="row">
          <button type="submit" className="btn secondary" disabled={busy}>
            Enregistrer le brouillon
          </button>
          <button type="button" className="btn secondary" disabled={busy} onClick={run('preview')}>
            Aperçu PDF
          </button>
          {canIssue && (
            <button type="button" className="btn" disabled={busy} onClick={run('issue')}>
              {active?.requireApproval && !can('certificate.approve')
                ? 'Soumettre pour approbation'
                : 'Émettre le certificat'}
            </button>
          )}
        </div>
      </form>

      {newBen && (
        <BeneficiaryModal
          onClose={() => setNewBen(false)}
          onSaved={(id) => {
            setNewBen(false);
            bens.reload();
            setF((x) => ({ ...x, beneficiaryId: id }));
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Détail d'un certificat
// ---------------------------------------------------------------------------
const EVENT_LABEL: Record<string, string> = {
  CREATED: 'Brouillon créé',
  SUBMITTED: 'Soumis pour approbation',
  REJECTED: 'Rejeté',
  ISSUING: 'Émission lancée',
  ISSUED: 'Certificat émis',
  ISSUE_FAILED: 'Échec technique de l’émission',
  ANCHOR_PENDING: 'Preuve en attente',
  ANCHOR_SUBMITTED: 'Preuve transmise à la blockchain',
  ANCHOR_CONFIRMED: 'Preuve blockchain confirmée',
  REVOKED: 'Révoqué',
  REPLACED: 'Remplacé',
  REVOKE_ANCHOR_CONFIRMED: 'Révocation inscrite sur la blockchain',
};

interface CertDetail {
  id: string;
  public_id: string | null;
  title: string;
  business_status: string;
  issue_date: string;
  start_date?: string | null;
  end_date?: string | null;
  description?: string | null;
  grade_or_mention?: string | null;
  signatory_name: string;
  signatory_title: string;
  beneficiary_email?: string | null;
  first_name: string;
  last_name: string;
  type_name: string;
  sha256_hash: string | null;
  anchor_status: string | null;
  transaction_hash: string | null;
  block_number: number | null;
  confirmed_at: string | null;
  revocation_reason: string | null;
  rejection_reason: string | null;
  replaced_by_public_id: string | null;
  replaces_public_id: string | null;
  explorerUrl: string | null;
  events: {
    event_type: string;
    previous_status: string | null;
    new_status: string | null;
    reason: string | null;
    created_at: string;
    actor: string | null;
  }[];
}

export function CertificateDetail() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const { data: c, error, loading, reload } = useAsync<CertDetail>(
    (s) => get(`/certificates/${id}`, s),
    [id],
  );
  const [modal, setModal] = useState<'revoke' | 'replace' | 'reject' | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const { show } = useToast();

  // Polling tant que l'émission ou l'ancrage n'est pas terminé.
  //   ISSUING                          → le worker finalise le PDF/hash
  //   ISSUED + PENDING/SUBMITTED       → le worker soumet/confirme la tx
  // On arrête dès que CONFIRMED ou FAILED, ou si le business_status quitte ISSUED.
  useEffect(() => {
    if (!c) return;
    const pendingAnchor =
      c.anchor_status === 'PENDING' || c.anchor_status === 'SUBMITTED';
    const shouldPoll =
      c.business_status === 'ISSUING' ||
      (c.business_status === 'ISSUED' && pendingAnchor);
    if (!shouldPoll) return;
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [c?.business_status, c?.anchor_status, reload]);

  const act = async (fn: () => Promise<any>, ok: string, kind: 'success' | 'warning' = 'success') => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      show(ok, kind);
      reload();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !c) return <Loading rows={6} />;
  if (error) return <ErrorBox e={error} />;
  if (!c) return null;

  const verifyUrl = c.public_id ? `${location.origin}/verify/${c.public_id}` : null;

  return (
    <>
      <PageHead
        title={c.title}
        sub={`${c.first_name} ${c.last_name} · ${c.type_name}`}
      >
        <Badge s={c.business_status} />
      </PageHead>
      <ErrorBox e={err} />

      {c.anchor_status && c.anchor_status !== 'CONFIRMED' && c.business_status === 'ISSUED' && (
        <Alert kind={c.anchor_status === 'FAILED' ? 'error' : 'info'}>
          {c.anchor_status === 'FAILED'
            ? 'L’ancrage blockchain a échoué : l’équipe SANGOTECH a été alertée. Le certificat reste émis et visible « en attente » côté public.'
            : 'La preuve blockchain est en cours de confirmation. Le certificat est déjà émis ; il apparaîtra « authentique » dès la confirmation.'}
        </Alert>
      )}

      <div className="row" style={{ marginBottom: 16 }}>
        {c.business_status === 'DRAFT' && (
          <>
            <button
              type="button"
              className="btn secondary"
              onClick={() => openBlob(`/certificates/${id}/preview`)}
            >
              Aperçu PDF
            </button>
            {(can('certificate.issue') || can('certificate.approve')) && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => act(() => post(`/certificates/${id}/issue`), 'Traitement effectué.')}
              >
                Émettre
              </button>
            )}
          </>
        )}

        {c.business_status === 'PENDING_APPROVAL' && can('certificate.approve') && (
          <>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => act(() => post(`/certificates/${id}/issue`), 'Certificat émis.')}
            >
              Approuver et émettre
            </button>
            <button type="button" className="btn danger" onClick={() => setModal('reject')}>
              Rejeter
            </button>
          </>
        )}

        {c.sha256_hash && (
          <button
            type="button"
            className="btn secondary"
            onClick={() => download(`/certificates/${id}/document`, `${c.public_id}.pdf`)}
          >
            Télécharger le PDF
          </button>
        )}

        {verifyUrl && (
          <a className="btn secondary" href={verifyUrl} target="_blank" rel="noopener noreferrer">
            Page publique
          </a>
        )}

        {c.business_status === 'ISSUED' && can('certificate.replace') && (
          <button type="button" className="btn secondary" onClick={() => setModal('replace')}>
            Remplacer
          </button>
        )}

        {c.business_status === 'ISSUED' && can('certificate.revoke') && (
          <button type="button" className="btn danger" onClick={() => setModal('revoke')}>
            Révoquer
          </button>
        )}
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>Informations</h3>
          <dl className="kv">
            <dt>Référence</dt>
            <dd className="mono">{c.public_id ?? '—'}</dd>
            <dt>Date d’émission</dt>
            <dd>{fmtDate(c.issue_date)}</dd>
            {c.start_date && (
              <>
                <dt>Période</dt>
                <dd>{fmtDate(c.start_date)} → {fmtDate(c.end_date)}</dd>
              </>
            )}
            <dt>Signataire</dt>
            <dd>{c.signatory_name}, {c.signatory_title}</dd>
            {c.grade_or_mention && (
              <>
                <dt>Mention</dt>
                <dd>{c.grade_or_mention}</dd>
              </>
            )}
            {c.description && (
              <>
                <dt>Description</dt>
                <dd>{c.description}</dd>
              </>
            )}
            {c.revocation_reason && (
              <>
                <dt>Motif de révocation</dt>
                <dd>{c.revocation_reason}</dd>
              </>
            )}
            {c.rejection_reason && (
              <>
                <dt>Motif de rejet</dt>
                <dd>{c.rejection_reason}</dd>
              </>
            )}
            {c.replaced_by_public_id && (
              <>
                <dt>Remplacé par</dt>
                <dd className="mono">{c.replaced_by_public_id}</dd>
              </>
            )}
            {c.replaces_public_id && (
              <>
                <dt>Remplace</dt>
                <dd className="mono">{c.replaces_public_id}</dd>
              </>
            )}
          </dl>
        </div>

        <div className="card">
          <h3>Preuve d’authenticité</h3>
          {c.sha256_hash ? (
            <dl className="kv">
              <dt>Empreinte SHA-256</dt>
              <dd className="mono">{c.sha256_hash}</dd>
              <dt>Ancrage</dt>
              <dd>{c.anchor_status ? <Badge s={c.anchor_status} /> : '—'}</dd>
              {c.transaction_hash && (
                <>
                  <dt>Transaction</dt>
                  <dd>
                    {c.explorerUrl ? (
                      <a className="mono" href={c.explorerUrl} target="_blank" rel="noopener noreferrer">
                        {c.transaction_hash}
                      </a>
                    ) : (
                      <span className="mono">{c.transaction_hash}</span>
                    )}
                  </dd>
                </>
              )}
              {c.block_number != null && (
                <>
                  <dt>Bloc</dt>
                  <dd>{c.block_number}</dd>
                </>
              )}
              {c.confirmed_at && (
                <>
                  <dt>Confirmé le</dt>
                  <dd>{fmtDateTime(c.confirmed_at)}</dd>
                </>
              )}
            </dl>
          ) : (
            <p className="muted">La preuve sera générée à l’émission.</p>
          )}
        </div>
      </div>

      <div className="spacer" />

      <div className="card">
        <h3>Historique</h3>
        <ul className="timeline">
          {c.events.map((e, i) => (
            <li key={i}>
              <strong>{EVENT_LABEL[e.event_type] ?? e.event_type}</strong>{' '}
              <span className="muted small">
                — {fmtDateTime(e.created_at)}
                {e.actor ? ` · ${e.actor}` : ''}
              </span>
              {e.reason && <div className="small">{e.reason}</div>}
            </li>
          ))}
        </ul>
      </div>

      {modal && (
        <ReasonModal
          kind={modal}
          cert={c}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            reload();
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Modale de raison (révocation / remplacement / rejet)
// ---------------------------------------------------------------------------
function ReasonModal({
  kind,
  cert,
  onClose,
  onDone,
}: {
  kind: 'revoke' | 'replace' | 'reject';
  cert: CertDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const nav = useNavigate();
  const [reason, setReason] = useState('');
  const [endDate, setEndDate] = useState('');
  const [title, setTitle] = useState(cert.title);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const T = {
    revoke: 'Révoquer le certificat',
    replace: 'Remplacer le certificat',
    reject: 'Rejeter la demande',
  }[kind];

  const go = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (kind === 'replace') {
        const r = await post(`/certificates/${cert.id}/replace`, {
          reason,
          title,
          endDate: endDate || undefined,
        });
        onClose();
        nav(`/app/certificats/${r.id}`);
      } else {
        await post(`/certificates/${cert.id}/${kind}`, { reason });
        onDone();
      }
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={T} onClose={onClose}>
      <form onSubmit={go}>
        <ErrorBox e={err} />
        {kind === 'revoke' && (
          <Alert kind="warning">
            La révocation est <strong>irréversible</strong> et visible immédiatement
            par toute personne qui vérifie ce certificat.
          </Alert>
        )}
        {kind === 'replace' && (
          <>
            <Alert kind="info">
              Un nouveau certificat sera émis (1 crédit). L’ancien sera marqué « remplacé ».
            </Alert>
            <Field label="Intitulé" htmlFor="replace-title">
              <input
                id="replace-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label="Nouvelle date de fin (facultatif)" htmlFor="replace-end">
              <input
                id="replace-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Field>
          </>
        )}
        <Field
          label="Motif"
          hint="5 caractères minimum. Conservé dans l’historique."
          htmlFor="reason"
        >
          <textarea
            id="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            minLength={5}
            autoFocus
          />
        </Field>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn secondary" onClick={onClose}>Annuler</button>
          <button
            type="submit"
            className={`btn ${kind === 'replace' ? '' : 'danger'}`}
            disabled={busy || reason.trim().length < 5}
          >
            Confirmer
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Modale de création de bénéficiaire (exportée, réutilisée par Beneficiaries)
// ---------------------------------------------------------------------------
export function BeneficiaryModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [f, setF] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    externalReference: '',
  });
  const [err, setErr] = useState<unknown>(null);
  useFocusFirstError(err);

  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  return (
    <Modal title="Nouveau bénéficiaire" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            onSaved((await post('/beneficiaries', f)).id);
          } catch (x) {
            setErr(x);
          }
        }}
      >
        <ErrorBox e={err} />
        <div className="grid g2">
          <Field label="Prénom" htmlFor="ben-first">
            <input id="ben-first" name="firstName" value={f.firstName} onChange={set('firstName')} required autoFocus />
          </Field>
          <Field label="Nom" htmlFor="ben-last">
            <input id="ben-last" name="lastName" value={f.lastName} onChange={set('lastName')} required />
          </Field>
        </div>
        <Field label="E-mail" error={fieldErr(err, 'email')} htmlFor="ben-email">
          <input id="ben-email" name="email" type="email" value={f.email} onChange={set('email')} />
        </Field>
        <div className="grid g2">
          <Field label="Téléphone" htmlFor="ben-phone">
            <input id="ben-phone" name="phone" value={f.phone} onChange={set('phone')} />
          </Field>
          <Field label="Référence interne" htmlFor="ben-ref">
            <input id="ben-ref" name="externalReference" value={f.externalReference} onChange={set('externalReference')} />
          </Field>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn secondary" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn">Enregistrer</button>
        </div>
      </form>
    </Modal>
  );
}