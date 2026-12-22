import { Fragment, useState, type FormEvent } from 'react';
import { get, post } from '../api';
import { Alert, Badge, Empty, ErrorBox, Icon, Loading, Modal, PageHead, StatCard, fmtDate, fmtDateTime } from '../ui';
import { useTranslation } from '../i18n';
import { useAsync, useToast } from '../ui/hooks';

interface BillingData {
  credits: number;
  subscription: any | null;
  ledger: any[];
  invoices: {
    id: string;
    invoice_number: string;
    amount: number;
    currency: string;
    status: string;
    issued_at: string | null;
    paid_at: string | null;
    credits_quantity: number;
    proof_status: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
    review_note: string | null;
  }[];
}

const PACKS = [
  { id: 'p25', credits: 25, priceXaf: 15400, name: 'Essentiel', priceUsd: 25 },
  { id: 'p100', credits: 100, priceXaf: 52200, name: 'Standard', priceUsd: 85 },
  { id: 'p500', credits: 500, priceXaf: 215000, name: 'Pro', priceUsd: 350 },
  { id: 'p2000', credits: 2000, priceXaf: 675600, name: 'Institution', priceUsd: 1100 },
];
const XAF = new Intl.NumberFormat('fr-FR');
interface PaymentOrder { id: string; invoiceNumber: string; amount: number; currency: string; credits: number }

