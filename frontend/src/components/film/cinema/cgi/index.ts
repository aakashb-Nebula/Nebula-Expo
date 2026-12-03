/**
 * Front door to the CGI industry scenes (no three.js here: the engine loads on demand).
 *   prepareCgi(fam, accent)  load the engine, build the family's scene and compile it, while the film prepares
 *   cgiFrame(...)            a rendered frame, or null when the family has no CGI scene / WebGL is unavailable,
 *                            in which case the caller draws the original code-drawn diorama (the fallback).
 * `?cgi=0` in the page URL turns the layer off (before / after comparisons, and a field switch if a display PC's
 * graphics driver misbehaves).
 */
import type { Family } from '../dioramas';

type Engine = typeof import('./engine');
let eng: Engine | null = null;
let loading: Promise<Engine | null> | null = null;
let failed = false;

export function cgiEnabled(): boolean {
  if (failed) return false;
  try {
    const q = new URLSearchParams(window.location.search).get('cgi');
    if (q === '0' || q === 'off') return false;
  } catch {
    /* no window (tests) */
  }
  return typeof document !== 'undefined';
}

function load(): Promise<Engine | null> {
  if (eng) return Promise.resolve(eng);
  if (!loading) {
    loading = import('./engine')
      .then((m) => (eng = m))
      .catch(() => {
        failed = true;
        return null;
      });
  }
  return loading;
}

/** load + build + compile the family's scene; resolves false when it will not be used (fallback to the original) */
export async function prepareCgi(fam: Family, accent: string): Promise<boolean> {
  if (!cgiEnabled()) return false;
  const m = await load();
  if (!m || !m.supports(fam)) return false;
  try {
    m.warm(fam, accent);
    return true;
  } catch {
    failed = true;
    return false;
  }
}

export function cgiFrame(fam: Family, accent: string, t: number, rise: number[], hot: number, pixelScale: number) {
  if (!eng || failed || !cgiEnabled() || !eng.supports(fam)) return null;
  try {
    return eng.frame(fam, accent, t, rise, hot, pixelScale);
  } catch {
    failed = true;
    return null;
  }
}

export const CGI_W = 1120;
export const CGI_H = 720;
