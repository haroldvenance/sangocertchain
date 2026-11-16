import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth';
import {
  ForgotPage,
  HomePage,
  InvitationPage,
  LoginPage,
  PortalPage,
  PublicLayout,
  RegisterPage,
  ResetPage,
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
  AdminOps,
  AdminOrgDetail,
  AdminOrgs,
  AdminOverview,
  AdminSupport,
} from './pages-admin';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route
          path="/"
          element={
            <PublicLayout>
              <HomePage />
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
          <Route path="admin" element={<AdminOverview />} />
          <Route path="admin/organismes" element={<AdminOrgs />} />
          <Route path="admin/organismes/:id" element={<AdminOrgDetail />} />
          <Route path="admin/ancrages" element={<AdminAnchors />} />
          <Route path="admin/exploitation" element={<AdminOps />} />
          <Route path="admin/support" element={<AdminSupport />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}