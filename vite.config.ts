import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

// base relative : fonctionne sur Vercel/Netlify comme dans un sous-dossier
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: { maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, globPatterns: ['**/*.{js,css,html,svg,woff2}'] },
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Home Pilot', short_name: 'Home Pilot', lang: 'fr',
        description: 'Le centre de pilotage de votre vie à deux.',
        theme_color: '#05070d', background_color: '#05070d', display: 'standalone', start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
  // mêmes en-têtes de sécurité qu'en production (vercel.json), pour les tester en local
  preview: { headers: JSON.parse(readFileSync(new URL('./security-headers.json', import.meta.url), 'utf8')) },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: { output: { manualChunks: (id) => (/node_modules[\\/](three|@react-three|postprocessing)[\\/]/.test(id) ? 'three' : undefined) } },
  },
});
