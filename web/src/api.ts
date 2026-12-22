export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

let activeOrg: string | null = typeof localStorage === 'undefined' ? null : localStorage.getItem('sct_org');
export const setActiveOrg = (id: string) => {
  activeOrg = id;
  localStorage.setItem('sct_org', id);
};

export interface ApiOptions {
  signal?: AbortSignal;
}

async function realApi<T = any>(
  method: string,
  path: string,
  body?: unknown,
  opts?: ApiOptions,
): Promise<T> {
  const h: Record<string, string> = { 'X-Requested-With': 'sangocertchain' };
  if (activeOrg) h['X-Org-Id'] = activeOrg;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: h,
      body: payload,
      credentials: 'include',
      signal: opts?.signal,
    });
  } catch (e) {
    // AbortError : ne pas envelopper (utilisé par useAsync pour ignorer la promesse)
    if ((e as Error)?.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK', 'Connexion impossible. Vérifiez votre réseau puis réessayez.');
  }
  if (!res.ok) {
    let j: any;
    try {
      j = await res.json();
    } catch {
      /* réponse non JSON */
    }
    throw new ApiError(
      res.status,
      j?.error?.code ?? 'ERROR',
      j?.error?.message ?? 'Une erreur est survenue.',
      Array.isArray(j?.error?.details) ? j.error.details : undefined,
    );
  }
  const ct = res.headers.get('content-type') ?? '';
  return (ct.includes('json') ? res.json() : res.blob()) as Promise<T>;
}

export const api = realApi;

export const get = <T = any>(p: string, signal?: AbortSignal) =>
  api<T>('GET', p, undefined, { signal });
export const post = <T = any>(p: string, b?: unknown, signal?: AbortSignal) =>
  api<T>('POST', p, b ?? {}, { signal });
export const patch = <T = any>(p: string, b?: unknown, signal?: AbortSignal) =>
  api<T>('PATCH', p, b ?? {}, { signal });
export const del = <T = any>(p: string, signal?: AbortSignal) =>
  api<T>('DELETE', p, undefined, { signal });

export async function download(path: string, filename: string) {
  const blob = await api<Blob>('GET', path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
export async function openBlob(path: string) {
  const blob = await api<Blob>('GET', path);
  window.open(URL.createObjectURL(blob), '_blank', 'noopener,noreferrer');
}
export const fieldErr = (e: unknown, f: string) =>
  e instanceof ApiError ? e.details?.find((d) => d.field === f)?.message : undefined;
