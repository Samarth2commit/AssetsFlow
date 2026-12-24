import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // Phones only allow the camera over https. "npm run dev:phone" serves a self-signed certificate.
  plugins: [react(), mode === 'phone' && basicSsl()],
  // On a phone, localhost is the phone itself, so everything goes through the proxy below
  define: mode === 'phone' ? { 'import.meta.env.VITE_API_URL': '""' } : {},
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': 'http://localhost:5000',
      '/socket.io': { target: 'http://localhost:5000', ws: true },
    },
  },
}));
