import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApiRouter } from './server/routes.ts';
import { setFirebaseTokenVerifierForTests } from './server/auth.ts';
import { getDb, saveDb } from './server/db.ts';

async function startTestServer() {
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}/api` };
}

test('Shared Three-Platform Auth, Single UID Preservation, and Admin RBAC Isolation', async () => {
  const originalDbSnapshot = JSON.stringify(getDb());
  const tokenMap = new Map<string, DecodedIdToken>([
    [
      'fb_player_one',
      {
        uid: 'fb_uid_android_player_1',
        email: 'android.player.one@gmail.com',
        email_verified: true,
        name: 'AndroidStriker',
        auth_time: Math.floor(Date.now() / 1000),
      } as unknown as DecodedIdToken,
    ],
  ]);

  setFirebaseTokenVerifierForTests(async (idToken) => tokenMap.get(idToken) || null);
  const { server, baseUrl } = await startTestServer();

  try {
    // 1. First Google Sign-In creates exactly 1 permanent BYH-* Player UID & Wallet
    const firstSignIn = await fetch(`${baseUrl}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firebaseIdToken: 'fb_player_one' }),
    });
    assert.equal(firstSignIn.status, 201);
    const firstBody = (await firstSignIn.json()) as {
      token: string;
      isNewAccount: boolean;
      user: { id: string; booyahId: string; email: string };
      walletAccount: { walletId: string; availableBalance: number };
    };
    assert.equal(firstBody.isNewAccount, true);
    assert.match(firstBody.user.booyahId, /^BYH-/);

    // 2. Second Google Sign-In restores the exact same Player UID without creating a duplicate
    const secondSignIn = await fetch(`${baseUrl}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firebaseIdToken: 'fb_player_one' }),
    });
    assert.equal(secondSignIn.status, 200);
    const secondBody = (await secondSignIn.json()) as {
      isNewAccount: boolean;
      user: { id: string; booyahId: string };
    };
    assert.equal(secondBody.isNewAccount, false);
    assert.equal(secondBody.user.id, firstBody.user.id);
    assert.equal(secondBody.user.booyahId, firstBody.user.booyahId);

    // 3. Direct Firebase ID token works seamlessly for Android Player API endpoints
    const fbDashRes = await fetch(`${baseUrl}/player/dashboard`, {
      headers: { Authorization: 'Bearer fb_player_one' },
    });
    assert.equal(fbDashRes.status, 200);
    const fbDash = (await fbDashRes.json()) as { user: { id: string; booyahId: string } };
    assert.equal(fbDash.user.id, firstBody.user.id);

    // 4. Ordinary Player (both HMAC token and Firebase ID token) MUST get 403 Forbidden on Admin routes
    const hmacProbe = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: `Bearer ${firstBody.token}` },
    });
    assert.equal(hmacProbe.status, 403);

    const fbProbe = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: 'Bearer fb_player_one' },
    });
    assert.equal(fbProbe.status, 403);

    // 5. Public tournament listing + slotSummary contract works for Android Player App
    const overviewRes = await fetch(`${baseUrl}/public/overview`);
    assert.equal(overviewRes.status, 200);
    const overviewJson = (await overviewRes.json()) as { tournaments: Array<{ id: string }> };
    if (overviewJson.tournaments.length > 0) {
      const tourDetailRes = await fetch(`${baseUrl}/tournaments/${overviewJson.tournaments[0].id}`, {
        headers: { Authorization: 'Bearer fb_player_one' },
      });
      assert.equal(tourDetailRes.status, 200);
      const tourDetail = (await tourDetailRes.json()) as {
        slotSummary: { maxSlots: number; availableSlots: number };
      };
      assert.equal(typeof tourDetail.slotSummary.maxSlots, 'number');
      assert.equal(typeof tourDetail.slotSummary.availableSlots, 'number');
    }
  } finally {
    setFirebaseTokenVerifierForTests(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    saveDb(JSON.parse(originalDbSnapshot));
  }
});
