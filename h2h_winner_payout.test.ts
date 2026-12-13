import test from 'node:test';
import assert from 'node:assert';
import type { Tournament } from './src/types';
import {
  H2H_FORMAT_LIST,
  isValidH2HFormat,
  getH2HSideSize,
  roundCurrency,
  resolveTournamentWinnerPrize,
  normalizeH2HSide,
  validateH2HSides,
  computeH2HPayoutShares,
  buildH2HWalletTxId,
  buildH2HPayoutRecipients,
  buildH2HSafeMigrationPreview,
} from './src/lib/headToHeadEngine';

test('Head-to-Head Engine: format validation and side sizes', () => {
  assert.strictEqual(isValidH2HFormat('1v1'), true);
  assert.strictEqual(isValidH2HFormat('4v4'), true);
  assert.strictEqual(isValidH2HFormat('8v8'), true);
  assert.strictEqual(isValidH2HFormat('9v9'), false);
  assert.strictEqual(isValidH2HFormat('invalid'), false);

  assert.strictEqual(getH2HSideSize('1v1'), 1);
  assert.strictEqual(getH2HSideSize('4v4'), 4);
  assert.strictEqual(getH2HSideSize('8v8'), 8);
});

test('Head-to-Head Engine: resolveTournamentWinnerPrize ignores legacy MVP', () => {
  const tour1 = { winnerPrize: 500, prizeDistribution: { mvp: 1000 } } as Partial<Tournament>;
  assert.strictEqual(resolveTournamentWinnerPrize(tour1), 500);

  const tour2 = { prizeDistribution: { winnerPrize: 750, mvp: 2000 } } as Partial<Tournament>;
  assert.strictEqual(resolveTournamentWinnerPrize(tour2), 750);

  const tourOnlyMvp = { prizeDistribution: { mvp: 5000 } } as Partial<Tournament>;
  assert.strictEqual(resolveTournamentWinnerPrize(tourOnlyMvp), 0);
});

test('Head-to-Head Engine: normalize and validate rosters', () => {
  const sideA = normalizeH2HSide({
    side: 'A',
    teamName: 'Hawks',
    captainUserId: 'usr_1',
    players: [{ userId: 'usr_1', ign: 'HawkAlpha', ffUid: '111222' }],
  });

  const sideB = normalizeH2HSide({
    side: 'B',
    teamName: 'Vipers',
    captainUserId: 'usr_2',
    players: [{ userId: 'usr_2', ign: 'ViperBravo', ffUid: '333444' }],
  });

  assert.strictEqual(sideA.teamName, 'Hawks');
  assert.strictEqual(sideA.captainUserId, 'usr_1');
  assert.strictEqual(sideA.players.length, 1);

  // Should validate successfully for 1v1
  assert.doesNotThrow(() => {
    validateH2HSides({ format: '1v1', sideA, sideB });
  });

  // Should fail if duplicate player is used across sides
  const sideBDup = normalizeH2HSide({
    side: 'B',
    teamName: 'Vipers',
    captainUserId: 'usr_1',
    players: [{ userId: 'usr_1', ign: 'HawkAlpha', ffUid: '111222' }],
  });

  assert.throws(() => {
    validateH2HSides({ format: '1v1', sideA, sideB: sideBDup });
  });
});

test('Head-to-Head Engine: compute payout shares (CAPTAIN_FULL and EQUAL_SPLIT)', () => {
  const winningSide = normalizeH2HSide({
    side: 'A',
    teamName: 'Squad 4x4',
    captainUserId: 'usr_cap',
    players: [
      { userId: 'usr_cap', ign: 'Captain', ffUid: '101' },
      { userId: 'usr_2', ign: 'Player2', ffUid: '102' },
      { userId: 'usr_3', ign: 'Player3', ffUid: '103' },
      { userId: 'usr_4', ign: 'Player4', ffUid: '104' },
    ],
  });

  // CAPTAIN_FULL
  const captainShares = computeH2HPayoutShares({
    winningSide,
    winnerPrize: 1000,
    distributionRule: 'CAPTAIN_FULL',
  });
  assert.strictEqual(captainShares.length, 1);
  assert.strictEqual(captainShares[0].userId, 'usr_cap');
  assert.strictEqual(captainShares[0].amount, 1000);

  // EQUAL_SPLIT (1000 / 4 = 250 each)
  const equalShares = computeH2HPayoutShares({
    winningSide,
    winnerPrize: 1000,
    distributionRule: 'EQUAL_SPLIT',
  });
  assert.strictEqual(equalShares.length, 4);
  const totalEqual = equalShares.reduce((s, i) => s + i.amount, 0);
  assert.strictEqual(totalEqual, 1000);
  assert.strictEqual(equalShares[0].amount, 250);

  // EQUAL_SPLIT with indivisible paise (1000.01 / 3 = 333.33 each with remainder to captain)
  const indivisibleShares = computeH2HPayoutShares({
    winningSide: {
      ...winningSide,
      players: winningSide.players.slice(0, 3),
    },
    winnerPrize: 1000.01,
    distributionRule: 'EQUAL_SPLIT',
  });
  const totalIndivisible = roundCurrency(indivisibleShares.reduce((s, i) => s + i.amount, 0));
  assert.strictEqual(totalIndivisible, 1000.01);
});

test('Head-to-Head Engine: deterministic wallet transaction ID builder', () => {
  const wtxId = buildH2HWalletTxId('trn_match_999', 'user_abc_123');
  assert.strictEqual(wtxId, 'wtx_h2h_trn_match_999_user_abc_123');
});

test('Head-to-Head Engine: safe migration preview generation', () => {
  const preview = buildH2HSafeMigrationPreview({
    tournaments: [
      { id: 't1', title: 'Tour 1', prizeDistribution: { mvp: 500 } } as any,
    ],
    matches: [
      { id: 'm1', matchCategory: 'HEAD_TO_HEAD', h2hFormat: '1v1' } as any,
    ],
    matchHistory: [],
    registrations: [],
    results: [],
  });

  assert.strictEqual(preview.totalTournaments, 1);
  assert.strictEqual(preview.legacyMvpTournamentsCount, 1);
  assert.strictEqual(preview.h2hMatchesCount, 1);
  assert.strictEqual(preview.safetyGuarantees.length, 3);
});
