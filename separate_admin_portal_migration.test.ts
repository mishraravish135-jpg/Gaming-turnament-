import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { setFirebaseTokenVerifierForTests } from './server/auth.ts';
import { getDb, saveDb } from './server/db.ts';
import {
  buildAdminServiceWorkerScript,
  buildAdminWebManifest,
  getSharedHostAdminRedirectTarget,
  isAdminPortalHost,
  isAdminPortalPath,
  isAdminPortalRequest,
  resolveRequestHostname,
  rewriteAdminHtmlForSharedHost,
} from './server/portalRouting.ts';
import { createApiRouter } from './server/routes.ts';
import { inspectSystemIntegrity, verifyAuditChain } from './server/security.ts';
import { ADMIN_ACCORDION_ITEMS } from './src/components/admin/adminTypes.ts';

async function startTestApiServer() {
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}/api` };
}

test('1. Portal Routing Separation (Host/Subdomain, /admin & /admin-portal Dispatch, and Shared-Host PWA Rewrite)', () => {
  assert.equal(resolveRequestHostname({ headers: { host: 'admin.booyaharena.com:443' }, hostname: 'localhost' }), 'admin.booyaharena.com');
  assert.equal(resolveRequestHostname({ headers: { 'x-forwarded-host': 'admin.booyaharena.com, proxy.internal' }, hostname: 'localhost' }), 'admin.booyaharena.com');

  assert.equal(isAdminPortalHost({ headers: { host: 'admin.booyaharena.com' }, hostname: 'admin.booyaharena.com' }), true);
  assert.equal(isAdminPortalHost({ headers: { host: 'bold-atlas-bc62s.web.app' }, hostname: 'bold-atlas-bc62s.web.app' }), true);
  assert.equal(isAdminPortalHost({ headers: { host: 'bold-atlas-bc62s.firebaseapp.com' }, hostname: 'bold-atlas-bc62s.firebaseapp.com' }), true);
  assert.equal(isAdminPortalHost({ headers: { 'x-forwarded-host': 'admin.custom-preview.run.app' }, hostname: 'localhost' }), true);
  assert.equal(isAdminPortalHost({ headers: { host: 'booyaharena.com' }, hostname: 'booyaharena.com' }), false);
  assert.equal(isAdminPortalHost({ headers: { host: 'www.booyaharena.com' }, hostname: 'www.booyaharena.com' }), false);

  assert.equal(isAdminPortalPath('/admin'), true);
  assert.equal(isAdminPortalPath('/admin/'), true);
  assert.equal(isAdminPortalPath('/admin/login'), true);
  assert.equal(isAdminPortalPath('/admin-portal'), true);
  assert.equal(isAdminPortalPath('/admin-portal/'), true);
  assert.equal(isAdminPortalPath('/admin-portal/login'), true);
  assert.equal(isAdminPortalPath('/'), false);
  assert.equal(isAdminPortalPath('/tournaments'), false);
  assert.equal(isAdminPortalPath('/api/admin/overview'), false);

  assert.equal(isAdminPortalRequest({ headers: { host: 'admin.booyaharena.com' }, hostname: 'admin.booyaharena.com', path: '/' }), true);
  assert.equal(isAdminPortalRequest({ headers: { host: 'bold-atlas-bc62s.web.app' }, hostname: 'bold-atlas-bc62s.web.app', path: '/' }), true);
  assert.equal(isAdminPortalRequest({ headers: { host: 'booyaharena.com' }, hostname: 'booyaharena.com', path: '/admin-portal' }), true);
  assert.equal(isAdminPortalRequest({ headers: { host: 'booyaharena.com' }, hostname: 'booyaharena.com', path: '/admin' }), true);
  assert.equal(isAdminPortalRequest({ headers: { host: 'booyaharena.com' }, hostname: 'booyaharena.com', path: '/' }), false);

  assert.equal(
    getSharedHostAdminRedirectTarget({
      headers: { host: 'booyaharena.com' },
      hostname: 'booyaharena.com',
      path: '/admin',
      originalUrl: '/admin',
      method: 'GET',
    }),
    '/admin-portal/'
  );
  assert.equal(
    getSharedHostAdminRedirectTarget({
      headers: { host: 'booyaharena.com' },
      hostname: 'booyaharena.com',
      path: '/admin/login',
      originalUrl: '/admin/login?next=1',
      method: 'GET',
    }),
    '/admin-portal/login?next=1'
  );
  assert.equal(
    getSharedHostAdminRedirectTarget({
      headers: { host: 'booyaharena.com' },
      hostname: 'booyaharena.com',
      path: '/admin-portal',
      originalUrl: '/admin-portal',
      method: 'GET',
    }),
    '/admin-portal/'
  );
  assert.equal(
    getSharedHostAdminRedirectTarget({
      headers: { host: 'booyaharena.com' },
      hostname: 'booyaharena.com',
      path: '/admin-portal/',
      originalUrl: '/admin-portal/',
      method: 'GET',
    }),
    null
  );
  assert.equal(
    getSharedHostAdminRedirectTarget({
      headers: { host: 'bold-atlas-bc62s.web.app' },
      hostname: 'bold-atlas-bc62s.web.app',
      path: '/admin',
      originalUrl: '/admin',
      method: 'GET',
    }),
    null
  );

  const sampleAdminHtml = [
    '<head>',
    '<link rel="icon" type="image/svg+xml" href="/admin-icon.svg" />',
    '<link rel="apple-touch-icon" href="/admin-apple-touch-icon.png" />',
    '<link rel="manifest" href="/manifest.webmanifest" />',
    '<script type="module" crossorigin src="/assets/index-ABC.js"></script>',
    '<link rel="stylesheet" crossorigin href="/assets/index-ABC.css">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '</head>',
  ].join('\n');
  const rewrittenHtml = rewriteAdminHtmlForSharedHost(sampleAdminHtml);
  assert.match(rewrittenHtml, /href="\/admin-portal\/admin-icon\.svg"/);
  assert.match(rewrittenHtml, /href="\/admin-portal\/admin-apple-touch-icon\.png"/);
  assert.match(rewrittenHtml, /src="\/admin-portal\/assets\/index-ABC\.js"/);
  assert.match(rewrittenHtml, /href="\/admin-portal\/assets\/index-ABC\.css"/);
  assert.equal((rewrittenHtml.match(/rel="manifest"/g) || []).length, 1);
  assert.match(rewrittenHtml, /href="\/admin-portal\/manifest\.webmanifest"/);

  const scopedManifest = buildAdminWebManifest('/admin-portal/');
  assert.equal(scopedManifest.id, '/admin-portal/');
  assert.equal(scopedManifest.start_url, '/admin-portal/');
  assert.equal(scopedManifest.scope, '/admin-portal/');
  assert.equal(scopedManifest.display, 'standalone');
  assert.equal(scopedManifest.prefer_related_applications, false);
  assert.equal(scopedManifest.icons.length, 3);
  assert.ok(scopedManifest.icons.every((icon) => icon.src.startsWith('/admin-portal/')));

  const rootManifest = buildAdminWebManifest('/');
  assert.equal(rootManifest.id, '/');
  assert.equal(rootManifest.start_url, '/');
  assert.equal(rootManifest.scope, '/');
  assert.ok(rootManifest.icons.every((icon) => icon.src.startsWith('/admin-pwa-')));

  const scopedSw = buildAdminServiceWorkerScript('/admin-portal/');
  assert.match(scopedSw, /\/admin-portal\/offline\.html/);
  assert.match(scopedSw, /startsWith\('\/admin-portal'\)/);
});

test('2. Independent Production Bundles & Player Website Code Isolation', () => {
  const root = process.cwd();
  const playerDistHtmlPath = path.resolve(root, 'dist/player/index.html');
  const adminDistHtmlPath = path.resolve(root, 'dist/admin-portal/index.html');
  const adminDistManifestPath = path.resolve(root, 'dist/admin-portal/manifest.webmanifest');
  const adminDistSwPath = path.resolve(root, 'dist/admin-portal/sw.js');

  assert.equal(fs.existsSync(playerDistHtmlPath), true, 'Player Website dist/player/index.html must exist');
  assert.equal(fs.existsSync(adminDistHtmlPath), true, 'Separate Admin Portal dist/admin-portal/index.html must exist');
  assert.equal(fs.existsSync(adminDistManifestPath), true, 'Admin manifest.webmanifest must exist in dist/admin-portal');
  assert.equal(fs.existsSync(adminDistSwPath), true, 'Admin sw.js must exist in dist/admin-portal');

  const playerHtml = fs.readFileSync(playerDistHtmlPath, 'utf8');
  const adminHtml = fs.readFileSync(adminDistHtmlPath, 'utf8');

  assert.match(playerHtml, /<div id="root"><\/div>/);
  assert.doesNotMatch(playerHtml, /id="admin-root"|\/admin-portal\//);
  assert.match(adminHtml, /<div id="admin-root"><\/div>/);
  assert.match(adminHtml, /\/assets\//);
  assert.equal((adminHtml.match(/rel="manifest"/g) || []).length, 1, 'Admin HTML should have exactly one manifest link');
  assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow"\s*\/?>/);

  // Inspect Player JS bundles to prove ZERO Admin Portal modules leak into Player build
  const playerAssetsDir = path.resolve(root, 'dist/player/assets');
  const playerJsFiles = fs.readdirSync(playerAssetsDir).filter((f) => f.endsWith('.js'));
  assert.ok(playerJsFiles.length > 0, 'Player bundle must contain JS files');

  const forbiddenAdminSymbols = [
    'AdminWorkspaceShell',
    'AdminLoginPortal',
    'AdminAuthProvider',
    'Section01SecurityControl',
    'Section02AuthorizedAdmins',
    'Section05RoomSecurity',
    'SectionWalletWithdrawalManagement',
    'SectionAiIntelligence',
  ];
  for (const jsFile of playerJsFiles) {
    const content = fs.readFileSync(path.join(playerAssetsDir, jsFile), 'utf8');
    for (const symbol of forbiddenAdminSymbols) {
      assert.equal(
        content.includes(symbol),
        false,
        `Player bundle ${jsFile} must NOT include admin symbol ${symbol}`
      );
    }
  }

  // Verify Player App entry & Navbar do not contain Admin routes or portals
  const appSource = fs.readFileSync(path.resolve(root, 'src/App.tsx'), 'utf8');
  const navSource = fs.readFileSync(path.resolve(root, 'src/components/Navbar.tsx'), 'utf8');
  const playerAuthSource = fs.readFileSync(path.resolve(root, 'src/context/AuthContext.tsx'), 'utf8');

  assert.doesNotMatch(appSource, /AdminPanelView|AdminLoginView|\/admin-login|admin_login/);
  assert.doesNotMatch(navSource, /Admin Portal|admin_login|'admin'/);
  assert.doesNotMatch(playerAuthSource, /adminLoginWithOwnerGoogle|adminSetupInitial|adminReauthenticate/);

  // Verify all 31 admin sections / modules are mounted inside AdminWorkspaceShell
  const shellSource = fs.readFileSync(path.resolve(root, 'src/admin-portal/AdminWorkspaceShell.tsx'), 'utf8');
  assert.ok(ADMIN_ACCORDION_ITEMS.length >= 31);
  for (const item of ADMIN_ACCORDION_ITEMS) {
    assert.ok(
      shellSource.includes(`'${item.key}'`),
      `AdminWorkspaceShell must route admin section ${item.key} (${item.title})`
    );
  }
});

test('3. Shared Backend Server-Side Auth, Owner Control, Staff RBAC, and Player Isolation', async () => {
  const originalDb = getDb();
  const originalSnapshot = JSON.stringify(originalDb);

  const staffUid = 'fb_uid_staff_tour_mgr';
  const staffEmail = 'staff.tournaments@booyah.test';
  const ownerEmail = 'mishraravish135@gmail.com';
  const playerEmail = 'isolation.player@gmail.com';

  // Seed temporary sub-admin record cleanly in memory/DB for test & restore in finally
  const workingDb = JSON.parse(originalSnapshot);
  workingDb.admin_accounts.push({
    id: 'adm_test_staff_03',
    uid: staffUid,
    email: staffEmail,
    displayName: 'Tournament Staff',
    passwordHash: '',
    role: 'admin',
    isOwner: false,
    active: true,
    permissions: ['03'],
    grantedBy: ownerEmail,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  saveDb(workingDb);

  const nowSec = Math.floor(Date.now() / 1000);
  const tokens = new Map<string, DecodedIdToken>([
    [
      'tok_owner',
      {
        uid: 'uid_owner_firebase',
        email: ownerEmail,
        email_verified: true,
        name: 'Project Owner',
        auth_time: nowSec,
      } as unknown as DecodedIdToken,
    ],
    [
      'tok_staff',
      {
        uid: staffUid,
        email: staffEmail,
        email_verified: true,
        name: 'Tournament Staff',
        auth_time: nowSec,
      } as unknown as DecodedIdToken,
    ],
    [
      'tok_player',
      {
        uid: 'fb_uid_isolation_player',
        email: playerEmail,
        email_verified: true,
        name: 'IsolationPlayer',
        auth_time: nowSec,
      } as unknown as DecodedIdToken,
    ],
  ]);

  setFirebaseTokenVerifierForTests(async (idToken) => tokens.get(idToken) || null);
  const { server, baseUrl } = await startTestApiServer();

  try {
    // A. Unauthenticated admin & owner probes -> 401
    const unauthAdmin = await fetch(`${baseUrl}/admin/overview`);
    assert.equal(unauthAdmin.status, 401);

    const unauthOwnerSnapshot = await fetch(`${baseUrl}/owner/legacy-snapshot`);
    assert.equal(unauthOwnerSnapshot.status, 401);

    // B. Create/sign in Player and verify Player gets 403 on Admin & Owner routes
    const playerSignIn = await fetch(`${baseUrl}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firebaseIdToken: 'tok_player' }),
    });
    assert.equal(playerSignIn.status, 201);
    const playerAuth = (await playerSignIn.json()) as { token: string };

    const playerAdminProbe = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: `Bearer ${playerAuth.token}` },
    });
    assert.equal(playerAdminProbe.status, 403);

    const playerOwnerProbe = await fetch(`${baseUrl}/owner/security/overview`, {
      headers: { Authorization: 'Bearer tok_player' },
    });
    assert.equal(playerOwnerProbe.status, 403);

    // C. Staff Sub-Admin (permission ['03'] only):
    //    - Allowed on general admin overview (200)
    //    - Denied (403) on unpermitted Announcements section ('11')
    //    - Denied (403) on Owner-exclusive security overview
    const staffOverview = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: 'Bearer tok_staff' },
    });
    assert.equal(staffOverview.status, 200);

    const staffForbiddenAnnouncement = await fetch(`${baseUrl}/admin/announcements`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok_staff',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: 'Unauthorized', message: 'Test', audience: 'all' }),
    });
    assert.equal(staffForbiddenAnnouncement.status, 403);

    const staffForbiddenOwner = await fetch(`${baseUrl}/owner/security/overview`, {
      headers: { Authorization: 'Bearer tok_staff' },
    });
    assert.equal(staffForbiddenOwner.status, 403);

    // D. Project Owner: full access to Admin overview, Owner security overview, and legacy snapshot
    const ownerOverview = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: 'Bearer tok_owner' },
    });
    assert.equal(ownerOverview.status, 200);

    const ownerSecurity = await fetch(`${baseUrl}/owner/security/overview`, {
      headers: { Authorization: 'Bearer tok_owner' },
    });
    assert.equal(ownerSecurity.status, 200);

    const ownerLegacySnapshot = await fetch(`${baseUrl}/owner/legacy-snapshot`, {
      headers: { Authorization: 'Bearer tok_owner' },
    });
    assert.equal(ownerLegacySnapshot.status, 200);
    const snapJson = (await ownerLegacySnapshot.json()) as { available: boolean };
    assert.equal(snapJson.available, true);
  } finally {
    setFirebaseTokenVerifierForTests(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    saveDb(JSON.parse(originalSnapshot));
  }
});

