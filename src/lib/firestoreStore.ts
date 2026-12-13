import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  isAuthorizedOwnerEmail,
  OperationType,
} from './firebase';
import {
  uploadMatchResultProof,
  uploadPlayerAvatar,
  uploadPlayerPaymentProof,
} from './firebaseStorage';
import {
  computeEffectiveRoomStatus,
  evaluateTournamentRoomEligibility,
  evaluateTournamentRoomRelease,
} from './roomSecurity';
import { normalizeAdminAccountRecord } from './adminRecordResolver';
import type {
  AdSenseSettings,
  AdminAccountInfo,
  AdminMatch,
  AdminSectionId,
  AdminSettingsInfo,
  Announcement,
  AuditLog,
  BracketMatch,
  Dispute,
  FinancialDispute,
  FinancialReconciliationSummary,
  GameModuleConfig,
  HistoricalRankingAuditData,
  LeaderboardEntry,
  MatchHistoryEntry,
  MatchKillRecord,
  MatchPairing,
  MatchResult,
  MatchWinningAllocation,
  Payment,
  PaymentSettings,
  PlayerCreatedTournament,
  PlayerTournamentInvitation,
  PlayerTournamentPayment,
  PlayerTournamentRegistration,
  PlayerTournamentRequest,
  PlayerTournamentResult,
  PublicMatch,
  RefundRequest,
  Registration,
  RuleAcknowledgementRecord,
  SlotBoardEntry,
  SponsorMatch,
  SupportSettings,
  SupportTicket,
  SystemStatusBanner,
  Team,
  Tournament,
  TournamentRuleBlock,
  User,
  WalletAccount,
  WalletFraudAlert,
  WalletTransaction,
  WithdrawalRequest,
} from '../types';
import type { OverviewData } from '../components/HomeView';
import type { AdminOverviewData, DuplicateUtrGroup } from '../components/admin/adminTypes';
import type { UserWalletReconciliationView } from '../components/player/PlayerWalletCenter';

export const DEFAULT_GAME_MODULES: GameModuleConfig[] = [
  {
    id: 'freefire',
    name: 'Free Fire MAX',
    shortName: 'FF MAX',
    genre: 'Battle Royale',
    status: 'active',
    publisher: 'Garena',
    gameIdFieldName: 'ffUid',
    gameIdRegex: '^[0-9]{8,12}$',
    gameIgnFieldName: 'ign',
    supportedModes: ['Solo', 'Duo', 'Squad'],
    defaultMaps: ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'NeXTerra'],
    bannerPresetUrl: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
    financialIsolationKey: 'ledger_freefire',
  },
  {
    id: 'bgmi',
    name: 'BGMI',
    shortName: 'BGMI',
    genre: 'Battle Royale',
    status: 'coming_soon',
    publisher: 'KRAFTON',
    gameIdFieldName: 'bgmiUid',
    gameIdRegex: '^[0-9]{8,12}$',
    gameIgnFieldName: 'ign',
    supportedModes: ['Solo', 'Duo', 'Squad'],
    defaultMaps: ['Bermuda', 'Purgatory', 'Kalahari'],
    bannerPresetUrl: '/src/assets/images/hero_esports_arena_1795014632070.jpg',
    financialIsolationKey: 'ledger_bgmi',
  },
  {
    id: 'codm',
    name: 'Call of Duty: Mobile',
    shortName: 'CODM',
    genre: 'Tactical Shooter',
    status: 'coming_soon',
    publisher: 'Activision',
    gameIdFieldName: 'codmUid',
    gameIdRegex: '^[0-9A-Za-z_-]{6,20}$',
    gameIgnFieldName: 'ign',
    supportedModes: ['Solo', 'Duo', 'Squad'],
    defaultMaps: ['Bermuda', 'Alpine', 'NeXTerra'],
    bannerPresetUrl: '/src/assets/images/trophy_booyah_championship_1795014633810.jpg',
    financialIsolationKey: 'ledger_codm',
  },
];

export const DEFAULT_POSITION_POINTS: Record<string, number> = {
  '1': 12,
  '2': 9,
  '3': 8,
  '4': 7,
  '5': 6,
  '6': 5,
  '7': 4,
  '8': 3,
  '9': 2,
  '10': 1,
  '11': 0,
  '12': 0,
};

export function createClientId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function generateClientBooyahId(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `BYH-${num}`;
}

