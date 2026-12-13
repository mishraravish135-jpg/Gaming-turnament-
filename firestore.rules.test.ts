/**
 * BOOYAH ARENA — High Security Admin & Firestore Rules Verification Suite
 *
 * Covers the "Dirty Dozen" Firestore Security Rules invariants and all 7 Admin Security test scenarios:
 * 1. Unauthenticated users cannot open/query Admin Dashboard APIs.
 * 2. Normal players cannot access Admin Dashboard APIs, tournaments writes, payment approvals, or settings.
 * 3. Normal players cannot self-promote to Admin or modify restricted account fields.
 * 4. Invalid Admin credentials and forged Firebase tokens are rejected (401).
 * 5. Initial Admin setup rejects unauthorized requests without Project Owner proof.
 * 6. Admin logout revokes the session token immediately; replaying a logged-out token fails (401).
 * 7. Zero hardcoded admin credentials exist in source, public bundles, or overview endpoints.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.BOOYAH_TEST_URL || 'http://127.0.0.1:3000';
let activeTestBaseUrl = BASE_URL;

async function requestJson(
  endpoint: string,
  options: RequestInit & { token?: string; adminToken?: string } = {}
): Promise<{ status: number; data: Record<string, unknown> }> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (options.adminToken) {
    headers.set('Authorization', `Bearer ${options.adminToken}`);
  }
  const res = await fetch(`${activeTestBaseUrl}${endpoint}`, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

function verifyFirestoreRulesHardening() {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Pillar 1: Global Default-Deny
  assert.match(rules, /match \/\{document=\*\*\}[\s\S]*allow read, write: if false;/);

  // Pillar 2: Owner & Email Verified Anti-Spoofing
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(
    rules,
    /match \/admins\/\{adminUid\}[\s\S]*allow get:[\s\S]*isOwner\(\)[\s\S]*allow list: if isOwner\(\);[\s\S]*allow create:[\s\S]*isOwner\(\)[\s\S]*allow update:[\s\S]*isOwner\(\)/
  );

  // Pillar 3: Strict Player Role Immutability (anti self-promotion)
  assert.match(rules, /data\.role == 'player'/);
  assert.match(rules, /incoming\(\)\.role == 'player'/);
  assert.match(rules, /incoming\(\)\.status == existing\(\)\.status/);
  assert.match(rules, /incoming\(\)\.walletBalance == existing\(\)\.walletBalance/);

  // Pillar 4: Admin-only Settings, Tournaments, Audit Logs, Announcements
  assert.match(
    rules,
    /match \/admin_settings\/\{settingId\}[\s\S]*allow get: if isValidId\(settingId\) && isAdmin\(\);[\s\S]*allow list: if isAdmin\(\);[\s\S]*allow create: if isValidId\(settingId\) && isOwner\(\)/
  );
  assert.match(
    rules,
    /match \/tournaments\/\{tournamentId\}[\s\S]*allow create:[\s\S]*isAdmin\(\)[\s\S]*allow update:[\s\S]*isAdmin\(\)[\s\S]*allow delete:[\s\S]*isAdmin\(\)/
  );
  assert.match(
    rules,
    /match \/audit_logs\/\{logId\}[\s\S]*allow get:[\s\S]*isAdmin\(\)[\s\S]*allow list: if isAdmin\(\) && \(hasAdminSection\('13'\) \|\| hasAdminSection\('02'\)\);[\s\S]*allow create:[\s\S]*isAdmin\(\)/
  );

  // Pillar 5: Credential split & Pending-only player payments/results
  assert.match(rules, /match \/credentials\/\{credId\}/);
  assert.match(rules, /status in \['Room Details Published', 'Room Open', 'Live', 'In Progress'\]/);
  assert.match(rules, /data\.status == 'Confirmed'/);
  assert.match(rules, /data\.paymentStatus in \['Free', 'Verified'\]/);
  assert.match(rules, /incoming\(\)\.status == 'Pending'/);

  // Pillar 5b: Firebase-Only Financial, UTR, Slot & Storage Rules Invariants
  assert.match(rules, /match \/wallets\/\{walletId\}[\s\S]*allow delete: if false;/);
  assert.match(rules, /match \/wallet_transactions\/\{txId\}[\s\S]*allow update, delete: if false;/);
  assert.match(rules, /match \/utr_index\/\{utrKey\}[\s\S]*allow update, delete: if false;/);
  assert.match(rules, /match \/slots\/\{slotNumber\}/);
  assert.match(rules, /match \/withdrawal_requests\/\{withdrawalId\}/);
  assert.match(rules, /match \/refund_requests\/\{refundId\}/);
  assert.match(rules, /match \/match_kill_records\/\{recordId\}/);
  assert.match(rules, /match \/game_registry\/\{gameId\}/);
  assert.match(rules, /match \/ai_control_state\/\{docId\}/);

  const storageRulesPath = path.resolve(process.cwd(), 'storage.rules');
  const storageRules = fs.readFileSync(storageRulesPath, 'utf8');
  assert.match(storageRules, /service firebase\.storage/);
  assert.match(storageRules, /request\.resource\.size <= 2 \* 1024 \* 1024/);
  assert.match(storageRules, /match \/proofs\/\{userId\}\/\{fileName\}/);
  assert.match(storageRules, /match \/results\/\{matchId\}\/\{userId\}\/\{fileName\}/);

  // Pillar 6: No hardcoded admin passwords or seed room credentials in codebase
  const dbSource = fs.readFileSync(path.resolve(process.cwd(), 'server/db.ts'), 'utf8');
  assert.equal(dbSource.includes('Admin@123'), false, 'Legacy hardcoded Admin password must never appear in server/db.ts');
  assert.equal(dbSource.includes('ALLOW_SEED_INIT'), true, 'Automatic seeding must remain gated behind ALLOW_SEED_INIT');
  assert.equal(dbSource.includes('usr_admin_1'), true, 'Legacy seed purge migration must remain in place');
  for (const forbiddenCred of ['9920417', '8841209', '4401928', '7710293', '7710294', '5510298', '6621940', 'APEX2', 'BYH41', 'NF902', 'NEON1', 'NEON2', 'GMSC4', 'SCRM4']) {
    assert.equal(
      dbSource.includes(forbiddenCred),
      false,
      `Hardcoded seed Room ID/Password "${forbiddenCred}" must never appear in server/db.ts`
    );
  }
  console.log('✓ Static Firestore & Storage Security Rules + Zero-Hardcoded-Credentials checks passed');
}

async function verifyLiveSecurityEndpoints() {
  const expressMod = await import('express');
  const http = await import('node:http');
  const { createApiRouter } = await import('./server/routes.ts');
  const { getDb } = await import('./server/db.ts');
  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const dbBackup = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath, 'utf8') : null;
  const db = getDb();
  const prevSettings = { ...db.admin_settings };
  const prevBlocks = [...(db.security_blocks || [])];
  const prevIncidents = [...(db.security_incidents || [])];
  db.admin_settings.emergencyShutdown = false;
  db.admin_settings.emergencyLockdown = false;
  db.admin_settings.maintenanceMode = false;

  const app = expressMod.default();
  app.set('trust proxy', 1);
  app.use(expressMod.default.json({ limit: '5mb' }));
  app.use('/api', createApiRouter());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const prevBaseUrl = activeTestBaseUrl;
  activeTestBaseUrl = `http://127.0.0.1:${addr.port}`;

  try {
  // 1. Unauthenticated requests to Admin endpoints -> 401
  const unauthOverview = await requestJson('/api/admin/overview');
  assert.equal(unauthOverview.status, 401, 'Unauthenticated /api/admin/overview must return 401');

  const unauthSettings = await requestJson('/api/admin/settings');
  assert.equal(unauthSettings.status, 401, 'Unauthenticated /api/admin/settings must return 401');

  const unauthCreateTour = await requestJson('/api/admin/tournaments', {
    method: 'POST',
    body: JSON.stringify({ title: 'Bypass Attempt' }),
  });
  assert.equal(unauthCreateTour.status, 401, 'Unauthenticated tournament creation must return 401');

  // 2. Unauthorized Initial Admin Setup without owner proof -> 403
  const setupCheck = await requestJson('/api/admin/auth/status');
  assert.equal(setupCheck.status, 200);
  if (!setupCheck.data.adminConfigured) {
    const randomPass = `Tmp!${crypto.randomBytes(8).toString('hex')}9`;
    const unauthSetup = await requestJson('/api/admin/auth/setup-initial', {
      method: 'POST',
      body: JSON.stringify({
        adminEmail: 'intruder@example.com',
        adminPassword: randomPass,
        displayName: 'INTRUDER',
      }),
    });
    assert.equal(unauthSetup.status, 403, 'Initial admin setup without verified owner token/secret must return 403');
  }

  // 3. Invalid Admin login & forged Firebase ID token -> 401
  const badLogin = await requestJson('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'attacker@booyaharena.gg',
      password: crypto.randomBytes(12).toString('hex'),
    }),
  });
  assert.equal(badLogin.status, 401, 'Invalid admin login credentials must return 401');

  const forgedFirebase = await requestJson('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      firebaseIdToken: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJmYWtlIiwiYWRtaW4iOnRydWV9.invalid',
    }),
  });
  assert.equal(forgedFirebase.status, 401, 'Forged Firebase ID token must return 401');

  // 4. Player Self-Promotion attempt on registration -> 403
  const selfPromoteReg = await requestJson('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: `selfpromote_${Date.now()}@test.gg`,
      password: crypto.randomBytes(10).toString('hex'),
      ign: 'HACKER_01',
      ffUid: '9988776655',
      role: 'admin',
    }),
  });
  assert.equal(selfPromoteReg.status, 403, 'Player registration passing role: admin must return 403');

  // 5. Normal Player Sign-In & Strict Admin Isolation (403 on all Admin routes)
  const playerLogin = await requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'raizer@booyaharena.gg',
      password: 'Player@123',
    }),
  });
  assert.equal(playerLogin.status, 200, 'Seeded player account should log in');
  const playerToken = String(playerLogin.data.token || '');
  assert.ok(playerToken.length > 10, 'Player JWT token expected');

  const playerPromoteProfile = await requestJson('/api/profile', {
    method: 'PATCH',
    token: playerToken,
    body: JSON.stringify({ role: 'admin', walletBalance: 999999 }),
  });
  assert.equal(playerPromoteProfile.status, 403, 'Player updating own role/wallet via /api/profile must return 403');

  const playerAdminRoutes: Array<[string, string, unknown?]> = [
    ['GET', '/api/admin/overview'],
    ['GET', '/api/admin/settings'],
    ['GET', '/api/admin/players/export'],
    ['PATCH', '/api/admin/settings', { maintenanceMode: true }],
    ['POST', '/api/admin/admins', { email: 'x@y.com', password: 'Password123!', displayName: 'X' }],
    ['POST', '/api/admin/tournaments', { title: 'Player Hack Cup' }],
    ['PATCH', '/api/admin/tournaments/trn_up_squad_free', { entryFee: 0 }],
    ['POST', '/api/admin/tournaments/trn_up_squad_free/matches', { title: 'Fake Match' }],
    ['DELETE', '/api/admin/matches/m_up_squad_free_1'],
    ['POST', '/api/admin/matches/m_up_squad_free_1/results', { registrationId: 'reg_1', placement: 1, kills: 10 }],
    ['POST', '/api/admin/tournaments/trn_up_squad_free/declare-winners', { firstTeam: 'HACK' }],
    ['PATCH', '/api/admin/players/usr_player_1', { status: 'suspended' }],
    ['PATCH', '/api/admin/payments/pay_1', { status: 'Verified' }],
    ['PATCH', '/api/admin/results/res_1', { status: 'Verified' }],
  ];

  for (let i = 0; i < playerAdminRoutes.length; i++) {
    const [method, route, body] = playerAdminRoutes[i];
    const resp = await requestJson(route, {
      method,
      token: playerToken,
      headers: { 'X-Forwarded-For': `198.51.100.${100 + i}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(
      resp.status,
      403,
      `Player token calling ${method} ${route} must be rejected with 403 (got ${resp.status})`
    );
  }

  // Also ensure unauthenticated access to new Admin export/match/winner routes returns 401
  const unauthExport = await requestJson('/api/admin/players/export');
  assert.equal(unauthExport.status, 401, 'Unauthenticated /api/admin/players/export must return 401');

  // 6. Public Overview leaks zero sensitive credentials
  const publicOverview = await requestJson('/api/public/overview');
  assert.equal(publicOverview.status, 200);
  const serializedOverview = JSON.stringify(publicOverview.data);
  assert.equal(serializedOverview.includes('passwordHash'), false, 'Public overview must never contain passwordHash');
  assert.equal(serializedOverview.includes('admin_accounts'), false, 'Public overview must never contain admin_accounts');

  // 7. Direct URL serving test against live server (SPA HTML contains no hardcoded admin credentials)
  const htmlRes = await fetch(`${BASE_URL}/admin`);
  assert.equal(htmlRes.status, 200);
  const htmlBody = await htmlRes.text();
  assert.equal(htmlBody.includes('Admin@123'), false, 'Served HTML must never include hardcoded admin passwords');

  console.log('✓ All 7 live High-Security Admin & RBAC integration checks passed');
  } finally {
    activeTestBaseUrl = prevBaseUrl;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.admin_settings = prevSettings;
    db.security_blocks = prevBlocks;
    db.security_incidents = prevIncidents;
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
  }
}

async function verifySquadRegistrationAndPaymentFlow() {
  const expressMod = await import('express');
  const http = await import('node:http');
  const { createApiRouter } = await import('./server/routes.ts');
  const { getDb, reloadDbFromDisk } = await import('./server/db.ts');
  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const dbBackup = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath, 'utf8') : null;
  const db = getDb();
  const prevSettings = { ...db.admin_settings };
  const prevBlocks = [...(db.security_blocks || [])];
  const prevIncidents = [...(db.security_incidents || [])];
  db.admin_settings.emergencyShutdown = false;
  db.admin_settings.emergencyLockdown = false;
  db.admin_settings.maintenanceMode = false;

  const futureStart = new Date(Date.now() + 72 * 3600_000).toISOString();
  const futureDeadline = new Date(Date.now() + 70 * 3600_000).toISOString();
  const nowIsoSeed = new Date().toISOString();
  if (!db.tournaments.some((t) => t.id === 'trn_up_squad_pro')) {
    db.tournaments.push({
      id: 'trn_up_squad_pro',
      title: 'BOOYAH GRANDMASTER SQUAD CUP',
      mode: 'Squad',
      entryType: 'Paid',
      entryFee: 200,
      prizePool: 50000,
      prizeDistribution: { first: 27500, second: 12500, third: 6500, mvp: 3500 },
      maxSlots: 12,
      map: 'Bermuda',
      status: 'Upcoming',
      startTime: futureStart,
      registrationDeadline: futureDeadline,
      roomRevealMinutesBefore: 15,
      killPointValue: 1,
      positionPoints: { 1: 12, 2: 9, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1, 11: 0, 12: 0 },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: ['Official 4-player Squad tournament'],
      featured: true,
      bannerUrl: '/src/assets/images/hero_esports_arena_1795014632070.jpg',
      createdBy: 'system',
      createdAt: nowIsoSeed,
      updatedAt: nowIsoSeed,
    });
  }
  if (!db.tournaments.some((t) => t.id === 'trn_up_squad_free')) {
    db.tournaments.push({
      id: 'trn_up_squad_free',
      title: 'BERMUDA SQUAD SCRIM CUP',
      mode: 'Squad',
      entryType: 'Free',
      entryFee: 0,
      prizePool: 8000,
      prizeDistribution: { first: 4500, second: 2000, third: 1000, mvp: 500 },
      maxSlots: 16,
      map: 'Purgatory',
      status: 'Upcoming',
      startTime: futureStart,
      registrationDeadline: futureDeadline,
      roomRevealMinutesBefore: 15,
      killPointValue: 2,
      positionPoints: { 1: 12, 2: 9, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1, 11: 0, 12: 0 },
      tieBreakers: ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: ['Free entry 4-player Squad scrimmage with verified prize pool.'],
      featured: true,
      bannerUrl: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
      createdBy: 'system',
      createdAt: nowIsoSeed,
      updatedAt: nowIsoSeed,
    });
  }
  if (!db.tournament_matches.some((m) => m.id === 'm_up_squad_free_1')) {
    db.tournament_matches.push({
      id: 'm_up_squad_free_1',
      tournamentId: 'trn_up_squad_free',
      matchNumber: 1,
      title: 'Game 1 — Purgatory Squad Drop',
      map: 'Purgatory',
      scheduledAt: futureStart,
      status: 'Scheduled',
      roomId: '',
      roomPassword: '',
      announcement: 'Free Squad Scrim',
      updatedAt: nowIsoSeed,
    });
  }

  const app = expressMod.default();
  app.set('trust proxy', 1);
  app.use(expressMod.default.json({ limit: '5mb' }));
  app.use('/api', createApiRouter());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const prevBaseUrl = activeTestBaseUrl;
  activeTestBaseUrl = `http://127.0.0.1:${addr.port}`;

  try {
  // Re-authenticate as player
  const playerLogin = await requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'raizer@booyaharena.gg',
      password: 'Player@123',
    }),
  });
  assert.equal(playerLogin.status, 200);
  const playerToken = String(playerLogin.data.token || '');

  // 1. Unauthenticated /squad-validate -> 401
  const unauthValidate = await requestJson('/api/tournaments/trn_up_squad_free/squad-validate', {
    method: 'POST',
    body: JSON.stringify({ squadName: 'TEST SQUAD' }),
  });
  assert.equal(unauthValidate.status, 401, 'Unauthenticated squad validation must return 401');

  // 2. Player calling Admin CSV export -> 403
  const playerCsvAttempt = await requestJson(
    '/api/admin/tournaments/trn_up_squad_free/registrations/export',
    { token: playerToken }
  );
  assert.equal(playerCsvAttempt.status, 403, 'Player accessing Admin Squad CSV export must return 403');

  const baseSquadPayload = {
    squadName: 'CYBER DRAGONS',
    captainName: 'Arjun Verma',
    captainUid: '2849104721',
    captainContact: '+91 9876543210',
    players: [
      { playerName: 'Arjun Verma', ign: 'ARJUN_FF', ffUid: '2849104721', currentRank: 'Heroic', playerLevel: 62 },
      { playerName: 'Rohan Das', ign: 'PHANTOM_X', ffUid: '6729104899', currentRank: 'Diamond', playerLevel: 54 },
      { playerName: 'Kabir Gill', ign: 'BLAZE_99', ffUid: '8291048299', currentRank: 'Master', playerLevel: 68 },
      { playerName: 'Nikhil Rao', ign: 'SPECTRA_Z', ffUid: '9102938499', currentRank: 'Heroic', playerLevel: 59 },
    ],
  };

  // 3. Invalid inputs: <4 players, bad UID, duplicate UIDs -> 400
  const lessThanFour = await requestJson('/api/tournaments/trn_up_squad_free/squad-validate', {
    method: 'POST',
    token: playerToken,
    body: JSON.stringify({
      ...baseSquadPayload,
      players: baseSquadPayload.players.slice(0, 3),
    }),
  });
  assert.equal(lessThanFour.status, 400, 'Squad with < 4 players must be rejected with 400');

  const duplicateUidInSquad = await requestJson('/api/tournaments/trn_up_squad_free/squad-validate', {
    method: 'POST',
    token: playerToken,
    body: JSON.stringify({
      ...baseSquadPayload,
      players: [
        baseSquadPayload.players[0],
        baseSquadPayload.players[1],
        baseSquadPayload.players[2],
        { playerName: 'Clone Player', ign: 'CLONE_FF', ffUid: '2849104721', currentRank: 'Diamond', playerLevel: 50 },
      ],
    }),
  });
  assert.equal(duplicateUidInSquad.status, 400, 'Duplicate Free Fire UID inside squad must be rejected with 400');

  // 4. Valid validation succeeds
  const validCheck = await requestJson('/api/tournaments/trn_up_squad_free/squad-validate', {
    method: 'POST',
    token: playerToken,
    body: JSON.stringify(baseSquadPayload),
  });
  assert.equal(validCheck.status, 200);
  assert.equal(validCheck.data.ok, true);

  // 5. Legacy instant gateway intent disabled (410) in favor of UPI UTR submission
  const intentRes = await requestJson('/api/payments/squad-intent', {
    method: 'POST',
    token: playerToken,
    body: JSON.stringify({
      tournamentId: 'trn_up_squad_pro',
      gatewayMethod: 'UPI',
      ...baseSquadPayload,
    }),
  });
  assert.equal(intentRes.status, 410, 'Legacy instant payment intent simulation must remain disabled (410)');

  // 5a. Invalid short UTR for paid tournament -> 400
  const badUtrAttempt = await requestJson('/api/tournaments/trn_up_squad_pro/register-squad', {
    method: 'POST',
    token: playerToken,
    body: JSON.stringify({
      ...baseSquadPayload,
      paymentMode: 'ManualUTR',
      manualUtr: '123',
    }),
  });
  assert.equal(badUtrAttempt.status, 400, 'Invalid short UTR reference must return 400');

  // 6. Register Free Squad Tournament -> 201 with BYH-SQ-... registrationCode & 4 roster entries
  const regRes = await requestJson('/api/tournaments/trn_up_squad_free/register-squad', {
    method: 'POST',
    token: playerToken,
    body: JSON.stringify({
      ...baseSquadPayload,
      paymentMode: 'Free',
    }),
  });
  assert.equal(regRes.status, 201, 'Valid Free Squad registration must return 201');
  const registration = regRes.data.registration as Record<string, unknown>;
  assert.ok(registration && typeof registration.id === 'string');
  assert.match(String(registration.registrationCode), /^BYH-SQ-/);
  assert.equal((registration.roster as unknown[]).length, 4);

  // 7. Duplicate Squad registration in same tournament -> 409
  const dupSquadRes = await requestJson('/api/tournaments/trn_up_squad_free/register-squad', {
    method: 'POST',
    token: playerToken,
    body: JSON.stringify({
      ...baseSquadPayload,
      paymentMode: 'Free',
    }),
  });
  assert.equal(dupSquadRes.status, 409, 'Duplicate squad registration in same tournament must return 409');

  // 8. Cleanup temporary test registration via cancel endpoint
  const cancelRes = await requestJson(`/api/registrations/${registration.id}/cancel`, {
    method: 'POST',
    token: playerToken,
  });
  assert.equal(cancelRes.status, 200, 'Test squad registration cleanup must succeed');

  console.log('✓ All Advanced Squad Registration & Payment Security integration checks passed');
  } finally {
    activeTestBaseUrl = prevBaseUrl;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.admin_settings = prevSettings;
    db.security_blocks = prevBlocks;
    db.security_incidents = prevIncidents;
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
      reloadDbFromDisk();
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
      reloadDbFromDisk();
    }
  }
}

async function verifyManualAdminControls() {
  const expressMod = await import('express');
  const http = await import('node:http');
  const { createApiRouter } = await import('./server/routes.ts');
  const { getDb } = await import('./server/db.ts');
  const { signAdminSessionToken } = await import('./server/auth.ts');

  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const hadDbFile = fs.existsSync(dbFilePath);
  const dbBackup = hadDbFile ? fs.readFileSync(dbFilePath, 'utf8') : null;

  const db = getDb();
  const tempAdminId = `adm_test_${crypto.randomBytes(4).toString('hex')}`;
  const tempSessionId = `ses_test_${crypto.randomBytes(4).toString('hex')}`;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  db.admin_accounts.push({
    id: tempAdminId,
    uid: `uid_${tempAdminId}`,
    email: 'qa-verifier@booyaharena.gg',
    displayName: 'QA_VERIFIER',
    passwordHash: '',
    role: 'admin',
    isOwner: true,
    active: true,
    grantedBy: 'test_harness',
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const testSession = {
    sessionId: tempSessionId,
    adminId: tempAdminId,
    uid: `uid_${tempAdminId}`,
    email: 'qa-verifier@booyaharena.gg',
    displayName: 'QA_VERIFIER',
    isOwner: true,
    authMethod: 'firebase_owner_google' as const,
    customClaimsVerified: true,
    createdAt: now,
    expiresAt: now + 30 * 60 * 1000,
    reauthenticatedAt: now,
    revoked: false,
  };
  db.admin_sessions.push(testSession);

  const adminToken = signAdminSessionToken(testSession);
  const app = expressMod.default();
  app.use(expressMod.default.json());
  app.use('/api', createApiRouter());

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const localUrl = typeof addr === 'object' && addr ? `http://127.0.0.1:${addr.port}` : '';

  const localReq = async (endpoint: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${adminToken}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const r = await fetch(`${localUrl}${endpoint}`, { ...init, headers });
    const txt = await r.text();
    let json: Record<string, unknown> = {};
    try {
      json = txt ? (JSON.parse(txt) as Record<string, unknown>) : {};
    } catch {
      json = { raw: txt };
    }
    return { status: r.status, text: txt, data: json, contentType: r.headers.get('content-type') || '' };
  };

  try {
    // 1. Admin Overview returns all 8 KPI fields
    const ov = await localReq('/api/admin/overview');
    assert.equal(ov.status, 200);
    const stats = ov.data.stats as Record<string, unknown>;
    for (const kpi of [
      'totalPlayers',
      'totalTournaments',
      'upcomingTournaments',
      'liveMatches',
      'completedMatches',
      'pendingRegistrations',
      'pendingPayments',
      'verifiedRegistrations',
    ]) {
      assert.equal(typeof stats[kpi], 'number', `Admin overview KPI ${kpi} must be a number`);
    }

    // 2. Tournament creation rejects missing manual dates & rejects Paid without entryFee > 0
    const missingDates = await localReq('/api/admin/tournaments', {
      method: 'POST',
      body: JSON.stringify({
        title: 'No Dates Cup',
        mode: 'Squad',
        entryType: 'Free',
        prizePool: 1000,
      }),
    });
    assert.equal(missingDates.status, 400, 'POST /api/admin/tournaments without manual dates must return 400');

    const zeroPaidFee = await localReq('/api/admin/tournaments', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Zero Fee Paid Cup',
        mode: 'Squad',
        entryType: 'Paid',
        entryFee: 0,
        prizePool: 5000,
        registrationOpenAt: new Date(now + 3600000).toISOString(),
        registrationDeadline: new Date(now + 7200000).toISOString(),
        startTime: new Date(now + 10800000).toISOString(),
      }),
    });
    assert.equal(zeroPaidFee.status, 400, 'Paid tournament with entryFee=0 must return 400');

    // 3. Valid manual tournament creates tournament with ZERO auto-generated matches
    const createTour = await localReq('/api/admin/tournaments', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Manual Admin QA Cup',
        description: 'Manual esports qualifier',
        mode: 'Squad',
        gameMode: 'Battle Royale',
        entryType: 'Paid',
        entryFee: 150,
        prizePool: 6000,
        prizeDistribution: { first: 3500, second: 1500, third: 750, mvp: 250 },
        paymentInstructions: 'UPI ref mandatory',
        maxSlots: 12,
        map: 'Bermuda',
        published: true,
        registrationOpenAt: new Date(now - 3600000).toISOString(),
        registrationDeadline: new Date(now + 7200000).toISOString(),
        startTime: new Date(now + 10800000).toISOString(),
      }),
    });
    assert.equal(createTour.status, 201, 'Valid manual tournament creation must return 201');
    const createdTour = createTour.data.tournament as Record<string, unknown>;
    assert.equal(createdTour.entryFee, 150);
    const tourId = String(createdTour.id);

    const autoMatchesCount = db.tournament_matches.filter((m) => m.tournamentId === tourId).length;
    assert.equal(autoMatchesCount, 0, 'Creating a tournament must NOT auto-generate Game 1 or any matches');

    // 4. Manual Match Creation + Room Details Published + Delete
    const runtimeRoomId = String(crypto.randomInt(10000000, 99999999));
    const runtimeRoomPass = `BYH${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const createMatch = await localReq(`/api/admin/tournaments/${tourId}/matches`, {
      method: 'POST',
      body: JSON.stringify({
        title: 'Qualifier Match 1',
        matchNumber: 1,
        map: 'Purgatory',
        matchType: 'Battle Royale',
        scheduledAt: new Date(now + 10800000).toISOString(),
        roomPublishAt: new Date(now + 9000000).toISOString(),
        roomId: runtimeRoomId,
        roomPassword: runtimeRoomPass,
        status: 'Room Details Published',
      }),
    });
    assert.equal(createMatch.status, 201, 'Manual match creation must return 201');
    const createdMatch = createMatch.data.match as Record<string, unknown>;
    assert.equal(createdMatch.status, 'Room Details Published');
    assert.equal(createdMatch.roomId, runtimeRoomId);
    const matchId = String(createdMatch.id);

    // 5. Manual Result Entry & Correction adjusts stats cleanly without double-counting
    const existingReg = db.registrations.find((r) => r.status === 'Confirmed');
    if (existingReg) {
      const targetPlayer = db.users.find((u) => u.id === existingReg.userId);
      const origMatches = targetPlayer?.stats.matchesPlayed || 0;
      const origKills = targetPlayer?.stats.kills || 0;

      // Temporarily bind registration to created tournament match via valid registration on same tournament
      const manualRegId = `reg_qa_${crypto.randomBytes(4).toString('hex')}`;
      db.registrations.push({
        id: manualRegId,
        tournamentId: tourId,
        userId: existingReg.userId,
        teamId: null,
        teamName: 'QA TEST SQUAD',
        roster: existingReg.roster,
        slotNumber: 1,
        status: 'Confirmed',
        paymentStatus: 'Verified',
        paymentId: null,
        createdAt: nowIso,
      });

      const resCreate = await localReq(`/api/admin/matches/${matchId}/results`, {
        method: 'POST',
        body: JSON.stringify({ registrationId: manualRegId, placement: 2, kills: 5, status: 'Verified' }),
      });
      assert.equal(resCreate.status, 201);
      const createdRes = resCreate.data.result as Record<string, unknown>;
      assert.equal(targetPlayer?.stats.matchesPlayed, origMatches + 1);
      assert.equal(targetPlayer?.stats.kills, origKills + 5);

      const resCorrect = await localReq(`/api/admin/results/${createdRes.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Verified', placement: 1, kills: 8 }),
      });
      assert.equal(resCorrect.status, 200);
      assert.equal(
        targetPlayer?.stats.matchesPlayed,
        origMatches + 1,
        'Correcting an already Verified result must not double-count matchesPlayed'
      );
      assert.equal(
        targetPlayer?.stats.kills,
        origKills + 8,
        'Correcting kills on a Verified result must replace previous kills delta accurately'
      );
    }

    // 6. Declare Winners & Leaderboard Publish Toggle
    const winRes = await localReq(`/api/admin/tournaments/${tourId}/declare-winners`, {
      method: 'POST',
      body: JSON.stringify({
        firstTeam: 'QA TEST SQUAD',
        secondTeam: 'ALPHA SQUAD',
        thirdTeam: 'BRAVO SQUAD',
        mvpIgn: 'RAIZER_X9',
        publishLeaderboard: true,
        markCompleted: true,
      }),
    });
    assert.equal(winRes.status, 200);
    const updatedTour = winRes.data.tournament as Record<string, unknown>;
    assert.equal(updatedTour.status, 'Completed');
    assert.equal((updatedTour.declaredWinners as Record<string, unknown>).firstTeam, 'QA TEST SQUAD');

    // 7. Delete Match + Players CSV Export
    const delMatch = await localReq(`/api/admin/matches/${matchId}`, { method: 'DELETE' });
    assert.equal(delMatch.status, 200);

    const csvRes = await localReq('/api/admin/players/export');
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.contentType.includes('text/csv'));
    assert.ok(csvRes.text.startsWith('BooyahID,IGN,FreeFireUID,Email'));

    // 8. Admin Logout revokes session token immediately; replay must fail with 401
    const logoutRes = await localReq('/api/admin/auth/logout', { method: 'POST', body: '{}' });
    assert.equal(logoutRes.status, 200);
    const replayAfterLogout = await localReq('/api/admin/overview');
    assert.equal(
      replayAfterLogout.status,
      401,
      'Replaying an Admin session token after /api/admin/auth/logout must return 401'
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
  }

  console.log('✓ All Manual Admin Control Panel (Tournament, Match, Result, Winner, CSV) checks passed');
}

async function verifyRoomCredentialsSecurity() {
  const expressMod = await import('express');
  const http = await import('node:http');
  const { createApiRouter } = await import('./server/routes.ts');
  const { getDb } = await import('./server/db.ts');
  const { signAdminSessionToken, signToken } = await import('./server/auth.ts');

  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const hadDbFile = fs.existsSync(dbFilePath);
  const dbBackup = hadDbFile ? fs.readFileSync(dbFilePath, 'utf8') : null;

  const db = getDb();
  const prevSettings = { ...db.admin_settings };
  db.admin_settings.emergencyShutdown = false;
  db.admin_settings.emergencyLockdown = false;
  db.admin_settings.maintenanceMode = false;

  const app = expressMod.default();
  app.set('trust proxy', 1);
  app.use(expressMod.default.json());
  app.use('/api', createApiRouter());

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const localUrl = typeof addr === 'object' && addr ? `http://127.0.0.1:${addr.port}` : '';
  const prevBaseUrl = activeTestBaseUrl;
  activeTestBaseUrl = localUrl;

  // 1. Isolated server checks (unauthenticated 401 & public leak prevention)
  const unauthCreds = await requestJson('/api/matches/m_live_2/credentials');
  assert.equal(unauthCreds.status, 401, 'Unauthenticated GET /api/matches/:id/credentials must return 401');

  const liveOv = await requestJson('/api/public/overview');
  assert.equal(liveOv.status, 200);
  assert.equal(JSON.stringify(liveOv.data).includes('"roomId"'), false, 'Public overview must never expose roomId');
  assert.equal(JSON.stringify(liveOv.data).includes('"roomPassword"'), false, 'Public overview must never expose roomPassword');

  const liveTours = await requestJson('/api/tournaments');
  assert.equal(liveTours.status, 200);
  assert.equal(JSON.stringify(liveTours.data).includes('"roomId"'), false, 'Tournament list must never expose roomId');
  assert.equal(JSON.stringify(liveTours.data).includes('"roomPassword"'), false, 'Tournament list must never expose roomPassword');

  const tempAdminId = `adm_room_qa_${crypto.randomBytes(4).toString('hex')}`;
  const tempSessionId = `ses_room_qa_${crypto.randomBytes(4).toString('hex')}`;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  db.admin_accounts.push({
    id: tempAdminId,
    uid: `uid_${tempAdminId}`,
    email: 'room-qa@booyaharena.gg',
    displayName: 'ROOM_QA_ADMIN',
    passwordHash: '',
    role: 'admin',
    isOwner: true,
    active: true,
    grantedBy: 'test_harness',
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const adminSession = {
    sessionId: tempSessionId,
    adminId: tempAdminId,
    uid: `uid_${tempAdminId}`,
    email: 'room-qa@booyaharena.gg',
    displayName: 'ROOM_QA_ADMIN',
    isOwner: true,
    authMethod: 'firebase_owner_google' as const,
    customClaimsVerified: true,
    createdAt: now,
    expiresAt: now + 30 * 60 * 1000,
    reauthenticatedAt: now,
    revoked: false,
  };
  db.admin_sessions.push(adminSession);
  const adminToken = signAdminSessionToken(adminSession);

  const playerA = db.users.find((u) => u.email === 'raizer@booyaharena.gg')!;
  const playerB = db.users.find((u) => u.id !== playerA.id && u.role === 'player')!;
  assert.ok(playerA && playerB, 'Two distinct test players required');
  const tokenA = signToken(playerA.id);
  const tokenB = signToken(playerB.id);

  const callLocal = async (endpoint: string, options: RequestInit & { token?: string } = {}) => {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (options.token) headers.set('Authorization', `Bearer ${options.token}`);
    const r = await fetch(`${localUrl}${endpoint}`, { ...options, headers });
    const txt = await r.text();
    return {
      status: r.status,
      raw: txt,
      data: txt ? (JSON.parse(txt) as Record<string, unknown>) : {},
    };
  };

  try {
    // 2. Admin creates Paid Tournament + Unpublished Match with runtime random credentials
    const tRes = await callLocal('/api/admin/tournaments', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({
        title: 'Room Security QA Cup',
        mode: 'Squad',
        entryType: 'Paid',
        entryFee: 100,
        prizePool: 4000,
        maxSlots: 12,
        map: 'Bermuda',
        published: true,
        registrationOpenAt: new Date(now - 3600000).toISOString(),
        registrationDeadline: new Date(now + 7200000).toISOString(),
        startTime: new Date(now + 10800000).toISOString(),
      }),
    });
    assert.equal(tRes.status, 201);
    const tourId = String((tRes.data.tournament as Record<string, unknown>).id);

    const secretRoomId = String(crypto.randomInt(10000000, 99999999));
    const secretRoomPass = `SEC${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const mRes = await callLocal(`/api/admin/tournaments/${tourId}/matches`, {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({
        title: 'Secured Lobby 1',
        matchNumber: 1,
        map: 'Bermuda',
        scheduledAt: new Date(now + 600000).toISOString(),
        roomId: secretRoomId,
        roomPassword: secretRoomPass,
        status: 'Upcoming',
      }),
    });
    assert.equal(mRes.status, 201);
    const matchId = String((mRes.data.match as Record<string, unknown>).id);

    // 3. Create registrations in multiple states for Player A & unbooked Player B
    const regIdA = `reg_sec_a_${crypto.randomBytes(3).toString('hex')}`;
    db.registrations.push({
      id: regIdA,
      tournamentId: tourId,
      userId: playerA.id,
      teamId: null,
      teamName: 'ALPHA CONFIRMED',
      roster: [{ userId: playerA.id, ign: playerA.ign, ffUid: playerA.ffUid }],
      slotNumber: 1,
      status: 'Pending Payment',
      paymentStatus: 'Pending',
      paymentId: null,
      createdAt: nowIso,
    });

    // 3a. Player attempting Admin match creation -> 403
    const playerSetRoom = await callLocal(`/api/admin/tournaments/${tourId}/matches`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({ title: 'Fake', scheduledAt: nowIso, roomId: '111', roomPassword: '222' }),
    });
    assert.equal(playerSetRoom.status, 403, 'Non-admin player must never set Room ID & Password');

    // 3b. Unbooked Player B -> 403
    const unbookedCred = await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenB });
    assert.equal(unbookedCred.status, 403, 'Unbooked user must be blocked from Room Details');
    assert.equal(unbookedCred.raw.includes(secretRoomId), false);
    assert.equal(unbookedCred.raw.includes(secretRoomPass), false);

    // 3c. Pending Payment -> 403 & hidden from Dashboard
    const pendingCred = await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenA });
    assert.equal(pendingCred.status, 403, 'Pending Payment registration must be blocked from Room Details');
    const dashPending = await callLocal('/api/player/dashboard', { token: tokenA });
    assert.equal(dashPending.raw.includes(secretRoomId), false);
    assert.equal(dashPending.raw.includes(secretRoomPass), false);

    // 3d. Waitlisted -> 403
    const regObj = db.registrations.find((r) => r.id === regIdA)!;
    regObj.status = 'Waitlisted';
    regObj.paymentStatus = 'Verified';
    assert.equal((await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenA })).status, 403);

    // 3e. Confirmed but Rejected payment -> 403
    regObj.status = 'Confirmed';
    regObj.paymentStatus = 'Rejected';
    assert.equal((await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenA })).status, 403);

    // 3f. Cancelled -> 403
    regObj.status = 'Cancelled';
    regObj.paymentStatus = 'Refunded';
    assert.equal((await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenA })).status, 403);

    // 3g. Confirmed & Verified, BUT Admin has NOT published Room Details (status = Upcoming) -> 403 & hidden in Dashboard
    regObj.status = 'Confirmed';
    regObj.paymentStatus = 'Verified';
    const unpublishedCred = await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenA });
    assert.equal(unpublishedCred.status, 403, 'Room Details must remain locked before Admin publishes them');
    const dashUnpublished = await callLocal('/api/player/dashboard', { token: tokenA });
    assert.equal(dashUnpublished.raw.includes(secretRoomId), false);
    assert.equal(dashUnpublished.raw.includes(secretRoomPass), false);

    // Public endpoints still never contain secret room credentials
    const tourDetailPublic = await callLocal(`/api/tournaments/${tourId}`);
    assert.equal(tourDetailPublic.status, 200);
    assert.equal(tourDetailPublic.raw.includes(secretRoomId), false);
    assert.equal(tourDetailPublic.raw.includes(secretRoomPass), false);

    // 4. Admin publishes Room Details -> Confirmed & Verified Player A unlocks in API & Dashboard; Unbooked Player B still 403!
    const publishRes = await callLocal(`/api/admin/matches/${matchId}`, {
      method: 'PATCH',
      token: adminToken,
      body: JSON.stringify({ status: 'Room Details Published' }),
    });
    assert.equal(publishRes.status, 200);

    const unlockedCred = await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenA });
    assert.equal(unlockedCred.status, 200, 'Confirmed & Approved player must unlock published Room Details');
    assert.equal(unlockedCred.data.roomId, secretRoomId);
    assert.equal(unlockedCred.data.roomPassword, secretRoomPass);

    const dashUnlocked = await callLocal('/api/player/dashboard', { token: tokenA });
    assert.equal(dashUnlocked.status, 200);
    assert.equal(dashUnlocked.raw.includes(secretRoomId), true, 'Dashboard must show released Room ID to Confirmed & Approved player');
    assert.equal(dashUnlocked.raw.includes(secretRoomPass), true, 'Dashboard must show released Room Password to Confirmed & Approved player');

    const stillBlockedB = await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenB });
    assert.equal(stillBlockedB.status, 403, 'Unbooked Player B must still be rejected with 403 even after Room Details publish');
    assert.equal(stillBlockedB.raw.includes(secretRoomId), false);
    assert.equal(stillBlockedB.raw.includes(secretRoomPass), false);

    // 5. Public endpoints STILL never leak Room ID / Password after publish
    const tourDetailAfterPub = await callLocal(`/api/tournaments/${tourId}`);
    assert.equal(tourDetailAfterPub.raw.includes(secretRoomId), false);
    assert.equal(tourDetailAfterPub.raw.includes(secretRoomPass), false);
    const pubOverviewAfterPub = await callLocal('/api/public/overview');
    assert.equal(pubOverviewAfterPub.raw.includes(secretRoomId), false);
    assert.equal(pubOverviewAfterPub.raw.includes(secretRoomPass), false);

    // 6. Cancelled match revokes access immediately -> 400 and removed from Dashboard
    await callLocal(`/api/admin/matches/${matchId}`, {
      method: 'PATCH',
      token: adminToken,
      body: JSON.stringify({ status: 'Cancelled' }),
    });
    const cancelledMatchCred = await callLocal(`/api/matches/${matchId}/credentials`, { token: tokenA });
    assert.equal(cancelledMatchCred.status, 400, 'Cancelled match must not return Room Details');
    const dashCancelled = await callLocal('/api/player/dashboard', { token: tokenA });
    assert.equal(dashCancelled.raw.includes(secretRoomId), false);
    assert.equal(dashCancelled.raw.includes(secretRoomPass), false);
  } finally {
    activeTestBaseUrl = prevBaseUrl;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.admin_settings = prevSettings;
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
  }

  console.log('✓ All Room ID & Password Security (Confirmed/Approved/Published/Zero-Leak) checks passed');
}

async function verifyAccordionSectionsAndSubAdminRbac() {
  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const dbBackup = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath, 'utf8') : null;

  const expressMod = await import('express');
  const { getDb } = await import('./server/db.ts');
  const { createAdminSession, hashPassword } = await import('./server/auth.ts');
  const { createApiRouter } = await import('./server/routes.ts');

  const app = expressMod.default();
  app.use(expressMod.default.json({ limit: '6mb' }));
  app.use('/api', createApiRouter());

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function callLocal(urlPath: string, opts: RequestInit & { token?: string } = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      data = {};
    }
    return { status: res.status, data, raw };
  }

  let prevSettingsRef: ReturnType<typeof getDb>['admin_settings'] | null = null;
  try {
    const db = getDb();
    prevSettingsRef = { ...db.admin_settings };
    db.admin_settings.emergencyShutdown = false;
    db.admin_settings.emergencyLockdown = false;
    db.admin_settings.maintenanceMode = false;
    const nowIso = new Date().toISOString();
    const ownerId = `adm_owner_${crypto.randomBytes(4).toString('hex')}`;

    const ownerAdmin = {
      id: ownerId,
      uid: `uid_${ownerId}`,
      email: `owner.rbac.${Date.now()}@booyah.test`,
      displayName: 'OWNER_RBAC',
      passwordHash: hashPassword(`Own#${crypto.randomBytes(6).toString('hex')}`),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'] as (
        | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'
      )[],
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(ownerAdmin);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);

    const subAdminPass = `Sub#${crypto.randomBytes(6).toString('hex')}9`;
    const createSub = await callLocal('/api/admin/admins', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        email: `sub.rbac.${Date.now()}@booyah.test`,
        displayName: 'MOD_MATCHES',
        password: subAdminPass,
        permissions: ['07', '08'],
      }),
    });
    assert.equal(createSub.status, 201, 'Owner must provision scoped Sub-Admin');
    const subAdminRec = db.admin_accounts.find(
      (a) => a.id === (createSub.data.admin as Record<string, unknown>).id
    )!;
    assert.deepEqual(subAdminRec.permissions, ['07', '08']);

    const subSession = createAdminSession(subAdminRec, 'firebase_email', true);

    // 1. Sub-Admin with ['07','08'] gets overview with masked Room IDs & hidden Payments/Players/AuditLogs
    const subOverview = await callLocal('/api/admin/overview', { token: subSession.token });
    assert.equal(subOverview.status, 200);
    assert.equal(Array.isArray(subOverview.data.payments) && subOverview.data.payments.length === 0, true);
    assert.equal(Array.isArray(subOverview.data.auditLogs) && subOverview.data.auditLogs.length === 0, true);
    const overviewMatches = (subOverview.data.matches as Array<Record<string, unknown>>) || [];
    for (const m of overviewMatches) {
      assert.equal(m.roomId, '', 'Sub-Admin without Section 05 must never see roomId in overview');
      assert.equal(m.roomPassword, '', 'Sub-Admin without Section 05 must never see roomPassword in overview');
    }

    // 2. Sub-Admin cannot access unauthorized Sections 01, 03, 05, 06, 09, 11, 12, 15 -> HTTP 403
    const targetTour = db.tournaments[0];
    assert.ok(targetTour, 'At least one tournament must exist for RBAC check');

    const deniedSettings = await callLocal('/api/admin/settings', {
      method: 'PATCH',
      token: subSession.token,
      body: JSON.stringify({ maintenanceMode: true }),
    });
    assert.equal(deniedSettings.status, 403, 'Sub-Admin without 01 must get 403 on settings');

    const deniedPricing = await callLocal(`/api/admin/tournaments/${targetTour.id}`, {
      method: 'PATCH',
      token: subSession.token,
      body: JSON.stringify({ entryType: 'Paid', entryFee: 199, prizePool: 5000 }),
    });
    assert.equal(deniedPricing.status, 403, 'Sub-Admin without 06 must get 403 on pricing updates');

    const deniedMatchWithRoom = await callLocal(`/api/admin/tournaments/${targetTour.id}/matches`, {
      method: 'POST',
      token: subSession.token,
      body: JSON.stringify({
        title: 'Blocked Room Create',
        scheduledAt: nowIso,
        roomId: '999888',
        roomPassword: 'SECRET',
      }),
    });
    assert.equal(deniedMatchWithRoom.status, 403, 'Sub-Admin without 05 must get 403 if sending roomId/roomPassword');

    const deniedNotif = await callLocal('/api/admin/notifications', {
      method: 'POST',
      token: subSession.token,
      body: JSON.stringify({ targetScope: 'ALL', title: 'Test', message: 'Test' }),
    });
    assert.equal(deniedNotif.status, 403, 'Sub-Admin without 11 must get 403 on notifications');

    const deniedPaymentsCsv = await callLocal('/api/admin/payments/export', { token: subSession.token });
    assert.equal(deniedPaymentsCsv.status, 403, 'Sub-Admin without 09/12 must get 403 on payments CSV');

    const deniedRulesGet = await callLocal(`/api/admin/tournaments/${targetTour.id}/rules`, {
      token: subSession.token,
    });
    assert.equal(deniedRulesGet.status, 403, 'Sub-Admin without 15 must get 403 on tournament rules admin GET');

    // 3. Sub-Admin CAN schedule a match (Section 07) without Room Credentials
    const allowedMatchCreate = await callLocal(`/api/admin/tournaments/${targetTour.id}/matches`, {
      method: 'POST',
      token: subSession.token,
      body: JSON.stringify({
        title: 'Schedule Only Lobby',
        scheduledAt: nowIso,
        map: 'Bermuda',
        matchType: 'Battle Royale',
        status: 'Upcoming',
      }),
    });
    assert.equal(allowedMatchCreate.status, 201, 'Sub-Admin with 07 must create schedule-only matches');

    // 4. Owner grants Section '06' via PATCH /api/admin/admins/:id
    const grant06 = await callLocal(`/api/admin/admins/${subAdminRec.id}`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({
        displayName: 'MOD_MATCHES_PRICING',
        active: true,
        permissions: ['06', '07', '08'],
      }),
    });
    assert.equal(grant06.status, 200);
    assert.equal((grant06.data.admin as Record<string, unknown>).displayName, 'MOD_MATCHES_PRICING');

    // Sub-Admin can now update Section 06 Prize Pool & Entry Fee with audit log diff
    const updatedFee = 250;
    const updatedPool = 12000;
    const allowedPricing = await callLocal(`/api/admin/tournaments/${targetTour.id}`, {
      method: 'PATCH',
      token: subSession.token,
      body: JSON.stringify({
        entryType: 'Paid',
        entryFee: updatedFee,
        prizePool: updatedPool,
        prizeDistribution: {
          first: 6000,
          second: 3500,
          third: 1500,
          mvp: 500,
          extra: [{ label: 'Most Kills Bonus', amount: 500 }],
        },
      }),
    });
    assert.equal(allowedPricing.status, 200, 'Sub-Admin granted Section 06 must update pricing');

    const publicTour = await callLocal(`/api/tournaments/${targetTour.id}`);
    assert.equal(publicTour.status, 200);
    const pubT = publicTour.data.tournament as Record<string, unknown>;
    assert.equal(pubT.entryFee, updatedFee);
    assert.equal(pubT.prizePool, updatedPool);

    const hasDiffAudit = db.audit_logs.some(
      (l) =>
        (l.action === 'UPDATE_PRICING_CONTROL' || l.action === 'UPDATE_TOURNAMENT') &&
        typeof l.oldValue === 'string' &&
        typeof l.newValue === 'string'
    );
    assert.equal(hasDiffAudit, true, 'Audit logs must capture oldValue and newValue diffs');

    // 5. Owner tests Section 11 Notification Dispatch & Section 12 Payments CSV Export
    const notifRes = await callLocal('/api/admin/notifications', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        targetScope: 'ALL',
        title: 'Check-In Reminder',
        message: 'Check in 15 minutes before lobby starts.',
        type: 'info',
      }),
    });
    assert.equal(notifRes.status, 201);
    assert.equal(typeof notifRes.data.deliveredCount, 'number');

    const payCsvRes = await callLocal('/api/admin/payments/export', { token: ownerSession.token });
    assert.equal(payCsvRes.status, 200);
    assert.equal(payCsvRes.raw.includes('PaymentID,PlayerIGN'), true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevSettingsRef) getDb().admin_settings = prevSettingsRef;
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
  }

  console.log('✓ All Accordion Section RBAC, Admin Edit, Pricing Audit Diff & CSV/Notification checks passed');
}

async function verifyTournamentRulesSection15() {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  assert.equal(rulesText.includes('match /tournament_rules/{tournamentId}'), true, 'firestore.rules must protect tournament_rules');
  assert.equal(rulesText.includes("hasAdminSection('15')"), true, 'firestore.rules must enforce Section 15 RBAC');
  assert.equal(rulesText.includes('match /rule_acknowledgements/{ackId}'), true, 'firestore.rules must support rule_acknowledgements');
  assert.equal(rulesText.includes('data.permissions.size() <= 15'), true, 'firestore.rules AdminAccount permissions list must allow up to 15 sections');

  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const dbBackup = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath, 'utf8') : null;

  const expressMod = await import('express');
  const { getDb } = await import('./server/db.ts');
  const { createAdminSession, hashPassword, signToken } = await import('./server/auth.ts');
  const { createApiRouter } = await import('./server/routes.ts');

  const app = expressMod.default();
  app.use(expressMod.default.json({ limit: '6mb' }));
  app.use('/api', createApiRouter());

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function callLocal(urlPath: string, opts: RequestInit & { token?: string } = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      data = {};
    }
    return { status: res.status, data, raw };
  }

  let prevSettingsRef: ReturnType<typeof getDb>['admin_settings'] | null = null;
  try {
    const db = getDb();
    prevSettingsRef = { ...db.admin_settings };
    db.admin_settings.emergencyShutdown = false;
    db.admin_settings.emergencyLockdown = false;
    db.admin_settings.maintenanceMode = false;
    const nowIso = new Date().toISOString();
    const ownerId = `adm_rules_own_${crypto.randomBytes(3).toString('hex')}`;
    const ownerAdmin = {
      id: ownerId,
      uid: `uid_${ownerId}`,
      email: `owner.rules.${Date.now()}@booyah.test`,
      displayName: 'OWNER_RULES',
      passwordHash: hashPassword(`Own#${crypto.randomBytes(6).toString('hex')}`),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'] as (
        | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'
      )[],
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(ownerAdmin);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);

    // Sub-Admin WITHOUT Section 15
    const subNo15 = {
      id: `adm_no15_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_no15_${crypto.randomBytes(3).toString('hex')}`,
      email: `sub.no15.${Date.now()}@booyah.test`,
      displayName: 'SUB_NO_15',
      passwordHash: hashPassword('SubPass#12345'),
      role: 'admin' as const,
      isOwner: false,
      active: true,
      permissions: ['03', '07'] as ('03' | '07')[],
      grantedBy: ownerAdmin.email,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(subNo15);
    const subNo15Session = createAdminSession(subNo15, 'firebase_email', true);

    const player = db.users.find((u) => u.role === 'player')!;
    const playerToken = signToken(player.id);

    const tourA = db.tournaments[0];
    const tourB = db.tournaments[1];
    assert.ok(tourA && tourB, 'Two tournaments required for tournament-wise rules test');
    const tourBOriginalRules = [...tourB.rules];

    // 1. Player & unauthorized Sub-Admin blocked with 403
    assert.equal(
      (await callLocal(`/api/admin/tournaments/${tourA.id}/rules`, { token: playerToken })).status,
      403
    );
    assert.equal(
      (
        await callLocal(`/api/admin/tournaments/${tourA.id}/rules`, {
          method: 'PUT',
          token: playerToken,
          body: JSON.stringify({ rulesPublished: false }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await callLocal(`/api/admin/tournaments/${tourA.id}/rules`, {
          method: 'PUT',
          token: subNo15Session.token,
          body: JSON.stringify({ rulesPublished: false }),
        })
      ).status,
      403
    );

    // 2. Owner grants Section 15 to Sub-Admin -> allowed!
    const grant15 = await callLocal(`/api/admin/admins/${subNo15.id}`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({ permissions: ['03', '07', '15'] }),
    });
    assert.equal(grant15.status, 200);
    const subWith15Session = createAdminSession(
      db.admin_accounts.find((a) => a.id === subNo15.id)!,
      'firebase_email',
      true
    );

    // 3. Admin adds heading, numbered rule, bullet, and important notice, and deletes one rule -> preserved in history
    const deletedRuleSample = 'Legacy emulator exception rule (deleted)';
    const saveRes = await callLocal(`/api/admin/tournaments/${tourA.id}/rules`, {
      method: 'PUT',
      token: subWith15Session.token,
      body: JSON.stringify({
        ruleBlocks: [
          { id: 'rb_h1', kind: 'heading', text: 'GENERAL FAIR PLAY' },
          { id: 'rb_n1', kind: 'numbered', text: 'Only mobile devices allowed.' },
          { id: 'rb_b1', kind: 'bullet', text: 'Captains check in 10m early.' },
          { id: 'rb_i1', kind: 'notice', text: 'Hacking results in instant ban.' },
        ],
        rulesRichText:
          '# GENERAL FAIR PLAY\n1. Only mobile devices allowed.\n- Captains check in 10m early.\n! Hacking results in instant ban.',
        rulesPublished: true,
        rulesRequireAck: true,
        action: 'deleted_rule',
        deletedRuleText: deletedRuleSample,
      }),
    });
    assert.equal(saveRes.status, 200);
    const savedT = saveRes.data.tournament as Record<string, unknown>;
    assert.equal(savedT.rulesVersion, 2);
    const savedHistory = savedT.rulesHistory as Array<Record<string, unknown>>;
    assert.equal(Array.isArray(savedHistory) && savedHistory.length >= 2, true);
    assert.equal(savedHistory[0].deletedRuleText, deletedRuleSample);

    // 4. Public endpoint exposes published rules (Headings/Bullets/Notices) WITHOUT leaking rulesHistory
    const pubDetail = await callLocal(`/api/tournaments/${tourA.id}`);
    assert.equal(pubDetail.status, 200);
    assert.equal(pubDetail.raw.includes(deletedRuleSample), false, 'Public API must never leak deleted rule history');
    assert.equal(pubDetail.raw.includes('GENERAL FAIR PLAY'), true);

    // Tournament B remains completely untouched
    const pubDetailB = await callLocal(`/api/tournaments/${tourB.id}`);
    assert.deepEqual((pubDetailB.data.tournament as Record<string, unknown>).rules, tourBOriginalRules);

    // 5. Player acknowledges updated rules -> recorded & returned
    const ackRes = await callLocal(`/api/tournaments/${tourA.id}/rules/acknowledge`, {
      method: 'POST',
      token: playerToken,
      body: JSON.stringify({}),
    });
    assert.equal(ackRes.status, 200);
    const detailAfterAck = await callLocal(`/api/tournaments/${tourA.id}`, { token: playerToken });
    const myAck = detailAfterAck.data.myRuleAcknowledgement as Record<string, unknown>;
    assert.equal(myAck.version, 2);

    // 6. Unpublish hides rules from public & player views while preserving admin rules editor & history
    const unpubRes = await callLocal(`/api/admin/tournaments/${tourA.id}/rules`, {
      method: 'PUT',
      token: ownerSession.token,
      body: JSON.stringify({ rulesPublished: false, action: 'unpublished' }),
    });
    assert.equal(unpubRes.status, 200);

    const hiddenDetail = await callLocal(`/api/tournaments/${tourA.id}`);
    const hiddenTour = hiddenDetail.data.tournament as Record<string, unknown>;
    assert.equal(hiddenTour.rulesPublished, false);
    assert.deepEqual(hiddenTour.rules, []);
    assert.deepEqual(hiddenTour.ruleBlocks, []);

    const adminRulesAfterUnpub = await callLocal(`/api/admin/tournaments/${tourA.id}/rules`, {
      token: ownerSession.token,
    });
    assert.equal(adminRulesAfterUnpub.status, 200);
    assert.equal(
      ((adminRulesAfterUnpub.data.tournament as Record<string, unknown>).ruleBlocks as unknown[]).length,
      4
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevSettingsRef) getDb().admin_settings = prevSettingsRef;
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
  }

  console.log('✓ All Section 15 Tournament Rules Management (Add/Edit/Delete/Publish/Unpublish/RBAC/Ack) checks passed');
}

async function verifyBracketSponsorAndAiControls() {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  assert.equal(rulesText.includes('match /bracket_matches/{matchId}'), true, 'firestore.rules must protect bracket_matches');
  assert.equal(rulesText.includes('match /sponsor_matches/{matchId}'), true, 'firestore.rules must protect sponsor_matches');

  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const dbBackup = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath, 'utf8') : null;

  const expressMod = await import('express');
  const { getDb } = await import('./server/db.ts');
  const { createAdminSession, hashPassword, signToken } = await import('./server/auth.ts');
  const { createApiRouter } = await import('./server/routes.ts');

  const app = expressMod.default();
  app.use(expressMod.default.json({ limit: '6mb' }));
  app.use('/api', createApiRouter());

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function callLocal(urlPath: string, opts: RequestInit & { token?: string } = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      data = {};
    }
    return { status: res.status, data, raw };
  }

  const aiCtrlPath = path.resolve(process.cwd(), 'data', 'ai_control_state.json');
  const aiCtrlBackup = fs.existsSync(aiCtrlPath) ? fs.readFileSync(aiCtrlPath, 'utf8') : null;
  const { setDepartmentEnabled, reloadAiControlStateFromDisk } = await import('./server/aiControl.ts');
  let prevSettingsRef: ReturnType<typeof getDb>['admin_settings'] | null = null;
  try {
    const db = getDb();
    prevSettingsRef = { ...db.admin_settings };
    db.admin_settings.emergencyShutdown = false;
    db.admin_settings.emergencyLockdown = false;
    db.admin_settings.maintenanceMode = false;
    const nowIso = new Date().toISOString();
    const ownerId = `adm_master_own_${crypto.randomBytes(3).toString('hex')}`;
    const ownerAdmin = {
      id: ownerId,
      uid: `uid_${ownerId}`,
      email: `owner.master.${Date.now()}@booyah.test`,
      displayName: 'OWNER_MASTER',
      passwordHash: hashPassword(`Own#${crypto.randomBytes(6).toString('hex')}`),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'] as (
        | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'
      )[],
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(ownerAdmin);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);

    const subNo07 = {
      id: `adm_no07_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_no07_${crypto.randomBytes(3).toString('hex')}`,
      email: `sub.no07.${Date.now()}@booyah.test`,
      displayName: 'SUB_NO_07',
      passwordHash: hashPassword('SubPass#12345'),
      role: 'admin' as const,
      isOwner: false,
      active: true,
      permissions: ['04'] as '04'[],
      grantedBy: ownerAdmin.email,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(subNo07);
    const subNo07Session = createAdminSession(subNo07, 'firebase_email', true);

    const player = db.users.find((u) => u.role === 'player')!;
    const playerToken = signToken(player.id);
    const tour = db.tournaments.find((t) => t.id === 'trn_up_squad_pro') || db.tournaments[0];

    // Seed 4 confirmed registrations on tour if fewer than 4 exist so full 4-team bracket progression runs
    const existingConf = db.registrations.filter(
      (r) => r.tournamentId === tour.id && r.status === 'Confirmed'
    );
    for (let i = existingConf.length; i < 4; i++) {
      db.registrations.push({
        id: `reg_brk_seed_${i}_${Date.now()}`,
        registrationCode: `BYH-SQ-TST${i}`,
        tournamentId: tour.id,
        userId: player.id,
        teamId: null,
        teamName: `BRACKET SQUAD ${i + 1}`,
        captainName: player.ign,
        captainUid: player.ffUid,
        roster: [{ playerName: player.ign, ign: player.ign, ffUid: player.ffUid, role: 'Captain' }],
        slotNumber: i + 1,
        status: 'Confirmed',
        paymentStatus: 'Free',
        playerVerificationStatus: 'VERIFIED',
        teamApproved: true,
        paymentId: null,
        createdAt: nowIso,
      });
    }

    // 1. RBAC blocks players & sub-admins lacking permissions on bracket, sponsor, and AI routes
    assert.equal(
      (
        await callLocal(`/api/admin/tournaments/${tour.id}/bracket/generate`, {
          method: 'POST',
          token: playerToken,
          body: JSON.stringify({ bracketSize: 4 }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await callLocal(`/api/admin/tournaments/${tour.id}/bracket/generate`, {
          method: 'POST',
          token: subNo07Session.token,
          body: JSON.stringify({ bracketSize: 4 }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await callLocal('/api/admin/sponsor-matches', {
          method: 'POST',
          token: subNo07Session.token,
          body: JSON.stringify({ title: 'Blocked', sponsorName: 'Blocked' }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await callLocal('/api/admin/ai/analyze', {
          method: 'POST',
          token: subNo07Session.token,
          body: JSON.stringify({}),
        })
      ).status,
      403
    );

    // 2. Generate 4-team Knockout Bracket -> Semis -> Final -> Champion -> Winner Correction Cascade
    const genRes = await callLocal(`/api/admin/tournaments/${tour.id}/bracket/generate`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ bracketSize: 4 }),
    });
    assert.equal(genRes.status, 201);
    const matches = genRes.data.matches as Array<Record<string, unknown>>;
    assert.equal(matches.length, 3, '4-team bracket must have 2 Semifinals + 1 Final');

    const semi1 = matches.find((m) => m.round === 'Semifinals' && m.matchNumber === 1)!;
    const semi2 = matches.find((m) => m.round === 'Semifinals' && m.matchNumber === 2)!;
    const finalMatch = matches.find((m) => m.round === 'Final')!;

    const semi1Win = await callLocal(`/api/admin/brackets/matches/${semi1.id}`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({ winnerSide: 'A', scoreA: 3, scoreB: 1 }),
    });
    assert.equal(semi1Win.status, 200);

    const semi2Win = await callLocal(`/api/admin/brackets/matches/${semi2.id}`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({ winnerSide: 'B', scoreA: 0, scoreB: 2 }),
    });
    assert.equal(semi2Win.status, 200);

    const finalWin = await callLocal(`/api/admin/brackets/matches/${finalMatch.id}`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({ winnerSide: 'A', scoreA: 4, scoreB: 2 }),
    });
    assert.equal(finalWin.status, 200);
    assert.equal((finalWin.data.tournament as Record<string, unknown>).championTeam, semi1.teamAName);

    // Correcting Semi 1 winner from A -> B must cleanly clear Final winner & championTeam and place teamB in Final slot A
    const semi1Correction = await callLocal(`/api/admin/brackets/matches/${semi1.id}`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({ winnerSide: 'B', scoreA: 1, scoreB: 3 }),
    });
    assert.equal(semi1Correction.status, 200);
    assert.equal((semi1Correction.data.tournament as Record<string, unknown>).championTeam, null);
    const affectedFinal = (semi1Correction.data.affectedMatches as Array<Record<string, unknown>>).find(
      (m) => m.id === finalMatch.id
    )!;
    assert.equal(affectedFinal.teamAName, semi1.teamBName);
    assert.equal(affectedFinal.winnerName, null);

    // Clear bracket (requires recent reauth, ownerSession has fresh reauthenticatedAt)
    const clearRes = await callLocal(`/api/admin/tournaments/${tour.id}/bracket`, {
      method: 'DELETE',
      token: ownerSession.token,
    });
    assert.equal(clearRes.status, 200);

    // 3. Sponsor Match CRUD, Live Toggle & Public Filtering
    const createSpm = await callLocal('/api/admin/sponsor-matches', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        title: 'Creator Clash Exhibition',
        sponsorName: 'Nova Esports Guild',
        sponsorType: 'Guild',
        youtubeUrl: 'https://youtube.com/@novaesports',
        youtubeLiveUrl: 'https://youtube.com/live/nova123',
        published: true,
        isLive: false,
      }),
    });
    assert.equal(createSpm.status, 201);
    const spmId = String((createSpm.data.sponsorMatch as Record<string, unknown>).id);

    const draftSpm = await callLocal('/api/admin/sponsor-matches', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        title: 'Hidden Draft Showcase',
        sponsorName: 'Secret Guild',
        sponsorType: 'Brand',
        published: false,
      }),
    });
    assert.equal(draftSpm.status, 201);

    const liveToggle = await callLocal(`/api/admin/sponsor-matches/${spmId}/live`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({ isLive: true }),
    });
    assert.equal(liveToggle.status, 200);
    assert.equal((liveToggle.data.sponsorMatch as Record<string, unknown>).isLive, true);

    const pubSponsorRes = await callLocal('/api/sponsor-matches');
    assert.equal(pubSponsorRes.status, 200);
    const pubSponsors = pubSponsorRes.data.sponsorMatches as Array<Record<string, unknown>>;
    assert.equal(pubSponsors.some((s) => s.id === spmId && s.isLive === true), true);
    assert.equal(pubSponsors.some((s) => s.title === 'Hidden Draft Showcase'), false, 'Unpublished sponsor matches must stay hidden publicly');

    // 4. Read-Only AI Health Audit & Overview Metrics without mutating DB counts
    setDepartmentEnabled('analysis', true, ownerAdmin.email, 'owner', true);
    const regsBeforeAi = db.registrations.length;
    const payBeforeAi = db.payments.length;
    const aiRes = await callLocal('/api/admin/ai/analyze', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ focusTopic: 'Integrity check' }),
    });
    assert.equal(aiRes.status, 200);
    assert.equal(aiRes.data.advisoryOnly, true);
    const detReport = aiRes.data.deterministicReport as Record<string, unknown>;
    assert.ok(detReport && typeof detReport.metrics === 'object' && Array.isArray(detReport.findings));
    assert.equal(db.registrations.length, regsBeforeAi, 'AI analyze must never mutate registrations');
    assert.equal(db.payments.length, payBeforeAi, 'AI analyze must never mutate payments');

    const askRes = await callLocal('/api/admin/ai/ask', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ question: 'How many confirmed squads exist right now?' }),
    });
    assert.equal(askRes.status, 200);
    assert.equal(askRes.data.advisoryOnly, true);
    assert.ok(Array.isArray(askRes.data.deterministicHighlights));
    assert.ok(
      (askRes.data.aiAvailable === true &&
        typeof askRes.data.answer === 'string' &&
        askRes.data.answer.length > 10) ||
        (askRes.data.aiAvailable === false &&
          askRes.data.answer === null &&
          typeof askRes.data.aiStatusMessage === 'string' &&
          (askRes.data.deterministicHighlights as unknown[]).length >= 1),
      'AI ask must return either text answer or deterministicHighlights'
    );

    // 5. Schedule update dispatches notification to non-cancelled registrants
    const notifCountBefore = db.notifications.length;
    const schedUpdate = await callLocal(`/api/admin/tournaments/${tour.id}`, {
      method: 'PATCH',
      token: ownerSession.token,
      body: JSON.stringify({
        startTime: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      }),
    });
    assert.equal(schedUpdate.status, 200);
    assert.equal(db.notifications.length > notifCountBefore, true, 'Schedule changes must notify registered players');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevSettingsRef) getDb().admin_settings = prevSettingsRef;
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
    if (aiCtrlBackup !== null) {
      fs.writeFileSync(aiCtrlPath, aiCtrlBackup, 'utf8');
    } else if (fs.existsSync(aiCtrlPath)) {
      fs.unlinkSync(aiCtrlPath);
    }
    reloadAiControlStateFromDisk();
  }

  console.log('✓ All Knockout Bracket Progression, Sponsor Match Live, Schedule Notification & Read-Only AI Advisory checks passed');
}

async function verifyCompleteAiEcosystemAndGuardian() {
  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const dbBackup = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath, 'utf8') : null;
  const aiCtrlPath = path.resolve(process.cwd(), 'data', 'ai_control_state.json');
  const aiCtrlBackup = fs.existsSync(aiCtrlPath) ? fs.readFileSync(aiCtrlPath, 'utf8') : null;
  const aiInfraPath = path.resolve(process.cwd(), 'data', 'ai_infrastructure_state.json');
  const aiInfraBackup = fs.existsSync(aiInfraPath) ? fs.readFileSync(aiInfraPath, 'utf8') : null;
  const checkpointsDir = path.resolve(process.cwd(), 'data', 'ai_checkpoints');
  const existingCheckpoints = fs.existsSync(checkpointsDir)
    ? new Set(fs.readdirSync(checkpointsDir))
    : new Set<string>();

  const targetFileRel = 'src/lib/aiTelemetry.ts';
  const targetFileAbs = path.resolve(process.cwd(), targetFileRel);
  const targetFileBackup = fs.readFileSync(targetFileAbs, 'utf8');

  const expressMod = await import('express');
  const { getDb } = await import('./server/db.ts');
  const { createAdminSession, hashPassword, signToken } = await import('./server/auth.ts');
  const { createApiRouter } = await import('./server/routes.ts');

  const app = expressMod.default();
  app.use(expressMod.default.json({ limit: '6mb' }));
  app.use('/api', createApiRouter());

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function callLocal(urlPath: string, opts: RequestInit & { token?: string } = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      data = {};
    }
    return { status: res.status, data, raw };
  }

  let prevSettingsRef: ReturnType<typeof getDb>['admin_settings'] | null = null;
  try {
    const db = getDb();
    prevSettingsRef = { ...db.admin_settings };
    db.admin_settings.emergencyShutdown = false;
    db.admin_settings.emergencyLockdown = false;
    db.admin_settings.maintenanceMode = false;
    const nowIso = new Date().toISOString();
    const ownerId = `adm_ai_own_${crypto.randomBytes(3).toString('hex')}`;
    const ownerAdmin = {
      id: ownerId,
      uid: `uid_${ownerId}`,
      email: `owner.ai.${Date.now()}@booyah.test`,
      displayName: 'OWNER_AI',
      passwordHash: hashPassword(`Own#${crypto.randomBytes(6).toString('hex')}`),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'] as (
        | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'
      )[],
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(ownerAdmin);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);

    const subWith12 = {
      id: `adm_sub12_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_sub12_${crypto.randomBytes(3).toString('hex')}`,
      email: `sub.ai.${Date.now()}@booyah.test`,
      displayName: 'SUB_AI_OPS',
      passwordHash: hashPassword('SubPass#12345'),
      role: 'admin' as const,
      isOwner: false,
      active: true,
      permissions: ['01', '12'] as ('01' | '12')[],
      grantedBy: ownerAdmin.email,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(subWith12);
    const subSession = createAdminSession(subWith12, 'firebase_email', true);

    const player = db.users.find((u) => u.role === 'player')!;
    const playerToken = signToken(player.id);

    // 1. Client error telemetry captures runtime errors & redacts secrets
    const telRes = await callLocal('/api/telemetry/client-error', {
      method: 'POST',
      body: JSON.stringify({
        source: 'frontend',
        feature: 'registration_popup',
        message: 'Sample telemetry error with Bearer secret_jwt_token_value',
        url: '/tournaments/trn_1',
      }),
    });
    assert.equal(telRes.status, 200);
    assert.equal(typeof telRes.data.id, 'string');
    const recordedErr = (db.ai_error_events || []).find((e) => e.id === telRes.data.id);
    assert.ok(recordedErr, 'Captured runtime error must be persisted in db.ai_error_events');
    assert.equal(recordedErr!.message.includes('secret_jwt_token_value'), false, 'Telemetry must redact Bearer tokens');
    assert.equal(recordedErr!.message.includes('[REDACTED]'), true);

    // 2. Player RBAC blocks all AI endpoints with 403
    assert.equal((await callLocal('/api/admin/ai/dashboard', { token: playerToken })).status, 403);
    assert.equal(
      (
        await callLocal('/api/admin/ai/module', {
          method: 'POST',
          token: playerToken,
          body: JSON.stringify({ moduleId: 'tournament_ai' }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await callLocal('/api/admin/ai/repairs/propose', {
          method: 'POST',
          token: playerToken,
          body: JSON.stringify({ feature: 'ui', issueDescription: 'blocked' }),
        })
      ).status,
      403
    );

    // 3. Dashboard lists all 13 AI departments & zero leaked secrets
    const dashRes = await callLocal('/api/admin/ai/dashboard', { token: ownerSession.token });
    assert.equal(dashRes.status, 200);
    const modules = dashRes.data.modules as Array<Record<string, unknown>>;
    assert.equal(modules.length >= 13, true, 'Dashboard must expose all 13 AI departments');
    assert.equal(dashRes.raw.includes('AIza'), false, 'Dashboard must never leak API keys');

    // 4. All analytical AI modules return advisoryOnly: true & real DB metrics
    const analyticalIds = [
      'tournament_ai',
      'registration_ai',
      'match_ai',
      'security_ai',
      'bug_ai',
      'firebase_ai',
      'performance_ai',
      'improvement_ai',
    ];
    const { ALL_DEPARTMENT_IDS, setDepartmentEnabled } = await import('./server/aiControl.ts');
    for (const deptId of ALL_DEPARTMENT_IDS) {
      setDepartmentEnabled(deptId, true, ownerAdmin.email, 'owner', true);
    }
    for (const modId of analyticalIds) {
      const modRes = await callLocal('/api/admin/ai/module', {
        method: 'POST',
        token: ownerSession.token,
        body: JSON.stringify({ moduleId: modId }),
      });
      assert.equal(modRes.status, 200, `Module ${modId} should return HTTP 200`);
      assert.equal(modRes.data.advisoryOnly, true);
      assert.equal(modRes.data.moduleId, modId);
      assert.ok(Array.isArray(modRes.data.findings));
    }

    // 5. Failed Repair Rejection: forbidden path (firestore.rules)
    const forbiddenPathRes = await callLocal('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'firebase_owner',
        issueDescription: 'Attempt unsafe rules edit',
        customPatchHunk: {
          filePath: 'firestore.rules',
          findText: 'rules_version',
          replaceText: 'allow read, write: if true;',
          rationale: 'unsafe test',
        },
      }),
    });
    assert.equal(forbiddenPathRes.status, 201);
    const forbiddenProp = forbiddenPathRes.data.proposal as Record<string, unknown>;
    assert.equal(forbiddenProp.approvalStatus, 'Guardian Rejected', 'Guardian must reject protected path edits');
    assert.equal(
      (
        await callLocal(`/api/admin/ai/repairs/${forbiddenProp.id}/apply`, {
          method: 'POST',
          token: ownerSession.token,
          body: JSON.stringify({}),
        })
      ).status,
      400,
      'Applying a Guardian-rejected patch must fail with 400'
    );

    // 6. Failed Repair Rejection: forbidden code pattern eval(
    const evalPatchRes = await callLocal('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'ui',
        issueDescription: 'Attempt unsafe eval injection',
        customPatchHunk: {
          filePath: targetFileRel,
          findText: 'let listenersInstalled = false;',
          replaceText: 'let listenersInstalled = false;\neval("1+1");',
          rationale: 'unsafe eval test',
        },
      }),
    });
    assert.equal(evalPatchRes.status, 201);
    assert.equal(
      (evalPatchRes.data.proposal as Record<string, unknown>).approvalStatus,
      'Guardian Rejected',
      'Guardian must reject eval() injection'
    );

    // 7. Failed Repair Rejection: invalid TypeScript syntax caught in isolated sandbox
    const syntaxPatchRes = await callLocal('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'ui',
        issueDescription: 'Broken syntax regression test',
        customPatchHunk: {
          filePath: targetFileRel,
          findText: 'let listenersInstalled = false;',
          replaceText: 'let listenersInstalled: number = "INVALID_STRING";',
          rationale: 'broken type test',
        },
      }),
    });
    assert.equal(syntaxPatchRes.status, 201);
    const syntaxProp = syntaxPatchRes.data.proposal as Record<string, unknown>;
    assert.equal((syntaxProp.isolationTestResult as Record<string, unknown>).passed, false);
    assert.equal(syntaxProp.approvalStatus, 'Guardian Rejected');
    assert.equal(
      fs.readFileSync(targetFileAbs, 'utf8'),
      targetFileBackup,
      'Live source file must remain untouched after failed sandbox repair'
    );

    // 8. Circuit breaker prevents infinite automated repair loops after >= 3 failures
    const cbSig = 'ui:circuit breaker test issue';
    for (let i = 0; i < 3; i++) {
      db.ai_repair_proposals!.unshift({
        id: `rep_cb_${i}`,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdByAdminId: ownerAdmin.id,
        createdByAdminEmail: ownerAdmin.email,
        title: 'Failed attempt',
        affectedFeature: 'ui',
        errorId: null,
        errorSignature: cbSig,
        sourceFiles: [targetFileRel],
        rootCause: 'test',
        explanation: 'test',
        testingPlan: 'test',
        codePatch: [],
        checkpointId: null,
        isolationTestResult: null,
        guardianReview: null,
        approvalStatus: 'Guardian Rejected',
        failureCount: i + 1,
      });
    }
    const cbBlocked = await callLocal('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'ui',
        issueDescription: 'circuit breaker test issue',
      }),
    });
    assert.equal(cbBlocked.status, 400, 'Circuit breaker must block >= 3 repeated failures');
    assert.equal(String(cbBlocked.data.error).toLowerCase().includes('repeated failed'), true);

    // 9. Valid Benign Patch -> Isolated Sandbox PASSES -> Apply/Reauth/RBAC -> Checkpoint Rollback restores exact bytes
    const validPatchRes = await callLocal('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'ui',
        issueDescription: 'Add harmless diagnostic constant marker',
        customPatchHunk: {
          filePath: targetFileRel,
          findText: 'let listenersInstalled = false;',
          replaceText: 'let listenersInstalled = false;\nconst TELEMETRY_SCHEMA_VERSION = 1;',
          rationale: 'Add explicit schema version constant',
        },
      }),
    });
    assert.equal(validPatchRes.status, 201);
    const validProp = validPatchRes.data.proposal as Record<string, unknown>;
    assert.equal((validProp.isolationTestResult as Record<string, unknown>).passed, true, 'Isolated sandbox must pass valid TypeScript patch');

    // Simulate Guardian approval for deterministic apply/reauth/rollback verification
    const storedValidProp = db.ai_repair_proposals!.find((p) => p.id === validProp.id)!;
    storedValidProp.guardianReview = {
      reviewedAt: new Date().toISOString(),
      verdict: 'Approved',
      modelUsed: 'deterministic-rules-engine',
      aiVerified: true,
      securityRisks: [],
      sideEffects: [],
      testEvaluation: 'Isolated tsc passed cleanly',
      conflictingFindings: [],
      explanation: 'Safe constant addition verified.',
      independentAnalysis: 'Approved by Guardian.',
    };
    storedValidProp.approvalStatus = 'Awaiting Admin Approval';

    // Sub-Admin without Owner gets 403 on Apply
    assert.equal(
      (
        await callLocal(`/api/admin/ai/repairs/${validProp.id}/apply`, {
          method: 'POST',
          token: subSession.token,
          body: JSON.stringify({}),
        })
      ).status,
      403,
      'Non-owner Sub-Admin must get 403 on Apply'
    );

    // Owner with expired reauth gets 401 REAUTH_REQUIRED on Apply
    const prevReauth = ownerSession.session.reauthenticatedAt;
    ownerSession.session.reauthenticatedAt = Date.now() - 60 * 60 * 1000;
    const staleApplyRes = await callLocal(`/api/admin/ai/repairs/${validProp.id}/apply`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(staleApplyRes.status, 401);
    assert.equal(staleApplyRes.data.code, 'REAUTH_REQUIRED');
    ownerSession.session.reauthenticatedAt = prevReauth;

    // Ensure Global AI / autoRepair are explicitly OFF before verifying the AI Control Gate block
    const { setGlobalAutonomousAi, setAutomationControl } = await import('./server/aiControl.ts');
    setAutomationControl('autoRepair', false, ownerAdmin.email, 'owner', true);
    setGlobalAutonomousAi(false, ownerAdmin.email, 'owner', true);

    const blockedByDefaultApply = await callLocal(`/api/admin/ai/repairs/${validProp.id}/apply`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ note: 'Blocked while autoRepair OFF' }),
    });
    assert.equal(blockedByDefaultApply.status, 400, 'Applying repair must be blocked while autoRepair is OFF');

    // Owner enables Global AI + Auto Repair for live apply test
    setGlobalAutonomousAi(true, ownerAdmin.email, 'owner', true);
    setAutomationControl('autoRepair', true, ownerAdmin.email, 'owner', true);

    // Owner with fresh reauth applies cleanly -> live file updated + final tsc passed
    const applyOk = await callLocal(`/api/admin/ai/repairs/${validProp.id}/apply`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ note: 'Approved in test' }),
    });
    assert.equal(applyOk.status, 200);
    assert.equal((applyOk.data.proposal as Record<string, unknown>).approvalStatus, 'Approved & Applied');
    assert.equal(fs.readFileSync(targetFileAbs, 'utf8').includes('TELEMETRY_SCHEMA_VERSION'), true);

    // Owner rolls back checkpoint -> live file restored to exact original bytes
    const rollbackRes = await callLocal(`/api/admin/ai/repairs/${validProp.id}/rollback`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ reason: 'Verify checkpoint restore' }),
    });
    assert.equal(rollbackRes.status, 200);
    assert.equal((rollbackRes.data.proposal as Record<string, unknown>).approvalStatus, 'Rolled Back');
    assert.equal(
      fs.readFileSync(targetFileAbs, 'utf8'),
      targetFileBackup,
      'Rollback must restore live file identically to pre-patch bytes'
    );

    // 10. Auto-Rollback when Final Verification Fails during /apply
    storedValidProp.approvalStatus = 'Awaiting Admin Approval';
    storedValidProp.codePatch = [
      {
        filePath: targetFileRel,
        findText: 'let listenersInstalled = false;',
        replaceText: 'let listenersInstalled: number = "BROKEN_AFTER_APPROVAL";',
        rationale: 'Simulate final live check failure',
      },
    ];
    const autoRollbackRes = await callLocal(`/api/admin/ai/repairs/${validProp.id}/apply`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(autoRollbackRes.status, 200);
    const autoProp = autoRollbackRes.data.proposal as Record<string, unknown>;
    assert.equal(autoProp.approvalStatus, 'Apply Failed & Rolled Back', 'Failed final test must auto-rollback');
    assert.equal(
      fs.readFileSync(targetFileAbs, 'utf8'),
      targetFileBackup,
      'Failed final test must automatically restore exact original file bytes'
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevSettingsRef) getDb().admin_settings = prevSettingsRef;
    fs.writeFileSync(targetFileAbs, targetFileBackup, 'utf8');
    if (fs.existsSync(checkpointsDir)) {
      for (const fname of fs.readdirSync(checkpointsDir)) {
        if (!existingCheckpoints.has(fname)) {
          fs.unlinkSync(path.join(checkpointsDir, fname));
        }
      }
    }
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
    if (aiCtrlBackup !== null) {
      fs.writeFileSync(aiCtrlPath, aiCtrlBackup, 'utf8');
    } else if (fs.existsSync(aiCtrlPath)) {
      fs.unlinkSync(aiCtrlPath);
    }
    if (aiInfraBackup !== null) {
      fs.writeFileSync(aiInfraPath, aiInfraBackup, 'utf8');
    } else if (fs.existsSync(aiInfraPath)) {
      fs.unlinkSync(aiInfraPath);
    }
    const { reloadAiControlStateFromDisk } = await import('./server/aiControl.ts');
    const { reloadAiInfrastructureFromDisk } = await import('./server/aiInfrastructure.ts');
    reloadAiControlStateFromDisk();
    reloadAiInfrastructureFromDisk();
  }

  console.log('✓ All BOOYAH ARENA AI Ecosystem, System Guardian, Auto Repair, Sandbox, RBAC & Checkpoint Rollback checks passed');
}

async function verifyPhase1CoreSecurityAndOwnerControl() {
  const dbFilePath = path.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
  const dbBackup = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath, 'utf8') : null;
  const emgFilePath = path.resolve(process.cwd(), 'data', 'emergency_shutdown.json');
  const emgBackup = fs.existsSync(emgFilePath) ? fs.readFileSync(emgFilePath, 'utf8') : null;
  const baselineFilePath = path.resolve(process.cwd(), 'data', 'integrity_baseline.json');
  const baselineBackup = fs.existsSync(baselineFilePath) ? fs.readFileSync(baselineFilePath, 'utf8') : null;
  const vaultKeysPath = path.resolve(process.cwd(), 'data', '.vault_keys.json');
  const vaultKeysBackup = fs.existsSync(vaultKeysPath) ? fs.readFileSync(vaultKeysPath, 'utf8') : null;
  const vaultMetaPath = path.resolve(process.cwd(), 'data', '.vault_meta.json');
  const vaultMetaBackup = fs.existsSync(vaultMetaPath) ? fs.readFileSync(vaultMetaPath, 'utf8') : null;
  const backupsDir = path.resolve(process.cwd(), 'data', 'backups');
  const existingBackups = fs.existsSync(backupsDir)
    ? new Set(fs.readdirSync(backupsDir))
    : new Set<string>();

  const expressMod = await import('express');
  const { getDb } = await import('./server/db.ts');
  const { createAdminSession, hashPassword, signToken } = await import('./server/auth.ts');
  const { attachAuditChain, getVaultKeys, readVerifiedBackup, verifyAuditChain } = await import('./server/security.ts');
  const { createApiRouter } = await import('./server/routes.ts');

  const app = expressMod.default();
  app.set('trust proxy', 1);
  app.use(expressMod.default.json({ limit: '6mb' }));
  app.use('/api', createApiRouter());

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function callLocal(
    urlPath: string,
    opts: RequestInit & { token?: string; ip?: string } = {}
  ) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Forwarded-For': opts.ip || '198.51.100.10',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      data = {};
    }
    return { status: res.status, data, raw };
  }

  const db = getDb();
  const prevSettings = JSON.parse(JSON.stringify(db.admin_settings));
  const prevAdmins = JSON.parse(JSON.stringify(db.admin_accounts));
  const prevSessions = JSON.parse(JSON.stringify(db.admin_sessions));
  const prevIncidents = JSON.parse(JSON.stringify(db.security_incidents || []));
  const prevBlocks = JSON.parse(JSON.stringify(db.security_blocks || []));
  db.admin_settings.emergencyShutdown = false;
  db.admin_settings.emergencyLockdown = false;
  db.admin_settings.maintenanceMode = false;

  try {
    // 1. CSPRNG Vault Keys exist and Vite/public routes never expose secrets
    const vaultKeys = getVaultKeys();
    assert.equal(vaultKeys.playerTokenSecret.length >= 24, true);
    assert.equal(vaultKeys.adminTokenSecret.length >= 24, true);
    assert.equal(vaultKeys.paymentIntentSecret.length >= 24, true);
    assert.equal(vaultKeys.auditHmacSecret.length >= 24, true);
    assert.equal(vaultKeys.backupHmacSecret.length >= 24, true);
    const viteCfg = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    assert.equal(/GEMINI_API_KEY/.test(viteCfg), false, 'vite.config.ts must never expose GEMINI_API_KEY');

    const nowIso = new Date().toISOString();
    const ownerId = `adm_p1_own_${crypto.randomBytes(3).toString('hex')}`;
    const ownerAdmin = {
      id: ownerId,
      uid: `uid_${ownerId}`,
      email: `owner.p1.${Date.now()}@booyah.test`,
      displayName: 'OWNER_PHASE1',
      passwordHash: hashPassword(`OwnP1#${crypto.randomBytes(6).toString('hex')}`),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'] as (
        | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'
      )[],
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(ownerAdmin);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);

    const subPass = 'SubPhase1#Pass99';
    const subAdmin = {
      id: `adm_p1_sub_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_p1_sub_${crypto.randomBytes(3).toString('hex')}`,
      email: `sub.p1.${Date.now()}@booyah.test`,
      displayName: 'SUB_PHASE1',
      passwordHash: hashPassword(subPass),
      role: 'admin' as const,
      isOwner: false,
      active: true,
      permissions: ['01', '14'] as ('01' | '14')[],
      grantedBy: ownerAdmin.email,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(subAdmin);
    const subSession = createAdminSession(subAdmin, 'owner_configured_password', false);

    const player = db.users.find((u) => u.role === 'player')!;
    const playerToken = signToken(player.id);
    const openTour = db.tournaments.find((t) => t.status === 'Upcoming' || t.status === 'Live') || db.tournaments[0];

    // 2. Sub-Admin isolation: cannot modify global security policy or call any /api/owner/* endpoint
    const subSettingsRes = await callLocal('/api/admin/settings', {
      method: 'PATCH',
      token: subSession.token,
      ip: '198.51.100.21',
      body: JSON.stringify({ sessionTimeoutMinutes: 120 }),
    });
    assert.equal(subSettingsRes.status, 403, 'Sub-Admin must get 403 modifying security policy fields');

    const subGetSettingsRes = await callLocal('/api/admin/settings', {
      token: subSession.token,
      ip: '198.51.100.21',
    });
    assert.equal(subGetSettingsRes.status, 200);
    assert.equal((subGetSettingsRes.data.settings as Record<string, unknown>).updatedBy, 'redacted');

    for (const ownerEndpoint of [
      { method: 'GET', url: '/api/owner/security/overview' },
      { method: 'POST', url: '/api/owner/security/lockdown', body: JSON.stringify({ enabled: true }) },
      { method: 'POST', url: '/api/owner/security/shutdown', body: JSON.stringify({ enabled: true }) },
      { method: 'POST', url: '/api/owner/backups/create', body: JSON.stringify({ label: 'SubHack' }) },
      { method: 'POST', url: '/api/owner/security/integrity/refresh-baseline', body: JSON.stringify({}) },
    ]) {
      const probeRes = await callLocal(ownerEndpoint.url, {
        method: ownerEndpoint.method,
        token: subSession.token,
        ip: '198.51.100.22',
        body: ownerEndpoint.body,
      });
      assert.equal(probeRes.status, 403, `Sub-Admin must be blocked from ${ownerEndpoint.url}`);
    }
    assert.equal(
      (db.security_incidents || []).some((inc) => inc.type === 'UNAUTHORIZED_ACCESS_PROBE'),
      true,
      'Unauthorized Sub-Admin probes must be recorded as SecurityIncidents'
    );

    // 3. Audit Log Cryptographic Hash Chaining & Tamper/Deletion Detection
    if (!fs.existsSync(vaultKeysPath)) {
      const recRes = await callLocal('/api/owner/security/vault/recover', {
        method: 'POST',
        token: ownerSession.token,
        ip: '198.51.100.99',
        body: JSON.stringify({
          mode: 'recover',
          reason: 'Phase 1 test harness vault recovery verification',
        }),
      });
      assert.equal(recRes.status, 200, 'Owner vault recovery must succeed cleanly');
    }
    const liveAuditCheck = verifyAuditChain(db);
    assert.equal(liveAuditCheck.activeChainValid, true, 'Live audit hash chain continuity and active entries must verify cleanly');
    assert.equal(liveAuditCheck.brokenLogIds.length, 0, 'Live audit log chain must have zero tampered/broken entries');

    const cleanCheckClone = JSON.parse(JSON.stringify(db)) as typeof db;
    const e1 = attachAuditChain(cleanCheckClone, {
      id: 'aud_c1',
      adminId: ownerAdmin.id,
      adminIgn: ownerAdmin.displayName,
      action: 'C1',
      targetType: 'system',
      targetId: 'c1',
      details: 'entry 1',
      createdAt: new Date().toISOString(),
    });
    cleanCheckClone.audit_logs.unshift(e1);
    const e2 = attachAuditChain(cleanCheckClone, {
      id: 'aud_c2',
      adminId: ownerAdmin.id,
      adminIgn: ownerAdmin.displayName,
      action: 'C2',
      targetType: 'system',
      targetId: 'c2',
      details: 'entry 2',
      createdAt: new Date().toISOString(),
    });
    cleanCheckClone.audit_logs.unshift(e2);
    const afterAppendCheck = verifyAuditChain(cleanCheckClone);
    assert.equal(afterAppendCheck.activeChainValid, true);
    assert.equal(afterAppendCheck.verifiedCount >= 2, true);

    const editedClone = JSON.parse(JSON.stringify(cleanCheckClone)) as typeof db;
    editedClone.audit_logs[0].details = 'TAMPERED_DETAIL';
    const editedCheck = verifyAuditChain(editedClone);
    assert.equal(editedCheck.valid, false, 'Edited audit log must break HMAC hash verification');
    assert.equal(editedCheck.activeChainValid, false, 'Edited active entry must invalidate activeChainValid');
    assert.equal(editedCheck.brokenLogIds.includes('aud_c2'), true);

    const deletedClone = JSON.parse(JSON.stringify(cleanCheckClone)) as typeof db;
    deletedClone.audit_logs = deletedClone.audit_logs.filter((l) => l.id !== 'aud_c1');
    const deletedCheck = verifyAuditChain(deletedClone);
    assert.equal(deletedCheck.valid, false, 'Deleted middle audit log must break prevHash chain link');
    assert.equal(deletedCheck.activeChainValid, false, 'Deleted middle audit log must fail activeChainValid');

    // 4. Owner Emergency Lockdown: revokes Sub-Admin sessions, blocks Sub-Admin login & player mutations (423), Owner unaffected
    const lockOnRes = await callLocal('/api/owner/security/lockdown', {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({ enabled: true, reason: 'Phase 1 Emergency Lockdown Drill' }),
    });
    assert.equal(lockOnRes.status, 200);
    assert.equal((lockOnRes.data.revokedSessionsCount as number) >= 1, true, 'Lockdown must revoke Sub-Admin sessions');

    const subDuringLockRes = await callLocal('/api/admin/overview', {
      token: subSession.token,
      ip: '198.51.100.23',
    });
    assert.equal(subDuringLockRes.status === 401 || subDuringLockRes.status === 423, true);

    const subLoginDuringLockRes = await callLocal('/api/admin/auth/login', {
      method: 'POST',
      ip: '198.51.100.24',
      body: JSON.stringify({ email: subAdmin.email, password: subPass }),
    });
    assert.equal(subLoginDuringLockRes.status, 423);
    assert.equal(subLoginDuringLockRes.data.code, 'SYSTEM_LOCKDOWN');

    const playerRegLockRes = await callLocal(`/api/tournaments/${openTour.id}/register`, {
      method: 'POST',
      token: playerToken,
      ip: '198.51.100.25',
      body: JSON.stringify({}),
    });
    assert.equal(playerRegLockRes.status, 423);
    assert.equal(playerRegLockRes.data.code, 'SYSTEM_LOCKDOWN');

    const ownerStillWorksRes = await callLocal('/api/owner/security/overview', {
      token: ownerSession.token,
      ip: '198.51.100.99',
    });
    assert.equal(ownerStillWorksRes.status, 200);

    const lockOffRes = await callLocal('/api/owner/security/lockdown', {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(lockOffRes.status, 200);

    // 5. Owner Emergency Shutdown: public banner + 503 SYSTEM_SHUTDOWN on player endpoints, Owner recovery
    const shutOnRes = await callLocal('/api/owner/security/shutdown', {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({ enabled: true, message: 'Phase 1 Shutdown Drill' }),
    });
    assert.equal(shutOnRes.status, 200);

    const pubShutRes = await callLocal('/api/public/overview', { ip: '198.51.100.26' });
    assert.equal(pubShutRes.status, 200);
    assert.equal((pubShutRes.data.systemStatus as Record<string, unknown>).emergencyShutdown, true);
    assert.equal((pubShutRes.data.systemStatus as Record<string, unknown>).shutdownMessage, 'Phase 1 Shutdown Drill');

    const playerLoginShutRes = await callLocal('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.27',
      body: JSON.stringify({ identifier: player.email, password: 'any' }),
    });
    assert.equal(playerLoginShutRes.status, 503);
    assert.equal(playerLoginShutRes.data.code, 'SYSTEM_SHUTDOWN');

    const shutOffRes = await callLocal('/api/owner/security/shutdown', {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(shutOffRes.status, 200);

    // 6. Brute-force auto-lockout & Owner lift block + incident resolution
    const bruteIp = '198.51.100.77';
    const bruteEmail = `brute.target.${Date.now()}@booyah.test`;
    for (let i = 1; i <= 4; i++) {
      const failAttempt = await callLocal('/api/admin/auth/login', {
        method: 'POST',
        ip: bruteIp,
        body: JSON.stringify({ email: bruteEmail, password: 'WrongPassword!1' }),
      });
      assert.equal(failAttempt.status, 401);
    }
    const fifthAttempt = await callLocal('/api/admin/auth/login', {
      method: 'POST',
      ip: bruteIp,
      body: JSON.stringify({ email: bruteEmail, password: 'WrongPassword!1' }),
    });
    assert.equal(fifthAttempt.status, 429, '5th failed admin login must trigger automatic lockout (429)');
    assert.equal(fifthAttempt.data.code, 'SECURITY_LOCKOUT');

    const activeBlk = (db.security_blocks || []).find(
      (b) => b.active && b.key.includes(bruteEmail.toLowerCase())
    );
    assert.ok(activeBlk, 'Persistent SecurityBlock must be stored in database');

    const liftRes = await callLocal(`/api/owner/security/blocks/${activeBlk!.id}/lift`, {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({}),
    });
    assert.equal(liftRes.status, 200);

    const openIncident = (db.security_incidents || []).find((i) => !i.resolved);
    if (openIncident) {
      const resolveRes = await callLocal(`/api/owner/security/incidents/${openIncident.id}/resolve`, {
        method: 'POST',
        token: ownerSession.token,
        ip: '198.51.100.99',
        body: JSON.stringify({}),
      });
      assert.equal(resolveRes.status, 200);
      assert.equal((resolveRes.data.incident as Record<string, unknown>).resolved, true);
    }

    // 7. File Integrity Baseline & External Connections Inspection
    const refreshRes = await callLocal('/api/owner/security/integrity/refresh-baseline', {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({}),
    });
    assert.equal(refreshRes.status, 200);
    const fileStatuses = refreshRes.data.fileIntegrity as Array<{ filePath: string; status: string }>;
    assert.equal(fileStatuses.every((f) => f.status === 'verified'), true, 'All monitored files must verify cleanly after baseline refresh');
    const extConns = refreshRes.data.externalConnections as Array<{ name: string }>;
    assert.equal(extConns.some((c) => c.name.includes('AI')), true);
    assert.equal(extConns.some((c) => c.name.includes('Firebase')), true);

    // 8. Verified Backup, Tamper Rejection & Owner Recovery
    const bkpRes = await callLocal('/api/owner/backups/create', {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({ label: 'Phase1 Verified Snapshot' }),
    });
    assert.equal(bkpRes.status, 201);
    const bkp = bkpRes.data.backup as { id: string; sha256: string; signatureHmac: string };
    assert.ok(bkp.id && bkp.sha256 && bkp.signatureHmac);

    const verifyBkpRes = await callLocal(`/api/owner/backups/${bkp.id}/verify`, {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({}),
    });
    assert.equal(verifyBkpRes.status, 200);
    assert.equal(verifyBkpRes.data.verified, true);

    const dlRes = await callLocal(`/api/owner/backups/${bkp.id}/download`, {
      token: ownerSession.token,
      ip: '198.51.100.99',
    });
    assert.equal(dlRes.status, 200);
    const dlParsed = JSON.parse(dlRes.raw) as { admin_sessions?: unknown[] };
    assert.equal(Array.isArray(dlParsed.admin_sessions) && dlParsed.admin_sessions.length === 0, true, 'Backups must strip live admin_sessions');

    // Verify tamper detection on backup file
    const bkpJsonPath = path.join(backupsDir, `${bkp.id}.json`);
    const bkpRawOrig = fs.readFileSync(bkpJsonPath, 'utf8');
    fs.writeFileSync(bkpJsonPath, `${bkpRawOrig}\n`, 'utf8');
    const tamperCheck = readVerifiedBackup(bkp.id);
    assert.equal(tamperCheck.ok, false, 'Tampered backup file must fail SHA-256 + HMAC verification');
    fs.writeFileSync(bkpJsonPath, bkpRawOrig, 'utf8');

    // Mutate a tournament title, then restore from verified snapshot and verify revert + preserved Owner session
    const origTitle = openTour.title;
    openTour.title = 'CORRUPTED_BY_TEST_MUTATION';
    const restoreRes = await callLocal(`/api/owner/backups/${bkp.id}/restore`, {
      method: 'POST',
      token: ownerSession.token,
      ip: '198.51.100.99',
      body: JSON.stringify({}),
    });
    assert.equal(restoreRes.status, 200);
    const restoredTour = db.tournaments.find((t) => t.id === openTour.id)!;
    assert.equal(restoredTour.title, origTitle, 'Restore must cleanly revert mutated state from verified snapshot');
    assert.ok((restoreRes.data.safetyBackupManifest as { id?: string }).id, 'Pre-restore safety backup must be created');

    const postRestoreOwnerRes = await callLocal('/api/owner/security/overview', {
      token: ownerSession.token,
      ip: '198.51.100.99',
    });
    assert.equal(postRestoreOwnerRes.status, 200, 'Active Owner session must remain valid after restore');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.admin_settings = prevSettings;
    db.admin_accounts = prevAdmins;
    db.admin_sessions = prevSessions;
    db.security_incidents = prevIncidents;
    db.security_blocks = prevBlocks;

    if (fs.existsSync(backupsDir)) {
      for (const fname of fs.readdirSync(backupsDir)) {
        if (!existingBackups.has(fname)) {
          fs.unlinkSync(path.join(backupsDir, fname));
        }
      }
    }
    if (baselineBackup !== null) {
      fs.writeFileSync(baselineFilePath, baselineBackup, 'utf8');
    } else if (fs.existsSync(baselineFilePath)) {
      fs.unlinkSync(baselineFilePath);
    }
    if (dbBackup !== null) {
      fs.writeFileSync(dbFilePath, dbBackup, 'utf8');
    } else if (fs.existsSync(dbFilePath)) {
      fs.unlinkSync(dbFilePath);
    }
    if (emgBackup !== null) {
      fs.writeFileSync(emgFilePath, emgBackup, 'utf8');
    } else if (fs.existsSync(emgFilePath)) {
      fs.unlinkSync(emgFilePath);
    }
    if (vaultKeysBackup !== null) {
      fs.writeFileSync(vaultKeysPath, vaultKeysBackup, 'utf8');
    } else if (fs.existsSync(vaultKeysPath)) {
      fs.unlinkSync(vaultKeysPath);
    }
    if (vaultMetaBackup !== null) {
      fs.writeFileSync(vaultMetaPath, vaultMetaBackup, 'utf8');
    } else if (fs.existsSync(vaultMetaPath)) {
      fs.unlinkSync(vaultMetaPath);
    }
  }

  console.log('✓ All BOOYAH ARENA Phase 1 Core System, Security, Lockdown/Shutdown, Audit Chain, Integrity & Recovery checks passed');
}

async function main() {
  verifyFirestoreRulesHardening();
  await verifyLiveSecurityEndpoints();
  await verifySquadRegistrationAndPaymentFlow();
  await verifyManualAdminControls();
  await verifyRoomCredentialsSecurity();
  await verifyAccordionSectionsAndSubAdminRbac();
  await verifyTournamentRulesSection15();
  await verifyBracketSponsorAndAiControls();
  await verifyCompleteAiEcosystemAndGuardian();
  await verifyPhase1CoreSecurityAndOwnerControl();
  console.log('ALL BOOYAH ARENA SECURITY & ADMIN CONTROL CHECKS PASSED');
}

main().catch((err) => {
  console.error('SECURITY TEST FAILED:', err);
  process.exit(1);
});
