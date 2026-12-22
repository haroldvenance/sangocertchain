import { useState } from 'react';
import { api, get, patch } from '../api';
import {
  Badge, ErrorBox, Field, Icon, Loading, PageHead, fmtDate, type IconName,
} from '../ui';
import { useTranslation } from '../i18n';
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
  logo_url: string | null;
  status: string;
  require_approval: boolean;
  disclose_beneficiary_name: boolean;
  documents: OrgDocument[];
  // Nouveaux champs pour l'en-tête du certificat
  rccm: string | null;
  niu: string | null;
  bp: string | null;
  address: string | null;
  contact: string | null;
}

export function Settings() {
  const { data: o, error, reload } = useAsync<OrgData>(
    (s) => get('/organization', s),
    [],
  );
  const [err, setErr] = useState<unknown>(null);
  const [dt, setDt] = useState('STATUTS');
  const [tab, setTab] = useState<'rules' | 'brand' | 'docs' | 'company'>('rules');
  const { lang } = useTranslation();
  const fr = lang === 'fr';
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

  const uploadLogo = async (file: File) => {
    setErr(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api('POST', '/organization/logo', fd);
      show('Logo mis à jour.', 'success');
      reload();
    } catch (e) {
      setErr(e);
    }
  };

  return (
    <>
      <PageHead
        title="Paramètres"
        sub={fr ? `Configurez ${o.legal_name} et personnalisez vos certificats.` : `Configure ${o.legal_name} and customize your certificates.`}
      >
        <Badge s={o.status} />
      </PageHead>
      <ErrorBox e={err} />

      <div className="tabs" role="tablist" aria-label="Sections des paramètres">
        {([
          ['rules', 'shieldCheck', fr ? 'Règles d’émission' : 'Issuance rules'],
          ['brand', 'image', fr ? 'Identité visuelle' : 'Visual identity'],
          ['company', 'building', fr ? 'Informations entreprise' : 'Company details'],
          ['docs', 'file', fr ? 'Pièces justificatives' : 'Supporting documents'],
        ] as [typeof tab, IconName, string][]).map(([k, ic, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            <Icon name={ic} size={16} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'rules' && (
      <div className="grid">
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
              <strong>Afficher le nom du titulaire sur la page publique</strong>
              <br />
              <span className="muted small">
                Désactivé par défaut (protection des données personnelles).
              </span>
            </span>
          </label>
        </div>
      </div>
      )}

      {tab === 'brand' && (
      <div className="grid">
        <div className="card">
          <h3>Identité visuelle</h3>
          <div className="grid g2" style={{ alignItems: 'start' }}>
            <div>
              <Field label="Logo de l'organisme" htmlFor="logo-upload">
                <div style={{ 
                  width: 100, height: 100, borderRadius: 12, border: '2px dashed var(--color-border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12,
                  background: 'var(--color-bg-subtle)', overflow: 'hidden'
                }}>
                  {o.logo_url ? (
                    <img src={o.logo_url} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  ) : (
                    <Icon name="image" size={32} color="var(--color-text-muted)" />
                  )}
                </div>
                <input 
                  id="logo-upload" 
                  type="file" 
                  accept="image/png,image/jpeg,image/svg+xml" 
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadLogo(f);
                  }}
                  style={{ fontSize: 12 }}
                />
              </Field>
            </div>
            <div>
              <Field label="Couleur des certificats" htmlFor="brand-color">
                <input
                  id="brand-color"
                  type="color"
                  value={o.brand_color}
                  onChange={(e) => save({ brandColor: e.target.value })}
                  style={{ width: '100%', height: 42, padding: 2, cursor: 'pointer' }}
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
        </div>
      </div>
      )}

      {tab === 'company' && (
      <div className="grid">
        <div className="card">
          <h3>Informations de l'entreprise (pour l'en-tête)</h3>
          <div className="grid g2">
            <Field label="Adresse (Siège social)" htmlFor="address">
              <input id="address" defaultValue={o.address ?? ''} onBlur={(e) => e.target.value !== (o.address ?? '') && save({ address: e.target.value })} placeholder="Ex. Douala, Akwa Rue Pau" />
            </Field>
            <Field label="N° RCCM" htmlFor="rccm">
              <input id="rccm" defaultValue={o.rccm ?? ''} onBlur={(e) => e.target.value !== (o.rccm ?? '') && save({ rccm: e.target.value })} placeholder="Ex. CM-DLA-03-2026-B13-00332" />
            </Field>
            <Field label="NIU" htmlFor="niu">
              <input id="niu" defaultValue={o.niu ?? ''} onBlur={(e) => e.target.value !== (o.niu ?? '') && save({ niu: e.target.value })} placeholder="Ex. M032618496749B" />
            </Field>
            <Field label="Boîte Postale (BP)" htmlFor="bp">
              <input id="bp" defaultValue={o.bp ?? ''} onBlur={(e) => e.target.value !== (o.bp ?? '') && save({ bp: e.target.value })} placeholder="Ex. 11933 Douala - Cameroun" />
            </Field>
            <Field label="Contact (Téléphone)" htmlFor="contact">
              <input id="contact" defaultValue={o.contact ?? ''} onBlur={(e) => e.target.value !== (o.contact ?? '') && save({ contact: e.target.value })} placeholder="Ex. (+237) 697 461 971" />
            </Field>
          </div>
        </div>
      </div>
      )}

      {tab === 'docs' && (
      <div className="card">
        <h3>Pièces justificatives</h3>
        {o.status === 'IN_REVIEW' && (
          <p className="muted">
            Déposez les documents permettant à SANGOTECH de valider votre organisme (PDF, PNG ou JPEG, 5 Mo max).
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
                          d.review_status === 'PENDING' ? 'PENDING'
                          : d.review_status === 'ACCEPTED' ? 'CONFIRMED' : 'FAILED'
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
          <select style={{ maxWidth: 240 }} value={dt} onChange={(e) => setDt(e.target.value)} aria-label="Type de document">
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
      )}
    </>
  );
}