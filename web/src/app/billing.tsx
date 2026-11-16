import { get } from '../api';
import { Alert, Badge, ErrorBox, Loading, PageHead, fmtDateTime } from '../ui';
import { useAsync } from '../ui/hooks';

interface BillingData {
  credits: number;
  subscription:
    | {
        status: string;
        start_date: string;
        end_date: string | null;
        plan: string;
        included_credits: number;
      }
    | null;
  ledger: {
    id: string;
    transaction_type: string;
    quantity: number;
    balance_after: number;
    reason: string | null;
    created_at: string;
  }[];
  invoices: {
    id: string;
    invoice_number: string;
    amount: number;
    currency: string;
    status: string;
    issued_at: string | null;
    paid_at: string | null;
  }[];
}

export function Billing() {
  const { data, error, loading } = useAsync<BillingData>(
    (s) => get('/billing', s),
    [],
  );

  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;

  return (
    <>
      <PageHead title="Crédits & facturation" />

      <div className="grid g3">
        <div className="card stat">
          <span className="n">{data.credits}</span>
          <span className="l">Crédits d’émission restants</span>
        </div>
        <div className="card stat">
          <span className="n" style={{ fontSize: 20 }}>{data.subscription?.plan ?? '—'}</span>
          <span className="l">Formule</span>
        </div>
        <div className="card stat">
          <span className="n" style={{ fontSize: 20 }}>
            {data.subscription ? <Badge s={data.subscription.status} /> : '—'}
          </span>
          <span className="l">Abonnement</span>
        </div>
      </div>

      <Alert kind="info">
        <span>
          Pour recharger vos crédits, contactez SANGOTECH. Le paiement en ligne n’est pas
          encore activé.
        </span>
      </Alert>

      <h2>Mouvements de crédits</h2>
      <div className="table-wrap">
        <table aria-label="Mouvements de crédits">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Mouvement</th>
              <th scope="col">Quantité</th>
              <th scope="col">Solde</th>
              <th scope="col">Motif</th>
            </tr>
          </thead>
          <tbody>
            {data.ledger.map((l) => (
              <tr key={l.id}>
                <td>{fmtDateTime(l.created_at)}</td>
                <td>
                  {
                    {
                      GRANT: 'Crédit',
                      CONSUME: 'Émission',
                      RELEASE: 'Libération',
                      ADJUST: 'Ajustement',
                    }[l.transaction_type as string] ?? l.transaction_type
                  }
                </td>
                <td style={{ color: l.quantity < 0 ? 'var(--danger)' : 'var(--success)' }}>
                  {l.quantity > 0 ? '+' : ''}
                  {l.quantity}
                </td>
                <td>{l.balance_after}</td>
                <td className="muted">{l.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}