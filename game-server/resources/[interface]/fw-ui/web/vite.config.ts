import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// NUI : la page est chargée depuis nui://fw-ui/web/dist/index.html → chemins relatifs obligatoires.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome103', // CEF embarqué par FiveM (version à confirmer, K-018)
    assetsInlineLimit: 0,
  },
  // Le dépôt racine contient la configuration partagée (identity.json, tokens.json).
  server: { port: 5173, fs: { allow: ['../../../../..'] } },
});
