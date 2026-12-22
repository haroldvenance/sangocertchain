import { useState } from 'react';
import { get, post } from '../../api';
import { useAsync, useToast } from '../../ui/hooks';
import { Badge, Empty, ErrorBox, Field, Icon, Loading, Modal, PageHead, fmtDate, fmtDateTime } from '../../ui';
import { AdminGuard } from './guard';

/**
 * Validation des rapprochements d'identité (plateforme).
 * Aucune fusion automatique : quand un organisme pense qu'un homonyme est en fait la même personne,
 * il envoie une « demande de vérification » ; un administrateur SANGOTECH tranche ici.
 */
interface Person {
  identifier: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  organizations: string[];
  certificates: number;
}
interface Review {
  id: string;
  status: 'PENDING' | 'MERGED' | 'REJECTED';
  createdAt: string;
  requestedBy: { orgName: string; userEmail: string };
  submitted: { firstName: string; lastName: string; birthDate: string };
  existing: Person;
  note?: string | null;
}

function PersonBox({ title, p }: { title: string; p: { firstName: string; lastName: string; birthDate: string | null; identifier?: string; organizations?: string[]; certificates?: number } }) {
  return (
    <div className="card" style={{ boxShadow: 'none', background: 'var(--color-bg-subtle)' }}>
      <div className="muted small" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em' }}>{title}</div>
      <h3 style={{ margin: '4px 0' }}>{p.firstName} {p.lastName}</h3>
      <dl className="kv" style={{ gridTemplateColumns: '130px 1fr' }}>
        <dt>Date de naissance</dt>
        <dd>{p.birthDate ? fmtDate(p.birthDate) : '—'}</dd>
        {p.identifier && (<><dt>Identifiant</dt><dd className="mono">{p.identifier}</dd></>)}
        {p.organizations && (<><dt>Organismes</dt><dd>{p.organizations.join(', ') || '—'}</dd></>)}
        {p.certificates !== undefined && (<><dt>Certificats</dt><dd>{p.certificates}</dd></>)}
      </dl>
    </div>
  );
}

export function AdminIdentities() {
  const [tab, setTab] = useState<'PENDING' | 'DONE'>('PENDING');
  const { data, error, loading, reload } = useAsync<Review[]>(
    (s) => get(`/admin/identity-reviews?status=${tab}`, s),
    [tab],
  );
  const [modal, setModal] = useState<{ r: Review; decision: 'MERGE' | 'DIFFERENT' } | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const { show } = useToast();

  const resolve = async () => {
    if (!modal) return;
    setBusy(true);
    setErr(null);
    try {
      await post(`/admin/identity-reviews/${modal.r.id}/resolve`, { decision: modal.decision, note: note || undefined });
      show(modal.decision === 'MERGE' ? 'Fiches fusionnées.' : 'Marquées comme personnes différentes.', 'success');
      setModal(null);
      setNote('');
      reload();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminGuard>
      <PageHead title="Identités" sub="Demandes de vérification : même personne ou homonyme ? Aucune fusion n’est automatique." />

      <div className="tabs" role="tablist" aria-label="Filtre">
        <button type="button" role="tab" aria-selected={tab === 'PENDING'} onClick={() => setTab('PENDING')}>En attente</button>
        <button type="button" role="tab" aria-selected={tab === 'DONE'} onClick={() => setTab('DONE')}>Traitées</button>
      </div>

      <ErrorBox e={error} />
      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <div className="card"><Empty>{tab === 'PENDING' ? 'Aucune demande en attente.' : 'Aucune demande traitée.'}</Empty></div>
      ) : data ? (
        <div className="col">
          {data.map((r) => (
            <div key={r.id} className="card">
              <div className="row between">
                <div className="muted small">
                  {r.requestedBy.orgName} · {r.requestedBy.userEmail} · {fmtDateTime(r.createdAt)}
                </div>
                <Badge s={r.status === 'PENDING' ? 'IN_REVIEW' : r.status === 'MERGED' ? 'VALIDATED' : 'REJECTED'} />
              </div>
              <div className="grid g2" style={{ marginTop: 12 }}>
                <PersonBox title="Saisie par l’organisme" p={r.submitted} />
                <PersonBox title="Fiche existante" p={r.existing} />
              </div>
              {r.note && <p className="muted small" style={{ marginTop: 8 }}>Note : {r.note}</p>}
              {r.status === 'PENDING' && (
                <div className="row" style={{ marginTop: 12 }}>
                  <button type="button" className="btn" onClick={() => setModal({ r, decision: 'MERGE' })}>
                    <Icon name="link" size={16} /> Même personne — fusionner
                  </button>
                  <button type="button" className="btn secondary" onClick={() => setModal({ r, decision: 'DIFFERENT' })}>
                    <Icon name="users" size={16} /> Personnes différentes
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {modal && (
        <Modal title={modal.decision === 'MERGE' ? 'Fusionner les fiches ?' : 'Confirmer : personnes différentes ?'} onClose={() => setModal(null)}>
          <p>
            {modal.decision === 'MERGE'
              ? 'Les certificats seront rattachés à la fiche existante et l’identifiant de la fiche saisie sera retiré. Cette action est journalisée.'
              : 'La demande sera close et les deux personnes resteront distinctes (homonymes).'}
          </p>
          <ErrorBox e={err} />
          <Field label="Note interne (facultatif)" htmlFor="idr-note">
            <textarea id="idr-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </Field>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn secondary" onClick={() => setModal(null)}>Annuler</button>
            <button type="button" className={`btn${modal.decision === 'MERGE' ? ' danger' : ''}`} disabled={busy} onClick={resolve}>
              {modal.decision === 'MERGE' ? 'Fusionner' : 'Confirmer'}
            </button>
          </div>
        </Modal>
      )}
    </AdminGuard>
  );
}
