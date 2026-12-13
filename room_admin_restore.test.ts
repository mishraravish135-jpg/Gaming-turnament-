import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { createApiRouter } from './server/routes.ts';
import { getDb, reloadDbFromDisk, sanitizeTournamentForPublic, saveDb } from './server/db.ts';
import {
  AUTHORIZED_OWNER_EMAIL,
  createAdminSession,
  hasAdminSection,
  hashPassword,
  signToken,
} from './server/auth.ts';
import type { AdminAccount, AdminSectionId, Registration, Tournament, User } from './server/types.ts';
import {
  computeEffectiveRoomStatus,
  evaluateTournamentRoomEligibility,
  evaluateTournamentRoomRelease,
} from './src/lib/roomSecurity.ts';

const DB_PATH = path.resolve(process.cwd(), 'data/booyah_arena_db.json');

test('Unit: roomSecurity helpers enforce schedule, unpublish, and player eligibility gates', () => {
  const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const pastIso = new Date(Date.now() - 60 * 1000).toISOString();

  assert.strictEqual(computeEffectiveRoomStatus('Published', pastIso, true), 'Published');
  assert.strictEqual(computeEffectiveRoomStatus('Scheduled', futureIso, true), 'Scheduled');
  assert.strictEqual(computeEffectiveRoomStatus('Scheduled', pastIso, true), 'Published');
  assert.strictEqual(computeEffectiveRoomStatus('Unpublished', pastIso, true), 'Unpublished');
  assert.strictEqual(computeEffectiveRoomStatus('Published', pastIso, false), 'Unpublished');

  const futureRelease = evaluateTournamentRoomRelease(
    {
      status: 'Upcoming',
      roomStatus: 'Scheduled',
      roomPublishAt: futureIso,
      roomUnlockAtMs: new Date(futureIso).getTime(),
      hasCredentialsSet: true,
    },
    true
  );
  assert.strictEqual(futureRelease.released, false);
  assert.strictEqual(futureRelease.statusCode, 403);
  assert.strictEqual(futureRelease.effectiveStatus, 'Scheduled');

  const pastRelease = evaluateTournamentRoomRelease(
    {
      status: 'Upcoming',
      roomStatus: 'Scheduled',
      roomPublishAt: pastIso,
      roomUnlockAtMs: new Date(pastIso).getTime(),
      hasCredentialsSet: true,
    },
    true
  );
  assert.strictEqual(pastRelease.released, true);
  assert.strictEqual(pastRelease.effectiveStatus, 'Published');

  const unpublishedRelease = evaluateTournamentRoomRelease(
    {
      status: 'Upcoming',
      roomStatus: 'Unpublished',
      roomPublishAt: pastIso,
      roomUnlockAtMs: null,
      hasCredentialsSet: true,
    },
    true
  );
  assert.strictEqual(unpublishedRelease.released, false);
  assert.strictEqual(unpublishedRelease.statusCode, 403);

  const tourMeta = { status: 'Upcoming' as const, entryType: 'Paid' as const };
  assert.strictEqual(evaluateTournamentRoomEligibility(tourMeta, null).eligible, false);
  assert.strictEqual(
    evaluateTournamentRoomEligibility(tourMeta, {
      status: 'Pending Verification',
      paymentStatus: 'Pending',
      teamApproved: false,
    } as never).eligible,
    false
  );
  assert.strictEqual(
    evaluateTournamentRoomEligibility(tourMeta, {
      status: 'Waitlisted',
      paymentStatus: 'Verified',
      teamApproved: true,
    } as never).eligible,
    false
  );
  assert.strictEqual(
    evaluateTournamentRoomEligibility(tourMeta, {
      status: 'Confirmed',
      paymentStatus: 'Verified',
      teamApproved: false,
    } as never).eligible,
    false
  );
  assert.strictEqual(
    evaluateTournamentRoomEligibility(tourMeta, {
      status: 'Confirmed',
      paymentStatus: 'Verified',
      teamApproved: true,
      playerVerificationStatus: 'VERIFIED',
    } as never).eligible,
    true
  );
});

