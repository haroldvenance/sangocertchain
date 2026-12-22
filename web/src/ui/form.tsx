import type { ReactNode } from 'react';

export function Field({
  label, error, hint, htmlFor, children,
}: {
  label: ReactNode; // <-- MODIFIÉ ICI : Accepte maintenant du JSX (pour l'astérisque)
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
      <div data-describedby={describedBy}>{children}</div>
      {hint && !error && <div className="hint" id={hintId}>{hint}</div>}
      {error && <div className="err" id={errorId} role="alert">{error}</div>}
    </div>
  );
}

export function Check({
  checked, onChange, children, id, disabled,
}: {
  checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; id?: string; disabled?: boolean;
}) {
  return (
    <label className="check">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
      <span>{children}</span>
    </label>
  );
}