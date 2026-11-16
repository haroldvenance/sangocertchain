// Façade de compatibilité. Les vraies implémentations sont dans ./app/*.
// `App.tsx` importe depuis ce fichier : ne pas casser les exports ci-dessous.
export { Shell } from './app/shell';
export { Dashboard } from './app/dashboard';
export { CertificateList, CertificateNew, CertificateDetail } from './app/certificates';
export { Beneficiaries } from './app/beneficiaries';
export { Batches, BatchDetail } from './app/batches';
export { Members } from './app/members';
export { Settings } from './app/settings';
export { Billing } from './app/billing';
export { AuditLog } from './app/audit';
export { del } from './api';