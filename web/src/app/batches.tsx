import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, download, get, post } from '../api';
import { useAuth } from '../auth';
import {
  Alert, Badge, Empty, ErrorBox, Loading, PageHead, fmtDateTime,
} from '../ui';
import { useAsync } from '../ui/hooks';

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

export function Batches() {
  const { can } = useAuth();
  const nav = useNavigate();
  const { data, error, loading, reload } = useAsync<BatchRow[]>(
    (s) => get('/batches', s),
    [],
  );
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setInterval(reload, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (f: File) => {
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('file', f);
      const r = await api('POST', '/batches', fd);
      nav(`/app/lots/${r.id}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title="Imports CSV" sub="Émettez plusieurs certificats à partir d’un fichier CSV.">
        {can('csv.import') && (
          <button
            type="button"
            className="btn secondary"
            onClick={() => download('/batches/template.csv', 'modele-import.csv')}
          >
            Télécharger le modèle
          </button>
        )}
      </PageHead>

      {can('csv.import') && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3>Importer un fichier</h3>
          <p className="muted small">
            UTF-8, séparateur virgule, 500 lignes maximum. Chaque ligne est contrôlée
            avant toute émission ; rien n’est émis sans votre confirmation.
          </p>
          <ErrorBox e={err} />
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            aria-label="Choisir le fichier CSV à importer"
          />
          {busy && <div className="small muted">Analyse du fichier…</div>}
        </div>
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
          <table aria-label="Historique des imports CSV">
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
    validation_status: string;
    error_details: { field?: string; message: string }[];
    processing_status: string | null;
    processing_error: string | null;
  }[];
}

export function BatchDetail() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const { data: b, error, loading, reload } = useAsync<BatchDetailData>(
    (s) => get(`/batches/${id}`, s),
    [id],
  );
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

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

  return (
    <>
      <PageHead
        title={b.original_filename ?? 'Import'}
        sub={fmtDateTime(b.created_at)}
      >
        <Badge s={b.batch_status} />
      </PageHead>
      <ErrorBox e={err} />

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card stat">
          <span className="n">{b.total_rows}</span>
          <span className="l">Lignes</span>
        </div>
        <div className="card stat">
          <span className="n" style={{ color: 'var(--success)' }}>{b.valid_rows}</span>
          <span className="l">Valides</span>
        </div>
        <div className="card stat">
          <span className="n" style={{ color: 'var(--danger)' }}>{b.invalid_rows}</span>
          <span className="l">Invalides</span>
        </div>
        <div className="card stat">
          <span className="n" style={{ color: 'var(--warning)' }}>{b.duplicate_rows}</span>
          <span className="l">Doublons</span>
        </div>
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

      <div className="row between" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>Détail des lignes</h2>
        <button
          type="button"
          className="btn secondary sm"
          onClick={() => download(`/batches/${id}/report.csv`, 'rapport-lot.csv')}
        >
          Rapport CSV
        </button>
      </div>

      <div className="table-wrap">
        <table aria-label="Détail des lignes du lot">
          <thead>
            <tr>
              <th scope="col">Ligne</th>
              <th scope="col">Bénéficiaire</th>
              <th scope="col">Intitulé</th>
              <th scope="col">Contrôle</th>
              <th scope="col">Traitement</th>
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r) => (
              <tr key={r.row_number}>
                <td>{r.row_number}</td>
                <td>
                  {r.raw_data.first_name} {r.raw_data.last_name}
                </td>
                <td>{r.raw_data.title}</td>
                <td>
                  <Badge s={r.validation_status} />
                  {r.error_details.map((e, i) => (
                    <div key={i} className="small" style={{ color: 'var(--danger)' }}>
                      {e.field ? `${e.field} : ` : ''}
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