export function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function normalizeUtr(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function defaultSystemStatus(): SystemStatusBanner {
  return {
    emergencyShutdown: false,
    shutdownMessage: '',
    emergencyLockdown: false,
    lockdownReason: '',
    maintenanceMode: false,
  };
}

export function defaultSupportSettings(): SupportSettings {
  return {
    supportPhone: '',
    whatsappNumber: '',
    supportEmail: 'mishraravish135@gmail.com',
    whatsappEnabled: false,
    supportMessage: 'Contact BOOYAH ARENA Support Desk for tournament & verification help.',
    updatedAt: new Date(0).toISOString(),
    updatedBy: 'system',
  };
}

export function defaultPaymentSettings(): PaymentSettings {
  return {
    upiId: '',
    qrCodeUrl: '',
    paymentInstructions: 'Pay using UPI or BOOYAH Wallet and submit your 12-digit UTR reference.',
    upiPaymentEnabled: true,
    updatedAt: new Date(0).toISOString(),
    updatedBy: 'system',
  };
}

export function defaultAdSenseSettings(): AdSenseSettings {
  return {
    enabled: false,
    sandboxMode: true,
    publisherId: '',
    autoAdsEnabled: false,
    adUnits: [
      {
        unitId: 'home_mid',
        name: 'Home Arena Banner',
        slotId: '',
        format: 'auto',
        responsive: true,
        placement: 'homepage_banner',
        deviceTarget: 'all',
        enabled: false,
      },
      {
        unitId: 'tournaments_top',
        name: 'Tournaments Directory Banner',
        slotId: '',
        format: 'auto',
        responsive: true,
        placement: 'tournament_listing_header',
        deviceTarget: 'all',
        enabled: false,
      },
    ],
    verificationStatus: 'Unconfigured',
    policyCompliant: true,
    disallowOnSensitiveViews: true,
    lastVerifiedAt: null,
    updatedAt: new Date(0).toISOString(),
    updatedBy: 'system',
  };
}

export function defaultAdminSettings(): AdminSettingsInfo {
  return {
    sessionTimeoutMinutes: 30,
    reauthWindowMinutes: 10,
    requireVerifiedEmail: true,
    maintenanceMode: false,
    autoCloseFullTournaments: true,
    emergencyLockdown: false,
    emergencyShutdown: false,
    shutdownMessage: '',
    lockdownReason: '',
    updatedBy: 'system',
    updatedAt: new Date(0).toISOString(),
  };
}

export function isMatchArchivedOrPublished(
  m: Partial<AdminMatch | PublicMatch> | null | undefined
): boolean {
  return Boolean(m?.isArchived || m?.resultsPublished);
}

export function isTournamentArchivedOrPublished(
  t: Partial<Tournament> | null | undefined
): boolean {
  return Boolean(t?.isArchived || t?.resultsPublished);
}

export function isRegistrationArchived(
  r: Partial<Registration> | null | undefined
): boolean {
  return Boolean(r?.archived);
}

export function isPlayerInMatchHistoryEntry(
  entry: MatchHistoryEntry,
  uid: string
): boolean {
  if (!uid) return false;
  if (Array.isArray(entry.participantUserIds) && entry.participantUserIds.includes(uid)) {
    return true;
  }
  return (entry.players || []).some(
    (p) =>
      p.userId === uid ||
      (Array.isArray(p.roster) && p.roster.some((rp) => rp.userId === uid))
  );
}

export function sanitizeMatchHistoryEntryForPlayer(
  entry: MatchHistoryEntry,
  uid: string
): MatchHistoryEntry {
  const sanitizedPlayers = (entry.players || []).map((p) => {
    const isOwn =
      p.userId === uid ||
      (Array.isArray(p.roster) && p.roster.some((rp) => rp.userId === uid));
    if (isOwn) return p;
    const {
      paymentId: _pid,
      transactionRef: _tref,
      verificationHistory: _vh,
      ...rest
    } = p;
    return rest;
  });
  const { registrations: _regs, ...restEntry } = entry;
  return {
    ...restEntry,
    players: sanitizedPlayers,
  };
}

export function sanitizePublicMatch(m: AdminMatch): PublicMatch {
  return {
    id: m.id,
    ...(m.matchCode ? { matchCode: m.matchCode } : {}),
    tournamentId: m.tournamentId,
    matchNumber: m.matchNumber,
    title: m.title,
    map: m.map,
    matchType: m.matchType,
    scheduledAt: m.scheduledAt,
    roomPublishAt: m.roomPublishAt,
    status: m.status,
    announcement: m.announcement,
    ...(m.startedAt ? { startedAt: m.startedAt } : {}),
    ...(m.endedAt ? { endedAt: m.endedAt } : {}),
    ...(m.finishedAt ? { finishedAt: m.finishedAt } : {}),
    ...(typeof m.killResultsPublished === 'boolean'
      ? { killResultsPublished: m.killResultsPublished }
      : {}),
    ...(m.killResultsPublishedAt ? { killResultsPublishedAt: m.killResultsPublishedAt } : {}),
    ...(typeof m.resultsPublished === 'boolean'
      ? { resultsPublished: m.resultsPublished }
      : {}),
    ...(m.resultsPublishedAt ? { resultsPublishedAt: m.resultsPublishedAt } : {}),
    ...(typeof m.isArchived === 'boolean' ? { isArchived: m.isArchived } : {}),
    ...(m.archivedAt ? { archivedAt: m.archivedAt } : {}),
    ...(m.matchCategory ? { matchCategory: m.matchCategory } : {}),
    ...(m.h2hFormat !== undefined ? { h2hFormat: m.h2hFormat } : {}),
    ...(m.sideA !== undefined ? { sideA: m.sideA } : {}),
    ...(m.sideB !== undefined ? { sideB: m.sideB } : {}),
    ...(typeof m.winnerPrize === 'number' ? { winnerPrize: m.winnerPrize } : {}),
    ...(m.prizeDistributionRule ? { prizeDistributionRule: m.prizeDistributionRule } : {}),
    ...(m.winningSide !== undefined ? { winningSide: m.winningSide } : {}),
    ...(typeof m.winnerDeclared === 'boolean' ? { winnerDeclared: m.winnerDeclared } : {}),
    ...(m.winnerDeclaredAt ? { winnerDeclaredAt: m.winnerDeclaredAt } : {}),
    ...(m.winnerDeclaredBy ? { winnerDeclaredBy: m.winnerDeclaredBy } : {}),
    ...(typeof m.payoutDistributed === 'boolean' ? { payoutDistributed: m.payoutDistributed } : {}),
    ...(m.payoutDistributedAt ? { payoutDistributedAt: m.payoutDistributedAt } : {}),
    ...(Array.isArray(m.payoutRecipients) ? { payoutRecipients: m.payoutRecipients } : {}),
    ...(m.rewardLockKey ? { rewardLockKey: m.rewardLockKey } : {}),
    ...(m.resultPublicationStatus ? { resultPublicationStatus: m.resultPublicationStatus } : {}),
    ...(m.winnerAnnouncement ? { winnerAnnouncement: m.winnerAnnouncement } : {}),
    hasCredentialsSet: Boolean(m.hasCredentialsSet || (m.roomId && m.roomPassword)),
    updatedAt: m.updatedAt,
  };
}

export function sanitizeTournamentPublic(t: Tournament): Tournament {
  const { roomId: _omittedRoomId, roomPassword: _omittedRoomPassword, ...safeRest } = t;
  const hasCredentialsSet = Boolean(t.hasCredentialsSet || (t.roomId && t.roomPassword));
  const roomStatus = computeEffectiveRoomStatus(
    t.roomStatus,
    t.roomPublishAt,
    hasCredentialsSet
  );
  const explicitWinnerPrize =
    typeof safeRest.winnerPrize === 'number'
      ? safeRest.winnerPrize
      : typeof safeRest.prizeDistribution?.winnerPrize === 'number'
      ? safeRest.prizeDistribution.winnerPrize
      : 0;
  return {
    ...safeRest,
    hasCredentialsSet,
    roomStatus,
    gameId: safeRest.gameId || 'freefire',
    gameTitle: safeRest.gameTitle || 'Free Fire MAX',
    firstPrize: safeRest.firstPrize ?? safeRest.prizeDistribution?.first ?? 0,
    secondPrize: safeRest.secondPrize ?? safeRest.prizeDistribution?.second ?? 0,
    winnerPrize: explicitWinnerPrize,
    prizeDistribution: safeRest.prizeDistribution
      ? {
          ...safeRest.prizeDistribution,
          ...(typeof safeRest.prizeDistribution.winnerPrize === 'number' || typeof safeRest.winnerPrize === 'number'
            ? { winnerPrize: explicitWinnerPrize }
            : {}),
        }
      : {
          first: safeRest.firstPrize ?? 0,
          second: safeRest.secondPrize ?? 0,
          third: 0,
          mvp: 0,
          winnerPrize: explicitWinnerPrize,
        },
    positionPoints: safeRest.positionPoints || DEFAULT_POSITION_POINTS,
    tieBreakers: safeRest.tieBreakers || ['wins', 'kills', 'bestPlacement', 'earliestReg'],
    rules: Array.isArray(safeRest.rules) ? safeRest.rules : [],
    featured: Boolean(safeRest.featured),
    bannerUrl:
      safeRest.bannerUrl || '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
  };
}

export function normalizeRegistrationDoc(
  raw: Registration & { players?: Registration['roster'] }
): Registration {
  const roster = Array.isArray(raw.roster)
    ? raw.roster
    : Array.isArray(raw.players)
    ? raw.players
    : [];
  return {
    ...raw,
    roster,
  };
}

export function computeTournamentLeaderboardClient(
  tournament: Tournament,
  registrations: Registration[],
  results: MatchResult[]
): LeaderboardEntry[] {
  const verifiedResults = results.filter(
    (r) => r.tournamentId === tournament.id && r.status === 'Verified'
  );
  const byReg = new Map<string, LeaderboardEntry>();

  for (const reg of registrations.filter(
    (r) => r.tournamentId === tournament.id && r.status === 'Confirmed'
  )) {
    byReg.set(reg.id, {
      registrationId: reg.id,
      userId: reg.userId || '',
      teamName: reg.teamName,
      ign: reg.captainName || reg.teamName,
      slotNumber: reg.slotNumber ?? 0,
      isPrivateMember: Boolean(reg.isPrivateMember),
      matchesPlayed: 0,
      wins: 0,
      totalKills: 0,
      killPoints: 0,
      positionPoints: 0,
      totalPoints: 0,
      bestPlacement: 99,
      registeredAt: reg.createdAt,
      matchBreakdown: [],
    });
  }

  for (const r of verifiedResults) {
    const regId = r.registrationId || `${r.userId}_${r.tournamentId}`;
    const existing: LeaderboardEntry = byReg.get(regId) || {
      registrationId: regId,
      userId: r.userId,
      teamName: r.teamName || r.ign || 'Squad',
      ign: r.ign || 'Player',
      slotNumber: r.slotNumber ?? 0,
      matchesPlayed: 0,
      wins: 0,
      totalKills: 0,
      killPoints: 0,
      positionPoints: 0,
      totalPoints: 0,
      bestPlacement: 99,
      registeredAt: r.submittedAt,
      matchBreakdown: [],
    };
    const killPts =
      typeof r.killPoints === 'number'
        ? r.killPoints
        : r.kills * (tournament.killPointValue || 1);
    const posPts =
      typeof r.positionPoints === 'number'
        ? r.positionPoints
        : (tournament.positionPoints || DEFAULT_POSITION_POINTS)[String(r.placement)] || 0;
    const totalPts = typeof r.totalPoints === 'number' ? r.totalPoints : killPts + posPts;

    existing.matchesPlayed += 1;
    if (r.placement === 1) existing.wins += 1;
    existing.totalKills += r.kills;
    existing.killPoints += killPts;
    existing.positionPoints += posPts;
    existing.totalPoints += totalPts;
    if (r.placement < existing.bestPlacement) existing.bestPlacement = r.placement;
    existing.matchBreakdown.push({
      matchId: r.matchId,
      matchNumber: existing.matchesPlayed,
      placement: r.placement,
      kills: r.kills,
      killPoints: killPts,
      positionPoints: posPts,
      totalPoints: totalPts,
    });
    byReg.set(regId, existing);
  }

  return Array.from(byReg.values()).sort((a, b) => {
    const aPrivate = Boolean(a.isPrivateMember);
    const bPrivate = Boolean(b.isPrivateMember);
    if (aPrivate && !bPrivate) return -1;
    if (!aPrivate && bPrivate) return 1;

    if (tournament.winningType === 'KILL_BASED') {
      if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (a.bestPlacement !== b.bestPlacement) return a.bestPlacement - b.bestPlacement;
      return a.registeredAt.localeCompare(b.registeredAt);
    }
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
    if (a.bestPlacement !== b.bestPlacement) return a.bestPlacement - b.bestPlacement;
    return a.registeredAt.localeCompare(b.registeredAt);
  });
}

export function computeFinancialReconciliationClient(params: {
  wallets: WalletAccount[];
  transactions: WalletTransaction[];
  payments: Payment[];
  withdrawals: WithdrawalRequest[];
  refunds: RefundRequest[];
}): FinancialReconciliationSummary {
  const nowMs = Date.now();
  const totalEntryFeesVerified = params.payments
    .filter((p) => p.status === 'Verified' && p.type === 'Entry Fee')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const totalWalletTopupsVerified = params.payments
    .filter((p) => p.status === 'Verified' && p.type === 'Wallet Top-up')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const pendingPays = params.payments.filter((p) => p.status === 'Pending');
  const pendingPaymentsAmount = pendingPays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const pendingOver12hCount = pendingPays.filter(
    (p) => nowMs - new Date(p.createdAt).getTime() > 12 * 3600 * 1000
  ).length;
  const pendingOver24hCount = pendingPays.filter(
    (p) => nowMs - new Date(p.createdAt).getTime() > 24 * 3600 * 1000
  ).length;

  let ledgerNet = 0;
  let totalAdminFundingAmount = 0;
  let totalMatchWinningCredited = 0;
  for (const tx of params.transactions) {
    const amt = Number(tx.amount) || 0;
    ledgerNet += amt;
    if (tx.type === 'ADMIN_CREDIT' || tx.type === 'OWNER_ADJUSTMENT' || tx.type === 'admin_adjustment') {
      if (amt > 0) totalAdminFundingAmount += amt;
    }
    if (
      tx.type === 'MATCH_WINNING_CREDIT' ||
      tx.type === 'KILL_REWARD' ||
      tx.type === 'MATCH_KILL_REWARD' ||
      tx.type === 'prize_credit'
    ) {
      if (amt > 0) totalMatchWinningCredited += amt;
    }
  }

  const totalPlayerWalletLiability = params.wallets.reduce(
    (sum, w) => sum + (Number(w.availableBalance) || 0),
    0
  );
  const totalReservedEntryBalance = params.wallets.reduce(
    (sum, w) => sum + (Number(w.reservedEntryBalance) || 0),
    0
  );
  const totalPendingWithdrawalBalance = params.wallets.reduce(
    (sum, w) => sum + (Number(w.pendingWithdrawalBalance) || 0),
    0
  );
  const totalSecurityHoldBalance = params.wallets.reduce(
    (sum, w) => sum + (Number(w.securityHoldAmount) || 0),
    0
  );

  const pendingWds = params.withdrawals.filter(
    (w) => w.status === 'Pending' || w.status === 'Approved' || w.status === 'Under Review'
  );
  const pendingWithdrawalsAmount = pendingWds.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
  const totalWithdrawalsPaid = params.withdrawals
    .filter((w) => w.status === 'Paid')
    .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

  const pendingRefunds = params.refunds.filter((r) => r.status === 'Pending');
  const totalRefundsApprovedAmount = params.refunds
    .filter((r) => r.status === 'Approved')
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const seenUtrs = new Set<string>();
  let duplicateUtrCount = 0;
  for (const p of params.payments) {
    const u = normalizeUtr(p.transactionRef || '');
    if (!u || p.gatewayMethod === 'Wallet' || p.gatewayMethod === 'System') continue;
    if (seenUtrs.has(u)) duplicateUtrCount += 1;
    seenUtrs.add(u);
  }

  return {
    checkedAt: new Date().toISOString(),
    totalEntryFeesVerified: roundCurrency(totalEntryFeesVerified),
    pendingPaymentsCount: pendingPays.length,
    pendingPaymentsAmount: roundCurrency(pendingPaymentsAmount),
    pendingOver12hCount,
    pendingOver24hCount,
    duplicateUtrCount,
    totalRefundsRequested: params.refunds.length,
    pendingRefundsCount: pendingRefunds.length,
    pendingRefundsAmount: roundCurrency(
      pendingRefunds.reduce((s, r) => s + (Number(r.amount) || 0), 0)
    ),
    totalRefundsApprovedAmount: roundCurrency(totalRefundsApprovedAmount),
    totalPrizesDistributed: roundCurrency(totalMatchWinningCredited),
    totalWalletTopupsVerified: roundCurrency(totalWalletTopupsVerified),
    totalAdminFundingAmount: roundCurrency(totalAdminFundingAmount),
    totalMatchWinningCredited: roundCurrency(totalMatchWinningCredited),
    totalUnwithdrawnWinningLiability: roundCurrency(
      Math.max(0, totalMatchWinningCredited - totalWithdrawalsPaid)
    ),
    totalReservedEntryBalance: roundCurrency(totalReservedEntryBalance),
    totalPendingWithdrawalBalance: roundCurrency(totalPendingWithdrawalBalance),
    totalSecurityHoldBalance: roundCurrency(totalSecurityHoldBalance),
    totalWithdrawalsPaid: roundCurrency(totalWithdrawalsPaid),
    pendingWithdrawalsCount: pendingWds.length,
    pendingWithdrawalsAmount: roundCurrency(pendingWithdrawalsAmount),
    totalPlayerWalletLiability: roundCurrency(totalPlayerWalletLiability),
    ledgerNetWalletBalance: roundCurrency(ledgerNet),
    walletDiscrepancyAmount: 0,
    reconciliationHealthy: duplicateUtrCount === 0,
  };
}

export async function ensureUserAndWalletInFirestore(
  fbUser: FirebaseUser,
  overrides?: { ign?: string; ffUid?: string; referralCode?: string }
): Promise<User> {
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);
  const walletRef = doc(db, 'wallets', uid);
  const nowIso = new Date().toISOString();

  try {
    return await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      const walletSnap = await tx.get(walletRef);

      if (userSnap.exists()) {
        const existing = userSnap.data() as User;
        const safeWalletBalance = Math.max(0, Number(existing.walletBalance) || 0);
        if (!walletSnap.exists()) {
          tx.set(walletRef, {
            walletId: existing.walletId || uid,
            userId: uid,
            booyahId: existing.booyahId || generateClientBooyahId(),
            gameId: 'freefire',
            currency: 'INR',
            availableBalance: safeWalletBalance,
            reservedEntryBalance: 0,
            pendingWithdrawalBalance: 0,
            securityHoldAmount: 0,
            totalVerifiedWinning: 0,
            totalAdminFunding: 0,
            adminFundingCount: 0,
            totalRefunds: 0,
            totalEntryFees: 0,
            totalCompletedWithdrawals: 0,
            openingBalance: safeWalletBalance,
            securityStatus: 'ACTIVE',
            createdAt: existing.createdAt || nowIso,
            updatedAt: nowIso,
          });
        }
        return {
          ...existing,
          id: existing.id || uid,
          uid,
          walletBalance: walletSnap.exists()
            ? Number((walletSnap.data() as WalletAccount).availableBalance || 0)
            : Number(existing.walletBalance || 0),
          stats: existing.stats || {
            matchesPlayed: 0,
            wins: 0,
            kills: 0,
            totalPoints: 0,
            mvpCount: 0,
          },
          badges: Array.isArray(existing.badges) ? existing.badges : [],
        };
      }

      const providerEmail = fbUser.providerData?.find((p) => Boolean(p.email))?.email || '';
      const providerDisplayName =
        fbUser.providerData?.find((p) => Boolean(p.displayName))?.displayName || '';
      const resolvedEmail = (
        fbUser.email ||
        providerEmail ||
        `${uid.slice(0, 12)}@social.booyaharena.app`
      )
        .trim()
        .toLowerCase();
      const rawDisplay = (
        overrides?.ign ||
        fbUser.displayName ||
        providerDisplayName ||
        resolvedEmail.split('@')[0] ||
        'Player'
      )
        .trim()
        .replace(/[^a-zA-Z0-9_\s-]/g, '')
        .slice(0, 22);
      const cleanIgn = rawDisplay.length >= 2 ? rawDisplay : `Player_${uid.slice(0, 5)}`;
      const cleanFfUid = overrides?.ffUid && /^\d{8,12}$/.test(overrides.ffUid.trim())
        ? overrides.ffUid.trim()
        : '10000000';
      const booyahId = generateClientBooyahId();
      const needsCompletion = !(overrides?.ffUid && /^\d{8,12}$/.test(overrides.ffUid.trim()));

      const profile: User = {
        id: uid,
        uid,
        firebaseUid: uid,
        walletId: uid,
        booyahId,
        email: resolvedEmail,
        ign: cleanIgn,
        ffUid: cleanFfUid,
        avatarUrl: (fbUser.photoURL || '/src/assets/images/avatar_pro_striker_1795014633950.jpg').slice(0, 500),
        rankLevel: 'Bronze Recruit',
        referralCode: booyahId.replace('BYH-', 'REF'),
        referredBy: overrides?.referralCode?.trim() || null,
        role: 'player',
        status: 'active',
        badges: ['Arena Member'],
        walletBalance: 0,
        pointsBalance: 0,
        stats: {
          matchesPlayed: 0,
          wins: 0,
          kills: 0,
          totalPoints: 0,
          mvpCount: 0,
        },
        needsProfileCompletion: needsCompletion,
        lastDailyClaimAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const wallet: WalletAccount = {
        walletId: uid,
        userId: uid,
        booyahId,
        gameId: 'freefire',
        currency: 'INR',
        availableBalance: 0,
        reservedEntryBalance: 0,
        pendingWithdrawalBalance: 0,
        securityHoldAmount: 0,
        totalVerifiedWinning: 0,
        totalAdminFunding: 0,
        adminFundingCount: 0,
        totalRefunds: 0,
        totalEntryFees: 0,
        totalCompletedWithdrawals: 0,
        openingBalance: 0,
        securityStatus: 'ACTIVE',
        securityReason: null,
        securityUpdatedBy: null,
        securityUpdatedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(userRef, {
        id: profile.id,
        uid: profile.uid,
        booyahId: profile.booyahId,
        email: profile.email,
        ign: profile.ign,
        ffUid: profile.ffUid,
        avatarUrl: profile.avatarUrl,
        rankLevel: profile.rankLevel,
        referralCode: profile.referralCode,
        referredBy: profile.referredBy,
        badges: profile.badges,
        stats: profile.stats,
        needsProfileCompletion: profile.needsProfileCompletion,
        walletId: uid,
        firebaseUid: uid,
        role: 'player',
        status: 'active',
        walletBalance: 0,
        pointsBalance: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      tx.set(walletRef, wallet);
      return profile;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

/* ============================================================================
 * NON-DESTRUCTIVE HISTORICAL SLOT RESTORATION & PUBLIC OVERVIEW SYNC
 * ==========================================================================*/
const checkedSlotRestoreKeys = new Set<string>();
const VALID_SLOT_STATUSES: ReadonlySet<Registration['status']> = new Set([
  'Pending Payment',
  'Pending Verification',
  'Confirmed',
  'Waitlisted',
  'Cancelled',
]);
const isValidFirestoreDocId = (val: unknown): val is string =>
  typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val);

export async function restoreMissingSlotsFromRegistrations(
  registrations: Registration[],
  assumeAdmin = false
): Promise<void> {
  if (!Array.isArray(registrations) || registrations.length === 0) return;
  const currentUser = auth.currentUser;
  if (!currentUser) return;
  const isOwnerSession = isAuthorizedOwnerEmail(currentUser.email);
  const canWriteAnyUser = assumeAdmin || isOwnerSession;

  for (const reg of registrations) {
    if (!reg || !isValidFirestoreDocId(reg.id) || !isValidFirestoreDocId(reg.tournamentId)) {
      continue;
    }
    if (reg.status === 'Cancelled' || reg.status === 'Waitlisted') continue;
    const slotNum = Number(reg.slotNumber);
    if (!Number.isInteger(slotNum) || slotNum < 1 || slotNum > 100) continue;

    const resolvedUserId = isValidFirestoreDocId(reg.userId)
      ? reg.userId
      : canWriteAnyUser
      ? currentUser.uid
      : '';
    if (!isValidFirestoreDocId(resolvedUserId)) continue;
    if (!canWriteAnyUser && (!currentUser.emailVerified || resolvedUserId !== currentUser.uid)) {
      continue;
    }

    const restoreKey = `${reg.tournamentId}__${slotNum}`;
    if (checkedSlotRestoreKeys.has(restoreKey)) continue;

    try {
      const slotRef = doc(db, 'tournaments', reg.tournamentId, 'slots', String(slotNum));
      const existingSnap = await getDoc(slotRef);
      if (existingSnap.exists()) {
        checkedSlotRestoreKeys.add(restoreKey);
        continue;
      }

      const rawName = String(
        reg.teamName || reg.captainName || reg.roster?.[0]?.ign || `Slot_${slotNum}`
      ).trim();
      const teamName = (rawName || `Slot_${slotNum}`).slice(0, 40);
      const status: Registration['status'] = VALID_SLOT_STATUSES.has(reg.status)
        ? reg.status
        : 'Confirmed';
      const rawUpdatedAt = typeof reg.createdAt === 'string' ? reg.createdAt : '';
      const updatedAt =
        rawUpdatedAt.length >= 10 && rawUpdatedAt.length <= 40
          ? rawUpdatedAt
          : new Date().toISOString();

      await setDoc(slotRef, {
        tournamentId: reg.tournamentId,
        slotNumber: slotNum,
        registrationId: reg.id,
        userId: resolvedUserId,
        teamName,
        status,
        updatedAt,
      });
      checkedSlotRestoreKeys.add(restoreKey);
    } catch {
      // Never throw or mutate existing data if a single document lacks permissions
    }
  }
}

export function subscribePublicOverview(
  onData: (data: OverviewData) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const state: {
    tournaments: Tournament[];
    matches: PublicMatch[];
    announcements: Announcement[];
    sponsorMatches: SponsorMatch[];
    matchPairings: MatchPairing[];
    leaderboards: Array<LeaderboardEntry & { tournamentId?: string }>;
    gameModules: GameModuleConfig[];
    supportSettings: SupportSettings;
    paymentSettings: PaymentSettings;
    systemStatus: SystemStatusBanner;
    adsenseSettings: AdSenseSettings;
    matchHistory: MatchHistoryEntry[];
    topPlayers: User[];
    historicalRankings?: HistoricalRankingAuditData;
    allRegistrations: Registration[];
  } = {
    tournaments: [],
    matches: [],
    announcements: [],
    sponsorMatches: [],
    matchPairings: [],
    leaderboards: [],
    gameModules: DEFAULT_GAME_MODULES,
    supportSettings: defaultSupportSettings(),
    paymentSettings: defaultPaymentSettings(),
    systemStatus: defaultSystemStatus(),
    adsenseSettings: defaultAdSenseSettings(),
    matchHistory: [],
    topPlayers: [],
    historicalRankings: undefined,
    allRegistrations: [],
  };

  const slotBoardByTour = new Map<string, SlotBoardEntry[]>();
  const slotUnsubs = new Map<string, Unsubscribe>();
  let isDisposed = false;

  let timer: number | null = null;
  const emit = () => {
    if (isDisposed) return;
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (isDisposed) return;
      const tournaments = state.tournaments
        .map(sanitizeTournamentPublic)
        .filter((t) => t.published !== false && !isTournamentArchivedOrPublished(t))
        .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

      const slotBoard: SlotBoardEntry[] = [];
      for (const t of tournaments) {
        const entries = slotBoardByTour.get(t.id);
        if (entries && entries.length > 0) {
          slotBoard.push(...entries);
        }
      }

      const byTour = new Map<string, LeaderboardEntry[]>();
      for (const row of state.leaderboards) {
        const tid = row.tournamentId || '';
        if (!tid) continue;
        const arr = byTour.get(tid) || [];
        arr.push(row);
        byTour.set(tid, arr);
      }

      const featuredWinners = tournaments
        .filter(
          (t) =>
            t.status === 'Completed' &&
            !isTournamentArchivedOrPublished(t) &&
            (byTour.get(t.id)?.length || 0) > 0
        )
        .slice(0, 6)
        .map((t) => {
          const rows = (byTour.get(t.id) || []).sort((a, b) => b.totalPoints - a.totalPoints);
          const mvpRow = [...rows].sort((a, b) => b.totalKills - a.totalKills)[0];
          return {
            tournamentId: t.id,
            tournamentTitle: t.title,
            mode: t.mode,
            prizePool: t.prizePool,
            completedAt: t.updatedAt,
            topThree: rows.slice(0, 3),
            mvp: mvpRow
              ? {
                  ign: mvpRow.ign,
                  teamName: mvpRow.teamName,
                  kills: mvpRow.totalKills,
                  points: mvpRow.totalPoints,
                  userId: mvpRow.userId,
                }
              : null,
          };
        });

      const liveTournaments = tournaments.filter((t) => t.status === 'Live').length;
      const totalPrizePool = tournaments.reduce((s, t) => s + (Number(t.prizePool) || 0), 0);
      const activePublicMatches = state.matches.filter(
        (m) => !isMatchArchivedOrPublished(m) && m.status !== 'Completed' && m.status !== 'Draw'
      );

      const overview: OverviewData = {
        counters: {
          totalPlayers: tournaments.reduce((s, t) => s + (Number(t.confirmedCount) || 0), 0),
          totalTournaments: tournaments.length,
          liveTournaments,
          totalPrizePool,
        },
        tournaments,
        topPlayers: state.topPlayers,
        matchHistory: state.matchHistory,
        historicalRankings: state.historicalRankings,
        allRegistrations: state.allRegistrations,
        featuredWinners,
        announcements: [...state.announcements].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
        matchPairings: [...state.matchPairings].sort((a, b) => a.matchNumber - b.matchNumber),
        slotBoard,
        publicMatches: activePublicMatches,
        sponsorMatches: state.sponsorMatches,
        gameModules: state.gameModules,
        supportSettings: state.supportSettings,
        paymentSettings: state.paymentSettings,
        systemStatus: state.systemStatus,
        adsenseSettings: state.adsenseSettings,
      };
      onData(overview);
    }, 35);
  };

  const syncSlotListeners = (rawTournaments: Tournament[]) => {
    const published = rawTournaments.filter(
      (t) =>
        t.published !== false &&
        !isTournamentArchivedOrPublished(t) &&
        isValidFirestoreDocId(t.id)
    );
    const statusPriority = (status: Tournament['status']) =>
      status === 'Upcoming' ? 0 : status === 'Live' ? 1 : 2;
    const prioritized = [...published]
      .sort((a, b) => {
        const pDiff = statusPriority(a.status) - statusPriority(b.status);
        if (pDiff !== 0) return pDiff;
        return new Date(b.startTime).getTime() - new Date(a.startTime).getTime();
      })
      .slice(0, 25);

    const targetIds = new Set(prioritized.map((t) => t.id));
    for (const [tid, unsub] of slotUnsubs.entries()) {
      if (!targetIds.has(tid)) {
        unsub();
        slotUnsubs.delete(tid);
        slotBoardByTour.delete(tid);
      }
    }

    for (const tid of targetIds) {
      if (slotUnsubs.has(tid)) continue;
      const unsub = onSnapshot(
        query(collection(db, 'tournaments', tid, 'slots'), limit(100)),
        (snap) => {
          const entries: SlotBoardEntry[] = [];
          for (const d of snap.docs) {
            const s = d.data() as {
              tournamentId?: string;
              slotNumber?: number;
              teamName?: string;
              status?: Registration['status'];
            };
            const slotNum = Number(s.slotNumber ?? d.id);
            if (!Number.isInteger(slotNum) || slotNum < 1) continue;
            if (s.status === 'Cancelled' || s.status === 'Waitlisted') continue;
            entries.push({
              tournamentId: s.tournamentId || tid,
              slotNumber: slotNum,
              teamName: String(s.teamName || `Slot #${slotNum}`).trim() || `Slot #${slotNum}`,
              status: VALID_SLOT_STATUSES.has(s.status as Registration['status'])
                ? (s.status as Registration['status'])
                : 'Confirmed',
            });
          }
          entries.sort((a, b) => a.slotNumber - b.slotNumber);
          slotBoardByTour.set(tid, entries);
          emit();
        },
        () => {
          // Non-fatal: keep existing overview responsive
        }
      );
      slotUnsubs.set(tid, unsub);
    }
  };

  const unsubs: Unsubscribe[] = [];
  unsubs.push(
    onSnapshot(
      query(collection(db, 'tournaments'), limit(40)),
      (snap) => {
        state.tournaments = snap.docs.map((d) => d.data() as Tournament);
        syncSlotListeners(state.tournaments);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'tournament_matches'), limit(60)),
      (snap) => {
        state.matches = snap.docs.map((d) => sanitizePublicMatch(d.data() as AdminMatch));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'announcements'), limit(20)),
      (snap) => {
        state.announcements = snap.docs.map((d) => d.data() as Announcement);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'sponsor_matches'), where('published', '==', true), limit(25)),
      (snap) => {
        state.sponsorMatches = snap.docs.map((d) => d.data() as SponsorMatch);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'match_pairings'), limit(80)),
      (snap) => {
        state.matchPairings = snap.docs.map((d) => d.data() as MatchPairing);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'leaderboards'), limit(100)),
      (snap) => {
        state.leaderboards = snap.docs.map(
          (d) => d.data() as LeaderboardEntry & { tournamentId?: string }
        );
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'game_registry'), limit(20)),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as GameModuleConfig);
        state.gameModules = docs.length > 0 ? docs : DEFAULT_GAME_MODULES;
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'public_match_history'), where('showInPublicHistory', '==', true), limit(150)),
      (snap) => {
        state.matchHistory = snap.docs
          .map((d) => d.data() as MatchHistoryEntry)
          .filter((h) => h.showInPublicHistory !== false);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  for (const settingKey of ['support', 'payment', 'system_status', 'adsense', 'historical_rankings'] as const) {
    unsubs.push(
      onSnapshot(
        doc(db, 'platform_settings', settingKey),
        (snap) => {
          if (snap.exists()) {
            if (settingKey === 'support') {
              state.supportSettings = { ...defaultSupportSettings(), ...(snap.data() as Partial<SupportSettings>) };
            }
            if (settingKey === 'payment') {
              state.paymentSettings = { ...defaultPaymentSettings(), ...(snap.data() as Partial<PaymentSettings>) };
            }
            if (settingKey === 'system_status') {
              state.systemStatus = { ...defaultSystemStatus(), ...(snap.data() as Partial<SystemStatusBanner>) };
            }
            if (settingKey === 'adsense') {
              state.adsenseSettings = { ...defaultAdSenseSettings(), ...(snap.data() as Partial<AdSenseSettings>) };
            }
            if (settingKey === 'historical_rankings') {
              state.historicalRankings = snap.data() as HistoricalRankingAuditData;
            }
          }
          emit();
        },
        (err) => onError?.(err)
      )
    );
  }

  // Non-destructively restore any missing /slots entries for signed-in user or owner/admin
  unsubs.push(
    auth.onAuthStateChanged((fbUser) => {
      if (!fbUser || isDisposed) return;
      void (async () => {
        try {
          let canAdminRestore = isAuthorizedOwnerEmail(fbUser.email);
          if (!canAdminRestore) {
            const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid)).catch(() => null);
            canAdminRestore = Boolean(adminSnap?.exists() && (adminSnap.data() as { active?: boolean })?.active);
          }
          if (canAdminRestore) {
            const regsSnap = await getDocs(query(collection(db, 'registrations'), limit(200)));
            const regs = regsSnap.docs.map((d) =>
              normalizeRegistrationDoc(d.data() as Registration & { players?: Registration['roster'] })
            );
            await restoreMissingSlotsFromRegistrations(regs, true);
          } else if (fbUser.emailVerified) {
            const regsSnap = await getDocs(
              query(collection(db, 'registrations'), where('userId', '==', fbUser.uid), limit(50))
            );
            const regs = regsSnap.docs.map((d) =>
              normalizeRegistrationDoc(d.data() as Registration & { players?: Registration['roster'] })
            );
            await restoreMissingSlotsFromRegistrations(regs, false);
          }
        } catch {
          // Non-fatal background slot restoration
        }
      })();
    })
  );

  return () => {
    isDisposed = true;
    if (timer !== null) window.clearTimeout(timer);
    for (const u of slotUnsubs.values()) u();
    slotUnsubs.clear();
    for (const u of unsubs) u();
  };
}

