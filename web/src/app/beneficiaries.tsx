import { useState } from 'react';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Alert, Avatar, Empty, ErrorBox, Icon, Loading, PageHead, Pager, StatCard } from '../ui';
import { useTranslation } from '../i18n';
import { useAsync } from '../ui/hooks';
import { BeneficiaryModal } from './certificates';

interface Beneficiary {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  external_reference: string | null;
  issued_count: number;
  /** Identifiant unique attribué à la création (ex. BEN-000123) */
  identifier: string;
  /** NONE : pas d'accès · INVITED : invitation envoyée · ACTIVE : compte activé · SUSPENDED : accès coupé */
  account_status: 'NONE' | 'INVITED' | 'ACTIVE' | 'SUSPENDED';
}
interface BeneficiaryList {
  total: number;
  page: number;
  items: Beneficiary[];
}

export function Beneficiaries() {
  const { can } = useAuth();
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(false);
  const [link, setLink] = useState<{ name: string; url: string; identifier: string; emailQueued: boolean } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);

  const { data, error, loading, reload } = useAsync<BeneficiaryList>(
    (signal) => get(`/beneficiaries?page=${page}&q=${encodeURIComponent(q)}`, signal),
    [page, q],
  );

  return (
    <>
      <PageHead
        title="Bénéficiaires"
        sub={fr ? 'Gestion des apprenants, participants et bénéficiaires.' : 'Manage learners, participants and beneficiaries.'}
      >
        {can('beneficiary.manage') && (
          <button type="button" className="btn" onClick={() => setModal(true)}>
            <Icon name="plus" size={18} />
            Nouveau bénéficiaire
          </button>
        )}
      </PageHead>

      {data && !q && (
        <div className="stats s3">
          <StatCard icon="users" tone="violet" value={data.total} label="Total" />
          <StatCard
            icon="checkCircle"
            tone="green"
            value={data.items.filter((b) => b.issued_count > 0).length}
            label={fr ? 'Avec certificat (cette page)' : 'With certificate (this page)'}
          />
          <StatCard
            icon="user"
            tone="slate"
            value={data.items.filter((b) => b.issued_count === 0).length}
            label={fr ? 'Sans certificat (cette page)' : 'Without certificate (this page)'}
          />
        </div>
      )}

      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input
            placeholder={fr ? 'Rechercher (nom, e-mail, ID)…' : 'Search (name, email, ID)…'}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label="Rechercher un bénéficiaire"
          />
        </div>
      </div>

      <ErrorBox e={error ?? err} />

      {link && (
        <Alert kind="success">
          <div style={{ minWidth: 0 }}>
            <strong>{link.name}</strong> — {fr ? 'identifiant' : 'identifier'} <span className="mono">{link.identifier}</span>.{' '}
            {link.emailQueued
              ? fr ? 'L’invitation a été mise en file pour envoi par e-mail.' : 'The invitation has been queued for email delivery.'
              : fr ? 'Aucun e-mail envoyé : transmettez ce lien d’activation au bénéficiaire (valable 7 jours) :' : 'No email sent: give this activation link to the beneficiary (valid 7 days):'}
            {!link.emailQueued && (
              <div className="row" style={{ marginTop: 8, flexWrap: 'nowrap' }}>
                <span className="mono" style={{ flex: 1, minWidth: 0 }}>{link.url}</span>
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => navigator.clipboard?.writeText(link.url)}
                >
                  <Icon name="copy" size={14} />
                  {fr ? 'Copier' : 'Copy'}
                </button>
              </div>
            )}
          </div>
        </Alert>
      )}

      {loading && !data ? (
        <Loading rows={4} />
      ) : data && data.items.length === 0 ? (
        <div className="card">
          <Empty>
            Aucun bénéficiaire.
            {can('beneficiary.manage') && (
              <>
                {' '}
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setModal(true)}
                >
                  Créer le premier
                </button>
              </>
            )}
          </Empty>
        </div>
      ) : data ? (
        <>
          <div className="table-wrap">
            <table aria-label="Liste des bénéficiaires">
              <thead>
                <tr>
                  <th scope="col">Nom</th>
                  <th scope="col">{fr ? 'Identifiant' : 'Identifier'}</th>
                  <th scope="col">E-mail</th>
                  <th scope="col">{fr ? 'Espace personnel' : 'Personal space'}</th>
                  <th scope="col">{fr ? 'Certificats' : 'Certificates'}</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div className="cell-user">
                        <Avatar name={`${b.first_name} ${b.last_name}`} size={34} />
                        <div>
                          <strong>{b.last_name} {b.first_name}</strong>
                          <div className="muted small">{b.external_reference}</div>
                        </div>
                      </div>
                    </td>
                    <td><span className="id-chip">{b.identifier}</span></td>
                    <td>{b.email ?? '—'}</td>
                    <td>
                      {b.account_status === 'ACTIVE' ? (
                        <span className="badge success">{fr ? 'Compte actif' : 'Active'}</span>
                      ) : b.account_status === 'INVITED' ? (
                        <span className="badge warning">{fr ? 'Invitation envoyée' : 'Invited'}</span>
                      ) : b.account_status === 'SUSPENDED' ? (
                        <span className="badge danger">{fr ? 'Suspendu' : 'Suspended'}</span>
                      ) : (
                        <span className="badge neutral">{fr ? 'Pas d’accès' : 'No access'}</span>
                      )}
                    </td>
                    <td>{b.issued_count}</td>
                    <td>
                      {can('beneficiary.manage') && b.account_status !== 'ACTIVE' && b.account_status !== 'SUSPENDED' && (
                        <button
                          type="button"
                          className="btn secondary sm"
                          disabled={busyId === b.id}
                          onClick={async () => {
                            setBusyId(b.id);
                            setErr(null);
                            try {
                              // Crée (ou renvoie) l'accès à l'espace personnel lié à l'identifiant du bénéficiaire.
                              const r = await post<{ identifier: string; activationUrl: string; emailQueued: boolean }>(
                                `/beneficiaries/${b.id}/account`,
                              );
                              setLink({ name: `${b.first_name} ${b.last_name}`, url: r.activationUrl, identifier: r.identifier, emailQueued: r.emailQueued });
                              reload();
                            } catch (e) {
                              setErr(e);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                        >
                          <Icon name={b.account_status === 'INVITED' ? 'refresh' : 'userPlus'} size={15} />
                          {b.account_status === 'INVITED'
                            ? fr ? 'Renvoyer l’invitation' : 'Resend invite'
                            : fr ? 'Créer l’accès' : 'Create access'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} size={25} onPage={setPage} noun={fr ? 'bénéficiaires' : 'beneficiaries'} />
        </>
      ) : null}

      {modal && (
        <BeneficiaryModal
          onClose={() => setModal(false)}
          onSaved={() => {
            setModal(false);
            reload();
          }}
        />
      )}
    </>
  );
}
