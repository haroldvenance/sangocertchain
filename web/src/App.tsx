import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth';
import {
  EspaceActivationPage,
  EspaceLoginPage,
  EspaceForgotPage,
  EspaceResetPage,
  EspacePage,
  ForgotPage,
  HomePage,
  InvitationPage,
  LegalNoticePage,
  LoginPage,
  PortalPage,
  PrivacyPage,
  PublicLayout,
  RegisterPage,
  ResetPage,
  TermsPage,
  VerifyPage,
} from './pages-public';
import {
  AuditLog,
  Batches,
  BatchDetail,
  Beneficiaries,
  Billing,
  CertificateDetail,
  CertificateList,
  CertificateNew,
  Dashboard,
  Members,
  Settings,
  Shell,
} from './pages-app';
import {
  AdminAnchors,
  AdminIdentities,
  AdminOps,
  AdminOrgDetail,
  AdminOrgs,
  AdminOverview,
  AdminPayments,
  AdminSupport,
} from './pages-admin';
import { ExplorerPage } from './app/explorer';
import { RouteMetadata } from './route-metadata';

export default function App() {
  return (
    <AuthProvider>
      <RouteMetadata />
      <Routes>
        {/* --- ROUTES PUBLIQUES --- */}
        <Route
          path="/"
          element={
            <PublicLayout>
              <HomePage />
            </PublicLayout>
          }
        />
        <Route
          path="/explorer"
          element={
            <PublicLayout>
              <ExplorerPage />
            </PublicLayout>
          }
        />
        <Route
          path="/verify/:publicId"
          element={
            <PublicLayout>
              <VerifyPage />
            </PublicLayout>
          }
        />
        <Route
          path="/mes-certificats/:token"
          element={
            <PublicLayout>
              <PortalPage />
            </PublicLayout>
          }
        />

        {/* --- ESPACE BÉNÉFICIAIRE (identifiant personnel) --- */}
        <Route path="/espace" element={<PublicLayout minimal><EspacePage /></PublicLayout>} />
        <Route path="/espace/connexion" element={<PublicLayout minimal><EspaceLoginPage /></PublicLayout>} />
        <Route path="/espace/mot-de-passe-oublie" element={<PublicLayout minimal><EspaceForgotPage /></PublicLayout>} />
        <Route path="/espace/reset/:token" element={<PublicLayout minimal><EspaceResetPage /></PublicLayout>} />
        <Route path="/espace/activation/:token" element={<PublicLayout minimal><EspaceActivationPage /></PublicLayout>} />

        {/* --- PAGES LÉGALES --- */}
        <Route
          path="/confidentialite"
          element={
            <PublicLayout>
              <PrivacyPage />
            </PublicLayout>
          }
        />
        <Route
          path="/conditions"
          element={
            <PublicLayout>
              <TermsPage />
            </PublicLayout>
          }
        />
        <Route
          path="/mentions-legales"
          element={
            <PublicLayout>
              <LegalNoticePage />
            </PublicLayout>
          }
        />

        {/* --- ROUTES D'AUTHENTIFICATION --- */}
        <Route
          path="/connexion"
          element={
            <PublicLayout minimal>
              <LoginPage />
            </PublicLayout>
          }
        />
        <Route
          path="/inscription"
          element={
            <PublicLayout minimal>
              <RegisterPage />
            </PublicLayout>
          }
        />
        <Route
          path="/mot-de-passe-oublie"
          element={
            <PublicLayout minimal>
              <ForgotPage />
            </PublicLayout>
          }
        />
        <Route
          path="/reset/:token"
          element={
            <PublicLayout minimal>
              <ResetPage />
            </PublicLayout>
          }
        />
        <Route
          path="/invitation/:token"
          element={
            <PublicLayout minimal>
              <InvitationPage />
            </PublicLayout>
          }
        />

        {/* --- ROUTES APPLICATIVES (PROTÉGÉES) --- */}
        <Route path="/app" element={<Shell />}>
          <Route index element={<Dashboard />} />
          <Route path="certificats" element={<CertificateList />} />
          <Route path="certificats/nouveau" element={<CertificateNew />} />
          <Route path="certificats/:id" element={<CertificateDetail />} />
          <Route path="lots" element={<Batches />} />
          <Route path="lots/:id" element={<BatchDetail />} />
          <Route path="beneficiaires" element={<Beneficiaries />} />
          <Route path="membres" element={<Members />} />
          <Route path="facturation" element={<Billing />} />
          <Route path="journal" element={<AuditLog />} />
          <Route path="parametres" element={<Settings />} />

          {/* Routes Admin */}
          <Route path="admin" element={<AdminOverview />} />
          <Route path="admin/organismes" element={<AdminOrgs />} />
          <Route path="admin/organismes/:id" element={<AdminOrgDetail />} />
          <Route path="admin/ancrages" element={<AdminAnchors />} />
          <Route path="admin/identites" element={<AdminIdentities />} />
          <Route path="admin/paiements" element={<AdminPayments />} />
          <Route path="admin/exploitation" element={<AdminOps />} />
          <Route path="admin/support" element={<AdminSupport />} />
        </Route>

        {/* Redirection par défaut */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
