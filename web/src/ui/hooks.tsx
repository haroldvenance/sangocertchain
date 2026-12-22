import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api';
import { toast, type ToastKind } from './overlay';

export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setLoading(true);
    fn(controller.signal)
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e) => { if (alive && (e as Error)?.name !== 'AbortError') setError(e); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; controller.abort(); };
  }, [...deps, n]);

  const reload = useCallback(() => setN((x) => x + 1), []);
  return { data, error, loading, reload };
}

export function useToast() {
  return {
    show: (msg: string, kind: ToastKind = 'info') => toast(msg, kind),
    node: null,
  };
}

export function useFocusFirstError(error: unknown) {
  useEffect(() => {
    if (!(error instanceof ApiError)) return;
    const field = error.details?.[0]?.field;
    if (!field) return;
    const el = document.querySelector<HTMLElement>(`[name="${field}"], [data-field="${field}"]`);
    el?.focus();
  }, [error]);
}