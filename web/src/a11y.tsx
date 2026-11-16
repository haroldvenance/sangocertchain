import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Lien d'évitement (skip link).
 * Placé en tout début de page, il est hors écran et devient visible au focus
 * clavier (Tab depuis la barre d'adresse). Permet de sauter directement au
 * contenu principal en évitant la navigation répétée.
 *
 * Nécessite que la cible ait `id={targetId}` et `tabIndex={-1}` sur un
 * élément `<main>` (ou autre landmark).
 */
export function SkipLink({ targetId = 'main-content' }: { targetId?: string }) {
  return (
    <a href={`#${targetId}`} className="skip-link">
      Aller au contenu principal
    </a>
  );
}

/**
 * Gestion du focus au changement de route (pattern WCAG pour SPA).
 *
 * - Au tout premier rendu : aucun focus forcé (l'utilisateur commence depuis
 *   le chrome du navigateur, comme sur un site classique).
 * - Sur chaque changement de `pathname` : focus sur `<main>`. Cela permet aux
 *   lecteurs d'écran d'annoncer le nouveau contenu et aux utilisateurs clavier
 *   de repartir du haut du contenu.
 * - Ne réagit ni à `search` ni à `hash` (filtres, ancres → pas de saut de page).
 * - N'interfère pas avec les modales (elles capturent le focus elles-mêmes).
 */
export function RouteFocus({ targetId = 'main-content' }: { targetId?: string }) {
  const location = useLocation();
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const el = document.getElementById(targetId);
    if (el) el.focus({ preventScroll: false });
  }, [location.pathname, targetId]);

  return null;
}

/**
 * Bouton d'impression.
 * Utilise `window.print()` : le CSS `@media print` (voir styles.css F6) gère
 * la mise en page — masquage des boutons/sidebar/footer, sauts de page
 * propres, affichage des URLs externes, couleurs préservées.
 */
export function PrintButton({ label = 'Imprimer' }: { label?: string }) {
  return (
    <button
      type="button"
      className="btn secondary no-print"
      onClick={() => window.print()}
      aria-label="Imprimer cette page"
    >
      {label}
    </button>
  );
}