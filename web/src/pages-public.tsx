// Façade de compatibilité. Les vraies implémentations sont dans ./public/*.
export { PublicLayout } from './public/layout';
export { HomePage } from './public/home';
export { VerifyPage } from './public/verify';
export { LoginPage, RegisterPage } from './public/auth';
export { ForgotPage, ResetPage, InvitationPage } from './public/auth-misc';
export { PortalPage } from './public/portal';
export { EspaceLoginPage, EspaceActivationPage, EspacePage, EspaceForgotPage, EspaceResetPage } from './public/espace';
export { ResultCard } from './public/verify-result';
export { qrDataUrl } from './public/qr';
export { PrivacyPage, TermsPage, LegalNoticePage } from './public/legal';
export type { VerifyResult } from './public/types';
export { ApiError } from './api';
