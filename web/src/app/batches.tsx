import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, download, get, post } from '../api';
import { useAuth } from '../auth';
import {
  Alert, Badge, Empty, ErrorBox, Icon, Loading, PageHead, StatCard, Stepper, fmtDateTime,
} from '../ui';
import { useAsync } from '../ui/hooks';
import { useTranslation } from '../i18n';

interface BatchRow {
  original_filename: string;
  created_at: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  batch_status: string;
  id: string;
}
interface ImportCertificateType { id: string; code: string; name: string }
const IMPORT_TYPES = ['STAGE_ACAD', 'STAGE_PRO', 'FORMATION'];

export function Batches() {
  const { can } = useAuth();
  const nav = useNavigate();
  const { data, error, loading, reload } = useAsync<BatchRow[]>(
    (s) => get('/batches', s),
    [],
  );
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const { data: availableTypes } = useAsync<ImportCertificateType[]>((s) => get('/certificate-types', s), []);
  const [selectedType, setSelectedType] = useState('');
  const importTypes = (availableTypes ?? []).filter((t) => IMPORT_TYPES.includes(t.code));
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const steps = fr ? ['Fichier', 'Validation', 'Aperçu', 'Émission'] : ['File', 'Validation', 'Preview', 'Issuance'];

  useEffect(() => {
    const t = setInterval(reload, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (f: File) => {
    setErr(null);
    if (!/\.xlsx$/i.test(f.name)) {
      setErr(new ApiError(400, 'CLIENT_FILE_TYPE', fr ? 'Utilisez le gabarit Excel (.xlsx). Téléchargez-le avec le bouton ci-dessus, remplissez-le, puis importez-le.' : 'Use the Excel template (.xlsx). Download it with the button above, fill it in, then import it.'));
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', f);
      if (!selectedType) throw new ApiError(400, 'IMPORT_TYPE_REQUIRED', fr ? 'Choisissez d’abord le type de certificat.' : 'Choose a certificate type first.');
      const r = await api('POST', `/batches?certificateTypeCode=${encodeURIComponent(selectedType)}`, fd);
      nav(`/app/lots/${r.id}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title={fr ? 'Import en masse' : 'Bulk import'}
        sub={fr ? 'Émettez plusieurs certificats d’un coup à partir d’un gabarit Excel.' : 'Issue many certificates at once from an Excel template.'}
      >
      </PageHead>

      {can('csv.import') && (
        <>
          <Stepper steps={steps} current={1} />
          <div className="card" style={{ marginBottom: 16 }}>
            <label htmlFor="batch-certificate-type"><b>{fr ? '1. Choisissez le type de certificat' : '1. Choose the certificate type'}</b></label>
            <select id="batch-certificate-type" value={selectedType} onChange={(e) => setSelectedType(e.target.value)} style={{ display: 'block', marginTop: 8, maxWidth: 520 }}>
              <option value="">{fr ? 'Sélectionner un type…' : 'Select a type…'}</option>
              {IMPORT_TYPES.map((code) => {
                const type = importTypes.find((t) => t.code === code);
                return type ? <option key={code} value={code}>{type.name}</option> : null;
              })}
            </select>
            {selectedType && <button type="button" className="btn secondary" style={{ marginTop: 12 }} onClick={() => download(`/import-templates/${selectedType}.xlsx`, `gabarit-${selectedType.toLowerCase()}.xlsx`).catch(setErr)}>
              <Icon name="download" size={18} /> {fr ? 'Télécharger le gabarit de ce type' : 'Download this type’s template'}
            </button>}
            <p className="muted small" style={{ marginBottom: 0 }}>{fr ? 'Chaque lot contient un seul type. Téléchargez son gabarit, puis importez le fichier rempli.' : 'Each batch contains one type. Download its template, then upload the completed file.'}</p>
          </div>
          <div className="import-grid" style={{ marginBottom: 24 }}>
            <div
              className={`drop ${over ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const f = e.dataTransfer.files[0];
                if (f && !busy) upload(f);
              }}
            >
              <span className="drop-ico"><Icon name="fileCsv" size={30} /></span>
              <p><strong>{fr ? 'Glissez-déposez le gabarit rempli pour le type choisi' : 'Drop the completed template for the selected type'}</strong></p>
              <p className="muted small">{fr ? 'ou cliquez pour le sélectionner' : 'or click to select it'}</p>
              <p className="muted small">{fr ? 'Fichier .xlsx — 500 lignes maximum. Rien n’est émis avant votre confirmation.' : '.xlsx file — 500 rows max. Nothing is issued before you confirm.'}</p>
              <ErrorBox e={err} />
              <label className={`btn${busy ? ' secondary' : ''}`} style={{ width: 'auto', marginBottom: 0 }}>
                <Icon name="upload" size={17} />
                {busy ? (fr ? 'Analyse du fichier…' : 'Analyzing file…') : fr ? 'Choisir un fichier' : 'Choose a file'}
                <input
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  hidden
                  disabled={busy || !selectedType}
                  onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
                  aria-label="Choisir le gabarit Excel à importer"
                />
              </label>
            </div>

            <div className="card">
              <h3>{fr ? 'Comment ça marche' : 'How it works'}</h3>
              <ol className="how-steps">
                <li><b>{fr ? 'Téléchargez' : 'Download'}</b> {fr ? 'le gabarit : il est réutilisable à chaque import.' : 'the template: reusable for every import.'}</li>
                <li><b>{fr ? 'Remplissez' : 'Fill in'}</b> {fr ? 'une ligne par certificat.' : 'one row per certificate.'}</li>
                <li><b>{fr ? 'Importez' : 'Import'}</b> {fr ? 'puis contrôlez l’aperçu ligne par ligne avant de confirmer.' : 'then check the row-by-row preview before confirming.'}</li>
              </ol>
              <div className="legend-chips" aria-label={fr ? 'Couleurs des colonnes' : 'Column colors'}>
                <span className="chip req">{fr ? 'Obligatoire' : 'Required'}</span>
                <span className="chip rec">{fr ? 'Recommandé' : 'Recommended'}</span>
                <span className="chip opt">{fr ? 'Facultatif' : 'Optional'}</span>
              </div>
              <ul className="cols-list" style={{ marginTop: 12 }}>
                <li>{fr ? 'La date de naissance est obligatoire : une personne déjà connue est rattachée à votre organisme, jamais dupliquée.' : 'Date of birth is required: a person already known is linked to your organization, never duplicated.'}</li>
                <li>{fr ? '1 crédit par certificat émis (définitif).' : '1 credit per issued certificate (final).'}</li>
              </ul>
              <p className="muted small" style={{ marginTop: 12 }}>
                {fr ? 'Peu de certificats ? ' : 'Only a few certificates? '}
                <Link to="/app/certificats/nouveau">{fr ? 'Utilisez la saisie manuelle.' : 'Use manual entry.'}</Link>
              </p>
            </div>
          </div>
        </>
      )}

      <ErrorBox e={error} />

      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <div className="card">
          <Empty>Aucun import pour l’instant.</Empty>
        </div>
      ) : data ? (
        <div className="table-wrap">
          <table aria-label="Historique des imports">
            <thead>
              <tr>
                <th scope="col">Fichier</th>
                <th scope="col">Date</th>
                <th scope="col">Lignes</th>
                <th scope="col">Valides</th>
                <th scope="col">Erreurs</th>
                <th scope="col">Statut</th>
              </tr>
            </thead>
            <tbody>
              {data.map((b) => (
                <tr key={b.id} className="click" onClick={() => nav(`/app/lots/${b.id}`)}>
                  <td>{b.original_filename}</td>
                  <td>{fmtDateTime(b.created_at)}</td>
                  <td>{b.total_rows}</td>
                  <td>{b.valid_rows}</td>
                  <td>{b.invalid_rows + b.duplicate_rows}</td>
                  <td><Badge s={b.batch_status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Détail d'un lot
// ---------------------------------------------------------------------------
interface BatchDetailData {
  original_filename: string | null;
  created_at: string;
  batch_status: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  creditsAvailable: number;
  rows: {
    row_number: number;
    raw_data: { first_name: string; last_name: string; title: string };
    normalized_data?: { identity_status?: 'NONE' | 'SAME_PERSON'; person_identifier?: string } | null;
    validation_status: string;
    error_details: { field?: string; message: string }[];
    processing_status: string | null;
    processing_error: string | null;
  }[];
}

/** Libellés des colonnes du gabarit Excel (les erreurs parlent le langage de la feuille, pas de la base). */
const FIELD_LABEL: Record<string, string> = {
  certificate_type_code: 'Type de certificat', first_name: 'Prénom', last_name: 'Nom', birth_date: 'Date de naissance', email: 'E-mail', phone: 'Téléphone',
  title: 'Intitulé du certificat', issue_date: 'Date d’émission', start_date: 'Date de début', end_date: 'Date de fin', grade_or_mention: 'Mention',
  description: 'Description', signatory_name: 'Signataire', signatory_title: 'Fonction du signataire', external_reference: 'Référence interne',
};

export function BatchDetail() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const { data: b, error, loading, reload } = useAsync<BatchDetailData>(
    (s) => get(`/batches/${id}`, s),
    [id],
  );
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const { lang } = useTranslation();
  const [filter, setFilter] = useState<'all' | 'fix' | 'check'>('all');

  useEffect(() => {
    if (b && ['QUEUED', 'PROCESSING'].includes(b.batch_status)) {
      const t = setInterval(reload, 3000);
      return () => clearInterval(t);
    }
  }, [b?.batch_status]); // eslint-disable-line

  const act = async (fn: () => Promise<any>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !b) return <Loading rows={5} />;
  if (error) return <ErrorBox e={error} />;
  if (!b) return null;

  const short = b.valid_rows > b.creditsAvailable;
  const stepNow =
    b.batch_status === 'VALIDATED' || b.batch_status === 'AWAITING_APPROVAL' ? 3
    : ['QUEUED', 'PROCESSING'].includes(b.batch_status) ? 4
    : 5; // terminé → toutes les étapes cochées
  const stepLabels = lang === 'fr' ? ['Fichier', 'Validation', 'Aperçu', 'Émission'] : ['File', 'Validation', 'Preview', 'Issuance'];

  return (
    <>
      <PageHead
        title={b.original_filename ?? 'Import'}
        sub={fmtDateTime(b.created_at)}
      >
        <Badge s={b.batch_status} />
      </PageHead>
      <ErrorBox e={err} />

      <Stepper steps={stepLabels} current={stepNow} />

      <div className="stats">
        <StatCard icon="list" tone="slate" value={b.total_rows} label="Lignes" />
        <StatCard icon="checkCircle" tone="green" value={b.valid_rows} label="Valides" />
        <StatCard icon="xCircle" tone="red" value={b.invalid_rows} label="Invalides" />
        <StatCard icon="copy" tone="amber" value={b.duplicate_rows} label="Doublons" />
      </div>

      {b.batch_status === 'VALIDATED' && (
        <div className="card" style={{ marginBottom: 16 }}>
          {short && (
            <Alert>
              Crédits insuffisants : {b.valid_rows} requis, {b.creditsAvailable} disponibles.
            </Alert>
          )}
          <p>
            Seules les <strong>{b.valid_rows} lignes valides</strong> seront émises
            (1 crédit chacune, définitif).
          </p>
          {can('csv.import') && (
            <button
              type="button"
              className="btn"
              disabled={busy || short || b.valid_rows < 1}
              onClick={() => act(() => post(`/batches/${id}/confirm`))}
            >
              Confirmer l’émission de {b.valid_rows} certificat(s)
            </button>
          )}
        </div>
      )}

      {b.batch_status === 'AWAITING_APPROVAL' && (
        <div className="card" style={{ marginBottom: 16 }}>
          <Alert kind="info">Ce lot attend l’approbation d’un approbateur.</Alert>
          {can('certificate.approve') && (
            <div className="row">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => act(() => post(`/batches/${id}/approve`, { approve: true }))}
              >
                Approuver
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => act(() => post(`/batches/${id}/approve`, { approve: false }))}
              >
                Rejeter
              </button>
            </div>
          )}
        </div>
      )}

      {(() => {
        const toFix = b.rows.filter((r) => r.validation_status !== 'VALID').length;
        const toCheck = b.rows.filter((r) => r.validation_status === 'VALID' && r.normalized_data?.identity_status === 'SAME_PERSON').length;
        const fr = lang === 'fr';
        return (
          <>
            <div className="row between" style={{ marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>{fr ? 'Aperçu ligne par ligne' : 'Row-by-row preview'}</h2>
              <button type="button" className="btn secondary sm" onClick={() => download(`/batches/${id}/report.xlsx`, 'rapport-import.xlsx')}>
                <Icon name="download" size={16} />
                {toFix > 0 ? (fr ? 'Lignes à corriger (Excel)' : 'Rows to fix (Excel)') : fr ? 'Rapport (Excel)' : 'Report (Excel)'}
              </button>
            </div>
            {toFix > 0 && (
              <Alert kind="warning">
                {fr
                  ? `${toFix} ligne(s) à corriger. Téléchargez le fichier « lignes à corriger », corrigez-le dans Excel puis réimportez-le tel quel : les lignes valides ne seront pas perdues, vous pouvez aussi confirmer seulement les lignes valides.`
                  : `${toFix} row(s) to fix. Download the “rows to fix” file, correct it in Excel, then re-import it as is. You can also confirm only the valid rows.`}
              </Alert>
            )}
            <div className="tabs" role="group" aria-label={fr ? 'Filtrer les lignes' : 'Filter rows'}>
              <button type="button" aria-selected={filter === 'all'} onClick={() => setFilter('all')}>{fr ? 'Toutes' : 'All'} ({b.rows.length})</button>
              <button type="button" aria-selected={filter === 'fix'} onClick={() => setFilter('fix')}>{fr ? 'À corriger' : 'To fix'} ({toFix})</button>
              <button type="button" aria-selected={filter === 'check'} onClick={() => setFilter('check')}>{fr ? 'Personnes déjà connues' : 'Known people'} ({toCheck})</button>
            </div>
          </>
        );
      })()}

      <div className="table-wrap">
        <table aria-label="Détail des lignes du lot">
          <thead>
            <tr>
              <th scope="col">{lang === 'fr' ? 'Ligne Excel' : 'Excel row'}</th>
              <th scope="col">Bénéficiaire</th>
              <th scope="col">Intitulé</th>
              <th scope="col">{lang === 'fr' ? 'Identité' : 'Identity'}</th>
              <th scope="col">Contrôle</th>
              <th scope="col">Traitement</th>
            </tr>
          </thead>
          <tbody>
            {b.rows
              .filter((r) => filter === 'all' || (filter === 'fix' ? r.validation_status !== 'VALID' : r.validation_status === 'VALID' && r.normalized_data?.identity_status === 'SAME_PERSON'))
              .map((r) => (
              <tr key={r.row_number} className={r.validation_status !== 'VALID' ? 'row-err' : r.normalized_data?.identity_status === 'SAME_PERSON' ? 'row-warn' : 'row-ok'}>
                <td>{r.row_number}</td>
                <td>
                  {r.raw_data.first_name} {r.raw_data.last_name}
                </td>
                <td>{r.raw_data.title}</td>
                <td>
                  {r.normalized_data?.identity_status === 'SAME_PERSON' ? (
                    <>
                      <span className="badge warning">{lang === 'fr' ? 'Même personne' : 'Same person'}</span>
                      <div className="small muted">{lang === 'fr' ? 'rattachée à ' : 'linked to '}<span className="mono">{r.normalized_data.person_identifier}</span></div>
                    </>
                  ) : r.normalized_data?.identity_status === 'NONE' ? (
                    <span className="badge info">{lang === 'fr' ? 'Nouvelle personne' : 'New person'}</span>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  <Badge s={r.validation_status} />
                  {r.error_details.map((e, i) => (
                    <div key={i} className="small" style={{ color: 'var(--danger)' }}>
                      {e.field ? `${FIELD_LABEL[e.field] ?? e.field} : ` : ''}
                      {e.message}
                    </div>
                  ))}
                </td>
                <td>
                  {r.validation_status === 'VALID' ? (
                    <>
                      <Badge s={r.processing_status ?? 'PENDING'} />
                      {r.processing_error && (
                        <div className="small" style={{ color: 'var(--danger)' }}>
                          {r.processing_error}
                        </div>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
