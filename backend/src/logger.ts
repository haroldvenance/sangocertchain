// backend/src/logger.ts
// Logger JSON minimaliste : zéro dépendance, redaction récursive.
// Remplace `console.log(JSON.stringify(...))` dans le worker et les services.
// Peut être remplacé par Pino en Phase 5 sans casser les appelants.

type Level = 'debug' | 'info' | 'warn' | 'error';
const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const LEVEL = LEVELS[(process.env.LOG_LEVEL as Level) ?? 'info'] ?? 20;

// Clés sensibles : casse-insensible, singulier/pluriel, préfixes/suffixes courants.
// Test `SENSITIVE.test(key)` sur le nom exact de la clé.
const SENSITIVE = /pass(word)?|pwd|secret|token|api[_-]?key|private[_-]?key|authorization|cookie|pem|signature|manifest[_-]?canonical/i;
const MAX_DEPTH = 6;

function redactDeep(v: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '<max-depth>';
  if (v === null || v === undefined) return v;
  const t = typeof v;
  if (t === 'string' || t === 'number' || t === 'boolean' || t === 'bigint') return v;
  if (Array.isArray(v)) return v.map((x) => redactDeep(x, depth + 1));
  if (v instanceof Error) return { name: v.name, message: v.message };
  if (t === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = SENSITIVE.test(k) ? '<redacted>' : redactDeep(val, depth + 1);
    }
    return out;
  }
  return String(v);
}

function emit(level: Level, msg: string, ctx?: Record<string, unknown>): void {
  if (LEVELS[level] < LEVEL) return;
  const line = JSON.stringify({
    t: new Date().toISOString(),
    svc: process.env.SERVICE_NAME ?? 'sangocertchain',
    level,
    m: msg,
    ...(redactDeep(ctx ?? {}) as Record<string, unknown>),
  }) + '\n';
  if (level === 'warn' || level === 'error') process.stderr.write(line);
  else process.stdout.write(line);
}

export const log = {
  debug: (m: string, ctx?: Record<string, unknown>) => emit('debug', m, ctx),
  info:  (m: string, ctx?: Record<string, unknown>) => emit('info',  m, ctx),
  warn:  (m: string, ctx?: Record<string, unknown>) => emit('warn',  m, ctx),
  error: (m: string, ctx?: Record<string, unknown>) => emit('error', m, ctx),
};