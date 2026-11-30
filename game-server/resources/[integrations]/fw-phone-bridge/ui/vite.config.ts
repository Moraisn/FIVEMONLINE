import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Applications LB Phone (D-125) : chargées dans l'iframe du téléphone depuis
// fw-phone-bridge/ui/dist/index.html → chemins relatifs obligatoires.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist', emptyOutDir: true, target: 'chrome103', assetsInlineLimit: 0,
    // Une page par application (l'identifiant est écrit dans la page : aucune dépendance au moment où LB Phone injecte ses globals).
    rollupOptions: { input: { index: 'index.html', heists: 'heists.html', mechanic: 'mechanic.html', crew: 'crew.html' } },
  },
  server: { port: 5181 },
});
