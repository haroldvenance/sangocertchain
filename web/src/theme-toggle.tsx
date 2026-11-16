import { useTheme } from './theme';

/**
 * Bouton de bascule de thème :
 *  - clic gauche : alterne clair ↔ sombre (passe en mode manuel)
 *  - clic droit : repasse en mode automatique (suit le système)
 *  - `compact` : icône seule, pour les barres denses
 */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { preference, resolved, toggle, set } = useTheme();
  const label =
    preference === 'auto' ? `Auto (${resolved})` : preference === 'dark' ? 'Sombre' : 'Clair';
  const icon = preference === 'auto' ? '◐' : resolved === 'dark' ? '☾' : '☀';
  return (
    <button
      type="button"
      className={compact ? 'btn ghost sm' : 'btn secondary sm'}
      onClick={toggle}
      onContextMenu={(e) => {
        e.preventDefault();
        set('auto');
      }}
      title={`Thème : ${label} — clic : basculer, clic droit : automatique`}
      aria-label={`Thème : ${label}. Cliquer pour basculer, clic droit pour revenir à l’automatique.`}
    >
      <span aria-hidden="true">{icon}</span>
      {!compact && <span>{label}</span>}
    </button>
  );
}