/**
 * BOOYAH ARENA — Part 2 Verification Suite:
 * Google AdSense Owner-Gated Management, Multi-Game Architecture & Ledger Isolation,
 * Player Multi-Game UIDs, and Project Health & Integrity Center
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function pass(msg: string) {
  console.log(`  [PASS] ${msg}`);
}

async function runPart2FeatureSuite() {
  const dataDir = path.resolve(process.cwd(), 'data');
  const dbPath = path.join(dataDir, 'booyah_arena_db.json');
  const vaultKeysPath = path.join(dataDir, '.vault_keys.json');
  const vaultMetaPath = path.join(dataDir, '.vault_meta.json');
  const dbSnapshot = fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf8') : null;
  const vaultKeysSnapshot = fs.existsSync(vaultKeysPath) ? fs.readFileSync(vaultKeysPath, 'utf8') : null;
  const vaultMetaSnapshot = fs.existsSync(vaultMetaPath) ? fs.readFileSync(vaultMetaPath, 'utf8') : null;

  const expressMod = await import('express');
  const { createApiRouter } = await import('./server/routes.ts');
  const { createAdminSession, hashPassword, signToken } = await import('./server/auth.ts');
  const { getDb, reloadDbFromDisk, saveDb } = await import('./server/db.ts');

  const app = expressMod.default();
  app.set('trust proxy', 1);
  app.use(expressMod.default.json({ limit: '6mb' }));
  app.use('/api', createApiRouter());

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function callApi(urlPath: string, opts: RequestInit & { token?: string } = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return { status: res.status, json };
  }

  try {
    console.log('\n=== Part 2 Feature Verification (AdSense, Multi-Game, Health Center) ===\n');
    const db = getDb();
    const owner = db.admin_accounts.find((a) => a.isOwner && a.active);
    assert(owner, 'Active Project Owner must exist');

    // Create a temporary sub-admin for negative RBAC tests
    const subAdminId = `sub_test_${Date.now()}`;
    db.admin_accounts.push({
      id: subAdminId,
      uid: `uid_${subAdminId}`,
      email: `sub_${Date.now()}@booyah.test`,
      displayName: 'Test SubAdmin',
      role: 'admin',
      isOwner: false,
      active: true,
      passwordHash: hashPassword('SubAdmin#Pass99'),
      permissions: ['01', '03', '12'],
      grantedBy: owner.email,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const subAccount = db.admin_accounts.find((a) => a.id === subAdminId)!;
    saveDb(db);
    const subSession = createAdminSession(subAccount, 'firebase_email', true);

    // Owner session without fresh reauth first, then with fresh reauth
    const staleOwnerSess = createAdminSession(owner, 'firebase_owner_google', true);
    staleOwnerSess.session.reauthenticatedAt = Date.now() - 60 * 60 * 1000;
    const freshOwnerSess = createAdminSession(owner, 'firebase_owner_google', true);
    saveDb(getDb());

    // 1. Multi-game listing & financial ledger isolation
    const gamesRes = await callApi('/api/games');
    assert.equal(gamesRes.status, 200);
    const games = gamesRes.json.games as Array<{
      id: string;
      status: string;
      financialIsolationKey: string;
    }>;
    assert.equal(games.length, 3, 'Should initialize 3 game titles (FF MAX, BGMI, CODM)');
    const ff = games.find((g) => g.id === 'freefire');
    const bgmi = games.find((g) => g.id === 'bgmi');
    const codm = games.find((g) => g.id === 'codm');
    assert.equal(ff?.status, 'active');
    assert.equal(bgmi?.status, 'coming_soon');
    assert.equal(codm?.status, 'coming_soon');
    const keys = new Set(games.map((g) => g.financialIsolationKey));
    assert.equal(keys.size, 3, 'All game modules must have distinct financial isolation keys');
    pass('GET /api/games returns Free Fire MAX active + BGMI/CODM staging with isolated ledger keys');

    // 2. Owner-only gating + reauth for /api/owner/games/:id
    const subGamePatch = await callApi('/api/owner/games/bgmi', {
      method: 'PATCH',
      token: subSession.token,
      body: JSON.stringify({ status: 'active' }),
    });
    assert.equal(subGamePatch.status, 403, 'Sub-admin cannot activate or alter game modules');

    const staleGamePatch = await callApi('/api/owner/games/bgmi', {
      method: 'PATCH',
      token: staleOwnerSess.token,
      body: JSON.stringify({ status: 'active' }),
    });
    assert.equal(staleGamePatch.status, 401);
    assert.equal(staleGamePatch.json.code, 'REAUTH_REQUIRED');

    const ffDemote = await callApi('/api/owner/games/freefire', {
      method: 'PATCH',
      token: freshOwnerSess.token,
      body: JSON.stringify({ status: 'coming_soon' }),
    });
    assert.equal(ffDemote.status, 400, 'Primary Free Fire MAX launch title cannot be reverted to staging');

    const bgmiActivate = await callApi('/api/owner/games/bgmi', {
      method: 'PATCH',
      token: freshOwnerSess.token,
      body: JSON.stringify({ status: 'active' }),
    });
    assert.equal(bgmiActivate.status, 200);
    assert.equal(bgmiActivate.json.game.status, 'active');
    pass('Owner-only + Reauth gating enforced on /api/owner/games/:id');

    // 3. Tournament filtering by gameId
    const ffTours = await callApi('/api/tournaments?gameId=freefire');
    const bgmiTours = await callApi('/api/tournaments?gameId=bgmi');
    assert.equal(ffTours.status, 200);
    assert.equal(bgmiTours.status, 200);
    assert(ffTours.json.tournaments.length >= 1, 'Free Fire MAX tournaments remain intact');
    assert.equal(bgmiTours.json.tournaments.length, 0, 'BGMI has 0 tournaments until created');
    pass('GET /api/tournaments?gameId=... isolates titles cleanly without affecting Free Fire MAX');

    // 4. Google AdSense Owner-only validation & sensitive screen exclusion
    const subAdPatch = await callApi('/api/admin/adsense/settings', {
      method: 'PATCH',
      token: subSession.token,
      body: JSON.stringify({ publisherId: 'ca-pub-1234567890123456' }),
    });
    assert.equal(subAdPatch.status, 403, 'Sub-admin cannot modify AdSense settings');

    const invalidPubPatch = await callApi('/api/admin/adsense/settings', {
      method: 'PATCH',
      token: freshOwnerSess.token,
      body: JSON.stringify({ publisherId: 'invalid-pub-id' }),
    });
    assert.equal(invalidPubPatch.status, 400, 'Invalid Publisher ID format rejected');

    const enableBeforePub = await callApi('/api/admin/adsense/settings', {
      method: 'PATCH',
      token: freshOwnerSess.token,
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(enableBeforePub.status, 400, 'Cannot activate AdSense without valid Publisher ID');

    const validAdPatch = await callApi('/api/admin/adsense/settings', {
      method: 'PATCH',
      token: freshOwnerSess.token,
      body: JSON.stringify({
        publisherId: 'ca-pub-9876543210987654',
        enabled: true,
        sandboxMode: true,
        disallowOnSensitiveViews: false,
      }),
    });
    assert.equal(validAdPatch.status, 200);
    assert.equal(validAdPatch.json.adsenseSettings.publisherId, 'ca-pub-9876543210987654');
    assert.equal(validAdPatch.json.adsenseSettings.enabled, true);
    assert.equal(validAdPatch.json.adsenseSettings.sandboxMode, true);
    assert.equal(
      validAdPatch.json.adsenseSettings.disallowOnSensitiveViews,
      true,
      'Sensitive screen exclusion must stay permanently locked true'
    );
    pass('AdSense management enforces Owner auth, ca-pub validation, sandbox mode, and sensitive-screen lock');

    // 5. Project Health & Integrity Center
    if (!fs.existsSync(vaultKeysPath)) {
      const recRes = await callApi('/api/owner/security/vault/recover', {
        method: 'POST',
        token: freshOwnerSess.token,
        body: JSON.stringify({
          mode: 'recover',
          reason: 'Test harness explicit vault recovery verification',
        }),
      });
      assert.equal(recRes.status, 200, 'Owner vault recovery must succeed cleanly');
    }

    const healthRes = await callApi('/api/admin/project-health', {
      token: freshOwnerSess.token,
    });
    assert.equal(healthRes.status, 200);
    const checks = healthRes.json.checks as Array<{ id: string; status: string }>;
    const vaultCheck = checks.find((c) => c.id === 'vault');
    const walletCheck = checks.find((c) => c.id === 'wallet_ledger');
    const multigameCheck = checks.find((c) => c.id === 'multigame');
    assert.equal(vaultCheck?.status, 'HEALTHY', 'Recovered vault must show HEALTHY');
    assert.equal(walletCheck?.status, 'HEALTHY', 'Wallet ledger reconciliation must show HEALTHY');
    assert.equal(multigameCheck?.status, 'HEALTHY');
    pass('GET /api/admin/project-health verifies Vault, Ledger, AdSense, and Multi-Game health');

    // 6. Player profile optional BGMI & CODM UID update
    const latestDb = getDb();
    const player = latestDb.users.find((u) => u.role === 'player');
    assert(player, 'At least one player must exist');
    const playerToken = signToken(player.id);
    const profRes = await callApi('/api/profile', {
      method: 'PATCH',
      token: playerToken,
      body: JSON.stringify({ bgmiUid: '5123456789', codmUid: '6742891023456' }),
    });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.json.user.bgmiUid, '5123456789');
    assert.equal(profRes.json.user.codmUid, '6742891023456');
    pass('PATCH /api/profile persists optional BGMI & CODM UIDs safely');

    console.log('\nALL PART 2 FEATURE TESTS PASSED!\n');
  } finally {
    server.close();
    if (dbSnapshot !== null) {
      fs.writeFileSync(dbPath, dbSnapshot, 'utf8');
      reloadDbFromDisk();
    }
    if (vaultKeysSnapshot !== null) {
      fs.writeFileSync(vaultKeysPath, vaultKeysSnapshot, 'utf8');
    } else if (fs.existsSync(vaultKeysPath)) {
      fs.unlinkSync(vaultKeysPath);
    }
    if (vaultMetaSnapshot !== null) {
      fs.writeFileSync(vaultMetaPath, vaultMetaSnapshot, 'utf8');
    } else if (fs.existsSync(vaultMetaPath)) {
      fs.unlinkSync(vaultMetaPath);
    }
  }
}

runPart2FeatureSuite().catch((err) => {
  console.error('\n[FAIL] Part 2 Feature Suite failed:', err);
  process.exit(1);
});
