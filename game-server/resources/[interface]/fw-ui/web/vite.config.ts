import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// NUI : la page est chargée depuis nui://fw-ui/web/dist/index.html → chemins relatifs obligatoires.
export default defineConfig({
  base: './',
  plugins: [react()],
  // Alias du code Vision importé (D-114), limités à src/vision.
  resolve: {
    alias: {
      '@utils': resolve(__dirname, 'src/vision/utils'),
      '@hooks': resolve(__dirname, 'src/vision/hook'),
      '@assets': resolve(__dirname, 'src/vision/assets'),
      '@': resolve(__dirname, 'src/vision'),
    },
  },
  css: { preprocessorOptions: { scss: { api: 'modern-compiler' } } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome103', // CEF embarqué par FiveM (version à confirmer, K-018)
    assetsInlineLimit: 0,
  },
  // Le dépôt racine contient la configuration partagée (identity.json, tokens.json).
  server: { port: 5173, fs: { allow: ['../../../../..'] } },
});
