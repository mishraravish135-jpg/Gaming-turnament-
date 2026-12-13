import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildOfficialPaymentForPlayerTournament,
  canPlayerRegisterForTournament,
  hashPrivateAccessCode,
  normalizePrivateAccessCode,
  sanitizeTournamentFromRequest,
  validatePlayerTournamentRequestInput,
} from './src/lib/playerTournamentEngine';
import type {
  PaymentSettings,
  PlayerCreatedTournament,
  PlayerTournamentInvitation,
  PlayerTournamentRequest,
} from './src/types';

test('Player tournament request validation enforces limits, custom format, private code, and time windows', () => {
  const invalidShort = validatePlayerTournamentRequestInput({
    title: 'AB',
    teamMode: 'Squad',
    matchFormat: 'Custom',
    customFormatLabel: '',
    maxParticipants: 1,
    entryType: 'Paid',
    entryFee: 0,
    visibility: 'Private',
    privateAccessCode: '12',
    startTime: '2026-12-20T18:00:00.000Z',
    registrationCloseTime: '2026-12-20T19:00:00.000Z',
  });
  assert.equal(invalidShort.valid, false);
  assert.ok(invalidShort.errors.length >= 4);

  const valid = validatePlayerTournamentRequestInput({
    title: 'Sunday Booyah Scrims',
    teamMode: 'Squad',
    matchFormat: '4v4',
    maxParticipants: 16,
    entryType: 'Paid',
    entryFee: 50,
    prizePool: 1500,
    visibility: 'Private',
    privateAccessCode: 'VIP2026',
    startTime: '2026-12-20T18:00:00.000Z',
    registrationCloseTime: '2026-12-20T17:00:00.000Z',
  });
  assert.equal(valid.valid, true);
});

test('Private access code normalization & hashing isolates plaintext from public records', async () => {
  assert.equal(normalizePrivateAccessCode('  byh vip-1 '), 'BYHVIP-1');
  const h1 = await hashPrivateAccessCode(' byh vip-1 ');
  const h2 = await hashPrivateAccessCode('BYHVIP-1');
  assert.equal(h1, h2);
  assert.ok(h1.length >= 16);
  assert.notEqual(h1, 'BYHVIP-1');
});

test('Sanitize tournament from request strips plaintext private code & allows admin fee overrides', async () => {
  const codeHash = await hashPrivateAccessCode('SECRET-99');
  const req: PlayerTournamentRequest = {
    id: 'ptr_1',
    requestType: 'create',
    creatorUserId: 'uid_creator_1',
    creatorIgn: 'Striker',
    creatorFfUid: '1234567890',
    creatorBooyahId: 'BYH-111111',
    title: 'Creator Invitational',
    bannerUrl: '/banner.jpg',
    gameId: 'freefire',
    gameMode: 'Clash Squad',
    teamMode: 'Squad',
    matchFormat: '4v4',
    maxParticipants: 8,
    tournamentDate: '2026-12-25',
    startTime: '2026-12-25T15:00:00.000Z',
    registrationCloseTime: '2026-12-25T14:00:00.000Z',
    entryType: 'Paid',
    entryFee: 50,
    prizePool: 1000,
    firstPrize: 700,
    secondPrize: 300,
    perKillReward: 10,
    description: 'Fair play tournament',
    rules: 'No emulators',
    visibility: 'Private',
    privateAccessCode: 'SECRET-99',
    privateAccessCodeHash: codeHash,
    status: 'Pending',
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
  };

  const tour = sanitizeTournamentFromRequest({
    request: req,
    tournamentId: 'pct_1',
    approvedBy: 'owner@booyaharena.com',
    publishImmediately: true,
    overrides: { entryFee: 60, prizePool: 1200 },
    nowIso: '2026-12-11T00:00:00.000Z',
  });

  assert.equal(tour.id, 'pct_1');
  assert.equal(tour.published, true);
  assert.equal(tour.status, 'Published');
  assert.equal(tour.entryFee, 60);
  assert.equal(tour.prizePool, 1200);
  assert.equal(tour.privateAccessCodeHash, codeHash);
  assert.equal('privateAccessCode' in tour, false);
});

test('Private tournament registration enforces code hash or invitation and rejects unauthorized players', async () => {
  const codeHash = await hashPrivateAccessCode('ALPHA77');
  const tour: PlayerCreatedTournament = {
    id: 'pct_priv',
    requestId: 'ptr_priv',
    creatorUserId: 'uid_host',
    creatorIgn: 'HostPro',
    creatorFfUid: '1122334455',
    creatorBooyahId: 'BYH-222222',
    title: 'VIP Clash',
    bannerUrl: '',
    gameId: 'freefire',
    gameMode: 'Clash Squad',
    teamMode: 'Squad',
    matchFormat: '4v4',
    maxParticipants: 8,
    confirmedCount: 2,
    pendingCount: 0,
    tournamentDate: '2026-12-30',
    startTime: '2099-12-30T15:00:00.000Z',
    registrationCloseTime: '2099-12-30T14:00:00.000Z',
    entryType: 'Free',
    entryFee: 0,
    prizePool: 500,
    firstPrize: 500,
    secondPrize: 0,
    perKillReward: 0,
    description: '',
    rules: '',
    visibility: 'Private',
    privateAccessCodeHash: codeHash,
    status: 'Published',
    published: true,
    approvedBy: 'admin@booyaharena.com',
    approvedAt: '2026-12-11T00:00:00.000Z',
    totalEntryCollected: 0,
    roomStatus: 'Unpublished',
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: '2026-12-11T00:00:00.000Z',
  };

  const blocked = canPlayerRegisterForTournament({ tournament: tour });
  assert.equal(blocked.allowed, false);

  const allowedByCode = canPlayerRegisterForTournament({
    tournament: tour,
    accessCodeHashUsed: codeHash,
  });
  assert.equal(allowedByCode.allowed, true);

  const validInvite: PlayerTournamentInvitation = {
    id: 'inv_1',
    inviteType: 'tournament',
    tournamentId: 'pct_priv',
    creatorUserId: 'uid_host',
    senderUserId: 'uid_host',
    senderIgn: 'HostPro',
    inviteeUserId: 'uid_guest',
    inviteeIdentifier: 'BYH-333333',
    inviteeIgn: 'Guest',
    role: 'Player',
    status: 'Accepted',
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: '2026-12-11T00:00:00.000Z',
  };
  const allowedByInvite = canPlayerRegisterForTournament({
    tournament: tour,
    invitation: validInvite,
  });
  assert.equal(allowedByInvite.allowed, true);
});

