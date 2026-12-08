import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base relative : fonctionne sur Vercel/Netlify comme dans un sous-dossier
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Home Pilot', short_name: 'Home Pilot', lang: 'fr',
        description: 'Le centre de pilotage de votre vie à deux.',
        theme_color: '#05070d', background_color: '#05070d', display: 'standalone', start_url: './',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: { maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: { output: { manualChunks: (id) => (/three|@react-three|postprocessing/.test(id) ? 'three' : undefined) } },
  },
});
