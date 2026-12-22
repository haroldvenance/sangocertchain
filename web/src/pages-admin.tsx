// Façade de compatibilité. Les vraies implémentations sont dans ./app/admin/*.
// `App.tsx` importe depuis ce fichier : ne pas casser les exports ci-dessous.
export { AdminOverview } from './app/admin/overview';
export { AdminOrgs, AdminOrgDetail } from './app/admin/orgs';
export { AdminAnchors } from './app/admin/anchors';
export { AdminSupport } from './app/admin/support';
export { AdminOps } from './app/admin/ops';
export { AdminIdentities } from './app/admin/identities';
export { AdminPayments } from './app/admin/payments';