test('Paid entries strictly route to Official BOOYAH ARENA UPI in Pending state', () => {
  const officialSettings: PaymentSettings = {
    upiId: 'official.booyah@okaxis',
    qrCodeUrl: '',
    paymentInstructions: 'Pay to Official BOOYAH ARENA',
    upiPaymentEnabled: true,
    updatedAt: '2026-12-11T00:00:00.000Z',
    updatedBy: 'admin',
  };
  const tour = {
    id: 'pct_paid',
    title: 'Paid Cup',
    creatorUserId: 'uid_creator',
    entryFee: 100,
  } as PlayerCreatedTournament;

  assert.throws(() =>
    buildOfficialPaymentForPlayerTournament({
      paymentId: 'pay_1',
      tournament: tour,
      registrationId: 'reg_1',
      payerUserId: 'uid_payer',
      payerIgn: 'PayerOne',
      teamName: 'Team Alpha',
      paymentSettings: officialSettings,
      gatewayMethod: 'UPI',
      transactionRef: '123',
      nowIso: '2026-12-11T00:00:00.000Z',
    })
  );

  const payDoc = buildOfficialPaymentForPlayerTournament({
    paymentId: 'pay_2',
    tournament: tour,
    registrationId: 'reg_1',
    payerUserId: 'uid_payer',
    payerIgn: 'PayerOne',
    teamName: 'Team Alpha',
    paymentSettings: officialSettings,
    gatewayMethod: 'QR Code',
    transactionRef: 'UTR9988776655',
    nowIso: '2026-12-11T00:00:00.000Z',
  });
  assert.equal(payDoc.officialUpiId, 'official.booyah@okaxis');
  assert.equal(payDoc.status, 'Pending');
  assert.equal(payDoc.amount, 100);
});

test('Security rules and UI wiring include all player-tournament collections, blind code index, and Admin/Player portals', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  for (const col of [
    'player_tournament_requests',
    'player_created_tournaments',
    'player_private_codes',
    'player_tournament_registrations',
    'player_tournament_invitations',
    'player_tournament_payments',
    'player_tournament_results',
  ]) {
    assert.ok(rulesText.includes(`match /${col}/`), `Missing security rule block for ${col}`);
  }
  assert.ok(rulesText.includes("incoming().prizePayoutStatus == 'Pending Admin Payout'"));
  assert.ok(rulesText.includes("function isValidPlayerPrivateCode(data)"));
  assert.ok(
    !rulesText.includes("resource.data.visibility == 'Private'"),
    'Private player tournaments must NEVER be broadly listable by signed-in users'
  );
  assert.ok(
    rulesText.includes("player_private_codes/$(incoming().accessCodeHashUsed)).data.active == true"),
    'Registration must validate private access code against player_private_codes blind index'
  );
  assert.ok(
    rulesText.includes(".data.status == 'Accepted'"),
    'Private invitation registration must enforce Accepted status'
  );

  const playerDash = fs.readFileSync(path.resolve('src/components/PlayerDashboardView.tsx'), 'utf8');
  assert.ok(playerDash.includes('create_tournament'));
  assert.ok(playerDash.includes('Create Your Own Tournament'));
  assert.ok(playerDash.includes('PlayerTournamentCreatorHub'));

  const creatorHub = fs.readFileSync(path.resolve('src/components/player/PlayerTournamentCreatorHub.tsx'), 'utf8');
  assert.ok(creatorHub.includes('unlockPrivatePlayerTournamentByCode'));

  const adminPanel = fs.readFileSync(path.resolve('src/components/AdminPanelView.tsx'), 'utf8');
  const adminShell = fs.readFileSync(path.resolve('src/admin-portal/AdminWorkspaceShell.tsx'), 'utf8');
  assert.ok(adminPanel.includes('SectionPlayerTournamentRequests'));
  assert.ok(adminShell.includes('SectionPlayerTournamentRequests'));
});

test('Cancel and Update requests validate cleanly without plaintext private code re-entry', () => {
  const cancelRes = validatePlayerTournamentRequestInput({
    requestType: 'cancel',
    title: 'VIP Cup',
    teamMode: 'Squad',
    matchFormat: 'Custom',
    customFormatLabel: '6v6',
    maxParticipants: 16,
    entryType: 'Paid',
    entryFee: 100,
    visibility: 'Private',
  });
  assert.equal(cancelRes.valid, true);

  const updatePrivateRes = validatePlayerTournamentRequestInput({
    requestType: 'update',
    title: 'VIP Cup Updated',
    teamMode: 'Squad',
    matchFormat: '4v4',
    maxParticipants: 16,
    entryType: 'Paid',
    entryFee: 75,
    visibility: 'Private',
    privateAccessCode: '',
    startTime: '2026-12-20T18:00:00.000Z',
    registrationCloseTime: '2026-12-20T17:00:00.000Z',
  });
  assert.equal(updatePrivateRes.valid, true);
});

