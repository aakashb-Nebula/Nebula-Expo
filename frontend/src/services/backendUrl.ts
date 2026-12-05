/**
 * Backend HTTP and WebSocket URL helpers for local development and LAN exhibition PCs.
 *
 * - On the central laptop (`localhost` / `127.0.0.1`), API calls stay relative (`/api/v1/...`) through Vite's proxy
 *   to `127.0.0.1:8000`, preserving loopback admin rights and existing local dev behavior.
 * - On remote LAN PCs (e.g. `http://192.168.242.11:5173`), `/api/...` API calls and WebSockets resolve dynamically
 *   using `window.location.hostname` on port 8000 (`http://<hostname>:8000` / `ws://<hostname>:8000`).
 */

export const API_BASE_URL =
  typeof window !== 'undefined' ? `http://${window.location.hostname}:8000` : '';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

const lanBackendOrigin = (): string =>
  (import.meta.env.VITE_LAN_BACKEND_URL || API_BASE_URL).replace(/\/+$/, '');

export const isLocalHost = (): boolean =>
  typeof window !== 'undefined' && LOCAL_HOSTS.has(window.location.hostname);

export function backendHttpOrigin(): string {
  if (typeof window === 'undefined') return '';
  if (import.meta.env.VITE_BACKEND_URL) {
    return String(import.meta.env.VITE_BACKEND_URL).replace(/\/+$/, '');
  }
  // Final round: a page served over https (needed for the camera and microphone on a LAN PC) calls the backend through
  // Vite's same-origin proxy: a direct http://<host>:8000 request from an https page is blocked as mixed content
  if (window.location.protocol === 'https:' && !import.meta.env.VITE_LAN_BACKEND_URL) return '';
  return isLocalHost() ? '' : lanBackendOrigin();
}

/** Resolve `/api/...` backend endpoints and media routes to the right origin; leave frontend static paths intact. */
export function backendApiUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
    return path;
  }
  if (!path.startsWith('/api/')) {
    return path;
  }
  return `${backendHttpOrigin()}${path}`;
}

export function backendWsOrigin(): string {
  if (typeof window === 'undefined') return '';
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const httpOrigin = backendHttpOrigin();
  if (httpOrigin) {
    return httpOrigin.replace(/^http/i, proto === 'wss' ? 'wss' : 'ws');
  }
  return `${proto}://${window.location.host}`;
}
