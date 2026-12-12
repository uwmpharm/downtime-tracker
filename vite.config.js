import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base: './' keeps asset paths relative so the build works on GitHub Pages or any subfolder.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    // Service worker precaches the whole app so it opens and works with no network.
    // 'prompt': a new version waits for the person to click "Update now".
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Pharmacy Downtime Dispense Tracker',
        short_name: 'Downtime',
        description: 'Track medication inventory during pharmacy system downtime.',
        theme_color: '#32006E',
        background_color: '#F5F5F5',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'], // woff2: the theme's fonts, for offline use
        // FDA results and the offline drug list are stored by the app itself (IndexedDB).
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
});