export function computeUserWalletReconciliation(
  uid: string,
  wallet: WalletAccount,
  transactions: WalletTransaction[]
): UserWalletReconciliationView {
  const totalAdminFunded = roundCurrency(
    transactions
      .filter(
        (t) =>
          (t.type === 'ADMIN_CREDIT' || t.type === 'OWNER_ADJUSTMENT' || t.type === 'admin_adjustment') &&
          Number(t.amount) > 0
      )
      .reduce((s, t) => s + Number(t.amount || 0), 0)
  );
  const totalWinningCredited = roundCurrency(
    transactions
      .filter(
        (t) =>
          (t.type === 'MATCH_WINNING_CREDIT' ||
            t.type === 'KILL_REWARD' ||
            t.type === 'MATCH_KILL_REWARD' ||
            t.type === 'prize_credit') &&
          Number(t.amount) > 0
      )
      .reduce((s, t) => s + Number(t.amount || 0), 0)
  );
  const totalRefundsCredited = roundCurrency(
    transactions
      .filter(
        (t) =>
          (t.type === 'ENTRY_FEE_REFUND' || t.type === 'WITHDRAWAL_REFUND' || t.type === 'refund') &&
          Number(t.amount) > 0
      )
      .reduce((s, t) => s + Number(t.amount || 0), 0)
  );
  const totalEntryFeesDebited = roundCurrency(
    transactions
      .filter((t) => t.type === 'ENTRY_FEE_DEBIT' || t.type === 'entry_fee')
      .reduce((s, t) => s + Math.abs(Number(t.amount || 0)), 0)
  );
  const totalWithdrawalsPaid = roundCurrency(wallet.totalCompletedWithdrawals || 0);
  const expectedAvailableBalance =
    transactions.length > 0
      ? roundCurrency((wallet.openingBalance || 0) + transactions.reduce((s, t) => s + Number(t.amount || 0), 0))
      : Number(wallet.availableBalance || 0);
  const discrepancyAmount =
    transactions.length > 0
      ? roundCurrency(Number(wallet.availableBalance || 0) - expectedAvailableBalance)
      : 0;

  return {
    userId: uid,
    availableBalance: Number(wallet.availableBalance || 0),
    expectedAvailableBalance,
    discrepancyAmount,
    discrepancy: discrepancyAmount,
    healthy: Math.abs(discrepancyAmount) < 0.01,
    reservedEntryBalance: Number(wallet.reservedEntryBalance || 0),
    pendingWithdrawalBalance: Number(wallet.pendingWithdrawalBalance || 0),
    securityHoldAmount: Number(wallet.securityHoldAmount || 0),
    totalAdminFunded: Math.max(totalAdminFunded, Number(wallet.totalAdminFunding || 0)),
    totalWinningCredited: Math.max(totalWinningCredited, Number(wallet.totalVerifiedWinning || 0)),
    totalRefundsCredited: Math.max(totalRefundsCredited, Number(wallet.totalRefunds || 0)),
    totalEntryFeesDebited: Math.max(totalEntryFeesDebited, Number(wallet.totalEntryFees || 0)),
    totalWithdrawalsPaid,
    unwithdrawnWinningRemaining: Math.max(
      0,
      roundCurrency(Math.max(totalWinningCredited, Number(wallet.totalVerifiedWinning || 0)) - totalWithdrawalsPaid)
    ),
  };
}

export interface PlayerWorkspaceSnapshot {
  user: User;
  walletAccount: WalletAccount;
  walletReconciliation?: UserWalletReconciliationView;
  winningAllocations: MatchWinningAllocation[];
  financialDisputes: FinancialDispute[];
  registrations: Registration[];
  results: MatchResult[];
  teams: Team[];
  notifications: NotificationItemData[];
  payments: Payment[];
  tickets: SupportTicket[];
  disputes: Dispute[];
  walletTransactions: WalletTransaction[];
  refundRequests: RefundRequest[];
  withdrawalRequests: WithdrawalRequest[];
  matchHistory?: MatchHistoryEntry[];
  playerTournamentRequests?: PlayerTournamentRequest[];
  playerCreatedTournaments?: PlayerCreatedTournament[];
  playerTournamentRegistrations?: PlayerTournamentRegistration[];
  playerTournamentInvitations?: PlayerTournamentInvitation[];
  playerTournamentPayments?: PlayerTournamentPayment[];
  playerTournamentResults?: PlayerTournamentResult[];
  supportSettings: SupportSettings;
  paymentSettings: PaymentSettings;
}

type NotificationItemData = import('../types').NotificationItem;

