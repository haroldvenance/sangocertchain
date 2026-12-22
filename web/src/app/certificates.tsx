import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { download, fieldErr, get, openBlob, patch, post } from '../api';
import { useAuth } from '../auth';
import {
  Alert, Badge, Empty, ErrorBox, Field, Icon, Loading, Modal, PageHead, Pager, StatCard, Stepper,
  fmtDate, fmtDateTime,
} from '../ui';
import { useTranslation } from '../i18n';
import { BeneficiaryModal } from './beneficiary-modal';
import { DEFAULT_PLACEMENT, QrPlacer, validateDocFile, type QrPlacement } from '../ui/qr-placer';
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

  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const stats = useAsync<{ byStatus: { status: string; n: number }[] }>(
    (signal) => get('/dashboard', signal),
    [],
  );
  const cnt = (st: string) => stats.data?.byStatus.find((x) => x.status === st)?.n ?? 0;
  const totalAll = stats.data?.byStatus.reduce((a, x) => a + x.n, 0) ?? 0;

  return (
    <>
      <PageHead
        title="Certificats"
        sub={fr ? 'Liste de tous les certificats émis par votre organisation.' : 'All certificates issued by your organization.'}
      >
        <Link className="btn" to="/app/certificats/nouveau">
          <Icon name="plus" size={18} />
          Nouveau certificat
        </Link>
      </PageHead>

      {stats.data && (
        <div className="stats s3">
          <StatCard icon="file" tone="violet" value={totalAll} label="Total" />
          <StatCard icon="checkCircle" tone="green" value={cnt('ISSUED')} label={fr ? 'Validés' : 'Valid'} />
          <StatCard
            icon={cnt('REVOKED') > 0 ? 'xCircle' : 'clock'}
            tone={cnt('REVOKED') > 0 ? 'red' : 'amber'}
            value={cnt('REVOKED') > 0 ? cnt('REVOKED') : cnt('PENDING_APPROVAL')}
            label={cnt('REVOKED') > 0 ? (fr ? 'Révoqués' : 'Revoked') : fr ? 'En attente' : 'Pending'}
          />
        </div>
      )}

      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input
            placeholder="Rechercher (nom, référence, intitulé)…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label="Rechercher"
          />
        </div>
        <select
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
                  <th scope="col"><span className="sr-only">Actions</span></th>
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
                    <td>
                      <div className="row-actions">
                        <Link
                          className="act-btn"
                          to={`/app/certificats/${c.id}`}
                          aria-label={`Voir ${c.title}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Icon name="eye" size={17} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} size={25} onPage={setPage} noun="certificats" />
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
  duration: '',
  level: '',
  skills: '',
  domain: '',
  missions: '',
  academicInstitution: '',
  academicMajor: '',
  signatoryName: '',
  signatoryTitle: '',
  showStamp: true, // ✅ NOUVEAU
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
  const { lang } = useTranslation();
  const fr = lang === 'fr';

  const [source, setSource] = useState<'TEMPLATE' | 'CUSTOM'>('TEMPLATE');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docErr, setDocErr] = useState<string | null>(null);
  const [placement, setPlacement] = useState<QrPlacement>(() => {
    try {
      const raw = localStorage.getItem('sct_qr_placement');
      return raw ? { ...DEFAULT_PLACEMENT, ...JSON.parse(raw), page: 1 } : DEFAULT_PLACEMENT;
    } catch {
      return DEFAULT_PLACEMENT;
    }
  });
  useFocusFirstError(err);

  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  // FILTRAGE STRICT : On n'affiche QUE les 3 types exacts
  const allowedTypes = types.data?.filter((t) => {
    const name = t.name.toLowerCase().trim();
    const code = t.code.toUpperCase().trim();
    
    const targetCodes = ['STAGE_ACAD', 'STAGE_PRO', 'FORMATION'];
    const targetNames = ['attestation de stage académique', 'attestation de stage professionnel', 'attestation de formation'];
    
    return targetCodes.includes(code) || targetNames.includes(name);
  });

  const selectedType = allowedTypes?.find((t) => t.id === f.certificateTypeId);
  const typeName = (selectedType?.name || '').toLowerCase();
  const typeCode = (selectedType?.code || '').toUpperCase();
  
  const isAcad = typeName.includes('académique') || typeCode === 'STAGE_ACAD';
  const isPro = typeName.includes('professionnel') || typeCode === 'STAGE_PRO';
  const isFormation = typeName === 'attestation de formation' || typeCode === 'FORMATION';

  const pickFile = (file: File | undefined | null) => {
    if (!file) return;
    const m = validateDocFile(file, fr);
    setDocErr(m);
    if (!m) setDocFile(file);
  };

  const save = async (): Promise<string | null> => {
    setErr(null);
    const body = {
      ...f,
      description: f.description || undefined,
      startDate: f.startDate || undefined,
      endDate: f.endDate || undefined,
      gradeOrMention: f.gradeOrMention || undefined,
      duration: f.duration || undefined,
      level: f.level || undefined,
      skills: f.skills || undefined,
      domain: f.domain || undefined,
      missions: f.missions || undefined,
      academicInstitution: f.academicInstitution || undefined,
      academicMajor: f.academicMajor || undefined,
      signatoryName: source === 'CUSTOM' ? undefined : f.signatoryName,
      signatoryTitle: source === 'CUSTOM' ? undefined : f.signatoryTitle,
      documentSource: source,
      showStamp: f.showStamp, // ✅ NOUVEAU
    };
    try {
      if (source === 'CUSTOM') {
        if (!docFile) {
          setDocErr(fr ? 'Ajoutez le document de votre organisme.' : 'Add your organization’s document.');
          return null;
        }
        const fd = new FormData();
        fd.append('payload', JSON.stringify(body));
        fd.append('qrPlacement', JSON.stringify(placement));
        fd.append('document', docFile);
        const r = await post('/certificates', fd);
        try { localStorage.setItem('sct_qr_placement', JSON.stringify(placement)); } catch { /* ignore */ }
        return r.id;
      }
      const r = await post('/certificates', body);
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
  const reqMark = <span style={{ color: 'var(--color-danger-solid)' }}>*</span>;

  return (
    <>
      <PageHead
        title="Nouveau certificat"
        sub="Renseignez les informations, contrôlez l’aperçu, puis émettez."
      />
      <Stepper steps={['Informations', 'Aperçu PDF', 'Émission']} current={1} />
      <form className="card" onSubmit={run('draft')} noValidate>
        <h3>Informations du certificat</h3>
        <ErrorBox e={err} />

        <div className="grid g2">
          <Field
            label={<>Type de certificat {reqMark}</>}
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
              {allowedTypes?.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            {selectedType && <button
              type="button"
              className="btn secondary sm"
              style={{ marginTop: 8 }}
              onClick={() => download(`/certificate-types/${selectedType.id}/template.pdf`, `gabarit-${selectedType.code.toLowerCase()}.pdf`).catch(setErr)}
            >
              <Icon name="download" size={16} />
              {fr ? 'Télécharger le gabarit de ce type' : 'Download this type template'}
            </button>}
          </Field>

          <Field
            label={<>Bénéficiaire {reqMark}</>}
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

        <Field label={<>Intitulé {reqMark}</>} error={fieldErr(err, 'title')} htmlFor="title">
          <input
            id="title"
            name="title"
            value={f.title}
            onChange={set('title')}
            required
            placeholder="Ex. Formation Excel avancé"
          />
        </Field>

        {/* CHAMPS DYNAMIQUES */}
        {isPro && (
          <div className="grid g2" style={{ background: 'var(--color-bg-subtle)', padding: 16, borderRadius: 8, marginBottom: 16 }}>
            <Field label="Domaine" htmlFor="domain">
              <input id="domain" name="domain" value={f.domain} onChange={set('domain')} placeholder="Ex. Marketing et Communication" />
            </Field>
            <Field label="Principales missions" htmlFor="missions">
              <input id="missions" name="missions" value={f.missions} onChange={set('missions')} placeholder="Ex. Appui à la stratégie, gestion des réseaux..." />
            </Field>
          </div>
        )}

        {isAcad && (
          <div className="grid g2" style={{ background: 'var(--color-bg-subtle)', padding: 16, borderRadius: 8, marginBottom: 16 }}>
            <Field label="Établissement scolaire" htmlFor="academicInstitution">
              <input id="academicInstitution" name="academicInstitution" value={f.academicInstitution} onChange={set('academicInstitution')} placeholder="Ex. Université de Douala (FSEGA)" />
            </Field>
            <Field label="Filière / Mention" htmlFor="academicMajor">
              <input id="academicMajor" name="academicMajor" value={f.academicMajor} onChange={set('academicMajor')} placeholder="Ex. MASTER 2 MARKETING" />
            </Field>
          </div>
        )}

        {isFormation && (
          <div className="grid g2" style={{ background: 'var(--color-bg-subtle)', padding: 16, borderRadius: 8, marginBottom: 16 }}>
            <Field label="Durée de la formation" htmlFor="duration">
              <input id="duration" name="duration" value={f.duration} onChange={set('duration')} placeholder="Ex. 1 mois (30 heures)" />
            </Field>
            <Field label="Niveau requis" htmlFor="level">
              <input id="level" name="level" value={f.level} onChange={set('level')} placeholder="Ex. Débutant à Intermédiaire" />
            </Field>
            <Field label="Compétences acquises" htmlFor="skills">
              <input id="skills" name="skills" value={f.skills} onChange={set('skills')} placeholder="Ex. Comprendre la blockchain, créer un wallet..." />
            </Field>
            <Field label="Mention / Résultat" htmlFor="gradeOrMention">
              <input id="gradeOrMention" name="gradeOrMention" value={f.gradeOrMention} onChange={set('gradeOrMention')} placeholder="Ex. Validé" />
            </Field>
          </div>
        )}

        <div className="grid g3">
          <Field label="Date de début" htmlFor="startDate">
            <input id="startDate" name="startDate" type="date" value={f.startDate} onChange={set('startDate')} />
          </Field>
          <Field label="Date de fin" error={fieldErr(err, 'endDate')} htmlFor="endDate">
            <input id="endDate" name="endDate" type="date" value={f.endDate} onChange={set('endDate')} />
          </Field>
          <Field label={<>Date d’émission {reqMark}</>} htmlFor="issueDate">
            <input id="issueDate" name="issueDate" type="date" value={f.issueDate} onChange={set('issueDate')} required />
          </Field>
        </div>

        <h3 style={{ marginTop: 8 }}>{fr ? 'Document du certificat' : 'Certificate document'}</h3>
        <div className="source-choice" role="group" aria-label={fr ? 'Source du document' : 'Document source'}>
          <button type="button" className="source-opt" aria-pressed={source === 'TEMPLATE'} onClick={() => setSource('TEMPLATE')}>
            <span className="cell-ico"><Icon name="award" size={20} /></span>
            <span>
              <strong>{fr ? 'Modèle SangoCertChain' : 'SangoCertChain template'}</strong>
              <span className="d">{fr ? 'Généré automatiquement avec votre identité visuelle.' : 'Generated automatically with your branding.'}</span>
            </span>
          </button>
          <button type="button" className="source-opt" aria-pressed={source === 'CUSTOM'} onClick={() => setSource('CUSTOM')}>
            <span className="cell-ico"><Icon name="upload" size={20} /></span>
            <span>
              <strong>{fr ? 'Mon propre document' : 'My own document'}</strong>
              <span className="d">{fr ? 'Importez votre PDF/Image et placez le QR code.' : 'Upload your PDF/Image and place the QR code.'}</span>
            </span>
          </button>
        </div>

        {source === 'CUSTOM' && (
          <div style={{ marginBottom: 16 }}>
            {docErr && <div className="alert error" role="alert">{docErr}</div>}
            {!docFile ? (
              <label className="drop" style={{ cursor: 'pointer' }}>
                <span className="drop-ico"><Icon name="upload" size={28} /></span>
                <p><strong>{fr ? 'Glissez votre document ici' : 'Drag your document here'}</strong></p>
                <p className="muted small">{fr ? 'PDF, PNG ou JPG, 10 Mo max' : 'PDF, PNG or JPG, 10 MB max'}</p>
                <input type="file" hidden accept="application/pdf,image/png,image/jpeg" onChange={(e) => pickFile(e.target.files?.[0])} />
              </label>
            ) : (
              <>
                <div className="file-pill">
                  <span className="cell-ico"><Icon name="file" size={18} /></span>
                  <div className="meta">
                    <strong>{docFile.name}</strong>
                    <span className="muted small">{(docFile.size / 1024).toFixed(0)} Ko</span>
                  </div>
                  <button type="button" className="btn secondary sm" onClick={() => { setDocFile(null); setPlacement({ ...placement, page: 1 }); }}>
                    {fr ? 'Changer' : 'Change'}
                  </button>
                </div>
                <QrPlacer file={docFile} value={placement} onChange={setPlacement} />
              </>
            )}
          </div>
        )}

        {source === 'TEMPLATE' && (
        <div className="grid g3">
          <Field label={<>Signataire {reqMark}</>} htmlFor="signatoryName">
            <input id="signatoryName" name="signatoryName" value={f.signatoryName} onChange={set('signatoryName')} required />
          </Field>
          <Field label={<>Fonction {reqMark}</>} htmlFor="signatoryTitle">
            <input id="signatoryTitle" name="signatoryTitle" value={f.signatoryTitle} onChange={set('signatoryTitle')} required />
          </Field>
        </div>
        )}

        {/* ✅ NOUVEAU : Option d'affichage du cachet */}
        <label className="check" style={{ marginTop: 16, marginBottom: 16 }}>
          <input
            type="checkbox"
            checked={f.showStamp}
            onChange={(e) => setF({ ...f, showStamp: e.target.checked })}
          />
          <span>
            <strong>{fr ? 'Apposer le cachet de l’entreprise' : 'Affix the company stamp'}</strong>
            <br />
            <span className="muted small">
              {fr ? 'Décochez cette case si vous ne souhaitez pas afficher le cachet sur le PDF.' : 'Uncheck this box if you do not want to display the stamp on the PDF.'}
            </span>
          </span>
        </label>

        <Alert kind="info">
          L’émission consomme <strong>1 crédit</strong> et est <strong>définitive</strong>.
          {f.beneficiaryId && bens.data?.items.find(b => b.id === f.beneficiaryId)?.email && (
            <span style={{ display: 'block', marginTop: 8 }}>
              <Icon name="mail" size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
              Un e-mail sera envoyé à <b>{bens.data?.items.find(b => b.id === f.beneficiaryId)?.email}</b> avec la référence du certificat.
            </span>
          )}
        </Alert>

        <div className="row between" style={{ marginTop: 8 }}>
          <div className="row">
            <button type="submit" className="btn secondary" disabled={busy}>Enregistrer le brouillon</button>
            <button type="button" className="btn secondary" disabled={busy} onClick={run('preview')}>Aperçu PDF</button>
          </div>
          {canIssue && (
            <button type="button" className="btn" disabled={busy} onClick={run('issue')}>
              {active?.requireApproval && !can('certificate.approve') ? 'Soumettre' : 'Émettre'}
              <Icon name="arrowRight" size={17} />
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
  duration?: string | null;
  level?: string | null;
  skills?: string | null;
  domain?: string | null;
  missions?: string | null;
  academic_institution?: string | null;
  academic_major?: string | null;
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

  useEffect(() => {
    if (!c) return;
    const pendingAnchor = c.anchor_status === 'PENDING' || c.anchor_status === 'SUBMITTED';
    const shouldPoll = c.business_status === 'ISSUING' || (c.business_status === 'ISSUED' && pendingAnchor);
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
      <PageHead title={c.title} sub={`${c.first_name} ${c.last_name} · ${c.type_name}`}>
        <Badge s={c.business_status} />
      </PageHead>
      <ErrorBox e={err} />

      {c.anchor_status && c.anchor_status !== 'CONFIRMED' && c.business_status === 'ISSUED' && (
        <Alert kind={c.anchor_status === 'FAILED' ? 'error' : 'info'}>
          {c.anchor_status === 'FAILED'
            ? 'L’ancrage blockchain a échoué. Le certificat reste émis et visible « en attente ».'
            : 'La preuve blockchain est en cours de confirmation.'}
        </Alert>
      )}

      <div className="row" style={{ marginBottom: 16 }}>
        {c.business_status === 'DRAFT' && (
          <>
            <button type="button" className="btn secondary" onClick={() => openBlob(`/certificates/${id}/preview`)}>
              Aperçu PDF
            </button>
            {(can('certificate.issue') || can('certificate.approve')) && (
              <button type="button" className="btn" disabled={busy} onClick={() => act(() => post(`/certificates/${id}/issue`), 'Traitement effectué.')}>
                Émettre
              </button>
            )}
          </>
        )}

        {c.business_status === 'PENDING_APPROVAL' && can('certificate.approve') && (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => act(() => post(`/certificates/${id}/issue`), 'Certificat émis.')}>
              Approuver et émettre
            </button>
            <button type="button" className="btn danger" onClick={() => setModal('reject')}>
              Rejeter
            </button>
          </>
        )}

        {c.sha256_hash && (
          <button type="button" className="btn secondary" onClick={() => download(`/certificates/${id}/document`, `${c.public_id}.pdf`)}>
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
            {c.domain && (
              <>
                <dt>Domaine</dt>
                <dd>{c.domain}</dd>
              </>
            )}
            {c.missions && (
              <>
                <dt>Missions</dt>
                <dd>{c.missions}</dd>
              </>
            )}
            {c.academic_institution && (
              <>
                <dt>Établissement</dt>
                <dd>{c.academic_institution}</dd>
              </>
            )}
            {c.academic_major && (
              <>
                <dt>Filière</dt>
                <dd>{c.academic_major}</dd>
              </>
            )}
            {c.duration && (
              <>
                <dt>Durée</dt>
                <dd>{c.duration}</dd>
              </>
            )}
            {c.level && (
              <>
                <dt>Niveau</dt>
                <dd>{c.level}</dd>
              </>
            )}
            {c.skills && (
              <>
                <dt>Compétences acquises</dt>
                <dd>{c.skills}</dd>
              </>
            )}
            {c.grade_or_mention && (
              <>
                <dt>Mention / Résultat</dt>
                <dd>{c.grade_or_mention}</dd>
              </>
            )}
            <dt>Signataire</dt>
            <dd>{c.signatory_name}, {c.signatory_title}</dd>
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
            La révocation est <strong>irréversible</strong> et visible immédiatement.
          </Alert>
        )}
        {kind === 'replace' && (
          <>
            <Alert kind="info">
              Un nouveau certificat sera émis (1 crédit). L’ancien sera marqué « remplacé ».
            </Alert>
            <Field label="Intitulé" htmlFor="replace-title">
              <input id="replace-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Nouvelle date de fin (facultatif)" htmlFor="replace-end">
              <input id="replace-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          </>
        )}
        <Field label="Motif" hint="5 caractères minimum. Conservé dans l’historique." htmlFor="reason">
          <textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} autoFocus />
        </Field>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn secondary" onClick={onClose}>Annuler</button>
          <button type="submit" className={`btn ${kind === 'replace' ? '' : 'danger'}`} disabled={busy || reason.trim().length < 5}>
            Confirmer
          </button>
        </div>
      </form>
    </Modal>
  );
}

export { BeneficiaryModal } from './beneficiary-modal';
