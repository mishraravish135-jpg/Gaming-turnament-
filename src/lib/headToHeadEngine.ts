import type {
  AdminMatch,
  H2HFormat,
  H2HPayoutRecipient,
  H2HPlayerSlot,
  H2HSideData,
  MatchHistoryEntry,
  MatchResult,
  Registration,
  Tournament,
  WinningBeneficiaryMode,
} from '../types';

export const H2H_FORMAT_LIST: H2HFormat[] = [
  '1v1',
  '2v2',
  '3v3',
  '4v4',
  '5v5',
  '6v6',
  '7v7',
  '8v8',
];

export function isValidH2HFormat(value: unknown): value is H2HFormat {
  return typeof value === 'string' && (H2H_FORMAT_LIST as string[]).includes(value);
}

export function getH2HSideSize(format: H2HFormat): number {
  const num = Number(format.split('v')[0]);
  if (!Number.isInteger(num) || num < 1 || num > 8) {
    throw new Error(`Unsupported Head-to-Head format "${format}". Must be 1v1 through 8v8.`);
  }
  return num;
}

export function roundCurrency(n: number): number {
  const val = Number(n);
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Returns explicit Winner Prize configured on the tournament.
 * Intentionally does NOT fall back to legacy `prizeDistribution.mvp`,
 * placement prizes, or `rewardPerKill` so historical MVP fields stay separate.
 */
export function resolveTournamentWinnerPrize(tournament: Partial<Tournament> | null | undefined): number {
  if (!tournament) return 0;
  const raw =
    typeof tournament.winnerPrize === 'number'
      ? tournament.winnerPrize
      : typeof tournament.prizeDistribution?.winnerPrize === 'number'
      ? tournament.prizeDistribution.winnerPrize
      : 0;
  return Number.isFinite(raw) ? Math.max(0, roundCurrency(raw)) : 0;
}

export function normalizeH2HSide(params: {
  side: 'A' | 'B';
  teamName?: string;
  captainUserId?: string;
  registrationId?: string | null;
  players: Array<Partial<H2HPlayerSlot>>;
}): H2HSideData {
  const cleanPlayers: H2HPlayerSlot[] = (Array.isArray(params.players) ? params.players : []).map(
    (p, idx) => ({
      slotIndex: idx + 1,
      userId: String(p.userId || '').trim(),
      ...(p.booyahId ? { booyahId: String(p.booyahId).trim() } : {}),
      ign: String(p.ign || '').trim().slice(0, 48),
      ffUid: String(p.ffUid || '').trim().slice(0, 32),
      ...(p.registrationId ? { registrationId: String(p.registrationId).trim() } : {}),
      ...(p.teamName ? { teamName: String(p.teamName).trim().slice(0, 48) } : {}),
      ...(typeof p.customShare === 'number' && Number.isFinite(p.customShare)
        ? { customShare: roundCurrency(Math.max(0, p.customShare)) }
        : {}),
    })
  );

  const fallbackTeamName =
    cleanPlayers.length === 1 && cleanPlayers[0]?.ign
      ? cleanPlayers[0].ign
      : `Side ${params.side}`;
  const teamName = String(params.teamName || fallbackTeamName).trim().slice(0, 60);
  const captainUserId =
    cleanPlayers.find((p) => p.userId && p.userId === params.captainUserId)?.userId ||
    cleanPlayers[0]?.userId ||
    '';

  return {
    side: params.side,
    teamName,
    captainUserId,
    ...(params.registrationId ? { registrationId: String(params.registrationId).trim() } : {}),
    players: cleanPlayers,
  };
}

export interface ValidateH2HSidesOptions {
  requireWalletAccounts?: boolean;
  allowFlexibleRosterSize?: boolean;
}

export function validateH2HSides(params: {
  format: H2HFormat;
  sideA: H2HSideData;
  sideB: H2HSideData;
  requireWalletAccounts?: boolean;
  allowFlexibleRosterSize?: boolean;
}): void {
  if (!isValidH2HFormat(params.format)) {
    throw new Error(`Invalid Head-to-Head format "${String(params.format)}".`);
  }
  const expectedCount = getH2HSideSize(params.format);
  const requireWalletAccounts = params.requireWalletAccounts !== false;
  const allowFlexibleRosterSize = Boolean(params.allowFlexibleRosterSize);

  if (!params.sideA || !params.sideB) {
    throw new Error('Both Side A and Side B rosters are required for Head-to-Head matches.');
  }
  if (!params.sideA.teamName.trim()) {
    throw new Error('Side A team or player label is required.');
  }
  if (!params.sideB.teamName.trim()) {
    throw new Error('Side B team or player label is required.');
  }
  if (params.sideA.players.length === 0) {
    throw new Error('Side A must have at least 1 player.');
  }
  if (params.sideB.players.length === 0) {
    throw new Error('Side B must have at least 1 player.');
  }
  if (!allowFlexibleRosterSize && params.sideA.players.length !== expectedCount) {
    throw new Error(
      `Side A must have exactly ${expectedCount} player(s) for ${params.format} (currently ${params.sideA.players.length}).`
    );
  }
  if (!allowFlexibleRosterSize && params.sideB.players.length !== expectedCount) {
    throw new Error(
      `Side B must have exactly ${expectedCount} player(s) for ${params.format} (currently ${params.sideB.players.length}).`
    );
  }

  const seenUserIds = new Set<string>();
  const validateRoster = (label: string, sideData: H2HSideData) => {
    const players = sideData.players;
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      if (requireWalletAccounts && (!p.userId || p.userId.startsWith('reg_'))) {
        throw new Error(
          `${label} slot #${i + 1} (${p.ign || 'Unnamed'}) must link to a registered player account so prize payouts stay verified.`
        );
      }
      if (!p.ign) {
        throw new Error(`${label} slot #${i + 1} is missing player IGN.`);
      }
      if (p.userId && !p.userId.startsWith('reg_')) {
        if (seenUserIds.has(p.userId)) {
          throw new Error(
            `Duplicate player "${p.ign}" (${p.userId}) detected across match slots. Every player slot across Side A and Side B must be unique.`
          );
        }
        seenUserIds.add(p.userId);
      }
    }
  };

  validateRoster('Side A', params.sideA);
  validateRoster('Side B', params.sideB);
}

