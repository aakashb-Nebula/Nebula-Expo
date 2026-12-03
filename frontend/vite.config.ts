import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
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
