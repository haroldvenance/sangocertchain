/**
 * Gestion du thème clair/sombre.
 * - Préférence : 'light' | 'dark' | 'auto' (persistée dans localStorage `sct_theme`).
 * - Résolution : 'auto' suit la préférence système (`prefers-color-scheme`).
 * - Application : attribute `data-theme` sur `<html>` + `color-scheme` + meta theme-color.
 *
 * `theme-bootstrap.js` résout le thème AVANT le chargement du bundle applicatif (pas de FOUC).
 * `initTheme()` réapplique la valeur (idempotent) et branche le listener système.
 */
import { useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'auto';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'sct_theme';
const EVENT = 'sct-theme-change';

const mql: MediaQueryList | null =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

function systemResolved(): ResolvedTheme {
  return mql?.matches ? 'dark' : 'light';
}

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'auto') return v;
  } catch {
    /* localStorage indisponible (mode privé strict) */
  }
  return 'auto';
}

function resolve(pref: ThemePreference): ResolvedTheme {
  return pref === 'auto' ? systemResolved() : pref;
}

function applyToDom(resolved: ResolvedTheme): void {
  const html = document.documentElement;
  html.setAttribute('data-theme', resolved);
  html.style.colorScheme = resolved;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = resolved === 'dark' ? '#0B0920' : '#4C1D95';
}

function emit(preference: ThemePreference, resolved: ResolvedTheme): void {
  window.dispatchEvent(
    new CustomEvent(EVENT, { detail: { preference, resolved } }),
  );
}

export function getThemePreference(): ThemePreference {
  return readPreference();
}

export function getResolvedTheme(): ResolvedTheme {
  return resolve(readPreference());
}

export function setThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    /* ignore */
  }
  const resolved = resolve(pref);
  applyToDom(resolved);
  emit(pref, resolved);
}

/** Bascule light ↔ dark. Passe la préférence en manuel (n'est plus 'auto'). */
export function toggleTheme(): ThemePreference {
  const next: ThemePreference = resolve(readPreference()) === 'dark' ? 'light' : 'dark';
  setThemePreference(next);
  return next;
}

export function initTheme(): void {
  applyToDom(resolve(readPreference()));
  if (mql) {
    const handler = () => {
      if (readPreference() === 'auto') {
        const resolved = systemResolved();
        applyToDom(resolved);
        emit('auto', resolved);
      }
    };
    if ('addEventListener' in mql) mql.addEventListener('change', handler);
    else (mql as any).addListener(handler);
  }
}

export interface UseThemeResult {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  set: (p: ThemePreference) => void;
  toggle: () => ThemePreference;
}

/** Hook React : renvoie la préférence courante et les actions. */
export function useTheme(): UseThemeResult {
  const isPrerendered = typeof document !== 'undefined' && document.getElementById('root')?.getAttribute('data-prerendered') === 'true';
  const [preference, setPreference] = useState<ThemePreference>(() => isPrerendered ? 'auto' : getThemePreference());
  const [resolved, setResolved] = useState<ResolvedTheme>(() => isPrerendered ? 'light' : getResolvedTheme());

  useEffect(() => {
    if (isPrerendered) {
      setPreference(getThemePreference());
      setResolved(getResolvedTheme());
    }
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ preference: ThemePreference; resolved: ResolvedTheme }>).detail;
      setPreference(d.preference);
      setResolved(d.resolved);
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [isPrerendered]);

  return {
    preference,
    resolved,
    set: setThemePreference,
    toggle: toggleTheme,
  };
}

// Helper de développement : permet de tester depuis la console du navigateur.
//   window.sctTheme.set('dark')
//   window.sctTheme.toggle()
if (typeof window !== 'undefined' && (import.meta as any)?.env?.DEV) {
  (window as any).sctTheme = {
    set: setThemePreference,
    toggle: toggleTheme,
    get: getThemePreference,
    resolved: getResolvedTheme,
  };
}
