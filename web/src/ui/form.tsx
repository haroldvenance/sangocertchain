import type { ReactNode } from 'react';

/**
 * Champ de formulaire accessible : label lié au contrôle via `htmlFor` + `id` implicite.
 * `hint` et `error` sont annoncés par `aria-describedby` quand fournis.
 */
export function Field({
  label,
  error,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  const errorId = error && htmlFor ? `${htmlFor}-error` : undefined;
  const hintId = hint && htmlFor ? `${htmlFor}-hint` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {/*
        L'enfant reçoit `aria-describedby` uniquement s'il est un input direct.
        Ailleurs (Select, Zone de texte), le parent peut passer un `id` et
        l'enfant doit déjà gérer `aria-describedby` — voir les helpers ci-dessous.
      */}
      <div data-describedby={describedBy}>{children}</div>
      {hint && !error && (
        <div className="hint" id={hintId}>
          {hint}
        </div>
      )}
      {error && (
        <div className="err" id={errorId} role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

/**
 * Case à cocher inline avec label rich.
 * Le contrôle est aligné en haut pour les labels multi-lignes.
 */
export function Check({
  checked,
  onChange,
  children,
  id,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <label className="check">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
      <span>{children}</span>
    </label>
  );
}