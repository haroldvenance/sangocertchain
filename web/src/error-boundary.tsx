import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useOffline } from './hooks';

// ---------------------------------------------------------------------------
// ErrorBoundary — capture les erreurs de rendu React pour éviter l'écran blanc.
// En production : message générique + bouton "Recharger".
// En développement : détails techniques repliés pour ne pas gêner l'utilisateur.
// ---------------------------------------------------------------------------

interface State {
  error: Error | null;
  info: ErrorInfo | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ info });
    // Journalisation locale. En production, brancher un collecteur distant
    // (Sentry, OpenTelemetry) sans exposer les données sensibles.
    // eslint-disable-next-line no-console
    console.error('[ErrorBoundary]', { message: error.message, stack: info.componentStack });
  }

  reset = () => this.setState({ error: null, info: null });

  render() {
    if (this.state.error) {
      const dev = import.meta.env.DEV;
      return (
        <div className="error-boundary">
          <div className="card">
            <h1>Une erreur est survenue</h1>
            <p className="muted">
              L’application a rencontré un problème inattendu. Vos données
              restent en sécurité.
            </p>
            {dev && this.state.info && (
              <details>
                <summary>Détails techniques (dev uniquement)</summary>
                <pre>{this.state.error.message}</pre>
                <pre>{this.state.info.componentStack}</pre>
              </details>
            )}
            <div className="row" style={{ marginTop: 16 }}>
              <button type="button" className="btn" onClick={this.reset}>
                Réessayer
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  window.location.href = '/';
                }}
              >
                Retour à l’accueil
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => window.location.reload()}
              >
                Recharger la page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---------------------------------------------------------------------------
// OfflineBanner — bannière sticky affichée quand le navigateur est hors ligne.
// Le rendu ne bloque pas l'application : les formulaires restent visibles, les
// requêtes échoueront avec un message d'erreur approprié (ApiError NETWORK).
// ---------------------------------------------------------------------------

export function OfflineBanner() {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <div className="offline-banner" role="alert">
      <strong>Vous êtes hors ligne.</strong>{' '}
      Les actions réseau échoueront jusqu’au retour de la connexion.
    </div>
  );
}