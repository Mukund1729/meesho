import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  test: {
    environment: 'node',
    testTimeout: 180000,
    hookTimeout: 180000,
    include: ['tests/**/*.test.js'],
  },
});
