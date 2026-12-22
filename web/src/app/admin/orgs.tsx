import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { get, openBlob, post } from '../../api';
import { useAsync, useFocusFirstError, useToast } from '../../ui/hooks';
import {
  Alert, Badge, Empty, ErrorBox, Field, Icon, Loading, Modal, PageHead, StatCard, fmtDate,
} from '../../ui';
import { AdminGuard } from './guard';

// ---------------------------------------------------------------------------
// Liste des organismes
// ---------------------------------------------------------------------------
interface OrgRow {
  id: string;
  legal_name: string;
  trade_name: string | null;
  organization_type: string;
  country_code: string;
  city: string | null;
  email: string;
  status: string;
  created_at: string;
  documents: number;
  issued: number;
}

export function AdminOrgs() {
  const nav = useNavigate();
  const [status, setStatus] = useState(
    new URLSearchParams(location.search).get('status') ?? '',
  );
  const [q, setQ] = useState('');

  const { data, error, loading } = useAsync<OrgRow[]>(
    (s) =>
      get(
        `/admin/organizations?q=${encodeURIComponent(q)}${
          status ? `&status=${status}` : ''
        }`,
        s,
      ),
    [status, q],
  );

  // Compteurs globaux (indépendants des filtres), via la vue d'ensemble admin.
  const ov = useAsync<{ organizations: { status: string; n: number }[] }>(
    (sig) => get('/admin/overview', sig),
    [],
  );
  const oc = (st: string) => ov.data?.organizations.find((r) => r.status === st)?.n ?? 0;

  return (
    <AdminGuard>
      <PageHead title="Organismes" sub="Gestion des établissements, centres de formation et entreprises." />

      {ov.data && (
        <div className="stats">
          <StatCard icon="landmark" tone="violet" value={ov.data.organizations.reduce((a, r) => a + r.n, 0)} label="Total" />
          <StatCard icon="checkCircle" tone="green" value={oc('VALIDATED')} label="Validés" />
          <StatCard icon="clock" tone="amber" value={oc('IN_REVIEW')} label="En attente" />
          <StatCard icon="xCircle" tone="red" value={oc('SUSPENDED')} label="Suspendus" />
        </div>
      )}

      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input
            placeholder="Rechercher un organisme (nom, email…)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Rechercher un organisme"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filtrer par statut"
        >
          <option value="">Tous</option>
          <option value="IN_REVIEW">À valider</option>
          <option value="VALIDATED">Validés</option>
          <option value="SUSPENDED">Suspendus</option>
          <option value="REJECTED">Rejetés</option>
        </select>
      </div>

      <ErrorBox e={error} />

      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <div className="card">
          <Empty>
            Aucun organisme ne correspond.
            {(q || status) && (
              <>
                {' '}
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    setQ('');
                    setStatus('');
                  }}
                >
                  Réinitialiser les filtres
                </button>
              </>
            )}
          </Empty>
        </div>
      ) : data ? (
        <div className="table-wrap">
          <table aria-label="Liste des organismes">
            <thead>
              <tr>
                <th scope="col">Organisme</th>
                <th scope="col">Type</th>
                <th scope="col">Ville</th>
                <th scope="col">Pièces</th>
                <th scope="col">Émis</th>
                <th scope="col">Statut</th>
                <th scope="col">Inscrit le</th>
              </tr>
            </thead>
            <tbody>
              {data.map((o) => (
                <tr
                  key={o.id}
                  className="click"
                  onClick={() => nav(`/app/admin/organismes/${o.id}`)}
                >
                  <td>
                    <div className="cell-user">
                      <span className="cell-ico"><Icon name="landmark" size={17} /></span>
                      <div>
                        <strong>{o.legal_name}</strong>
                        <div className="muted small">{o.email}</div>
                      </div>
                    </div>
                  </td>
                  <td>{o.organization_type}</td>
                  <td>{o.city ?? '—'}</td>
                  <td>{o.documents}</td>
                  <td>{o.issued}</td>
                  <td><Badge s={o.status} /></td>
                  <td>{fmtDate(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </AdminGuard>
  );
}

// ---------------------------------------------------------------------------
// Détail d'un organisme
// ---------------------------------------------------------------------------
interface OrgDoc {
  id: string;
  document_type: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  review_status: string;
  uploaded_at: string;
}
interface OrgMember {
  email: string;
  first_name: string;
  last_name: string;
  role_code: string;
  status: string;
}
interface OrgDetail {
  id: string;
  legal_name: string;
  trade_name: string | null;
  organization_type: string;
  country_code: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  email: string;
  website: string | null;
  registration_number: string | null;
  representative_name: string;
  status: string;
  status_reason: string | null;
  created_at: string;
  validated_at: string | null;
  validated_by: string | null;
  credits: number;
  documents: OrgDoc[];
  members: OrgMember[];
}

type ModalKind = 'reject' | 'suspend' | 'credits' | null;

export function AdminOrgDetail() {
  const { id = '' } = useParams();
  const { data: o, error, loading, reload } = useAsync<OrgDetail>(
    (s) => get(`/admin/organizations/${id}`, s),
    [id],
  );

  const [modal, setModal] = useState<ModalKind>(null);
  const [reason, setReason] = useState('');
  const [qty, setQty] = useState(10);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const { show } = useToast();
  useFocusFirstError(err);

  const closeModal = () => {
    setModal(null);
    setReason('');
    setErr(null);
  };

  const submitDecision = async (action: 'validate' | 'reject' | 'suspend' | 'reactivate') => {
    setErr(null);
    setBusy(true);
    try {
      await post(`/admin/organizations/${id}/${action}`, { reason: reason || undefined });
      show(
        {
          validate: 'Organisme validé.',
          reject: 'Organisme rejeté.',
          suspend: 'Organisme suspendu.',
          reactivate: 'Organisme réactivé.',
        }[action],
        action === 'reject' || action === 'suspend' ? 'warning' : 'success',
      );
      closeModal();
      reload();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const submitCredits = async () => {
    setErr(null);
    setBusy(true);
    try {
      await post(`/admin/organizations/${id}/credits`, { quantity: qty, reason });
      show('Crédits ajustés.', 'success');
      closeModal();
      reload();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !o) return <Loading rows={5} />;
  if (error) return <ErrorBox e={error} />;
  if (!o) return null;

  return (
    <AdminGuard>
      <PageHead title={o.legal_name} sub={`${o.organization_type} · ${o.city ?? ''}`}>
        <Badge s={o.status} />
      </PageHead>

      <ErrorBox e={err} />

      <div className="row" style={{ marginBottom: 16 }}>
        {['IN_REVIEW', 'REJECTED'].includes(o.status) && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => submitDecision('validate')}
          >
            Valider l’organisme
          </button>
        )}
        {o.status === 'IN_REVIEW' && (
          <button type="button" className="btn danger" onClick={() => setModal('reject')}>
            Rejeter
          </button>
        )}
        {o.status === 'VALIDATED' && (
          <>
            <button type="button" className="btn secondary" onClick={() => setModal('credits')}>
              Ajuster les crédits
            </button>
            <button type="button" className="btn danger" onClick={() => setModal('suspend')}>
              Suspendre
            </button>
          </>
        )}
        {o.status === 'SUSPENDED' && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => submitDecision('reactivate')}
          >
            Réactiver
          </button>
        )}
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>Identité</h3>
          <dl className="kv">
            <dt>E-mail</dt>
            <dd>{o.email}</dd>
            <dt>Téléphone</dt>
            <dd>{o.phone ?? '—'}</dd>
            <dt>Immatriculation</dt>
            <dd>{o.registration_number ?? '—'}</dd>
            <dt>Représentant</dt>
            <dd>{o.representative_name}</dd>
            <dt>Adresse</dt>
            <dd>{[o.address, o.city, o.country_code].filter(Boolean).join(', ')}</dd>
            <dt>Crédits</dt>
            <dd><strong>{o.credits}</strong></dd>
            {o.status_reason && (
              <>
                <dt>Motif</dt>
                <dd>{o.status_reason}</dd>
              </>
            )}
            {o.validated_at && (
              <>
                <dt>Validé le</dt>
                <dd>{fmtDate(o.validated_at)}</dd>
              </>
            )}
          </dl>
        </div>

        <div className="card">
          <h3>Pièces justificatives</h3>
          {o.documents.length === 0 ? (
            <p className="muted">Aucune pièce déposée.</p>
          ) : (
            o.documents.map((d) => (
              <div
                key={d.id}
                className="row between"
                style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}
              >
                <span>
                  {d.document_type} — {d.original_filename}
                </span>
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => openBlob(`/admin/organizations/${id}/documents/${d.id}`)}
                >
                  Ouvrir
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="spacer" />

      <div className="card">
        <h3>Membres</h3>
        <div className="table-wrap">
          <table aria-label="Membres de l’organisme">
            <thead>
              <tr>
                <th scope="col">Nom</th>
                <th scope="col">E-mail</th>
                <th scope="col">Rôle</th>
                <th scope="col">Statut</th>
              </tr>
            </thead>
            <tbody>
              {o.members.map((m) => (
                <tr key={m.email}>
                  <td>{m.first_name} {m.last_name}</td>
                  <td>{m.email}</td>
                  <td>{m.role_code}</td>
                  <td><Badge s={m.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <Modal
          title={
            {
              reject: 'Rejeter la demande',
              suspend: 'Suspendre l’organisme',
              credits: 'Ajuster les crédits',
            }[modal]
          }
          onClose={closeModal}
        >
          <ErrorBox e={err} />

          {modal === 'credits' && (
            <Field label="Quantité (négative pour retirer)" htmlFor="credits-qty">
              <input
                id="credits-qty"
                name="quantity"
                type="number"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
              />
            </Field>
          )}

          <Field
            label="Motif"
            hint="Journalisé. 5 caractères minimum."
            htmlFor="decision-reason"
          >
            <textarea
              id="decision-reason"
              name="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              autoFocus
            />
          </Field>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn secondary" onClick={closeModal}>
              Annuler
            </button>
            <button
              type="button"
              className="btn"
              disabled={reason.trim().length < 5 || busy}
              onClick={modal === 'credits' ? submitCredits : () => submitDecision(modal)}
            >
              Confirmer
            </button>
          </div>
        </Modal>
      )}
    </AdminGuard>
  );
}