export function subscribePlayerWorkspace(
  uid: string,
  onData: (data: PlayerWorkspaceSnapshot) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const initialWallet: WalletAccount = {
    walletId: uid,
    userId: uid,
    booyahId: 'BYH-000000',
    gameId: 'freefire',
    currency: 'INR',
    availableBalance: 0,
    reservedEntryBalance: 0,
    pendingWithdrawalBalance: 0,
    securityHoldAmount: 0,
    totalVerifiedWinning: 0,
    totalAdminFunding: 0,
    adminFundingCount: 0,
    totalRefunds: 0,
    totalEntryFees: 0,
    totalCompletedWithdrawals: 0,
    openingBalance: 0,
    securityStatus: 'ACTIVE',
    securityReason: null,
    securityUpdatedBy: null,
    securityUpdatedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const state: PlayerWorkspaceSnapshot = {
    user: {
      id: uid,
      uid,
      booyahId: 'BYH-000000',
      email: auth.currentUser?.email || '',
      ign: auth.currentUser?.displayName || 'Player',
      ffUid: '10000000',
      avatarUrl: '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
      rankLevel: 'Bronze Recruit',
      referralCode: '',
      referredBy: null,
      role: 'player',
      status: 'active',
      badges: [],
      walletBalance: 0,
      pointsBalance: 0,
      stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
      lastDailyClaimAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    walletAccount: initialWallet,
    walletReconciliation: computeUserWalletReconciliation(uid, initialWallet, []),
    winningAllocations: [],
    financialDisputes: [],
    registrations: [],
    results: [],
    teams: [],
    notifications: [],
    payments: [],
    tickets: [],
    disputes: [],
    walletTransactions: [],
    refundRequests: [],
    withdrawalRequests: [],
    matchHistory: [],
    playerTournamentRequests: [],
    playerCreatedTournaments: [],
    playerTournamentRegistrations: [],
    playerTournamentInvitations: [],
    playerTournamentPayments: [],
    playerTournamentResults: [],
    supportSettings: defaultSupportSettings(),
    paymentSettings: defaultPaymentSettings(),
  };

  let timer: number | null = null;
  const emit = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const recon = computeUserWalletReconciliation(uid, state.walletAccount, state.walletTransactions);
      onData({
        ...state,
        walletReconciliation: recon,
        user: {
          ...state.user,
          walletBalance: Number(state.walletAccount.availableBalance || state.user.walletBalance || 0),
        },
      });
    }, 35);
  };

  const unsubs: Unsubscribe[] = [];
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) state.user = snap.data() as User;
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'wallets', uid),
      (snap) => {
        if (snap.exists()) state.walletAccount = snap.data() as WalletAccount;
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'registrations'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const activeRegs = snap.docs
          .map((d) =>
            normalizeRegistrationDoc(d.data() as Registration & { players?: Registration['roster'] })
          )
          .filter((r) => !isRegistrationArchived(r));
        state.registrations = activeRegs;
        void restoreMissingSlotsFromRegistrations(activeRegs, false);
        emit();
        void (async () => {
          try {
            const uniqueTourIds = Array.from(new Set(activeRegs.map((r) => r.tournamentId))).slice(0, 20);
            const tourPairs = await Promise.all(
              uniqueTourIds.map(async (tid) => {
                const tSnap = await getDoc(doc(db, 'tournaments', tid)).catch(() => null);
                return [tid, tSnap?.exists() ? sanitizeTournamentPublic(tSnap.data() as Tournament) : null] as const;
              })
            );
            const tourMap = new Map<string, Tournament | null>(tourPairs);
            const enrichedRegs = await Promise.all(
              activeRegs.map(async (reg) => {
                const t = tourMap.get(reg.tournamentId) || null;
                const elig = t
                  ? evaluateTournamentRoomEligibility(t, reg)
                  : { eligible: false, reason: 'Tournament unavailable.' };
                const release = t
                  ? evaluateTournamentRoomRelease(t, Boolean(t.hasCredentialsSet))
                  : {
                      released: false,
                      reason: 'Tournament unavailable.',
                      effectiveStatus: 'Unpublished' as const,
                    };
                let roomId: string | null = null;
                let roomPassword: string | null = null;
                if (t && elig.eligible && release.released) {
                  const credSnap = await getDoc(
                    doc(db, 'tournaments', t.id, 'credentials', t.id)
                  ).catch(() => null);
                  if (credSnap?.exists()) {
                    const cred = credSnap.data() as { roomId?: string; roomPassword?: string };
                    roomId = cred.roomId || null;
                    roomPassword = cred.roomPassword || null;
                  }
                }
                const unlocked = Boolean(elig.eligible && release.released && roomId && roomPassword);
                return {
                  ...reg,
                  tournament: t,
                  roomAccessEligible: elig.eligible,
                  roomAccessReason: elig.reason,
                  tournamentRoom: t
                    ? {
                        tournamentId: t.id,
                        roomUnlocked: unlocked,
                        roomStatus: release.effectiveStatus,
                        roomPublishAt: t.roomPublishAt || null,
                        lockReason: unlocked ? null : !elig.eligible ? elig.reason : release.reason,
                        roomId: unlocked ? roomId : null,
                        roomPassword: unlocked ? roomPassword : null,
                      }
                    : null,
                };
              })
            );
            state.registrations = enrichedRegs;
            emit();
          } catch {
            // Keep basic registration list if enrichment read fails
          }
        })();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'payments'), where('userId', '==', uid), limit(50)),
      (snap) => {
        state.payments = snap.docs.map((d) => d.data() as Payment);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'results'), where('userId', '==', uid), limit(50)),
      (snap) => {
        state.results = snap.docs.map((d) => d.data() as MatchResult);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'wallet_transactions'), where('userId', '==', uid), limit(80)),
      (snap) => {
        state.walletTransactions = snap.docs
          .map((d) => d.data() as WalletTransaction)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'withdrawal_requests'), where('userId', '==', uid), limit(40)),
      (snap) => {
        state.withdrawalRequests = snap.docs
          .map((d) => d.data() as WithdrawalRequest)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'refund_requests'), where('userId', '==', uid), limit(40)),
      (snap) => {
        state.refundRequests = snap.docs
          .map((d) => d.data() as RefundRequest)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'teams'), where('captainId', '==', uid), limit(25)),
      (snap) => {
        state.teams = snap.docs.map((d) => d.data() as Team);
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'support_tickets'), where('userId', '==', uid), limit(30)),
      (snap) => {
        state.tickets = snap.docs
          .map((d) => d.data() as SupportTicket)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'notifications'), where('userId', 'in', [uid, 'ALL']), limit(40)),
      (snap) => {
        state.notifications = snap.docs
          .map((d) => d.data() as NotificationItemData)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'disputes'), where('reportedByUserId', '==', uid), limit(30)),
      (snap) => {
        state.disputes = snap.docs
          .map((d) => d.data() as Dispute)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'financial_disputes'), where('userId', '==', uid), limit(30)),
      (snap) => {
        state.financialDisputes = snap.docs
          .map((d) => d.data() as FinancialDispute)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        emit();
      },
      (err) => onError?.(err)
    )
  );
  let ownMatchHistoryBucket: MatchHistoryEntry[] = [];
  let publicMatchHistoryBucket: MatchHistoryEntry[] = [];
  const syncMergedMatchHistory = () => {
    const merged = new Map<string, MatchHistoryEntry>();
    for (const h of publicMatchHistoryBucket) {
      if (h.showInPublicHistory !== false) {
        merged.set(h.id || h.matchId, h);
      }
    }
    for (const h of ownMatchHistoryBucket) {
      merged.set(h.id || h.matchId, h);
    }
    state.matchHistory = Array.from(merged.values()).sort((a, b) =>
      (b.publishedAt || b.completedAt || b.createdAt || '').localeCompare(
        a.publishedAt || a.completedAt || a.createdAt || ''
      )
    );
    emit();
  };

  unsubs.push(
    onSnapshot(
      query(collection(db, 'public_match_history'), where('showInPublicHistory', '==', true), limit(150)),
      (snap) => {
        publicMatchHistoryBucket = snap.docs
          .map((d) => d.data() as MatchHistoryEntry)
          .filter((entry) => entry.showInPublicHistory !== false);
        syncMergedMatchHistory();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'match_history'),
        where('participantUserIds', 'array-contains', uid),
        limit(60)
      ),
      (snap) => {
        ownMatchHistoryBucket = snap.docs
          .map((d) => d.data() as MatchHistoryEntry)
          .filter((entry) => isPlayerInMatchHistoryEntry(entry, uid))
          .map((entry) => sanitizeMatchHistoryEntryForPlayer(entry, uid));
        syncMergedMatchHistory();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'platform_settings', 'support'),
      (snap) => {
        if (snap.exists()) state.supportSettings = snap.data() as SupportSettings;
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'platform_settings', 'payment'),
      (snap) => {
        if (snap.exists()) state.paymentSettings = snap.data() as PaymentSettings;
        emit();
      },
      (err) => onError?.(err)
    )
  );

  // Player-Created Tournament Ecosystem Subscriptions
  const mergeBuckets = <T extends { id: string }>(
    buckets: Record<string, T[]>,
    key: string,
    items: T[],
    sortFn?: (a: T, b: T) => number
  ): T[] => {
    buckets[key] = items;
    const map = new Map<string, T>();
    for (const list of Object.values(buckets)) {
      for (const item of list) {
        if (item?.id) map.set(item.id, item);
      }
    }
    const merged = Array.from(map.values());
    if (sortFn) merged.sort(sortFn);
    return merged;
  };

  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_requests'), where('creatorUserId', '==', uid), limit(50)),
      (snap) => {
        state.playerTournamentRequests = snap.docs
          .map((d) => d.data() as PlayerTournamentRequest)
          .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
        emit();
      },
      () => undefined
    )
  );

  const ptTourBuckets: Record<string, PlayerCreatedTournament[]> = {};
  const fetchedPrivateTours = new Map<string, PlayerCreatedTournament | null>();
  const pendingPrivateIds = new Set<string>();
  const assignPtTours = (bucket: string, items: PlayerCreatedTournament[]) => {
    state.playerCreatedTournaments = mergeBuckets(ptTourBuckets, bucket, items, (a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    emit();
  };
  const syncAccessiblePrivateTournaments = () => {
    const neededIds = new Set<string>();
    for (const r of state.playerTournamentRegistrations || []) {
      if (r.tournamentId && r.status !== 'Cancelled') neededIds.add(r.tournamentId);
    }
    for (const inv of state.playerTournamentInvitations || []) {
      if (inv.tournamentId && inv.status !== 'Declined' && inv.status !== 'Cancelled') {
        neededIds.add(inv.tournamentId);
      }
    }
    const existingPublicOrCreator = new Set<string>([
      ...(ptTourBuckets.public || []).map((t) => t.id),
      ...(ptTourBuckets.creator || []).map((t) => t.id),
    ]);
    const toFetch: string[] = [];
    for (const tid of neededIds) {
      if (existingPublicOrCreator.has(tid)) continue;
      if (!fetchedPrivateTours.has(tid) && !pendingPrivateIds.has(tid)) {
        toFetch.push(tid);
      }
    }
    const emitFetched = () => {
      const accessible: PlayerCreatedTournament[] = [];
      for (const tid of neededIds) {
        const docItem = fetchedPrivateTours.get(tid);
        if (docItem && docItem.visibility === 'Private' && docItem.published && docItem.status !== 'Cancelled') {
          accessible.push(docItem);
        }
      }
      assignPtTours('accessible_private', accessible);
    };
    emitFetched();
    if (toFetch.length === 0) return;
    for (const tid of toFetch.slice(0, 25)) {
      pendingPrivateIds.add(tid);
      getDoc(doc(db, 'player_created_tournaments', tid))
        .then((snap) => {
          fetchedPrivateTours.set(tid, snap.exists() ? (snap.data() as PlayerCreatedTournament) : null);
        })
        .catch(() => {
          fetchedPrivateTours.set(tid, null);
        })
        .finally(() => {
          pendingPrivateIds.delete(tid);
          emitFetched();
        });
    }
  };
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'player_created_tournaments'),
        where('published', '==', true),
        where('visibility', '==', 'Public'),
        limit(60)
      ),
      (snap) => assignPtTours('public', snap.docs.map((d) => d.data() as PlayerCreatedTournament)),
      () => undefined
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_created_tournaments'), where('creatorUserId', '==', uid), limit(40)),
      (snap) => assignPtTours('creator', snap.docs.map((d) => d.data() as PlayerCreatedTournament)),
      () => undefined
    )
  );

  const ptRegBuckets: Record<string, PlayerTournamentRegistration[]> = {};
  const assignPtRegs = (bucket: string, items: PlayerTournamentRegistration[]) => {
    state.playerTournamentRegistrations = mergeBuckets(ptRegBuckets, bucket, items, (a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    syncAccessiblePrivateTournaments();
    emit();
  };
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_registrations'), where('userId', '==', uid), limit(60)),
      (snap) => assignPtRegs('mine', snap.docs.map((d) => d.data() as PlayerTournamentRegistration)),
      () => undefined
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_registrations'), where('creatorUserId', '==', uid), limit(100)),
      (snap) => assignPtRegs('creator', snap.docs.map((d) => d.data() as PlayerTournamentRegistration)),
      () => undefined
    )
  );

  const ptInviteBuckets: Record<string, PlayerTournamentInvitation[]> = {};
  const assignPtInvites = (bucket: string, items: PlayerTournamentInvitation[]) => {
    state.playerTournamentInvitations = mergeBuckets(ptInviteBuckets, bucket, items, (a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    syncAccessiblePrivateTournaments();
    emit();
  };
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_invitations'), where('senderUserId', '==', uid), limit(50)),
      (snap) => assignPtInvites('sent', snap.docs.map((d) => d.data() as PlayerTournamentInvitation)),
      () => undefined
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_invitations'), where('creatorUserId', '==', uid), limit(50)),
      (snap) => assignPtInvites('creator', snap.docs.map((d) => d.data() as PlayerTournamentInvitation)),
      () => undefined
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_invitations'), where('inviteeUserId', '==', uid), limit(50)),
      (snap) => assignPtInvites('uid', snap.docs.map((d) => d.data() as PlayerTournamentInvitation)),
      () => undefined
    )
  );

  let identifierUnsubs: Unsubscribe[] = [];
  let lastBoundIdentifiersKey = '';
  const bindIdentifierInviteSubs = (u: User) => {
    const key = `${u.ffUid || ''}|${u.booyahId || ''}|${u.ign || ''}`;
    if (key === lastBoundIdentifiersKey) return;
    lastBoundIdentifiersKey = key;
    for (const iu of identifierUnsubs) iu();
    identifierUnsubs = [];
    const pairs: Array<[string, string | undefined]> = [
      ['ffUid', u.ffUid?.trim()],
      ['booyahId', u.booyahId?.trim()],
      ['ign', u.ign?.trim()],
    ];
    for (const [label, val] of pairs) {
      if (!val || val === 'BYH-000000' || val === '10000000') continue;
      identifierUnsubs.push(
        onSnapshot(
          query(collection(db, 'player_tournament_invitations'), where('inviteeIdentifier', '==', val), limit(30)),
          (snap) => assignPtInvites(`id_${label}`, snap.docs.map((d) => d.data() as PlayerTournamentInvitation)),
          () => undefined
        )
      );
    }
  };
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          bindIdentifierInviteSubs(snap.data() as User);
        }
      },
      () => undefined
    )
  );

  const ptPayBuckets: Record<string, PlayerTournamentPayment[]> = {};
  const assignPtPays = (bucket: string, items: PlayerTournamentPayment[]) => {
    state.playerTournamentPayments = mergeBuckets(ptPayBuckets, bucket, items, (a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    emit();
  };
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_payments'), where('payerUserId', '==', uid), limit(60)),
      (snap) => assignPtPays('payer', snap.docs.map((d) => d.data() as PlayerTournamentPayment)),
      () => undefined
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_payments'), where('creatorUserId', '==', uid), limit(100)),
      (snap) => assignPtPays('creator', snap.docs.map((d) => d.data() as PlayerTournamentPayment)),
      () => undefined
    )
  );

  const ptResultBuckets: Record<string, PlayerTournamentResult[]> = {};
  const assignPtResults = (bucket: string, items: PlayerTournamentResult[]) => {
    state.playerTournamentResults = mergeBuckets(ptResultBuckets, bucket, items, (a, b) =>
      (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt)
    );
    emit();
  };
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_results'), where('isPublic', '==', true), limit(50)),
      (snap) => assignPtResults('public', snap.docs.map((d) => d.data() as PlayerTournamentResult)),
      () => undefined
    )
  );
  unsubs.push(
    onSnapshot(
      query(collection(db, 'player_tournament_results'), where('creatorUserId', '==', uid), limit(40)),
      (snap) => assignPtResults('creator', snap.docs.map((d) => d.data() as PlayerTournamentResult)),
      () => undefined
    )
  );

  return () => {
    if (timer !== null) window.clearTimeout(timer);
    for (const u of unsubs) u();
    for (const iu of identifierUnsubs) iu();
  };
}

