import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Final round: HTTPS for the exhibition network, opt-in. Browsers open the camera and the microphone only on a secure
 * page (https, or localhost), so a display PC or phone at http://<laptop-ip>:5173 cannot use them. When a certificate
 * exists (frontend/certs/nebula-lan.pfx from scripts/make-lan-cert.ps1, or NEBULA_HTTPS_PFX / NEBULA_HTTPS_CERT +
 * NEBULA_HTTPS_KEY), Vite serves https://<laptop-ip>:5173 and keeps proxying /api (HTTP and WebSocket) to the backend.
 * Without one, nothing changes (plain http). NEBULA_HTTPS=0 turns it off.
 */
function lanHttps() {
  if (process.env.NEBULA_HTTPS === '0') return undefined;
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'certs');
  const pfx = process.env.NEBULA_HTTPS_PFX || path.join(dir, 'nebula-lan.pfx');
  const cert = process.env.NEBULA_HTTPS_CERT || path.join(dir, 'nebula-lan.crt');
  const key = process.env.NEBULA_HTTPS_KEY || path.join(dir, 'nebula-lan.key');
  if (fs.existsSync(pfx)) return { pfx: fs.readFileSync(pfx), passphrase: process.env.NEBULA_HTTPS_PASSPHRASE || 'nebula-lan' };
  if (fs.existsSync(cert) && fs.existsSync(key)) return { cert: fs.readFileSync(cert), key: fs.readFileSync(key) };
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    https: lanHttps(),
    proxy: {
      '/api': {
        // the backend this Vite server forwards to (default: the backend on this same machine). Display PCs never
        // reach the backend directly: they open http://<laptop-ip>:5173 and come through this proxy.
        target: process.env.NEBULA_BACKEND || 'http://127.0.0.1:8000',
        changeOrigin: true,
        ws: true, // online voice streams over /api/v1/visitor/voice/stream
        // pass each device's own address on (X-Forwarded-For): the backend treats only the laptop itself as the
        // exhibition admin, never a phone or display PC that reaches it through this proxy
        xfwd: true,
      },
      '/tunnel': {
        // the tunnel show controller (robots + ball game). The tunnel screens (/display/phase-1..5) reach it through
        // this proxy, so it works over https too. NEBULA_SHOW_CONTROLLER: its address when it runs on another PC.
        target: process.env.NEBULA_SHOW_CONTROLLER || 'http://127.0.0.1:8787',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-motion': ['framer-motion', 'animejs'],
          'vendor-icons': ['lucide-react'],
          'vendor-three': ['three'], // Round 11 CGI industry scenes: loaded on demand by the film only
        },
      },
    },
  },
});
