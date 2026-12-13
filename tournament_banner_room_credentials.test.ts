import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import { getDb, saveDb } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import type { Tournament, TournamentMatch, Registration, User } from './server/types.ts';

// Helper to make test requests against Express app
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

test('1. Footer has Open Arena Menu link completely removed', () => {
  const appTsx = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.equal(appTsx.includes('Open Arena Menu'), false, 'src/App.tsx must not contain Open Arena Menu');
  assert.equal(appTsx.includes('©'), true, 'Footer retains copyright info');
});

test('2. TournamentDetailView has integrated compact Room ID & Password banner', () => {
  const detailTsx = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TournamentDetailView.tsx'), 'utf8');
  assert.equal(detailTsx.includes('Match Room Credentials'), true, 'Banner must include Match Room Credentials');
  assert.equal(detailTsx.includes('Copy Room ID') || detailTsx.includes('Copy ID'), true, 'Banner must have Copy Room ID button');
  assert.equal(detailTsx.includes('Copy Password') || detailTsx.includes('Copy Pass'), true, 'Banner must have Copy Password button');
  assert.equal(detailTsx.includes('Room Credentials Unlocked'), true, 'Banner must display Unlock Status');
  assert.equal(detailTsx.includes('Custom Room ID'), true, 'Banner must display Room ID');
  assert.equal(detailTsx.includes('Room Password'), true, 'Banner must display Room Password');
});

