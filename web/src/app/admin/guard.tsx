import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../auth';
import { Loading } from '../../ui';

/**
 * Garde d'accès : seuls les administrateurs plateforme voient le contenu.
 * - Redirige vers `/app` si l'utilisateur est authentifié mais pas admin.
 * - Affiche un skeleton pendant le chargement initial de `/auth/me`.
 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  if (loading) return <Loading rows={4} />;
  if (!me?.isPlatformAdmin) return <Navigate to="/app" replace />;
  return <>{children}</>;
}