export function inferH2HFormatForTournament(
  tournament: Partial<Tournament> | null | undefined,
  registrations: Registration[] = []
): H2HFormat {
  const mode = String(tournament?.mode || '').toLowerCase();
  const maxRoster = registrations.reduce((max, r) => Math.max(max, (r.roster || []).length), 0);
  if (mode === 'solo') return '1v1';
  if (mode === 'duo') return '2v2';
  if (maxRoster >= 5 && maxRoster <= 8) {
    return `${maxRoster}v${maxRoster}` as H2HFormat;
  }
  if (mode === 'squad') return '4v4';
  if (maxRoster >= 2 && maxRoster <= 8) {
    return `${maxRoster}v${maxRoster}` as H2HFormat;
  }
  return '1v1';
}

export interface DerivedCompetingPair {
  pairIndex: number;
  pairKey: string;
  sideA: H2HSideData;
  sideB: H2HSideData;
  regA: Registration;
  regB: Registration;
}

export interface DerivedTournamentCompetingSidesResult {
  available: boolean;
  reason?: string;
  format: H2HFormat;
  competingRegistrations: Registration[];
  pairs: DerivedCompetingPair[];
}

export function buildH2HSideFromRegistration(
  side: 'A' | 'B',
  reg: Registration,
  format: H2HFormat
): H2HSideData {
  const size = getH2HSideSize(format);
  const rawRoster = Array.isArray(reg.roster) && reg.roster.length > 0
    ? reg.roster
    : [
        {
          ign: reg.captainName || reg.teamName || `Player ${side}`,
          playerName: reg.captainName || reg.teamName,
          ffUid: reg.captainUid || '—',
          role: 'Captain',
        },
      ];

  const sliced = rawRoster.slice(0, Math.max(1, size));
  const players: H2HPlayerSlot[] = sliced.map((member, idx) => ({
    slotIndex: idx + 1,
    userId: idx === 0 ? (reg.userId || '') : '',
    ign: (member.ign || member.playerName || (idx === 0 ? reg.captainName : '') || `Player ${side}${idx + 1}`).trim(),
    ffUid: (member.ffUid || (idx === 0 ? reg.captainUid : '') || '—').trim(),
    registrationId: reg.id,
    teamName: reg.teamName,
  }));

  const isSolo = format === '1v1';
  const displayName = isSolo
    ? (players[0]?.ign || reg.captainName || reg.teamName || `Player ${side}`).trim()
    : (reg.teamName || reg.captainName || `Team ${side}`).trim();

  return normalizeH2HSide({
    side,
    teamName: displayName,
    captainUserId: reg.userId,
    registrationId: reg.id,
    players,
  });
}

