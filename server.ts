import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './server/routes.ts';
import { getDb, runVerificationExpirySweep, saveDb } from './server/db.ts';
import { inspectSystemIntegrity, runScheduledBackupTick } from './server/security.ts';
import { inferErrorFeature, recordRuntimeError } from './server/aiTelemetry.ts';
import { initFirestoreSync } from './server/firestoreSync.ts';
import {
  buildAdminServiceWorkerScript,
  buildAdminWebManifest,
  getSharedHostAdminRedirectTarget,
  isAdminPortalHost,
  isAdminPortalRequest,
  rewriteAdminHtmlForSharedHost,
} from './server/portalRouting.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  // Initialize database & security integrity baseline on startup
  const bootDb = getDb();
  inspectSystemIntegrity(bootDb, { autoInitBaseline: true });
  const bootSweep = runVerificationExpirySweep(bootDb);
  if (bootSweep.expiredCount > 0 || bootSweep.initializedCount > 0) {
    saveDb(bootDb);
  }

  // Periodic background timers (unref so CLI/tests exit cleanly)
  const slaTimer = setInterval(() => {
    try {
      const liveDb = getDb();
      const sweep = runVerificationExpirySweep(liveDb);
      if (sweep.expiredCount > 0 || sweep.initializedCount > 0) {
        saveDb(liveDb);
      }
    } catch {
      // non-fatal background SLA sweep error
    }
  }, 60_000);
  slaTimer.unref();

  const backupTimer = setInterval(() => {
    try {
      const liveDb = getDb();
      const tick = runScheduledBackupTick(liveDb);
      if (tick.executed || tick.error) {
        saveDb(liveDb);
      }
    } catch {
      // scheduled backup failures also log incident & alert inside runScheduledBackupTick
    }
  }, 15 * 60_000);
  backupTimer.unref();

  // Initialize bidirectional Firestore tournament and system state synchronization
  void initFirestoreSync().catch((err) => {
    console.error('[Server] Firestore synchronization startup failed:', err);
  });

  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mode: 'firebase-only',
      projectId: 'bold-atlas-bc62s',
      databaseId: 'ai-studio-booyaharena-4c57ae25-d83f-430f-ac61-50d19217804a',
      portals: {
        playerWebsite: '/',
        adminPortalPath: '/admin-portal',
        adminPortalSubdomain: process.env.ADMIN_PORTAL_HOST || 'admin.booyaharena.com',
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/.well-known/assetlinks.json', (req: Request, res: Response) => {
    const adminHostRequest = process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req);
    const adminStaticAssetLinks = path.resolve(
      process.cwd(),
      'admin-portal/public/.well-known/assetlinks.json'
    );
    if (adminHostRequest && fs.existsSync(adminStaticAssetLinks)) {
      res
        .status(200)
        .set({
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        })
        .sendFile(adminStaticAssetLinks);
      return;
    }

    const staticAssetLinks = path.resolve(process.cwd(), 'public/.well-known/assetlinks.json');
    if (!adminHostRequest && fs.existsSync(staticAssetLinks)) {
      res
        .status(200)
        .set({
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        })
        .sendFile(staticAssetLinks);
      return;
    }

    const parseFingerprints = (raw?: string) =>
      (raw || '')
        .split(',')
        .map((fp) => fp.trim().toUpperCase())
        .filter((fp) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fp));

    const playerPackageName = (process.env.TWA_ANDROID_PACKAGE_NAME || 'com.booyaharena.twa').trim();
    const playerFingerprints = parseFingerprints(process.env.TWA_SHA256_FINGERPRINTS);

    const adminPackageName = (
      process.env.TWA_ADMIN_ANDROID_PACKAGE_NAME || 'com.booyaharena.admin.twa'
    ).trim();
    const adminFingerprints = parseFingerprints(process.env.TWA_ADMIN_SHA256_FINGERPRINTS);

    const assetLinks: Array<{
      relation: string[];
      target: {
        namespace: string;
        package_name: string;
        sha256_cert_fingerprints: string[];
      };
    }> = [];

    if (!adminHostRequest && playerFingerprints.length > 0) {
      assetLinks.push({
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: playerPackageName,
          sha256_cert_fingerprints: playerFingerprints,
        },
      });
    }

    if (adminFingerprints.length > 0) {
      assetLinks.push({
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: adminPackageName,
          sha256_cert_fingerprints: adminFingerprints,
        },
      });
    }

    res
      .status(200)
      .set({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      })
      .json(assetLinks);
  });

  app.use('/api', createApiRouter());

  app.use((req: Request, res: Response, next: NextFunction) => {
    const redirectTarget = getSharedHostAdminRedirectTarget(req);
    if (redirectTarget) {
      res.redirect(302, redirectTarget);
      return;
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const adminPublicDir = path.resolve(process.cwd(), 'admin-portal/public');
    const devScopedAdminManifest = buildAdminWebManifest('/admin-portal/');
    const devDedicatedAdminManifest = buildAdminWebManifest('/');
    const devScopedAdminSwScript = buildAdminServiceWorkerScript('/admin-portal/');
    const devDedicatedAdminSwScript = buildAdminServiceWorkerScript('/');

    app.get('/admin-portal/manifest.webmanifest', (_req: Request, res: Response) => {
      res
        .status(200)
        .set({
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'no-cache',
        })
        .json(devScopedAdminManifest);
    });

    app.get('/admin-portal/sw.js', (_req: Request, res: Response) => {
      res
        .status(200)
        .set({
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Service-Worker-Allowed': '/admin-portal/',
        })
        .end(devScopedAdminSwScript);
    });

    app.get('/manifest.webmanifest', (req: Request, res: Response, next: NextFunction) => {
      if (process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req)) {
        res
          .status(200)
          .set({
            'Content-Type': 'application/manifest+json; charset=utf-8',
            'Cache-Control': 'no-cache',
          })
          .json(devDedicatedAdminManifest);
        return;
      }
      next();
    });

    app.get('/sw.js', (req: Request, res: Response, next: NextFunction) => {
      if (process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req)) {
        res
          .status(200)
          .set({
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Service-Worker-Allowed': '/',
          })
          .end(devDedicatedAdminSwScript);
        return;
      }
      next();
    });

    const devAdminPublicStatic = express.static(adminPublicDir, {
      index: false,
      redirect: false,
    });

    app.use('/admin-portal', devAdminPublicStatic);
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req)) {
        return devAdminPublicStatic(req, res, next);
      }
      next();
    });

    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE || process.env.APP_URL);
    if (disableHmr) {
      process.env.DISABLE_HMR = 'true';
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : true,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : {},
      },
      appType: 'custom',
    });

    if (disableHmr) {
      const noHmrViteClientModule = `
const sheetsMap = new Map();
let lastInsertedStyle;
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return { data: {}, accept: noop, acceptExports: noop, dispose: noop, prune: noop, decline: noop, invalidate: noop, on: noop, off: noop, send: noop };
}
export function injectQuery(id) { return id; }
export class ErrorOverlay extends HTMLElement {}
`;
      app.get(['/@vite/client', '/admin-portal/@vite/client'], (_req: Request, res: Response) => {
        res.status(200).set({
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-cache',
        }).end(noHmrViteClientModule);
      });
    }

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api')) {
        return next();
      }
      const isInternalOrAsset =
        req.path.startsWith('/@') ||
        req.path.startsWith('/src/') ||
        req.path.startsWith('/node_modules/') ||
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/.well-known/') ||
        /\.[a-z0-9]+$/i.test(req.path);

      if (isInternalOrAsset && req.path !== '/admin-portal/index.html' && req.path !== '/index.html') {
        return next();
      }

      try {
        const useAdminPortal = isAdminPortalRequest(req);
        const dedicatedAdminHost =
          process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req);
        const htmlPath = useAdminPortal
          ? path.resolve(process.cwd(), 'admin-portal/index.html')
          : path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(htmlPath, 'utf8');
        let transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        if (useAdminPortal && !dedicatedAdminHost) {
          transformed = rewriteAdminHtmlForSharedHost(transformed);
        } else if (useAdminPortal && dedicatedAdminHost) {
          transformed = transformed.replace(
            /<script\s+id=["']vite-plugin-pwa:register-dev-sw["'][^>]*>[\s\S]*?<\/script>\s*/gi,
            ''
          );
          let keptManifest = false;
          transformed = transformed.replace(/<link\b[^>]*rel=["']manifest["'][^>]*>\s*/gi, (tag) => {
            if (!keptManifest) {
              keptManifest = true;
              return `${tag.trim()}\n    `;
            }
            return '';
          });
        }
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPlayerDir = path.resolve(process.cwd(), 'dist/player');
    const distAdminDir = path.resolve(process.cwd(), 'dist/admin-portal');
    const prodScopedAdminManifest = buildAdminWebManifest('/admin-portal/');
    const prodScopedAdminSwScript = buildAdminServiceWorkerScript('/admin-portal/');

    app.get('/admin-portal/manifest.webmanifest', (req: Request, res: Response, next: NextFunction) => {
      if (process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req)) {
        return next();
      }
      res
        .status(200)
        .set({
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        })
        .json(prodScopedAdminManifest);
    });

    app.get('/admin-portal/sw.js', (req: Request, res: Response, next: NextFunction) => {
      if (process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req)) {
        return next();
      }
      res
        .status(200)
        .set({
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Service-Worker-Allowed': '/admin-portal/',
        })
        .end(prodScopedAdminSwScript);
    });

    app.use('/admin-portal/assets', express.static(path.join(distAdminDir, 'assets')));
    app.use('/admin-portal/src/assets', express.static(path.join(distAdminDir, 'src/assets')));
    app.use('/src/assets', express.static(path.join(distPlayerDir, 'src/assets')));
    app.use('/src/assets', express.static(path.join(distAdminDir, 'src/assets')));

    const adminStatic = express.static(distAdminDir, {
      index: false,
      redirect: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`)) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Service-Worker-Allowed', '/');
        } else if (filePath.endsWith(`${path.sep}manifest.webmanifest`)) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    });
    const playerStatic = express.static(distPlayerDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`)) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Service-Worker-Allowed', '/');
        } else if (filePath.endsWith(`${path.sep}manifest.webmanifest`)) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    });

    app.use('/admin-portal', adminStatic);
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/.well-known/')) return next();
      if (process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req)) {
        return adminStatic(req, res, next);
      }
      return playerStatic(req, res, next);
    });

    app.get('*', (req: Request, res: Response) => {
      const useAdminPortal = isAdminPortalRequest(req);
      const dedicatedAdminHost =
        process.env.PORTAL_MODE === 'admin' || isAdminPortalHost(req);
      const adminIndexPrimary = path.join(distAdminDir, 'index.html');
      const adminIndexNested = path.join(distAdminDir, 'admin-portal', 'index.html');
      const indexFile = useAdminPortal
        ? fs.existsSync(adminIndexPrimary)
          ? adminIndexPrimary
          : adminIndexNested
        : path.join(distPlayerDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        if (useAdminPortal && !dedicatedAdminHost) {
          const rawHtml = fs.readFileSync(indexFile, 'utf8');
          res
            .status(200)
            .set({ 'Content-Type': 'text/html; charset=utf-8' })
            .end(rewriteAdminHtmlForSharedHost(rawHtml));
          return;
        }
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const errMsg = err instanceof Error ? err.message : 'Unhandled server error';
    try {
      const db = getDb();
      recordRuntimeError(db, {
        source: 'backend',
        feature: inferErrorFeature(errMsg, req.originalUrl),
        message: errMsg,
        stack: err instanceof Error ? err.stack : undefined,
        url: req.originalUrl,
        statusCode: 500,
      });
      saveDb(db);
    } catch {
      // avoid throwing inside error handler
    }
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`BOOYAH ARENA server running on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`[Server] Received ${signal}, shutting down cleanly...`);
    clearInterval(slaTimer);
    clearInterval(backupTimer);
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