export function Billing() {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const { show } = useToast();
  
  const { data, error, loading, reload } = useAsync<BillingData>((s) => get('/billing', s), []);
  
  const [selectedPack, setSelectedPack] = useState<typeof PACKS[0] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [paymentOrder, setPaymentOrder] = useState<PaymentOrder | null>(null);
  const [transactionReference, setTransactionReference] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState<unknown>(null);

  const handleOrder = async () => {
    if (!selectedPack) return;
    setBusy(true);
    setErr(null);
    try {
      const order = await post<PaymentOrder>('/billing/orders', { packId: selectedPack.id });
      setPaymentOrder(order);
      setTransactionReference('');
      setProofFile(null);
      show(fr ? 'Votre demande est créée. Effectuez le paiement puis envoyez sa preuve.' : 'Your order is ready. Pay and submit the proof.', 'success');
      setSelectedPack(null);
      reload();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  const submitProof = async (e: FormEvent) => {
    e.preventDefault();
    if (!paymentOrder || !proofFile) return;
    setProofBusy(true); setProofError(null);
    try {
      const form = new FormData();
      form.append('transactionReference', transactionReference.trim());
      form.append('proof', proofFile);
      await post(`/billing/invoices/${paymentOrder.id}/proof`, form);
      show(fr ? 'Preuve envoyée. Les crédits seront ajoutés après vérification.' : 'Proof submitted. Credits will be added after review.', 'success');
      setPaymentOrder(null); setProofFile(null); setTransactionReference(''); reload();
    } catch (e) { setProofError(e); }
    finally { setProofBusy(false); }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;

  const LABEL: Record<string, string> = {
    GRANT: fr ? 'Crédit' : 'Credit',
    CONSUME: fr ? 'Émission' : 'Issuance',
    RELEASE: fr ? 'Libération' : 'Release',
    ADJUST: fr ? 'Ajustement' : 'Adjustment',
  };

  return (
    <>
      <PageHead
        title="Crédits & facturation"
        sub={fr ? 'Gérez vos crédits d’émission, achetez des packs et consultez vos factures.' : 'Manage credits, buy packs, and view invoices.'}
      />

      <div className="stats">
        <StatCard icon="layers" tone="green" value={data.credits} label={fr ? 'Crédits disponibles' : 'Available credits'} />
        <StatCard icon="award" tone="violet" value={data.subscription?.plan ?? '—'} label={fr ? 'Formule' : 'Plan'} />
      </div>

      {/* Section Achat de packs */}
      <div className="card" style={{ marginBottom: 24, background: 'var(--color-bg-subtle)' }}>
        <h3>{fr ? 'Recharger mes crédits' : 'Top up credits'}</h3>
        <p className="muted small" style={{ marginBottom: 16 }}>
          {fr ? 'Choisissez un pack, payez par MTN MoMo puis déposez la référence et la capture. Les crédits seront ajoutés après vérification.' : 'Choose a pack, pay with MTN MoMo, then submit the transaction reference and receipt. Credits are added after review.'}
        </p>
        
        <div className="grid g4">
          {PACKS.map((p) => (
            <div 
              key={p.id} 
              className={`card ${selectedPack?.id === p.id ? 'is-selected' : ''}`}
              style={{ 
                cursor: 'pointer', 
                border: selectedPack?.id === p.id ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                background: selectedPack?.id === p.id ? 'var(--color-bg-hover)' : '#fff'
              }}
              onClick={() => setSelectedPack(p)}
            >
              <div style={{ fontWeight: 800, fontSize: 18, color: 'var(--color-text-heading)' }}>{p.name}</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--color-primary)', margin: '8px 0' }}>{p.credits} <span style={{ fontSize: 14, fontWeight: 600 }}>crédits</span></div>
              <div style={{ color: 'var(--color-text-heading)', fontWeight: 750 }}>{XAF.format(p.priceXaf)} FCFA</div>
              <div className="muted small" style={{ marginTop: 4 }}>{fr ? `Équivalent indicatif : ${p.priceUsd} $` : `Indicative equivalent: $${p.priceUsd}`}</div>
            </div>
          ))}
        </div>

        <div className="row" style={{ marginTop: 24, justifyContent: 'flex-end' }}>
          <button 
            type="button" 
            className="btn" 
            disabled={!selectedPack || busy}
            onClick={handleOrder}
          >
            <Icon name="shoppingCart" size={18} />
            {busy ? (fr ? 'Envoi...' : 'Sending...') : (fr ? 'Commander ce pack' : 'Order this pack')}
          </button>
        </div>
      </div>

      <ErrorBox e={err} />

      <div className="split even">
        <div className="card balance-card">
          <h3>{fr ? 'Mon solde' : 'My balance'}</h3>
          <span className="coin"><Icon name="coins" size={34} /></span>
          <span className="big">{data.credits}</span>
        </div>
        
        {/* Liste des factures */}
        <div className="card">
          <h3>{fr ? 'Mes factures' : 'My invoices'}</h3>
          {data.invoices.length === 0 ? (
            <Empty>{fr ? 'Aucune facture pour le moment.' : 'No invoices yet.'}</Empty>
          ) : (
            <div className="table-wrap" style={{ boxShadow: 'none', margin: 0 }}>
              <table>
                <tbody>
                  {data.invoices.map((i) => <Fragment key={i.id}>
                    <tr key={i.id}>
                      <td className="mono">{i.invoice_number}</td>
                      <td>{XAF.format(Number(i.amount))} {i.currency}</td>
                      <td><Badge s={i.status === 'PAID' ? 'CONFIRMED' : i.proof_status === 'PENDING' ? 'PENDING' : i.proof_status === 'REJECTED' ? 'REJECTED' : i.status} label={i.status === 'PAID' ? (fr ? 'Payée' : 'Paid') : i.proof_status === 'PENDING' ? (fr ? 'Preuve à vérifier' : 'Proof under review') : i.proof_status === 'REJECTED' ? (fr ? 'Preuve refusée' : 'Proof rejected') : (fr ? 'Paiement attendu' : 'Awaiting payment')} /></td>
                      <td>
                        {i.status === 'ISSUED' && i.proof_status !== 'PENDING' && <button className="btn secondary sm" onClick={() => { setPaymentOrder({ id: i.id, invoiceNumber: i.invoice_number, amount: Number(i.amount), currency: i.currency, credits: i.credits_quantity }); setTransactionReference(''); setProofFile(null); }}>
                          {i.proof_status === 'REJECTED' ? (fr ? 'Renvoyer la preuve' : 'Resubmit proof') : (fr ? 'Payer / déposer la preuve' : 'Pay / submit proof')}
                        </button>}
                      </td>
                    </tr>
                    {i.proof_status === 'REJECTED' && i.review_note && <tr key={`${i.id}-note`}><td colSpan={4} className="small muted">{fr ? 'Motif :' : 'Reason:'} {i.review_note}</td></tr>}
                  </Fragment>)}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {paymentOrder && <Modal title={fr ? `Paiement ${paymentOrder.invoiceNumber}` : `Payment ${paymentOrder.invoiceNumber}`} onClose={() => setPaymentOrder(null)}>
        <div className="col" style={{ gap: 12 }}>
          <Alert kind="info">
            {fr ? 'Effectuez le transfert MTN MoMo en reprenant exactement le montant et le nom ci-dessous. Indiquez le numéro de facture en motif si l’application le permet.' : 'Send the exact MTN MoMo amount to the recipient below. Include the invoice number as the payment note if available.'}
          </Alert>
          <dl className="kv">
            <dt>{fr ? 'Facture' : 'Invoice'}</dt><dd className="mono">{paymentOrder.invoiceNumber}</dd>
            <dt>{fr ? 'Pack' : 'Pack'}</dt><dd>{paymentOrder.credits} {fr ? 'crédits' : 'credits'}</dd>
            <dt>{fr ? 'Montant exact' : 'Exact amount'}</dt><dd><strong>{XAF.format(paymentOrder.amount)} FCFA</strong></dd>
            <dt>Réseau</dt><dd>MTN MoMo</dd>
            <dt>{fr ? 'Numéro' : 'Number'}</dt><dd className="mono">670781073</dd>
            <dt>{fr ? 'Bénéficiaire' : 'Recipient'}</dt><dd>NSANGOU MOULIEM GHISLAIN</dd>
          </dl>
          <form className="col" onSubmit={submitProof}>
            <ErrorBox e={proofError} />
            <label className="field"><span>{fr ? 'Référence de transaction MTN MoMo' : 'MTN MoMo transaction reference'}</span><input value={transactionReference} onChange={(e) => setTransactionReference(e.target.value)} minLength={3} maxLength={120} required /></label>
            <label className="field"><span>{fr ? 'Capture de la transaction (PNG, JPEG ou WebP, 5 Mo max.)' : 'Transaction receipt (PNG, JPEG or WebP, max 5 MB)'}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] ?? null)} required /></label>
            <p className="muted small">{fr ? 'La preuve est visible uniquement par les administrateurs autorisés. Aucun crédit n’est ajouté avant confirmation du paiement.' : 'Only authorized administrators can view the proof. Credits are added after payment confirmation.'}</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" type="submit" disabled={proofBusy || !proofFile}>{proofBusy ? (fr ? 'Envoi…' : 'Sending…') : (fr ? 'Envoyer la preuve' : 'Submit proof')}</button></div>
          </form>
        </div>
      </Modal>}
    </>
  );
}