export function subscribeAdminWorkspace(
  adminInfo: AdminAccountInfo,
  onData: (data: AdminOverviewData) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const perms = new Set<AdminSectionId>(
    adminInfo.isOwner
      ? ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15']
      : Array.isArray(adminInfo.permissions)
      ? adminInfo.permissions
      : ['03', '04', '05', '07', '08', '11', '12']
  );
  const has = (sec: AdminSectionId) => adminInfo.isOwner || perms.has(sec);

  const state: AdminOverviewData = {
    stats: {
      totalPlayers: 0,
      suspendedPlayers: 0,
      totalTournaments: 0,
      upcomingTournaments: 0,
      liveTournaments: 0,
      liveMatches: 0,
      completedMatches: 0,
      pendingRegistrations: 0,
      verifiedRegistrations: 0,
      pendingResults: 0,
      pendingPayments: 0,
      openDisputes: 0,
      openTickets: 0,
      verifiedRevenue: 0,
    },
    players: [],
    wallets: [],
    tournaments: [],
    matches: [],
    registrations: [],
    results: [],
    unresolvedCompletedMatches: [],
    matchHistory: [],
    payments: [],
    refundRequests: [],
    withdrawalRequests: [],
    walletTransactions: [],
    financialDisputes: [],
    walletFraudAlerts: [],
    disputes: [],
    tickets: [],
    teams: [],
    announcements: [],
    matchPairings: [],
    bracketMatches: [],
    sponsorMatches: [],
    playerTournamentRequests: [],
    playerCreatedTournaments: [],
    playerTournamentRegistrations: [],
    playerTournamentInvitations: [],
    playerTournamentPayments: [],
    playerTournamentResults: [],
    auditLogs: [],
    admins: [],
    gameModules: DEFAULT_GAME_MODULES,
    settings: defaultAdminSettings(),
    supportSettings: defaultSupportSettings(),
    paymentSettings: defaultPaymentSettings(),
    adsenseSettings: defaultAdSenseSettings(),
    systemStatus: defaultSystemStatus(),
    tournamentRoomCredentials: has('05') ? {} : undefined,
  };

  let timer: number | null = null;
  const emit = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const recon = computeFinancialReconciliationClient({
        wallets: state.wallets || [],
        transactions: state.walletTransactions || [],
        payments: state.payments,
        withdrawals: state.withdrawalRequests || [],
        refunds: state.refundRequests || [],
      });

      const dupMap = new Map<string, DuplicateUtrGroup>();
      for (const p of state.payments) {
        const ref = normalizeUtr(p.transactionRef || '');
        if (!ref || p.gatewayMethod === 'Wallet' || p.gatewayMethod === 'System') continue;
        const g = dupMap.get(ref) || { transactionRef: ref, count: 0, paymentIds: [], totalAmount: 0 };
        g.count += 1;
        g.paymentIds.push(p.id);
        g.totalAmount += Number(p.amount || 0);
        dupMap.set(ref, g);
      }
      const duplicateUtrGroups = Array.from(dupMap.values()).filter((g) => g.count > 1);

      const archivedTourIds = new Set(
        state.tournaments.filter((t) => isTournamentArchivedOrPublished(t)).map((t) => t.id)
      );
      const archivedMatchIds = new Set(
        state.matches.filter((m) => isMatchArchivedOrPublished(m)).map((m) => m.id)
      );
      const activeTournaments = state.tournaments.filter((t) => !archivedTourIds.has(t.id));
      const activeMatches = state.matches.filter(
        (m) => !archivedMatchIds.has(m.id) && !archivedTourIds.has(m.tournamentId)
      );
      const unresolvedCompletedMatches = activeMatches.filter((m) => m.status === 'Completed');
      const activeRegistrations = state.registrations.filter(
        (r) => !isRegistrationArchived(r) && !archivedTourIds.has(r.tournamentId)
      );
      const activeResults = state.results.filter(
        (r) => !archivedMatchIds.has(r.matchId) && !archivedTourIds.has(r.tournamentId)
      );
      const activePairings = (state.matchPairings || []).filter(
        (mp) => (!mp.matchId || !archivedMatchIds.has(mp.matchId)) && !archivedTourIds.has(mp.tournamentId)
      );
      const activeBrackets = (state.bracketMatches || []).filter(
        (bm) => !archivedTourIds.has(bm.tournamentId)
      );
      const sortedHistory = [...(state.matchHistory || [])].sort((a, b) =>
        (b.publishedAt || b.completedAt || b.createdAt || '').localeCompare(
          a.publishedAt || a.completedAt || a.createdAt || ''
        )
      );

      const confirmedCount = activeRegistrations.filter((r) => r.status === 'Confirmed').length;
      const totalSlots = activeTournaments.reduce((s, t) => s + (Number(t.maxSlots) || 0), 0);

      onData({
        ...state,
        tournaments: activeTournaments,
        allTournaments: state.tournaments,
        matches: activeMatches,
        allMatches: state.matches,
        registrations: activeRegistrations,
        results: activeResults,
        matchPairings: activePairings,
        bracketMatches: activeBrackets,
        unresolvedCompletedMatches,
        matchHistory: sortedHistory,
        financialReconciliation: recon,
        duplicateUtrGroups,
        stats: {
          totalPlayers: state.players.length,
          suspendedPlayers: state.players.filter((p) => p.status === 'suspended').length,
          totalTournaments: activeTournaments.length,
          upcomingTournaments: activeTournaments.filter((t) => t.status === 'Upcoming').length,
          liveTournaments: activeTournaments.filter((t) => t.status === 'Live').length,
          liveMatches: activeMatches.filter((m) => m.status === 'Live' || m.status === 'In Progress').length,
          completedMatches: unresolvedCompletedMatches.length + sortedHistory.length,
          pendingRegistrations: activeRegistrations.filter(
            (r) => r.status === 'Pending Payment' || r.status === 'Pending Verification'
          ).length,
          verifiedRegistrations: confirmedCount,
          confirmedSquads: confirmedCount,
          availableSlots: Math.max(0, totalSlots - confirmedCount),
          totalRegistrations: activeRegistrations.length,
          totalSponsorMatches: (state.sponsorMatches || []).length,
          liveSponsorMatches: (state.sponsorMatches || []).filter((m) => m.isLive).length,
          pendingResults: activeResults.filter((r) => r.status === 'Pending').length,
          pendingPayments: state.payments.filter((p) => p.status === 'Pending').length,
          openDisputes:
            state.disputes.filter((d) => d.status === 'Open' || d.status === 'Under Review').length +
            (state.financialDisputes || []).filter((d) => d.status === 'Open' || d.status === 'Under Review').length,
          openTickets: state.tickets.filter((t) => t.status === 'Open' || t.status === 'In Progress').length,
          verifiedRevenue: roundCurrency(
            recon.totalEntryFeesVerified + recon.totalWalletTopupsVerified
          ),
        },
      });
    }, 45);
  };

  const unsubs: Unsubscribe[] = [];
  const attach = <T>(qRef: ReturnType<typeof query>, assign: (items: T[]) => void) => {
    unsubs.push(
      onSnapshot(
        qRef,
        (snap) => {
          assign(snap.docs.map((d) => d.data() as T));
          emit();
        },
        (err) => onError?.(err)
      )
    );
  };

  attach<Tournament>(query(collection(db, 'tournaments'), limit(60)), (items) => {
    state.tournaments = items.map(sanitizeTournamentPublic);
    if (has('05')) {
      void (async () => {
        try {
          const pairs = await Promise.all(
            state.tournaments.map(async (t) => {
              const shouldHideCreds =
                isTournamentArchivedOrPublished(t) ||
                t.status === 'Completed' ||
                t.status === 'Cancelled' ||
                t.roomStatus === 'Unpublished';
              if (shouldHideCreds) {
                return [
                  t.id,
                  {
                    tournamentId: t.id,
                    roomId: '',
                    roomPassword: '',
                    roomStatus: 'Unpublished' as const,
                    roomPublishAt: null,
                    hasCredentialsSet: false,
                    updatedAt: t.updatedAt,
                  },
                ] as const;
              }
              const cSnap = await getDoc(doc(db, 'tournaments', t.id, 'credentials', t.id)).catch(
                () => null
              );
              const credData = cSnap?.exists()
                ? (cSnap.data() as {
                    roomId?: string;
                    roomPassword?: string;
                    publishedBy?: string;
                    updatedAt?: string;
                  })
                : null;
              const roomId = credData?.roomId || '';
              const roomPassword = credData?.roomPassword || '';
              const hasCreds = Boolean(roomId && roomPassword);
              const effectiveStatus = computeEffectiveRoomStatus(
                t.roomStatus,
                t.roomPublishAt,
                hasCreds
              );
              return [
                t.id,
                {
                  tournamentId: t.id,
                  roomId,
                  roomPassword,
                  roomStatus: effectiveStatus,
                  roomPublishAt: t.roomPublishAt || null,
                  hasCredentialsSet: hasCreds,
                  updatedAt: credData?.updatedAt || t.updatedAt,
                  publishedBy: credData?.publishedBy,
                },
              ] as const;
            })
          );
          state.tournamentRoomCredentials = Object.fromEntries(pairs);
          emit();
        } catch {
          // Ignore non-fatal room credentials sync read error
        }
      })();
    }
  });
  attach<AdminMatch>(query(collection(db, 'tournament_matches'), limit(80)), (items) => {
    state.matches = items;
  });
  attach<Announcement>(query(collection(db, 'announcements'), limit(30)), (items) => {
    state.announcements = items;
  });
  attach<GameModuleConfig>(query(collection(db, 'game_registry'), limit(20)), (items) => {
    state.gameModules = items.length > 0 ? items : DEFAULT_GAME_MODULES;
  });

  if (has('04')) {
    attach<Registration>(query(collection(db, 'registrations'), limit(200)), (items) => {
      state.registrations = items.map((r) =>
        normalizeRegistrationDoc(r as Registration & { players?: Registration['roster'] })
      );
      void restoreMissingSlotsFromRegistrations(
        state.registrations.filter((r) => !isRegistrationArchived(r)),
        true
      );
    });
  }
  if (has('08')) {
    attach<MatchResult>(query(collection(db, 'results'), limit(120)), (items) => {
      state.results = items;
    });
  }
  if (has('07') || has('08') || has('12')) {
    attach<MatchHistoryEntry>(query(collection(db, 'match_history'), limit(120)), (items) => {
      state.matchHistory = items;
    });
  }
  if (has('07')) {
    attach<BracketMatch>(query(collection(db, 'bracket_matches'), limit(80)), (items) => {
      state.bracketMatches = items;
    });
  }
  if (has('03') || has('14')) {
    attach<SponsorMatch>(query(collection(db, 'sponsor_matches'), limit(40)), (items) => {
      state.sponsorMatches = items;
    });
  }
  if (has('03') || has('06') || has('08') || has('09')) {
    attach<PlayerTournamentRequest>(query(collection(db, 'player_tournament_requests'), limit(120)), (items) => {
      state.playerTournamentRequests = items.sort((a, b) =>
        (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
      );
    });
    attach<PlayerCreatedTournament>(query(collection(db, 'player_created_tournaments'), limit(120)), (items) => {
      state.playerCreatedTournaments = items.sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
    });
    attach<PlayerTournamentRegistration>(
      query(collection(db, 'player_tournament_registrations'), limit(200)),
      (items) => {
        state.playerTournamentRegistrations = items.sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );
      }
    );
    attach<PlayerTournamentInvitation>(query(collection(db, 'player_tournament_invitations'), limit(120)), (items) => {
      state.playerTournamentInvitations = items.sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
    });
    attach<PlayerTournamentPayment>(query(collection(db, 'player_tournament_payments'), limit(150)), (items) => {
      state.playerTournamentPayments = items.sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
    });
    attach<PlayerTournamentResult>(query(collection(db, 'player_tournament_results'), limit(100)), (items) => {
      state.playerTournamentResults = items.sort((a, b) =>
        (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt)
      );
    });
  }
  if (has('07') || has('05')) {
    attach<MatchPairing>(query(collection(db, 'match_pairings'), limit(100)), (items) => {
      state.matchPairings = items;
    });
  }
  if (has('09')) {
    attach<Payment>(query(collection(db, 'payments'), limit(120)), (items) => {
      state.payments = items;
    });
    attach<WithdrawalRequest>(query(collection(db, 'withdrawal_requests'), limit(100)), (items) => {
      state.withdrawalRequests = items;
    });
    attach<RefundRequest>(query(collection(db, 'refund_requests'), limit(100)), (items) => {
      state.refundRequests = items;
    });
    attach<FinancialDispute>(query(collection(db, 'financial_disputes'), limit(80)), (items) => {
      state.financialDisputes = items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
    attach<WalletFraudAlert>(query(collection(db, 'fraud_alerts'), limit(80)), (items) => {
      state.walletFraudAlerts = items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }
  if (has('09') || has('10') || has('12')) {
    attach<WalletAccount>(query(collection(db, 'wallets'), limit(120)), (items) => {
      state.wallets = items;
    });
    attach<WalletTransaction>(query(collection(db, 'wallet_transactions'), limit(120)), (items) => {
      state.walletTransactions = items;
    });
  }
  if (has('10') || has('04') || has('09') || has('12')) {
    attach<User>(query(collection(db, 'users'), limit(120)), (items) => {
      state.players = items;
    });
  }
  if (has('08') || has('14')) {
    attach<Dispute>(query(collection(db, 'disputes'), limit(80)), (items) => {
      state.disputes = items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }
  if (has('14')) {
    attach<SupportTicket>(query(collection(db, 'support_tickets'), limit(80)), (items) => {
      state.tickets = items;
    });
  }
  if (has('13') || has('02')) {
    attach<AuditLog>(query(collection(db, 'audit_logs'), limit(100)), (items) => {
      state.auditLogs = items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }
  if (adminInfo.isOwner) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'admins'), limit(100)),
        (snap) => {
          state.admins = snap.docs.map((d) => {
            const raw = d.data() as Partial<AdminAccountInfo>;
            return normalizeAdminAccountRecord(d.id, raw, {
              isOwnerEmail: isAuthorizedOwnerEmail(raw?.email),
            });
          });
          emit();
        },
        (err) => onError?.(err)
      )
    );
  }

  unsubs.push(
    onSnapshot(
      doc(db, 'admin_settings', 'security'),
      (snap) => {
        if (snap.exists()) {
          state.settings = {
            ...defaultAdminSettings(),
            ...(snap.data() as Partial<AdminSettingsInfo>),
          };
        }
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'platform_settings', 'support'),
      (snap) => {
        if (snap.exists()) {
          state.supportSettings = { ...defaultSupportSettings(), ...(snap.data() as Partial<SupportSettings>) };
        }
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'platform_settings', 'payment'),
      (snap) => {
        if (snap.exists()) {
          state.paymentSettings = { ...defaultPaymentSettings(), ...(snap.data() as Partial<PaymentSettings>) };
        }
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'platform_settings', 'system_status'),
      (snap) => {
        if (snap.exists()) {
          state.systemStatus = { ...defaultSystemStatus(), ...(snap.data() as Partial<SystemStatusBanner>) };
        }
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'platform_settings', 'adsense'),
      (snap) => {
        if (snap.exists()) {
          state.adsenseSettings = { ...defaultAdSenseSettings(), ...(snap.data() as Partial<AdSenseSettings>) };
        }
        emit();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    onSnapshot(
      doc(db, 'platform_settings', 'historical_rankings'),
      (snap) => {
        if (snap.exists()) {
          state.historicalRankingAudit = snap.data() as HistoricalRankingAuditData;
        }
        emit();
      },
      () => undefined
    )
  );

  return () => {
    if (timer !== null) window.clearTimeout(timer);
    for (const u of unsubs) u();
  };
}

/* ============================================================================
 * ATOMIC FIRESTORE TRANSACTIONS (DOUBLE-ENTRY LEDGER, UTR LOCK, SLOT LOCK)
 * ==========================================================================*/
export async function registerForTournamentAtomic(params: {
  tournamentId: string;
  squadName: string;
  captainName: string;
  captainUid: string;
  captainContact: string;
  roster: Array<{ ign: string; ffUid: string; playerName?: string; role?: string }>;
  preferredSlot?: number;
  paymentMode: 'Free' | 'UPI' | 'Wallet';
  manualUtr?: string;
  proofFileOrData?: File | string;
}): Promise<{
  registration: Registration;
  payment: Payment | null;
  tournamentCounts: { confirmedCount: number; waitlistCount: number };
}> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Please sign in first.');
  const uid = fbUser.uid;
  const nowIso = new Date().toISOString();

  let uploadedProofUrl: string | null = null;
  const paymentId = createClientId('pay');
  if (params.paymentMode === 'UPI' && params.proofFileOrData) {
    const up = await uploadPlayerPaymentProof(uid, paymentId, params.proofFileOrData);
    uploadedProofUrl = up.url;
  }

  const regDocId = `${uid}_${params.tournamentId}`;
  const cleanUtr = normalizeUtr(params.manualUtr || '');

  try {
    return await runTransaction(db, async (tx) => {
      const tourRef = doc(db, 'tournaments', params.tournamentId);
      const tourSnap = await tx.get(tourRef);
      if (!tourSnap.exists()) throw new Error('Tournament not found.');
      const tournament = tourSnap.data() as Tournament;

      if (tournament.status !== 'Upcoming' || tournament.registrationClosed) {
        throw new Error('Registrations are closed for this tournament.');
      }

      const regRef = doc(db, 'registrations', regDocId);
      const existingRegSnap = await tx.get(regRef);
      if (existingRegSnap.exists()) {
        const existingReg = existingRegSnap.data() as Registration;
        if (existingReg.status !== 'Cancelled') {
          throw new Error('You already have an active registration for this tournament.');
        }
      }

      const confirmedCount = Number(tournament.confirmedCount || 0);
      const waitlistCount = Number(tournament.waitlistCount || 0);
      const targetSlot = params.preferredSlot || confirmedCount + 1;
      const isWaitlist = targetSlot > tournament.maxSlots || confirmedCount >= tournament.maxSlots;

      if (!isWaitlist) {
        const slotRef = doc(db, 'tournaments', params.tournamentId, 'slots', String(targetSlot));
        const slotSnap = await tx.get(slotRef);
        if (slotSnap.exists()) {
          throw new Error(`Slot #${targetSlot} is already reserved. Please select another slot.`);
        }
      }

      const isPaid = tournament.entryType === 'Paid' && tournament.entryFee > 0;
      let createdPayment: Payment | null = null;
      let regStatus: Registration['status'] = isWaitlist ? 'Waitlisted' : 'Pending Verification';
      let payStatus: Registration['paymentStatus'] = isPaid ? 'Pending' : 'Free';

      if (isPaid) {
        if (params.paymentMode === 'Wallet') {
          const walletRef = doc(db, 'wallets', uid);
          const walletSnap = await tx.get(walletRef);
          if (!walletSnap.exists()) throw new Error('Wallet account not initialized.');
          const wallet = walletSnap.data() as WalletAccount;
          if (wallet.securityStatus !== 'ACTIVE') {
            throw new Error(`Wallet payments blocked while status is ${wallet.securityStatus}.`);
          }
          if (wallet.availableBalance < tournament.entryFee) {
            throw new Error('Insufficient BOOYAH Wallet balance.');
          }
          const nextBalance = roundCurrency(wallet.availableBalance - tournament.entryFee);
          const txId = createClientId('wtx');
          tx.update(walletRef, {
            availableBalance: nextBalance,
            totalEntryFees: roundCurrency((wallet.totalEntryFees || 0) + tournament.entryFee),
            updatedAt: nowIso,
          });
          tx.set(doc(db, 'wallet_transactions', txId), {
            id: txId,
            userId: uid,
            walletId: wallet.walletId || uid,
            gameId: tournament.gameId || 'freefire',
            type: 'ENTRY_FEE_DEBIT',
            amount: -tournament.entryFee,
            currency: 'INR',
            balanceBefore: wallet.availableBalance,
            balanceAfter: nextBalance,
            tournamentId: tournament.id,
            referenceId: regDocId,
            referenceType: 'registration',
            description: `Entry fee debit for ${tournament.title}`,
            actor: uid,
            createdAt: nowIso,
          });
          createdPayment = {
            id: paymentId,
            userId: uid,
            userIgn: params.captainName,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            slotNumber: isWaitlist ? null : targetSlot,
            squadName: params.squadName,
            type: 'Entry Fee',
            amount: tournament.entryFee,
            gatewayMethod: 'Wallet',
            transactionRef: `WALLET-${paymentId.slice(-8).toUpperCase()}`,
            status: 'Verified',
            adminNote: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          tx.set(doc(db, 'payments', paymentId), createdPayment);
          payStatus = 'Verified';
          regStatus = isWaitlist ? 'Waitlisted' : 'Confirmed';
        } else {
          if (cleanUtr.length < 6) {
            throw new Error('Valid UTR / Transaction Reference is required for paid UPI entry.');
          }
          const utrRef = doc(db, 'utr_index', cleanUtr);
          const utrSnap = await tx.get(utrRef);
          if (utrSnap.exists()) {
            throw new Error('Duplicate UTR reference detected. Submit a unique payment reference.');
          }
          tx.set(utrRef, {
            utr: cleanUtr,
            paymentId,
            userId: uid,
            createdAt: nowIso,
          });
          createdPayment = {
            id: paymentId,
            userId: uid,
            userIgn: params.captainName,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            slotNumber: isWaitlist ? null : targetSlot,
            squadName: params.squadName,
            type: 'Entry Fee',
            amount: tournament.entryFee,
            gatewayMethod: 'UPI',
            transactionRef: cleanUtr,
            ...(uploadedProofUrl ? { proofData: uploadedProofUrl.slice(0, 140000) } : {}),
            status: 'Pending',
            adminNote: null,
            resubmissionAllowed: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          tx.set(doc(db, 'payments', paymentId), createdPayment);
          payStatus = 'Pending';
          regStatus = isWaitlist ? 'Waitlisted' : 'Pending Payment';
        }
      }

      const assignedSlot = isWaitlist ? null : targetSlot;
      const registration: Registration = {
        id: regDocId,
        registrationCode: `REG-${regDocId.slice(-6).toUpperCase()}`,
        tournamentId: tournament.id,
        userId: uid,
        teamName: params.squadName.slice(0, 40),
        captainName: params.captainName.slice(0, 48),
        captainUid: params.captainUid,
        captainContact: params.captainContact.slice(0, 24),
        roster: params.roster.map((p) => ({
          ign: p.ign,
          ffUid: p.ffUid,
          playerName: p.playerName || p.ign,
          role: (p.role === 'Captain' ? 'Captain' : 'Player') as 'Captain' | 'Player',
          verificationStatus: 'PENDING' as const,
        })),
        slotNumber: assignedSlot,
        status: regStatus,
        paymentStatus: payStatus,
        playerVerificationStatus: 'PENDING',
        teamApproved: regStatus === 'Confirmed',
        paymentId: createdPayment?.id ?? null,
        transactionRef: createdPayment?.transactionRef ?? null,
        entryFee: tournament.entryFee,
        createdAt: nowIso,
      };

      tx.set(regRef, {
        id: registration.id,
        registrationCode: registration.registrationCode,
        tournamentId: registration.tournamentId,
        userId: registration.userId,
        teamName: registration.teamName,
        captainName: registration.captainName,
        captainUid: registration.captainUid,
        captainContact: registration.captainContact,
        roster: registration.roster,
        players: registration.roster,
        slotNumber: registration.slotNumber,
        status: registration.status,
        paymentStatus: registration.paymentStatus,
        playerVerificationStatus: registration.playerVerificationStatus,
        teamApproved: registration.teamApproved,
        paymentId: registration.paymentId,
        transactionRef: registration.transactionRef,
        entryFee: registration.entryFee,
        createdAt: registration.createdAt,
      });

      if (assignedSlot !== null) {
        tx.set(doc(db, 'tournaments', tournament.id, 'slots', String(assignedSlot)), {
          tournamentId: tournament.id,
          slotNumber: assignedSlot,
          registrationId: registration.id,
          userId: uid,
          teamName: registration.teamName,
          status: registration.status,
          updatedAt: nowIso,
        });
      }

      const nextConfirmed = isWaitlist ? confirmedCount : confirmedCount + 1;
      const nextWaitlist = isWaitlist ? waitlistCount + 1 : waitlistCount;
      tx.update(tourRef, {
        confirmedCount: nextConfirmed,
        waitlistCount: nextWaitlist,
        updatedAt: nowIso,
      });

      return {
        registration,
        payment: createdPayment,
        tournamentCounts: { confirmedCount: nextConfirmed, waitlistCount: nextWaitlist },
      };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `tournaments/${params.tournamentId}`);
  }
}

export async function requestWithdrawalAtomic(params: {
  amount: number;
  method: 'UPI' | 'Bank';
  upiId?: string;
  bankDetails?: {
    accountHolderName: string;
    accountNumber?: string;
    accountNumberMasked?: string;
    bankName?: string;
    ifsc?: string;
    ifscCode?: string;
  };
}): Promise<{ withdrawal: WithdrawalRequest; wallet: WalletAccount; user: User | null }> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Sign in required.');
  const uid = fbUser.uid;
  const amount = roundCurrency(params.amount);
  if (amount < 100 || amount > 100000) {
    throw new Error('Withdrawal amount must be between ₹100 and ₹1,00,000.');
  }
  const nowIso = new Date().toISOString();
  const withdrawalId = createClientId('wd');
  const txId = createClientId('wtx');

  const cleanUpi = String(params.upiId || '').trim().slice(0, 100);
  const rawAcct = String(
    params.bankDetails?.accountNumber || params.bankDetails?.accountNumberMasked || ''
  )
    .replace(/\s+/g, '')
    .trim()
    .slice(0, 32);
  const maskedAcct =
    rawAcct.length > 4
      ? `${'*'.repeat(Math.min(8, rawAcct.length - 4))}${rawAcct.slice(-4)}`
      : rawAcct;
  const cleanHolder = String(params.bankDetails?.accountHolderName || '').trim().slice(0, 80);
  const cleanBankName = String(params.bankDetails?.bankName || '').trim().slice(0, 80);
  const cleanIfsc = String(params.bankDetails?.ifscCode || params.bankDetails?.ifsc || '')
    .trim()
    .toUpperCase()
    .slice(0, 16);

  if (params.method === 'UPI' && cleanUpi.length < 3) {
    throw new Error('Please enter a valid UPI ID.');
  }
  if (
    params.method === 'Bank' &&
    (!cleanHolder || rawAcct.length < 6 || cleanIfsc.length < 6 || !cleanBankName)
  ) {
    throw new Error('Please fill complete Bank Holder Name, Account Number, IFSC, and Bank Name.');
  }

  try {
    return await runTransaction(db, async (tx) => {
      const walletRef = doc(db, 'wallets', uid);
      const userRef = doc(db, 'users', uid);
      const walletSnap = await tx.get(walletRef);
      const userSnap = await tx.get(userRef);
      if (!walletSnap.exists()) throw new Error('Wallet account not found.');
      const wallet = walletSnap.data() as WalletAccount;
      if (wallet.securityStatus !== 'ACTIVE') {
        throw new Error(`Withdrawals blocked while wallet security status is ${wallet.securityStatus}.`);
      }
      if (wallet.availableBalance < amount) {
        throw new Error('Insufficient available balance for withdrawal.');
      }

      const nextAvailable = roundCurrency(wallet.availableBalance - amount);
      const nextPending = roundCurrency((wallet.pendingWithdrawalBalance || 0) + amount);
      const currentUser = userSnap.exists() ? (userSnap.data() as User) : null;
      const userIgn = currentUser?.ign || 'Player';

      const withdrawal: WithdrawalRequest = {
        id: withdrawalId,
        withdrawalCode: `WD-${withdrawalId.slice(-6).toUpperCase()}`,
        userId: uid,
        booyahId: wallet.booyahId,
        walletId: wallet.walletId,
        userIgn,
        amount,
        method: params.method,
        upiId: params.method === 'UPI' ? cleanUpi : '',
        ...(params.method === 'Bank' && params.bankDetails
          ? {
              bankDetails: {
                accountHolderName: cleanHolder,
                accountNumber: rawAcct,
                ifscCode: cleanIfsc,
                bankName: cleanBankName,
              },
            }
          : {}),
        maskedDestination:
          params.method === 'UPI' && cleanUpi
            ? `${cleanUpi.slice(0, 3)}***${cleanUpi.slice(-4)}`
            : maskedAcct || 'Bank Account',
        status: 'Pending',
        stage: 'Requested',
        stageHistory: [
          {
            stage: 'Requested',
            timestamp: nowIso,
            actor: uid,
            note: 'Player requested withdrawal',
          },
        ],
        walletTransactionId: txId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.update(walletRef, {
        availableBalance: nextAvailable,
        pendingWithdrawalBalance: nextPending,
        updatedAt: nowIso,
      });
      tx.set(doc(db, 'wallet_transactions', txId), {
        id: txId,
        userId: uid,
        walletId: wallet.walletId,
        gameId: wallet.gameId || 'freefire',
        type: 'WITHDRAWAL_RESERVATION',
        amount: -amount,
        currency: 'INR',
        balanceBefore: wallet.availableBalance,
        balanceAfter: nextAvailable,
        referenceId: withdrawalId,
        referenceType: 'withdrawal',
        description: `Withdrawal request reserved (${params.method})`,
        actor: uid,
        createdAt: nowIso,
      });
      tx.set(doc(db, 'withdrawal_requests', withdrawalId), withdrawal);

      return {
        withdrawal,
        wallet: {
          ...wallet,
          availableBalance: nextAvailable,
          pendingWithdrawalBalance: nextPending,
          updatedAt: nowIso,
        },
        user: currentUser
          ? {
              ...currentUser,
              walletBalance: nextAvailable,
              updatedAt: nowIso,
            }
          : null,
      };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `wallets/${uid}`);
  }
}

export async function processWithdrawalAtomic(params: {
  withdrawalId: string;
  decision: 'Approved' | 'Paid' | 'Rejected' | 'Under Review';
  transactionRef?: string;
  adminNote?: string;
}): Promise<WithdrawalRequest> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('Admin sign in required.');
  const nowIso = new Date().toISOString();
  const auditId = createClientId('aud');

  try {
    return await runTransaction(db, async (tx) => {
      const wdRef = doc(db, 'withdrawal_requests', params.withdrawalId);
      const wdSnap = await tx.get(wdRef);
      if (!wdSnap.exists()) throw new Error('Withdrawal request not found.');
      const wd = wdSnap.data() as WithdrawalRequest;
      const walletRef = doc(db, 'wallets', wd.userId);
      const userRef = doc(db, 'users', wd.userId);
      const [walletSnap, userSnap] = await Promise.all([tx.get(walletRef), tx.get(userRef)]);
      if (!walletSnap.exists()) throw new Error('Player wallet not found.');
      const wallet = walletSnap.data() as WalletAccount;

      if (params.decision === 'Paid') {
        const settleTxId = createClientId('wtx');
        tx.update(walletRef, {
          pendingWithdrawalBalance: Math.max(
            0,
            roundCurrency((wallet.pendingWithdrawalBalance || 0) - wd.amount)
          ),
          totalCompletedWithdrawals: roundCurrency(
            (wallet.totalCompletedWithdrawals || 0) + wd.amount
          ),
          updatedAt: nowIso,
        });
        tx.set(doc(db, 'wallet_transactions', settleTxId), {
          id: settleTxId,
          userId: wd.userId,
          walletId: wallet.walletId,
          gameId: wallet.gameId || 'freefire',
          type: 'WITHDRAWAL_PAID',
          amount: 0,
          currency: 'INR',
          balanceBefore: wallet.availableBalance,
          balanceAfter: wallet.availableBalance,
          referenceId: wd.id,
          referenceType: 'withdrawal',
          description: `Withdrawal settled (${params.transactionRef || 'Manual payout'})`.slice(0, 380),
          actor: (adminUser.email || adminUser.uid).slice(0, 160),
          createdAt: nowIso,
        });
      } else if (params.decision === 'Rejected') {
        const nextAvail = roundCurrency(wallet.availableBalance + wd.amount);
        const refundTxId = createClientId('wtx');
        tx.update(walletRef, {
          availableBalance: nextAvail,
          pendingWithdrawalBalance: Math.max(
            0,
            roundCurrency((wallet.pendingWithdrawalBalance || 0) - wd.amount)
          ),
          updatedAt: nowIso,
        });
        if (userSnap.exists()) {
          tx.update(userRef, {
            walletBalance: nextAvail,
            updatedAt: nowIso,
          });
        }
        tx.set(doc(db, 'wallet_transactions', refundTxId), {
          id: refundTxId,
          userId: wd.userId,
          walletId: wallet.walletId,
          gameId: wallet.gameId || 'freefire',
          type: 'WITHDRAWAL_REFUND',
          amount: wd.amount,
          currency: 'INR',
          balanceBefore: wallet.availableBalance,
          balanceAfter: nextAvail,
          referenceId: wd.id,
          referenceType: 'withdrawal',
          description: `Withdrawal rejected & reversed: ${params.adminNote || 'Admin review'}`.slice(0, 380),
          actor: (adminUser.email || adminUser.uid).slice(0, 160),
          createdAt: nowIso,
        });
      }

      const updated: WithdrawalRequest = {
        ...wd,
        status: params.decision,
        ...(params.transactionRef ? { transactionRef: params.transactionRef } : {}),
        ...(params.adminNote ? { adminNote: params.adminNote } : {}),
        reviewedBy: adminUser.email || adminUser.uid,
        reviewedAt: nowIso,
        ...(params.decision === 'Paid'
          ? { paidBy: adminUser.email || adminUser.uid, paidAt: nowIso }
          : {}),
        updatedAt: nowIso,
      };

      tx.update(wdRef, {
        status: updated.status,
        ...(updated.transactionRef ? { transactionRef: updated.transactionRef } : {}),
        ...(updated.adminNote ? { adminNote: updated.adminNote } : {}),
        reviewedBy: updated.reviewedBy,
        reviewedAt: updated.reviewedAt,
        ...(updated.paidBy ? { paidBy: updated.paidBy, paidAt: updated.paidAt } : {}),
        updatedAt: nowIso,
      });

      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        adminId: adminUser.uid,
        adminIgn: adminUser.email || 'Admin',
        action: `WITHDRAWAL_${params.decision.toUpperCase()}`,
        targetType: 'withdrawal_request',
        targetId: wd.id,
        details: `Processed withdrawal ${wd.id} -> ${params.decision}`,
        createdAt: nowIso,
      });

      return updated;
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `withdrawal_requests/${params.withdrawalId}`);
  }
}

export async function fundOrCorrectWalletAtomic(params: {
  userId: string;
  amount: number;
  type: 'ADMIN_CREDIT' | 'OWNER_ADJUSTMENT' | 'PAYMENT_CORRECTION' | 'REVERSAL';
  reason: string;
  referenceId?: string;
  gameId?: string;
}): Promise<{ wallet: WalletAccount; transaction: WalletTransaction; user: User | null }> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('Admin sign in required.');
  const nowIso = new Date().toISOString();
  const txId = createClientId('wtx');
  const auditId = createClientId('aud');
  const delta = roundCurrency(params.amount);

  try {
    return await runTransaction(db, async (tx) => {
      const walletRef = doc(db, 'wallets', params.userId);
      const userRef = doc(db, 'users', params.userId);
      const [walletSnap, userSnap] = await Promise.all([tx.get(walletRef), tx.get(userRef)]);
      if (!walletSnap.exists()) throw new Error('Player wallet not found.');
      const wallet = walletSnap.data() as WalletAccount;
      const userData = userSnap.exists() ? (userSnap.data() as User) : null;
      const nextAvail = roundCurrency(wallet.availableBalance + delta);
      if (nextAvail < 0) throw new Error('Wallet balance cannot drop below ₹0.');

      const ledgerEntry: WalletTransaction = {
        id: txId,
        userId: params.userId,
        walletId: wallet.walletId,
        userIgn: userData?.ign || wallet.booyahId,
        gameId: params.gameId || wallet.gameId || 'freefire',
        type: params.type,
        amount: delta,
        currency: 'INR',
        balanceBefore: wallet.availableBalance,
        balanceAfter: nextAvail,
        referenceId: params.referenceId?.trim() || auditId,
        referenceType: params.type === 'ADMIN_CREDIT' ? 'admin_funding' : 'admin_adjustment',
        description: params.reason.slice(0, 360),
        actor: adminUser.email || adminUser.uid,
        createdAt: nowIso,
      };

      const updatedWallet: WalletAccount = {
        ...wallet,
        availableBalance: nextAvail,
        totalAdminFunding:
          params.type === 'ADMIN_CREDIT' && delta > 0
            ? roundCurrency((wallet.totalAdminFunding || 0) + delta)
            : wallet.totalAdminFunding,
        adminFundingCount:
          params.type === 'ADMIN_CREDIT' && delta > 0
            ? (wallet.adminFundingCount || 0) + 1
            : wallet.adminFundingCount,
        updatedAt: nowIso,
      };

      tx.update(walletRef, {
        availableBalance: nextAvail,
        totalAdminFunding: updatedWallet.totalAdminFunding,
        adminFundingCount: updatedWallet.adminFundingCount,
        updatedAt: nowIso,
      });
      if (userSnap.exists()) {
        tx.update(userRef, { walletBalance: nextAvail, updatedAt: nowIso });
      }
      tx.set(doc(db, 'wallet_transactions', txId), ledgerEntry);
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        adminId: adminUser.uid,
        adminIgn: adminUser.email || 'Admin',
        action: params.type,
        targetType: 'wallet',
        targetId: params.userId,
        details: `${params.type} (${delta >= 0 ? '+' : ''}₹${delta}): ${params.reason}`.slice(0, 380),
        createdAt: nowIso,
      });

      return { wallet: updatedWallet, transaction: ledgerEntry, user: userData };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `wallets/${params.userId}`);
  }
}

export async function verifyOrRejectPaymentAtomic(params: {
  paymentId: string;
  status: 'Verified' | 'Rejected' | 'Refunded';
  adminNote?: string;
  allowResubmit?: boolean;
}): Promise<{ payment: Payment }> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('Admin sign in required.');
  const nowIso = new Date().toISOString();
  const auditId = createClientId('aud');

  try {
    return await runTransaction(db, async (tx) => {
      const payRef = doc(db, 'payments', params.paymentId);
      const paySnap = await tx.get(payRef);
      if (!paySnap.exists()) throw new Error('Payment record not found.');
      const pay = paySnap.data() as Payment;

      let regSnap: any = null;
      let slotSnap: any = null;
      let regRef: any = null;
      let slotRef: any = null;

      if (pay.tournamentId) {
        regRef = doc(db, 'registrations', `${pay.userId}_${pay.tournamentId}`);
        regSnap = await tx.get(regRef);
        if (regSnap.exists()) {
          const reg = regSnap.data() as Registration;
          if (reg.slotNumber) {
            slotRef = doc(db, 'tournaments', pay.tournamentId, 'slots', String(reg.slotNumber));
            slotSnap = await tx.get(slotRef);
          }
        }
      }

      // NOW ALL READS ARE COMPLETED BEFORE ANY WRITES
      const history = Array.isArray(pay.verificationHistory) ? [...pay.verificationHistory] : [];
      history.push({
        timestamp: nowIso,
        status: params.status,
        note: params.adminNote || `Updated to ${params.status}`,
        actor: adminUser.email || adminUser.uid,
      });

      const updated: Payment = {
        ...pay,
        status: params.status,
        adminNote: params.adminNote || pay.adminNote,
        resubmissionAllowed: Boolean(params.status === 'Rejected' && params.allowResubmit),
        verificationHistory: history,
        updatedAt: nowIso,
      };

      tx.update(payRef, {
        status: updated.status,
        adminNote: updated.adminNote || '',
        resubmissionAllowed: Boolean(updated.resubmissionAllowed),
        verificationHistory: history,
        updatedAt: nowIso,
      });

      if (regSnap && regSnap.exists()) {
        const reg = regSnap.data() as Registration;
        tx.update(regRef, {
          paymentStatus: params.status,
          resubmissionAllowed: Boolean(updated.resubmissionAllowed),
          status:
            params.status === 'Verified'
              ? 'Confirmed'
              : params.status === 'Refunded'
              ? 'Cancelled'
              : 'Pending Payment',
          ...(params.status === 'Verified' ? { teamApproved: true } : {}),
          ...(params.adminNote ? { rejectionReason: params.adminNote.slice(0, 400) } : {}),
        });

        if (slotSnap && slotSnap.exists()) {
          if (params.status === 'Refunded') {
            tx.delete(slotRef);
          } else {
            tx.update(slotRef, {
              status: params.status === 'Verified' ? 'Confirmed' : 'Pending Payment',
              updatedAt: nowIso,
            });
          }
        }
      }

      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        adminId: adminUser.uid,
        adminIgn: adminUser.email || 'Admin',
        action: `PAYMENT_${params.status.toUpperCase()}`,
        targetType: 'payment',
        targetId: pay.id,
        details: `Payment ${pay.id} set to ${params.status}`.slice(0, 380),
        createdAt: nowIso,
      });

      return { payment: updated };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `payments/${params.paymentId}`);
  }
}

export async function updateProfileAvatarAndInfo(params: {
  ign?: string;
  ffUid?: string;
  bgmiUid?: string;
  codmUid?: string;
  avatarUrlOrFile?: File | string;
}): Promise<User> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Sign in required.');
  const uid = fbUser.uid;
  const nowIso = new Date().toISOString();

  let finalAvatar = typeof params.avatarUrlOrFile === 'string' ? params.avatarUrlOrFile : undefined;
  if (params.avatarUrlOrFile && (params.avatarUrlOrFile instanceof File || params.avatarUrlOrFile.startsWith('data:image/'))) {
    const up = await uploadPlayerAvatar(uid, params.avatarUrlOrFile);
    finalAvatar = up.url;
  }

  try {
    const refDoc = doc(db, 'users', uid);
    const patch: Record<string, unknown> = { updatedAt: nowIso };
    if (params.ign?.trim()) patch.ign = params.ign.trim().slice(0, 24);
    if (params.ffUid?.trim() && /^\d{8,12}$/.test(params.ffUid.trim())) {
      patch.ffUid = params.ffUid.trim();
      patch.needsProfileCompletion = false;
    }
    if (typeof params.bgmiUid === 'string') patch.bgmiUid = params.bgmiUid.trim().slice(0, 24);
    if (typeof params.codmUid === 'string') patch.codmUid = params.codmUid.trim().slice(0, 24);
    if (finalAvatar) patch.avatarUrl = finalAvatar.slice(0, 500);

    await updateDoc(refDoc, patch);
    const fresh = await getDoc(refDoc);
    return fresh.data() as User;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function submitMatchResultProofClient(params: {
  matchId: string;
  placement: number;
  kills: number;
  screenshotFileOrData?: File | string | null;
}): Promise<MatchResult> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Sign in required.');
  const uid = fbUser.uid;
  const nowIso = new Date().toISOString();
  const resultId = createClientId('res');

  let screenshotData: string | null = null;
  if (params.screenshotFileOrData) {
    const up = await uploadMatchResultProof(params.matchId, uid, params.screenshotFileOrData);
    screenshotData = up.url.slice(0, 140000);
  }

  try {
    const matchSnap = await getDoc(doc(db, 'tournament_matches', params.matchId));
    if (!matchSnap.exists()) throw new Error('Match not found.');
    const match = matchSnap.data() as AdminMatch;
    const result: MatchResult = {
      id: resultId,
      tournamentId: match.tournamentId,
      matchId: match.id,
      registrationId: `${uid}_${match.tournamentId}`,
      userId: uid,
      teamName: fbUser.displayName || 'Solo',
      ign: fbUser.displayName || 'Player',
      slotNumber: 0,
      placement: params.placement,
      kills: params.kills,
      killPoints: params.kills,
      positionPoints: DEFAULT_POSITION_POINTS[String(params.placement)] || 0,
      totalPoints: params.kills + (DEFAULT_POSITION_POINTS[String(params.placement)] || 0),
      screenshotData: screenshotData || null,
      status: 'Pending',
      verifiedBy: null,
      rejectionReason: null,
      submittedAt: nowIso,
      verifiedAt: null,
    };
    await setDoc(doc(db, 'results', resultId), result);
    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `results/${resultId}`);
  }
}

