import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { createApiRouter } from './server/routes.ts';
import { getDb, reloadDbFromDisk, saveDb } from './server/db.ts';
import {
  AUTHORIZED_OWNER_EMAIL,
  createAdminSession,
  hashPassword,
  signToken,
} from './server/auth.ts';
import type {
  AdminAccount,
  AdminSectionId,
  Registration,
  Tournament,
  User,
} from './server/types.ts';
import {
  deriveTournamentCompetingSides,
  validateH2HSides,
} from './src/lib/headToHeadEngine.ts';
import type { Registration as ClientReg, Tournament as ClientTour } from './src/types.ts';

const DB_PATH = path.resolve(process.cwd(), 'data/booyah_arena_db.json');

test('Head-to-Head Direct Winner Selection: 1v1, 4v4, RBAC, Duplicate Lock & ZERO Wallet/Payment Mutations', async (t) => {
  const hadExistingDb = fs.existsSync(DB_PATH);
  const originalDbBytes = hadExistingDb ? fs.readFileSync(DB_PATH) : null;

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', createApiRouter());

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/api`;

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (originalDbBytes !== null) {
      fs.writeFileSync(DB_PATH, originalDbBytes);
    } else if (fs.existsSync(DB_PATH)) {
      fs.unlinkSync(DB_PATH);
    }
    reloadDbFromDisk();
  });

  const db = getDb();
  const nowIso = new Date().toISOString();

  const ownerId = 'adm_h2h_direct_owner';
  const financeOnlyAdminId = 'adm_h2h_direct_no07';
  const p1Id = 'usr_h2h_solo_one';
  const p2Id = 'usr_h2h_solo_two';
  const p3Id = 'usr_h2h_squad_a_cap';
  const p4Id = 'usr_h2h_squad_b_cap';

  const tour1v1Id = 'trn_h2h_direct_1v1';
  const tour4v4Id = 'trn_h2h_direct_4v4';
  const tourIncompleteId = 'trn_h2h_direct_single_reg';

  db.admin_accounts = db.admin_accounts.filter(
    (a) => a.id !== ownerId && a.id !== financeOnlyAdminId
  );

  const allPerms: AdminSectionId[] = [
    '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15',
  ];

  const ownerAdmin: AdminAccount = {
    id: ownerId,
    uid: 'uid_h2h_direct_owner',
    displayName: 'H2H Test Owner',
    email: AUTHORIZED_OWNER_EMAIL,
    passwordHash: hashPassword('OwnerSecret!123'),
    role: 'admin',
    isOwner: true,
    permissions: allPerms,
    active: true,
    status: 'active',
    grantedBy: 'system',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const financeOnlyAdmin: AdminAccount = {
    id: financeOnlyAdminId,
    uid: 'uid_h2h_direct_no07',
    displayName: 'Support Only Admin',
    email: 'support_only_h2h@booyah.local',
    passwordHash: hashPassword('SuppAdmin!123'),
    role: 'admin',
    isOwner: false,
    permissions: ['01', '13'],
    active: true,
    status: 'active',
    grantedBy: ownerId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  db.admin_accounts.push(ownerAdmin, financeOnlyAdmin);

  const playerUsers: Array<{ id: string; ign: string; ffUid: string; balance: number }> = [
    { id: p1Id, ign: 'SoloOne', ffUid: '10101010', balance: 250 },
    { id: p2Id, ign: 'SoloTwo', ffUid: '20202020', balance: 400 },
    { id: p3Id, ign: 'AlphaCaptain', ffUid: '30303030', balance: 150 },
    { id: p4Id, ign: 'OmegaCaptain', ffUid: '40404040', balance: 600 },
  ];

  for (const pu of playerUsers) {
    db.users = db.users.filter((u) => u.id !== pu.id);
    const userRec: User = {
      id: pu.id,
      booyahId: `BY-${pu.id.slice(-4).toUpperCase()}`,
      walletId: `WAL-${pu.id.slice(-4).toUpperCase()}`,
      email: `${pu.id}@booyah.local`,
      passwordHash: hashPassword('Player!123'),
      role: 'player',
      status: 'active',
      ign: pu.ign,
      ffUid: pu.ffUid,
      avatarUrl: '',
      rankLevel: 'Heroic',
      pointsBalance: 0,
      walletBalance: pu.balance,
      referralCode: `REF${pu.id.slice(-4).toUpperCase()}`,
      referredBy: null,
      badges: [],
      stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
      lastDailyClaimAt: null,
      createdAt: nowIso,
    };
    db.users.push(userRec);
  }

  const baseTournament = (
    id: string,
    title: string,
    mode: 'Solo' | 'Squad',
    winnerPrize: number
  ): Tournament => ({
    id,
    title,
    description: `${mode} direct H2H test tournament`,
    mode,
    gameMode: 'Clash Squad',
    map: 'Bermuda',
    entryType: 'Paid',
    entryFee: 50,
    prizePool: winnerPrize,
    winnerPrize,
    maxSlots: 8,
    startTime: new Date(Date.now() + 3600_000).toISOString(),
    registrationOpenAt: new Date(Date.now() - 3600_000).toISOString(),
    registrationDeadline: new Date(Date.now() + 1800_000).toISOString(),
    status: 'Live',
    roomStatus: 'Published',
    roomPublishAt: null,
    roomUnlockAtMs: null,
    hasCredentialsSet: true,
    roomRevealMinutesBefore: 15,
    killPointValue: 1,
    positionPoints: { '1': 12 },
    tieBreakers: ['wins', 'kills'],
    featured: false,
    bannerUrl: '',
    rules: ['Fair play'],
    prizeDistribution: { first: winnerPrize, second: 0, third: 0, mvp: 0, winnerPrize },
    createdBy: ownerId,
    createdAt: nowIso,
    updatedAt: nowIso,
    isDeleted: false,
  });

  db.tournaments = db.tournaments.filter(
    (tr) => tr.id !== tour1v1Id && tr.id !== tour4v4Id && tr.id !== tourIncompleteId
  );
  const t1v1 = baseTournament(tour1v1Id, 'Solo Showdown 1v1', 'Solo', 500);
  const t4v4 = baseTournament(tour4v4Id, 'Squad Clash 4v4', 'Squad', 2000);
  const tIncomplete = baseTournament(tourIncompleteId, 'Waiting Rival 1v1', 'Solo', 300);
  db.tournaments.push(t1v1, t4v4, tIncomplete);

  db.registrations = db.registrations.filter(
    (r) =>
      r.tournamentId !== tour1v1Id &&
      r.tournamentId !== tour4v4Id &&
      r.tournamentId !== tourIncompleteId
  );

  const reg1v1A: Registration = {
    id: 'reg_1v1_a',
    tournamentId: tour1v1Id,
    userId: p1Id,
    teamId: null,
    teamName: 'SoloOne',
    captainName: 'SoloOne',
    captainUid: '10101010',
    roster: [{ ign: 'SoloOne', ffUid: '10101010', role: 'Captain' }],
    slotNumber: 1,
    status: 'Confirmed',
    paymentStatus: 'Verified',
    paymentId: null,
    teamApproved: true,
    playerVerificationStatus: 'VERIFIED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const reg1v1B: Registration = {
    id: 'reg_1v1_b',
    tournamentId: tour1v1Id,
    userId: p2Id,
    teamId: null,
    teamName: 'SoloTwo',
    captainName: 'SoloTwo',
    captainUid: '20202020',
    roster: [{ ign: 'SoloTwo', ffUid: '20202020', role: 'Captain' }],
    slotNumber: 2,
    status: 'Confirmed',
    paymentStatus: 'Verified',
    paymentId: null,
    teamApproved: true,
    playerVerificationStatus: 'VERIFIED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const reg4v4A: Registration = {
    id: 'reg_4v4_a',
    tournamentId: tour4v4Id,
    userId: p3Id,
    teamId: null,
    teamName: 'Alpha Squad',
    captainName: 'AlphaCaptain',
    captainUid: '30303030',
    roster: [
      { ign: 'AlphaCaptain', ffUid: '30303030', role: 'Captain' },
      { ign: 'AlphaSniper', ffUid: '30303031', role: 'Player' },
      { ign: 'AlphaFlank', ffUid: '30303032', role: 'Player' },
      { ign: 'AlphaSupport', ffUid: '30303033', role: 'Player' },
    ],
    slotNumber: 1,
    status: 'Confirmed',
    paymentStatus: 'Verified',
    paymentId: null,
    teamApproved: true,
    playerVerificationStatus: 'VERIFIED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const reg4v4B: Registration = {
    id: 'reg_4v4_b',
    tournamentId: tour4v4Id,
    userId: p4Id,
    teamId: null,
    teamName: 'Omega Force',
    captainName: 'OmegaCaptain',
    captainUid: '40404040',
    roster: [
      { ign: 'OmegaCaptain', ffUid: '40404040', role: 'Captain' },
      { ign: 'OmegaBrawler', ffUid: '40404041', role: 'Player' },
      { ign: 'OmegaScout', ffUid: '40404042', role: 'Player' },
      { ign: 'OmegaMedic', ffUid: '40404043', role: 'Player' },
    ],
    slotNumber: 2,
    status: 'Confirmed',
    paymentStatus: 'Verified',
    paymentId: null,
    teamApproved: true,
    playerVerificationStatus: 'VERIFIED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const regIncompleteOnlyOne: Registration = {
    ...reg1v1A,
    id: 'reg_incomplete_1',
    tournamentId: tourIncompleteId,
  };

  db.registrations.push(reg1v1A, reg1v1B, reg4v4A, reg4v4B, regIncompleteOnlyOne);

  db.tournament_matches = db.tournament_matches.filter(
    (m) =>
      m.tournamentId !== tour1v1Id &&
      m.tournamentId !== tour4v4Id &&
      m.tournamentId !== tourIncompleteId
  );
  db.match_history = (db.match_history || []).filter(
    (h) =>
      h.tournamentId !== tour1v1Id &&
      h.tournamentId !== tour4v4Id &&
      h.tournamentId !== tourIncompleteId
  );
  saveDb(db);

  const ownerToken = createAdminSession(ownerAdmin, 'owner_configured_password', true).token;
  const financeOnlyToken = createAdminSession(financeOnlyAdmin, 'owner_configured_password', false).token;
  const p1Token = signToken(p1Id, 'player');
  const p2Token = signToken(p2Id, 'player');
  const p3Token = signToken(p3Id, 'player');

  // Warm p1 dashboard once so lazy wallet initialization does not skew the pre/post wallet snapshot
  await fetch(`${baseUrl}/player/dashboard`, {
    headers: { Authorization: `Bearer ${p1Token}` },
  });

  // Snapshot wallet balances, wallet_transactions, wallets, and payments BEFORE any winner calls
  const preDb = getDb();
  const initialTxCount = (preDb.wallet_transactions || []).length;
  const initialPaymentsCount = preDb.payments.length;
  const initialBalances = new Map(preDb.users.map((u) => [u.id, u.walletBalance]));
  const initialWalletsJson = JSON.stringify(preDb.wallets || []);

  // CHECK 1: Auto-load competing sides cleanly for 1v1 and 4v4, and block incomplete tournament (< 2 sides)
  const derived1v1 = deriveTournamentCompetingSides({
    tournament: t1v1 as unknown as ClientTour,
    registrations: [reg1v1A, reg1v1B] as unknown as ClientReg[],
  });
  assert.strictEqual(derived1v1.available, true);
  assert.strictEqual(derived1v1.format, '1v1');
  assert.strictEqual(derived1v1.pairs[0].sideA.teamName, 'SoloOne');
  assert.strictEqual(derived1v1.pairs[0].sideB.teamName, 'SoloTwo');
  assert.doesNotThrow(() =>
    validateH2HSides({
      format: '1v1',
      sideA: derived1v1.pairs[0].sideA,
      sideB: derived1v1.pairs[0].sideB,
      requireWalletAccounts: false,
      allowFlexibleRosterSize: true,
    })
  );

  const derived4v4 = deriveTournamentCompetingSides({
    tournament: t4v4 as unknown as ClientTour,
    registrations: [reg4v4A, reg4v4B] as unknown as ClientReg[],
  });
  assert.strictEqual(derived4v4.available, true);
  assert.strictEqual(derived4v4.format, '4v4');
  assert.strictEqual(derived4v4.pairs[0].sideA.teamName, 'Alpha Squad');
  assert.strictEqual(derived4v4.pairs[0].sideA.players.length, 4);
  assert.strictEqual(derived4v4.pairs[0].sideB.teamName, 'Omega Force');
  assert.strictEqual(derived4v4.pairs[0].sideB.players.length, 4);
  assert.doesNotThrow(() =>
    validateH2HSides({
      format: '4v4',
      sideA: derived4v4.pairs[0].sideA,
      sideB: derived4v4.pairs[0].sideB,
      requireWalletAccounts: false,
      allowFlexibleRosterSize: true,
    })
  );

  const incompleteRes = await fetch(`${baseUrl}/admin/tournaments/${tourIncompleteId}/direct-h2h-winner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ winningSide: 'A' }),
  });
  assert.strictEqual(incompleteRes.status, 400);

  // SECURITY: Player and unauthorized Admin without Section '07'/'08' MUST be rejected (401/403)
  const playerAttemptRes = await fetch(`${baseUrl}/admin/tournaments/${tour1v1Id}/direct-h2h-winner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
    body: JSON.stringify({ winningSide: 'A' }),
  });
  assert.ok(playerAttemptRes.status === 401 || playerAttemptRes.status === 403);

  const noSectionAdminRes = await fetch(`${baseUrl}/admin/tournaments/${tour1v1Id}/direct-h2h-winner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${financeOnlyToken}` },
    body: JSON.stringify({ winningSide: 'A' }),
  });
  assert.strictEqual(noSectionAdminRes.status, 403);

  // CHECK 2: 1v1 Direct Winner Selection succeeds, marks match Completed, saves tournamentId + matchId
  const declare1v1Res = await fetch(`${baseUrl}/admin/tournaments/${tour1v1Id}/direct-h2h-winner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ winningSide: 'A', h2hFormat: '1v1' }),
  });
  assert.strictEqual(declare1v1Res.status, 201);
  const declare1v1Json = (await declare1v1Res.json()) as {
    noPayout: boolean;
    match: { id: string; tournamentId: string; status: string; winningSide: string; winnerDeclared: boolean; winnerPrize: number };
    matchHistoryEntry: { id: string; matchId: string; tournamentId: string; winnerName: string; winningSide: string };
  };
  assert.strictEqual(declare1v1Json.noPayout, true);
  assert.strictEqual(declare1v1Json.match.status, 'Completed');
  assert.strictEqual(declare1v1Json.match.winningSide, 'A');
  assert.strictEqual(declare1v1Json.match.winnerDeclared, true);
  assert.strictEqual(declare1v1Json.match.winnerPrize, 0);
  assert.strictEqual(declare1v1Json.match.tournamentId, tour1v1Id);
  assert.strictEqual(declare1v1Json.matchHistoryEntry.winnerName, 'SoloOne');

  // CHECK 3 & 6: Duplicate winner announcement on same pair/match MUST return 409 Conflict
  const dup1v1Res = await fetch(`${baseUrl}/admin/tournaments/${tour1v1Id}/direct-h2h-winner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ winningSide: 'B', h2hFormat: '1v1' }),
  });
  assert.strictEqual(dup1v1Res.status, 409);

  // CHECK 4: 4v4 Team Match Direct Winner Selection succeeds with full teams & roster
  const declare4v4Res = await fetch(`${baseUrl}/admin/tournaments/${tour4v4Id}/direct-h2h-winner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
    body: JSON.stringify({ winningSide: 'B', h2hFormat: '4v4' }),
  });
  assert.strictEqual(declare4v4Res.status, 201);
  const declare4v4Json = (await declare4v4Res.json()) as {
    match: { id: string; status: string; winningSide: string; sideA: { teamName: string }; sideB: { teamName: string } };
    matchHistoryEntry: { winnerName: string; matchFormat: string; sideATeamName: string; sideBTeamName: string };
  };
  assert.strictEqual(declare4v4Json.match.status, 'Completed');
  assert.strictEqual(declare4v4Json.match.winningSide, 'B');
  assert.strictEqual(declare4v4Json.matchHistoryEntry.winnerName, 'Omega Force');
  assert.strictEqual(declare4v4Json.matchHistoryEntry.matchFormat, '4v4');

  // CHECK 5: Player Dashboard & Match History & Tournament Detail reflect Completed + Winner clearly
  const p1DashRes = await fetch(`${baseUrl}/player/dashboard`, {
    headers: { Authorization: `Bearer ${p1Token}` },
  });
  assert.strictEqual(p1DashRes.status, 200);
  const p1DashJson = (await p1DashRes.json()) as {
    matchHistory: Array<{ tournamentId: string; matchId: string; winningSide: string; winnerName: string; players: Array<{ userId: string; placement: number }> }>;
  };
  const p1Hist = p1DashJson.matchHistory.find((h) => h.tournamentId === tour1v1Id);
  assert.ok(p1Hist, 'Winning 1v1 player must see H2H match in dashboard matchHistory');
  assert.strictEqual(p1Hist.winnerName, 'SoloOne');
  assert.strictEqual(p1Hist.players.find((pl) => pl.userId === p1Id)?.placement, 1);

  const p2HistRes = await fetch(`${baseUrl}/player/match-history`, {
    headers: { Authorization: `Bearer ${p2Token}` },
  });
  assert.strictEqual(p2HistRes.status, 200);
  const p2HistJson = (await p2HistRes.json()) as {
    matchHistory: Array<{ tournamentId: string; winnerName: string; players: Array<{ userId: string; placement: number }> }>;
  };
  const p2Hist = p2HistJson.matchHistory.find((h) => h.tournamentId === tour1v1Id);
  assert.ok(p2Hist, 'Runner-up 1v1 player must also see H2H result in match history');
  assert.strictEqual(p2Hist.winnerName, 'SoloOne');
  assert.strictEqual(p2Hist.players.find((pl) => pl.userId === p2Id)?.placement, 2);

  const p3HistRes = await fetch(`${baseUrl}/player/match-history`, {
    headers: { Authorization: `Bearer ${p3Token}` },
  });
  const p3HistJson = (await p3HistRes.json()) as {
    matchHistory: Array<{ tournamentId: string; winnerName: string; sideATeamName: string; sideBTeamName: string }>;
  };
  const p3Hist = p3HistJson.matchHistory.find((h) => h.tournamentId === tour4v4Id);
  assert.ok(p3Hist, '4v4 squad participant must see team result in match history');
  assert.strictEqual(p3Hist.winnerName, 'Omega Force');

  const detail1v1Res = await fetch(`${baseUrl}/tournaments/${tour1v1Id}`);
  assert.strictEqual(detail1v1Res.status, 200);
  const detail1v1Json = (await detail1v1Res.json()) as {
    matches: Array<{ id: string; status: string; winnerDeclared: boolean; winningSide: string; matchCategory: string }>;
  };
  const publicH2HMatch = detail1v1Json.matches.find((m) => m.id === declare1v1Json.match.id);
  assert.ok(publicH2HMatch);
  assert.strictEqual(publicH2HMatch.status, 'Completed');
  assert.strictEqual(publicH2HMatch.winnerDeclared, true);
  assert.strictEqual(publicH2HMatch.winningSide, 'A');

  // CRITICAL VERIFICATION: ZERO automatic wallet credits, ZERO wallet transactions, ZERO payment edits
  const afterDb = getDb();
  assert.strictEqual((afterDb.wallet_transactions || []).length, initialTxCount, 'No wallet_transactions may be created');
  assert.strictEqual(afterDb.payments.length, initialPaymentsCount, 'No payments may be created or deleted');
  assert.strictEqual(JSON.stringify(afterDb.wallets || []), initialWalletsJson, 'No wallet documents may be modified');
  for (const pu of playerUsers) {
    const afterUser = afterDb.users.find((u) => u.id === pu.id);
    assert.strictEqual(
      afterUser?.walletBalance,
      initialBalances.get(pu.id),
      `Player ${pu.id} walletBalance must stay unchanged`
    );
  }
});
