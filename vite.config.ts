import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { alphaTab } from '@coderline/alphatab-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // Copie les polices (Bravura) et la SoundFont, configure workers + AudioWorklet.
    alphaTab(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Partition Studio',
        short_name: 'Partitions',
        description: 'Éditeur de partitions musicales : portées, tablatures, MIDI, lecture et export.',
        lang: 'fr',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        categories: ['music', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        file_handlers: [
          {
            action: '/',
            accept: {
              'application/vnd.recordare.musicxml+xml': ['.mxl', '.musicxml'],
              'audio/midi': ['.mid', '.midi'],
              'application/json': ['.pstudio.json'],
            },
          },
        ],
      } as any,
      workbox: {
        // La SoundFont (~1,3 Mo) et les polices doivent fonctionner hors-ligne.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,sf2}'],
        navigateFallback: '/index.html',
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  worker: { format: 'es' },
});
