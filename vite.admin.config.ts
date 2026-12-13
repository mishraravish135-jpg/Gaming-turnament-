import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: '/',
    publicDir: 'admin-portal/public',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        manifestFilename: 'manifest.webmanifest',
        manifest: {
          id: '/',
          name: 'BOOYAH ARENA ADMIN',
          short_name: 'BOOYAH ADMIN',
          description:
            'Dedicated Owner & Administrator Command Portal for BOOYAH ARENA Free Fire tournament operations, security governance, and payouts.',
          dir: 'ltr',
          lang: 'en',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#0B0B0F',
          theme_color: '#D71920',
          prefer_related_applications: false,
          categories: ['business', 'productivity', 'utilities'],
          icons: [
            {
              src: '/admin-pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/admin-pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/admin-pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/\.well-known\//,
            /^\/__\//,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/api/') ||
                url.pathname.startsWith('/.well-known/') ||
                url.pathname.startsWith('/__/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern:
                /^https:\/\/(firestore|identitytoolkit|securetoken|firebasestorage|www)\.googleapis\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/accounts\.google\.com\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'admin-google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'admin-gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      {
        name: 'copy-unbundled-src-assets-admin',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist/admin-portal');
          const nestedHtml = path.resolve(distDir, 'admin-portal/index.html');
          const rootHtml = path.resolve(distDir, 'index.html');
          if (fs.existsSync(nestedHtml)) {
            let html = fs.readFileSync(nestedHtml, 'utf8');
            const manifestMatches = html.match(/<link\b[^>]*rel=["']manifest["'][^>]*>/gi) || [];
            if (manifestMatches.length > 1) {
              let keptFirst = false;
              html = html.replace(/<link\b[^>]*rel=["']manifest["'][^>]*>\s*/gi, (tag) => {
                if (!keptFirst) {
                  keptFirst = true;
                  return `${tag.trim()}\n    `;
                }
                return '';
              });
            }
            fs.writeFileSync(rootHtml, html, 'utf8');
            fs.rmSync(path.resolve(distDir, 'admin-portal'), { recursive: true, force: true });
          }
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      outDir: 'dist/admin-portal',
      emptyOutDir: true,
      rollupOptions: {
        input: path.resolve(__dirname, 'admin-portal/index.html'),
      },
    },
  };
});