test('4. Shared Database Integrity, Audit Chain, and Owner Record Preservation', () => {
  const db = getDb();
  assert.ok(db.users.length >= 7, 'Existing player records must remain intact');
  assert.ok((db.wallets || []).length >= 7, 'Existing wallet records must remain intact');
  assert.ok(db.tournaments.length >= 3, 'Existing tournament records must remain intact');
  assert.ok(db.registrations.length >= 10, 'Existing unique squad registrations must remain intact');
  assert.ok(db.results.length >= 11, 'Existing match results must remain intact');
  assert.ok(db.payments.length >= 3, 'Existing payment records must remain intact');
  assert.ok(db.audit_logs.length >= 48, 'Existing audit logs must remain intact');

  const owner = db.admin_accounts.find(
    (a) => a.email.toLowerCase() === 'mishraravish135@gmail.com'
  );
  assert.ok(owner, 'Project Owner admin record must exist');
  assert.equal(owner.isOwner, true);
  assert.equal(owner.active, true);

  const auditVerification = verifyAuditChain(db);
  assert.ok(auditVerification.totalLogs >= 48, 'All pre-existing audit logs must remain present');
  assert.equal(auditVerification.sequenceBroken, false, 'Audit log sequence must remain unbroken');

  for (const w of db.wallets || []) {
    assert.ok(Number.isFinite(w.availableBalance), `Wallet ${w.walletId} availableBalance must be finite`);
    assert.ok(w.availableBalance >= 0, `Wallet ${w.walletId} availableBalance must be non-negative`);
  }

  const integrity = inspectSystemIntegrity(db, { autoInitBaseline: false });
  assert.ok(integrity.fileIntegrity.length > 0, 'System integrity check must return monitored file inventory');
  assert.ok(
    integrity.externalConnections.some((c) => c.name.includes('Firebase') && c.status === 'Active'),
    'Shared Firebase Auth & Cloud Firestore connection must remain active'
  );
});
