import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { getDb, saveDb } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { signToken } from './server/auth.ts';
import type { User } from './server/types.ts';

async function localFetch(urlPath: string, options: { method?: string; body?: string; token?: string } = {}) {
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 3000;
  try {
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  } finally {
    server.close();
  }
}

test('AI Support Chat Endpoint Resilience & 429 Fallback', async () => {
  const db = getDb();
  const now = new Date().toISOString();
  const testUser: User = {
    id: 'user_ai_test_chat',
    booyahId: 'BYH-AI99',
    email: 'aitest@booyah.gg',
    passwordHash: 'hash',
    role: 'player',
    status: 'active',
    ign: 'AITester',
    ffUid: 'FF999999',
    avatarUrl: '',
    rankLevel: 'Heroic',
    pointsBalance: 0,
    walletBalance: 500,
    referralCode: 'AITEST',
    referredBy: null,
    badges: [],
    stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
    lastDailyClaimAt: null,
    createdAt: now,
  };

  db.users.push(testUser);
  saveDb(db);
  const token = signToken(testUser.id);

  // Test sending chat message
  const chatRes = await localFetch('/api/ai/player-chat', {
    method: 'POST',
    token,
    body: JSON.stringify({
      message: 'Where do I find my Room ID and Password for the tournament?',
      history: [],
      playerIgn: 'AITester',
    }),
  });

  // Even if API quota is reached or successful, endpoint must return 200 with a valid reply (either AI response or fallback response)
  assert.equal(chatRes.status, 200, 'AI player chat endpoint must return 200 OK');
  assert.equal(typeof chatRes.data.reply, 'string');
  assert.ok(chatRes.data.reply.length > 0, 'Reply text must not be empty');

  // Clean up
  db.users = db.users.filter((u) => u.id !== testUser.id);
  saveDb(db);
});
