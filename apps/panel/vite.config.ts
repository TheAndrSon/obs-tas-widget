import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/app/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4780',
      '/media': 'http://127.0.0.1:4780',
      '/w': { target: 'http://127.0.0.1:4780', ws: true },
      '/preview': 'http://127.0.0.1:4780',
      '/widgets': 'http://127.0.0.1:4780',
    },
  },
  build: {
    outDir: 'dist',
  },
});
