import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api';
import { toast, type ToastKind } from './overlay';

/**
 * Requête asynchrone avec annulation automatique.
 * - Si `fn` accepte un `AbortSignal`, l'`useAsync` annule la requête en cours
 *   au démontage ou au changement de dépendances (nécessite `api(..., { signal })`).
 * - Compatible avec l'ancien usage `useAsync(() => get(...), [])` — le signal
 *   est simplement ignoré par les fonctions qui ne le consomment pas.
 */
export function useAsync<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  deps: unknown[],
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setLoading(true);
    fn(controller.signal)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e) => {
        if (!alive) return;
        if ((e as Error)?.name === 'AbortError') return;
        setError(e);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);

  const reload = useCallback(() => setN((x) => x + 1), []);
  return { data, error, loading, reload };
}

/**
 * Hook hérité : renvoie `{ show, node }`. `node` vaut `null` (le rendu passe
 * désormais par le `<Toaster />` global) — la signature est conservée pour ne
 * pas casser les écrans existants.
 */
export function useToast() {
  return {
    show: (msg: string, kind: ToastKind = 'info') => {
      toast(msg, kind);
    },
    node: null,
  };
}

/**
 * Focalise automatiquement le premier champ en erreur d'une `ApiError`.
 * À appeler dans un formulaire dont les messages d'erreur proviennent du backend.
 */
export function useFocusFirstError(error: unknown) {
  useEffect(() => {
    if (!(error instanceof ApiError)) return;
    const field = error.details?.[0]?.field;
    if (!field) return;
    const selector = `[name="${field}"], [data-field="${field}"]`;
    const el = document.querySelector<HTMLElement>(selector);
    el?.focus();
  }, [error]);
}