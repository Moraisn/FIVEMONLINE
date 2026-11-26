import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Menus staff de Vision (VUI), D-114. NUI : chemins relatifs obligatoires.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { target: 'chrome103', assetsInlineLimit: 0 },
  css: { preprocessorOptions: { scss: { api: 'modern-compiler' } } },
});
