import { Link } from 'react-router-dom';
import { Badge, fmtDate, fmtDateTime } from '../ui';
import type { VerifyResult } from './types';

const OUT: Record<
  string,
  { k: 'success' | 'warning' | 'danger' | 'neutral'; icon: string; title: string; text: string }
> = {
  AUTHENTIC_ACTIVE: {
    k: 'success',
    icon: '✓',
    title: 'Certificat authentique',
    text: 'Ce certificat existe, il est actif et sa preuve d’authenticité est confirmée.',
  },
  REVOKED: {
    k: 'danger',
    icon: '✕',
    title: 'Certificat révoqué',
    text: 'L’organisme émetteur a révoqué ce certificat. Il n’est plus valide.',
  },
  REPLACED: {
    k: 'warning',
    icon: '↻',
    title: 'Certificat remplacé',
    text: 'Ce certificat a été remplacé par une version plus récente.',
  },
  PENDING: {
    k: 'warning',
    icon: '…',
    title: 'Vérification en attente',
    text: 'Le certificat est enregistré mais sa preuve est encore en cours de confirmation. Réessayez dans quelques minutes.',
  },
  ALTERED: {
    k: 'danger',
    icon: '!',
    title: 'Document altéré',
    text: 'Le fichier présenté ne correspond pas au document émis. Ne lui accordez aucune confiance.',
  },
  UNKNOWN: {
    k: 'neutral',
    icon: '?',
    title: 'Certificat introuvable',
    text: 'Aucun certificat ne correspond à cette référence ou à ce document. Vérifiez la saisie ou contactez l’organisme émetteur.',
  },
  UNAVAILABLE: {
    k: 'neutral',
    icon: '⏸',
    title: 'Vérification momentanément indisponible',
    text: 'Nous ne pouvons pas confirmer ce certificat pour le moment. Cela ne signifie pas qu’il est faux. Réessayez plus tard.',
  },
};

/**
 * Détail du motif quand la vérification renvoie UNAVAILABLE.
 * `PROOF_MISMATCH` est plus inquiétant que `BLOCKCHAIN_UNAVAILABLE` : la preuve
 * on-chain ne correspond PAS au hash attendu — signal de fraude potentielle.
 */
const UNAVAILABLE_DETAIL: Record<string, string> = {
  BLOCKCHAIN_UNAVAILABLE: 'Le service blockchain est temporairement injoignable.',
  PROOF_MISMATCH: 'La preuve enregistrée sur la blockchain ne correspond pas au document de référence.',
};

export function ResultCard({ r }: { r: VerifyResult }) {
  const o = OUT[r.status] ?? OUT.UNKNOWN;
  const reason = r.status === 'UNAVAILABLE' ? UNAVAILABLE_DETAIL[r.reason ?? ''] : undefined;

  return (
    <div className="col" style={{ gap: 18 }}>
      <div className={`result ${o.k}`} role="group" aria-labelledby="verify-title">
        <div className="ico" aria-hidden="true">
          {o.icon}
        </div>
        <div className="big" id="verify-title">
          {o.title}
        </div>
        <p style={{ margin: 0 }}>{o.text}</p>
        {reason && (
          <p className="small" style={{ marginTop: 8, opacity: 0.85 }}>
            {reason}
          </p>
        )}
      </div>

      {r.issuer && (
        <div className="card">
          <h3>Informations publiques</h3>
          <dl className="kv">
            <dt>Référence</dt>
            <dd className="mono">{r.publicId}</dd>
            <dt>Organisme émetteur</dt>
            <dd>{r.issuer}</dd>
            <dt>Type</dt>
            <dd>{r.certificateType}</dd>
            <dt>Date d’émission</dt>
            <dd>{fmtDate(r.issueDate)}</dd>
            {r.beneficiaryName && (
              <>
                <dt>Titulaire</dt>
                <dd>{r.beneficiaryName}</dd>
              </>
            )}
            {r.replacedBy && (
              <>
                <dt>Remplacé par</dt>
                <dd>
                  <Link to={`/verify/${r.replacedBy}`}>{r.replacedBy}</Link>
                </dd>
              </>
            )}
            <dt>Intégrité du fichier</dt>
            <dd>
              {r.integrity === 'CONFIRMED' ? (
                <Badge s="CONFIRMED" label="Fichier identique à l’original" />
              ) : r.integrity === 'ALTERED' ? (
                <Badge s="REVOKED" label="Fichier différent de l’original" />
              ) : (
                <span className="muted">Non contrôlée — déposez le PDF pour la vérifier</span>
              )}
            </dd>
            <dt>Preuve blockchain</dt>
            <dd>
              <Badge s={r.proof?.anchorStatus ?? 'PENDING'} />
              {r.proof?.explorerUrl && (
                <>
                  {' · '}
                  <a href={r.proof.explorerUrl} target="_blank" rel="noopener noreferrer">
                    Voir la transaction
                  </a>
                </>
              )}
            </dd>
            {r.publicId && (
              <>
                <dt>Preuve technique</dt>
                <dd>
                  <a
                    href={`/api/public/proof/${r.publicId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Télécharger le dossier de preuve (JSON)
                  </a>
                </dd>
              </>
            )}
            <dt>Vérifié le</dt>
            <dd>{fmtDateTime(r.checkedAt)}</dd>
          </dl>
        </div>
      )}
    </div>
  );
}