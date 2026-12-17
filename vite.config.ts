import { cpSync, mkdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { alphaTab } from '@coderline/alphatab-vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Copie les ressources de l'OMR (pdf.js et ONNX Runtime) dans public/ : chargées à la demande, hors précache. */
const omrAssets = (): Plugin => ({
  name: 'omr-assets',
  buildStart() {
    for (const dir of ['wasm', 'standard_fonts', 'cmaps']) cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
    mkdirSync('public/ocr', { recursive: true });
    mkdirSync('public/tessdata', { recursive: true });
    cpSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js');
    for (const f of ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm', 'tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm'])
      cpSync(`node_modules/tesseract.js-core/${f}`, `public/ocr/${f}`);
    for (const l of ['fra', 'eng']) cpSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `public/tessdata/${l}.traineddata.gz`);
    mkdirSync('public/ort', { recursive: true });
    for (const ext of ['mjs', 'wasm']) cpSync(`node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.${ext}`, `public/ort/ort-wasm-simd-threaded.${ext}`);
  },
});

export default defineConfig({
  plugins: [
    react(),
    omrAssets(),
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
        globIgnores: ['ort/**', 'pdfjs/**', 'ocr/**', 'tessdata/**', 'models/**', 'assets/ort-wasm*'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/(models|ort|pdfjs|ocr|tessdata)\//],
        runtimeCaching: [
          { urlPattern: /\/(ort|pdfjs|ocr|tessdata)\//, handler: 'CacheFirst', options: { cacheName: 'omr-runtime', expiration: { maxEntries: 80 } } },
        ],
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  worker: { format: 'es' },
});