export async function verifyAdminStatusInFirestore(
  fbUser: FirebaseUser | null,
  options?: { throwOnFirestoreError?: boolean }
): Promise<AdminAccountInfo | null> {
  if (!fbUser) return null;
  const uid = fbUser.uid;
  const nowIso = new Date().toISOString();
  const isOwnerEmail = isAuthorizedOwnerEmail(fbUser.email);

  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (snap.exists()) {
      const data = snap.data() as AdminAccountInfo & { active?: boolean };
      if (!data.active || data.status === 'suspended' || data.status === 'revoked') {
        return null;
      }
      if (isOwnerEmail && !fbUser.emailVerified) {
        return null;
      }
      return normalizeAdminAccountRecord(snap.id, data, {
        isOwnerEmail: Boolean(data.isOwner || isAuthorizedOwnerEmail(data.email) || (isOwnerEmail && fbUser.emailVerified)),
      });
    }

    if (isOwnerEmail && fbUser.emailVerified) {
      const rawOwnerName = (fbUser.displayName || '').trim();
      const safeOwnerName =
        rawOwnerName.length >= 2 ? rawOwnerName.slice(0, 48) : 'Project Owner';
      const ownerDoc = {
        uid,
        email: (fbUser.email || '').trim().toLowerCase(),
        displayName: safeOwnerName,
        role: 'admin' as const,
        isOwner: true,
        grantedBy: 'system_owner',
        active: true,
        permissions: [
          '01', '02', '03', '04', '05', '06', '07', '08',
          '09', '10', '11', '12', '13', '14', '15',
        ] as AdminSectionId[],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(db, 'admins', uid), ownerDoc, { merge: true });
      return {
        ...ownerDoc,
        id: uid,
      };
    }
    return null;
  } catch (err) {
    const fbCode =
      typeof (err as { code?: unknown })?.code === 'string'
        ? (err as { code: string }).code
        : 'unknown';
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.warn(`[verifyAdminStatusInFirestore] admins/${uid} (${fbCode}): ${rawMsg}`);
    if (options?.throwOnFirestoreError) {
      const enriched = new Error(
        `Firestore error verifying admins/${uid} [${fbCode}]: ${rawMsg}`
      ) as Error & { code?: string };
      enriched.code = fbCode;
      throw enriched;
    }
    return null;
  }
}

