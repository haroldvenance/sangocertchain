import { useState } from 'react';
import { api, get, patch } from '../api';
import {
  Badge, ErrorBox, Field, Loading, PageHead, fmtDate,
} from '../ui';
import { useAsync, useFocusFirstError, useToast } from '../ui/hooks';

interface OrgDocument {
  id: string;
  original_filename: string;
  document_type: string;
  review_status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  uploaded_at: string;
}
interface OrgData {
  legal_name: string;
  trade_name: string | null;
  brand_color: string;
  status: string;
  require_approval: boolean;
  disclose_beneficiary_name: boolean;
  documents: OrgDocument[];
}

export function Settings() {
  const { data: o, error, reload } = useAsync<OrgData>(
    (s) => get('/organization', s),
    [],
  );
  const [err, setErr] = useState<unknown>(null);
  const [dt, setDt] = useState('STATUTS');
  const { show } = useToast();
  useFocusFirstError(err);

  if (!o) return error ? <ErrorBox e={error} /> : <Loading />;

  const save = async (b: object) => {
    setErr(null);
    try {
      await patch('/organization', b);
      show('Paramètres enregistrés.', 'success');
      reload();
    } catch (e) {
      setErr(e);
    }
  };

  return (
    <>
      <PageHead title="Paramètres" sub={o.legal_name}>
        <Badge s={o.status} />
      </PageHead>
      <ErrorBox e={err} />

      <div className="grid g2">
        <div className="card">
          <h3>Règles d’émission</h3>
          <label className="check">
            <input
              type="checkbox"
              checked={o.require_approval}
              onChange={(e) => save({ requireApproval: e.target.checked })}
            />
            <span>
              <strong>Exiger une approbation avant émission</strong>
              <br />
              <span className="muted small">
                Les émetteurs soumettent, un approbateur valide.
              </span>
            </span>
          </label>
          <div className="spacer" />
          <label className="check">
            <input
              type="checkbox"
              checked={o.disclose_beneficiary_name}
              onChange={(e) => save({ discloseBeneficiaryName: e.target.checked })}
            />
            <span>
              <strong>Afficher le nom du titulaire sur la page publique de vérification</strong>
              <br />
              <span className="muted small">
                Désactivé par défaut (protection des données personnelles).
                Informez vos bénéficiaires avant d’activer.
              </span>
            </span>
          </label>
        </div>

        <div className="card">
          <h3>Identité visuelle</h3>
          <Field label="Couleur des certificats" htmlFor="brand-color">
            <input
              id="brand-color"
              type="color"
              value={o.brand_color}
              onChange={(e) => save({ brandColor: e.target.value })}
              style={{ width: 80, padding: 2 }}
            />
          </Field>
          <Field label="Nom commercial affiché" htmlFor="trade-name">
            <input
              id="trade-name"
              defaultValue={o.trade_name ?? ''}
              onBlur={(e) =>
                e.target.value !== (o.trade_name ?? '') && save({ tradeName: e.target.value })
              }
            />
          </Field>
        </div>
      </div>

      <div className="spacer" />

      <div className="card">
        <h3>Pièces justificatives</h3>
        {o.status === 'IN_REVIEW' && (
          <p className="muted">
            Déposez les documents permettant à SANGOTECH de valider votre organisme
            (PDF, PNG ou JPEG, 5 Mo max).
          </p>
        )}
        {o.documents.length > 0 && (
          <div className="table-wrap" style={{ marginBottom: 12 }}>
            <table aria-label="Pièces justificatives">
              <tbody>
                {o.documents.map((d) => (
                  <tr key={d.id}>
                    <td>{d.original_filename}</td>
                    <td>{d.document_type}</td>
                    <td>{fmtDate(d.uploaded_at)}</td>
                    <td>
                      <Badge
                        s={
                          d.review_status === 'PENDING'
                            ? 'PENDING'
                            : d.review_status === 'ACCEPTED'
                            ? 'CONFIRMED'
                            : 'FAILED'
                        }
                        label={
                          {
                            PENDING: 'À examiner',
                            ACCEPTED: 'Accepté',
                            REJECTED: 'Refusé',
                          }[d.review_status]
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row">
          <select
            style={{ maxWidth: 240 }}
            value={dt}
            onChange={(e) => setDt(e.target.value)}
            aria-label="Type de document"
          >
            <option value="STATUTS">Statuts</option>
            <option value="IMMATRICULATION">Immatriculation (RCCM…)</option>
            <option value="IDENTITE_REPRESENTANT">Pièce d’identité du représentant</option>
            <option value="AUTRE">Autre</option>
          </select>
          <input
            type="file"
            style={{ maxWidth: 320 }}
            accept="application/pdf,image/png,image/jpeg"
            aria-label="Choisir un document à déposer"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const fd = new FormData();
                fd.append('documentType', dt);
                fd.append('file', f);
                await api('POST', '/organization/documents', fd);
                show('Document déposé.', 'success');
                reload();
              } catch (x) {
                setErr(x);
              }
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </>
  );
}