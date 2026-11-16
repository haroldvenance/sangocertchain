import { useState } from 'react';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Alert, Empty, ErrorBox, Loading, PageHead, Pager } from '../ui';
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
}
interface BeneficiaryList {
  total: number;
  page: number;
  items: Beneficiary[];
}

export function Beneficiaries() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);

  const { data, error, loading, reload } = useAsync<BeneficiaryList>(
    (signal) => get(`/beneficiaries?page=${page}&q=${encodeURIComponent(q)}`, signal),
    [page, q],
  );

  return (
    <>
      <PageHead title="Bénéficiaires">
        {can('beneficiary.manage') && (
          <button type="button" className="btn" onClick={() => setModal(true)}>
            Nouveau bénéficiaire
          </button>
        )}
      </PageHead>

      <input
        style={{ maxWidth: 340, marginBottom: 14 }}
        placeholder="Rechercher…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
        aria-label="Rechercher un bénéficiaire"
      />

      <ErrorBox e={error ?? err} />

      {link && (
        <Alert kind="success">
          Lien d’accès généré (valable 30 jours) : <span className="mono">{link}</span>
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
                  <th scope="col">E-mail</th>
                  <th scope="col">Téléphone</th>
                  <th scope="col">Certificats émis</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((b) => (
                  <tr key={b.id}>
                    <td>
                      {b.last_name} {b.first_name}
                      <div className="muted small">{b.external_reference}</div>
                    </td>
                    <td>{b.email ?? '—'}</td>
                    <td>{b.phone ?? '—'}</td>
                    <td>{b.issued_count}</td>
                    <td>
                      {can('beneficiary.manage') && (
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={async () => {
                            try {
                              setLink((await post(`/beneficiaries/${b.id}/portal-link`)).url);
                            } catch (e) {
                              setErr(e);
                            }
                          }}
                        >
                          Lien d’accès
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} size={25} onPage={setPage} />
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