export interface PlayerAiChatMessageRecord {
  id: string;
  userId: string;
  playerIgn?: string;
  playerEmail?: string;
  role: 'player' | 'assistant';
  text: string;
  language?: string;
  topic?: string;
  sources?: Array<{ title: string; url: string }>;
  learningEntryId?: string | null;
  createdAt: string;
}

export interface AiLearningFeedEntry {
  id: string;
  userId: string;
  playerIgn?: string;
  chatMessageId?: string | null;
  topic: string;
  languageDetected: string;
  playerIntent: string;
  communicationPattern?: string;
  learnedStrategy?: string;
  summaryForMasterAi: string;
  groundingUrls?: string[];
  status: 'Learned · Queued for Master AI' | 'Synced to Master AI' | 'Archived';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export async function getDefaultAiControlStateFromFirestore() {
  const defaultState = {
    id: 'global',
    globalAutonomousAi: false,
    automations: {
      autoRecovery: false,
      autoBackupRestore: false,
      autoRepair: false,
      autoConfigRestore: false,
      autoTournamentGen: false,
      autoTournamentRefresh: false,
      backgroundAiTasks: false,
      scheduledAiExecution: false,
      autoDbSync: false,
      autoMaintenance: false,
      aiTriggeredRestart: false,
    },
    departmentsEnabled: {
      guardian: false,
      security: false,
      bug_detection: false,
      auto_repair: false,
      system_monitoring: false,
      database: false,
      research: false,
      analysis: false,
      development: false,
      testing: false,
      tournament_mgmt: true,
      player_reg: true,
      emergency_response: false,
      learning: true,
    } as Record<string, boolean>,
    masterAiLearningOnly: true,
    tournamentAiOnly: true,
    updatedBy: 'system',
    updatedAt: new Date(0).toISOString(),
  };
  try {
    const snap = await getDoc(doc(db, 'ai_control_state', 'global'));
    if (snap.exists()) {
      const raw = snap.data() as Partial<typeof defaultState>;
      return {
        ...defaultState,
        ...raw,
        automations: {
          ...defaultState.automations,
          ...(raw.automations || {}),
        },
        departmentsEnabled: {
          ...defaultState.departmentsEnabled,
          ...(raw.departmentsEnabled || {}),
        },
      };
    }
  } catch {
    // ignore if unauthenticated or not provisioned yet
  }
  return defaultState;
}

export async function fetchPlayerAiChatsFromFirestore(
  userId: string,
  maxItems = 50
): Promise<PlayerAiChatMessageRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'ai_player_chats'), where('userId', '==', userId), limit(maxItems))
    );
    return snap.docs
      .map((d) => d.data() as PlayerAiChatMessageRecord)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function fetchAllPlayerAiChatsForAdminFromFirestore(
  maxItems = 60
): Promise<PlayerAiChatMessageRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'ai_player_chats'), limit(maxItems)));
    return snap.docs
      .map((d) => d.data() as PlayerAiChatMessageRecord)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function fetchAiLearningFeedFromFirestore(
  maxItems = 60
): Promise<AiLearningFeedEntry[]> {
  try {
    const snap = await getDocs(query(collection(db, 'ai_learning_feed'), limit(maxItems)));
    return snap.docs
      .map((d) => d.data() as AiLearningFeedEntry)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function savePlayerAiExchangeToFirestore(params: {
  userId: string;
  playerIgn: string;
  playerEmail: string;
  playerMessage: string;
  aiReply: string;
  languageDetected: string;
  topic: string;
  sources: Array<{ title: string; url: string }>;
  learning: {
    playerIntent: string;
    communicationPattern: string;
    learnedStrategy: string;
    summaryForMasterAi: string;
  };
}): Promise<{
  playerMsg: PlayerAiChatMessageRecord;
  assistantMsg: PlayerAiChatMessageRecord;
  learningEntry: AiLearningFeedEntry;
}> {
  const nowMs = Date.now();
  const playerIso = new Date(nowMs).toISOString();
  const aiIso = new Date(nowMs + 5).toISOString();
  const playerMsgId = createClientId('pmsg');
  const aiMsgId = createClientId('amsg');
  const learningId = createClientId('lrn');

  const safeIgn = (params.playerIgn || 'Player').slice(0, 48);
  const safeEmail = (params.playerEmail || '').slice(0, 160);
  const safeSources = (params.sources || []).slice(0, 6).map((s) => ({
    title: String(s.title || '').slice(0, 120),
    url: String(s.url || '').slice(0, 300),
  }));

  const playerMsg: PlayerAiChatMessageRecord = {
    id: playerMsgId,
    userId: params.userId,
    playerIgn: safeIgn,
    playerEmail: safeEmail,
    role: 'player',
    text: params.playerMessage.slice(0, 4000),
    language: params.languageDetected.slice(0, 24),
    topic: params.topic.slice(0, 120),
    sources: [],
    learningEntryId: learningId,
    createdAt: playerIso,
  };

  const assistantMsg: PlayerAiChatMessageRecord = {
    id: aiMsgId,
    userId: params.userId,
    playerIgn: safeIgn,
    playerEmail: safeEmail,
    role: 'assistant',
    text: params.aiReply.slice(0, 4000),
    language: params.languageDetected.slice(0, 24),
    topic: params.topic.slice(0, 120),
    sources: safeSources,
    learningEntryId: learningId,
    createdAt: aiIso,
  };

  const learningEntry: AiLearningFeedEntry = {
    id: learningId,
    userId: params.userId,
    playerIgn: safeIgn,
    chatMessageId: aiMsgId,
    topic: params.topic.slice(0, 120),
    languageDetected: params.languageDetected.slice(0, 32),
    playerIntent: params.learning.playerIntent.slice(0, 160),
    communicationPattern: params.learning.communicationPattern.slice(0, 300),
    learnedStrategy: params.learning.learnedStrategy.slice(0, 500),
    summaryForMasterAi: params.learning.summaryForMasterAi.slice(0, 800),
    groundingUrls: safeSources.map((s) => s.url).slice(0, 6),
    status: 'Learned · Queued for Master AI',
    reviewedBy: null,
    reviewedAt: null,
    createdAt: aiIso,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'ai_player_chats', playerMsgId), playerMsg);
    batch.set(doc(db, 'ai_player_chats', aiMsgId), assistantMsg);
    batch.set(doc(db, 'ai_learning_feed', learningId), learningEntry);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'ai_player_chats');
  }

  return { playerMsg, assistantMsg, learningEntry };
}

