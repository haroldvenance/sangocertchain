import { useTheme } from './theme';
import { Icon } from './ui/icons';

/**
 * Bouton de bascule de thème (barres denses, en-tête public) :
 *  - clic gauche : alterne clair ↔ sombre (passe en mode manuel)
 *  - clic droit : repasse en mode automatique (suit le système)
 *  - `compact` : icône seule
 */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { preference, resolved, toggle, set } = useTheme();
  const label =
    preference === 'auto' ? `Auto (${resolved})` : preference === 'dark' ? 'Sombre' : 'Clair';
  return (
    <button
      type="button"
      className={compact ? 'icon-btn' : 'btn secondary sm'}
      onClick={toggle}
      onContextMenu={(e) => {
        e.preventDefault();
        set('auto');
      }}
      title={`Thème : ${label} — clic : basculer, clic droit : automatique`}
      aria-label={`Thème : ${label}. Cliquer pour basculer, clic droit pour revenir à l’automatique.`}
    >
      <Icon name={resolved === 'dark' ? 'moon' : 'sun'} size={18} />
      {!compact && <span>{label}</span>}
    </button>
  );
}

/**
 * Sélecteur segmenté ☀ / ☾ (sidebar de l'app).
 * Deux boutons explicites : plus lisible qu'une bascule pour un réglage de préférence.
 */
export function ThemeSwitch() {
  const { resolved, set } = useTheme();
  return (
    <div className="theme-seg" role="group" aria-label="Thème">
      <button type="button" aria-pressed={resolved === 'light'} aria-label="Thème clair" title="Clair" onClick={() => set('light')}>
        <Icon name="sun" size={16} />
      </button>
      <button type="button" aria-pressed={resolved === 'dark'} aria-label="Thème sombre" title="Sombre" onClick={() => set('dark')}>
        <Icon name="moon" size={16} />
      </button>
    </div>
  );
}