test('3. Backend Room Credentials Security Verification', async () => {
  const db = getDb();

  // Create two distinct tournaments
  const now = new Date();
  const tourAId = 'tour_room_test_a';
  const tourBId = 'tour_room_test_b';

  const tourA: Tournament = {
    id: tourAId,
    title: 'Room Security Championship A',
    description: 'Testing strict room security credentials',
    bannerUrl: 'https://images.unsplash.com/photo-1542751371-adc38448a05e',
    gameId: 'free_fire_max',
    gameTitle: 'Free Fire MAX',
    gameMode: 'Battle Royale',
    mode: 'Squad',
    map: 'Bermuda',
    startTime: new Date(now.getTime() + 3600000).toISOString(),
    registrationDeadline: new Date(now.getTime() + 1800000).toISOString(),
    prizePool: 5000,
    entryFee: 100,
    entryType: 'Paid',
    rewardPerKill: 25,
    maxSlots: 12,
    rules: ['Official Rules'],
    status: 'Upcoming',
    roomPublishAt: null,
    prizeDistribution: { first: 3000, second: 1500, third: 500, mvp: 0 },
    roomRevealMinutesBefore: 15,
    killPointValue: 1,
    positionPoints: { '1': 12 },
    tieBreakers: ['wins'],
    featured: false,
    createdBy: 'admin_test',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const tourB: Tournament = {
    ...tourA,
    id: tourBId,
    title: 'Different Tournament B',
  };

  // Add a match to Tournament A with secret credentials
  const matchAId = 'match_room_test_a';
  const matchA: TournamentMatch = {
    id: matchAId,
    tournamentId: tourAId,
    matchNumber: 1,
    title: 'Map 1 Bermuda Battle',
    map: 'Bermuda',
    scheduledAt: new Date(now.getTime() + 3600000).toISOString(),
    status: 'Room Details Published',
    roomId: '98412056',
    roomPassword: 'FF_TOP_SECRET',
    roomPublishAt: null,
    announcement: '',
    updatedAt: now.toISOString(),
  };

  // Create users: Player A (confirmed in Tour A), Player B (confirmed in Tour B only), Player C (pending in Tour A)
  const playerA: User = {
    id: 'user_player_a_room',
    booyahId: 'BYH-A111',
    email: 'player_a@booyah.gg',
    passwordHash: 'hash',
    role: 'player',
    status: 'active',
    ign: 'PlayerA_Pro',
    ffUid: 'FF_A_111',
    avatarUrl: '',
    rankLevel: 'Heroic',
    pointsBalance: 0,
    walletBalance: 1000,
    referralCode: 'REF111',
    referredBy: null,
    badges: [],
    stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
    lastDailyClaimAt: null,
    createdAt: now.toISOString(),
  };

  const playerB: User = {
    id: 'user_player_b_room',
    booyahId: 'BYH-B222',
    email: 'player_b@booyah.gg',
    passwordHash: 'hash',
    role: 'player',
    status: 'active',
    ign: 'PlayerB_Pro',
    ffUid: 'FF_B_222',
    avatarUrl: '',
    rankLevel: 'Heroic',
    pointsBalance: 0,
    walletBalance: 1000,
    referralCode: 'REF222',
    referredBy: null,
    badges: [],
    stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
    lastDailyClaimAt: null,
    createdAt: now.toISOString(),
  };

  const playerC: User = {
    id: 'user_player_c_room',
    booyahId: 'BYH-C333',
    email: 'player_c@booyah.gg',
    passwordHash: 'hash',
    role: 'player',
    status: 'active',
    ign: 'PlayerC_Pending',
    ffUid: 'FF_C_333',
    avatarUrl: '',
    rankLevel: 'Heroic',
    pointsBalance: 0,
    walletBalance: 1000,
    referralCode: 'REF333',
    referredBy: null,
    badges: [],
    stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
    lastDailyClaimAt: null,
    createdAt: now.toISOString(),
  };

  // Import signToken
  const { signToken } = await import('./server/auth.ts');
  const tokenA = signToken(playerA.id);
  const tokenB = signToken(playerB.id);
  const tokenC = signToken(playerC.id);

  // Registrations
  const regA: Registration = {
    id: 'reg_a_confirmed',
    tournamentId: tourAId,
    userId: playerA.id,
    teamId: 'team_a',
    paymentId: 'pay_a',
    teamName: 'Squad Alpha',
    roster: [{ userId: playerA.id, ign: playerA.ign, ffUid: playerA.ffUid, role: 'Captain' }],
    status: 'Confirmed',
    slotNumber: 1,
    teamApproved: true,
    playerVerificationStatus: 'VERIFIED',
    paymentStatus: 'Verified',
    createdAt: now.toISOString(),
  };

  const regB: Registration = {
    id: 'reg_b_tour_b',
    tournamentId: tourBId, // strictly in Tour B
    userId: playerB.id,
    teamId: 'team_b',
    paymentId: 'pay_b',
    teamName: 'Squad Bravo',
    roster: [{ userId: playerB.id, ign: playerB.ign, ffUid: playerB.ffUid, role: 'Captain' }],
    status: 'Confirmed',
    slotNumber: 1,
    teamApproved: true,
    playerVerificationStatus: 'VERIFIED',
    paymentStatus: 'Verified',
    createdAt: now.toISOString(),
  };

  const regC: Registration = {
    id: 'reg_c_pending',
    tournamentId: tourAId,
    userId: playerC.id,
    teamId: 'team_c',
    paymentId: 'pay_c',
    teamName: 'Squad Charlie',
    roster: [{ userId: playerC.id, ign: playerC.ign, ffUid: playerC.ffUid, role: 'Captain' }],
    status: 'Pending Verification',
    slotNumber: 2,
    teamApproved: false,
    playerVerificationStatus: 'PENDING',
    paymentStatus: 'Pending',
    createdAt: now.toISOString(),
  };

  db.tournaments.push(tourA, tourB);
  db.tournament_matches.push(matchA);
  db.users.push(playerA, playerB, playerC);
  db.registrations.push(regA, regB, regC);
  saveDb(db);

  // Subtest 3.1: Unauthenticated request is rejected with 401
  const unauthRes = await localFetch(`/api/matches/${matchAId}/credentials`);
  assert.equal(unauthRes.status, 401, 'Unauthenticated request must return 401');

  // Subtest 3.2: Player B (registered in Tournament B) is rejected from Tournament A credentials with 403
  const playerBRes = await localFetch(`/api/matches/${matchAId}/credentials`, { token: tokenB });
  assert.equal(playerBRes.status, 403, 'Player registered in another tournament must be denied (403)');

  // Subtest 3.3: Player C (pending verification / payment) is rejected with 403
  const playerCRes = await localFetch(`/api/matches/${matchAId}/credentials`, { token: tokenC });
  assert.equal(playerCRes.status, 403, 'Player with pending payment/verification must be denied (403)');

  // Subtest 3.4: Player A (confirmed & verified in Tournament A) gets valid room credentials
  const playerARes = await localFetch(`/api/matches/${matchAId}/credentials`, { token: tokenA });
  assert.equal(playerARes.status, 200, 'Confirmed player in same tournament must receive 200');
  assert.equal(playerARes.data.roomId, '98412056');
  assert.equal(playerARes.data.roomPassword, 'FF_TOP_SECRET');
  assert.equal(playerARes.data.slotNumber, 1);

  // Subtest 3.5: Future scheduled unlock time blocks credentials even for confirmed Player A
  matchA.roomPublishAt = new Date(Date.now() + 600000).toISOString(); // 10 minutes in the future
  saveDb(db);
  const futureLockedRes = await localFetch(`/api/matches/${matchAId}/credentials`, { token: tokenA });
  assert.equal(futureLockedRes.status, 403, 'Credentials before scheduled unlock time must return 403');
  assert.match(futureLockedRes.data.error, /locked until scheduled release time/i);

  // Subtest 3.6: When scheduled unlock time has passed, credentials unlock
  matchA.roomPublishAt = new Date(Date.now() - 60000).toISOString(); // 1 minute in the past
  saveDb(db);
  const unlockedRes = await localFetch(`/api/matches/${matchAId}/credentials`, { token: tokenA });
  assert.equal(unlockedRes.status, 200, 'Credentials unlock once scheduled release time has passed');
  assert.equal(unlockedRes.data.roomId, '98412056');

  // Clean up test records
  db.tournaments = db.tournaments.filter((t) => t.id !== tourAId && t.id !== tourBId);
  db.tournament_matches = db.tournament_matches.filter((m) => m.id !== matchAId);
  db.users = db.users.filter((u) => u.id !== playerA.id && u.id !== playerB.id && u.id !== playerC.id);
  db.registrations = db.registrations.filter((r) => r.id !== regA.id && r.id !== regB.id && r.id !== regC.id);
  saveDb(db);
});