export async function updateAiLearningEntryStatusInFirestore(
  entryId: string,
  status: 'Synced to Master AI' | 'Archived',
  reviewerEmail: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'ai_learning_feed', entryId), {
      status,
      reviewedBy: reviewerEmail.slice(0, 160),
      reviewedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ai_learning_feed/${entryId}`);
  }
}

export async function fetchTournamentDetailFromFirestore(
  tournamentId: string,
  currentUid?: string | null
) {
  try {
    const tourSnap = await getDoc(doc(db, 'tournaments', tournamentId));
    if (!tourSnap.exists()) throw new Error('Tournament not found.');
    const tournament = sanitizeTournamentPublic(tourSnap.data() as Tournament);

    const [slotsSnap, matchesSnap, bracketsSnap, lbSnap, rulesSnap, paySettingsSnap, pairingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'tournaments', tournamentId, 'slots'), limit(100))),
      getDocs(
        query(collection(db, 'tournament_matches'), where('tournamentId', '==', tournamentId), limit(40))
      ),
      getDocs(
        query(collection(db, 'bracket_matches'), where('tournamentId', '==', tournamentId), limit(60))
      ),
      getDocs(
        query(collection(db, 'leaderboards'), where('tournamentId', '==', tournamentId), limit(100))
      ),
      getDoc(doc(db, 'tournament_rules', tournamentId)).catch(() => null),
      getDoc(doc(db, 'platform_settings', 'payment')).catch(() => null),
      getDocs(
        query(collection(db, 'match_pairings'), where('tournamentId', '==', tournamentId), limit(80))
      ).catch(() => ({ docs: [] })),
    ]);

    const takenSlots: SlotBoardEntry[] = [];
    const slotRegistrations: Registration[] = [];
    for (const s of slotsSnap.docs) {
      const slot = s.data() as {
        slotNumber: number;
        status: string;
        teamName: string;
        registrationId?: string;
        updatedAt?: string;
      };
      if (slot.status === 'Cancelled' || slot.status === 'Waitlisted') continue;
      const normalizedStatus: Registration['status'] =
        slot.status === 'Confirmed'
          ? 'Confirmed'
          : slot.status === 'Pending Payment' || slot.status === 'Pending Verification'
          ? (slot.status as Registration['status'])
          : 'Pending Verification';
      takenSlots.push({
        tournamentId,
        slotNumber: slot.slotNumber,
        teamName: slot.teamName || `Slot #${slot.slotNumber}`,
        status: normalizedStatus,
      });
      slotRegistrations.push({
        id: slot.registrationId || `${tournamentId}_slot_${slot.slotNumber}`,
        tournamentId,
        teamName: slot.teamName || `Slot #${slot.slotNumber}`,
        roster: [],
        slotNumber: slot.slotNumber,
        status: normalizedStatus,
        paymentStatus: normalizedStatus === 'Confirmed' ? 'Verified' : 'Pending',
        createdAt: slot.updatedAt || tournament.createdAt,
      });
    }

    let myRegistration: Registration | null = null;
    let myRuleAcknowledgement: RuleAcknowledgementRecord | null = null;
    let myResults: MatchResult[] = [];
    if (currentUid) {
      const [myRegSnap, myAckSnap, myResSnap] = await Promise.all([
        getDoc(doc(db, 'registrations', `${currentUid}_${tournamentId}`)).catch(() => null),
        getDoc(doc(db, 'rule_acknowledgements', `${currentUid}_${tournamentId}`)).catch(() => null),
        getDocs(
          query(
            collection(db, 'results'),
            where('userId', '==', currentUid),
            limit(25)
          )
        ).catch(() => null),
      ]);
      if (myRegSnap && myRegSnap.exists()) {
        myRegistration = normalizeRegistrationDoc(
          myRegSnap.data() as Registration & { players?: Registration['roster'] }
        );
        if (
          myRegistration.slotNumber &&
          myRegistration.status !== 'Cancelled' &&
          myRegistration.status !== 'Waitlisted' &&
          !takenSlots.some((s) => s.slotNumber === myRegistration?.slotNumber)
        ) {
          takenSlots.push({
            tournamentId,
            slotNumber: myRegistration.slotNumber,
            teamName:
              myRegistration.teamName ||
              myRegistration.captainName ||
              `Slot #${myRegistration.slotNumber}`,
            status: myRegistration.status,
          });
          void restoreMissingSlotsFromRegistrations([myRegistration], false);
        }
      }
      if (myAckSnap && myAckSnap.exists()) {
        myRuleAcknowledgement = myAckSnap.data() as RuleAcknowledgementRecord;
      }
      if (myResSnap) {
        myResults = myResSnap.docs
          .map((d) => d.data() as MatchResult)
          .filter((r) => r.tournamentId === tournamentId);
      }
    }

    const rulesData = rulesSnap && rulesSnap.exists() ? rulesSnap.data() : null;
    const leaderboardEntries = lbSnap.docs
      .map((d) => d.data() as LeaderboardEntry)
      .sort((a, b) => b.totalPoints - a.totalPoints);
    const mvpEntry = [...leaderboardEntries].sort((a, b) => b.totalKills - a.totalKills)[0];

    return {
      tournament,
      registrations: isTournamentArchivedOrPublished(tournament)
        ? []
        : myRegistration && !isRegistrationArchived(myRegistration)
        ? [
            ...slotRegistrations.filter((r) => r.slotNumber !== myRegistration?.slotNumber),
            { ...myRegistration, isCurrentUser: true },
          ]
        : slotRegistrations,
      matches: matchesSnap.docs
        .map((d) => sanitizePublicMatch(d.data() as AdminMatch))
        .filter((m) => !isMatchArchivedOrPublished(m))
        .sort((a, b) => a.matchNumber - b.matchNumber),
      slots: isTournamentArchivedOrPublished(tournament) ? [] : takenSlots,
      leaderboard: {
        entries: leaderboardEntries,
        mvp: mvpEntry
          ? {
              ign: mvpEntry.ign,
              teamName: mvpEntry.teamName,
              kills: mvpEntry.totalKills,
              points: mvpEntry.totalPoints,
              userId: mvpEntry.userId,
            }
          : null,
        topThree: leaderboardEntries.slice(0, 3),
      },
      bracketMatches: bracketsSnap.docs
        .map((d) => d.data() as BracketMatch)
        .sort((a, b) => a.roundOrder - b.roundOrder || a.matchNumber - b.matchNumber),
      myRegistration,
      myResults,
      myRuleAcknowledgement,
      paymentSettings: paySettingsSnap && paySettingsSnap.exists()
        ? (paySettingsSnap.data() as PaymentSettings)
        : defaultPaymentSettings(),
      publishedRules: rulesData
        ? {
            published: Boolean(rulesData.published),
            version: Number(rulesData.version || 1),
            requireAck: Boolean(rulesData.requireAck),
            richText: String(rulesData.richText || ''),
            ruleBlocks: (rulesData.ruleBlocks || []) as TournamentRuleBlock[],
          }
        : undefined,
      matchPairings: pairingsSnap.docs
        .map((d) => d.data() as MatchPairing)
        .sort((a, b) => a.matchNumber - b.matchNumber),
    };
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.GET, `tournaments/${tournamentId}`);
  }
}

export async function unlockPrivatePlayerTournamentByCode(
  codeHash: string
): Promise<PlayerCreatedTournament | null> {
  const cleanHash = String(codeHash || '').trim();
  if (!cleanHash || !/^[a-zA-Z0-9_-]{4,128}$/.test(cleanHash)) return null;
  try {
    const codeSnap = await getDoc(doc(db, 'player_private_codes', cleanHash));
    if (!codeSnap.exists()) return null;
    const codeData = codeSnap.data() as { tournamentId?: string; active?: boolean };
    if (!codeData.active || !codeData.tournamentId) return null;
    const tourSnap = await getDoc(doc(db, 'player_created_tournaments', codeData.tournamentId));
    if (!tourSnap.exists()) return null;
    const tour = tourSnap.data() as PlayerCreatedTournament;
    if (!tour.published || tour.visibility !== 'Private' || tour.status === 'Cancelled') {
      return null;
    }
    return tour;
  } catch {
    return null;
  }
}

export { deleteDoc, doc, setDoc, updateDoc, writeBatch };
