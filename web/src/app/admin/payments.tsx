import { useState } from 'react';
import { get, post } from '../../api';
import { AdminGuard } from './guard';
import { useAsync, useToast } from '../../ui/hooks';
import { Alert, ErrorBox, Loading, PageHead } from '../../ui';

interface PaymentProof {
  proof_id: string;
  invoice_id: string;
  transaction_reference: string;
  original_filename: string;
  mime_type: string;
  submitted_at: string;
  invoice_number: string;
  amount: string | number;
  currency: string;
  credits_quantity: number;
  organization_id: string;
  organization_name: string;
}

const formatXaf = (amount: string | number) => `${new Intl.NumberFormat('fr-FR').format(Number(amount))} FCFA`;

export function AdminPayments() {
  const { data, error, loading, reload } = useAsync<PaymentProof[]>((signal) => get('/admin/billing/payment-proofs', signal), []);
  const { show } = useToast();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const review = async (proof: PaymentProof, decision: 'APPROVE' | 'REJECT') => {
    setBusyId(proof.proof_id); setActionError(null);
    try {
      await post(`/admin/billing/payment-proofs/${proof.proof_id}/review`, { decision, note: notes[proof.proof_id]?.trim() || undefined });
      show(decision === 'APPROVE' ? `Paiement ${proof.invoice_number} confirmé, ${proof.credits_quantity} crédits ajoutés.` : `Preuve ${proof.invoice_number} refusée.`, 'success');
      reload();
    } catch (e) { setActionError(e); }
    finally { setBusyId(null); }
  };

  return <AdminGuard>
    <PageHead title="Paiements manuels" sub="Vérifiez les preuves MTN MoMo avant d’ajouter les crédits aux organismes." />
    {loading && !data && <Loading rows={4} />}
    <ErrorBox e={error} />
    <ErrorBox e={actionError} />
    {data && data.length === 0 && <Alert kind="success">Aucune preuve de paiement en attente.</Alert>}
    <div className="col">
      {data?.map((p) => <article className="card" key={p.proof_id}>
        <div className="card-head">
          <div><h3 style={{ marginBottom: 4 }}>{p.organization_name}</h3><span className="muted small">Facture {p.invoice_number} · {new Date(p.submitted_at).toLocaleString('fr-FR')}</span></div>
          <strong>{formatXaf(p.amount)}</strong>
        </div>
        <dl className="kv">
          <dt>Pack</dt><dd>{p.credits_quantity} crédits</dd>
          <dt>Canal</dt><dd>MTN MoMo</dd>
          <dt>Référence de transaction</dt><dd className="mono">{p.transaction_reference}</dd>
        </dl>
        <div style={{ margin: '8px 0 18px', padding: 12, background: 'var(--color-bg-subtle)', borderRadius: 10 }}>
          <img src={`/api/admin/billing/payment-proofs/${p.proof_id}/file`} alt={`Preuve de paiement ${p.invoice_number}`} style={{ display: 'block', maxWidth: '100%', maxHeight: 520, margin: '0 auto', objectFit: 'contain' }} />
        </div>
        <label className="field"><span>Motif (obligatoire en cas de refus)</span><input value={notes[p.proof_id] ?? ''} onChange={(e) => setNotes((prev) => ({ ...prev, [p.proof_id]: e.target.value }))} maxLength={500} /></label>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 10 }}>
          <button className="btn danger" type="button" disabled={busyId === p.proof_id || !(notes[p.proof_id] ?? '').trim()} onClick={() => review(p, 'REJECT')}>{busyId === p.proof_id ? 'Traitement…' : 'Refuser la preuve'}</button>
          <button className="btn" type="button" disabled={busyId === p.proof_id} onClick={() => review(p, 'APPROVE')}>{busyId === p.proof_id ? 'Traitement…' : 'Confirmer le paiement'}</button>
        </div>
      </article>)}
    </div>
  </AdminGuard>;
}