test('Integration: Simplified Room Publishing + Zero-Leak + Admin Suspend/Revoke/Restore', async (t) => {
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

  const ownerId = 'adm_test_owner_01';
  const subAdminId = 'adm_test_sub_01';
  const noRoomAdminId = 'adm_test_noroom_01';
  const confirmedPlayerId = 'usr_test_confirmed_01';
  const pendingPlayerId = 'usr_test_pending_01';
  const unbookedPlayerId = 'usr_test_unbooked_01';
  const tourId = 'trn_test_room_direct_01';

  db.admin_accounts = db.admin_accounts.filter(
    (a) => a.id !== ownerId && a.id !== subAdminId && a.id !== noRoomAdminId
  );

  const allPerms: AdminSectionId[] = [
    '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15',
  ];

  const ownerAdmin: AdminAccount = {
    id: ownerId,
    uid: 'uid_test_owner_01',
    displayName: 'Test Owner',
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
  const subAdmin: AdminAccount = {
    id: subAdminId,
    uid: 'uid_test_sub_01',
    displayName: 'Room Manager Admin',
    email: 'roommgr_test@booyah.local',
    passwordHash: hashPassword('RoomAdmin!123'),
    role: 'admin',
    isOwner: false,
    permissions: ['01', '03', '05', '13'],
    active: true,
    status: 'active',
    grantedBy: ownerId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const noRoomAdmin: AdminAccount = {
    id: noRoomAdminId,
    uid: 'uid_test_noroom_01',
    displayName: 'Finance Only Admin',
    email: 'finonly_test@booyah.local',
    passwordHash: hashPassword('FinAdmin!123'),
    role: 'admin',
    isOwner: false,
    permissions: ['01', '07', '08'],
    active: true,
    status: 'active',
    grantedBy: ownerId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.admin_accounts.push(ownerAdmin, subAdmin, noRoomAdmin);
  saveDb(db);

  const ownerToken = createAdminSession(ownerAdmin, 'owner_configured_password', true).token;
  const subToken = createAdminSession(subAdmin, 'owner_configured_password', false).token;
  const noRoomToken = createAdminSession(noRoomAdmin, 'owner_configured_password', false).token;

  for (const uid of [confirmedPlayerId, pendingPlayerId, unbookedPlayerId]) {
    db.users = db.users.filter((u) => u.id !== uid);
    const playerUser: User = {
      id: uid,
      booyahId: `BY-${uid.slice(-4).toUpperCase()}`,
      walletId: `WAL-${uid.slice(-4).toUpperCase()}`,
      email: `${uid}@booyah.local`,
      passwordHash: hashPassword('Player!123'),
      role: 'player',
      status: 'active',
      ign: `IGN_${uid}`,
      ffUid: '1234567890',
      avatarUrl: '',
      rankLevel: 'Diamond I',
      pointsBalance: 0,
      walletBalance: 500,
      referralCode: `REF${uid.slice(-4).toUpperCase()}`,
      referredBy: null,
      badges: [],
      stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
      lastDailyClaimAt: null,
      createdAt: nowIso,
    };
    db.users.push(playerUser);
  }

  db.tournaments = db.tournaments.filter((tr) => tr.id !== tourId);
  const tournament: Tournament = {
    id: tourId,
    title: 'Direct Room Test Cup',
    description: 'No matches needed',
    mode: 'Squad',
    gameMode: 'Battle Royale',
    map: 'Bermuda',
    entryType: 'Paid',
    entryFee: 50,
    prizePool: 1000,
    winnerPrize: 1000,
    maxSlots: 12,
    startTime: new Date(Date.now() + 3600_000).toISOString(),
    registrationOpenAt: pastNowIso(),
    registrationDeadline: new Date(Date.now() + 1800_000).toISOString(),
    status: 'Upcoming',
    roomStatus: 'Unpublished',
    roomPublishAt: null,
    roomUnlockAtMs: null,
    hasCredentialsSet: false,
    roomRevealMinutesBefore: 15,
    killPointValue: 1,
    positionPoints: { '1': 12 },
    tieBreakers: ['wins', 'kills'],
    featured: false,
    bannerUrl: '',
    rules: ['Fair play'],
    prizeDistribution: { first: 1000, second: 0, third: 0, mvp: 0, winnerPrize: 1000 },
    createdBy: ownerId,
    createdAt: nowIso,
    updatedAt: nowIso,
    isDeleted: false,
  };
  db.tournaments.push(tournament);

  // Explicitly ensure ZERO matches exist for this tournament
  db.tournament_matches = db.tournament_matches.filter((m) => m.tournamentId !== tourId);

  db.registrations = db.registrations.filter((r) => r.tournamentId !== tourId);
  const confirmedReg: Registration = {
    id: 'reg_test_confirmed_01',
    tournamentId: tourId,
    userId: confirmedPlayerId,
    teamId: null,
    teamName: 'Alpha Verified',
    captainName: 'AlphaCap',
    captainUid: '11111111',
    roster: [{ ign: 'AlphaCap', ffUid: '11111111', role: 'Captain' }],
    slotNumber: 1,
    status: 'Confirmed',
    paymentStatus: 'Verified',
    paymentId: 'pay_test_01',
    teamApproved: true,
    playerVerificationStatus: 'VERIFIED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const pendingReg: Registration = {
    id: 'reg_test_pending_01',
    tournamentId: tourId,
    userId: pendingPlayerId,
    teamId: null,
    teamName: 'Beta Pending',
    captainName: 'BetaCap',
    captainUid: '22222222',
    roster: [{ ign: 'BetaCap', ffUid: '22222222', role: 'Captain' }],
    slotNumber: 2,
    status: 'Pending Verification',
    paymentStatus: 'Pending',
    paymentId: null,
    teamApproved: false,
    playerVerificationStatus: 'PENDING',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.registrations.push(confirmedReg, pendingReg);
  saveDb(db);

  const confirmedToken = signToken(confirmedPlayerId, 'player');
  const pendingToken = signToken(pendingPlayerId, 'player');
  const unbookedToken = signToken(unbookedPlayerId, 'player');

  // 1. Sub-admin without section '05' is rejected (HTTP 403)
  const deniedAdminRes = await fetch(`${baseUrl}/admin/tournaments/${tourId}/room-credentials`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${noRoomToken}`,
    },
    body: JSON.stringify({
      mode: 'publish_now',
      roomId: 'ROOM888',
      roomPassword: 'PASS1',
    }),
  });
  assert.strictEqual(deniedAdminRes.status, 403);

  // 2. Direct tournament room publishing works WITHOUT any match in tournament_matches
  const publishRes = await fetch(`${baseUrl}/admin/tournaments/${tourId}/room-credentials`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subToken}`,
    },
    body: JSON.stringify({
      mode: 'publish_now',
      roomId: '99887766',
      roomPassword: 'BOOYAH99',
    }),
  });
  assert.strictEqual(publishRes.status, 200);
  const publishJson = (await publishRes.json()) as {
    credentials: { roomId: string; roomPassword: string; roomStatus: string };
  };
  assert.strictEqual(publishJson.credentials.roomId, '99887766');
  assert.strictEqual(publishJson.credentials.roomStatus, 'Published');
  assert.strictEqual(
    getDb().tournament_matches.filter((m) => m.tournamentId === tourId).length,
    0
  );

  // 3. Public listings NEVER expose roomId or roomPassword
  const publicTour = sanitizeTournamentForPublic(
    getDb().tournaments.find((tr) => tr.id === tourId)! as never
  );
  assert.strictEqual('roomId' in publicTour, false);
  assert.strictEqual('roomPassword' in publicTour, false);

  const pubApiRes = await fetch(`${baseUrl}/tournaments/${tourId}`);
  const pubApiJson = (await pubApiRes.json()) as { tournament: Record<string, unknown> };
  assert.strictEqual(pubApiJson.tournament.roomId, undefined);
  assert.strictEqual(pubApiJson.tournament.roomPassword, undefined);

  // 4. Confirmed + Approved player receives credentials; Pending & Unbooked & Unauthed get 403/401
  const confCredRes = await fetch(`${baseUrl}/tournaments/${tourId}/credentials`, {
    headers: { Authorization: `Bearer ${confirmedToken}` },
  });
  assert.strictEqual(confCredRes.status, 200);
  const confCredJson = (await confCredRes.json()) as {
    roomId: string;
    roomPassword: string;
    slotNumber: number;
  };
  assert.strictEqual(confCredJson.roomId, '99887766');
  assert.strictEqual(confCredJson.roomPassword, 'BOOYAH99');
  assert.strictEqual(confCredJson.slotNumber, 1);

  const pendCredRes = await fetch(`${baseUrl}/tournaments/${tourId}/credentials`, {
    headers: { Authorization: `Bearer ${pendingToken}` },
  });
  assert.strictEqual(pendCredRes.status, 403);

  const unbookedCredRes = await fetch(`${baseUrl}/tournaments/${tourId}/credentials`, {
    headers: { Authorization: `Bearer ${unbookedToken}` },
  });
  assert.strictEqual(unbookedCredRes.status, 403);

  const anonCredRes = await fetch(`${baseUrl}/tournaments/${tourId}/credentials`);
  assert.strictEqual(anonCredRes.status, 401);

  // Player dashboard reflects unlocked tournamentRoom without matches
  const dashRes = await fetch(`${baseUrl}/player/dashboard`, {
    headers: { Authorization: `Bearer ${confirmedToken}` },
  });
  assert.strictEqual(dashRes.status, 200);
  const dashJson = (await dashRes.json()) as {
    registrations: Array<{
      tournamentId: string;
      tournamentRoom?: { roomUnlocked: boolean; roomId?: string; roomPassword?: string } | null;
    }>;
  };
  const dashReg = dashJson.registrations.find((r) => r.tournamentId === tourId);
  assert.strictEqual(dashReg?.tournamentRoom?.roomUnlocked, true);
  assert.strictEqual(dashReg?.tournamentRoom?.roomId, '99887766');

  // 5. Schedule release for future blocks even Confirmed player, Update Time to past re-unlocks
  const futureTime = new Date(Date.now() + 2 * 3600_000).toISOString();
  const schedRes = await fetch(`${baseUrl}/admin/tournaments/${tourId}/room-credentials`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subToken}`,
    },
    body: JSON.stringify({
      mode: 'schedule',
      roomId: '99887766',
      roomPassword: 'BOOYAH99',
      roomPublishAt: futureTime,
    }),
  });
  assert.strictEqual(schedRes.status, 200);

  const lockedSchedCredRes = await fetch(`${baseUrl}/tournaments/${tourId}/credentials`, {
    headers: { Authorization: `Bearer ${confirmedToken}` },
  });
  assert.strictEqual(lockedSchedCredRes.status, 403);

  const updateTimePast = new Date(Date.now() - 10_000).toISOString();
  const updateTimeRes = await fetch(`${baseUrl}/admin/tournaments/${tourId}/room-credentials`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subToken}`,
    },
    body: JSON.stringify({
      mode: 'update_time',
      roomPublishAt: updateTimePast,
    }),
  });
  assert.strictEqual(updateTimeRes.status, 200);

  const unlockedAfterTimeRes = await fetch(`${baseUrl}/tournaments/${tourId}/credentials`, {
    headers: { Authorization: `Bearer ${confirmedToken}` },
  });
  assert.strictEqual(unlockedAfterTimeRes.status, 200);

  // 6. Unpublish hides credentials immediately
  const unpubRes = await fetch(`${baseUrl}/admin/tournaments/${tourId}/room-credentials`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subToken}`,
    },
    body: JSON.stringify({ mode: 'unpublish' }),
  });
  assert.strictEqual(unpubRes.status, 200);

  const blockedAfterUnpub = await fetch(`${baseUrl}/tournaments/${tourId}/credentials`, {
    headers: { Authorization: `Bearer ${confirmedToken}` },
  });
  assert.strictEqual(blockedAfterUnpub.status, 403);

  // 7. Admin Suspend -> Unsuspend preserves permissions & blocks/restores access
  const suspendRes = await fetch(`${baseUrl}/admin/admins/${subAdminId}/suspend`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({}),
  });
  assert.strictEqual(suspendRes.status, 200);
  const suspendedRecord = getDb().admin_accounts.find((a) => a.id === subAdminId)!;
  assert.strictEqual(suspendedRecord.status, 'suspended');
  assert.strictEqual(suspendedRecord.active, false);
  assert.deepStrictEqual(suspendedRecord.permissions, ['01', '03', '05', '13']);
  assert.strictEqual(hasAdminSection(suspendedRecord, '05'), false);

  const suspendedLoginRes = await fetch(`${baseUrl}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'roommgr_test@booyah.local',
      password: 'RoomAdmin!123',
    }),
  });
  assert.strictEqual(suspendedLoginRes.status, 403);
  const suspendedLoginJson = (await suspendedLoginRes.json()) as { code: string };
  assert.strictEqual(suspendedLoginJson.code, 'ADMIN_SUSPENDED');

  // Old session token must be rejected
  const staleSessionRes = await fetch(`${baseUrl}/admin/tournaments/${tourId}/room-credentials`, {
    headers: { Authorization: `Bearer ${subToken}` },
  });
  assert.strictEqual(staleSessionRes.status, 401);

  const unsuspendRes = await fetch(`${baseUrl}/admin/admins/${subAdminId}/unsuspend`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({}),
  });
  assert.strictEqual(unsuspendRes.status, 200);
  const unsuspendedRecord = getDb().admin_accounts.find((a) => a.id === subAdminId)!;
  assert.strictEqual(unsuspendedRecord.status, 'active');
  assert.strictEqual(unsuspendedRecord.active, true);
  assert.deepStrictEqual(unsuspendedRecord.permissions, ['01', '03', '05', '13']);
  assert.strictEqual(hasAdminSection(unsuspendedRecord, '05'), true);

  // 8. Admin Revoke -> Restore Access keeps record intact + preserves role & permissions + restores login
  const revokeRes = await fetch(`${baseUrl}/admin/admins/${subAdminId}/revoke`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({}),
  });
  assert.strictEqual(revokeRes.status, 200);
  const revokedRecord = getDb().admin_accounts.find((a) => a.id === subAdminId);
  assert.ok(revokedRecord, 'Revoked admin record must NOT be deleted');
  assert.strictEqual(revokedRecord.status, 'revoked');
  assert.strictEqual(revokedRecord.active, false);
  assert.ok(revokedRecord.revokedAt);
  assert.strictEqual(revokedRecord.isOwner, false);

  const revokedLoginRes = await fetch(`${baseUrl}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'roommgr_test@booyah.local',
      password: 'RoomAdmin!123',
    }),
  });
  assert.strictEqual(revokedLoginRes.status, 403);
  const revokedLoginJson = (await revokedLoginRes.json()) as { code: string };
  assert.strictEqual(revokedLoginJson.code, 'ADMIN_REVOKED');

  const restoreRes = await fetch(`${baseUrl}/admin/admins/${subAdminId}/restore`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({}),
  });
  assert.strictEqual(restoreRes.status, 200);
  const restoredRecord = getDb().admin_accounts.find((a) => a.id === subAdminId)!;
  assert.strictEqual(restoredRecord.status, 'active');
  assert.strictEqual(restoredRecord.active, true);
  assert.strictEqual(restoredRecord.role, 'admin');
  assert.deepStrictEqual(restoredRecord.permissions, ['01', '03', '05', '13']);
  assert.ok(restoredRecord.restoredAt);

  const restoredLoginRes = await fetch(`${baseUrl}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'roommgr_test@booyah.local',
      password: 'RoomAdmin!123',
    }),
  });
  assert.strictEqual(restoredLoginRes.status, 200);
  const restoredLoginJson = (await restoredLoginRes.json()) as {
    token: string;
    admin: { status: string; permissions: string[]; isOwner: boolean };
  };
  assert.ok(restoredLoginJson.token);
  assert.strictEqual(restoredLoginJson.admin.status, 'active');
  assert.strictEqual(restoredLoginJson.admin.isOwner, false);
  assert.deepStrictEqual(restoredLoginJson.admin.permissions, ['01', '03', '05', '13']);
});

function pastNowIso(): string {
  return new Date(Date.now() - 3600_000).toISOString();
}