export function deriveTournamentCompetingSides(params: {
  tournament: Partial<Tournament> | null | undefined;
  registrations: Registration[];
  formatOverride?: H2HFormat;
}): DerivedTournamentCompetingSidesResult {
  const tid = params.tournament?.id;
  const activeRegs = (params.registrations || [])
    .filter((r) => {
      if (tid && r.tournamentId !== tid) return false;
      if (r.status === 'Cancelled' || r.paymentStatus === 'Rejected' || r.paymentStatus === 'Refunded') {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aConf = a.status === 'Confirmed' ? 0 : 1;
      const bConf = b.status === 'Confirmed' ? 0 : 1;
      if (aConf !== bConf) return aConf - bConf;
      const aSlot = typeof a.slotNumber === 'number' ? a.slotNumber : 9999;
      const bSlot = typeof b.slotNumber === 'number' ? b.slotNumber : 9999;
      if (aSlot !== bSlot) return aSlot - bSlot;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });

  const format = params.formatOverride && isValidH2HFormat(params.formatOverride)
    ? params.formatOverride
    : inferH2HFormatForTournament(params.tournament, activeRegs);

  if (activeRegs.length < 2) {
    return {
      available: false,
      reason:
        activeRegs.length === 0
          ? 'Is tournament me abhi koi registered team ya player nahi hai. Winner announce karne ke liye kam se kam 2 competing teams/players chahiye.'
          : `Is tournament me abhi sirf 1 registered ${format === '1v1' ? 'player' : 'team'} (${activeRegs[0]?.teamName || activeRegs[0]?.captainName}) hai. Dono competing sides available hone par hi winner declare ho sakta hai.`,
      format,
      competingRegistrations: activeRegs,
      pairs: [],
    };
  }

  const pairs: DerivedCompetingPair[] = [];
  for (let i = 0; i + 1 < activeRegs.length; i += 2) {
    const regA = activeRegs[i];
    const regB = activeRegs[i + 1];
    const sideA = buildH2HSideFromRegistration('A', regA, format);
    const sideB = buildH2HSideFromRegistration('B', regB, format);
    const orderedIds = [regA.id, regB.id].sort();
    pairs.push({
      pairIndex: pairs.length,
      pairKey: `${orderedIds[0]}__${orderedIds[1]}`,
      sideA,
      sideB,
      regA,
      regB,
    });
  }

  return {
    available: pairs.length > 0,
    format,
    competingRegistrations: activeRegs,
    pairs,
  };
}

export interface ComputedH2HShare {
  userId: string;
  ign: string;
  ffUid: string;
  booyahId?: string;
  amount: number;
}

export function computeH2HPayoutShares(params: {
  winningSide: H2HSideData;
  winnerPrize: number;
  distributionRule: WinningBeneficiaryMode;
  customSplits?: Array<{ userId: string; amount: number }>;
}): ComputedH2HShare[] {
  const prize = roundCurrency(Number(params.winnerPrize || 0));
  if (!Number.isFinite(prize) || prize < 0) {
    throw new Error('Winner Prize must be a non-negative number.');
  }
  if (!params.winningSide || !Array.isArray(params.winningSide.players) || params.winningSide.players.length === 0) {
    throw new Error('Winning side has no registered players.');
  }
  if (prize === 0) {
    return [];
  }

  const players = params.winningSide.players;
  const rule: WinningBeneficiaryMode =
    players.length === 1 ? 'CAPTAIN_FULL' : params.distributionRule;

  if (!['CAPTAIN_FULL', 'EQUAL_SPLIT', 'CUSTOM_SPLIT'].includes(rule)) {
    throw new Error('Explicit team prize distribution rule (CAPTAIN_FULL, EQUAL_SPLIT, or CUSTOM_SPLIT) is required.');
  }

  if (rule === 'CAPTAIN_FULL') {
    const captain =
      players.find((p) => p.userId === params.winningSide.captainUserId) ||
      players.find((p) => p.userId && !p.userId.startsWith('reg_')) ||
      players[0];
    if (!captain?.userId || captain.userId.startsWith('reg_')) {
      throw new Error(`Winning captain "${captain?.ign || 'Slot'}" does not have a valid registered wallet account ID.`);
    }
    return [
      {
        userId: captain.userId,
        ign: captain.ign,
        ffUid: captain.ffUid || '—',
        ...(captain.booyahId ? { booyahId: captain.booyahId } : {}),
        amount: prize,
      },
    ];
  }

  for (const p of players) {
    if (!p.userId || p.userId.startsWith('reg_')) {
      throw new Error(`Player "${p.ign || 'Slot'}" does not have a valid registered wallet account ID.`);
    }
  }

  if (rule === 'EQUAL_SPLIT') {
    const count = players.length;
    const totalPaise = Math.round(prize * 100);
    const basePaise = Math.floor(totalPaise / count);
    const remainderPaise = totalPaise - basePaise * count;

    const captainIndex = Math.max(
      0,
      players.findIndex((p) => p.userId === params.winningSide.captainUserId)
    );

    const shares = players.map((p, idx) => {
      const paise = basePaise + (idx === captainIndex ? remainderPaise : 0);
      return {
        userId: p.userId,
        ign: p.ign,
        ffUid: p.ffUid || '—',
        ...(p.booyahId ? { booyahId: p.booyahId } : {}),
        amount: roundCurrency(paise / 100),
      };
    });

    const sum = roundCurrency(shares.reduce((s, item) => s + item.amount, 0));
    if (Math.abs(sum - prize) > 0.001) {
      throw new Error(`Internal split rounding mismatch: ${sum} != ${prize}`);
    }
    return shares.filter((s) => s.amount > 0);
  }

  // CUSTOM_SPLIT
  const splitInput =
    Array.isArray(params.customSplits) && params.customSplits.length > 0
      ? params.customSplits
      : players.map((p) => ({ userId: p.userId, amount: Number(p.customShare || 0) }));

  const playerMap = new Map(players.map((p) => [p.userId, p]));
  const seen = new Set<string>();
  const out: ComputedH2HShare[] = [];
  let sumShares = 0;

  for (const row of splitInput) {
    const uid = String(row.userId || '').trim();
    const player = playerMap.get(uid);
    if (!player) {
      throw new Error(`Custom split userId "${uid}" is not on the winning side.`);
    }
    if (seen.has(uid)) {
      throw new Error(`Duplicate custom split entry for player "${player.ign}".`);
    }
    seen.add(uid);
    const amt = roundCurrency(Number(row.amount || 0));
    if (!Number.isFinite(amt) || amt < 0) {
      throw new Error(`Invalid custom split amount for player "${player.ign}".`);
    }
    sumShares = roundCurrency(sumShares + amt);
    if (amt > 0) {
      out.push({
        userId: player.userId,
        ign: player.ign,
        ffUid: player.ffUid || '—',
        ...(player.booyahId ? { booyahId: player.booyahId } : {}),
        amount: amt,
      });
    }
  }

  if (Math.abs(sumShares - prize) > 0.01 || out.length === 0) {
    throw new Error(
      `Custom split shares sum to ₹${sumShares.toFixed(2)}, which must exactly equal the Winner Prize of ₹${prize.toFixed(2)}.`
    );
  }

  return out;
}

export function buildH2HWalletTxId(matchId: string, userId: string): string {
  const safeMatch = String(matchId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const safeUser = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return `wtx_h2h_${safeMatch}_${safeUser}`.slice(0, 128);
}

export function buildH2HPayoutRecipients(
  shares: ComputedH2HShare[],
  matchId: string,
  nowIso: string
): H2HPayoutRecipient[] {
  return shares.map((s) => ({
    userId: s.userId,
    ign: s.ign,
    ffUid: s.ffUid,
    ...(s.booyahId ? { booyahId: s.booyahId } : {}),
    amount: s.amount,
    walletTransactionId: buildH2HWalletTxId(matchId, s.userId),
    creditedAt: nowIso,
  }));
}

export interface H2HMigrationPreviewReport {
  generatedAt: string;
  totalTournaments: number;
  legacyMvpTournamentsCount: number;
  tournamentsMissingWinnerPrizeField: number;
  totalMatches: number;
  h2hMatchesCount: number;
  standardMatchesCount: number;
  matchesMissingCategoryTag: number;
  historicalCompletedMatchesSafeLockedCount: number;
  historicalCompletedMatchesNeedingIdempotencyLock: number;
  totalMatchHistoryEntries: number;
  historyEntriesMissingCategoryTag: number;
  totalRegistrationsPreserved: number;
  totalVerifiedResultsPreserved: number;
  legacyMvpTournaments: Array<{
    id: string;
    title: string;
    legacyMvpAmount: number;
    winnerPrize: number;
    status: string;
  }>;
  safetyGuarantees: string[];
}

export function buildH2HSafeMigrationPreview(params: {
  tournaments: Tournament[];
  matches: AdminMatch[];
  matchHistory: MatchHistoryEntry[];
  registrations: Registration[];
  results: MatchResult[];
  nowIso?: string;
}): H2HMigrationPreviewReport {
  const generatedAt = params.nowIso || new Date().toISOString();
  const legacyMvpTours = (params.tournaments || []).filter(
    (t) => Number(t.prizeDistribution?.mvp || 0) > 0
  );
  const toursMissingWinnerPrize = (params.tournaments || []).filter(
    (t) => typeof t.winnerPrize !== 'number' && typeof t.prizeDistribution?.winnerPrize !== 'number'
  );

  const h2hMatches = (params.matches || []).filter(
    (m) => m.matchCategory === 'HEAD_TO_HEAD'
  );
  const standardMatches = (params.matches || []).filter(
    (m) => m.matchCategory !== 'HEAD_TO_HEAD'
  );
  const matchesMissingCategoryTag = (params.matches || []).filter((m) => !m.matchCategory);

  const completedStandardMatches = standardMatches.filter(
    (m) => m.status === 'Completed' || m.resultsPublished || m.isArchived
  );
  const lockedCompleted = completedStandardMatches.filter((m) => Boolean(m.rewardLockKey));
  const unlockedHistorical = completedStandardMatches.filter((m) => !m.rewardLockKey);

  const histMissingTag = (params.matchHistory || []).filter((h) => !h.matchCategory);

  return {
    generatedAt,
    totalTournaments: (params.tournaments || []).length,
    legacyMvpTournamentsCount: legacyMvpTours.length,
    tournamentsMissingWinnerPrizeField: toursMissingWinnerPrize.length,
    totalMatches: (params.matches || []).length,
    h2hMatchesCount: h2hMatches.length,
    standardMatchesCount: standardMatches.length,
    matchesMissingCategoryTag: matchesMissingCategoryTag.length,
    historicalCompletedMatchesSafeLockedCount: lockedCompleted.length,
    historicalCompletedMatchesNeedingIdempotencyLock: unlockedHistorical.length,
    totalMatchHistoryEntries: (params.matchHistory || []).length,
    historyEntriesMissingCategoryTag: histMissingTag.length,
    totalRegistrationsPreserved: (params.registrations || []).length,
    totalVerifiedResultsPreserved: (params.results || []).filter((r) => r.status === 'Verified').length,
    legacyMvpTournaments: legacyMvpTours.map((t) => ({
      id: t.id,
      title: t.title,
      legacyMvpAmount: Number(t.prizeDistribution?.mvp || 0),
      winnerPrize: resolveTournamentWinnerPrize(t),
      status: t.status,
    })),
    safetyGuarantees: [
      'Zero records deleted — all existing tournaments, registrations, results, wallet balances, and payment ledgers remain intact.',
      'Legacy MVP Bonus amounts are kept read-only on historical tournaments and are NEVER auto-converted to Winner Prize.',
      'Historical completed/published matches receive additive STANDARD tags and duplicate-payout protection locks without triggering any retroactive wallet credits.',
    ],
  };
}
