import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApiRouter } from './server/routes.ts';
import { createAdminSession, signToken } from './server/auth.ts';
import { getDb, saveDb } from './server/db.ts';
import { auditAndMigrateHistoricalData } from './server/matchHistory.ts';
import type {
  BooyahDatabase,
  MatchHistoryEntry,
  MatchResult,
  Registration,
  Tournament,
  TournamentMatch,
  User,
  WalletAccount,
} from './server/types.ts';

const DB_PATH = path.join(process.cwd(), 'data', 'booyah_arena_db.json');

async function startTestServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', createApiRouter());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}/api`;
  return { server, baseUrl };
}

async function httpJson<T>(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    token?: string;
    adminToken?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.adminToken) headers['x-admin-authorization'] = `Bearer ${options.adminToken}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  return { status: res.status, data: parsed as T };
}

function makeUser(id: string, ign: string, email: string, balance: number): User {
  const now = new Date().toISOString();
  return {
    id,
    booyahId: `BYH-${id.toUpperCase()}`,
    email,
    passwordHash: 'hash',
    role: 'player',
    status: 'active',
    ign,
    ffUid: `FF_${id}`,
    avatarUrl: '',
    rankLevel: 'Heroic',
    pointsBalance: 100,
    walletBalance: balance,
    walletId: `WAL-${id}`,
    referralCode: `REF-${id}`,
    referredBy: null,
    badges: [],
    stats: { matchesPlayed: 1, wins: 0, kills: 2, totalPoints: 10, mvpCount: 0 },
    lastDailyClaimAt: null,
    createdAt: now,
  };
}

function makeWallet(user: User): WalletAccount {
  const now = new Date().toISOString();
  return {
    walletId: user.walletId || `WAL-${user.id}`,
    userId: user.id,
    booyahId: user.booyahId,
    currency: 'INR',
    availableBalance: user.walletBalance,
    reservedEntryBalance: 0,
    pendingWithdrawalBalance: 0,
    securityHoldAmount: 0,
    totalVerifiedWinning: 0,
    totalAdminFunding: 0,
    adminFundingCount: 0,
    totalRefunds: 0,
    totalEntryFees: 0,
    totalCompletedWithdrawals: 0,
    openingBalance: user.walletBalance,
    securityStatus: 'ACTIVE',
    securityReason: null,
    securityUpdatedBy: null,
    securityUpdatedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makeTournament(id: string, title: string, status: Tournament['status'] = 'Live'): Tournament {
  const now = new Date().toISOString();
  return {
    id,
    title,
    gameId: 'free_fire_max',
    gameTitle: 'Free Fire MAX',
    description: 'Match History lifecycle verification',
    mode: 'Squad',
    gameMode: 'Battle Royale',
    entryType: 'Paid',
    entryFee: 100,
    prizePool: 1000,
    firstPrize: 600,
    secondPrize: 300,
    prizeDistribution: { first: 600, second: 300, third: 100, mvp: 0 },
    maxSlots: 12,
    map: 'Bermuda',
    status,
    startTime: now,
    registrationDeadline: now,
    roomRevealMinutesBefore: 15,
    killPointValue: 1,
    rewardPerKill: 20,
    positionPoints: { '1': 12, '2': 9, '3': 8 },
    tieBreakers: ['wins', 'kills'],
    rules: ['Fair play'],
    featured: false,
    bannerUrl: '',
    createdBy: 'adm_mh_owner',
    createdAt: now,
    updatedAt: now,
  };
}

test('1. Match History Lifecycle, Strict Visibility, Safe Migration & Financial Integrity', async () => {
  const originalDbBytes = fs.existsSync(DB_PATH) ? fs.readFileSync(DB_PATH, 'utf8') : null;
  let server: http.Server | null = null;

  try {
    const srvInfo = await startTestServer();
    server = srvInfo.server;
    const baseUrl = srvInfo.baseUrl;
    const nowIso = new Date().toISOString();

    const db: BooyahDatabase = getDb();
    db.users = [];
    db.wallets = [];
    db.wallet_transactions = [];
    db.withdrawal_requests = [];
    db.payments = [];
    db.tournaments = [];
    db.tournament_matches = [];
    db.registrations = [];
    db.results = [];
    db.match_history = [];
    db.audit_logs = [];

    const ownerAdminId = 'adm_mh_owner';
    db.admin_accounts = [
      {
        id: ownerAdminId,
        uid: 'uid_mh_owner',
        email: 'mishraravish135@gmail.com',
        displayName: 'PROJECT OWNER',
        passwordHash: '',
        role: 'admin',
        isOwner: true,
        active: true,
        permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'],
        grantedBy: 'system',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    db.admin_sessions = [];

    const playerA = makeUser('mh_player_a', 'ALPHA_IGL', 'alpha@booyah.test', 750);
    const playerB = makeUser('mh_player_b', 'BRAVO_IGL', 'bravo@booyah.test', 1200);
    const playerC = makeUser('mh_player_c', 'CHARLIE_IGL', 'charlie@booyah.test', 500);
    db.users.push(playerA, playerB, playerC);
    db.wallets.push(makeWallet(playerA), makeWallet(playerB), makeWallet(playerC));

    const tokenA = signToken(playerA.id);
    const tokenB = signToken(playerB.id);
    const tokenC = signToken(playerC.id);

    // Seed preserved financial records (payments & withdrawal) to ensure migration never alters them
    db.payments.push({
      id: 'pay_mh_1',
      userId: playerA.id,
      userIgn: playerA.ign,
      squadName: 'TEAM ALPHA',
      type: 'Entry Fee',
      amount: 100,
      tournamentId: 'trn_mh_lifecycle',
      tournamentTitle: 'Lifecycle Cup',
      transactionRef: 'UTR9988776655',
      gatewayMethod: 'UPI',
      status: 'Verified',
      adminNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    db.withdrawal_requests.push({
      id: 'wd_mh_1',
      withdrawalCode: 'WD-MH-01',
      userId: playerB.id,
      userIgn: playerB.ign,
      amount: 200,
      upiId: 'bravo@upi',
      status: 'Pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // Tournament 1: Lifecycle test (Completed WITHOUT published results initially)
    const tourLifecycle = makeTournament('trn_mh_lifecycle', 'Lifecycle Verification Cup', 'Live');
    const matchLifecycle: TournamentMatch = {
      id: 'match_mh_lifecycle',
      matchCode: 'MATCH-MH001',
      tournamentId: tourLifecycle.id,
      matchNumber: 1,
      title: 'Match 1 — Bermuda Final',
      map: 'Bermuda',
      scheduledAt: nowIso,
      status: 'Live',
      roomId: '551199',
      roomPassword: 'PASS1',
      announcement: '',
      updatedAt: nowIso,
    };

    // Tournament 2: Separate match where only Player C played (used for player isolation)
    const tourOther = makeTournament('trn_mh_other', 'Other Squad Arena', 'Completed');
    const matchOther: TournamentMatch = {
      id: 'match_mh_other',
      matchCode: 'MATCH-MH002',
      tournamentId: tourOther.id,
      matchNumber: 1,
      title: 'Other Arena Final',
      map: 'Kalahari',
      scheduledAt: nowIso,
      status: 'Completed',
      roomId: '882200',
      roomPassword: 'PASS2',
      announcement: '',
      updatedAt: nowIso,
    };

    // Tournament 3: Old completed tournament not in active tournaments (only verified results + reg exist)
    const matchOldId = 'm_old_published_99';
    const tourOldId = 'trn_old_deleted_99';

    const regA: Registration = {
      id: 'reg_mh_a',
      registrationCode: 'BYH-MH-A',
      tournamentId: tourLifecycle.id,
      userId: playerA.id,
      teamId: null,
      teamName: 'TEAM ALPHA',
      captainName: playerA.ign,
      captainUid: playerA.ffUid,
      roster: [{ userId: playerA.id, ign: playerA.ign, ffUid: playerA.ffUid, role: 'Captain' }],
      slotNumber: 1,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      playerVerificationStatus: 'VERIFIED',
      teamApproved: true,
      paymentId: 'pay_mh_1',
      transactionRef: 'UTR9988776655',
      verificationHistory: [
        { timestamp: nowIso, status: 'VERIFIED', actor: 'admin@booyah.test', note: 'Verified slot 1' },
      ],
      createdAt: nowIso,
    };

    const regB: Registration = {
      id: 'reg_mh_b',
      registrationCode: 'BYH-MH-B',
      tournamentId: tourLifecycle.id,
      userId: playerB.id,
      teamId: null,
      teamName: 'TEAM BRAVO',
      captainName: playerB.ign,
      captainUid: playerB.ffUid,
      roster: [{ userId: playerB.id, ign: playerB.ign, ffUid: playerB.ffUid, role: 'Captain' }],
      slotNumber: 2,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      playerVerificationStatus: 'VERIFIED',
      teamApproved: true,
      paymentId: 'pay_mh_b_secret',
      transactionRef: 'UTR_BRAVO_PRIVATE_77',
      verificationHistory: [
        { timestamp: nowIso, status: 'VERIFIED', actor: 'admin@booyah.test', note: 'Private note for Bravo' },
      ],
      createdAt: nowIso,
    };

    const regOtherC: Registration = {
      id: 'reg_mh_other_c',
      registrationCode: 'BYH-MH-C',
      tournamentId: tourOther.id,
      userId: playerC.id,
      teamId: null,
      teamName: 'TEAM CHARLIE',
      captainName: playerC.ign,
      captainUid: playerC.ffUid,
      roster: [{ userId: playerC.id, ign: playerC.ign, ffUid: playerC.ffUid, role: 'Captain' }],
      slotNumber: 1,
      status: 'Confirmed',
      paymentStatus: 'Verified',
      playerVerificationStatus: 'VERIFIED',
      teamApproved: true,
      paymentId: 'pay_mh_c',
      transactionRef: 'UTR_CHARLIE_88',
      createdAt: nowIso,
    };

    // Duplicate registration for migration audit
    const regOldDup1: Registration = {
      id: 'reg_old_dup_1',
      tournamentId: tourOldId,
      userId: playerB.id,
      teamId: null,
      teamName: 'OLD CHAMPIONS',
      roster: [{ userId: playerB.id, ign: playerB.ign, ffUid: playerB.ffUid, role: 'Captain' }],
      slotNumber: 1,
      status: 'Confirmed',
      paymentStatus: 'Free',
      paymentId: null,
      transactionRef: 'FREE-OLD-1',
      createdAt: nowIso,
    };
    const regOldDup2: Registration = {
      ...regOldDup1,
      id: 'reg_old_dup_2',
      slotNumber: null,
      status: 'Cancelled',
      transactionRef: 'FREE-OLD-DUP',
    };

    const oldPublishedResult: MatchResult = {
      id: 'res_old_99',
      tournamentId: tourOldId,
      matchId: matchOldId,
      registrationId: regOldDup1.id,
      userId: playerB.id,
      teamName: 'OLD CHAMPIONS',
      ign: playerB.ign,
      slotNumber: 1,
      placement: 1,
      kills: 8,
      killPoints: 8,
      positionPoints: 12,
      totalPoints: 20,
      screenshotData: null,
      status: 'Verified',
      verifiedBy: ownerAdminId,
      rejectionReason: null,
      submittedAt: nowIso,
      verifiedAt: nowIso,
    };

    db.tournaments.push(tourLifecycle, tourOther);
    db.tournament_matches.push(matchLifecycle, matchOther);
    db.registrations.push(regA, regB, regOtherC, regOldDup1, regOldDup2);
    db.results.push(oldPublishedResult);
    saveDb(db);

    const createdOwnerSession = createAdminSession(db.admin_accounts[0], 'firebase_owner_google', true);
    const ownerAdminToken = createdOwnerSession.token;
    const latestDb = getDb();
    if (latestDb.admin_sessions[0]) {
      latestDb.admin_sessions[0].reauthenticatedAt = Date.now();
      saveDb(latestDb);
    }

    // --- RULE 1A: Marking match Completed WITHOUT publishing results MUST NOT archive it ---
    const statusRes = await httpJson<{ match: TournamentMatch }>(
      baseUrl,
      `/admin/matches/${matchLifecycle.id}/lifecycle`,
      {
        method: 'POST',
        adminToken: ownerAdminToken,
        body: { toStatus: 'Completed', note: 'Lobby finished, awaiting result publication' },
      }
    );
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.match.status, 'Completed');
    assert.equal(Boolean(statusRes.data.match.isArchived), false, 'Completed match without results must NOT be archived');
    assert.equal(Boolean(statusRes.data.match.resultsPublished), false, 'resultsPublished must stay false');

    // Also verify unpublished completed match remains in admin unresolved queue and OUTSIDE match_history
    const adminHistBefore = await httpJson<{
      matchHistory: MatchHistoryEntry[];
      unresolvedCompletedMatches: TournamentMatch[];
    }>(baseUrl, '/admin/match-history', { adminToken: ownerAdminToken });
    assert.equal(adminHistBefore.status, 200);
    assert.equal(adminHistBefore.data.matchHistory.length, 0, 'No match must be in Match History before result publish');
    assert.equal(
      adminHistBefore.data.unresolvedCompletedMatches.some((m) => m.id === matchLifecycle.id),
      true,
      'Completed unpublished match must remain in Admin unresolvedCompletedMatches queue'
    );

    // Public overview & player dashboard must STILL keep active tournament visible (since results are not published yet)
    const pubBefore = await httpJson<{ tournaments: Tournament[]; matches: TournamentMatch[] }>(
      baseUrl,
      '/public/overview'
    );
    assert.equal(
      pubBefore.data.tournaments.some((t) => t.id === tourLifecycle.id),
      true,
      'Unpublished tournament remains visible prior to result publication'
    );

    // --- RULE 2: Run Safe Historical Migration while matchLifecycle is still Completed & Unpublished ---
    const migRes = await httpJson<{
      ok: boolean;
      report: ReturnType<typeof auditAndMigrateHistoricalData>;
      matchHistory: MatchHistoryEntry[];
    }>(baseUrl, '/admin/match-history/migrate', {
      method: 'POST',
      adminToken: ownerAdminToken,
    });
    assert.equal(migRes.status, 200);
    assert.equal(migRes.data.ok, true);
    assert.equal(
      migRes.data.report.successfullyMigrated.matchesToHistory,
      1,
      'Old verified completed tournament (matchOldId) must migrate to Match History'
    );
    assert.equal(
      migRes.data.report.unresolvedRecords.completedUnpublishedMatches.some((u) => u.matchId === matchLifecycle.id),
      true,
      'Completed match WITHOUT published results must remain in unresolvedRecords'
    );
    assert.equal(migRes.data.report.duplicatesIdentified.count, 1, 'Duplicate registration must be flagged');
    assert.equal(
      migRes.data.matchHistory.some((h) => h.matchId === matchLifecycle.id),
      false,
      'Migration must NOT move completed match without published results into Match History'
    );

    // Idempotent re-run produces identical single archive entry for m_old_published_99
    const migRes2 = await httpJson<{ ok: boolean; matchHistory: MatchHistoryEntry[] }>(
      baseUrl,
      '/admin/match-history/migrate',
      { method: 'POST', adminToken: ownerAdminToken }
    );
    assert.equal(migRes2.status, 200);
    assert.equal(
      migRes2.data.matchHistory.filter((h) => h.matchId === matchOldId).length,
      1,
      'Idempotent migration must not duplicate Match History records'
    );

    // Financial integrity check after migration
    const afterMigDb = getDb();
    assert.equal((afterMigDb.wallets || []).find((w) => w.userId === playerA.id)?.availableBalance, 750);
    assert.equal((afterMigDb.wallets || []).find((w) => w.userId === playerB.id)?.availableBalance, 1200);
    assert.equal(afterMigDb.payments.length, 1);
    assert.equal((afterMigDb.withdrawal_requests || []).length, 1);

    // --- RULE 1B: Admin publishes final results via bulk-results -> triggers archive to Match History ---
    const pubBulk = await httpJson<{
      match: TournamentMatch;
      tournament: Tournament;
      matchHistoryEntry: MatchHistoryEntry | null;
    }>(baseUrl, `/admin/matches/${matchLifecycle.id}/bulk-results`, {
      method: 'POST',
      adminToken: ownerAdminToken,
      body: {
        markMatchCompleted: true,
        publishLeaderboard: true,
        markTournamentCompleted: true,
        entries: [
          { registrationId: regA.id, kills: 6, placement: 1 },
          { registrationId: regB.id, kills: 2, placement: 2 },
        ],
      },
    });
    assert.equal(pubBulk.status, 200);
    assert.equal(pubBulk.data.match.isArchived, true);
    assert.equal(pubBulk.data.match.resultsPublished, true);
    assert.ok(pubBulk.data.matchHistoryEntry, 'bulk-results with publish must create MatchHistoryEntry');
    assert.equal(
      pubBulk.data.matchHistoryEntry!.participantUserIds?.includes(playerA.id),
      true,
      'participantUserIds must include Player A'
    );
    assert.equal(
      pubBulk.data.matchHistoryEntry!.participantUserIds?.includes(playerB.id),
      true,
      'participantUserIds must include Player B'
    );

    // --- RULE 4: Strict Visibility Rules across Public, Player Dashboard, Player Match History, and Admin ---
    const pubAfter = await httpJson<{
      tournaments: Tournament[];
      publicMatches: TournamentMatch[];
      featuredWinners: Array<{ tournamentId: string }>;
    }>(baseUrl, '/public/overview');
    assert.equal(
      pubAfter.data.tournaments.some((t) => t.id === tourLifecycle.id),
      false,
      'Archived published tournament must NOT appear on Player Homepage / Public Overview'
    );
    assert.equal(
      pubAfter.data.publicMatches.some((m) => m.id === matchLifecycle.id),
      false,
      'Archived published match must NOT appear in Public active/upcoming/live matches'
    );
    assert.equal(
      pubAfter.data.featuredWinners.some((w) => w.tournamentId === tourLifecycle.id),
      false,
      'Archived published tournament must NOT leak into featuredWinners'
    );

    const tourListAfter = await httpJson<{ tournaments: Tournament[] }>(baseUrl, '/tournaments');
    assert.equal(
      tourListAfter.data.tournaments.some((t) => t.id === tourLifecycle.id),
      false,
      'Archived published tournament must NOT appear in /api/tournaments'
    );

    const dashA = await httpJson<{
      registrations: Registration[];
      matchHistory: MatchHistoryEntry[];
    }>(baseUrl, '/player/dashboard', { token: tokenA });
    assert.equal(dashA.status, 200);
    assert.equal(
      dashA.data.registrations.some((r) => r.tournamentId === tourLifecycle.id),
      false,
      'Archived registration must NOT remain in active Player Dashboard registrations'
    );
    assert.equal(
      dashA.data.matchHistory.some((h) => h.matchId === matchLifecycle.id),
      true,
      'Player A sees their own archived match in dashboard matchHistory'
    );
    assert.equal(
      dashA.data.matchHistory.some((h) => h.matchId === matchOldId),
      false,
      'Player A must NOT see matches they did not participate in'
    );

    // Verify private fields of other squads (Team Bravo) are stripped for Player A
    const entryForA = dashA.data.matchHistory.find((h) => h.matchId === matchLifecycle.id)!;
    assert.equal((entryForA.registrations || []).length, 0, 'Player view must omit full registrations list');
    const bravoRowForA = entryForA.players.find((p) => p.teamName === 'TEAM BRAVO')!;
    assert.equal(bravoRowForA.paymentId ?? null, null, 'Other team paymentId must be hidden from Player A');
    assert.equal(bravoRowForA.transactionRef ?? null, null, 'Other team transactionRef must be hidden from Player A');
    assert.equal(
      bravoRowForA.verificationHistory,
      undefined,
      'Other team verificationHistory must be hidden from Player A'
    );
    const alphaRowForA = entryForA.players.find((p) => p.teamName === 'TEAM ALPHA')!;
    assert.equal(alphaRowForA.transactionRef, 'UTR9988776655', 'Own transactionRef preserved for Player A');

    // Unauthenticated access to /api/match-history is rejected
    const unauthHist = await httpJson<{ error: string }>(baseUrl, '/match-history');
    assert.equal(unauthHist.status, 401);

    // Player C (did NOT play in matchLifecycle) gets 403 on /api/match-history/:id
    const forbiddenHist = await httpJson<{ error: string }>(
      baseUrl,
      `/match-history/hist_${matchLifecycle.id}`,
      { token: tokenC }
    );
    assert.equal(forbiddenHist.status, 403, 'Non-participant player must receive 403 on match history detail');

    // Admin overview removes archived tournament/match/regs from active queues while keeping unresolved matchOther
    const adminOverview = await httpJson<{
      tournaments: Tournament[];
      matches: TournamentMatch[];
      registrations: Registration[];
      results: MatchResult[];
      matchHistory: MatchHistoryEntry[];
      unresolvedCompletedMatches: TournamentMatch[];
    }>(baseUrl, '/admin/overview', { adminToken: ownerAdminToken });
    assert.equal(adminOverview.status, 200);
    assert.equal(
      adminOverview.data.tournaments.some((t) => t.id === tourLifecycle.id),
      false,
      'Published tournament removed from active Admin tournament management'
    );
    assert.equal(
      adminOverview.data.matches.some((m) => m.id === matchLifecycle.id),
      false,
      'Published match removed from active Admin match management'
    );
    assert.equal(
      adminOverview.data.registrations.some((r) => r.tournamentId === tourLifecycle.id),
      false,
      'Published match registrations removed from active verification/confirmed teams/slots'
    );
    assert.equal(
      adminOverview.data.unresolvedCompletedMatches.some((m) => m.id === matchOther.id),
      true,
      'Unpublished completed matchOther remains in Admin unresolvedCompletedMatches'
    );
    const adminEntry = adminOverview.data.matchHistory.find((h) => h.matchId === matchLifecycle.id)!;
    assert.ok(adminEntry, 'Admin sees complete historical record in matchHistory');
    assert.equal((adminEntry.registrations || []).length >= 2, true, 'Admin preserves full registration records');
    const bravoRowForAdmin = adminEntry.players.find((p) => p.teamName === 'TEAM BRAVO')!;
    assert.equal(bravoRowForAdmin.transactionRef, 'UTR_BRAVO_PRIVATE_77');

    // Publish tournament 2 via declare-winners -> Verify declare-winners also archives + preserves championTeam
    const decRes = await httpJson<{
      tournament: Tournament;
      archivedHistoryEntries: MatchHistoryEntry[];
    }>(baseUrl, `/admin/tournaments/${tourOther.id}/declare-winners`, {
      method: 'POST',
      adminToken: ownerAdminToken,
      body: {
        firstTeam: 'TEAM CHARLIE',
        markCompleted: true,
        publishLeaderboard: true,
      },
    });
    assert.equal(decRes.status, 200);
    assert.equal(decRes.data.tournament.isArchived, true);
    assert.equal(decRes.data.archivedHistoryEntries.length, 1);

    // Player C now sees their archived match in /api/player/match-history
    const histC = await httpJson<{ matchHistory: MatchHistoryEntry[] }>(
      baseUrl,
      '/player/match-history',
      { token: tokenC }
    );
    assert.equal(histC.status, 200);
    assert.equal(histC.data.matchHistory.length, 1);
    assert.equal(histC.data.matchHistory[0].matchId, matchOther.id);

    // Unused tokenB sanity check via /player/match-history
    const histB = await httpJson<{ matchHistory: MatchHistoryEntry[] }>(
      baseUrl,
      '/player/match-history',
      { token: tokenB }
    );
    assert.equal(histB.status, 200);
    assert.equal(histB.data.matchHistory.some((h) => h.matchId === matchLifecycle.id), true);
  } finally {
    server?.close();
    if (originalDbBytes !== null) {
      fs.writeFileSync(DB_PATH, originalDbBytes, 'utf8');
    }
  }
});

test('2. Frontend UI Strict Visibility & Removal Assertions', () => {
  const homeTsx = fs.readFileSync(path.resolve(process.cwd(), 'src/components/HomeView.tsx'), 'utf8');
  assert.equal(
    homeTsx.includes('COMPLETED TOURNAMENTS'),
    false,
    'HomeView must not display completed tournaments or historical archive section'
  );
  assert.equal(
    homeTsx.includes('!t.isArchived && !t.resultsPublished'),
    true,
    'HomeView must strictly filter out archived/result-published tournaments'
  );

  const toursTsx = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TournamentsView.tsx'), 'utf8');
  assert.equal(
    toursTsx.includes('if (t.isArchived || t.resultsPublished) return false;'),
    true,
    'TournamentsView must exclude archived/result-published tournaments'
  );

  const dashTsx = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PlayerDashboardView.tsx'), 'utf8');
  assert.equal(
    dashTsx.includes('activeRegistrations'),
    true,
    'PlayerDashboardView must exclude archived registrations from active cards and credentials'
  );

  const histTabTsx = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/player/PlayerMatchHistoryTab.tsx'),
    'utf8'
  );
  assert.equal(
    histTabTsx.includes('All Completed Matches'),
    false,
    'PlayerMatchHistoryTab must not expose All Completed Matches option'
  );
  assert.equal(
    histTabTsx.includes('ownMatchHistory'),
    true,
    'PlayerMatchHistoryTab must scope visible history strictly to the logged-in player'
  );

  const adminHistTsx = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/admin/SectionMatchHistoryArchive.tsx'),
    'utf8'
  );
  assert.equal(adminHistTsx.includes('data.matchHistory'), true);
  assert.equal(adminHistTsx.includes('unresolvedCompletedMatches'), true);
  assert.equal(adminHistTsx.includes('/api/admin/match-history/migrate'), true);
});
