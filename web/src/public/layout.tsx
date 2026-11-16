import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../logo';
import { ThemeToggle } from '../theme-toggle';
import { SkipLink } from '../a11y';

/**
 * En-tête + pied de page communs aux pages publiques.
 * - `minimal` : masque « Vérifier un certificat » et « Espace organisme »
 *   (utile sur les pages de connexion / inscription pour rester focalisé).
 * - `ThemeToggle` est toujours présent.
 * - SkipLink en tête : accessible au clavier (Tab depuis l'adresse).
 * - `<main id="main-content" tabIndex={-1}>` : cible du skip link et du
 *   focus au changement de route (RouteFocus dans main.tsx).
 */
export function PublicLayout({
  children,
  minimal = false,
}: {
  children: ReactNode;
  minimal?: boolean;
}) {
  return (
    <div className="pub">
      <SkipLink />
      <header>
        <div className="in">
          <Link to="/" className="logo" aria-label="SangoCertChain — Accueil">
            <Logo size={28} />
            <span>SangoCertChain</span>
          </Link>
          <nav className="row" aria-label="Navigation principale">
            {!minimal && (
              <Link to="/" className="hide-mobile">
                Vérifier un certificat
              </Link>
            )}
            <ThemeToggle compact />
            {!minimal && (
              <Link to="/connexion" className="btn secondary sm">
                Espace organisme
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer>
        SangoCertChain — certificats numériques vérifiables, ancrés sur blockchain.
        Aucune donnée personnelle n’est inscrite sur la blockchain.
      </footer>
    </div>
  );
}