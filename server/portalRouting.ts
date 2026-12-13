import type { Request } from 'express';

const DEDICATED_ADMIN_HOST_ALIASES = new Set([
  'bold-atlas-bc62s.web.app',
  'bold-atlas-bc62s.firebaseapp.com',
]);

export function resolveRequestHostname(
  req: Pick<Request, 'headers' | 'hostname'>
): string {
  const forwarded = req.headers['x-forwarded-host'];
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : forwarded || req.headers.host || req.hostname || '';
  return String(raw).split(',')[0].split(':')[0].trim().toLowerCase();
}

export function isAdminPortalHost(
  req: Pick<Request, 'headers' | 'hostname'>
): boolean {
  const host = resolveRequestHostname(req);
  if (!host) return false;
  const configuredHost = (process.env.ADMIN_PORTAL_HOST || 'admin.booyaharena.com')
    .trim()
    .toLowerCase();
  return (
    host === configuredHost ||
    host.startsWith('admin.') ||
    DEDICATED_ADMIN_HOST_ALIASES.has(host)
  );
}

export function isAdminPortalPath(pathName: string): boolean {
  return (
    pathName === '/admin' ||
    pathName.startsWith('/admin/') ||
    pathName === '/admin-portal' ||
    pathName.startsWith('/admin-portal/')
  );
}

export function isAdminPortalRequest(
  req: Pick<Request, 'headers' | 'hostname' | 'path'>
): boolean {
  if (process.env.PORTAL_MODE === 'admin') {
    return true;
  }
  return isAdminPortalHost(req) || isAdminPortalPath(req.path);
}

export function getSharedHostAdminRedirectTarget(
  req: Pick<Request, 'headers' | 'hostname' | 'path' | 'originalUrl' | 'method'>
): string | null {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return null;
  }
  if (process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req)) {
    return null;
  }
  const reqPath = req.path || '/';
  if (reqPath.startsWith('/api') || /\.[a-z0-9]+$/i.test(reqPath)) {
    return null;
  }

  const rawOriginal = req.originalUrl || reqPath;
  const queryIndex = rawOriginal.indexOf('?');
  const querySuffix = queryIndex >= 0 ? rawOriginal.slice(queryIndex) : '';

  if (reqPath === '/admin' || reqPath === '/admin/' || reqPath === '/admin-portal') {
    return `/admin-portal/${querySuffix}`;
  }
  if (reqPath.startsWith('/admin/')) {
    const subPath = reqPath.slice('/admin/'.length);
    return `/admin-portal/${subPath}${querySuffix}`;
  }
  return null;
}

export function rewriteAdminHtmlForSharedHost(html: string): string {
  let out = html
    .replace(/<link\b[^>]*rel=["']manifest["'][^>]*>\s*/gi, '')
    .replace(/<script\s+id=["']vite-plugin-pwa:register-dev-sw["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/href=(["'])\/admin-icon\.svg\1/gi, 'href=$1/admin-portal/admin-icon.svg$1')
    .replace(
      /href=(["'])\/admin-apple-touch-icon\.png\1/gi,
      'href=$1/admin-portal/admin-apple-touch-icon.png$1'
    )
    .replace(/src=(["'])\/assets\//gi, 'src=$1/admin-portal/assets/')
    .replace(/href=(["'])\/assets\//gi, 'href=$1/admin-portal/assets/');

  if (out.includes('</head>')) {
    out = out.replace(
      '</head>',
      '    <link rel="manifest" href="/admin-portal/manifest.webmanifest" />\n  </head>'
    );
  }
  return out;
}

export function buildAdminWebManifest(basePath: '/' | '/admin-portal/' = '/admin-portal/') {
  const assetPrefix = basePath === '/' ? '' : '/admin-portal';
  return {
    id: basePath,
    name: 'BOOYAH ARENA ADMIN',
    short_name: 'BOOYAH ADMIN',
    description:
      'Dedicated Owner & Administrator Command Portal for BOOYAH ARENA Free Fire tournament operations, security governance, and payouts.',
    dir: 'ltr',
    lang: 'en',
    start_url: basePath,
    scope: basePath,
    display: 'standalone',
    orientation: 'any',
    background_color: '#0B0B0F',
    theme_color: '#D71920',
    prefer_related_applications: false,
    categories: ['business', 'productivity', 'utilities'],
    icons: [
      {
        src: `${assetPrefix}/admin-pwa-192x192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${assetPrefix}/admin-pwa-512x512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${assetPrefix}/admin-pwa-maskable-512x512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export function buildAdminServiceWorkerScript(
  scopePath: '/' | '/admin-portal/' = '/admin-portal/'
): string {
  const offlineUrl = scopePath === '/' ? '/offline.html' : '/admin-portal/offline.html';
  const scopeGuard =
    scopePath === '/' ? '' : `\n    !url.pathname.startsWith('/admin-portal') ||`;
  return `const ADMIN_OFFLINE_CACHE = 'booyah-admin-offline-v2';
const ADMIN_OFFLINE_URL = '${offlineUrl}';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(ADMIN_OFFLINE_CACHE).then((cache) => cache.addAll([ADMIN_OFFLINE_URL])).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (
    url.origin !== self.location.origin ||${scopeGuard}
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/') ||
    url.pathname.startsWith('/.well-known/')
  ) {
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cached = await caches.match(ADMIN_OFFLINE_URL);
        return cached || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      })
    );
  }
});
`;
}
