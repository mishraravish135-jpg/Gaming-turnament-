import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  AUTHORIZED_OWNER_EMAIL,
  adminAccountToActorUser,
  createAdminSession,
  extractAuthUser,
  getEffectiveAdminPermissions,
  hasAdminSection,
  hashPassword,
  isAuthorizedOwnerEmail,
  normalizeSectionPermissions,
  requireAdmin,
  requireAdminSection,
  requireAuth,
  requireProjectOwner,
  requireRecentReauth,
  resolveAuthUser,
  resolveVerifiedAdmin,
  revokeAllNonOwnerSessions,
  sanitizeAdmin,
  sanitizeUser,
  signToken,
  verifyFirebaseIdToken,
  verifyPassword,
} from './auth.ts';
import type { AuthedRequest } from './auth.ts';
import crypto from 'node:crypto';
import {
  computeEffectiveRoomStatus,
  evaluateTournamentRoomEligibility,
  evaluateTournamentRoomRelease,
} from '../src/lib/roomSecurity.ts';
import {
  deriveTournamentCompetingSides,
  isValidH2HFormat,
  normalizeH2HSide,
  validateH2HSides,
} from '../src/lib/headToHeadEngine.ts';
import {
  deriveAdminEffectiveStatus,
  resolveAdminRecordCandidate,
} from '../src/lib/adminRecordResolver.ts';
import {
  clearFailedAttempts,
  confirmOwnerAliasPolicy,
  createVerifiedBackup,
  dismissDuplicateDriftIncidents,
  dismissDuplicateIncident,
  exportSecurityIncidents,
  getActiveBlock,
  getBackupScheduleConfig,
  getClientIp,
  getOwnerAliasPolicy,
  getOwnerSetupSecret,
  getPublicSystemStatus,
  getVaultKeys,
  inspectSystemIntegrity,
  inspectVaultHealth,
  investigateSecurityIncident,
  liftSecurityBlock,
  listBackups,
  rateLimitMiddleware,
  readVerifiedBackup,
  recordFailedAttempt,
  recordSecurityIncident,
  recoverOrRotateVaultKeys,
  refreshIntegrityBaseline,
  resolveSecurityIncident,
  restoreVerifiedBackup,
  runScheduledBackupTick,
  sandboxTestBackup,
  sanitizeAdminSettingsForActor,
  trackUnauthorizedProbe,
  updateBackupScheduleConfig,
  verifyAuditChain,
} from './security.ts';
import {
  DEFAULT_POSITION_POINTS,
  addAuditLog,
  blocksToPlainRules,
  buildDefaultAdSenseSettings,
  buildDefaultPaymentSettings,
  buildDefaultSupportSettings,
  DEFAULT_GAME_MODULES,
  buildRichTextFromBlocks,
  buildRuleBlocksFromRules,
  calculateRankLevel,
  computeTournamentLeaderboard,
  ensurePlayerIdentityAndWallet,
  generateBlindPairings,
  generateBooyahId,
  generateId,
  generateTournamentBracket,
  getDb,
  getNormalizedTournamentRules,
  isMatchmakingEligible,
  parseRichTextToBlocks,
  promoteWaitlistIfSpace,
  recordTombstone,
  recordTournamentStatusTransition,
  recordWalletIdentityHistory,
  runVerificationExpirySweep,
  sanitizeTournamentForPublic,
  saveDb,
  saveEmergencyShutdownState,
  updateBracketMatchOutcome,
  withAuthLock,
} from './db.ts';
import {
  announceMatchWinnersAndCredit,
  applyOwnerWalletCorrection,
  applyWalletTransaction,
  approveRefundRequest,
  captureReservedEntryFee,
  computeFinancialReconciliation,
  computeMatchUnpaidWinningReport,
  computeUserWalletReconciliation,
  createRefundRequest,
  detectDuplicateUtrReferences,
  fundPlayerWallet,
  getIdempotentResponse,
  maskWithdrawalForPlayer,
  processWithdrawalRequest,
  rejectRefundRequest,
  releaseReservedEntryFee,
  requestWithdrawal,
  reserveEntryFeeFromWallet,
  reverseMatchWinningAllocations,
  saveIdempotentResponse,
  transitionMatchLifecycle,
  updateWalletSecurityStatus,
  withTournamentLock,
  withWalletLock,
} from './finance.ts';
import { runWalletFraudScan } from './aiFraudMonitor.ts';
import {
  syncTournamentToFirestore,
  deleteTournamentFromFirestore,
  getFirestoreSyncStatus,
  syncSystemStatusToFirestore,
} from './firestoreSync.ts';
import { runStagingMigrationAudit } from './firestoreMigration.ts';
import {
  computeRegistrationTrends,
  runAdminAiAnalysis,
} from './gemini.ts';
import {
  applyApprovedRepair,
  buildGuardianSecurityBriefing,
  createAiRepairProposal,
  getAiDashboardSnapshot,
  rejectRepairProposal,
  rollbackAppliedRepair,
  runAiModuleAnalysis,
  runGuardianVerification,
  runLearningCurationCycle,
  runMasterAiSecurityGuardian,
} from './aiEcosystem.ts';
import {
  ALL_AUTOMATION_KEYS,
  ALL_DEPARTMENT_IDS,
  approveAiConfigVersion,
  evaluateAiExecutionGate,
  getAiControlState,
  recordManualOwnerConfigChange,
  rollbackAiConfigVersion,
  setAutomationControl,
  setDepartmentEnabled,
  setGlobalAutonomousAi,
} from './aiControl.ts';
import {
  ALL_MEMORY_LAYERS,
  cancelQueuedTask,
  clearDepartmentMemory,
  clearDepartmentMemoryLayer,
  configureModelEngine,
  createAiMemoryBackup,
  dispatchRelayMessage,
  enqueueAiTask,
  getAiInfrastructureState,
  queryDepartmentMemoryLayers,
  reauthorizeQueuedTask,
  restoreAiMemoryBackup,
  retryRelayMessage,
  runControlledSchedulerTick,
  setSchedulerRunning,
  sweepExpiredRelayTimeouts,
  testExternalModelConnection,
  writeDepartmentMemoryLayer,
} from './aiInfrastructure.ts';
import {
  approveMasterMission,
  dispatchMasterMission,
  executeApprovedMasterMission,
  queryMasterAiCore,
  runQueuedAiWorkerStep,
} from './aiMaster.ts';
import {
  ensureMatchKillRecords,
  updatePlayerKillCount,
  verifyPlayerKillProof,
  submitPlayerKillProof,
  publishKillMatchResultsAndCredit,
} from './killManagement.ts';
import {
  archiveCompletedMatchWithPublishedResults,
  auditAndMigrateHistoricalData,
  isMatchArchivedOrPublished,
  isRegistrationArchived,
} from './matchHistory.ts';
import {
  PROTECTED_FINANCIAL_AND_SECURITY_TYPES,
  buildDeterministicResultId,
  dedupeDatabaseRecordsToTrash,
  isNotDeleted,
  moveRecordToTrash,
  permanentlyDeleteTrashRecord,
  restoreRecordFromTrash,
} from './dataManagement.ts';
import {
  listResearchReports,
  listTopicKnowledge,
  runRealResearchTask,
} from './aiResearch.ts';
import {
  approveSelfImprovementCycle,
  listSelfImprovementCycles,
  runSelfImprovementCycle,
} from './aiSelfImprove.ts';
import {
  appendAiLog,
  inferErrorFeature,
  recordRuntimeError,
  sanitizeLogText,
} from './aiTelemetry.ts';
import {
  addOwnerInstruction,
  checkAndLogCrossAiMemoryRead,
  clearOwnerChatHistory,
  decideOnProblemTicket,
  getIntelligenceHubOverview,
  getOwnerChatHistory,
  investigateQueuedProblem,
  postOwnerChatMessage,
  scanAndEnqueueDetectedProblems,
  triggerProblemInvestigation,
} from './aiIntelligenceHub.ts';
import { runPlayerCommunicationAi } from './playerAiService.ts';
import type {
  AdminExtensionFlag,
  AdminSectionId,
  AiAutomationKey,
  AiDepartmentId,
  AiErrorFeature,
  AiMemoryLayerName,
  AiModuleId,
  AiRepairPatchHunk,
  AiTaskPriority,
  BracketMatch,
  TournamentRuleBlock,
  TournamentRuleBlockKind,
  TournamentRuleVersionEntry,
  BooyahDatabase,
  ExtraRewardSplit,
  MatchHistoryEntry,
  MatchPairing,
  MatchResult,
  MatchStatus,
  PairingChangeApproval,
  PaymentIntentRecord,
  PrizeDistributionRecord,
  Registration,
  RegistrationStatus,
  ReplacementRequest,
  RosterEntry,
  SponsorMatch,
  SponsorType,
  TieBreakerRule,
  Tournament,
  TournamentMatch,
  TournamentMode,
  TournamentStatus,
  TrashRecordType,
  User,
} from './types.ts';

const ROOM_PUBLISHED_STATUSES = new Set<MatchStatus>([
  'Room Details Published',
  'Room Open',
  'Live',
  'In Progress',
]);

function isEligibleForRoomAccess(
  tournament: Tournament,
  reg: Registration | undefined
): { eligible: boolean; reason: string } {
  if (!reg) {
    return {
      eligible: false,
      reason:
        'Access denied: Only Confirmed and Approved players who booked a slot in this tournament can view Room Details.',
    };
  }
  if (reg.status === 'Cancelled') {
    return { eligible: false, reason: 'Access denied: Cancelled bookings cannot view Room Details.' };
  }
  if (reg.status === 'Waitlisted') {
    return {
      eligible: false,
      reason: 'Room Details are locked for Waitlisted entries until your slot is confirmed.',
    };
  }
  if (reg.status === 'Pending Payment' || reg.status === 'Pending Verification') {
    return {
      eligible: false,
      reason: 'Room Details are locked while your squad verification and payment review are Pending.',
    };
  }
  if (reg.status !== 'Confirmed') {
    return { eligible: false, reason: 'Access denied: Only Confirmed slot holders can view Room Details.' };
  }
  if (reg.playerVerificationStatus && reg.playerVerificationStatus !== 'VERIFIED') {
    return {
      eligible: false,
      reason: 'Room Details are locked until all 4 squad players are Verified by Admin.',
    };
  }
  if (reg.teamApproved === false) {
    return {
      eligible: false,
      reason: 'Room Details are locked until Admin completes final Team Approval.',
    };
  }
  if (reg.paymentStatus === 'Rejected' || reg.paymentStatus === 'Refunded') {
    return {
      eligible: false,
      reason: `Access denied: Payment status is ${reg.paymentStatus}.`,
    };
  }
  const isApproved =
    tournament.entryType === 'Free'
      ? reg.paymentStatus === 'Free' || reg.paymentStatus === 'Verified'
      : reg.paymentStatus === 'Verified';
  if (!isApproved) {
    return {
      eligible: false,
      reason: 'Room Details are locked until Admin approves and verifies your booking payment.',
    };
  }
  return { eligible: true, reason: 'Confirmed & Approved slot holder' };
}

function isRoomReleasedToPlayer(
  tournament: Tournament,
  match: TournamentMatch
): { released: boolean; reason: string; statusCode?: number } {
  if (tournament.status === 'Cancelled' || match.status === 'Cancelled') {
    return {
      released: false,
      reason: 'This tournament or match has been cancelled by Admin.',
      statusCode: 400,
    };
  }
  if (match.status === 'Completed' || tournament.status === 'Completed') {
    return {
      released: false,
      reason: 'Match has concluded; Room Details are closed.',
      statusCode: 403,
    };
  }
  if (match.status === 'Verifying') {
    return {
      released: false,
      reason: 'Match is in result verification; Room Details are closed.',
      statusCode: 403,
    };
  }
  if (!match.roomId || !match.roomPassword) {
    return {
      released: false,
      reason: 'Admin has not published the Room ID & Password yet.',
      statusCode: 404,
    };
  }
  const publishTimeIso = match.roomPublishAt || tournament.roomPublishAt;
  if (publishTimeIso) {
    const pubTime = new Date(publishTimeIso).getTime();
    if (!Number.isNaN(pubTime) && Date.now() < pubTime) {
      return {
        released: false,
        reason: `Room credentials locked until scheduled release time (${new Date(publishTimeIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).`,
        statusCode: 403,
      };
    }
  }
  if (!ROOM_PUBLISHED_STATUSES.has(match.status)) {
    return {
      released: false,
      reason: 'Room ID & Password will unlock in your Dashboard once Admin releases Room Details.',
      statusCode: 403,
    };
  }
  return { released: true, reason: 'Published by Admin' };
}

function signPaymentIntentPayload(payload: {
  orderId: string;
  tournamentId: string;
  userId: string;
  amount: number;
  transactionRef: string;
  expiresAt: number;
}): string {
  const canonical = `${payload.orderId}|${payload.tournamentId}|${payload.userId}|${payload.amount}|${payload.transactionRef}|${payload.expiresAt}`;
  return crypto
    .createHmac('sha256', getVaultKeys().paymentIntentSecret)
    .update(canonical)
    .digest('hex');
}

function generateRegistrationCode(): string {
  return `BYH-SQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function sanitizeProofImage(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Payment proof image format is invalid.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!trimmed.startsWith('data:image/')) {
    return { ok: false, error: 'Payment proof must be an uploaded image (PNG/JPG/WEBP).' };
  }
  if (trimmed.length > 1_800_000) {
    return { ok: false, error: 'Payment proof image is too large (max ~1.3MB).' };
  }
  return { ok: true, value: trimmed };
}

interface RawSquadPlayer {
  playerName?: string;
  ign?: string;
  ffUid?: string;
  currentRank?: string;
  playerLevel?: number | string;
}

interface ValidatedSquadPayload {
  ok: true;
  squadName: string;
  captainName: string;
  captainUid: string;
  captainContact: string;
  players: RosterEntry[];
  confirmedRegs: Registration[];
  isFull: boolean;
  availableSlots: number[];
}

function validateSquadRegistrationPayload(
  db: BooyahDatabase,
  tournament: Tournament,
  user: User,
  body: Record<string, unknown>
): { ok: false; status: number; error: string } | ValidatedSquadPayload {
  if (tournament.mode !== 'Squad') {
    return {
      ok: false,
      status: 400,
      error: `This endpoint is strictly for Squad tournaments (selected tournament is ${tournament.mode}).`,
    };
  }
  if (tournament.published === false) {
    return {
      ok: false,
      status: 400,
      error: 'Registrations are unavailable — this tournament is not published yet.',
    };
  }
  if (tournament.registrationClosed) {
    return {
      ok: false,
      status: 400,
      error: 'Registrations have been closed by the Administrator.',
    };
  }
  if (tournament.status !== 'Upcoming') {
    return {
      ok: false,
      status: 400,
      error: `Registrations are closed — tournament is ${tournament.status}.`,
    };
  }
  if (tournament.registrationOpenAt && Date.now() < new Date(tournament.registrationOpenAt).getTime()) {
    return {
      ok: false,
      status: 400,
      error: `Registrations open on ${new Date(tournament.registrationOpenAt).toLocaleString()}.`,
    };
  }
  if (Date.now() > new Date(tournament.registrationDeadline).getTime()) {
    return {
      ok: false,
      status: 400,
      error: 'Registration deadline has passed for this tournament.',
    };
  }

  const squadName = String(body.squadName || '').trim();
  const captainName = String(body.captainName || '').trim();
  const captainUid = String(body.captainUid || '').trim();
  const rawContact = String(body.captainContact || '').trim();
  const cleanContactDigits = rawContact.replace(/[^\d]/g, '');

  if (squadName.length < 2 || squadName.length > 40) {
    return {
      ok: false,
      status: 400,
      error: 'Squad Name must be between 2 and 40 characters.',
    };
  }
  if (captainName.length < 2 || captainName.length > 48) {
    return {
      ok: false,
      status: 400,
      error: 'Captain Name must be between 2 and 48 characters.',
    };
  }
  if (!/^\d{8,12}$/.test(captainUid)) {
    return {
      ok: false,
      status: 400,
      error: 'Captain Free Fire UID must be 8 to 12 numeric digits.',
    };
  }
  if (cleanContactDigits.length < 10 || cleanContactDigits.length > 13) {
    return {
      ok: false,
      status: 400,
      error: 'Captain Contact Number must be a valid 10 to 13 digit phone number.',
    };
  }

  const rawPlayers = Array.isArray(body.players) ? (body.players as RawSquadPlayer[]) : [];
  if (rawPlayers.length !== 4) {
    return {
      ok: false,
      status: 400,
      error: 'All 4 compulsory squad players (Player 1 – Captain through Player 4) must be entered.',
    };
  }

  const normalizedPlayers: RosterEntry[] = [];
  const uidSet = new Set<string>();

  for (let idx = 0; idx < 4; idx++) {
    const label = idx === 0 ? 'Player 1 (Captain)' : `Player ${idx + 1}`;
    const pName = String(rawPlayers[idx]?.playerName || '').trim();
    const pIgn = String(rawPlayers[idx]?.ign || '').trim();
    const pUid = String(rawPlayers[idx]?.ffUid || '').trim();
    const pRank = String(rawPlayers[idx]?.currentRank || '').trim();
    const rawLevel = Number(rawPlayers[idx]?.playerLevel);

    if (pName.length < 2 || pName.length > 48) {
      return {
        ok: false,
        status: 400,
        error: `${label}: Full Name is required (min 2 characters).`,
      };
    }
    if (pIgn.length < 2 || pIgn.length > 24) {
      return {
        ok: false,
        status: 400,
        error: `${label}: Free Fire In-Game Name (IGN) is required (2–24 characters).`,
      };
    }
    if (!/^\d{8,12}$/.test(pUid)) {
      return {
        ok: false,
        status: 400,
        error: `${label}: Free Fire UID must be 8 to 12 numeric digits.`,
      };
    }
    if (pRank.length < 2 || pRank.length > 32) {
      return {
        ok: false,
        status: 400,
        error: `${label}: Current Rank is required (e.g. Heroic, Grandmaster, Diamond).`,
      };
    }
    if (!Number.isInteger(rawLevel) || rawLevel < 1 || rawLevel > 100) {
      return {
        ok: false,
        status: 400,
        error: `${label}: Player Level must be a valid number between 1 and 100.`,
      };
    }
    if (uidSet.has(pUid)) {
      return {
        ok: false,
        status: 400,
        error: `Duplicate Free Fire UID detected inside your squad (${pUid}). All 4 players must have unique UIDs.`,
      };
    }
    uidSet.add(pUid);

    normalizedPlayers.push({
      userId: idx === 0 ? user.id : undefined,
      playerName: pName,
      ign: pIgn,
      ffUid: pUid,
      currentRank: pRank,
      playerLevel: rawLevel,
      verificationStatus: 'PENDING',
      role: idx === 0 ? 'Captain' : 'Player',
    });
  }

  if (normalizedPlayers[0].ffUid !== captainUid) {
    return {
      ok: false,
      status: 400,
      error: 'Player 1 (Captain) Free Fire UID must match Captain Free Fire UID.',
    };
  }

  const activeRegs = db.registrations.filter(
    (r) => !r.isDeleted && r.tournamentId === tournament.id && r.status !== 'Cancelled' && r.status !== 'Rejected'
  );

  // Prevent duplicate registration by user account
  if (activeRegs.some((r) => r.userId === user.id)) {
    return {
      ok: false,
      status: 409,
      error: 'Your account already has an active squad registration in this tournament.',
    };
  }

  // Prevent duplicate Squad Name in the same tournament
  if (activeRegs.some((r) => r.teamName.trim().toLowerCase() === squadName.toLowerCase())) {
    return {
      ok: false,
      status: 409,
      error: `Squad "${squadName}" is already registered in this tournament.`,
    };
  }

  // Prevent any of the 4 Free Fire UIDs from registering twice in the same tournament
  for (const reg of activeRegs) {
    for (const member of reg.roster) {
      if (uidSet.has(member.ffUid)) {
        return {
          ok: false,
          status: 409,
          error: `Free Fire UID ${member.ffUid} is already registered under squad "${reg.teamName}" in this tournament.`,
        };
      }
    }
  }

  const confirmedRegs = activeRegs.filter((r) => r.status === 'Confirmed');
  const slotHoldingRegs = activeRegs.filter(
    (r) => r.status !== 'Waitlisted' && r.slotNumber !== null
  );
  const usedSlots = new Set(
    slotHoldingRegs.map((r) => r.slotNumber).filter((s): s is number => s !== null)
  );
  const availableSlots = Array.from({ length: tournament.maxSlots }, (_, i) => i + 1).filter(
    (s) => !usedSlots.has(s)
  );
  const isFull = slotHoldingRegs.length >= tournament.maxSlots || availableSlots.length === 0;

  if (body.slotNumber !== undefined && body.slotNumber !== null && !isFull) {
    const requested = Number(body.slotNumber);
    if (!Number.isInteger(requested) || requested < 1 || requested > tournament.maxSlots) {
      return {
        ok: false,
        status: 400,
        error: `Selected Slot #${body.slotNumber} is outside valid range (1–${tournament.maxSlots}).`,
      };
    }
    if (usedSlots.has(requested)) {
      return {
        ok: false,
        status: 409,
        error: `Slot #${requested} is already booked or reserved by another squad. Please pick a free slot.`,
      };
    }
  }

  return {
    ok: true,
    squadName,
    captainName,
    captainUid,
    captainContact: rawContact,
    players: normalizedPlayers,
    confirmedRegs,
    isFull,
    availableSlots,
  };
}

export function createApiRouter() {
  const router = express.Router();

  const playerLoginLimiter = rateLimitMiddleware({
    id: 'player_login',
    windowMs: 15 * 60 * 1000,
    maxRequests: 25,
    message: 'Too many player sign-in attempts. Please wait a moment and try again.',
  });
  const playerRegisterLimiter = rateLimitMiddleware({
    id: 'player_register',
    windowMs: 15 * 60 * 1000,
    maxRequests: 15,
    message: 'Too many registration attempts from this network. Please try again later.',
  });
  const adminLoginLimiter = rateLimitMiddleware({
    id: 'admin_login',
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
    message: 'Too many administrator authentication requests. Please wait before retrying.',
  });
  const playerWriteLimiter = rateLimitMiddleware({
    id: 'player_write',
    windowMs: 60 * 1000,
    maxRequests: 40,
    message: 'Request rate limit exceeded. Please slow down.',
  });

  function enforceArenaAvailability(req: Request, res: Response, next: NextFunction): void {
    const db = getDb();
    if (db.admin_settings?.emergencyShutdown) {
      res.status(503).json({
        code: 'SYSTEM_SHUTDOWN',
        error:
          db.admin_settings.shutdownMessage ||
          'BOOYAH ARENA is in Emergency System Shutdown ordered by the Project Owner. Player services are paused.',
      });
      return;
    }
    if (db.admin_settings?.emergencyLockdown) {
      res.status(423).json({
        code: 'SYSTEM_LOCKDOWN',
        error:
          db.admin_settings.lockdownReason ||
          'Emergency System Lockdown is active. Registrations and player actions are temporarily paused.',
      });
      return;
    }
    if (db.admin_settings?.maintenanceMode) {
      res.status(503).json({
        code: 'MAINTENANCE_MODE',
        error: 'BOOYAH ARENA is currently under scheduled maintenance. Please check back shortly.',
      });
      return;
    }
    next();
  }

  async function requirePlayerOrAdmin(
    req: AuthedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const adminResolved = await resolveVerifiedAdmin(req);
    if (adminResolved) {
      const db = getDb();
      if (!adminResolved.admin.isOwner && db.admin_settings?.emergencyLockdown) {
        res.status(423).json({
          code: 'SYSTEM_LOCKDOWN',
          error:
            db.admin_settings.lockdownReason ||
            'Emergency System Lockdown is active. Only the verified Project Owner can access Admin actions.',
        });
        return;
      }
      req.currentAdmin = adminResolved.admin;
      req.adminSession = adminResolved.session;
      req.currentUser = adminAccountToActorUser(adminResolved.admin);
      next();
      return;
    }
    enforceArenaAvailability(req, res, () => {
      void requireAuth(req, res, next);
    });
  }

  function isPlayerInMatchHistoryEntry(entry: MatchHistoryEntry, userId: string): boolean {
    if (Array.isArray(entry.participantUserIds) && entry.participantUserIds.includes(userId)) {
      return true;
    }
    if (
      (entry.players || []).some(
        (p) => p.userId === userId || (p.roster || []).some((m) => m.userId === userId)
      )
    ) {
      return true;
    }
    if (
      (entry.registrations || []).some(
        (r) => r.userId === userId || (r.roster || []).some((m) => m.userId === userId)
      )
    ) {
      return true;
    }
    return false;
  }

  function sanitizeMatchHistoryEntryForPlayer(entry: MatchHistoryEntry, userId: string): MatchHistoryEntry {
    return {
      ...entry,
      players: (entry.players || []).map((p) => {
        const isMine =
          p.userId === userId || (p.roster || []).some((m) => m.userId === userId);
        if (isMine) return p;
        return {
          ...p,
          paymentId: undefined,
          transactionRef: undefined,
          verificationHistory: undefined,
        };
      }),
      registrations: undefined,
    };
  }

  // ---------------- PUBLIC OVERVIEW ----------------
  router.get('/public/overview', async (_req: Request, res: Response) => {
    const db = getDb();
    const totalPlayers = db.users.filter((u) => u.role === 'player').length;
    const publishedTours = db.tournaments.filter(
      (t) => !t.isDeleted && t.published !== false && !t.isArchived && !t.resultsPublished
    );
    const publishedIds = new Set(publishedTours.map((t) => t.id));
    const totalTournaments = publishedTours.length;

    const tournamentsWithCounts = publishedTours.map((t) => {
      const confirmedCount = db.registrations.filter(
        (r) => !r.isDeleted && !isRegistrationArchived(r) && r.tournamentId === t.id && r.status === 'Confirmed'
      ).length;
      const waitlistCount = db.registrations.filter(
        (r) => !r.isDeleted && !isRegistrationArchived(r) && r.tournamentId === t.id && r.status === 'Waitlisted'
      ).length;
      return { ...sanitizeTournamentForPublic(t), confirmedCount, waitlistCount };
    });

    const topPlayers = db.users
      .filter((u) => u.role === 'player' && u.status === 'active')
      .sort((a, b) => b.stats.totalPoints - a.stats.totalPoints)
      .slice(0, 8)
      .map(sanitizeUser);

    const completedTournaments = publishedTours.filter(
      (t) => t.status === 'Completed' && t.leaderboardPublished !== false && !t.isArchived && !t.resultsPublished
    );
    const featuredWinners = completedTournaments.map((t) => {
      const lb = computeTournamentLeaderboard(db, t);
      return {
        tournamentId: t.id,
        tournamentTitle: t.title,
        mode: t.mode,
        prizePool: t.prizePool,
        completedAt: t.updatedAt,
        topThree: lb.topThree,
        mvp: lb.mvp,
        declaredWinners: t.declaredWinners || null,
      };
    });

    const announcements = [...db.announcements]
      .filter((a) => !a.isDeleted)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Section 1.1 Slot Visibility & Privacy:
    // Individual slot allocations, who booked which slot, and availability are strictly hidden from normal players and the public.
    // Admin and Owner retain full visibility in Admin Panel.
    const adminViewer = await resolveVerifiedAdmin(_req);
    const slotBoard = adminViewer
      ? db.registrations
          .filter(
            (r) =>
              !r.isDeleted &&
              !isRegistrationArchived(r) &&
              publishedIds.has(r.tournamentId) &&
              r.status !== 'Cancelled' &&
              r.status !== 'Rejected' &&
              r.status !== 'Waitlisted' &&
              r.slotNumber !== null
          )
          .map((r) => ({
            tournamentId: r.tournamentId,
            slotNumber: r.slotNumber as number,
            teamName: r.teamName,
            status: r.status,
          }))
      : [];

    const tourMap = new Map(publishedTours.map((t) => [t.id, t]));
    const publicMatches = db.tournament_matches
      .filter((m) => !m.isDeleted && publishedIds.has(m.tournamentId) && !isMatchArchivedOrPublished(m))
      .map((m) => ({
        id: m.id,
        tournamentId: m.tournamentId,
        matchNumber: m.matchNumber,
        title: m.title,
        map: m.map,
        matchType: m.matchType || tourMap.get(m.tournamentId)?.gameMode || 'Battle Royale',
        scheduledAt: m.scheduledAt,
        roomPublishAt: m.roomPublishAt || tourMap.get(m.tournamentId)?.roomPublishAt || null,
        status: m.status,
        announcement: m.announcement,
        updatedAt: m.updatedAt,
        hasCredentialsSet:
          ROOM_PUBLISHED_STATUSES.has(m.status) && Boolean(m.roomId && m.roomPassword),
      }));

    const sponsorMatches = (db.sponsor_matches || [])
      .filter((s) => !s.isDeleted && s.published)
      .sort(
        (a, b) =>
          Number(b.isLive) - Number(a.isLive) ||
          new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
      );

    res.json({
      counters: {
        totalPlayers,
        totalTournaments,
        liveTournaments: publishedTours.filter((t) => t.status === 'Live').length,
        totalPrizePool: publishedTours.reduce((acc, t) => acc + t.prizePool, 0),
      },
      tournaments: tournamentsWithCounts,
      topPlayers,
      featuredWinners,
      announcements,
      matchPairings: db.match_pairings.filter((p) => publishedIds.has(p.tournamentId)),
      sponsorMatches,
      slotBoard,
      publicMatches,
      supportSettings: db.support_settings || buildDefaultSupportSettings(),
      paymentSettings: db.payment_settings || buildDefaultPaymentSettings(),
      adsenseSettings: db.adsense_settings || buildDefaultAdSenseSettings(),
      gameModules: db.game_modules || DEFAULT_GAME_MODULES,
      systemStatus: getPublicSystemStatus(db),
    });
  });

  router.get('/sponsor-matches', (_req: Request, res: Response) => {
    const db = getDb();
    const sponsorMatches = (db.sponsor_matches || [])
      .filter((s) => !s.isDeleted && s.published)
      .sort(
        (a, b) =>
          Number(b.isLive) - Number(a.isLive) ||
          new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
      );
    res.json({ sponsorMatches });
  });

  function isProfileMissingFfUid(user: User): boolean {
    return !/^\d{8,12}$/.test((user.ffUid || '').trim());
  }

  function sanitizeDisplayName(rawName: string | undefined, cleanEmail: string): string {
    const emailPrefix = cleanEmail.split('@')[0] || 'BooyahPlayer';
    const candidate = (rawName || emailPrefix)
      .replace(/[\r\n\t<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (candidate.length >= 2) {
      return candidate.slice(0, 24);
    }
    const cleanPrefix = emailPrefix.replace(/[^a-zA-Z0-9_ .-]/g, '').trim();
    if (cleanPrefix.length >= 2) {
      return cleanPrefix.slice(0, 24);
    }
    return 'BooyahPlayer';
  }

  function buildUniqueReferralCode(db: BooyahDatabase, ign: string): string {
    const existing = new Set((db.users || []).map((u) => (u.referralCode || '').toUpperCase()));
    const prefix = ign.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase() || 'BYH';
    for (let i = 0; i < 20; i++) {
      const code = `${prefix}${crypto.randomInt(10, 999)}`;
      if (!existing.has(code)) return code;
    }
    return `${prefix}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  }

  function findPlayerByFirebaseUid(db: BooyahDatabase, firebaseUid: string): User | undefined {
    const direct = db.users.find((u) => u.role === 'player' && u.firebaseUid === firebaseUid);
    if (direct) return direct;
    const identity = (db.player_identities || []).find((i) => i.firebaseUid === firebaseUid);
    if (!identity) return undefined;
    return db.users.find((u) => u.role === 'player' && u.id === identity.userId);
  }

  function hasConflictingFfUid(db: BooyahDatabase, cleanUid: string, excludeUserId?: string): boolean {
    if (db.users.some((u) => u.ffUid === cleanUid && u.id !== excludeUserId)) return true;
    if ((db.player_identities || []).some((i) => i.ffUid === cleanUid && i.userId !== excludeUserId)) return true;
    return false;
  }

  function serializePlayerAuthUser(user: User) {
    return {
      ...sanitizeUser(user),
      needsProfileCompletion: isProfileMissingFfUid(user),
    };
  }

  // ---------------- AUTHENTICATION (PLAYERS ONLY) ----------------
  router.post('/auth/register', playerRegisterLimiter, enforceArenaAvailability, async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const initialDb = getDb();
    const activeBlock = getActiveBlock(initialDb, ip);
    if (activeBlock) {
      const secs = Math.max(1, Math.ceil((activeBlock.expiresAt - Date.now()) / 1000));
      res.status(429).json({
        code: 'SECURITY_LOCKOUT',
        error: `Security restriction active (${activeBlock.reason}). Try again in ${secs}s.`,
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    if (body.role !== undefined || body.isAdmin !== undefined || body.admin !== undefined) {
      trackUnauthorizedProbe(initialDb, {
        ip,
        actorEmail: typeof body.email === 'string' ? body.email : null,
        route: '/api/auth/register',
        detail: 'Attempted role self-escalation during player registration',
      });
      saveDb(initialDb);
      res.status(403).json({ error: 'Forbidden: Self-assignment of administrative roles is prohibited.' });
      return;
    }

    const { email, password, ign, ffUid, referralCode, firebaseIdToken } = req.body as {
      email?: string;
      password?: string;
      ign?: string;
      ffUid?: string;
      referralCode?: string;
      firebaseIdToken?: string;
    };

    if (!email || !password || !ign || !ffUid) {
      res.status(400).json({ error: 'BOOYAH ARENA Player Name, Free Fire UID, Email Address, and Password are required.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanIgn = ign.trim();
    const cleanUid = ffUid.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanIgn.length < 2 || cleanIgn.length > 24) {
      res.status(400).json({ error: 'BOOYAH ARENA Player Name must be between 2 and 24 characters.' });
      return;
    }
    if (!/^\d{8,12}$/.test(cleanUid)) {
      res.status(400).json({ error: 'Free Fire UID must be 8 to 12 numeric digits.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must contain at least 8 characters.' });
      return;
    }

    let verifiedFirebaseUid: string | null = null;
    if (firebaseIdToken && typeof firebaseIdToken === 'string' && firebaseIdToken.trim()) {
      const decoded = await verifyFirebaseIdToken(firebaseIdToken.trim());
      if (!decoded || !decoded.uid) {
        res.status(401).json({ error: 'Verification token could not be validated. Please try registering again.' });
        return;
      }
      const tokenEmail = (decoded.email || '').trim().toLowerCase();
      if (tokenEmail && tokenEmail !== cleanEmail) {
        res.status(400).json({ error: 'Authenticated email mismatch during registration.' });
        return;
      }
      verifiedFirebaseUid = decoded.uid;
    }

    await withAuthLock(`email:${cleanEmail}`, async () => {
      await withAuthLock(`ffuid:${cleanUid}`, async () => {
        const db = getDb();
        if (db.admin_accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
          res.status(403).json({
            error: 'This email belongs to an Administrator account. Please sign in via the Admin Portal or use another email for Player access.',
          });
          return;
        }
        if (verifiedFirebaseUid && findPlayerByFirebaseUid(db, verifiedFirebaseUid)) {
          res.status(409).json({
            error: 'This authentication identity is already linked to an existing BOOYAH ARENA account. Please sign in instead.',
          });
          return;
        }
        if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
          res.status(409).json({
            error: 'This email is already registered. Please sign in to your existing BOOYAH ARENA account or use Forgot Password.',
          });
          return;
        }
        if (hasConflictingFfUid(db, cleanUid)) {
          res.status(409).json({
            error: 'This Free Fire UID is already linked to an existing BOOYAH ARENA account. Each Free Fire UID can only be registered once.',
          });
          return;
        }

        let referredBy: string | null = null;
        if (referralCode && referralCode.trim()) {
          const referrer = db.users.find(
            (u) => u.referralCode.toUpperCase() === referralCode.trim().toUpperCase()
          );
          if (referrer) {
            referredBy = referrer.referralCode;
          }
        }

        const existingBooyahIds = new Set(db.users.map((u) => u.booyahId).filter(Boolean));
        const newUser: User = {
          id: generateId('usr'),
          booyahId: generateBooyahId(existingBooyahIds),
          email: cleanEmail,
          passwordHash: hashPassword(password),
          role: 'player',
          status: 'active',
          ign: cleanIgn,
          ffUid: cleanUid,
          firebaseUid: verifiedFirebaseUid,
          avatarUrl: '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
          rankLevel: 'Bronze',
          pointsBalance: 0,
          walletBalance: 0,
          referralCode: buildUniqueReferralCode(db, cleanIgn),
          referredBy,
          badges: ['Verified UID'],
          stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
          needsProfileCompletion: false,
          lastDailyClaimAt: null,
          createdAt: new Date().toISOString(),
        };

        db.users.push(newUser);
        const { identity, wallet } = ensurePlayerIdentityAndWallet(db, newUser);
        saveDb(db);

        const token = signToken(newUser.id, newUser.role);
        res.status(201).json({
          token,
          user: serializePlayerAuthUser(newUser),
          walletAccount: wallet,
          playerIdentity: identity,
          isNewAccount: true,
          needsProfileCompletion: false,
        });
      });
    });
  });

  router.post('/auth/google', enforceArenaAvailability, async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const { firebaseIdToken, referralCode } = req.body as {
      email?: string;
      firebaseIdToken?: string;
      referralCode?: string;
    };

    if (!firebaseIdToken || typeof firebaseIdToken !== 'string' || !firebaseIdToken.trim()) {
      res.status(401).json({
        error: 'Verified Google Sign-In token is required. Please click Continue with Google.',
      });
      return;
    }

    const decoded = await verifyFirebaseIdToken(firebaseIdToken.trim());
    if (!decoded || !decoded.uid) {
      res.status(401).json({
        error: 'Google authentication token is invalid or expired. Please try signing in with Google again.',
      });
      return;
    }

    const cleanEmail = (decoded.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      res.status(400).json({ error: 'Your Google account did not provide an email address.' });
      return;
    }
    if (decoded.email_verified === false) {
      res.status(403).json({ error: 'Your Google account email must be verified before signing in.' });
      return;
    }

    const preCheckDb = getDb();
    if (preCheckDb.admin_accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
      res.status(403).json({
        error: 'This Google email is registered to an Administrator account. Use the Admin Portal for Admin access or select a different Google account for Player access.',
      });
      return;
    }

    await withAuthLock(`fb_uid:${decoded.uid}`, async () => {
      await withAuthLock(`email:${cleanEmail}`, async () => {
        const db = getDb();

        // 1. Primary authoritative lookup: immutable Firebase UID
        const byUid = findPlayerByFirebaseUid(db, decoded.uid);
        if (byUid) {
          if (byUid.status === 'suspended') {
            res.status(403).json({ error: 'This account has been suspended for fair-play review.' });
            return;
          }
          const { identity, wallet, changed } = ensurePlayerIdentityAndWallet(db, byUid);
          if (changed) saveDb(db);
          const token = signToken(byUid.id, byUid.role);
          res.json({
            token,
            user: serializePlayerAuthUser(byUid),
            walletAccount: wallet,
            playerIdentity: identity,
            isNewAccount: false,
            needsProfileCompletion: isProfileMissingFfUid(byUid),
          });
          return;
        }

        // 2. Verified-email fallback: link only if existing player account has no conflicting Firebase UID
        const byEmail = db.users.find(
          (u) => u.email.toLowerCase() === cleanEmail && u.role === 'player'
        );
        if (byEmail) {
          if (byEmail.status === 'suspended') {
            res.status(403).json({ error: 'This account has been suspended for fair-play review.' });
            return;
          }
          if (byEmail.firebaseUid && byEmail.firebaseUid !== decoded.uid) {
            res.status(409).json({
              error: 'This email is already permanently linked to another verified sign-in identity. Please sign in with your original method.',
            });
            return;
          }
          byEmail.firebaseUid = decoded.uid;
          if (!Array.isArray(byEmail.badges)) byEmail.badges = [];
          if (!byEmail.badges.includes('Google Verified')) {
            byEmail.badges.push('Google Verified');
          }
          byEmail.updatedAt = new Date().toISOString();
          const { identity, wallet } = ensurePlayerIdentityAndWallet(db, byEmail);
          saveDb(db);
          const token = signToken(byEmail.id, byEmail.role);
          res.json({
            token,
            user: serializePlayerAuthUser(byEmail),
            walletAccount: wallet,
            playerIdentity: identity,
            isNewAccount: false,
            needsProfileCompletion: isProfileMissingFfUid(byEmail),
          });
          return;
        }

        // 3. Genuinely new Google player: check active abuse block, then create exactly 1 zero-start account
        const activeBlock = getActiveBlock(db, ip);
        if (activeBlock) {
          const secs = Math.max(1, Math.ceil((activeBlock.expiresAt - Date.now()) / 1000));
          res.status(429).json({
            code: 'SECURITY_LOCKOUT',
            error: `Security restriction active (${activeBlock.reason}). Try again in ${secs}s.`,
          });
          return;
        }

        let referredBy: string | null = null;
        if (referralCode && referralCode.trim()) {
          const referrer = db.users.find(
            (u) => u.referralCode.toUpperCase() === referralCode.trim().toUpperCase()
          );
          if (referrer) {
            referredBy = referrer.referralCode;
          }
        }

        const displayName = sanitizeDisplayName(
          typeof decoded.name === 'string' ? decoded.name : undefined,
          cleanEmail
        );
        const existingBooyahIds = new Set(db.users.map((u) => u.booyahId).filter(Boolean));

        const newUser: User = {
          id: generateId('usr'),
          booyahId: generateBooyahId(existingBooyahIds),
          email: cleanEmail,
          passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
          role: 'player',
          status: 'active',
          ign: displayName,
          ffUid: '',
          firebaseUid: decoded.uid,
          avatarUrl:
            typeof decoded.picture === 'string' && decoded.picture.startsWith('https://')
              ? decoded.picture
              : '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
          rankLevel: 'Bronze',
          pointsBalance: 0,
          walletBalance: 0,
          referralCode: buildUniqueReferralCode(db, displayName),
          referredBy,
          badges: ['Google Verified'],
          stats: { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 },
          needsProfileCompletion: true,
          lastDailyClaimAt: null,
          createdAt: new Date().toISOString(),
        };

        db.users.push(newUser);
        const { identity, wallet } = ensurePlayerIdentityAndWallet(db, newUser);
        saveDb(db);

        const token = signToken(newUser.id, newUser.role);
        res.status(201).json({
          token,
          user: serializePlayerAuthUser(newUser),
          walletAccount: wallet,
          playerIdentity: identity,
          isNewAccount: true,
          needsProfileCompletion: true,
        });
      });
    });
  });

  router.post('/auth/login', playerLoginLimiter, enforceArenaAvailability, async (req: Request, res: Response) => {
    const { email, password, firebaseIdToken } = req.body as {
      email?: string;
      password?: string;
      firebaseIdToken?: string;
    };
    if (!email || (!password && !firebaseIdToken)) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const ip = getClientIp(req);
    const cleanEmail = email.trim().toLowerCase();
    const db = getDb();
    const activeBlock = getActiveBlock(db, ip, cleanEmail);
    if (activeBlock) {
      const secs = Math.max(1, Math.ceil((activeBlock.expiresAt - Date.now()) / 1000));
      res.status(429).json({
        code: 'SECURITY_LOCKOUT',
        error: `Too many failed sign-in attempts. Temporary lock active for ${secs}s.`,
      });
      return;
    }

    if (db.admin_accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
      trackUnauthorizedProbe(db, {
        ip,
        actorEmail: cleanEmail,
        route: '/api/auth/login',
        detail: 'Administrator email submitted on Player login endpoint',
      });
      saveDb(db);
      res.status(403).json({
        error: 'Administrator accounts must sign in through the dedicated Admin Login portal.',
      });
      return;
    }

    let decodedFirebase: Awaited<ReturnType<typeof verifyFirebaseIdToken>> = null;
    if (firebaseIdToken && typeof firebaseIdToken === 'string' && firebaseIdToken.trim()) {
      decodedFirebase = await verifyFirebaseIdToken(firebaseIdToken.trim());
    }

    const user =
      (decodedFirebase?.uid ? findPlayerByFirebaseUid(db, decodedFirebase.uid) : undefined) ||
      db.users.find((u) => u.email.toLowerCase() === cleanEmail && u.role === 'player');

    const firebaseEmailMatches = Boolean(
      decodedFirebase &&
        decodedFirebase.uid &&
        (decodedFirebase.email || '').trim().toLowerCase() === cleanEmail
    );

    if (user && decodedFirebase?.uid && user.firebaseUid && user.firebaseUid !== decodedFirebase.uid) {
      res.status(409).json({
        error: 'This email is already linked to another verified sign-in identity.',
      });
      return;
    }

    const passwordMatches = Boolean(user && password && verifyPassword(password, user.passwordHash));

    if (!user || (!passwordMatches && !firebaseEmailMatches)) {
      const failRes = recordFailedAttempt(db, {
        bucket: 'player_login',
        ip,
        identifier: cleanEmail,
        scope: 'ip_account',
        route: '/api/auth/login',
        reason: 'Invalid player login credentials',
        maxFailures: 8,
        lockMinutes: 15,
      });
      saveDb(db);
      if (failRes.blockedNow) {
        res.status(429).json({
          code: 'SECURITY_LOCKOUT',
          error: 'Too many failed sign-in attempts. Your account/IP has been temporarily restricted for 15 minutes.',
        });
        return;
      }
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended for fair-play review.' });
      return;
    }

    let dirty = false;
    if (firebaseEmailMatches && decodedFirebase?.uid) {
      if (!user.firebaseUid) {
        user.firebaseUid = decodedFirebase.uid;
        dirty = true;
      }
      // Keep backend password hash synchronized after Firebase password reset flows
      if (password && !passwordMatches) {
        user.passwordHash = hashPassword(password);
        dirty = true;
      }
    }

    const { identity, wallet, changed } = ensurePlayerIdentityAndWallet(db, user);
    if (dirty || changed) {
      saveDb(db);
    }

    clearFailedAttempts('player_login', ip, cleanEmail);
    const token = signToken(user.id, 'player');
    res.json({
      token,
      user: serializePlayerAuthUser(user),
      walletAccount: wallet,
      playerIdentity: identity,
      needsProfileCompletion: isProfileMissingFfUid(user),
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.currentUser!.id) || req.currentUser!;
    const { identity, wallet, changed } = ensurePlayerIdentityAndWallet(db, user);
    if (changed) saveDb(db);
    res.json({
      user: serializePlayerAuthUser(user),
      walletAccount: wallet,
      playerIdentity: identity,
      needsProfileCompletion: isProfileMissingFfUid(user),
    });
  });

  router.post('/auth/complete-profile', enforceArenaAvailability, requireAuth, async (req: AuthedRequest, res: Response) => {
    const { ign, ffUid, referralCode } = req.body as {
      ign?: string;
      ffUid?: string;
      referralCode?: string;
    };
    const cleanUid = (ffUid || '').trim();
    const cleanIgn = (ign || '').trim();

    if (!/^\d{8,12}$/.test(cleanUid)) {
      res.status(400).json({ error: 'Free Fire UID must be 8 to 12 numeric digits.' });
      return;
    }
    if (cleanIgn && (cleanIgn.length < 2 || cleanIgn.length > 24)) {
      res.status(400).json({ error: 'BOOYAH ARENA Player Name must be between 2 and 24 characters.' });
      return;
    }

    await withAuthLock(`ffuid:${cleanUid}`, async () => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.currentUser!.id);
      if (!user) {
        res.status(404).json({ error: 'Player account not found.' });
        return;
      }
      if (hasConflictingFfUid(db, cleanUid, user.id)) {
        res.status(409).json({
          error: 'This Free Fire UID is already linked to another BOOYAH ARENA account. Each Free Fire UID can only be used once.',
        });
        return;
      }
      if (cleanIgn) {
        user.ign = cleanIgn;
      }
      user.ffUid = cleanUid;
      user.needsProfileCompletion = false;
      if (!Array.isArray(user.badges)) user.badges = [];
      if (!user.badges.includes('Verified UID')) {
        user.badges.push('Verified UID');
      }
      if (!user.referredBy && referralCode && referralCode.trim()) {
        const referrer = db.users.find(
          (u) => u.id !== user.id && u.referralCode.toUpperCase() === referralCode.trim().toUpperCase()
        );
        if (referrer) {
          user.referredBy = referrer.referralCode;
        }
      }
      user.updatedAt = new Date().toISOString();
      const { identity, wallet } = ensurePlayerIdentityAndWallet(db, user);
      saveDb(db);
      res.json({
        user: serializePlayerAuthUser(user),
        playerIdentity: identity,
        walletAccount: wallet,
        needsProfileCompletion: false,
      });
    });
  });

  router.patch('/profile', enforceArenaAvailability, requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    if (
      body.role !== undefined ||
      body.isAdmin !== undefined ||
      body.status !== undefined ||
      body.walletBalance !== undefined ||
      body.pointsBalance !== undefined
    ) {
      const db = getDb();
      trackUnauthorizedProbe(db, {
        ip: getClientIp(req),
        actorId: req.currentUser!.id,
        actorEmail: req.currentUser!.email,
        route: '/api/profile',
        detail: 'Player attempted restricted role/status/wallet balance mutation on profile',
      });
      saveDb(db);
      res.status(403).json({
        error: 'Forbidden: Players cannot modify role, account status, or wallet balances.',
      });
      return;
    }

    const { ign, ffUid, bgmiUid, codmUid, avatarUrl } = req.body as {
      ign?: string;
      ffUid?: string;
      bgmiUid?: string;
      codmUid?: string;
      avatarUrl?: string;
    };

    const cleanFfUid = typeof ffUid === 'string' ? ffUid.trim() : '';
    if (cleanFfUid && !/^\d{8,12}$/.test(cleanFfUid)) {
      res.status(400).json({ error: 'Free Fire UID must be 8–12 digits.' });
      return;
    }

    const lockKey = cleanFfUid ? `ffuid:${cleanFfUid}` : `profile:${req.currentUser!.id}`;
    await withAuthLock(lockKey, async () => {
      const db = getDb();
      const user = db.users.find((u) => u.id === req.currentUser!.id);
      if (!user) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (typeof ign === 'string') {
        const cleanIgn = ign.trim();
        if (cleanIgn.length > 0 && cleanIgn.length < 2) {
          res.status(400).json({ error: 'BOOYAH ARENA Player Name must be at least 2 characters.' });
          return;
        }
        if (cleanIgn.length >= 2) user.ign = cleanIgn.slice(0, 24);
      }
      if (cleanFfUid) {
        if (hasConflictingFfUid(db, cleanFfUid, user.id)) {
          res.status(409).json({ error: 'Free Fire UID already linked to another player.' });
          return;
        }
        user.ffUid = cleanFfUid;
        user.needsProfileCompletion = false;
        if (!Array.isArray(user.badges)) user.badges = [];
        if (!user.badges.includes('Verified UID')) {
          user.badges.push('Verified UID');
        }
      }
      if (typeof bgmiUid === 'string' && bgmiUid.trim()) {
        if (!/^\d{8,12}$/.test(bgmiUid.trim())) {
          res.status(400).json({ error: 'BGMI Character ID must be 8–12 digits.' });
          return;
        }
        user.bgmiUid = bgmiUid.trim();
      }
      if (typeof codmUid === 'string' && codmUid.trim()) {
        if (!/^[0-9A-Za-z]{6,16}$/.test(codmUid.trim())) {
          res.status(400).json({ error: 'CODM Player ID must be 6–16 alphanumeric characters.' });
          return;
        }
        user.codmUid = codmUid.trim();
      }
      if (avatarUrl && typeof avatarUrl === 'string') {
        user.avatarUrl = avatarUrl;
      }
      user.updatedAt = new Date().toISOString();
      const { identity, wallet } = ensurePlayerIdentityAndWallet(db, user);
      saveDb(db);
      res.json({
        user: serializePlayerAuthUser(user),
        playerIdentity: identity,
        walletAccount: wallet,
        needsProfileCompletion: isProfileMissingFfUid(user),
      });
    });
  });

  router.post('/rewards/daily-claim', enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.currentUser!.id)!;
    const now = Date.now();
    if (user.lastDailyClaimAt) {
      const elapsed = now - new Date(user.lastDailyClaimAt).getTime();
      if (elapsed < 20 * 3600 * 1000) {
        const hrsLeft = Math.ceil((20 * 3600 * 1000 - elapsed) / 3600000);
        res.status(400).json({ error: `Daily reward already claimed. Next claim in ~${hrsLeft}h.` });
        return;
      }
    }
    user.pointsBalance += 50;
    user.lastDailyClaimAt = new Date().toISOString();
    saveDb(db);
    res.json({
      message: '+50 Non-Cash Arena Points credited!',
      pointsBalance: user.pointsBalance,
      user: sanitizeUser(user),
    });
  });

  // ---------------- MATCH HISTORY ARCHIVE (PLAYER & PUBLIC-SAFE) ----------------
  router.get('/player/match-history', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const userId = req.currentUser!.id;
    const history = (db.match_history || [])
      .filter((entry) => isPlayerInMatchHistoryEntry(entry, userId))
      .map((entry) => sanitizeMatchHistoryEntryForPlayer(entry, userId))
      .sort(
        (a, b) =>
          new Date(b.publishedAt || b.completedAt).getTime() -
          new Date(a.publishedAt || a.completedAt).getTime()
      );
    res.json({ matchHistory: history });
  });

  router.get('/match-history', async (req: Request, res: Response) => {
    const db = getDb();
    const admin = await resolveVerifiedAdmin(req);
    if (admin) {
      const sorted = [...(db.match_history || [])].sort(
        (a, b) =>
          new Date(b.publishedAt || b.completedAt).getTime() -
          new Date(a.publishedAt || a.completedAt).getTime()
      );
      res.json({ matchHistory: sorted });
      return;
    }
    const user = await resolveAuthUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to access Match History.' });
      return;
    }
    const playerHistory = (db.match_history || [])
      .filter((entry) => isPlayerInMatchHistoryEntry(entry, user.id))
      .map((entry) => sanitizeMatchHistoryEntryForPlayer(entry, user.id))
      .sort(
        (a, b) =>
          new Date(b.publishedAt || b.completedAt).getTime() -
          new Date(a.publishedAt || a.completedAt).getTime()
      );
    res.json({ matchHistory: playerHistory });
  });

  router.get('/match-history/:id', async (req: Request, res: Response) => {
    const db = getDb();
    const hid = req.params.id;
    const entry = (db.match_history || []).find((h) => h.id === hid || h.matchId === hid);
    if (!entry) {
      res.status(404).json({ error: 'Match History entry not found.' });
      return;
    }
    const admin = await resolveVerifiedAdmin(req);
    if (admin) {
      res.json({ entry });
      return;
    }
    const user = await resolveAuthUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to inspect Match History.' });
      return;
    }
    if (!isPlayerInMatchHistoryEntry(entry, user.id)) {
      res.status(403).json({ error: 'Forbidden: Players can only view their own historical match records.' });
      return;
    }
    res.json({ entry: sanitizeMatchHistoryEntryForPlayer(entry, user.id) });
  });

  // ---------------- PLAYER DASHBOARD ----------------
  router.get('/player/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = req.currentUser!;
    const activeTourIds = new Set(
      db.tournaments
        .filter((t) => !t.isDeleted && !t.isArchived && !t.resultsPublished)
        .map((t) => t.id)
    );

    const myRegs = db.registrations
      .filter(
        (r) =>
          !r.isDeleted &&
          !isRegistrationArchived(r) &&
          activeTourIds.has(r.tournamentId) &&
          (r.userId === user.id || r.roster.some((m) => m.userId === user.id))
      )
      .map((r) => {
        const t = db.tournaments.find((tour) => tour.id === r.tournamentId && !tour.isDeleted) || null;
        const eligibility = t
          ? isEligibleForRoomAccess(t, r)
          : { eligible: false, reason: 'Tournament unavailable.' };
        const roomMatches = db.tournament_matches
          .filter((m) => !m.isDeleted && m.tournamentId === r.tournamentId && !isMatchArchivedOrPublished(m))
          .sort((a, b) => a.matchNumber - b.matchNumber)
          .map((m) => {
            const release = t
              ? isRoomReleasedToPlayer(t, m)
              : { released: false, reason: 'Tournament unavailable.' };
            const canReveal = eligibility.eligible && release.released;
            return {
              matchId: m.id,
              matchNumber: m.matchNumber,
              title: m.title,
              map: m.map,
              matchType: m.matchType || t?.gameMode || 'Battle Royale',
              scheduledAt: m.scheduledAt,
              status: m.status,
              announcement: m.announcement,
              roomUnlocked: canReveal,
              lockReason: canReveal
                ? null
                : !eligibility.eligible
                ? eligibility.reason
                : release.reason,
              roomId: canReveal ? m.roomId : null,
              roomPassword: canReveal ? m.roomPassword : null,
            };
          });
        const hasTourCreds = Boolean(t && t.roomId && t.roomPassword);
        const tourRelease = t
          ? evaluateTournamentRoomRelease(t, hasTourCreds)
          : {
              released: false,
              reason: 'Tournament unavailable.',
              effectiveStatus: 'Unpublished' as const,
            };
        const canRevealTourRoom = Boolean(eligibility.eligible && tourRelease.released && t?.roomId && t?.roomPassword);
        const tournamentRoom = t
          ? {
              tournamentId: t.id,
              roomUnlocked: canRevealTourRoom,
              roomStatus: tourRelease.effectiveStatus,
              roomPublishAt: t.roomPublishAt || null,
              lockReason: canRevealTourRoom
                ? null
                : !eligibility.eligible
                ? eligibility.reason
                : tourRelease.reason,
              roomId: canRevealTourRoom ? t.roomId || null : null,
              roomPassword: canRevealTourRoom ? t.roomPassword || null : null,
            }
          : null;
        return {
          ...r,
          tournament: t ? sanitizeTournamentForPublic(t) : null,
          roomAccessEligible: eligibility.eligible,
          roomAccessReason: eligibility.reason,
          tournamentRoom,
          roomMatches,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const myResults = db.results
      .filter((resItem) => !resItem.isDeleted && resItem.userId === user.id)
      .map((resItem) => {
        const t = db.tournaments.find((tour) => tour.id === resItem.tournamentId);
        const m = db.tournament_matches.find((match) => match.id === resItem.matchId);
        return {
          ...resItem,
          tournamentTitle: t?.title || 'Tournament',
          matchTitle: m?.title || 'Match',
        };
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

    const myTeams = db.teams.filter(
      (team) => !team.isDeleted && (team.captainId === user.id || team.members.some((m) => m.userId === user.id))
    );

    const myNotifications = db.notifications
      .filter(
        (n) =>
          !n.isDeleted &&
          (n.userId === user.id || n.userId === 'ALL') &&
          !(n.dismissedBy || []).includes(user.id)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const myPayments = db.payments
      .filter((p) => p.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const myTickets = db.support_tickets
      .filter((t) => !t.isDeleted && t.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const myDisputes = db.disputes
      .filter((d) => !d.isDeleted && d.reportedByUserId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const myReplacementRequests = (db.replacement_requests || [])
      .filter((r) => r.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const myPrizeDistributions = (db.prize_distributions || [])
      .filter((p) => p.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const publishedTourMap = new Map(
      db.tournaments
        .filter((t) => t.published !== false && !t.isArchived && !t.resultsPublished)
        .map((t) => [t.id, t])
    );
    const publicMatches = db.tournament_matches
      .filter((m) => publishedTourMap.has(m.tournamentId) && !isMatchArchivedOrPublished(m))
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
      .map((m) => ({
        id: m.id,
        matchCode: m.matchCode,
        tournamentId: m.tournamentId,
        matchNumber: m.matchNumber,
        title: m.title,
        map: m.map,
        matchType: m.matchType || publishedTourMap.get(m.tournamentId)?.gameMode || 'Battle Royale',
        scheduledAt: m.scheduledAt,
        roomPublishAt: m.roomPublishAt || publishedTourMap.get(m.tournamentId)?.roomPublishAt || null,
        status: m.status,
        announcement: m.announcement,
        matchCategory: m.matchCategory,
        h2hFormat: m.h2hFormat,
        sideA: m.sideA,
        sideB: m.sideB,
        winningSide: m.winningSide,
        winnerDeclared: m.winnerDeclared,
        winnerDeclaredAt: m.winnerDeclaredAt,
        winnerAnnouncement: m.winnerAnnouncement,
        resultsPublished: m.resultsPublished,
        updatedAt: m.updatedAt,
        hasCredentialsSet:
          ROOM_PUBLISHED_STATUSES.has(m.status) && Boolean(m.roomId && m.roomPassword),
      }));

    const myMatchHistory = (db.match_history || [])
      .filter((entry) => isPlayerInMatchHistoryEntry(entry, user.id))
      .map((entry) => sanitizeMatchHistoryEntryForPlayer(entry, user.id))
      .sort(
        (a, b) =>
          new Date(b.publishedAt || b.completedAt).getTime() -
          new Date(a.publishedAt || a.completedAt).getTime()
      );

    const myWalletTransactions = (db.wallet_transactions || [])
      .filter((tx) => tx.userId === user.id)
      .slice(0, 100);

    const myRefundRequests = (db.refund_requests || [])
      .filter((rf) => rf.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const myWithdrawalRequests = (db.withdrawal_requests || [])
      .filter((wd) => wd.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(maskWithdrawalForPlayer);

    const { identity: playerIdentity, wallet: walletAccount } = ensurePlayerIdentityAndWallet(db, user);
    const myWinningAllocations = (db.match_winning_allocations || [])
      .filter((a) => a.userId === user.id)
      .sort((a, b) => new Date(b.confirmedAt).getTime() - new Date(a.confirmedAt).getTime());
    const myFinancialDisputes = (db.financial_disputes || [])
      .filter((d) => d.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const walletReconciliation = computeUserWalletReconciliation(db, user.id);

    res.json({
      user: sanitizeUser(user),
      playerIdentity,
      walletAccount,
      walletReconciliation,
      winningAllocations: myWinningAllocations,
      financialDisputes: myFinancialDisputes,
      registrations: myRegs,
      results: myResults,
      teams: myTeams,
      notifications: myNotifications,
      payments: myPayments,
      tickets: myTickets,
      disputes: myDisputes,
      replacementRequests: myReplacementRequests,
      prizeDistributions: myPrizeDistributions,
      walletTransactions: myWalletTransactions,
      refundRequests: myRefundRequests,
      withdrawalRequests: myWithdrawalRequests,
      publicMatches,
      matchHistory: myMatchHistory,
      supportSettings: db.support_settings || buildDefaultSupportSettings(),
      paymentSettings: db.payment_settings || buildDefaultPaymentSettings(),
      adsenseSettings: db.adsense_settings || buildDefaultAdSenseSettings(),
      gameModules: db.game_modules || DEFAULT_GAME_MODULES,
    });
  });

  // ---------------- TOURNAMENTS ----------------
  router.get('/tournaments', (req: Request, res: Response) => {
    const db = getDb();
    const gameFilter = typeof req.query.gameId === 'string' && req.query.gameId.trim() ? req.query.gameId.trim().toLowerCase() : null;
    const list = db.tournaments
      .filter(
        (t) =>
          t.published !== false &&
          !t.isArchived &&
          !t.resultsPublished &&
          (!gameFilter || gameFilter === 'all' || (t.gameId || 'freefire') === gameFilter)
      )
      .map((t) => {
        const confirmedCount = db.registrations.filter(
          (r) => !isRegistrationArchived(r) && r.tournamentId === t.id && r.status === 'Confirmed'
        ).length;
        const waitlistCount = db.registrations.filter(
          (r) => !isRegistrationArchived(r) && r.tournamentId === t.id && r.status === 'Waitlisted'
        ).length;
        return { ...sanitizeTournamentForPublic(t), confirmedCount, waitlistCount };
      });
    res.json({ tournaments: list });
  });

  router.get('/tournaments/:id', async (req: Request, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id && !t.isDeleted);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    if (tournament.published === false) {
      const adminCheck = await resolveVerifiedAdmin(req);
      if (!adminCheck) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
    }

    const currentUser = await resolveAuthUser(req);
    const adminCheck = await resolveVerifiedAdmin(req);
    const isAdmin = Boolean(adminCheck);

    const registrations = db.registrations
      .filter((r) => !r.isDeleted && r.tournamentId === tournament.id && r.status !== 'Cancelled' && r.status !== 'Rejected')
      .map((r) => {
        const isMine = currentUser
          ? r.userId === currentUser.id || r.roster.some((m) => m.userId === currentUser.id)
          : false;
        return {
          id: r.id,
          registrationCode: isAdmin || isMine ? r.registrationCode : undefined,
          teamName: r.teamName,
          captainName: r.captainName,
          // Hide individual slot numbers from non-admins; players only see their own registration & booking status
          slotNumber: isAdmin ? r.slotNumber : null,
          status: r.status,
          paymentStatus: r.paymentStatus,
          playerVerificationStatus: r.playerVerificationStatus,
          teamApproved: r.teamApproved,
          resubmissionAllowed: r.resubmissionAllowed,
          rejectionReason: isMine || isAdmin ? r.rejectionReason : undefined,
          createdAt: r.createdAt,
          roster: r.roster.map((m) => ({
            playerName: m.playerName,
            ign: m.ign,
            ffUid: isMine || isAdmin ? m.ffUid : '••••••••',
            currentRank: m.currentRank,
            playerLevel: m.playerLevel,
            verificationStatus: m.verificationStatus,
            role: m.role,
          })),
          isCurrentUser: isMine,
        };
      });

    // Never leak roomId or roomPassword in public match list!
    const matches = db.tournament_matches
      .filter((m) => !m.isDeleted && m.tournamentId === tournament.id)
      .sort((a, b) => a.matchNumber - b.matchNumber)
      .map((m) => ({
        id: m.id,
        matchCode: m.matchCode,
        tournamentId: m.tournamentId,
        matchNumber: m.matchNumber,
        title: m.title,
        map: m.map,
        matchType: m.matchType || tournament.gameMode || 'Battle Royale',
        scheduledAt: m.scheduledAt,
        roomPublishAt: m.roomPublishAt || tournament.roomPublishAt || null,
        status: m.status,
        announcement: m.announcement,
        matchCategory: m.matchCategory,
        h2hFormat: m.h2hFormat,
        sideA: m.sideA,
        sideB: m.sideB,
        winningSide: m.winningSide,
        winnerDeclared: m.winnerDeclared,
        winnerDeclaredAt: m.winnerDeclaredAt,
        winnerAnnouncement: m.winnerAnnouncement,
        resultsPublished: m.resultsPublished,
        updatedAt: m.updatedAt,
        hasCredentialsSet:
          ROOM_PUBLISHED_STATUSES.has(m.status) && Boolean(m.roomId && m.roomPassword),
      }));

    const leaderboard =
      tournament.leaderboardPublished === false
        ? { entries: [], mvp: null, topThree: [] }
        : computeTournamentLeaderboard(db, tournament);
    const myRegistration = currentUser
      ? db.registrations.find(
          (r) =>
            r.tournamentId === tournament.id &&
            r.status !== 'Cancelled' &&
            (r.userId === currentUser.id || r.roster.some((m) => m.userId === currentUser.id))
        ) || null
      : null;

    const matchPairings = db.match_pairings.filter((p) => p.tournamentId === tournament.id);
    const bracketMatches = (db.bracket_matches || [])
      .filter((m) => m.tournamentId === tournament.id)
      .sort((a, b) => a.roundOrder - b.roundOrder || a.matchNumber - b.matchNumber);
    const myRuleAcknowledgement = currentUser
      ? (db.rule_acknowledgements || []).find(
          (a) => a.tournamentId === tournament.id && a.userId === currentUser.id
        ) || null
      : null;

    const activeNonWaitlist = registrations.filter((r) => r.status !== 'Waitlisted');
    const confirmedCount = activeNonWaitlist.filter((r) => r.status === 'Confirmed').length;
    const pendingCount = activeNonWaitlist.filter((r) => r.status !== 'Confirmed').length;
    const waitlistCount = registrations.filter((r) => r.status === 'Waitlisted').length;
    const availableSlots = Math.max(0, tournament.maxSlots - activeNonWaitlist.length);

    res.json({
      tournament: sanitizeTournamentForPublic(tournament),
      slotSummary: {
        maxSlots: tournament.maxSlots,
        confirmedCount,
        pendingCount,
        waitlistCount,
        availableSlots,
      },
      registrations,
      matches,
      leaderboard,
      myRegistration,
      matchPairings,
      bracketMatches,
      myRuleAcknowledgement,
      paymentSettings: db.payment_settings || buildDefaultPaymentSettings(),
    });
  });

  router.post('/tournaments/:id/rules/acknowledge', enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament || tournament.published === false) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    if (tournament.rulesPublished === false) {
      res.status(400).json({ error: 'Tournament rules are currently unpublished.' });
      return;
    }
    const version = typeof tournament.rulesVersion === 'number' && tournament.rulesVersion >= 1
      ? tournament.rulesVersion
      : 1;
    const ackId = `${req.currentUser!.id}_${tournament.id}`;
    const nowIso = new Date().toISOString();
    if (!Array.isArray(db.rule_acknowledgements)) {
      db.rule_acknowledgements = [];
    }
    const existingIdx = db.rule_acknowledgements.findIndex((a) => a.id === ackId);
    const record = {
      id: ackId,
      tournamentId: tournament.id,
      userId: req.currentUser!.id,
      version,
      acceptedAt: nowIso,
    };
    if (existingIdx >= 0) {
      db.rule_acknowledgements[existingIdx] = record;
    } else {
      db.rule_acknowledgements.unshift(record);
    }
    saveDb(db);
    res.json({ acknowledgement: record });
  });

  router.post('/tournaments/:id/register', playerWriteLimiter, enforceArenaAvailability, requireAuth, async (req: AuthedRequest, res: Response) => {
    await withTournamentLock(req.params.id, async () => {
      const db = getDb();
      const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : null;
      const endpointKey = `POST:/tournaments/${req.params.id}/register`;
      const replay = getIdempotentResponse(db, req.currentUser!.id, endpointKey, idemKey);
      if (replay) {
        res.status(replay.statusCode).json(replay.body);
        return;
      }

      const user = db.users.find((u) => u.id === req.currentUser!.id)!;
      const tournament = db.tournaments.find((t) => t.id === req.params.id);
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }

      if (tournament.published === false) {
        res.status(400).json({ error: 'Tournament is not published for registrations yet.' });
        return;
      }
      if (tournament.registrationClosed) {
        res.status(400).json({ error: 'Registrations have been closed by Admin.' });
        return;
      }
      if (tournament.status !== 'Upcoming') {
        res.status(400).json({ error: `Registrations closed — tournament is ${tournament.status}.` });
        return;
      }
      if (tournament.registrationOpenAt && Date.now() < new Date(tournament.registrationOpenAt).getTime()) {
        res.status(400).json({
          error: `Registrations open on ${new Date(tournament.registrationOpenAt).toLocaleString()}.`,
        });
        return;
      }
      if (Date.now() > new Date(tournament.registrationDeadline).getTime()) {
        res.status(400).json({ error: 'Registration deadline has passed.' });
        return;
      }

      const activeRegs = db.registrations.filter(
        (r) => !r.isDeleted && r.tournamentId === tournament.id && r.status !== 'Cancelled' && r.status !== 'Rejected'
      );

      const existing = activeRegs.find(
        (r) => r.userId === user.id || r.roster.some((m) => m.userId === user.id || m.ffUid === user.ffUid)
      );
      if (existing) {
        res.status(409).json({ error: 'You are already registered in this tournament.' });
        return;
      }

      const {
        teamId,
        teamName,
        captainName,
        captainUid,
        captainContact,
        roster,
        paymentMethod,
        transactionRef,
        proofData,
        slotNumber,
      } = req.body as {
        teamId?: string;
        teamName?: string;
        captainName?: string;
        captainUid?: string;
        captainContact?: string;
        roster?: {
          playerName?: string;
          ign: string;
          ffUid: string;
          currentRank?: string;
          playerLevel?: number;
        }[];
        paymentMethod?: 'Wallet' | 'UPI';
        transactionRef?: string;
        proofData?: string;
        slotNumber?: number;
      };

      const proofCheck = sanitizeProofImage(proofData);
      if (!proofCheck.ok) {
        res.status(400).json({ error: proofCheck.error });
        return;
      }

      const cleanCaptainName = (captainName || roster?.[0]?.playerName || user.ign).trim();
      const cleanCaptainUid = (captainUid || roster?.[0]?.ffUid || user.ffUid).trim();
      const cleanCaptainContact = (captainContact || '').trim();
      if (cleanCaptainContact) {
        const digits = cleanCaptainContact.replace(/[^\d]/g, '');
        if (digits.length < 10 || digits.length > 13) {
          res.status(400).json({ error: 'Contact Number must be a valid 10 to 13 digit phone number.' });
          return;
        }
      }

      const requiredSize = tournament.mode === 'Solo' ? 1 : tournament.mode === 'Duo' ? 2 : 4;
      let finalTeamName = (teamName || '').trim() || (tournament.mode === 'Solo' ? cleanCaptainName : `${user.ign}'s ${tournament.mode}`);
      let finalRoster: RosterEntry[] = [];

      if (tournament.mode === 'Solo') {
        const soloInput = Array.isArray(roster) && roster.length > 0 ? roster[0] : null;
        const sName = (soloInput?.playerName || cleanCaptainName || user.ign).trim();
        const sIgn = (soloInput?.ign || user.ign).trim();
        const sUid = (soloInput?.ffUid || cleanCaptainUid || user.ffUid).trim();
        const sRank = (soloInput?.currentRank || user.rankLevel || 'Heroic').trim();
        const sLevel = Number(soloInput?.playerLevel ?? 50);

        if (sName.length < 2 || sName.length > 48) {
          res.status(400).json({ error: 'Player Name is required (minimum 2 characters).' });
          return;
        }
        if (sIgn.length < 2 || sIgn.length > 24) {
          res.status(400).json({ error: 'Free Fire In-Game Name (IGN) is required (2–24 characters).' });
          return;
        }
        if (!/^\d{8,12}$/.test(sUid)) {
          res.status(400).json({ error: 'Free Fire UID must be 8 to 12 numeric digits.' });
          return;
        }
        if (!Number.isInteger(sLevel) || sLevel < 1 || sLevel > 100) {
          res.status(400).json({ error: 'Player Level must be a whole number between 1 and 100.' });
          return;
        }
        finalTeamName = (teamName || '').trim() || sIgn;
        finalRoster = [
          {
            userId: user.id,
            playerName: sName,
            ign: sIgn,
            ffUid: sUid,
            currentRank: sRank,
            playerLevel: sLevel,
            verificationStatus: 'PENDING',
            role: 'Captain',
          },
        ];
      } else if (teamId) {
        const team = db.teams.find((tm) => tm.id === teamId);
        if (!team) {
          res.status(404).json({ error: 'Selected team not found.' });
          return;
        }
        if (team.members.length < requiredSize) {
          res.status(400).json({
            error: `${tournament.mode} tournament requires at least ${requiredSize} roster players.`,
          });
          return;
        }
        finalTeamName = (teamName || '').trim() || team.name;
        finalRoster = team.members.slice(0, requiredSize).map((m, idx) => ({
          userId: m.userId,
          playerName: m.ign,
          ign: m.ign,
          ffUid: m.ffUid,
          currentRank: 'Heroic',
          playerLevel: 50,
          verificationStatus: 'PENDING',
          role: idx === 0 ? 'Captain' : 'Player',
        }));
      } else if (roster && roster.length >= requiredSize) {
        const uidSet = new Set<string>();
        const built: RosterEntry[] = [];
        for (let idx = 0; idx < requiredSize; idx++) {
          const p = roster[idx];
          const pName = (p.playerName || p.ign || '').trim();
          const pIgn = (p.ign || '').trim();
          const pUid = (p.ffUid || '').trim();
          const pRank = (p.currentRank || user.rankLevel || 'Heroic').trim();
          const pLevel = Number(p.playerLevel ?? 50);

          if (pName.length < 2 || pIgn.length < 2 || !/^\d{8,12}$/.test(pUid)) {
            res.status(400).json({ error: 'Each roster player must have a valid Name, IGN, and 8–12 digit UID.' });
            return;
          }
          if (!Number.isInteger(pLevel) || pLevel < 1 || pLevel > 100) {
            res.status(400).json({ error: `Player ${idx + 1}: Level must be a whole number between 1 and 100.` });
            return;
          }
          if (uidSet.has(pUid)) {
            res.status(400).json({ error: `Duplicate Free Fire UID (${pUid}) inside your roster.` });
            return;
          }
          uidSet.add(pUid);
          built.push({
            userId: idx === 0 ? user.id : undefined,
            playerName: pName,
            ign: pIgn,
            ffUid: pUid,
            currentRank: pRank,
            playerLevel: pLevel,
            verificationStatus: 'PENDING',
            role: idx === 0 ? 'Captain' : 'Player',
          });
        }
        finalRoster = built;
      } else {
        res.status(400).json({
          error: `${tournament.mode} registration requires ${requiredSize} valid players or a saved team.`,
        });
        return;
      }

      for (const entry of finalRoster) {
        const conflict = activeRegs.find((r) => r.roster.some((m) => m.ffUid === entry.ffUid));
        if (conflict) {
          res.status(409).json({
            error: `Free Fire UID ${entry.ffUid} is already registered under "${conflict.teamName}" in this tournament.`,
          });
          return;
        }
      }
      if (
        tournament.mode !== 'Solo' &&
        activeRegs.some((r) => r.teamName.trim().toLowerCase() === finalTeamName.toLowerCase())
      ) {
        res.status(409).json({
          error: `Team "${finalTeamName}" is already registered in this tournament.`,
        });
        return;
      }

      const slotHoldingRegs = db.registrations.filter(
        (r) =>
          !r.isDeleted &&
          r.tournamentId === tournament.id &&
          r.status !== 'Cancelled' &&
          r.status !== 'Rejected' &&
          r.status !== 'Waitlisted' &&
          r.slotNumber !== null
      );
      const usedSlots = new Set(
        slotHoldingRegs.map((r) => r.slotNumber).filter((s): s is number => s !== null)
      );
      const isFull = slotHoldingRegs.length >= tournament.maxSlots;

      let paymentStatus: Registration['paymentStatus'] = 'Free';
      let paymentId: string | null = null;
      let finalTxRef = `FREE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      let paymentRecord: (typeof db.payments)[number] | null = null;
      const registrationId = generateId('reg');

      if (tournament.entryType === 'Paid' && tournament.entryFee > 0) {
        if (paymentMethod === 'Wallet') {
          paymentId = generateId('pay');
          const walletReserve = reserveEntryFeeFromWallet(db, {
            userId: user.id,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            registrationId,
            paymentId,
            amount: tournament.entryFee,
            actor: user.ign,
          });
          if (!walletReserve.ok) {
            res.status(walletReserve.status).json({ error: walletReserve.error });
            return;
          }
          paymentStatus = 'Pending';
          finalTxRef = `WALPAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          const nowIsoPay = new Date().toISOString();
          paymentRecord = {
            id: paymentId,
            userId: user.id,
            userIgn: user.ign,
            squadName: finalTeamName,
            type: 'Entry Fee',
            amount: tournament.entryFee,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            transactionRef: finalTxRef,
            gatewayMethod: 'Wallet',
            status: 'Pending',
            adminNote: `Entry fee ₹${tournament.entryFee} reserved in Wallet (${walletReserve.wallet.walletId}); awaiting Admin approval`,
            proofData: null,
            verificationHistory: [
              {
                timestamp: nowIsoPay,
                status: 'Pending',
                actor: user.ign,
                note: `Reserved ₹${tournament.entryFee} from BOOYAH Wallet (${walletReserve.wallet.walletId})`,
              },
            ],
            resubmissionAllowed: false,
            createdAt: nowIsoPay,
            updatedAt: nowIsoPay,
          };
          db.payments.unshift(paymentRecord);
        } else {
          if (db.payment_settings?.upiPaymentEnabled === false) {
            res.status(403).json({ error: 'UPI payments are temporarily paused by Admin.' });
            return;
          }
          const cleanUtr = String(transactionRef || '').trim();
          if (cleanUtr.length < 6 || cleanUtr.length > 40) {
            res.status(400).json({
              error: 'Provide a valid 6–40 character UPI UTR / Transaction Reference ID for Admin verification.',
            });
            return;
          }
          if (db.payments.some((p) => p.transactionRef.toLowerCase() === cleanUtr.toLowerCase())) {
            res.status(409).json({
              error: 'This UPI UTR / Transaction Reference ID has already been submitted.',
            });
            return;
          }
          paymentStatus = 'Pending';
          paymentId = generateId('pay');
          finalTxRef = cleanUtr;
          const nowIso = new Date().toISOString();
          paymentRecord = {
            id: paymentId,
            userId: user.id,
            userIgn: user.ign,
            squadName: finalTeamName,
            type: 'Entry Fee',
            amount: tournament.entryFee,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            transactionRef: cleanUtr,
            gatewayMethod: 'UPI',
            status: 'Pending',
            adminNote: `Awaiting Admin UPI UTR verification for ${finalTeamName}`,
            proofData: proofCheck.value,
            verificationHistory: [
              {
                timestamp: nowIso,
                status: 'Pending',
                actor: user.ign,
                note: proofCheck.value
                  ? 'Submitted UTR reference and payment proof screenshot'
                  : 'Submitted UTR reference for verification',
              },
            ],
            resubmissionAllowed: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.payments.unshift(paymentRecord);
        }
      }

      let assignedSlot: number | null = null;
      if (!isFull) {
        const requestedSlot = Number(slotNumber);
        if (Number.isInteger(requestedSlot)) {
          if (requestedSlot < 1 || requestedSlot > tournament.maxSlots) {
            res.status(400).json({ error: `Slot must be between 1 and ${tournament.maxSlots}.` });
            return;
          }
          if (usedSlots.has(requestedSlot)) {
            res.status(409).json({ error: `Slot #${requestedSlot} is already reserved or occupied.` });
            return;
          }
          assignedSlot = requestedSlot;
        } else {
          let s = 1;
          while (usedSlots.has(s) && s <= tournament.maxSlots) s++;
          if (s <= tournament.maxSlots) assignedSlot = s;
        }
      }

      const regStatus: RegistrationStatus =
        assignedSlot === null
          ? 'Waitlisted'
          : tournament.entryType === 'Paid' && tournament.entryFee > 0
          ? 'Pending Payment'
          : 'Pending Verification';

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const deadlineIso = new Date(nowMs + 24 * 3600_000).toISOString();

      const registration: Registration = {
        id: registrationId,
        registrationCode: generateRegistrationCode(),
        tournamentId: tournament.id,
        userId: user.id,
        teamId: teamId || null,
        teamName: finalTeamName,
        captainName: cleanCaptainName,
        captainUid: finalRoster[0]?.ffUid || cleanCaptainUid,
        ...(cleanCaptainContact ? { captainContact: cleanCaptainContact } : {}),
        roster: finalRoster,
        slotNumber: assignedSlot,
        status: regStatus,
        paymentStatus,
        playerVerificationStatus: 'PENDING',
        teamApproved: false,
        resubmissionAllowed: false,
        paymentId,
        transactionRef: finalTxRef,
        entryFee: tournament.entryType === 'Paid' ? tournament.entryFee : 0,
        verificationStartedAt: nowIso,
        verificationDeadlineAt: deadlineIso,
        verificationExpiredAt: null,
        verificationTimerStatus: 'ACTIVE',
        verificationStatusReason: 'Awaiting Admin review within 24-hour SLA window.',
        verificationHistory: [
          {
            timestamp: nowIso,
            status: 'ACTIVE',
            actor: user.ign,
            note: '24-hour Admin verification SLA started',
            deadlineAt: deadlineIso,
          },
        ],
        createdAt: nowIso,
      };

      db.registrations.push(registration);

      db.notifications.unshift({
        id: generateId('not'),
        userId: user.id,
        title:
          regStatus === 'Waitlisted'
            ? `Waitlisted — ${tournament.title}`
            : `Registration Submitted (Slot #${assignedSlot} Held) — ${tournament.title}`,
        message:
          regStatus === 'Waitlisted'
            ? `Lobby is full. Your entry is on the priority waitlist.`
            : paymentStatus === 'Pending'
            ? `UTR ${finalTxRef} received. Slot #${assignedSlot} will confirm after Admin verifies your UPI payment & player details within 24h.`
            : `Player verification is pending Admin review for Slot #${assignedSlot} (24h SLA).`,
        type: paymentStatus === 'Pending' ? 'payment' : 'info',
        readBy: [],
        createdAt: nowIso,
      });

      const updatedConfirmedCount = db.registrations.filter(
        (r) => r.tournamentId === tournament.id && r.status === 'Confirmed'
      ).length;
      const updatedWaitlistCount = db.registrations.filter(
        (r) => r.tournamentId === tournament.id && r.status === 'Waitlisted'
      ).length;

      const responsePayload = {
        registration,
        payment: paymentRecord,
        tournamentCounts: {
          confirmedCount: updatedConfirmedCount,
          waitlistCount: updatedWaitlistCount,
        },
        user: sanitizeUser(user),
      };
      saveIdempotentResponse(db, {
        key: idemKey,
        userId: user.id,
        endpoint: endpointKey,
        statusCode: 201,
        body: responsePayload as unknown as Record<string, unknown>,
      });
      saveDb(db);
      res.status(201).json(responsePayload);
    });
  });

  // ---------------- ADVANCED SQUAD REGISTRATION & VERIFIED PAYMENT FLOW ----------------
  router.post('/tournaments/:id/squad-validate', enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.currentUser!.id)!;
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const validated = validateSquadRegistrationPayload(
      db,
      tournament,
      user,
      (req.body || {}) as Record<string, unknown>
    );
    if (!validated.ok) {
      res.status(validated.status).json({ error: validated.error });
      return;
    }

    const { wallet } = ensurePlayerIdentityAndWallet(db, user);
    const fee = tournament.entryType === 'Free' ? 0 : tournament.entryFee;
    res.json({
      ok: true,
      isFull: validated.isFull,
      availableSlots: validated.availableSlots,
      entryFee: fee,
      walletBalance: user.walletBalance,
      walletId: wallet.walletId,
      walletSecurityStatus: wallet.securityStatus,
      canPayWithWallet:
        user.status === 'active' &&
        wallet.securityStatus === 'ACTIVE' &&
        wallet.availableBalance >= fee,
    });
  });

  router.post('/payments/squad-intent', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.status(410).json({
      error: 'Legacy instant gateway simulation is disabled. Use Admin UPI QR / UPI ID payment and submit your UTR reference.',
    });
  });

  router.post('/tournaments/:id/register-squad', playerWriteLimiter, enforceArenaAvailability, requireAuth, async (req: AuthedRequest, res: Response) => {
    await withTournamentLock(req.params.id, async () => {
      const db = getDb();
      const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : null;
      const endpointKey = `POST:/tournaments/${req.params.id}/register-squad`;
      const replay = getIdempotentResponse(db, req.currentUser!.id, endpointKey, idemKey);
      if (replay) {
        res.status(replay.statusCode).json(replay.body);
        return;
      }

      const user = db.users.find((u) => u.id === req.currentUser!.id)!;
      const tournament = db.tournaments.find((t) => t.id === req.params.id);
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const validated = validateSquadRegistrationPayload(db, tournament, user, body);
      if (!validated.ok) {
        res.status(validated.status).json({ error: validated.error });
        return;
      }

      const {
        paymentMode,
        manualUtr,
        proofData,
        slotNumber,
        teamId,
      } = body as {
        paymentMode?: string;
        manualUtr?: string;
        proofData?: string;
        slotNumber?: number;
        teamId?: string;
      };

      const proofCheck = sanitizeProofImage(proofData);
      if (!proofCheck.ok) {
        res.status(400).json({ error: proofCheck.error });
        return;
      }

      const serverEntryFee = tournament.entryType === 'Paid' ? tournament.entryFee : 0;
      let paymentStatus: Registration['paymentStatus'] = 'Free';
      let regStatus: RegistrationStatus = validated.isFull ? 'Waitlisted' : 'Pending Verification';
      let paymentId: string | null = null;
      let finalTxRef = `FREE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      let paymentRecord: (typeof db.payments)[number] | null = null;
      const squadRegId = generateId('reg');

      if (serverEntryFee > 0) {
        if (paymentMode === 'Wallet') {
          paymentId = generateId('pay');
          const walletReserve = reserveEntryFeeFromWallet(db, {
            userId: user.id,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            registrationId: squadRegId,
            paymentId,
            amount: serverEntryFee,
            actor: user.ign,
          });
          if (!walletReserve.ok) {
            res.status(walletReserve.status).json({ error: walletReserve.error });
            return;
          }
          paymentStatus = 'Pending';
          regStatus = validated.isFull ? 'Waitlisted' : 'Pending Payment';
          finalTxRef = `WALPAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          const nowIsoPay = new Date().toISOString();
          paymentRecord = {
            id: paymentId,
            userId: user.id,
            userIgn: user.ign,
            squadName: validated.squadName,
            type: 'Entry Fee',
            amount: serverEntryFee,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            transactionRef: finalTxRef,
            gatewayMethod: 'Wallet',
            status: 'Pending',
            adminNote: `₹${serverEntryFee} reserved in Wallet (${walletReserve.wallet.walletId}) for squad ${validated.squadName}; awaiting Admin approval`,
            proofData: null,
            verificationHistory: [
              {
                timestamp: nowIsoPay,
                status: 'Pending',
                actor: user.ign,
                note: `Reserved ₹${serverEntryFee} via BOOYAH Wallet (${walletReserve.wallet.walletId})`,
              },
            ],
            resubmissionAllowed: false,
            createdAt: nowIsoPay,
            updatedAt: nowIsoPay,
          };
          db.payments.unshift(paymentRecord);
        } else {
          if (db.payment_settings?.upiPaymentEnabled === false) {
            res.status(403).json({
              error: 'UPI payments are currently paused by the Administrator. Please contact Support.',
            });
            return;
          }
          if (paymentMode && paymentMode !== 'ManualUTR' && paymentMode !== 'UPI') {
            res.status(400).json({
              error: 'Payment mode must be Wallet or official UPI (QR / UPI ID + UTR Reference).',
            });
            return;
          }
          const cleanUtr = String(manualUtr || '').trim();
          if (cleanUtr.length < 6 || cleanUtr.length > 40) {
            res.status(400).json({
              error: 'Please enter a valid 6–40 character UPI UTR / Transaction Reference ID.',
            });
            return;
          }
          if (db.payments.some((p) => p.transactionRef.toLowerCase() === cleanUtr.toLowerCase())) {
            res.status(409).json({
              error: 'This UPI UTR reference has already been submitted for another transaction.',
            });
            return;
          }
          paymentStatus = 'Pending';
          regStatus = validated.isFull ? 'Waitlisted' : 'Pending Payment';
          paymentId = generateId('pay');
          finalTxRef = cleanUtr;
          const nowIso = new Date().toISOString();
          paymentRecord = {
            id: paymentId,
            userId: user.id,
            userIgn: user.ign,
            squadName: validated.squadName,
            type: 'Entry Fee',
            amount: serverEntryFee,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            transactionRef: cleanUtr,
            gatewayMethod: 'UPI',
            status: 'Pending',
            adminNote: `Awaiting Admin UPI UTR verification for squad ${validated.squadName}`,
            proofData: proofCheck.value,
            verificationHistory: [
              {
                timestamp: nowIso,
                status: 'Pending',
                actor: user.ign,
                note: proofCheck.value
                  ? 'Submitted UTR reference and payment proof screenshot'
                  : 'Submitted UTR reference for verification',
              },
            ],
            resubmissionAllowed: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.payments.unshift(paymentRecord);
        }
      }

      // Reserve chosen slot while pending Admin verification & Team Approval; null when Waitlisted
      let assignedSlot: number | null = null;
      if (!validated.isFull) {
        const requested = Number(slotNumber);
        if (Number.isInteger(requested) && validated.availableSlots.includes(requested)) {
          assignedSlot = requested;
        } else {
          assignedSlot = validated.availableSlots[0] ?? null;
        }
        if (assignedSlot === null) {
          regStatus = 'Waitlisted';
        }
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const deadlineIso = new Date(nowMs + 24 * 3600_000).toISOString();
      const registrationCode = generateRegistrationCode();
      const registration: Registration = {
        id: squadRegId,
        registrationCode,
        tournamentId: tournament.id,
        userId: user.id,
        teamId: teamId ? String(teamId) : null,
        teamName: validated.squadName,
        captainName: validated.captainName,
        captainUid: validated.captainUid,
        captainContact: validated.captainContact,
        roster: validated.players,
        slotNumber: assignedSlot,
        status: regStatus,
        paymentStatus,
        playerVerificationStatus: 'PENDING',
        teamApproved: false,
        resubmissionAllowed: false,
        paymentId,
        transactionRef: finalTxRef,
        entryFee: serverEntryFee,
        verificationStartedAt: nowIso,
        verificationDeadlineAt: deadlineIso,
        verificationExpiredAt: null,
        verificationTimerStatus: 'ACTIVE',
        verificationStatusReason: 'Awaiting Admin review within 24-hour SLA window.',
        verificationHistory: [
          {
            timestamp: nowIso,
            status: 'ACTIVE',
            actor: user.ign,
            note: '24-hour Admin verification SLA started',
            deadlineAt: deadlineIso,
          },
        ],
        createdAt: nowIso,
      };

      db.registrations.push(registration);

      db.notifications.unshift({
        id: generateId('not'),
        userId: user.id,
        title:
          regStatus === 'Pending Payment'
            ? `Payment Verification Pending — ${validated.squadName}`
            : regStatus === 'Pending Verification'
            ? `Squad Verification Pending (${registrationCode}) — ${tournament.title}`
            : `Waitlist Registered (${registrationCode}) — ${tournament.title}`,
        message:
          regStatus === 'Pending Payment'
            ? `UTR ${finalTxRef} submitted for Slot #${assignedSlot}. Slot will confirm after Admin verifies your UPI payment & all 4 players within 24h.`
            : regStatus === 'Pending Verification'
            ? `Squad "${validated.squadName}" submitted for Slot #${assignedSlot}. Admin will verify all 4 players within 24h before confirming your slot.`
            : `All slots are currently held. Squad "${validated.squadName}" is queued on Priority Waitlist.`,
        type: regStatus === 'Pending Payment' ? 'payment' : 'info',
        readBy: [],
        createdAt: nowIso,
      });

      const updatedConfirmedCount = db.registrations.filter(
        (r) => r.tournamentId === tournament.id && r.status === 'Confirmed'
      ).length;
      const updatedWaitlistCount = db.registrations.filter(
        (r) => r.tournamentId === tournament.id && r.status === 'Waitlisted'
      ).length;

      const responsePayload = {
        registration,
        payment: paymentRecord,
        tournamentCounts: {
          confirmedCount: updatedConfirmedCount,
          waitlistCount: updatedWaitlistCount,
        },
        user: sanitizeUser(user),
      };
      saveIdempotentResponse(db, {
        key: idemKey,
        userId: user.id,
        endpoint: endpointKey,
        statusCode: 201,
        body: responsePayload as unknown as Record<string, unknown>,
      });
      saveDb(db);
      res.status(201).json(responsePayload);
    });
  });

  router.post('/registrations/:id/resubmit-payment', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    if (reg.userId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Not authorized to update payment for this registration.' });
      return;
    }
    if (!reg.resubmissionAllowed || reg.status === 'Cancelled') {
      res.status(400).json({ error: 'Payment re-submission is not enabled for this registration.' });
      return;
    }
    if (db.payment_settings?.upiPaymentEnabled === false) {
      res.status(403).json({ error: 'UPI payments are temporarily paused by Admin.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === reg.tournamentId);
    const amount = reg.entryFee ?? (tournament?.entryType === 'Paid' ? tournament.entryFee : 0);
    const { manualUtr, proofData } = req.body as { manualUtr?: string; proofData?: string };
    const cleanUtr = String(manualUtr || '').trim();
    if (cleanUtr.length < 6 || cleanUtr.length > 40) {
      res.status(400).json({ error: 'Enter a valid 6–40 character UPI UTR / Transaction Reference ID.' });
      return;
    }
    const proofCheck = sanitizeProofImage(proofData);
    if (!proofCheck.ok) {
      res.status(400).json({ error: proofCheck.error });
      return;
    }
    if (db.payments.some((p) => p.transactionRef.toLowerCase() === cleanUtr.toLowerCase())) {
      res.status(409).json({ error: 'This UTR reference has already been submitted.' });
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const newDeadlineIso = new Date(nowMs + 24 * 3600_000).toISOString();
    const newPaymentId = generateId('pay');
    const newPayment = {
      id: newPaymentId,
      userId: reg.userId,
      userIgn: req.currentUser!.ign,
      squadName: reg.teamName,
      type: 'Entry Fee' as const,
      amount,
      tournamentId: reg.tournamentId,
      tournamentTitle: tournament?.title || 'Tournament',
      transactionRef: cleanUtr,
      gatewayMethod: 'UPI' as const,
      status: 'Pending' as const,
      adminNote: `Re-submitted UPI UTR for ${reg.teamName}`,
      proofData: proofCheck.value,
      verificationHistory: [
        {
          timestamp: nowIso,
          status: 'Pending',
          actor: req.currentUser!.ign,
          note: proofCheck.value ? 'Re-submitted UTR + proof screenshot' : 'Re-submitted UTR reference',
        },
      ],
      resubmissionAllowed: false,
      resubmittedFromPaymentId: reg.paymentId || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.payments.unshift(newPayment);
    reg.paymentId = newPaymentId;
    reg.transactionRef = cleanUtr;
    reg.paymentStatus = 'Pending';
    reg.status = 'Pending Payment';
    reg.resubmissionAllowed = false;
    reg.verificationStartedAt = nowIso;
    reg.verificationDeadlineAt = newDeadlineIso;
    reg.verificationExpiredAt = null;
    reg.verificationTimerStatus = 'ACTIVE';
    reg.verificationStatusReason = '24-hour SLA reset after UTR payment re-submission.';
    if (!Array.isArray(reg.verificationHistory)) reg.verificationHistory = [];
    reg.verificationHistory.unshift({
      timestamp: nowIso,
      status: 'EXTENDED',
      actor: req.currentUser!.ign,
      note: 'UTR payment re-submitted; 24h SLA window restarted',
      deadlineAt: newDeadlineIso,
    });

    db.notifications.unshift({
      id: generateId('not'),
      userId: reg.userId,
      title: `UTR Re-submitted — ${reg.teamName}`,
      message: `New UTR ${cleanUtr} received and sent for Admin UPI verification.`,
      type: 'payment',
      readBy: [],
      createdAt: nowIso,
    });
    saveDb(db);
    res.status(201).json({ registration: reg, payment: newPayment });
  });

  // ---------------- BLIND AUTO MATCHMAKING (ANTI-RIGGING) ----------------
  router.post('/tournaments/:id/auto-pairings', requirePlayerOrAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const user = req.currentUser!;
    const isAdminUser = user.role === 'admin';
    if (isAdminUser && req.currentAdmin && !hasAdminSection(req.currentAdmin, '07')) {
      res.status(403).json({ error: 'Forbidden: Your Admin account lacks permission for Section 07 (Match Management).' });
      return;
    }

    // Section 2.1 Matchmaking Restriction:
    // Matchmaking operates ONLY in Classic Squad mode. Solo, Duo, Kalahari, and unsupported modes are DISABLED.
    if (!isMatchmakingEligible(tournament)) {
      res.status(400).json({
        error:
          'Matchmaking is only enabled for Classic Squad mode tournaments on supported maps. Solo, Duo, Kalahari, and unsupported large-map modes cannot enter matchmaking.',
      });
      return;
    }
    const isRegistered = db.registrations.some(
      (r) =>
        r.tournamentId === tournament.id &&
        r.status === 'Confirmed' &&
        (r.userId === user.id || r.roster.some((m) => m.userId === user.id))
    );
    if (!isAdminUser && !isRegistered) {
      res.status(403).json({ error: 'Only confirmed participants or Admin can trigger the blind draw.' });
      return;
    }

    const confirmedCount = db.registrations.filter(
      (r) => r.tournamentId === tournament.id && r.status === 'Confirmed'
    ).length;
    if (confirmedCount < 2) {
      res.status(400).json({ error: 'At least 2 confirmed teams are needed to generate blind pairings.' });
      return;
    }

    // Strict Blind Matchmaking: ignores any manual team input in req.body; uses server crypto.randomInt
    const pairings = generateBlindPairings(db, tournament.id);
    if (isAdminUser) {
      addAuditLog(
        db,
        user,
        'BLIND_AUTO_PAIRING',
        'tournament',
        tournament.id,
        `Triggered unbiased cryptographic random pairing (${pairings[0]?.shuffleDigest || 'rng'}) for ${tournament.title}`
      );
    }
    saveDb(db);
    res.json({
      pairings: db.match_pairings.filter((p) => p.tournamentId === tournament.id),
      digest: pairings[0]?.shuffleDigest || null,
    });
  });

  router.post('/registrations/:id/cancel', enforceArenaAvailability, requireAuth, async (req: AuthedRequest, res: Response) => {
    const initialDb = getDb();
    const initialReg = initialDb.registrations.find((r) => r.id === req.params.id);
    if (!initialReg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }

    await withTournamentLock(initialReg.tournamentId, async () => {
      const db = getDb();
      const reg = db.registrations.find((r) => r.id === req.params.id);
      if (!reg) {
        res.status(404).json({ error: 'Registration not found.' });
        return;
      }
      if (reg.userId !== req.currentUser!.id && req.currentUser!.role !== 'admin') {
        res.status(403).json({ error: 'Not authorized to cancel this registration.' });
        return;
      }
      if (reg.status === 'Cancelled') {
        res.status(400).json({ error: 'Registration is already cancelled.' });
        return;
      }
      const tournament = db.tournaments.find((t) => t.id === reg.tournamentId);
      if (tournament && (tournament.status === 'Live' || tournament.status === 'Completed')) {
        res.status(400).json({ error: 'Cannot withdraw once the tournament is Live or Completed.' });
        return;
      }

      reg.status = 'Cancelled';
      reg.slotNumber = null;
      reg.teamApproved = false;

      let createdRefund: ReturnType<typeof createRefundRequest> | null = null;
      const nowIso = new Date().toISOString();

      if (reg.paymentId) {
        const payment = db.payments.find((p) => p.id === reg.paymentId);
        if (payment && payment.gatewayMethod === 'Wallet' && payment.status === 'Pending' && payment.amount > 0) {
          releaseReservedEntryFee(db, {
            userId: reg.userId,
            tournamentId: reg.tournamentId,
            tournamentTitle: tournament?.title || payment.tournamentTitle || 'Tournament',
            registrationId: reg.id,
            paymentId: payment.id,
            amount: payment.amount,
            actor: req.currentUser!.ign,
            reason: 'Player cancelled pending Wallet registration',
          });
          payment.status = 'Refunded';
          payment.adminNote = `Cancelled before approval; reserved ₹${payment.amount} released back to Available Balance`;
          payment.updatedAt = nowIso;
          reg.paymentStatus = 'Refunded';
          db.notifications.unshift({
            id: generateId('not'),
            userId: reg.userId,
            title: `Wallet Reservation Released — ₹${payment.amount}`,
            message: `Your slot for "${tournament?.title || 'tournament'}" was cancelled and ₹${payment.amount} reserved entry fee was returned to your Available Balance.`,
            type: 'payment',
            readBy: [],
            createdAt: nowIso,
          });
        } else if (payment && payment.status === 'Verified' && payment.amount > 0) {
          const owner = db.users.find((u) => u.id === reg.userId);
          createdRefund = createRefundRequest(db, {
            userId: reg.userId,
            userIgn: owner?.ign || reg.captainName || req.currentUser!.ign,
            registrationId: reg.id,
            tournamentId: reg.tournamentId,
            tournamentTitle: tournament?.title || payment.tournamentTitle || 'Tournament',
            paymentId: payment.id,
            amount: payment.amount,
            reason: String((req.body as { reason?: string } | undefined)?.reason || '').trim() || 'Player withdrew verified Paid registration before match start',
          });
          payment.adminNote = `Cancelled before start; refund request ${createdRefund.id} queued for Admin approval`;
          payment.updatedAt = nowIso;

          db.notifications.unshift({
            id: generateId('not'),
            userId: reg.userId,
            title: `Refund Request Queued — ₹${payment.amount}`,
            message: `Your slot for "${tournament?.title || 'tournament'}" was released. Your refund request (${createdRefund.id}) for ₹${payment.amount} is queued for Admin Section 09 review.`,
            type: 'payment',
            readBy: [],
            createdAt: nowIso,
          });
        }
      }

      promoteWaitlistIfSpace(db, reg.tournamentId);
      saveDb(db);
      res.json({
        message: createdRefund
          ? 'Registration cancelled, slot released, and Refund Request submitted for Admin approval.'
          : 'Registration cancelled and waitlist updated.',
        registration: reg,
        refundRequest: createdRefund,
      });
    });
  });

  // ---------------- PLAYER REPLACEMENT REQUESTS ----------------
  router.post(
    '/registrations/:id/replacement-requests',
    playerWriteLimiter,
    enforceArenaAvailability,
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const user = req.currentUser!;
      const reg = db.registrations.find((r) => r.id === req.params.id);
      if (!reg) {
        res.status(404).json({ error: 'Registration not found.' });
        return;
      }
      if (reg.userId !== user.id) {
        res.status(403).json({ error: 'Only the registering team captain can request a player replacement.' });
        return;
      }
      if (reg.status === 'Cancelled') {
        res.status(400).json({ error: 'Cancelled registrations cannot request replacements.' });
        return;
      }
      const tournament = db.tournaments.find((t) => t.id === reg.tournamentId);
      if (!tournament || tournament.status === 'Completed' || tournament.status === 'Cancelled') {
        res.status(400).json({ error: 'Replacements are closed once a tournament is Completed or Cancelled.' });
        return;
      }

      const { outFfUid, inPlayerName, inIgn, inFfUid, inRank, inLevel, reason } = req.body as {
        outFfUid?: string;
        inPlayerName?: string;
        inIgn?: string;
        inFfUid?: string;
        inRank?: string;
        inLevel?: number;
        reason?: string;
      };

      const cleanOutUid = String(outFfUid || '').trim();
      const targetMember = reg.roster.find((m) => m.ffUid === cleanOutUid);
      if (!targetMember) {
        res.status(404).json({ error: 'Outgoing player UID not found in this registration roster.' });
        return;
      }

      const cleanInName = String(inPlayerName || '').trim();
      const cleanInIgn = String(inIgn || '').trim();
      const cleanInUid = String(inFfUid || '').trim();
      const cleanInRank = String(inRank || 'Heroic').trim();
      const cleanInLevel = Number(inLevel ?? 50);
      const cleanReason = String(reason || '').trim();

      if (cleanInName.length < 2 || cleanInName.length > 48) {
        res.status(400).json({ error: 'Replacement player Full Name (2–48 chars) is required.' });
        return;
      }
      if (cleanInIgn.length < 2 || cleanInIgn.length > 24) {
        res.status(400).json({ error: 'Replacement player IGN (2–24 chars) is required.' });
        return;
      }
      if (!/^\d{8,12}$/.test(cleanInUid)) {
        res.status(400).json({ error: 'Replacement Free Fire UID must be 8 to 12 numeric digits.' });
        return;
      }
      if (!Number.isInteger(cleanInLevel) || cleanInLevel < 1 || cleanInLevel > 100) {
        res.status(400).json({ error: 'Replacement player level must be between 1 and 100.' });
        return;
      }
      if (cleanReason.length < 5 || cleanReason.length > 300) {
        res.status(400).json({ error: 'Provide a replacement reason (5–300 characters).' });
        return;
      }

      const dupInTournament = db.registrations.find(
        (r) =>
          r.tournamentId === reg.tournamentId &&
          r.status !== 'Cancelled' &&
          r.roster.some((m) => m.ffUid === cleanInUid)
      );
      if (dupInTournament) {
        res.status(409).json({
          error: `Replacement FF UID ${cleanInUid} is already registered under "${dupInTournament.teamName}".`,
        });
        return;
      }

      if (!Array.isArray(db.replacement_requests)) db.replacement_requests = [];
      if (
        db.replacement_requests.some(
          (rr) => rr.registrationId === reg.id && rr.outFfUid === cleanOutUid && rr.status === 'Pending'
        )
      ) {
        res.status(409).json({ error: 'A pending replacement request already exists for this player.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const replacementRequest: ReplacementRequest = {
        id: generateId('rep'),
        registrationId: reg.id,
        tournamentId: tournament.id,
        tournamentTitle: tournament.title,
        teamName: reg.teamName,
        userId: user.id,
        slotNumber: reg.slotNumber,
        outFfUid: cleanOutUid,
        outIgn: targetMember.ign,
        inPlayerName: cleanInName,
        inIgn: cleanInIgn,
        inFfUid: cleanInUid,
        inRank: cleanInRank,
        inLevel: cleanInLevel,
        reason: cleanReason,
        status: 'Pending',
        adminNote: null,
        reviewedBy: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.replacement_requests.unshift(replacementRequest);
      db.notifications.unshift({
        id: generateId('not'),
        userId: user.id,
        title: `Replacement Requested — ${reg.teamName}`,
        message: `Submitted request to replace ${targetMember.ign} (${cleanOutUid}) with ${cleanInIgn} (${cleanInUid}). Awaiting Admin review.`,
        type: 'info',
        readBy: [],
        createdAt: nowIso,
      });
      saveDb(db);
      res.status(201).json({ replacementRequest });
    }
  );

  router.post(
    '/replacement-requests/:id/cancel',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const list = db.replacement_requests || [];
      const item = list.find((r) => r.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Replacement request not found.' });
        return;
      }
      if (item.userId !== req.currentUser!.id) {
        res.status(403).json({ error: 'Not authorized to cancel this request.' });
        return;
      }
      if (item.status !== 'Pending') {
        res.status(400).json({ error: `Cannot cancel a request that is already ${item.status}.` });
        return;
      }
      item.status = 'Cancelled';
      item.updatedAt = new Date().toISOString();
      saveDb(db);
      res.json({ replacementRequest: item });
    }
  );

  // ---------------- LIVE MATCH DETAILS, CREDENTIALS & RESULTS ----------------
  router.get('/matches/:matchId/details', async (req: Request, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId && !m.isDeleted);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === match.tournamentId && !t.isDeleted);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    const adminCheck = await resolveVerifiedAdmin(req);
    if (tournament.published === false && !adminCheck) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const currentUser = await resolveAuthUser(req);
    const activeRegs = db.registrations
      .filter((r) => !r.isDeleted && r.tournamentId === tournament.id && r.status !== 'Cancelled' && r.status !== 'Rejected')
      .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));

    const participatingTeams = activeRegs.map((r) => ({
      registrationId: r.id,
      teamName: r.teamName,
      slotNumber: r.slotNumber,
      status: r.status,
    }));

    const pairings = db.match_pairings.filter((p) => p.tournamentId === tournament.id);
    const normalizedRules = getNormalizedTournamentRules(tournament);
    const matchResults = db.results.filter((r) => !r.isDeleted && r.matchId === match.id);
    const playerResult = currentUser
      ? matchResults.find((r) => r.userId === currentUser.id) || null
      : null;

    const userRegsInTour = currentUser
      ? db.registrations.filter(
          (r) =>
            !r.isDeleted &&
            r.tournamentId === tournament.id &&
            (r.userId === currentUser.id || r.roster.some((m) => m.userId === currentUser.id))
        )
      : [];
    const eligibleReg = userRegsInTour.find((r) => isEligibleForRoomAccess(tournament, r).eligible);
    const fallbackReg = userRegsInTour[userRegsInTour.length - 1];

    let unlocked = false;
    let reason = 'Sign in with a verified tournament booking to unlock Room ID & Password.';
    let roomId: string | null = null;
    let roomPassword: string | null = null;

    if (adminCheck && hasAdminSection(adminCheck.admin, '05')) {
      unlocked = Boolean(match.roomId && match.roomPassword);
      reason = unlocked ? 'Authorized Room Security Admin access' : 'Admin has not configured Room ID & Password yet.';
      roomId = match.roomId || null;
      roomPassword = match.roomPassword || null;
    } else if (currentUser) {
      const elig = isEligibleForRoomAccess(tournament, eligibleReg || fallbackReg);
      if (!elig.eligible) {
        reason = elig.reason;
      } else {
        const rel = isRoomReleasedToPlayer(tournament, match);
        if (!rel.released) {
          reason = rel.reason;
        } else {
          unlocked = true;
          reason = 'Unlocked for Confirmed & Approved Slot Holder';
          roomId = match.roomId;
          roomPassword = match.roomPassword;
        }
      }
    }

    res.json({
      match: {
        id: match.id,
        tournamentId: match.tournamentId,
        matchNumber: match.matchNumber,
        title: match.title,
        map: match.map,
        matchType: match.matchType || tournament.gameMode || 'Battle Royale',
        scheduledAt: match.scheduledAt,
        roomPublishAt: match.roomPublishAt || tournament.roomPublishAt || null,
        status: match.status,
        announcement: match.announcement,
        updatedAt: match.updatedAt,
        hasCredentialsSet: ROOM_PUBLISHED_STATUSES.has(match.status) && Boolean(match.roomId && match.roomPassword),
      },
      tournament: sanitizeTournamentForPublic(tournament),
      participatingTeams,
      pairings,
      rules: normalizedRules.rulesPublished ? blocksToPlainRules(normalizedRules.ruleBlocks) : tournament.rules,
      rulesRichText: normalizedRules.rulesPublished ? normalizedRules.rulesRichText : '',
      resultStatus: {
        verifiedCount: matchResults.filter((r) => r.status === 'Verified').length,
        pendingCount: matchResults.filter((r) => r.status === 'Pending').length,
        playerResult,
      },
      roomAccess: {
        unlocked,
        reason,
        roomId,
        roomPassword,
        slotNumber: eligibleReg?.slotNumber ?? fallbackReg?.slotNumber ?? null,
        registrationStatus: (eligibleReg || fallbackReg)?.status ?? null,
        teamName: (eligibleReg || fallbackReg)?.teamName ?? null,
      },
      joinInstructions: [
        'Join the Free Fire Custom Room at least 10 minutes before the scheduled start time.',
        'Sit strictly in your assigned Slot Number and match your exact registered Free Fire UID.',
        'Do not share Room ID or Password outside your confirmed squad — unauthorized sharing leads to disqualification.',
        'Capture your end-of-match scoreboard screenshot and submit placement & kills promptly.',
      ],
    });
  });

  router.get('/tournaments/:id/credentials', requirePlayerOrAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id && !t.isDeleted);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const user = req.currentUser!;
    const isAdminUser = user.role === 'admin';
    if (isAdminUser && !hasAdminSection(req.currentAdmin, '05')) {
      res.status(403).json({ error: 'Forbidden: Section 05 (Room ID & Password Security) permission required.' });
      return;
    }

    const userRegsInTour = db.registrations.filter(
      (r) =>
        !r.isDeleted &&
        r.tournamentId === tournament.id &&
        (r.userId === user.id || r.roster.some((m) => m.userId === user.id))
    );
    const eligibleReg = userRegsInTour.find(
      (r) => evaluateTournamentRoomEligibility(tournament as any, r as any).eligible
    );
    const fallbackReg = userRegsInTour[userRegsInTour.length - 1];

    if (!isAdminUser && !eligibleReg) {
      const check = evaluateTournamentRoomEligibility(tournament as any, fallbackReg as any);
      res.status(403).json({ error: check.reason });
      return;
    }

    const credsPresent = Boolean(tournament.roomId && tournament.roomPassword);
    if (!isAdminUser) {
      const release = evaluateTournamentRoomRelease(tournament as any, credsPresent);
      if (!release.released) {
        res.status(release.statusCode || 403).json({ error: release.reason });
        return;
      }
    } else if (!credsPresent) {
      res.status(404).json({ error: 'Admin has not set Room ID & Password for this tournament yet.' });
      return;
    }

    addAuditLog(
      db,
      user,
      'TOURNAMENT_CREDENTIAL_ACCESS',
      'tournament',
      tournament.id,
      `${isAdminUser ? 'Admin' : `Slot #${eligibleReg?.slotNumber ?? '-'}`} accessed room credentials for ${tournament.title}`
    );
    saveDb(db);

    res.json({
      tournamentId: tournament.id,
      roomId: tournament.roomId,
      roomPassword: tournament.roomPassword,
      roomPublishAt: tournament.roomPublishAt || null,
      roomStatus: computeEffectiveRoomStatus(tournament.roomStatus, tournament.roomPublishAt, credsPresent),
      slotNumber: eligibleReg?.slotNumber ?? null,
      teamName: eligibleReg?.teamName ?? 'ADMIN',
    });
  });

  router.get('/matches/:matchId/credentials', requirePlayerOrAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === match.tournamentId);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const user = req.currentUser!;
    const isAdminUser = user.role === 'admin';
    const userRegsInTour = db.registrations.filter(
      (r) =>
        r.tournamentId === tournament.id &&
        (r.userId === user.id || r.roster.some((m) => m.userId === user.id))
    );
    const eligibleReg = userRegsInTour.find(
      (r) => isEligibleForRoomAccess(tournament, r).eligible
    );
    const fallbackReg = userRegsInTour[userRegsInTour.length - 1];

    if (!isAdminUser && !eligibleReg) {
      const check = isEligibleForRoomAccess(tournament, fallbackReg);
      res.status(403).json({ error: check.reason });
      return;
    }

    if (tournament.status === 'Cancelled' || match.status === 'Cancelled') {
      res.status(400).json({ error: 'This tournament or match has been cancelled by Admin.' });
      return;
    }

    if (!isAdminUser) {
      const release = isRoomReleasedToPlayer(tournament, match);
      if (!release.released) {
        res.status(release.statusCode || 403).json({ error: release.reason });
        return;
      }
    } else if (!match.roomId || !match.roomPassword) {
      res.status(404).json({ error: 'Admin has not set Room ID & Password for this match yet.' });
      return;
    }

    addAuditLog(
      db,
      user,
      'MATCH_CREDENTIAL_ACCESS',
      'tournament_match',
      match.id,
      `${isAdminUser ? 'Admin' : `Slot #${eligibleReg?.slotNumber ?? '-'}`} accessed room credentials for ${match.title}`
    );
    saveDb(db);

    res.json({
      matchId: match.id,
      roomId: match.roomId,
      roomPassword: match.roomPassword,
      slotNumber: eligibleReg?.slotNumber ?? null,
      teamName: eligibleReg?.teamName ?? 'ADMIN',
      status: match.status,
      announcement: match.announcement,
    });
  });

  router.post('/matches/:matchId/results', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId && !m.isDeleted);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === match.tournamentId && !t.isDeleted);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    if (match.isArchived || match.resultsPublished) {
      res.status(409).json({ error: 'Results for this match have already been finalized and archived.' });
      return;
    }

    const user = req.currentUser!;
    const reg = db.registrations.find(
      (r) =>
        !r.isDeleted &&
        r.tournamentId === tournament.id &&
        r.status === 'Confirmed' &&
        (r.userId === user.id || r.roster.some((m) => m.userId === user.id))
    );
    if (!reg) {
      res.status(403).json({ error: 'Only confirmed participants in this tournament can submit results.' });
      return;
    }

    const { placement, kills, screenshotData } = req.body as {
      placement?: number;
      kills?: number;
      screenshotData?: string;
    };
    const placeNum = Number(placement);
    const killsNum = Number(kills);
    if (!Number.isInteger(placeNum) || placeNum < 1 || placeNum > 50) {
      res.status(400).json({ error: 'Placement must be between 1 and 50.' });
      return;
    }
    if (!Number.isInteger(killsNum) || killsNum < 0 || killsNum > 48) {
      res.status(400).json({ error: 'Kills must be a valid integer between 0 and 48.' });
      return;
    }
    if (screenshotData && screenshotData.length > 2_500_000) {
      res.status(400).json({ error: 'Screenshot payload too large (max ~1.8MB).' });
      return;
    }

    const deterministicId = buildDeterministicResultId(match.id, reg.id);
    const existing = db.results.find(
      (r) =>
        !r.isDeleted &&
        r.matchId === match.id &&
        (r.registrationId === reg.id || r.id === deterministicId)
    );
    if (existing && existing.status === 'Verified') {
      res.status(409).json({ error: 'Match result is already verified by Admin.' });
      return;
    }

    const kp = killsNum * tournament.killPointValue;
    const pp = tournament.positionPoints[String(placeNum)] ?? 0;

    if (existing) {
      existing.placement = placeNum;
      existing.kills = killsNum;
      existing.killPoints = kp;
      existing.positionPoints = pp;
      existing.totalPoints = kp + pp;
      existing.screenshotData = screenshotData || existing.screenshotData;
      existing.status = 'Pending';
      existing.rejectionReason = null;
      existing.rejectedAt = null;
      existing.rejectedBy = null;
      existing.submittedAt = new Date().toISOString();
      saveDb(db);
      res.json({ result: existing });
      return;
    }

    // Clear any stale soft-deleted record with same deterministic ID before creating
    db.results = db.results.filter((r) => !(r.isDeleted && r.id === deterministicId));

    const newResult: MatchResult = {
      id: deterministicId,
      tournamentId: tournament.id,
      matchId: match.id,
      registrationId: reg.id,
      userId: reg.userId,
      teamName: reg.teamName,
      ign: user.ign,
      slotNumber: reg.slotNumber || 0,
      placement: placeNum,
      kills: killsNum,
      killPoints: kp,
      positionPoints: pp,
      totalPoints: kp + pp,
      screenshotData: screenshotData || null,
      status: 'Pending',
      verifiedBy: null,
      rejectionReason: null,
      submittedAt: new Date().toISOString(),
      verifiedAt: null,
    };

    db.results.unshift(newResult);
    saveDb(db);
    res.status(201).json({ result: newResult });
  });

  // ---------------- DISPUTES & FAIR PLAY REPORTS ----------------
  router.post('/disputes', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { tournamentId, matchId, type, reportedPlayerIgn, reason, evidenceData } = req.body as {
      tournamentId?: string;
      matchId?: string;
      type?: 'Score Dispute' | 'Fair Play / Cheat Report' | 'Room Issue';
      reportedPlayerIgn?: string;
      reason?: string;
      evidenceData?: string;
    };

    if (!tournamentId || !reason || reason.trim().length < 10) {
      res.status(400).json({ error: 'Tournament ID and a detailed reason (min 10 chars) are required.' });
      return;
    }

    const dispute = {
      id: generateId('dsp'),
      tournamentId,
      matchId: matchId || 'general',
      resultId: null,
      reportedByUserId: req.currentUser!.id,
      reportedByIgn: req.currentUser!.ign,
      reportedPlayerIgn: reportedPlayerIgn?.trim() || null,
      type: type || 'Score Dispute',
      reason: reason.trim().slice(0, 800),
      evidenceData: evidenceData && evidenceData.length <= 2_500_000 ? evidenceData : null,
      status: 'Open' as const,
      resolutionNote: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.disputes.unshift(dispute);
    saveDb(db);
    res.status(201).json({ dispute });
  });

  // ---------------- TEAMS & SQUAD MANAGEMENT ----------------
  router.post('/teams', enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = req.currentUser!;
    const { name, tag, mode } = req.body as {
      name?: string;
      tag?: string;
      mode?: 'Duo' | 'Squad';
    };

    if (!name || name.trim().length < 3 || !tag || tag.trim().length < 2) {
      res.status(400).json({ error: 'Team name (min 3 chars) and tag (2–5 chars) are required.' });
      return;
    }

    const team = {
      id: generateId('team'),
      name: name.trim().slice(0, 28),
      tag: tag.trim().toUpperCase().slice(0, 5),
      inviteCode: `BYH-T-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      captainId: user.id,
      mode: mode === 'Duo' ? ('Duo' as const) : ('Squad' as const),
      members: [
        {
          userId: user.id,
          booyahId: user.booyahId,
          ign: user.ign,
          ffUid: user.ffUid,
          role: 'Captain' as const,
        },
      ],
      createdAt: new Date().toISOString(),
    };

    db.teams.unshift(team);
    saveDb(db);
    res.status(201).json({ team });
  });

  router.post('/teams/join', enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = req.currentUser!;
    const { inviteCode, teamId } = req.body as { inviteCode?: string; teamId?: string };
    const cleanCode = String(inviteCode || '').trim().toUpperCase();
    const cleanId = String(teamId || '').trim();
    if (!cleanCode && !cleanId) {
      res.status(400).json({ error: 'Enter a valid Team Invite Code (e.g. BYH-T-...) or Team ID.' });
      return;
    }

    const team = db.teams.find(
      (t) =>
        (cleanCode && (t.inviteCode || '').toUpperCase() === cleanCode) ||
        (cleanId && t.id === cleanId)
    );
    if (!team) {
      res.status(404).json({ error: 'No team found with that Invite Code or Team ID.' });
      return;
    }
    if (team.members.some((m) => m.userId === user.id || m.ffUid === user.ffUid)) {
      res.status(409).json({ error: 'You are already a member of this team.' });
      return;
    }
    const maxMembers = team.mode === 'Duo' ? 2 : 5;
    if (team.members.length >= maxMembers) {
      res.status(400).json({ error: `Team "${team.name}" is already at full capacity (${maxMembers}/${maxMembers}).` });
      return;
    }

    team.members.push({
      userId: user.id,
      booyahId: user.booyahId,
      ign: user.ign,
      ffUid: user.ffUid,
      role: 'Player',
    });
    db.notifications.unshift({
      id: generateId('not'),
      userId: team.captainId,
      title: `New Member Joined — [${team.tag}] ${team.name}`,
      message: `${user.ign} (UID ${user.ffUid}) joined your ${team.mode} team using invite code.`,
      type: 'info',
      readBy: [],
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ team });
  });

  router.post('/teams/:id/members', enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const team = db.teams.find((t) => t.id === req.params.id);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    if (team.captainId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Only the team captain can add roster members.' });
      return;
    }
    const maxMembers = team.mode === 'Duo' ? 2 : 5;
    if (team.members.length >= maxMembers) {
      res.status(400).json({ error: `Max ${maxMembers} players allowed for this ${team.mode} roster.` });
      return;
    }

    const { identifier } = req.body as { identifier?: string };
    if (!identifier?.trim()) {
      res.status(400).json({ error: 'Enter a player Booyah ID (BYH-...) or Free Fire UID.' });
      return;
    }

    const q = identifier.trim().toUpperCase();
    const target = db.users.find(
      (u) => u.booyahId.toUpperCase() === q || u.ffUid === identifier.trim()
    );
    if (!target) {
      res.status(404).json({ error: 'No registered player found with that Booyah ID or FF UID.' });
      return;
    }
    if (team.members.some((m) => m.userId === target.id)) {
      res.status(409).json({ error: 'Player is already in this squad.' });
      return;
    }

    team.members.push({
      userId: target.id,
      booyahId: target.booyahId,
      ign: target.ign,
      ffUid: target.ffUid,
      role: 'Player',
    });
    saveDb(db);
    res.json({ team });
  });

  router.delete('/teams/:id/members/:userId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const team = db.teams.find((t) => t.id === req.params.id);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    if (team.captainId !== req.currentUser!.id && req.params.userId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Not authorized to remove this member.' });
      return;
    }
    if (req.params.userId === team.captainId) {
      res.status(400).json({ error: 'Captain cannot be removed from their own squad.' });
      return;
    }
    team.members = team.members.filter((m) => m.userId !== req.params.userId);
    saveDb(db);
    res.json({ team });
  });

  router.delete('/teams/:id', enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const teamId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!teamId) {
      res.status(400).json({ error: 'Invalid squad ID.' });
      return;
    }
    const db = getDb();
    const teamIndex = db.teams.findIndex((t) => t.id === teamId);
    if (teamIndex === -1) {
      res.status(404).json({ error: 'Squad not found.' });
      return;
    }
    const team = db.teams[teamIndex];
    if (team.captainId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Only the player who created this squad can delete it.' });
      return;
    }

    db.teams.splice(teamIndex, 1);
    saveDb(db);
    res.json({
      deleted: true,
      deletedTeamId: team.id,
      deletedTeamName: team.name,
    });
  });

  // ---------------- WALLET & PAYMENTS ----------------
  router.get('/wallet/ledger', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const uid = req.currentUser!.id;
    const user = db.users.find((u) => u.id === uid)!;
    const { identity, wallet } = ensurePlayerIdentityAndWallet(db, user);
    res.json({
      walletBalance: Number(user.walletBalance || 0),
      walletAccount: wallet,
      playerIdentity: identity,
      walletReconciliation: computeUserWalletReconciliation(db, uid),
      walletTransactions: (db.wallet_transactions || []).filter((tx) => tx.userId === uid),
      winningAllocations: (db.match_winning_allocations || []).filter((a) => a.userId === uid),
      financialDisputes: (db.financial_disputes || []).filter((d) => d.userId === uid),
      refundRequests: (db.refund_requests || []).filter((r) => r.userId === uid),
      withdrawalRequests: (db.withdrawal_requests || []).filter((w) => w.userId === uid).map(maskWithdrawalForPlayer),
    });
  });

  router.get('/wallet/overview', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const uid = req.currentUser!.id;
    const user = db.users.find((u) => u.id === uid)!;
    const { identity, wallet } = ensurePlayerIdentityAndWallet(db, user);
    res.json({
      playerIdentity: identity,
      walletAccount: wallet,
      walletReconciliation: computeUserWalletReconciliation(db, uid),
      walletTransactions: (db.wallet_transactions || []).filter((tx) => tx.userId === uid),
      winningAllocations: (db.match_winning_allocations || []).filter((a) => a.userId === uid),
      withdrawalRequests: (db.withdrawal_requests || []).filter((w) => w.userId === uid).map(maskWithdrawalForPlayer),
      refundRequests: (db.refund_requests || []).filter((r) => r.userId === uid),
      financialDisputes: (db.financial_disputes || []).filter((d) => d.userId === uid),
    });
  });

  router.post('/wallet/withdraw', playerWriteLimiter, enforceArenaAvailability, requireAuth, async (req: AuthedRequest, res: Response) => {
    await withWalletLock(req.currentUser!.id, async () => {
      const db = getDb();
      const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : null;
      const endpointKey = 'POST:/wallet/withdraw';
      const replay = getIdempotentResponse(db, req.currentUser!.id, endpointKey, idemKey);
      if (replay) {
        res.status(replay.statusCode).json(replay.body);
        return;
      }

      const { amount, method, upiId, bankDetails, linkedAllocationIds } = (req.body || {}) as {
        amount?: number;
        method?: 'UPI' | 'Bank';
        upiId?: string;
        bankDetails?: {
          accountHolderName: string;
          accountNumber: string;
          ifscCode: string;
          bankName: string;
        } | null;
        linkedAllocationIds?: string[];
      };

      const result = requestWithdrawal(db, {
        userId: req.currentUser!.id,
        amount: Number(amount),
        method,
        upiId: String(upiId || ''),
        bankDetails,
        linkedAllocationIds,
      });
      if (!result.ok) {
        res.status(result.status || 400).json({ error: result.error });
        return;
      }
      const updatedUser = db.users.find((u) => u.id === req.currentUser!.id)!;
      const { wallet } = ensurePlayerIdentityAndWallet(db, updatedUser);
      db.notifications.unshift({
        id: generateId('not'),
        userId: updatedUser.id,
        title: `Withdrawal Request Submitted — ₹${result.withdrawal.amount}`,
        message: `₹${result.withdrawal.amount} reserved for ${result.withdrawal.method || 'UPI'} payout (${result.withdrawal.maskedDestination || result.withdrawal.upiId}). Awaiting Admin payout processing.`,
        type: 'payment',
        readBy: [],
        createdAt: new Date().toISOString(),
      });

      const payload = {
        withdrawal: maskWithdrawalForPlayer(result.withdrawal),
        walletTransaction: result.walletTransaction,
        walletAccount: wallet,
        user: sanitizeUser(updatedUser),
      };
      saveIdempotentResponse(db, {
        key: idemKey,
        userId: updatedUser.id,
        endpoint: endpointKey,
        statusCode: 201,
        body: payload as unknown as Record<string, unknown>,
      });
      saveDb(db);
      res.status(201).json(payload);
    });
  });

  router.post('/wallet/disputes', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.currentUser!.id)!;
    const { wallet } = ensurePlayerIdentityAndWallet(db, user);
    const { category, referenceId, matchId, withdrawalId, amount, reason } = (req.body || {}) as {
      category?: 'Wallet Credit Dispute' | 'Withdrawal Dispute' | 'Prize Winning Dispute' | 'Entry Fee Dispute';
      referenceId?: string;
      matchId?: string | null;
      withdrawalId?: string | null;
      amount?: number;
      reason?: string;
    };
    const validCategories = ['Wallet Credit Dispute', 'Withdrawal Dispute', 'Prize Winning Dispute', 'Entry Fee Dispute'];
    if (!category || !validCategories.includes(category)) {
      res.status(400).json({ error: 'Valid financial dispute category is required.' });
      return;
    }
    const cleanReason = String(reason || '').trim();
    if (cleanReason.length < 10) {
      res.status(400).json({ error: 'Please explain the dispute in at least 10 characters.' });
      return;
    }
    if (!Array.isArray(db.financial_disputes)) db.financial_disputes = [];
    const nowIso = new Date().toISOString();
    const dispute = {
      id: generateId('fdisp'),
      userId: user.id,
      booyahId: user.booyahId,
      walletId: wallet.walletId,
      playerIgn: user.ign,
      category,
      referenceId: String(referenceId || withdrawalId || matchId || 'GENERAL').trim().slice(0, 80),
      matchId: matchId || null,
      withdrawalId: withdrawalId || null,
      amount: Math.max(0, Number(amount) || 0),
      reason: cleanReason.slice(0, 600),
      evidenceData: null,
      status: 'Open' as const,
      resolutionNote: null,
      resolvedBy: null,
      resolvedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.financial_disputes.unshift(dispute);
    saveDb(db);
    res.status(201).json({ dispute });
  });

  router.post('/wallet/topup', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = req.currentUser!;
    const { amount, transactionRef, gatewayMethod, proofData } = req.body as {
      amount?: number;
      transactionRef?: string;
      gatewayMethod?: 'UPI' | 'Bank';
      proofData?: string;
    };

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt < 50 || amt > 50000) {
      res.status(400).json({ error: 'Top-up amount must be between ₹50 and ₹50,000.' });
      return;
    }
    if (!transactionRef || transactionRef.trim().length < 6) {
      res.status(400).json({ error: 'Valid UTR / Transaction reference ID is required.' });
      return;
    }
    const proofCheck = sanitizeProofImage(proofData);
    if (!proofCheck.ok) {
      res.status(400).json({ error: proofCheck.error });
      return;
    }
    if (db.payments.some((p) => p.transactionRef.toLowerCase() === transactionRef.trim().toLowerCase())) {
      res.status(409).json({ error: 'This transaction reference ID has already been submitted.' });
      return;
    }

    const nowIso = new Date().toISOString();
    // NEVER auto-approve wallet credit from frontend input! Must remain Pending until Admin verifies.
    const payment = {
      id: generateId('pay'),
      userId: user.id,
      userIgn: user.ign,
      type: 'Wallet Top-up' as const,
      amount: amt,
      tournamentId: null,
      tournamentTitle: null,
      transactionRef: transactionRef.trim(),
      gatewayMethod: gatewayMethod === 'Bank' ? ('Bank' as const) : ('UPI' as const),
      status: 'Pending' as const,
      adminNote: 'Awaiting server/admin settlement verification',
      proofData: proofCheck.value,
      verificationHistory: [
        {
          timestamp: nowIso,
          status: 'Pending',
          actor: user.ign,
          note: proofCheck.value ? 'Wallet top-up request + proof submitted' : 'Wallet top-up request submitted',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.payments.unshift(payment);
    saveDb(db);
    res.status(201).json({ payment });
  });

  router.post('/payments/:id/proof', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    if (payment.userId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Not authorized to upload proof for this payment.' });
      return;
    }
    if (payment.status !== 'Pending') {
      res.status(400).json({ error: `Cannot attach proof once payment is marked ${payment.status}.` });
      return;
    }
    const { proofData } = req.body as { proofData?: string };
    const proofCheck = sanitizeProofImage(proofData);
    if (!proofCheck.ok || !proofCheck.value) {
      res.status(400).json({
        error: proofCheck.ok ? 'Please attach a valid payment proof image.' : proofCheck.error,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    payment.proofData = proofCheck.value;
    payment.updatedAt = nowIso;
    if (!Array.isArray(payment.verificationHistory)) payment.verificationHistory = [];
    payment.verificationHistory.push({
      timestamp: nowIso,
      status: payment.status,
      actor: req.currentUser!.ign,
      note: 'Uploaded payment proof screenshot',
    });
    saveDb(db);
    res.json({ payment });
  });

  // ---------------- NOTIFICATIONS & SUPPORT TICKETS ----------------
  router.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const notif = db.notifications.find((n) => n.id === req.params.id);
    if (notif && !notif.readBy.includes(req.currentUser!.id)) {
      notif.readBy.push(req.currentUser!.id);
      saveDb(db);
    }
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const uid = req.currentUser!.id;
    let changed = false;
    for (const n of db.notifications) {
      if ((n.userId === uid || n.userId === 'ALL') && !n.readBy.includes(uid)) {
        n.readBy.push(uid);
        changed = true;
      }
    }
    if (changed) saveDb(db);
    res.json({ ok: true });
  });

  router.post('/notifications/clear', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const uid = req.currentUser!.id;
    let changed = false;
    for (const n of db.notifications) {
      if (n.userId === uid || n.userId === 'ALL') {
        if (!Array.isArray(n.dismissedBy)) n.dismissedBy = [];
        if (!n.dismissedBy.includes(uid)) {
          n.dismissedBy.push(uid);
          changed = true;
        }
      }
    }
    if (changed) saveDb(db);
    res.json({ ok: true });
  });

  router.post('/notifications/fcm-token', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const token = typeof req.body?.fcmToken === 'string' ? req.body.fcmToken.trim() : '';
    if (!token || token.length < 10) {
      res.status(400).json({ error: 'Valid FCM registration token string is required.' });
      return;
    }
    const u = db.users.find((user) => user.id === req.currentUser!.id);
    if (u) {
      u.fcmToken = token;
      u.fcmUpdatedAt = new Date().toISOString();
      saveDb(db);
    }
    res.json({ ok: true, message: 'FCM token registered successfully.' });
  });

  router.post('/notifications/push-tournament-alert', requireAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { tournamentId, alertType, customTitle, customMessage } = req.body as {
      tournamentId: string;
      alertType?: '5M_WARNING' | 'START_NOW';
      customTitle?: string;
      customMessage?: string;
    };
    const tour = db.tournaments.find((t) => t.id === tournamentId);
    if (!tour) {
      res.status(404).json({ error: 'Tournament not found' });
      return;
    }

    const confirmedRegs = db.registrations.filter((r) => r.tournamentId === tournamentId && r.status === 'Confirmed');
    const recipientUserIds = new Set(confirmedRegs.map((r) => r.userId).filter(Boolean));

    const title = customTitle || (alertType === 'START_NOW' ? `⚡ MATCH STARTING NOW: ${tour.title}` : `🔔 MATCH STARTS IN 5 MINS: ${tour.title}`);
    const message = customMessage || `Match for ${tour.title} (${tour.map} - ${tour.mode}) is beginning. Enter your match lobby room now!`;

    for (const uid of recipientUserIds) {
      db.notifications.unshift({
        id: `push_tour_${tournamentId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: uid,
        title,
        message,
        type: 'room',
        createdAt: new Date().toISOString(),
        readBy: [],
        dismissedBy: [],
      });
    }
    saveDb(db);
    res.json({ ok: true, recipientCount: recipientUserIds.size, title, message });
  });

  router.post('/tickets', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { subject, category, priority, message } = req.body as {
      subject?: string;
      category?: 'Account' | 'Tournament' | 'Payment' | 'Bug Report';
      priority?: 'low' | 'normal' | 'high' | 'urgent';
      message?: string;
    };
    if (!subject?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Subject and message are required.' });
      return;
    }
    const cleanPriority: 'low' | 'normal' | 'high' | 'urgent' =
      priority === 'low' || priority === 'high' || priority === 'urgent' ? priority : 'normal';
    const nowIso = new Date().toISOString();
    const ticket = {
      id: generateId('tkt'),
      userId: req.currentUser!.id,
      userIgn: req.currentUser!.ign,
      subject: subject.trim().slice(0, 120),
      category: category || 'Tournament',
      priority: cleanPriority,
      assignedAdmin: null,
      resolvedAt: null,
      message: message.trim().slice(0, 1000),
      status: 'Open' as const,
      adminReply: null,
      replies: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.support_tickets.unshift(ticket);
    saveDb(db);
    res.status(201).json({ ticket });
  });

  router.post('/tickets/:id/reply', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const ticket = db.support_tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (ticket.userId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Not authorized to reply to this support ticket.' });
      return;
    }
    if (ticket.status === 'Closed') {
      res.status(400).json({ error: 'This ticket is Closed. Create a new ticket if you need further help.' });
      return;
    }
    const { message } = req.body as { message?: string };
    const cleanMsg = String(message || '').trim().slice(0, 800);
    if (cleanMsg.length < 2) {
      res.status(400).json({ error: 'Reply message must be at least 2 characters.' });
      return;
    }
    const nowIso = new Date().toISOString();
    if (!Array.isArray(ticket.replies)) ticket.replies = [];
    ticket.replies.push({
      id: generateId('trep'),
      senderRole: 'player',
      senderIgn: req.currentUser!.ign,
      message: cleanMsg,
      createdAt: nowIso,
    });
    if (ticket.status === 'Resolved') ticket.status = 'Open';
    ticket.updatedAt = nowIso;
    saveDb(db);
    res.json({ ticket });
  });

  router.post('/tickets/:id/close', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const ticket = db.support_tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (ticket.userId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Not authorized to close this support ticket.' });
      return;
    }
    ticket.status = 'Closed';
    ticket.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ ticket });
  });

  // ---------------- HIGH-SECURITY ADMIN AUTHENTICATION ----------------
  router.get('/admin/auth/status', (_req: Request, res: Response) => {
    const db = getDb();
    const activeAdmins = db.admin_accounts.filter((a) => a.active);
    res.json({
      adminConfigured: activeAdmins.length > 0,
      setupSecretConfigured: Boolean(getOwnerSetupSecret()),
      ownerEmail: AUTHORIZED_OWNER_EMAIL,
      sessionTimeoutMinutes: db.admin_settings.sessionTimeoutMinutes,
      reauthWindowMinutes: db.admin_settings.reauthWindowMinutes,
      systemStatus: getPublicSystemStatus(db),
    });
  });

  router.post('/admin/auth/setup-initial', adminLoginLimiter, async (req: Request, res: Response) => {
    const db = getDb();
    if (db.admin_accounts.some((a) => a.active)) {
      res.status(409).json({
        error: 'Initial Admin account is already configured. Sign in via Admin Login or contact the Project Owner.',
      });
      return;
    }

    const { adminEmail, adminPassword, displayName, firebaseIdToken, setupSecret } = req.body as {
      adminEmail?: string;
      adminPassword?: string;
      displayName?: string;
      firebaseIdToken?: string;
      setupSecret?: string;
    };

    // Verify Project Owner identity via:
    // 1. Firebase ID token matching AUTHORIZED_OWNER_EMAIL
    // 2. Server setup key (getOwnerSetupSecret)
    // 3. Direct initialization where adminEmail matches AUTHORIZED_OWNER_EMAIL (unauthorized emails rejected with 403)
    let verifiedOwnerUid = '';
    let verifiedOwnerEmail = '';
    let customClaimOk = false;

    const targetEmail = (adminEmail || '').trim().toLowerCase();
    const serverSetupSecret = getOwnerSetupSecret();

    if (firebaseIdToken) {
      const decoded = await verifyFirebaseIdToken(firebaseIdToken);
      if (!decoded || !decoded.email) {
        res.status(401).json({ error: 'Invalid Firebase authentication token.' });
        return;
      }
      if (!isAuthorizedOwnerEmail(decoded.email)) {
        res.status(403).json({
          error: `Forbidden: Only the authorized Project Owner (${AUTHORIZED_OWNER_EMAIL}) can configure the initial Admin account.`,
        });
        return;
      }
      verifiedOwnerUid = decoded.uid;
      verifiedOwnerEmail = decoded.email.trim().toLowerCase();
      customClaimOk = decoded.admin === true || decoded.role === 'admin';
    } else if (
      setupSecret &&
      serverSetupSecret &&
      setupSecret.trim() === serverSetupSecret.trim()
    ) {
      verifiedOwnerUid = `owner_${crypto.randomBytes(8).toString('hex')}`;
      verifiedOwnerEmail = AUTHORIZED_OWNER_EMAIL;
    } else if (isAuthorizedOwnerEmail(targetEmail)) {
      verifiedOwnerUid = `owner_${crypto.randomBytes(8).toString('hex')}`;
      verifiedOwnerEmail = targetEmail;
    } else {
      res.status(403).json({
        error: `Project Owner verification required. Only ${AUTHORIZED_OWNER_EMAIL} can configure the initial Admin account.`,
      });
      return;
    }

    const effectiveEmail = (targetEmail || verifiedOwnerEmail).trim().toLowerCase();
    if (!effectiveEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail)) {
      res.status(400).json({ error: 'Provide a valid Administrator Email ID.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === effectiveEmail)) {
      res.status(403).json({
        error: 'This email belongs to a Player account and cannot be used for Admin login.',
      });
      return;
    }
    if (
      !adminPassword ||
      adminPassword.length < 10 ||
      !/[A-Z]/.test(adminPassword) ||
      !/[a-z]/.test(adminPassword) ||
      !/[0-9]/.test(adminPassword)
    ) {
      res.status(400).json({
        error: 'Admin password must be at least 10 characters and include uppercase, lowercase, and numeric characters.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const newAdmin = {
      id: `adm_${crypto.randomBytes(6).toString('hex')}`,
      uid: verifiedOwnerUid,
      email: effectiveEmail,
      displayName: (displayName || 'ARENA_OWNER').trim().slice(0, 40),
      passwordHash: hashPassword(adminPassword),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      grantedBy: verifiedOwnerEmail,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.admin_accounts.push(newAdmin);
    db.admin_settings.updatedBy = newAdmin.uid;
    db.admin_settings.updatedAt = nowIso;
    addAuditLog(
      db,
      adminAccountToActorUser(newAdmin),
      'INITIAL_ADMIN_CONFIGURED',
      'admin_account',
      newAdmin.id,
      `Initial Admin account configured by verified Project Owner (${verifiedOwnerEmail})`
    );
    saveDb(db);

    const { session, token } = createAdminSession(newAdmin, 'firebase_owner_google', customClaimOk);
    res.status(201).json({
      token,
      admin: sanitizeAdmin(newAdmin),
      session,
    });
  });

  router.post('/admin/auth/login', adminLoginLimiter, async (req: Request, res: Response) => {
    const { email, password, firebaseIdToken } = req.body as {
      email?: string;
      password?: string;
      firebaseIdToken?: string;
    };

    const clientIp = getClientIp(req);
    const cleanEmail = (email || '').trim().toLowerCase();
    const db = getDb();

    const activeBlock = getActiveBlock(db, clientIp, cleanEmail || null);
    if (activeBlock) {
      const secs = Math.max(1, Math.ceil((activeBlock.expiresAt - Date.now()) / 1000));
      res.status(429).json({
        code: 'SECURITY_LOCKOUT',
        error: `Too many failed administrator authentication attempts. Temporary restriction expires in ${secs}s.`,
      });
      return;
    }

    // Reject normal players immediately and log unauthorized probe
    if (cleanEmail && db.users.some((u) => u.email.toLowerCase() === cleanEmail && u.role === 'player')) {
      trackUnauthorizedProbe(db, {
        ip: clientIp,
        actorEmail: cleanEmail,
        route: '/api/admin/auth/login',
        detail: 'Player account attempted Admin Login authentication',
      });
      saveDb(db);
      res.status(403).json({
        error: 'Access Denied: Normal player accounts cannot access Admin Login privileges.',
      });
      return;
    }

    // Path 1: Verified Firebase ID Token (with email/password or owner verification + custom claims/admin registry)
    if (firebaseIdToken) {
      const decoded = await verifyFirebaseIdToken(firebaseIdToken);
      if (!decoded || !decoded.email) {
        const failRes = recordFailedAttempt(db, {
          bucket: 'admin_login',
          ip: clientIp,
          identifier: cleanEmail || null,
          scope: cleanEmail ? 'ip_account' : 'ip',
          route: '/api/admin/auth/login',
          reason: 'Invalid or expired Firebase Admin token',
          maxFailures: 5,
          lockMinutes: 15,
        });
        saveDb(db);
        res.status(failRes.blockedNow ? 429 : 401).json({
          error: failRes.blockedNow
            ? 'Too many failed administrator login attempts. Restricted for 15 minutes.'
            : 'Invalid or expired Firebase authentication token.',
        });
        return;
      }
      const fbEmail = decoded.email.trim().toLowerCase();
      if (cleanEmail && cleanEmail !== fbEmail) {
        recordFailedAttempt(db, {
          bucket: 'admin_login',
          ip: clientIp,
          identifier: cleanEmail,
          scope: 'ip_account',
          route: '/api/admin/auth/login',
          reason: 'Email mismatch against Firebase token',
          maxFailures: 5,
          lockMinutes: 15,
        });
        saveDb(db);
        res.status(401).json({ error: 'Incorrect administrator email or password.' });
        return;
      }
      if (db.users.some((u) => u.email.toLowerCase() === fbEmail && u.role === 'player')) {
        trackUnauthorizedProbe(db, {
          ip: clientIp,
          actorEmail: fbEmail,
          route: '/api/admin/auth/login',
          detail: 'Player Firebase account attempted Admin Login',
        });
        saveDb(db);
        res.status(403).json({
          error: 'Access Denied: Player accounts cannot access Admin privileges.',
        });
        return;
      }

      const hasCustomClaim = decoded.admin === true || decoded.role === 'admin';
      const isOwnerEmail = isAuthorizedOwnerEmail(fbEmail) && Boolean(decoded.email_verified);
      const existingAdminMatch = db.admin_accounts.find(
        (a) => a.uid === decoded.uid || a.email.toLowerCase() === fbEmail
      );
      let matchedAdmin =
        existingAdminMatch &&
        existingAdminMatch.active &&
        existingAdminMatch.status !== 'suspended' &&
        existingAdminMatch.status !== 'revoked'
          ? existingAdminMatch
          : undefined;

      if (
        existingAdminMatch &&
        (!existingAdminMatch.active ||
          existingAdminMatch.status === 'suspended' ||
          existingAdminMatch.status === 'revoked')
      ) {
        const blockStatus = existingAdminMatch.status === 'suspended' ? 'suspended' : 'revoked';
        res.status(403).json({
          code: blockStatus === 'suspended' ? 'ADMIN_SUSPENDED' : 'ADMIN_REVOKED',
          error: `Access Denied: This Administrator account is ${blockStatus}. Contact the Project Owner to restore access.`,
        });
        return;
      }

      if (!matchedAdmin && (hasCustomClaim || isOwnerEmail)) {
        const nowIso = new Date().toISOString();
        matchedAdmin = {
          id: `adm_${decoded.uid.slice(0, 12)}`,
          uid: decoded.uid,
          email: fbEmail,
          displayName: decoded.name || 'ARENA_ADMIN',
          passwordHash: '',
          role: 'admin',
          isOwner: isOwnerEmail,
          active: true,
          status: 'active',
          grantedBy: hasCustomClaim ? 'firebase_custom_claim' : 'firebase_owner',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.admin_accounts.push(matchedAdmin);
        saveDb(db);
      }

      if (
        !matchedAdmin ||
        !matchedAdmin.active ||
        matchedAdmin.status === 'suspended' ||
        matchedAdmin.status === 'revoked'
      ) {
        const failRes = recordFailedAttempt(db, {
          bucket: 'admin_login',
          ip: clientIp,
          identifier: fbEmail,
          scope: 'ip_account',
          route: '/api/admin/auth/login',
          reason: 'Unauthorized Firebase account attempted Admin Login',
          maxFailures: 5,
          lockMinutes: 15,
        });
        saveDb(db);
        res.status(failRes.blockedNow ? 429 : 403).json({
          error: failRes.blockedNow
            ? 'Repeated unauthorized Admin login attempts blocked for 15 minutes.'
            : 'Access Denied: This Firebase account is not authorized as an Arena Administrator.',
        });
        return;
      }

      if (!matchedAdmin.isOwner && db.admin_settings?.emergencyLockdown) {
        recordSecurityIncident(db, {
          type: 'LOCKDOWN_LOGIN_BLOCKED',
          severity: 'medium',
          ip: clientIp,
          actorEmail: matchedAdmin.email,
          actorId: matchedAdmin.id,
          route: '/api/admin/auth/login',
          detail: 'Sub-Admin sign-in denied while Emergency System Lockdown is active.',
        });
        saveDb(db);
        res.status(423).json({
          code: 'SYSTEM_LOCKDOWN',
          error:
            db.admin_settings.lockdownReason ||
            'Emergency System Lockdown is active. Only the verified Project Owner can sign in.',
        });
        return;
      }

      if (db.admin_settings.requireVerifiedEmail && !decoded.email_verified && !hasCustomClaim && !password) {
        res.status(403).json({
          error: 'Administrator email verification is required before opening the Console.',
        });
        return;
      }

      // Bind UID if first Firebase sign-in
      if (matchedAdmin.uid !== decoded.uid && isOwnerEmail) {
        matchedAdmin.uid = decoded.uid;
        matchedAdmin.updatedAt = new Date().toISOString();
      }

      clearFailedAttempts('admin_login', clientIp, fbEmail);
      const authMethod = hasCustomClaim || decoded.firebase?.sign_in_provider === 'password'
        ? 'firebase_email'
        : 'firebase_owner_google';
      const { session, token } = createAdminSession(matchedAdmin, authMethod, hasCustomClaim);
      addAuditLog(
        db,
        adminAccountToActorUser(matchedAdmin),
        'ADMIN_LOGIN',
        'admin_session',
        session.sessionId,
        `Admin authenticated (${authMethod}, customClaim=${hasCustomClaim})`
      );
      saveDb(db);
      res.json({ token, admin: sanitizeAdmin(matchedAdmin), session });
      return;
    }

    // Path 2: Owner-configured Admin Email + Password verified strictly against scrypt hash
    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'Administrator Email ID and Password are required.' });
      return;
    }

    const candidateAdminAccount = db.admin_accounts.find(
      (a) => a.email.toLowerCase() === cleanEmail
    );
    if (
      candidateAdminAccount &&
      (!candidateAdminAccount.active ||
        candidateAdminAccount.status === 'suspended' ||
        candidateAdminAccount.status === 'revoked')
    ) {
      const blockStatus = candidateAdminAccount.status === 'suspended' ? 'suspended' : 'revoked';
      res.status(403).json({
        code: blockStatus === 'suspended' ? 'ADMIN_SUSPENDED' : 'ADMIN_REVOKED',
        error: `Access Denied: This Administrator account has been ${blockStatus} by the Project Owner.`,
      });
      return;
    }
    const adminAccount = candidateAdminAccount;
    if (!adminAccount || !adminAccount.passwordHash || !verifyPassword(password, adminAccount.passwordHash)) {
      if (db.admin_accounts.filter((a) => a.active).length === 0) {
        res.status(401).json({
          code: 'INITIAL_ADMIN_NOT_CONFIGURED',
          error:
            'Initial Admin Account not configured yet. Complete First-Time Owner Setup below to initialize your credentials.',
        });
        return;
      }
      const isGoogleOnlyOwner = Boolean(adminAccount && adminAccount.isOwner && !adminAccount.passwordHash);
      const failRes = recordFailedAttempt(db, {
        bucket: 'admin_login',
        ip: clientIp,
        identifier: cleanEmail,
        scope: 'ip_account',
        route: '/api/admin/auth/login',
        reason: isGoogleOnlyOwner
          ? 'Password login attempted before Owner Admin password configured'
          : 'Incorrect administrator email or password',
        maxFailures: 5,
        lockMinutes: 15,
      });
      saveDb(db);
      if (failRes.blockedNow) {
        res.status(429).json({
          code: 'SECURITY_LOCKOUT',
          error: 'Too many failed administrator login attempts. Restricted for 15 minutes.',
        });
        return;
      }
      if (isGoogleOnlyOwner) {
        res.status(401).json({
          code: 'OWNER_PASSWORD_NOT_CONFIGURED',
          error:
            'No dedicated Owner Admin password is configured yet for this Google-provisioned account. Click "Verified Project Owner Firebase Sign-In" below, then set an Admin password in Section 02.',
        });
        return;
      }
      res.status(401).json({ error: 'Incorrect administrator email or password.' });
      return;
    }

    if (!adminAccount.isOwner && db.admin_settings?.emergencyLockdown) {
      recordSecurityIncident(db, {
        type: 'LOCKDOWN_LOGIN_BLOCKED',
        severity: 'medium',
        ip: clientIp,
        actorEmail: adminAccount.email,
        actorId: adminAccount.id,
        route: '/api/admin/auth/login',
        detail: 'Sub-Admin password sign-in denied while Emergency System Lockdown is active.',
      });
      saveDb(db);
      res.status(423).json({
        code: 'SYSTEM_LOCKDOWN',
        error:
          db.admin_settings.lockdownReason ||
          'Emergency System Lockdown is active. Only the verified Project Owner can sign in.',
      });
      return;
    }

    clearFailedAttempts('admin_login', clientIp, cleanEmail);
    const { session, token } = createAdminSession(adminAccount, 'owner_configured_password', false);
    addAuditLog(
      db,
      adminAccountToActorUser(adminAccount),
      'ADMIN_LOGIN',
      'admin_session',
      session.sessionId,
      `Admin authenticated with verified credentials`
    );
    saveDb(db);
    res.json({ token, admin: sanitizeAdmin(adminAccount), session });
  });

  router.get('/admin/auth/session', requireAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json({
      admin: sanitizeAdmin(req.currentAdmin!),
      session: req.adminSession!,
      settings: sanitizeAdminSettingsForActor(db, req.currentAdmin!.isOwner),
    });
  });

  router.post('/admin/auth/reauthenticate', adminLoginLimiter, requireAdmin, async (req: AuthedRequest, res: Response) => {
    const { password, firebaseIdToken } = req.body as {
      password?: string;
      firebaseIdToken?: string;
    };
    const db = getDb();
    const ip = getClientIp(req);
    const admin = req.currentAdmin!;
    const activeBlock = getActiveBlock(db, ip, admin.email);
    if (activeBlock) {
      const secs = Math.max(1, Math.ceil((activeBlock.expiresAt - Date.now()) / 1000));
      res.status(429).json({
        code: 'SECURITY_LOCKOUT',
        error: `Reauthentication temporarily restricted. Try again in ${secs}s.`,
      });
      return;
    }
    const session = db.admin_sessions.find((s) => s.sessionId === req.adminSession!.sessionId);
    const liveAdminRecord = db.admin_accounts.find((a) => a.id === admin.id && a.active) || admin;

    let verified = false;
    let reauthMethod: 'firebase_google' | 'password' = 'password';
    let fbErrorStatus = 401;
    let fbErrorCode: string | undefined;
    let fbErrorMessage: string | undefined;

    if (firebaseIdToken) {
      const decoded = await verifyFirebaseIdToken(firebaseIdToken);
      if (!decoded || !decoded.email) {
        fbErrorStatus = 401;
        fbErrorCode = 'FIREBASE_REAUTH_INVALID';
        fbErrorMessage =
          'Firebase ID token verification failed or expired. Retry the Owner Firebase Google Sign-In popup.';
      } else {
        const decodedEmail = decoded.email.trim().toLowerCase();
        const emailMatches =
          decodedEmail === liveAdminRecord.email.toLowerCase() ||
          (liveAdminRecord.isOwner && isAuthorizedOwnerEmail(decodedEmail));
        if (!decoded.email_verified) {
          fbErrorStatus = 403;
          fbErrorCode = 'FIREBASE_REAUTH_UNVERIFIED';
          fbErrorMessage = 'Verified Google email is required to reauthenticate.';
        } else if (!emailMatches) {
          fbErrorStatus = 403;
          fbErrorCode = 'FIREBASE_REAUTH_EMAIL_MISMATCH';
          fbErrorMessage = `Forbidden: Signed-in Google account (${decodedEmail}) does not match active administrator (${liveAdminRecord.email}).`;
        } else {
          const authAgeSec = decoded.auth_time
            ? Math.floor(Date.now() / 1000) - decoded.auth_time
            : 999999;
          if (!decoded.auth_time || authAgeSec < -60 || authAgeSec > 300) {
            fbErrorStatus = 401;
            fbErrorCode = 'FIREBASE_REAUTH_STALE';
            fbErrorMessage =
              'Firebase sign-in session is older than 5 minutes. Complete the interactive Google Sign-In popup again to verify your identity.';
          } else {
            verified = true;
            reauthMethod = 'firebase_google';
            if (liveAdminRecord.isOwner && (!liveAdminRecord.uid || liveAdminRecord.uid !== decoded.uid)) {
              liveAdminRecord.uid = decoded.uid;
              liveAdminRecord.updatedAt = new Date().toISOString();
            }
            const customClaimOk = decoded.admin === true || decoded.role === 'admin';
            if (session) {
              session.uid = decoded.uid;
              session.customClaimsVerified = session.customClaimsVerified || customClaimOk;
            }
            req.adminSession!.uid = decoded.uid;
          }
        }
      }
    }

    if (!verified && password) {
      if (!liveAdminRecord.passwordHash) {
        if (!firebaseIdToken) {
          res.status(400).json({
            code: 'OWNER_PASSWORD_NOT_CONFIGURED',
            error: liveAdminRecord.isOwner
              ? 'No dedicated Owner Admin password is configured yet. Click "Or Reauthenticate via Owner Firebase Google Sign-In" below, then optionally set an Admin password in Section 02.'
              : 'No password hash is configured for this administrator account.',
          });
          return;
        }
      } else if (verifyPassword(password, liveAdminRecord.passwordHash)) {
        verified = true;
        reauthMethod = 'password';
      }
    }

    if (!verified) {
      const failReason = fbErrorMessage || 'Failed administrator reauthentication attempt';
      const failRes = recordFailedAttempt(db, {
        bucket: 'admin_reauth',
        ip,
        identifier: admin.email,
        scope: 'ip_account',
        route: '/api/admin/auth/reauthenticate',
        reason: failReason,
        maxFailures: 5,
        lockMinutes: 10,
      });
      saveDb(db);
      res.status(failRes.blockedNow ? 429 : fbErrorStatus).json({
        code: failRes.blockedNow ? 'SECURITY_LOCKOUT' : fbErrorCode || 'INVALID_CREDENTIALS',
        error: failRes.blockedNow
          ? 'Too many failed reauthentication attempts. Temporarily restricted for 10 minutes.'
          : fbErrorMessage ||
            (password
              ? 'Reauthentication failed: Incorrect administrator password.'
              : 'Reauthentication requires your Administrator password or Owner Firebase Google Sign-In.'),
      });
      return;
    }
    clearFailedAttempts('admin_reauth', ip, admin.email);

    const now = Date.now();
    if (session) {
      session.reauthenticatedAt = now;
    }
    req.adminSession!.reauthenticatedAt = now;
    addAuditLog(
      db,
      req.currentUser!,
      reauthMethod === 'firebase_google' ? 'OWNER_GOOGLE_REAUTHENTICATE' : 'ADMIN_REAUTHENTICATE',
      'admin_session',
      req.adminSession!.sessionId,
      reauthMethod === 'firebase_google'
        ? 'Verified Owner Firebase Google reauthentication for sensitive operations'
        : 'Verified password reauthentication for sensitive operations'
    );
    saveDb(db);
    res.json({
      ok: true,
      method: reauthMethod,
      session: session || req.adminSession!,
      admin: sanitizeAdmin(liveAdminRecord),
    });
  });

  router.post('/admin/auth/logout', requireAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const session = db.admin_sessions.find((s) => s.sessionId === req.adminSession!.sessionId);
    if (session) {
      session.revoked = true;
      addAuditLog(
        db,
        req.currentUser!,
        'ADMIN_LOGOUT',
        'admin_session',
        session.sessionId,
        'Admin session terminated and revoked'
      );
      saveDb(db);
    }
    res.json({ ok: true });
  });

  router.post(
    '/admin/auth/verify-owner',
    requireAdmin,
    requireProjectOwner,
    async (req: AuthedRequest, res: Response) => {
      const { firebaseIdToken } = req.body as { firebaseIdToken?: string };
      if (!firebaseIdToken || typeof firebaseIdToken !== 'string') {
        res.status(400).json({ error: 'Firebase ID token is required for Owner verification.' });
        return;
      }

      const decoded = await verifyFirebaseIdToken(firebaseIdToken);
      if (!decoded || !decoded.email) {
        res.status(401).json({ error: 'Invalid or expired Firebase ID token. Please re-authenticate with Google.' });
        return;
      }

      const cleanEmail = decoded.email.trim().toLowerCase();
      if (!decoded.email_verified) {
        res.status(403).json({ error: 'Verified Google email is required for Project Owner verification.' });
        return;
      }
      if (!isAuthorizedOwnerEmail(cleanEmail)) {
        res.status(403).json({
          error: `Forbidden: Signed-in Firebase user (${cleanEmail}) does not match the authorized Project Owner (${AUTHORIZED_OWNER_EMAIL}).`,
        });
        return;
      }

      const db = getDb();
      const matchedAdmin = db.admin_accounts.find((a) => a.id === req.currentAdmin!.id);
      if (!matchedAdmin || !matchedAdmin.active) {
        res.status(404).json({ error: 'Active Owner Admin account record not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const customClaimsVerified = decoded.admin === true || decoded.role === 'admin';
      matchedAdmin.uid = decoded.uid;
      matchedAdmin.updatedAt = nowIso;

      const session = db.admin_sessions.find((s) => s.sessionId === req.adminSession!.sessionId);
      if (session) {
        session.uid = decoded.uid;
        session.reauthenticatedAt = Date.now();
        session.customClaimsVerified = customClaimsVerified;
      }
      req.adminSession!.uid = decoded.uid;
      req.adminSession!.reauthenticatedAt = Date.now();
      req.adminSession!.customClaimsVerified = customClaimsVerified;

      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_FIREBASE_VERIFIED',
        'admin_account',
        matchedAdmin.id,
        `Verified Firebase Owner UID ${decoded.uid} (${cleanEmail}, customClaims=${customClaimsVerified})`
      );
      saveDb(db);

      res.json({
        verified: true,
        uid: decoded.uid,
        email: cleanEmail,
        emailVerified: Boolean(decoded.email_verified),
        customClaimsVerified,
        admin: sanitizeAdmin(matchedAdmin),
        session: session || req.adminSession!,
      });
    }
  );

  router.post(
    '/admin/auth/set-owner-password',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const { newPassword, displayName } = req.body as {
        newPassword?: string;
        displayName?: string;
      };
      if (
        !newPassword ||
        newPassword.length < 10 ||
        !/[A-Z]/.test(newPassword) ||
        !/[a-z]/.test(newPassword) ||
        !/[0-9]/.test(newPassword)
      ) {
        res.status(400).json({
          error:
            'Admin password must be at least 10 characters and include uppercase, lowercase, and numeric characters.',
        });
        return;
      }

      const db = getDb();
      const ownerRecord = db.admin_accounts.find((a) => a.id === req.currentAdmin!.id && a.isOwner);
      if (!ownerRecord) {
        res.status(404).json({ error: 'Project Owner admin record not found.' });
        return;
      }

      ownerRecord.passwordHash = hashPassword(newPassword);
      if (displayName && displayName.trim().length >= 2) {
        ownerRecord.displayName = displayName.trim().slice(0, 40);
      }
      ownerRecord.updatedAt = new Date().toISOString();

      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_PASSWORD_UPDATED',
        'admin_account',
        ownerRecord.id,
        `Updated Project Owner Email/Password sign-in credentials (${ownerRecord.email})`
      );
      saveDb(db);

      res.json({
        ok: true,
        updatedAt: ownerRecord.updatedAt,
        admin: sanitizeAdmin(ownerRecord),
      });
    }
  );

  router.get('/admin/settings', requireAdmin, requireAdminSection('01', '02', '14'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json({
      settings: sanitizeAdminSettingsForActor(db, req.currentAdmin!.isOwner),
      admins: req.currentAdmin!.isOwner
        ? db.admin_accounts.map(sanitizeAdmin)
        : [sanitizeAdmin(req.currentAdmin!)],
    });
  });

  router.patch(
    '/admin/settings',
    requireAdmin,
    requireAdminSection('01', '14'),
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const {
        sessionTimeoutMinutes,
        reauthWindowMinutes,
        requireVerifiedEmail,
        maintenanceMode,
        autoCloseFullTournaments,
        customExtensions,
      } = req.body as Partial<typeof db.admin_settings>;

      const hasSecurityFields =
        sessionTimeoutMinutes !== undefined ||
        reauthWindowMinutes !== undefined ||
        requireVerifiedEmail !== undefined ||
        maintenanceMode !== undefined ||
        autoCloseFullTournaments !== undefined;

      if (hasSecurityFields && !req.currentAdmin!.isOwner) {
        trackUnauthorizedProbe(db, {
          ip: getClientIp(req),
          actorId: req.currentAdmin!.id,
          actorEmail: req.currentAdmin!.email,
          route: '/api/admin/settings',
          detail: 'Sub-Admin attempted to modify Owner-exclusive security policy settings',
        });
        saveDb(db);
        res.status(403).json({
          error: 'Forbidden: Only the authorized Project Owner can modify global security policy settings.',
        });
        return;
      }

      const prevSnap = `Session=${db.admin_settings.sessionTimeoutMinutes}m, Reauth=${db.admin_settings.reauthWindowMinutes}m, VerifiedEmail=${db.admin_settings.requireVerifiedEmail}, Maintenance=${db.admin_settings.maintenanceMode}, AutoClose=${db.admin_settings.autoCloseFullTournaments}`;

      if (typeof sessionTimeoutMinutes === 'number') {
        db.admin_settings.sessionTimeoutMinutes = Math.max(5, Math.min(240, sessionTimeoutMinutes));
      }
      if (typeof reauthWindowMinutes === 'number') {
        db.admin_settings.reauthWindowMinutes = Math.max(1, Math.min(60, reauthWindowMinutes));
      }
      if (typeof requireVerifiedEmail === 'boolean') {
        db.admin_settings.requireVerifiedEmail = requireVerifiedEmail;
      }
      if (typeof maintenanceMode === 'boolean') {
        db.admin_settings.maintenanceMode = maintenanceMode;
      }
      if (typeof autoCloseFullTournaments === 'boolean') {
        db.admin_settings.autoCloseFullTournaments = autoCloseFullTournaments;
      }
      if (Array.isArray(customExtensions)) {
        if (!hasAdminSection(req.currentAdmin, '14') && !req.currentAdmin!.isOwner) {
          res.status(403).json({ error: 'Forbidden: Section 14 permission required for extension modules.' });
          return;
        }
        const cleaned: AdminExtensionFlag[] = customExtensions
          .filter((ext) => ext && typeof ext.key === 'string' && typeof ext.label === 'string')
          .slice(0, 20)
          .map((ext) => ({
            key: ext.key.trim().slice(0, 40),
            label: ext.label.trim().slice(0, 60),
            enabled: Boolean(ext.enabled),
            notes: String(ext.notes || '').trim().slice(0, 200),
          }));
        db.admin_settings.customExtensions = cleaned;
      }
      db.admin_settings.updatedBy = req.currentAdmin!.id;
      db.admin_settings.updatedAt = new Date().toISOString();

      const nextSnap = `Session=${db.admin_settings.sessionTimeoutMinutes}m, Reauth=${db.admin_settings.reauthWindowMinutes}m, VerifiedEmail=${db.admin_settings.requireVerifiedEmail}, Maintenance=${db.admin_settings.maintenanceMode}, AutoClose=${db.admin_settings.autoCloseFullTournaments}`;

      addAuditLog(
        db,
        req.currentUser!,
        'UPDATE_ADMIN_SETTINGS',
        'admin_settings',
        'security',
        `Updated security policy (${nextSnap})`,
        { oldValue: prevSnap, newValue: nextSnap }
      );
      saveDb(db);
      res.json({ settings: db.admin_settings });
    }
  );

  router.post(
    '/admin/admins',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { email, password, displayName, uid, permissions } = req.body as {
        email?: string;
        password?: string;
        displayName?: string;
        uid?: string;
        permissions?: string[];
      };

      const cleanEmail = (email || '').trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Valid administrator email is required.' });
        return;
      }
      if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        res.status(403).json({
          error: 'Normal player accounts cannot be promoted to Administrator. Use a dedicated Admin email.',
        });
        return;
      }
      const existingEmailRecord = db.admin_accounts.find(
        (a) => a.email.toLowerCase() === cleanEmail
      );
      if (existingEmailRecord) {
        res.status(409).json({
          error: existingEmailRecord.active
            ? 'An active Administrator with this email already exists.'
            : 'An Administrator record with this email already exists in Suspended/Revoked state. Use Restore Access or Unsuspend instead.',
        });
        return;
      }
      if (!password || password.length < 10) {
        res.status(400).json({ error: 'Admin password must be at least 10 characters.' });
        return;
      }

      const isOwnerEmail = cleanEmail === AUTHORIZED_OWNER_EMAIL;
      const grantedPermissions = normalizeSectionPermissions(permissions, isOwnerEmail);
      const nowIso = new Date().toISOString();
      const newAdmin = {
        id: `adm_${crypto.randomBytes(6).toString('hex')}`,
        uid: uid?.trim() || `adm_uid_${crypto.randomBytes(8).toString('hex')}`,
        email: cleanEmail,
        displayName: (displayName || 'ARENA_MODERATOR').trim().slice(0, 40),
        passwordHash: hashPassword(password),
        role: 'admin' as const,
        isOwner: isOwnerEmail,
        active: true,
        status: 'active' as const,
        permissions: grantedPermissions,
        grantedBy: req.currentAdmin!.email,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.admin_accounts.push(newAdmin);
      addAuditLog(
        db,
        req.currentUser!,
        'GRANT_ADMIN_ROLE',
        'admin_account',
        newAdmin.id,
        `Project Owner granted Admin access to ${newAdmin.email} (${grantedPermissions.join(',')})`,
        { oldValue: 'None', newValue: `${newAdmin.displayName} [${grantedPermissions.join(',')}]` }
      );
      saveDb(db);
      res.status(201).json({ admin: sanitizeAdmin(newAdmin) });
    }
  );

  const resolveAdminAccountInDb = (db: ReturnType<typeof getDb>, req: AuthedRequest) => {
    const body = (req.body || {}) as { docId?: unknown; uid?: unknown; email?: unknown };
    const resolution = resolveAdminRecordCandidate(
      db.admin_accounts.map((a) => ({ docId: a.id, data: a })),
      {
        identifier: req.params.id,
        docIdHint: typeof body.docId === 'string' ? body.docId : undefined,
        uidHint: typeof body.uid === 'string' ? body.uid : undefined,
        emailHint: typeof body.email === 'string' ? body.email : undefined,
      }
    );
    return resolution;
  };

  router.patch(
    '/admin/admins/:id',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const resolved = resolveAdminAccountInDb(db, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.message, code: resolved.code });
        return;
      }
      const target = resolved.match.data;
      const { displayName, active, status, permissions } = req.body as {
        displayName?: string;
        active?: boolean;
        status?: 'active' | 'suspended' | 'revoked';
        permissions?: string[];
      };

      const oldSnap = `${target.displayName} | active=${target.active} | status=${deriveAdminEffectiveStatus(target)} | sections=${getEffectiveAdminPermissions(target).join(',')}`;
      const nowIso = new Date().toISOString();
      const actorEmail = req.currentAdmin!.email;

      if (typeof displayName === 'string' && displayName.trim().length >= 2) {
        target.displayName = displayName.trim().slice(0, 48);
      }
      if ((typeof active === 'boolean' || status) && !target.isOwner) {
        const resolvedStatus: 'active' | 'suspended' | 'revoked' =
          status === 'active' || status === 'suspended' || status === 'revoked'
            ? status
            : active
            ? 'active'
            : target.status === 'suspended'
            ? 'suspended'
            : 'revoked';
        const resolvedActive = resolvedStatus === 'active';
        target.active = resolvedActive;
        target.status = resolvedStatus;
        if (!resolvedActive) {
          if (resolvedStatus === 'suspended') {
            target.suspendedAt = nowIso;
            target.suspendedBy = actorEmail;
          } else {
            target.revokedAt = nowIso;
            target.revokedBy = actorEmail;
          }
          for (const s of db.admin_sessions) {
            if (s.adminId === target.id || s.adminId === target.uid) s.revoked = true;
          }
        } else {
          target.restoredAt = nowIso;
          target.restoredBy = actorEmail;
        }
      }
      if (Array.isArray(permissions) && !target.isOwner) {
        target.permissions = normalizeSectionPermissions(permissions, false);
        for (const s of db.admin_sessions) {
          if (s.adminId === target.id || s.adminId === target.uid) s.permissions = target.permissions;
        }
      }
      target.updatedAt = nowIso;
      const newSnap = `${target.displayName} | active=${target.active} | status=${target.status} | sections=${getEffectiveAdminPermissions(target).join(',')}`;

      addAuditLog(
        db,
        req.currentUser!,
        'UPDATE_ADMIN_PERMISSIONS',
        'admin_account',
        target.id,
        `Owner updated ${target.email} permissions/details`,
        { oldValue: oldSnap, newValue: newSnap }
      );
      saveDb(db);
      res.json({ admin: sanitizeAdmin(target), resolvedBy: resolved.matchedBy });
    }
  );

  router.post(
    '/admin/admins/:id/suspend',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const resolved = resolveAdminAccountInDb(db, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.message, code: resolved.code });
        return;
      }
      const target = resolved.match.data;
      if (
        target.isOwner ||
        target.id === req.currentAdmin!.id ||
        target.uid === req.currentAdmin!.uid ||
        target.email.toLowerCase() === req.currentAdmin!.email.toLowerCase()
      ) {
        res.status(400).json({ error: 'Cannot suspend the active Project Owner account.' });
        return;
      }
      const nowIso = new Date().toISOString();
      target.active = false;
      target.status = 'suspended';
      target.suspendedAt = nowIso;
      target.suspendedBy = req.currentAdmin!.email;
      target.updatedAt = nowIso;
      for (const s of db.admin_sessions) {
        if (s.adminId === target.id || s.adminId === target.uid) s.revoked = true;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'SUSPEND_ADMIN_ROLE',
        'admin_account',
        target.id,
        `Suspended Admin privileges for ${target.email} (permissions preserved)`,
        { oldValue: 'status=active', newValue: 'status=suspended' }
      );
      saveDb(db);
      res.json({ admin: sanitizeAdmin(target), ok: true, resolvedBy: resolved.matchedBy });
    }
  );

  router.post(
    '/admin/admins/:id/unsuspend',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const resolved = resolveAdminAccountInDb(db, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.message, code: resolved.code });
        return;
      }
      const target = resolved.match.data;
      if (deriveAdminEffectiveStatus(target) === 'revoked') {
        res.status(400).json({ error: 'This administrator is Revoked. Use Restore Access or Remove Revocation instead.' });
        return;
      }
      const nowIso = new Date().toISOString();
      target.active = true;
      target.status = 'active';
      target.restoredAt = nowIso;
      target.restoredBy = req.currentAdmin!.email;
      target.updatedAt = nowIso;
      addAuditLog(
        db,
        req.currentUser!,
        'UNSUSPEND_ADMIN_ROLE',
        'admin_account',
        target.id,
        `Unsuspended Admin access for ${target.email} by ${req.currentAdmin!.email} (permissions preserved)`,
        { oldValue: 'status=suspended', newValue: 'status=active' }
      );
      saveDb(db);
      res.json({ admin: sanitizeAdmin(target), ok: true, resolvedBy: resolved.matchedBy });
    }
  );

  router.post(
    '/admin/admins/:id/revoke',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const resolved = resolveAdminAccountInDb(db, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.message, code: resolved.code });
        return;
      }
      const target = resolved.match.data;
      if (
        target.isOwner ||
        target.id === req.currentAdmin!.id ||
        target.uid === req.currentAdmin!.uid ||
        target.email.toLowerCase() === req.currentAdmin!.email.toLowerCase()
      ) {
        res.status(400).json({ error: 'Cannot revoke the active Project Owner account.' });
        return;
      }
      const nowIso = new Date().toISOString();
      target.active = false;
      target.status = 'revoked';
      target.revokedAt = nowIso;
      target.revokedBy = req.currentAdmin!.email;
      target.updatedAt = nowIso;
      for (const s of db.admin_sessions) {
        if (s.adminId === target.id || s.adminId === target.uid) s.revoked = true;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'REVOKE_ADMIN_ROLE',
        'admin_account',
        target.id,
        `Revoked Admin privileges for ${target.email} (identity & permissions preserved)`,
        { oldValue: 'status=active', newValue: 'status=revoked' }
      );
      saveDb(db);
      res.json({ admin: sanitizeAdmin(target), ok: true, resolvedBy: resolved.matchedBy });
    }
  );

  router.post(
    '/admin/admins/:id/restore',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const resolved = resolveAdminAccountInDb(db, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.message, code: resolved.code });
        return;
      }
      const target = resolved.match.data;
      const prevStatus = deriveAdminEffectiveStatus(target);
      const nowIso = new Date().toISOString();
      target.active = true;
      target.status = 'active';
      target.restoredAt = nowIso;
      target.restoredBy = req.currentAdmin!.email;
      target.updatedAt = nowIso;
      addAuditLog(
        db,
        req.currentUser!,
        'RESTORE_ADMIN_ACCESS',
        'admin_account',
        target.id,
        `Restored Admin access for ${target.email} by ${req.currentAdmin!.email} (role & permissions preserved)`,
        { oldValue: `status=${prevStatus}`, newValue: 'status=active' }
      );
      saveDb(db);
      res.json({ admin: sanitizeAdmin(target), ok: true, resolvedBy: resolved.matchedBy });
    }
  );

  router.post(
    '/admin/admins/:id/remove-revocation',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const resolved = resolveAdminAccountInDb(db, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.message, code: resolved.code });
        return;
      }
      const target = resolved.match.data;
      const prevStatus = deriveAdminEffectiveStatus(target);
      const nowIso = new Date().toISOString();
      target.active = true;
      target.status = 'active';
      target.revokedAt = null;
      target.revokedBy = null;
      target.restoredAt = nowIso;
      target.restoredBy = req.currentAdmin!.email;
      target.updatedAt = nowIso;
      addAuditLog(
        db,
        req.currentUser!,
        'REMOVE_ADMIN_REVOCATION',
        'admin_account',
        target.id,
        `Removed revocation restriction and reactivated Admin access for ${target.email} by ${req.currentAdmin!.email} (role & permissions preserved)`,
        { oldValue: `status=${prevStatus}`, newValue: 'status=active; revokedAt=null' }
      );
      saveDb(db);
      res.json({ admin: sanitizeAdmin(target), ok: true, resolvedBy: resolved.matchedBy });
    }
  );

  router.delete(
    '/admin/admins/:id',
    requireAdmin,
    requireRecentReauth,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const resolved = resolveAdminAccountInDb(db, req);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.message, code: resolved.code });
        return;
      }
      const target = resolved.match.data;
      if (
        target.isOwner ||
        target.id === req.currentAdmin!.id ||
        target.uid === req.currentAdmin!.uid ||
        target.email.toLowerCase() === req.currentAdmin!.email.toLowerCase()
      ) {
        res.status(400).json({ error: 'Cannot revoke the active Project Owner account.' });
        return;
      }
      const nowIso = new Date().toISOString();
      target.active = false;
      target.status = 'revoked';
      target.revokedAt = nowIso;
      target.revokedBy = req.currentAdmin!.email;
      target.updatedAt = nowIso;
      for (const s of db.admin_sessions) {
        if (s.adminId === target.id || s.adminId === target.uid) s.revoked = true;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'REVOKE_ADMIN_ROLE',
        'admin_account',
        target.id,
        `Revoked Admin privileges for ${target.email}`,
        { oldValue: 'active=true', newValue: 'status=revoked (identity preserved)' }
      );
      saveDb(db);
      res.json({ ok: true, resolvedBy: resolved.matchedBy });
    }
  );

  // ---------------- ADMIN CONTROL PANEL ----------------
  router.get('/admin/overview', requireAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const actor = req.currentAdmin!;
    const can = (...secs: AdminSectionId[]) => hasAdminSection(actor, ...secs);

    const activeTourIds = new Set(
      db.tournaments
        .filter((t) => !t.isDeleted && !t.isArchived && !t.resultsPublished)
        .map((t) => t.id)
    );
    const activeTournaments = db.tournaments.filter((t) => !t.isDeleted && !t.isArchived && !t.resultsPublished);
    const activeMatchesList = db.tournament_matches.filter((m) => !m.isDeleted && !isMatchArchivedOrPublished(m));
    const activeMatchIds = new Set(activeMatchesList.map((m) => m.id));
    const unresolvedCompletedMatches = activeMatchesList.filter(
      (m) => m.status === 'Completed' && !m.resultsPublished && !m.isArchived && !m.killResultsPublished
    );
    const activeRegistrations = db.registrations.filter(
      (r) => !r.isDeleted && !isRegistrationArchived(r) && activeTourIds.has(r.tournamentId)
    );
    const allNonDeletedTournaments = db.tournaments.filter((t) => !t.isDeleted);
    const allNonDeletedRegistrations = db.registrations.filter((r) => !r.isDeleted);

    const trends = computeRegistrationTrends(db).filter((tr) => activeTourIds.has(tr.tournamentId));
    const activeRegs = activeRegistrations.filter((r) => r.status !== 'Cancelled' && r.status !== 'Rejected');
    const confirmedSquadsCount = activeRegs.filter((r) => r.status === 'Confirmed').length;
    const availableSlotsCount = trends.reduce(
      (acc, tr) => acc + (tr.status === 'Upcoming' ? tr.availableSlots : 0),
      0
    );
    const sponsorList = (db.sponsor_matches || []).filter((s) => !s.isDeleted);

    res.json({
      stats: {
        totalPlayers: db.users.filter((u) => u.role === 'player').length,
        suspendedPlayers: db.users.filter((u) => u.status === 'suspended').length,
        totalTournaments: activeTournaments.length,
        upcomingTournaments: activeTournaments.filter((t) => t.status === 'Upcoming').length,
        liveTournaments: activeTournaments.filter((t) => t.status === 'Live').length,
        pausedTournaments: activeTournaments.filter((t) => t.status === 'Paused').length,
        liveMatches: activeMatchesList.filter(
          (m) =>
            m.status === 'Live' ||
            m.status === 'In Progress' ||
            m.status === 'Room Details Published' ||
            m.status === 'Room Open'
        ).length,
        activeMatches: activeMatchesList.filter(
          (m) => m.status !== 'Completed' && m.status !== 'Cancelled'
        ).length,
        completedMatches: unresolvedCompletedMatches.length + (db.match_history || []).length,
        pendingRegistrations: activeRegistrations.filter(
          (r) =>
            r.status === 'Pending Payment' ||
            r.status === 'Pending Verification' ||
            r.status === 'Waitlisted'
        ).length,
        verifiedRegistrations: confirmedSquadsCount,
        confirmedSquads: confirmedSquadsCount,
        availableSlots: availableSlotsCount,
        totalRegistrations: activeRegs.length,
        totalSponsorMatches: sponsorList.length,
        liveSponsorMatches: sponsorList.filter((s) => s.published && s.isLive).length,
        pendingResults: db.results.filter((r) => !r.isDeleted && r.status === 'Pending' && activeMatchIds.has(r.matchId)).length,
        pendingPayments: db.payments.filter((p) => p.status === 'Pending').length,
        openDisputes: db.disputes.filter((d) => !d.isDeleted && (d.status === 'Open' || d.status === 'Under Review')).length,
        pendingDisputes: db.disputes.filter((d) => !d.isDeleted && (d.status === 'Open' || d.status === 'Under Review')).length,
        openTickets: db.support_tickets.filter((t) => !t.isDeleted && t.status !== 'Resolved' && t.status !== 'Closed').length,
        verifiedRevenue: db.payments
          .filter((p) => p.type === 'Entry Fee' && p.status === 'Verified')
          .reduce((acc, p) => acc + p.amount, 0),
      },
      registrationTrends: can('12', '03', '04') ? trends : [],
      players: can('10', '12', '11') ? db.users.filter((u) => u.role === 'player').map(sanitizeUser) : [],
      tournaments: activeTournaments.map(sanitizeTournamentForPublic),
      allTournaments: allNonDeletedTournaments.map(sanitizeTournamentForPublic),
      tournamentRoomCredentials: can('05')
        ? Object.fromEntries(
            allNonDeletedTournaments.map((t) => {
              const hasCreds = Boolean(t.roomId && t.roomPassword);
              const effectiveStatus = computeEffectiveRoomStatus(
                t.roomStatus,
                t.roomPublishAt,
                hasCreds
              );
              return [
                t.id,
                {
                  tournamentId: t.id,
                  roomId: t.roomId || '',
                  roomPassword: t.roomPassword || '',
                  roomStatus: effectiveStatus,
                  roomPublishAt: t.roomPublishAt || null,
                  hasCredentialsSet: hasCreds,
                  updatedAt: t.updatedAt,
                },
              ];
            })
          )
        : undefined,
      matches: can('05', '07', '08')
        ? activeMatchesList.map((m) =>
            can('05') ? m : { ...m, roomId: '', roomPassword: '' }
          )
        : [],
      unresolvedCompletedMatches: can('07', '08', '12') ? unresolvedCompletedMatches : [],
      matchHistory: can('07', '08', '12')
        ? [...(db.match_history || [])].filter((mh) => !mh.isDeleted).sort(
            (a, b) =>
              new Date(b.publishedAt || b.completedAt).getTime() -
              new Date(a.publishedAt || a.completedAt).getTime()
          )
        : [],
      registrations: can('04', '05', '08', '09', '10', '12') ? activeRegistrations : [],
      allRegistrations: can('04', '05', '08', '09', '10', '12') ? allNonDeletedRegistrations : [],
      results: can('08', '10', '12')
        ? db.results.filter((r) => !r.isDeleted && activeMatchIds.has(r.matchId))
        : [],
      payments: can('09', '10', '12') ? db.payments : [],
      disputes: can('14') ? db.disputes.filter((d) => !d.isDeleted) : [],
      tickets: can('14') ? db.support_tickets.filter((t) => !t.isDeleted) : [],
      teams: can('14', '10') ? db.teams.filter((tm) => !tm.isDeleted) : [],
      announcements: can('11') ? db.announcements.filter((a) => !a.isDeleted) : [],
      matchPairings: can('07') ? db.match_pairings.filter((p) => activeTourIds.has(p.tournamentId)) : [],
      matchKillRecords: can('07', '08', '09', '12') ? (db.match_kill_records || []).filter((kr) => activeMatchIds.has(kr.matchId)) : [],
      bracketMatches: can('07', '08', '12') ? (db.bracket_matches || []).filter((bm) => !bm.isDeleted && activeTourIds.has(bm.tournamentId)) : [],
      sponsorMatches: can('03', '14', '12') ? sponsorList : [],
      trashRecords: can('01', '03', '04', '07', '08', '11', '14') ? (db.admin_trash || []) : [],
      replacementRequests: can('04', '10', '12') ? (db.replacement_requests || []) : [],
      prizeDistributions: can('06', '08', '09', '12') ? (db.prize_distributions || []) : [],
      pairingChangeApprovals:
        actor.isOwner || can('07')
          ? (db.pairing_change_approvals || []).map((a) => ({
              id: a.id,
              tournamentId: a.tournamentId,
              pairingId: a.pairingId,
              reason: a.reason,
              approvedByEmail: a.approvedByEmail,
              expiresAt: a.expiresAt,
              usedAt: a.usedAt,
              usedByAdminId: a.usedByAdminId,
              status: a.usedAt
                ? ('Consumed' as const)
                : Date.now() > a.expiresAt && a.status === 'Active'
                ? ('Expired' as const)
                : a.status,
              createdAt: a.createdAt,
            }))
          : [],
      auditLogs: can('13', '02') ? db.audit_logs.slice(0, 150) : [],
      refundRequests: can('09', '10', '12') ? (db.refund_requests || []) : [],
      withdrawalRequests: can('09', '10', '12')
        ? (db.withdrawal_requests || []).map((w) => maskWithdrawalForPlayer(w))
        : [],
      walletTransactions: can('09', '12') ? (db.wallet_transactions || []).slice(0, 200) : [],
      wallets: can('09', '10', '12') ? (db.wallets || []) : [],
      adminFundings: can('09', '12') ? (db.admin_fundings || []).slice(0, 200) : [],
      matchWinningAllocations: can('08', '09', '12') ? (db.match_winning_allocations || []) : [],
      financialDisputes: can('09', '14') ? (db.financial_disputes || []) : [],
      walletFraudAlerts: can('09', '01', '12') ? (db.wallet_fraud_alerts || []) : [],
      walletIdentityHistory: can('09', '10', '12') ? (db.wallet_identity_history || []).slice(0, 150) : [],
      unpaidWinningReport: can('08', '09', '12') ? computeMatchUnpaidWinningReport(db) : null,
      financialReconciliation: can('09', '12') ? computeFinancialReconciliation(db) : null,
      duplicateUtrGroups: can('09', '12') ? detectDuplicateUtrReferences(db).groups : [],
      settings: sanitizeAdminSettingsForActor(db, actor.isOwner),
      systemStatus: getPublicSystemStatus(db),
      supportSettings: db.support_settings || buildDefaultSupportSettings(),
      paymentSettings: db.payment_settings || buildDefaultPaymentSettings(),
      adsenseSettings: db.adsense_settings || buildDefaultAdSenseSettings(),
      gameModules: db.game_modules || DEFAULT_GAME_MODULES,
      admins: actor.isOwner
        ? db.admin_accounts.map(sanitizeAdmin)
        : [sanitizeAdmin(actor)],
    });
  });

  router.patch('/admin/support-settings', requireAdmin, requireAdminSection('14'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const current = db.support_settings || buildDefaultSupportSettings();
    const {
      supportPhone,
      whatsappNumber,
      supportEmail,
      whatsappEnabled,
      supportMessage,
    } = req.body as Partial<typeof current>;

    if (typeof supportPhone === 'string') {
      const clean = supportPhone.trim().slice(0, 24);
      current.supportPhone = clean;
    }
    if (typeof whatsappNumber === 'string') {
      current.whatsappNumber = whatsappNumber.trim().slice(0, 24);
    }
    if (typeof supportEmail === 'string') {
      const cleanEmail = supportEmail.trim().slice(0, 120);
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Invalid Support Email address format.' });
        return;
      }
      current.supportEmail = cleanEmail;
    }
    if (typeof whatsappEnabled === 'boolean') {
      current.whatsappEnabled = whatsappEnabled;
    }
    if (typeof supportMessage === 'string') {
      current.supportMessage = supportMessage.trim().slice(0, 500);
    }
    current.updatedAt = new Date().toISOString();
    current.updatedBy = req.currentAdmin!.email;
    db.support_settings = current;

    addAuditLog(
      db,
      req.currentUser!,
      'UPDATE_SUPPORT_SETTINGS',
      'platform_settings',
      'support',
      `Updated Contact Support settings (WhatsApp=${current.whatsappEnabled}, Email=${current.supportEmail || '-'})`
    );
    saveDb(db);
    res.json({ supportSettings: current });
  });

  router.patch('/admin/payment-settings', requireAdmin, requireAdminSection('06', '09'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const current = db.payment_settings || buildDefaultPaymentSettings();
    const {
      upiId,
      qrCodeUrl,
      paymentInstructions,
      upiPaymentEnabled,
    } = req.body as Partial<typeof current>;

    if (typeof upiId === 'string') {
      const cleanUpi = upiId.trim().slice(0, 100);
      if (!cleanUpi || !cleanUpi.includes('@')) {
        res.status(400).json({ error: 'Valid Merchant UPI ID (e.g. name@bank) is required.' });
        return;
      }
      current.upiId = cleanUpi;
    }
    if (typeof qrCodeUrl === 'string') {
      const cleanQr = qrCodeUrl.trim();
      if (cleanQr.length > 140000) {
        res.status(400).json({ error: 'QR Code image is too large. Please upload a smaller image (<= 95KB).' });
        return;
      }
      if (
        cleanQr &&
        !cleanQr.startsWith('data:image/') &&
        !cleanQr.startsWith('https://') &&
        !cleanQr.startsWith('http://') &&
        !cleanQr.startsWith('/')
      ) {
        res.status(400).json({ error: 'QR Code URL must be an image upload or valid https:// URL.' });
        return;
      }
      current.qrCodeUrl = cleanQr;
    }
    if (typeof paymentInstructions === 'string') {
      current.paymentInstructions = paymentInstructions.trim().slice(0, 600);
    }
    if (typeof upiPaymentEnabled === 'boolean') {
      current.upiPaymentEnabled = upiPaymentEnabled;
    }
    current.updatedAt = new Date().toISOString();
    current.updatedBy = req.currentAdmin!.email;
    db.payment_settings = current;

    addAuditLog(
      db,
      req.currentUser!,
      'UPDATE_PAYMENT_SETTINGS',
      'platform_settings',
      'payment',
      `Updated UPI Payment settings (UPI=${current.upiId}, Enabled=${current.upiPaymentEnabled}, HasQR=${Boolean(current.qrCodeUrl)})`
    );
    saveDb(db);
    res.json({ paymentSettings: current });
  });

  router.post('/admin/tournaments', requireAdmin, requireAdminSection('03'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const {
      title,
      gameId,
      description,
      mode,
      gameMode,
      entryType,
      entryFee,
      prizePool,
      prizeDistribution,
      paymentInstructions,
      maxSlots,
      map,
      published,
      registrationClosed,
      registrationOpenAt,
      registrationDeadline,
      startTime,
      roomPublishAt,
      roomRevealMinutesBefore,
      killPointValue,
      positionPoints,
      tieBreakers,
      rules,
      bannerUrl,
      leaderboardPublished,
      winningType,
      rewardPerKill,
      specificMatchRules,
    } = req.body as {
      title?: string;
      gameId?: string;
      description?: string;
      mode?: TournamentMode;
      gameMode?: Tournament['gameMode'];
      entryType?: 'Free' | 'Paid';
      entryFee?: number;
      prizePool?: number;
      prizeDistribution?: { first?: number; second?: number; third?: number; mvp?: number; extra?: ExtraRewardSplit[] };
      paymentInstructions?: string;
      maxSlots?: number;
      map?: Tournament['map'];
      published?: boolean;
      registrationClosed?: boolean;
      registrationOpenAt?: string;
      registrationDeadline?: string;
      startTime?: string;
      roomPublishAt?: string | null;
      roomRevealMinutesBefore?: number;
      killPointValue?: number;
      positionPoints?: Record<string, number>;
      tieBreakers?: TieBreakerRule[];
      rules?: string[];
      bannerUrl?: string;
      leaderboardPublished?: boolean;
      winningType?: 'BOOYAH_BASED' | 'KILL_BASED';
      rewardPerKill?: number;
      specificMatchRules?: string;
    };

    if (!title?.trim()) {
      res.status(400).json({ error: 'Tournament name is required.' });
      return;
    }

    // Admin must manually provide Tournament Start, Registration Open, and Registration Closing dates/times
    if (!startTime || Number.isNaN(new Date(startTime).getTime())) {
      res.status(400).json({ error: 'Valid manual Tournament Date & Start Time is required.' });
      return;
    }
    if (!registrationOpenAt || Number.isNaN(new Date(registrationOpenAt).getTime())) {
      res.status(400).json({ error: 'Valid manual Registration Opening Date & Time is required.' });
      return;
    }
    if (!registrationDeadline || Number.isNaN(new Date(registrationDeadline).getTime())) {
      res.status(400).json({ error: 'Valid manual Registration Closing Date & Time is required.' });
      return;
    }

    const startDate = new Date(startTime);
    const openDate = new Date(registrationOpenAt);
    const closeDate = new Date(registrationDeadline);
    if (openDate.getTime() > closeDate.getTime()) {
      res.status(400).json({ error: 'Registration Opening time cannot be after Registration Closing time.' });
      return;
    }

    let validRoomPublishIso: string | null = null;
    if (roomPublishAt && roomPublishAt.trim()) {
      const rp = new Date(roomPublishAt);
      if (Number.isNaN(rp.getTime())) {
        res.status(400).json({ error: 'Invalid Room ID Publishing Time.' });
        return;
      }
      validRoomPublishIso = rp.toISOString();
    }

    const finalEntryType: 'Free' | 'Paid' = entryType === 'Paid' ? 'Paid' : 'Free';
    const parsedEntryFee = Number(entryFee);
    if (finalEntryType === 'Paid' && (!Number.isFinite(parsedEntryFee) || parsedEntryFee <= 0)) {
      res.status(400).json({
        error: 'Paid tournaments require an explicit manual Entry Fee greater than ₹0.',
      });
      return;
    }

    // Section 3 & 4: Match Winning Type and Reward Per Kill validation
    const finalWinningType: 'BOOYAH_BASED' | 'KILL_BASED' =
      winningType === 'KILL_BASED' ? 'KILL_BASED' : 'BOOYAH_BASED';
    const parsedRewardPerKill = Number(rewardPerKill);
    if (finalWinningType === 'KILL_BASED' && (!Number.isFinite(parsedRewardPerKill) || parsedRewardPerKill <= 0)) {
      res.status(400).json({
        error: 'Valid Reward Per Kill greater than ₹0 is required when Kill-Based winning type is selected.',
      });
      return;
    }

    const pool = Number(prizePool);
    if (!Number.isFinite(pool) || pool < 0) {
      res.status(400).json({ error: 'Valid Prize Pool amount (₹0 or greater) is required.' });
      return;
    }

    const extraSplits: ExtraRewardSplit[] = Array.isArray(prizeDistribution?.extra)
      ? prizeDistribution.extra
          .filter((x) => x && typeof x.label === 'string' && x.label.trim())
          .slice(0, 8)
          .map((x) => ({ label: x.label.trim().slice(0, 40), amount: Math.max(0, Number(x.amount) || 0) }))
      : [];

    const resolvedWinnerPrize = Math.max(
      0,
      Number((req.body as Partial<Tournament>).winnerPrize ?? (prizeDistribution as Record<string, any>)?.winnerPrize ?? 0) || 0
    );

    const cleanDistribution = {
      first: Math.max(0, Number(prizeDistribution?.first ?? 0) || 0),
      second: Math.max(0, Number(prizeDistribution?.second ?? 0) || 0),
      third: Math.max(0, Number(prizeDistribution?.third ?? 0) || 0),
      mvp: Math.max(0, Number(prizeDistribution?.mvp ?? 0) || 0),
      winnerPrize: resolvedWinnerPrize,
      ...(extraSplits.length > 0 ? { extra: extraSplits } : {}),
    };

    const initialRules =
      rules && rules.length
        ? rules.map((r) => r.trim()).filter(Boolean)
        : ['Mobile devices only.', 'Matching Free Fire UID required.', 'Screenshot mandatory for verification.'];
    const initialRuleBlocks = buildRuleBlocksFromRules(initialRules);
    const initialRichText = buildRichTextFromBlocks(initialRuleBlocks);

    const gamesList = db.game_modules || DEFAULT_GAME_MODULES;
    const resolvedGame = gamesList.find((g) => g.id === (gameId || 'freefire')) || gamesList[0];

    const tour: Tournament = {
      id: generateId('trn'),
      title: title.trim(),
      gameId: resolvedGame.id,
      gameTitle: resolvedGame.name,
      description: description?.trim() || '',
      mode: mode || 'Squad',
      gameMode: gameMode || 'Battle Royale',
      entryType: finalEntryType,
      entryFee: finalEntryType === 'Paid' ? parsedEntryFee : 0,
      prizePool: pool,
      winnerPrize: resolvedWinnerPrize,
      prizeDistribution: cleanDistribution,
      paymentInstructions: paymentInstructions?.trim() || '',
      maxSlots: Math.max(2, Math.min(100, Number(maxSlots) || 12)),
      map: map || 'Bermuda',
      status: 'Upcoming',
      published: typeof published === 'boolean' ? published : true,
      registrationClosed: Boolean(registrationClosed),
      leaderboardPublished: typeof leaderboardPublished === 'boolean' ? leaderboardPublished : true,
      declaredWinners: null,
      registrationOpenAt: openDate.toISOString(),
      registrationDeadline: closeDate.toISOString(),
      startTime: startDate.toISOString(),
      roomPublishAt: validRoomPublishIso,
      roomRevealMinutesBefore: Math.max(1, Number(roomRevealMinutesBefore) || 15),
      killPointValue: Math.max(1, Number(killPointValue) || 1),
      winningType: finalWinningType,
      rewardPerKill: finalWinningType === 'KILL_BASED' ? parsedRewardPerKill : 0,
      specificMatchRules: typeof specificMatchRules === 'string' ? specificMatchRules.trim().slice(0, 4000) : undefined,
      positionPoints:
        positionPoints && typeof positionPoints === 'object'
          ? { ...DEFAULT_POSITION_POINTS, ...positionPoints }
          : { ...DEFAULT_POSITION_POINTS },
      tieBreakers: tieBreakers?.length ? tieBreakers : ['wins', 'kills', 'bestPlacement', 'earliestReg'],
      rules: initialRules,
      rulesPublished: true,
      rulesVersion: 1,
      rulesRequireAck: false,
      ruleBlocks: initialRuleBlocks,
      rulesRichText: initialRichText,
      rulesUpdatedAt: new Date().toISOString(),
      rulesUpdatedBy: req.currentUser!.ign,
      rulesHistory: [],
      featured: true,
      bannerUrl: bannerUrl?.trim() || '/src/assets/images/map_bermuda_tactical_1795014633740.jpg',
      createdBy: req.currentUser!.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.tournaments.unshift(tour);

    addAuditLog(
      db,
      req.currentUser!,
      'CREATE_TOURNAMENT',
      'tournament',
      tour.id,
      `Created ${tour.title} (${tour.mode}, ${tour.entryType === 'Paid' ? `₹${tour.entryFee}` : 'Free'}, published=${tour.published})`,
      { oldValue: 'None', newValue: `${tour.title} · Pool ₹${tour.prizePool} · Fee ₹${tour.entryFee}` }
    );
    saveDb(db);
    res.status(201).json({ tournament: tour });
  });

  router.get(
    '/admin/tournaments/:id/room-credentials',
    requireAdmin,
    requireAdminSection('05'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const tour = db.tournaments.find((t) => t.id === req.params.id && !t.isDeleted);
      if (!tour) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const hasCreds = Boolean(tour.roomId && tour.roomPassword);
      res.json({
        credentials: {
          tournamentId: tour.id,
          roomId: tour.roomId || '',
          roomPassword: tour.roomPassword || '',
          roomStatus: computeEffectiveRoomStatus(tour.roomStatus, tour.roomPublishAt, hasCreds),
          roomPublishAt: tour.roomPublishAt || null,
          hasCredentialsSet: hasCreds,
          updatedAt: tour.updatedAt,
        },
      });
    }
  );

  router.put(
    '/admin/tournaments/:id/room-credentials',
    requireAdmin,
    requireAdminSection('05'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const tour = db.tournaments.find((t) => t.id === req.params.id && !t.isDeleted);
      if (!tour) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const { roomId, roomPassword, roomPublishAt, mode } = req.body as {
        roomId?: string;
        roomPassword?: string;
        roomPublishAt?: string | null;
        mode?: 'publish_now' | 'schedule' | 'update_time' | 'unpublish';
      };

      const actionMode = mode || 'publish_now';
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const cleanRoomId = typeof roomId === 'string' ? roomId.trim() : tour.roomId || '';
      const cleanRoomPass =
        typeof roomPassword === 'string' ? roomPassword.trim() : tour.roomPassword || '';

      let parsedPublishAt: string | null = tour.roomPublishAt || null;
      if (roomPublishAt === null || roomPublishAt === '') {
        parsedPublishAt = null;
      } else if (typeof roomPublishAt === 'string' && roomPublishAt.trim()) {
        const d = new Date(roomPublishAt);
        if (Number.isNaN(d.getTime())) {
          res.status(400).json({ error: 'Invalid room release date/time provided.' });
          return;
        }
        parsedPublishAt = d.toISOString();
      }

      if (actionMode === 'publish_now') {
        if (cleanRoomId.length < 3 || cleanRoomId.length > 32) {
          res.status(400).json({ error: 'Custom Room ID must be between 3 and 32 characters.' });
          return;
        }
        if (cleanRoomPass.length < 2 || cleanRoomPass.length > 32) {
          res.status(400).json({ error: 'Room Password must be between 2 and 32 characters.' });
          return;
        }
        tour.roomId = cleanRoomId;
        tour.roomPassword = cleanRoomPass;
        tour.hasCredentialsSet = true;
        tour.roomStatus = 'Published';
        const effectivePublishIso =
          parsedPublishAt && new Date(parsedPublishAt).getTime() <= nowMs ? parsedPublishAt : nowIso;
        tour.roomPublishAt = effectivePublishIso;
        tour.roomUnlockAtMs = new Date(effectivePublishIso).getTime();
      } else if (actionMode === 'schedule') {
        if (cleanRoomId.length < 3 || cleanRoomId.length > 32) {
          res.status(400).json({ error: 'Custom Room ID must be between 3 and 32 characters.' });
          return;
        }
        if (cleanRoomPass.length < 2 || cleanRoomPass.length > 32) {
          res.status(400).json({ error: 'Room Password must be between 2 and 32 characters.' });
          return;
        }
        if (!parsedPublishAt) {
          res.status(400).json({ error: 'Please select a valid release date & time for scheduling.' });
          return;
        }
        const pubMs = new Date(parsedPublishAt).getTime();
        tour.roomId = cleanRoomId;
        tour.roomPassword = cleanRoomPass;
        tour.hasCredentialsSet = true;
        tour.roomPublishAt = parsedPublishAt;
        tour.roomUnlockAtMs = pubMs;
        tour.roomStatus = pubMs > nowMs ? 'Scheduled' : 'Published';
      } else if (actionMode === 'update_time') {
        if (!parsedPublishAt) {
          res.status(400).json({ error: 'Please select a valid release date & time.' });
          return;
        }
        const pubMs = new Date(parsedPublishAt).getTime();
        if (roomId !== undefined && cleanRoomId.length >= 3) tour.roomId = cleanRoomId;
        if (roomPassword !== undefined && cleanRoomPass.length >= 2) tour.roomPassword = cleanRoomPass;
        const hasCreds = Boolean(tour.roomId && tour.roomPassword);
        tour.hasCredentialsSet = hasCreds;
        tour.roomPublishAt = parsedPublishAt;
        tour.roomUnlockAtMs = pubMs;
        if (tour.roomStatus !== 'Unpublished' && hasCreds) {
          tour.roomStatus = pubMs > nowMs ? 'Scheduled' : 'Published';
        }
      } else if (actionMode === 'unpublish') {
        if (roomId !== undefined && cleanRoomId.length >= 3) tour.roomId = cleanRoomId;
        if (roomPassword !== undefined && cleanRoomPass.length >= 2) tour.roomPassword = cleanRoomPass;
        tour.hasCredentialsSet = Boolean(tour.roomId && tour.roomPassword);
        tour.roomStatus = 'Unpublished';
      } else {
        res.status(400).json({ error: 'Unsupported room credential update mode.' });
        return;
      }

      tour.updatedAt = nowIso;
      const hasCredsAfter = Boolean(tour.roomId && tour.roomPassword);
      const effectiveStatus = computeEffectiveRoomStatus(
        tour.roomStatus,
        tour.roomPublishAt,
        hasCredsAfter,
        nowMs
      );

      addAuditLog(
        db,
        req.currentUser!,
        actionMode === 'unpublish'
          ? 'ROOM_CREDENTIALS_UNPUBLISHED'
          : actionMode === 'update_time'
          ? 'ROOM_CREDENTIALS_TIME_UPDATED'
          : effectiveStatus === 'Scheduled'
          ? 'ROOM_CREDENTIALS_SCHEDULED'
          : 'ROOM_CREDENTIALS_PUBLISHED',
        'tournament',
        tour.id,
        `Room details updated for ${tour.title} (status=${effectiveStatus}, releaseAt=${tour.roomPublishAt || 'immediate'})`
      );
      saveDb(db);

      res.json({
        tournament: sanitizeTournamentForPublic(tour),
        credentials: {
          tournamentId: tour.id,
          roomId: tour.roomId || '',
          roomPassword: tour.roomPassword || '',
          roomStatus: effectiveStatus,
          roomPublishAt: tour.roomPublishAt || null,
          hasCredentialsSet: hasCredsAfter,
          updatedAt: tour.updatedAt,
        },
      });
    }
  );

  router.patch('/admin/tournaments/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tour = db.tournaments.find((t) => t.id === req.params.id);
    if (!tour) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const body = req.body as Partial<Tournament>;
    const bodyKeys = Object.keys(body).filter((k) => body[k as keyof Tournament] !== undefined);
    const pricingKeys = new Set(['entryType', 'entryFee', 'prizePool', 'prizeDistribution', 'paymentInstructions']);
    const scoringKeys = new Set(['leaderboardPublished', 'killPointValue', 'positionPoints', 'tieBreakers']);
    const slotKeys = new Set(['registrationClosed', 'maxSlots']);

    const needsSection03 = bodyKeys.some(
      (k) => !pricingKeys.has(k) && !scoringKeys.has(k) && !slotKeys.has(k)
    );
    const needsPricing = bodyKeys.some((k) => pricingKeys.has(k));
    const needsScoring = bodyKeys.some((k) => scoringKeys.has(k));
    const needsSlot = bodyKeys.some((k) => slotKeys.has(k));

    if (needsSection03 && !hasAdminSection(req.currentAdmin, '03')) {
      res.status(403).json({ error: 'Forbidden: Section 03 (Tournament Management) permission required.' });
      return;
    }
    if (needsPricing && !hasAdminSection(req.currentAdmin, '03', '06')) {
      res.status(403).json({ error: 'Forbidden: Section 03 or 06 (Prize Pool & Pricing Control) permission required.' });
      return;
    }
    if (needsScoring && !hasAdminSection(req.currentAdmin, '03', '08')) {
      res.status(403).json({ error: 'Forbidden: Section 03 or 08 (Results & Leaderboard) permission required.' });
      return;
    }
    if (needsSlot && !hasAdminSection(req.currentAdmin, '03', '04')) {
      res.status(403).json({ error: 'Forbidden: Section 03 or 04 (Slot Booking) permission required.' });
      return;
    }

    const oldSummary = `Status=${tour.status}, Published=${tour.published !== false}, Entry=${tour.entryType} ₹${tour.entryFee}, Pool=₹${tour.prizePool}, Slots=${tour.maxSlots}`;

    const {
      title,
      description,
      mode,
      gameMode,
      entryType,
      entryFee,
      prizePool,
      prizeDistribution,
      paymentInstructions,
      maxSlots,
      map,
      status,
      published,
      registrationClosed,
      registrationOpenAt,
      registrationDeadline,
      startTime,
      roomPublishAt,
      roomRevealMinutesBefore,
      killPointValue,
      positionPoints,
      tieBreakers,
      rules,
      bannerUrl,
      leaderboardPublished,
    } = body;

    if (typeof title === 'string' && title.trim()) tour.title = title.trim();
    if (typeof description === 'string') tour.description = description.trim();
    if (mode) tour.mode = mode;
    if (gameMode) tour.gameMode = gameMode;
    if (map) tour.map = map;
    if (status) {
      const allowedStatuses: TournamentStatus[] = ['Upcoming', 'Live', 'Paused', 'Completed', 'Cancelled'];
      if (!allowedStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid tournament status value.' });
        return;
      }
      recordTournamentStatusTransition(
        tour,
        status,
        req.currentAdmin!.email,
        `Updated via Admin Section 03 (${oldSummary})`
      );
    }
    if (typeof published === 'boolean') tour.published = published;
    if (typeof registrationClosed === 'boolean') tour.registrationClosed = registrationClosed;
    if (typeof leaderboardPublished === 'boolean') tour.leaderboardPublished = leaderboardPublished;
    if (typeof paymentInstructions === 'string') tour.paymentInstructions = paymentInstructions.trim();
    if (typeof bannerUrl === 'string' && bannerUrl.trim()) tour.bannerUrl = bannerUrl.trim();

    if (entryType) {
      tour.entryType = entryType;
      if (entryType === 'Free') tour.entryFee = 0;
    }
    if (typeof entryFee === 'number' && Number.isFinite(entryFee) && entryFee >= 0) {
      tour.entryFee = tour.entryType === 'Free' ? 0 : entryFee;
    }
    if (typeof prizePool === 'number' && Number.isFinite(prizePool) && prizePool >= 0) {
      tour.prizePool = prizePool;
    }

    // Winning Type, Reward Per Kill, and Specific Match Rules
    if (body.winningType) {
      if (body.winningType === 'KILL_BASED' || body.winningType === 'BOOYAH_BASED') {
        tour.winningType = body.winningType;
      }
    }
    if (typeof body.rewardPerKill === 'number' && Number.isFinite(body.rewardPerKill) && body.rewardPerKill >= 0) {
      tour.rewardPerKill = body.rewardPerKill;
    }
    if (tour.winningType === 'KILL_BASED' && (!tour.rewardPerKill || tour.rewardPerKill <= 0)) {
      res.status(400).json({ error: 'Valid Reward Per Kill greater than ₹0 is required for Kill-Based tournaments.' });
      return;
    }
    if (typeof body.specificMatchRules === 'string') {
      tour.specificMatchRules = body.specificMatchRules.trim().slice(0, 4000);
    }
    if (typeof body.winnerPrize === 'number' && Number.isFinite(body.winnerPrize) && body.winnerPrize >= 0) {
      tour.winnerPrize = Math.max(0, body.winnerPrize);
    }
    if (prizeDistribution && typeof prizeDistribution === 'object') {
      const nextExtra: ExtraRewardSplit[] | undefined = Array.isArray(prizeDistribution.extra)
        ? prizeDistribution.extra
            .filter((x) => x && typeof x.label === 'string' && x.label.trim())
            .slice(0, 8)
            .map((x) => ({ label: x.label.trim().slice(0, 40), amount: Math.max(0, Number(x.amount) || 0) }))
        : tour.prizeDistribution.extra;
      const nextWinnerPrize =
        typeof body.winnerPrize === 'number' && Number.isFinite(body.winnerPrize)
          ? Math.max(0, body.winnerPrize)
          : typeof prizeDistribution.winnerPrize === 'number' && Number.isFinite(prizeDistribution.winnerPrize)
          ? Math.max(0, prizeDistribution.winnerPrize)
          : tour.winnerPrize ?? tour.prizeDistribution.winnerPrize;
      if (typeof nextWinnerPrize === 'number') {
        tour.winnerPrize = nextWinnerPrize;
      }
      tour.prizeDistribution = {
        first: Math.max(0, Number(prizeDistribution.first ?? tour.prizeDistribution.first) || 0),
        second: Math.max(0, Number(prizeDistribution.second ?? tour.prizeDistribution.second) || 0),
        third: Math.max(0, Number(prizeDistribution.third ?? tour.prizeDistribution.third) || 0),
        mvp: Math.max(0, Number(prizeDistribution.mvp ?? tour.prizeDistribution.mvp) || 0),
        ...(typeof nextWinnerPrize === 'number' ? { winnerPrize: nextWinnerPrize } : {}),
        ...(nextExtra && nextExtra.length > 0 ? { extra: nextExtra } : {}),
      };
    }

    const prevStartTime = tour.startTime;
    const prevRegDeadline = tour.registrationDeadline;

    if (typeof startTime === 'string' && startTime.trim()) {
      const d = new Date(startTime);
      if (Number.isNaN(d.getTime())) {
        res.status(400).json({ error: 'Invalid Tournament Start Date/Time.' });
        return;
      }
      tour.startTime = d.toISOString();
    }
    if (typeof registrationOpenAt === 'string' && registrationOpenAt.trim()) {
      const d = new Date(registrationOpenAt);
      if (Number.isNaN(d.getTime())) {
        res.status(400).json({ error: 'Invalid Registration Opening Date/Time.' });
        return;
      }
      tour.registrationOpenAt = d.toISOString();
    }
    if (typeof registrationDeadline === 'string' && registrationDeadline.trim()) {
      const d = new Date(registrationDeadline);
      if (Number.isNaN(d.getTime())) {
        res.status(400).json({ error: 'Invalid Registration Closing Date/Time.' });
        return;
      }
      tour.registrationDeadline = d.toISOString();
    }
    if (roomPublishAt === null || roomPublishAt === '') {
      tour.roomPublishAt = null;
    } else if (typeof roomPublishAt === 'string' && roomPublishAt.trim()) {
      const d = new Date(roomPublishAt);
      if (Number.isNaN(d.getTime())) {
        res.status(400).json({ error: 'Invalid Room Publishing Date/Time.' });
        return;
      }
      tour.roomPublishAt = d.toISOString();
    }

    if (typeof roomRevealMinutesBefore === 'number' && roomRevealMinutesBefore >= 1) {
      tour.roomRevealMinutesBefore = roomRevealMinutesBefore;
    }
    if (typeof maxSlots === 'number' && maxSlots >= 2) {
      tour.maxSlots = maxSlots;
      promoteWaitlistIfSpace(db, tour.id);
    }
    if (typeof killPointValue === 'number' && killPointValue >= 1) {
      tour.killPointValue = killPointValue;
    }
    if (positionPoints && typeof positionPoints === 'object') {
      tour.positionPoints = { ...tour.positionPoints, ...positionPoints };
    }
    if (Array.isArray(tieBreakers) && tieBreakers.length > 0) tour.tieBreakers = tieBreakers;
    if (Array.isArray(rules)) tour.rules = rules.map((r) => r.trim()).filter(Boolean);
    tour.updatedAt = new Date().toISOString();

    const startTimeChanged = tour.startTime !== prevStartTime;
    const deadlineChanged = tour.registrationDeadline !== prevRegDeadline;

    if (status || startTimeChanged || deadlineChanged) {
      const regUserIds = new Set(
        db.registrations
          .filter((r) => r.tournamentId === tour.id && r.status !== 'Cancelled')
          .map((r) => r.userId)
      );
      const parts: string[] = [];
      if (status) parts.push(`Status changed to ${status}.`);
      if (startTimeChanged) {
        parts.push(`Start time updated to ${new Date(tour.startTime).toLocaleString()}.`);
      }
      if (deadlineChanged) {
        parts.push(`Registration deadline updated to ${new Date(tour.registrationDeadline).toLocaleString()}.`);
      }
      for (const uid of regUserIds) {
        db.notifications.unshift({
          id: generateId('not'),
          userId: uid,
          title:
            startTimeChanged || deadlineChanged
              ? `Schedule Updated — ${tour.title}`
              : `Tournament Update — ${tour.title}`,
          message: parts.join(' '),
          type: 'info',
          readBy: [],
          createdAt: new Date().toISOString(),
        });
      }
    }

    const newSummary = `Status=${tour.status}, Published=${tour.published !== false}, Entry=${tour.entryType} ₹${tour.entryFee}, Pool=₹${tour.prizePool}, Slots=${tour.maxSlots}`;

    addAuditLog(
      db,
      req.currentUser!,
      needsPricing && !needsSection03 ? 'UPDATE_PRICING_CONTROL' : 'UPDATE_TOURNAMENT',
      'tournament',
      tour.id,
      `Updated ${tour.title} (${newSummary})`,
      { oldValue: oldSummary, newValue: newSummary }
    );
    saveDb(db);
    void syncTournamentToFirestore(tour);
    res.json({ tournament: tour });
  });

  router.delete('/admin/tournaments/:id', requireAdmin, requireAdminSection('03'), requireRecentReauth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'tournament',
      originalId: req.params.id,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    void deleteTournamentFromFirestore(req.params.id);
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  router.post('/admin/tournaments/:id/matches', requireAdmin, requireAdminSection('05', '07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tour = db.tournaments.find((t) => t.id === req.params.id);
    if (!tour) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const {
      title,
      matchNumber,
      map,
      matchType,
      scheduledAt,
      roomPublishAt,
      roomId,
      roomPassword,
      status,
      announcement,
    } = req.body as {
      title?: string;
      matchNumber?: number;
      map?: string;
      matchType?: string;
      scheduledAt?: string;
      roomPublishAt?: string | null;
      roomId?: string;
      roomPassword?: string;
      status?: MatchStatus;
      announcement?: string;
    };

    if ((roomId?.trim() || roomPassword?.trim() || (status && ROOM_PUBLISHED_STATUSES.has(status))) && !hasAdminSection(req.currentAdmin, '05')) {
      res.status(403).json({ error: 'Forbidden: Section 05 (Room ID & Password Security) permission is required to set or release Room Credentials.' });
      return;
    }

    if (!title?.trim()) {
      res.status(400).json({ error: 'Match Name is required.' });
      return;
    }
    if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
      res.status(400).json({ error: 'Valid manual Match Date & Start Time is required.' });
      return;
    }

    let validRoomPublishAt: string | null = null;
    if (roomPublishAt && roomPublishAt.trim()) {
      const rp = new Date(roomPublishAt);
      if (Number.isNaN(rp.getTime())) {
        res.status(400).json({ error: 'Invalid Room Publishing Date & Time.' });
        return;
      }
      validRoomPublishAt = rp.toISOString();
    }

    const existingMatches = db.tournament_matches.filter((m) => m.tournamentId === tour.id);
    const maxNo = existingMatches.reduce((acc, m) => Math.max(acc, m.matchNumber), 0);
    const cleanMatchNumber =
      typeof matchNumber === 'number' && Number.isInteger(matchNumber) && matchNumber > 0
        ? matchNumber
        : maxNo + 1;

    const usedMatchNums = new Set(
      db.tournament_matches
        .map((m) => (m.matchCode && /^MATCH-(\d+)$/.test(m.matchCode) ? Number(m.matchCode.replace('MATCH-', '')) : 0))
        .filter((n) => n > 0)
    );
    let nextCodeSeq = 1;
    while (usedMatchNums.has(nextCodeSeq)) nextCodeSeq++;

    const match = {
      id: generateId('m'),
      matchCode: `MATCH-${String(nextCodeSeq).padStart(6, '0')}`,
      tournamentId: tour.id,
      matchNumber: cleanMatchNumber,
      title: title.trim(),
      map: map?.trim() || tour.map,
      matchType: matchType?.trim() || tour.gameMode || 'Battle Royale',
      scheduledAt: new Date(scheduledAt).toISOString(),
      roomPublishAt: validRoomPublishAt,
      status: (status || 'Upcoming') as MatchStatus,
      roomId: roomId?.trim() || '',
      roomPassword: roomPassword?.trim() || '',
      announcement: announcement?.trim() || '',
      updatedAt: new Date().toISOString(),
    };

    db.tournament_matches.push(match);
    if (tour.isArchived) {
      tour.isArchived = false;
      tour.resultsPublished = false;
    }
    if (
      ROOM_PUBLISHED_STATUSES.has(match.status) &&
      match.roomId &&
      match.roomPassword
    ) {
      const regs = db.registrations.filter(
        (r) =>
          r.tournamentId === match.tournamentId &&
          isEligibleForRoomAccess(tour, r).eligible
      );
      for (const r of regs) {
        db.notifications.unshift({
          id: generateId('not'),
          userId: r.userId,
          title: `Room Credentials Live — ${tour.title}`,
          message: `${match.title} is now ${match.status}. Open your Dashboard or Live Match Hub to view Room ID & Password.`,
          type: 'room',
          readBy: [],
          createdAt: new Date().toISOString(),
        });
      }
    }
    addAuditLog(
      db,
      req.currentUser!,
      'CREATE_MATCH',
      'tournament_match',
      match.id,
      `Created Match #${match.matchNumber}: ${match.title} (${tour.title})`,
      { oldValue: 'None', newValue: `${match.title} (${match.status})` }
    );
    saveDb(db);
    res.status(201).json({ match });
  });

  router.patch('/admin/matches/:matchId', requireAdmin, requireAdminSection('05', '07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const {
      title,
      matchNumber,
      map,
      matchType,
      roomId,
      roomPassword,
      roomPublishAt,
      status,
      announcement,
      scheduledAt,
    } = req.body as {
      title?: string;
      matchNumber?: number;
      map?: string;
      matchType?: string;
      roomId?: string;
      roomPassword?: string;
      roomPublishAt?: string | null;
      status?: MatchStatus;
      announcement?: string;
      scheduledAt?: string;
    };

    const modifiesRoom =
      roomId !== undefined ||
      roomPassword !== undefined ||
      roomPublishAt !== undefined ||
      (status !== undefined && (ROOM_PUBLISHED_STATUSES.has(status) || ROOM_PUBLISHED_STATUSES.has(match.status)));
    const modifiesSchedule =
      title !== undefined ||
      matchNumber !== undefined ||
      map !== undefined ||
      matchType !== undefined ||
      announcement !== undefined ||
      scheduledAt !== undefined;

    if (modifiesRoom && !hasAdminSection(req.currentAdmin, '05')) {
      res.status(403).json({ error: 'Forbidden: Section 05 (Room ID & Password Security) permission is required to manage Room Details.' });
      return;
    }
    if (modifiesSchedule && !hasAdminSection(req.currentAdmin, '07') && !hasAdminSection(req.currentAdmin, '05')) {
      res.status(403).json({ error: 'Forbidden: Section 07 permission required.' });
      return;
    }

    const oldSnap = `status=${match.status}, map=${match.map}, roomSet=${Boolean(match.roomId)}`;

    if (typeof title === 'string' && title.trim()) match.title = title.trim();
    if (typeof matchNumber === 'number' && Number.isInteger(matchNumber) && matchNumber > 0) {
      match.matchNumber = matchNumber;
    }
    if (typeof map === 'string' && map.trim()) match.map = map.trim();
    if (typeof matchType === 'string' && matchType.trim()) match.matchType = matchType.trim();
    if (typeof roomId === 'string') match.roomId = roomId.trim();
    if (typeof roomPassword === 'string') match.roomPassword = roomPassword.trim();
    if (status) match.status = status;
    if (typeof announcement === 'string') match.announcement = announcement.trim();
    if (typeof scheduledAt === 'string' && scheduledAt.trim()) {
      const parsed = new Date(scheduledAt);
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: 'Invalid Match Date & Start Time.' });
        return;
      }
      match.scheduledAt = parsed.toISOString();
    }
    if (roomPublishAt === null || roomPublishAt === '') {
      match.roomPublishAt = null;
    } else if (typeof roomPublishAt === 'string' && roomPublishAt.trim()) {
      const rp = new Date(roomPublishAt);
      if (Number.isNaN(rp.getTime())) {
        res.status(400).json({ error: 'Invalid Room Publishing Time.' });
        return;
      }
      match.roomPublishAt = rp.toISOString();
    }
    match.updatedAt = new Date().toISOString();

    if (
      ROOM_PUBLISHED_STATUSES.has(match.status) &&
      match.roomId &&
      match.roomPassword
    ) {
      const tour = db.tournaments.find((t) => t.id === match.tournamentId);
      const regs = tour
        ? db.registrations.filter(
            (r) =>
              r.tournamentId === match.tournamentId &&
              isEligibleForRoomAccess(tour, r).eligible
          )
        : [];
      for (const r of regs) {
        db.notifications.unshift({
          id: generateId('not'),
          userId: r.userId,
          title: `Room Credentials Live — ${tour?.title || 'Tournament'}`,
          message: `${match.title} is now ${match.status}. Open your Dashboard or Live Match Hub for your Room ID & Password.`,
          type: 'room',
          readBy: [],
          createdAt: new Date().toISOString(),
        });
      }
    }

    const newSnap = `status=${match.status}, map=${match.map}, roomSet=${Boolean(match.roomId)}`;
    addAuditLog(
      db,
      req.currentUser!,
      'UPDATE_MATCH_ROOM',
      'tournament_match',
      match.id,
      `Updated ${match.title} (${newSnap})`,
      { oldValue: oldSnap, newValue: newSnap }
    );
    saveDb(db);
    res.json({ match });
  });

  router.delete('/admin/matches/:matchId', requireAdmin, requireAdminSection('07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'match',
      originalId: req.params.matchId,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  // ---------------- KILL MATCH MANAGEMENT ROUTES (SECTIONS 7-15) ----------------
  // Read-only GET endpoint: never mutates DB or spawns duplicate records during polling/refresh
  router.get('/admin/kill-matches/:matchId/records', requireAdmin, requireAdminSection('07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId && !m.isDeleted);
    if (!match) {
      res.status(404).json({ error: 'Match or parent tournament not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === match.tournamentId && !t.isDeleted);
    if (!tournament) {
      res.status(404).json({ error: 'Match or parent tournament not found.' });
      return;
    }
    const records = (db.match_kill_records || []).filter((k) => k.matchId === match.id);
    res.json({ match, tournament, records });
  });

  router.post('/admin/kill-matches/:matchId/finish', requireAdmin, requireAdminSection('07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const nowIso = new Date().toISOString();
    match.finishedAt = nowIso;
    match.status = 'Completed';
    match.updatedAt = nowIso;
    ensureMatchKillRecords(db, match.id);
    addAuditLog(
      db,
      req.currentUser!,
      'FINISH_KILL_MATCH',
      'tournament_match',
      match.id,
      `Marked ${match.title} as Finished. Started 30-minute result preparation window.`
    );
    saveDb(db);
    res.json({ ok: true, match, finishedAt: match.finishedAt });
  });

  router.post('/admin/kill-matches/:matchId/kills', requireAdmin, requireAdminSection('07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { recordId, verifiedKills, note } = req.body as {
      recordId?: string;
      verifiedKills?: number;
      note?: string;
    };
    if (!recordId) {
      res.status(400).json({ error: 'recordId is required.' });
      return;
    }
    const result = updatePlayerKillCount(db, {
      matchId: req.params.matchId,
      recordId,
      verifiedKills: Number(verifiedKills),
      adminActor: req.currentAdmin!.email,
      note,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    saveDb(db);
    res.json(result);
  });

  router.post('/admin/kill-matches/:matchId/verify-proof', requireAdmin, requireAdminSection('07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { recordId, decision, feedback } = req.body as {
      recordId?: string;
      decision?: 'Approved' | 'Rejected' | 'Resubmission Required';
      feedback?: string;
    };
    if (!recordId || !decision) {
      res.status(400).json({ error: 'recordId and valid decision are required.' });
      return;
    }
    const result = verifyPlayerKillProof(db, {
      matchId: req.params.matchId,
      recordId,
      decision,
      feedback,
      adminActor: req.currentAdmin!.email,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    saveDb(db);
    res.json(result);
  });

  router.post('/admin/kill-matches/:matchId/publish-results', requireAdmin, requireAdminSection('07'), requireRecentReauth, async (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { overrideCountdown } = (req.body || {}) as { overrideCountdown?: boolean };
    const result = await publishKillMatchResultsAndCredit(db, {
      matchId: req.params.matchId,
      adminActor: req.currentAdmin!.email,
      overrideCountdown: Boolean(overrideCountdown),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, remainingSeconds: result.remainingSeconds });
      return;
    }
    saveDb(db);
    res.json(result);
  });

  router.post('/player/kill-matches/:matchId/proof', playerWriteLimiter, enforceArenaAvailability, requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { claimedKills, screenshotData } = req.body as {
      claimedKills?: number;
      screenshotData?: string;
    };
    if (screenshotData === undefined || claimedKills === undefined) {
      res.status(400).json({ error: 'claimedKills and screenshotData are required.' });
      return;
    }
    const result = submitPlayerKillProof(db, {
      matchId: req.params.matchId,
      userId: req.currentUser!.id,
      claimedKills: Number(claimedKills),
      screenshotData,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    saveDb(db);
    res.json(result);
  });

  router.get('/player/kill-matches/:matchId/record', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = req.currentUser!;
    const record = (db.match_kill_records || []).find(
      (k) =>
        k.matchId === req.params.matchId &&
        (k.userId === user.id || (user.ffUid && k.playerUid === user.ffUid))
    );
    res.json({ record: record || null });
  });

  // Record verified winner for a blind-paired fight and auto-generate next Knockout round
  router.post('/admin/pairings/:id/winner', requireAdmin, requireAdminSection('07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const pairing = db.match_pairings.find((p) => p.id === req.params.id);
    if (!pairing) {
      res.status(404).json({ error: 'Match pairing not found.' });
      return;
    }
    const { winnerTeamName } = req.body as { winnerTeamName?: string };
    if (
      !winnerTeamName ||
      (winnerTeamName !== pairing.teamAName && winnerTeamName !== pairing.teamBName)
    ) {
      res.status(400).json({ error: 'Winner must strictly be one of the two auto-paired teams.' });
      return;
    }

    pairing.status = 'Completed';
    pairing.winnerTeamName = winnerTeamName;

    addAuditLog(
      db,
      req.currentUser!,
      'RECORD_PAIRING_WINNER',
      'match_pairing',
      pairing.id,
      `${pairing.roundName} Match #${pairing.matchNumber}: ${winnerTeamName} defeated ${
        winnerTeamName === pairing.teamAName ? pairing.teamBName : pairing.teamAName
      }`
    );

    // Check if entire round for this tournament is complete and advance winners blindly
    const roundPairings = db.match_pairings.filter(
      (p) => p.tournamentId === pairing.tournamentId && p.roundName === pairing.roundName
    );
    const allComplete = roundPairings.length > 0 && roundPairings.every((p) => p.status === 'Completed');
    let nextRoundCreated: MatchPairing[] = [];

    if (allComplete && roundPairings.length >= 2) {
      const winnerNames = roundPairings
        .map((p) => p.winnerTeamName)
        .filter((w): w is string => Boolean(w));
      const winningRegs = db.registrations.filter(
        (r) =>
          r.tournamentId === pairing.tournamentId &&
          r.status === 'Confirmed' &&
          winnerNames.includes(r.teamName)
      );

      if (winningRegs.length >= 2) {
        const nextRoundName =
          winningRegs.length <= 2
            ? 'Grand Finals'
            : winningRegs.length <= 4
            ? 'Semi Finals'
            : 'Next Knockout Round';

        const alreadyExists = db.match_pairings.some(
          (p) => p.tournamentId === pairing.tournamentId && p.roundName === nextRoundName
        );
        if (!alreadyExists) {
          // Cryptographic blind shuffle of advancing winners
          const pool = [...winningRegs];
          for (let i = pool.length - 1; i > 0; i--) {
            const j = crypto.randomInt(0, i + 1);
            const tmp = pool[i];
            pool[i] = pool[j];
            pool[j] = tmp;
          }
          const digest = `auto-rng-${crypto.randomBytes(4).toString('hex')}`;
          const baseTime = Date.now() + 20 * 60000;
          let matchNo = 1;
          for (let i = 0; i < pool.length; i += 2) {
            const teamA = pool[i];
            const teamB = pool[i + 1] || null;
            const nextPairing: MatchPairing = {
              id: generateId('pair'),
              tournamentId: pairing.tournamentId,
              roundName: nextRoundName,
              matchNumber: matchNo,
              teamARegId: teamA.id,
              teamAName: teamA.teamName,
              teamASlot: teamA.slotNumber,
              teamBRegId: teamB ? teamB.id : null,
              teamBName: teamB ? teamB.teamName : 'BYE (Auto Advance)',
              teamBSlot: teamB ? teamB.slotNumber : null,
              scheduledTime: new Date(baseTime + (matchNo - 1) * 25 * 60000).toISOString(),
              status: teamB ? 'Scheduled' : 'Completed',
              winnerTeamName: teamB ? null : teamA.teamName,
              shuffleDigest: digest,
              generatedAt: new Date().toISOString(),
            };
            db.match_pairings.push(nextPairing);
            nextRoundCreated.push(nextPairing);
            matchNo++;
          }
        }
      }
    }

    saveDb(db);
    res.json({ pairing, nextRoundCreated });
  });

  // Advance completed blind-paired round into Next Knockout Round (cryptographic shuffle)
  router.post(
    '/admin/tournaments/:id/next-round',
    requireAdmin,
    requireAdminSection('07'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const tour = db.tournaments.find((t) => t.id === req.params.id);
      if (!tour) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }

      const tourPairings = db.match_pairings.filter((p) => p.tournamentId === tour.id);
      if (tourPairings.length === 0) {
        const initial = generateBlindPairings(db, tour.id, (req.body as { roundName?: string })?.roundName);
        if (initial.length === 0) {
          res.status(400).json({ error: 'Need at least 2 Confirmed teams to generate blind pairings.' });
          return;
        }
        addAuditLog(
          db,
          req.currentUser!,
          'GENERATE_NEXT_ROUND',
          'tournament',
          tour.id,
          `Generated Round 1 blind pairings (${initial.length} match(es)) for ${tour.title}`
        );
        saveDb(db);
        res.status(201).json({ nextRoundCreated: initial, roundName: initial[0].roundName });
        return;
      }

      // Inspect latest round in db.match_pairings for this tournament
      const roundOrder: string[] = [];
      for (const p of tourPairings) {
        if (!roundOrder.includes(p.roundName)) roundOrder.push(p.roundName);
      }
      const latestRoundName = roundOrder[roundOrder.length - 1];
      const latestRoundPairings = tourPairings.filter((p) => p.roundName === latestRoundName);
      const incomplete = latestRoundPairings.filter((p) => p.status !== 'Completed' || !p.winnerTeamName);
      if (incomplete.length > 0) {
        res.status(400).json({
          error: `Complete all ${incomplete.length} remaining match(es) in "${latestRoundName}" before generating the next round.`,
        });
        return;
      }

      const winnerNames = latestRoundPairings
        .map((p) => p.winnerTeamName)
        .filter((w): w is string => Boolean(w));
      const advancingRegs = db.registrations.filter(
        (r) =>
          r.tournamentId === tour.id &&
          r.status === 'Confirmed' &&
          winnerNames.includes(r.teamName)
      );

      if (advancingRegs.length < 2) {
        res.status(400).json({
          error:
            advancingRegs.length === 1
              ? `Tournament winner decided (${advancingRegs[0].teamName}). No further round needed.`
              : 'At least 2 advancing winning teams are required to generate the next round.',
        });
        return;
      }

      const requestedName = String((req.body as { roundName?: string })?.roundName || '').trim();
      let nextRoundName =
        requestedName ||
        (advancingRegs.length <= 2
          ? 'Grand Finals'
          : advancingRegs.length <= 4
          ? 'Semi Finals'
          : `Knockout Round ${roundOrder.length + 1}`);
      if (roundOrder.includes(nextRoundName)) {
        nextRoundName = `${nextRoundName} (${roundOrder.length + 1})`;
      }

      const pool = [...advancingRegs];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }

      const digest = `auto-rng-${crypto.randomBytes(4).toString('hex')}`;
      const baseTime = Date.now() + 20 * 60000;
      const nextRoundCreated: MatchPairing[] = [];
      let matchNo = 1;
      for (let i = 0; i < pool.length; i += 2) {
        const teamA = pool[i];
        const teamB = pool[i + 1] || null;
        const nextPairing: MatchPairing = {
          id: generateId('pair'),
          tournamentId: tour.id,
          roundName: nextRoundName,
          matchNumber: matchNo,
          teamARegId: teamA.id,
          teamAName: teamA.teamName,
          teamASlot: teamA.slotNumber,
          teamBRegId: teamB ? teamB.id : null,
          teamBName: teamB ? teamB.teamName : 'BYE (Auto Advance)',
          teamBSlot: teamB ? teamB.slotNumber : null,
          scheduledTime: new Date(baseTime + (matchNo - 1) * 25 * 60000).toISOString(),
          status: teamB ? 'Scheduled' : 'Completed',
          winnerTeamName: teamB ? null : teamA.teamName,
          shuffleDigest: digest,
          generatedAt: new Date().toISOString(),
        };
        db.match_pairings.push(nextPairing);
        nextRoundCreated.push(nextPairing);
        matchNo++;
      }

      addAuditLog(
        db,
        req.currentUser!,
        'GENERATE_NEXT_ROUND',
        'tournament',
        tour.id,
        `Advanced ${advancingRegs.length} winning teams from "${latestRoundName}" into "${nextRoundName}" (${digest})`
      );
      saveDb(db);
      res.status(201).json({ nextRoundCreated, roundName: nextRoundName });
    }
  );

  // Strictly Governed Pairing Override (Requires Reason + Owner Approval + One-Time Expiring Token + Section 07 + Immutable Audit Log)
  router.patch(
    '/admin/tournaments/:tournamentId/pairings/:pairingId',
    requireAdmin,
    requireAdminSection('07'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const pairing = db.match_pairings.find(
        (p) => p.id === req.params.pairingId && p.tournamentId === req.params.tournamentId
      );
      if (!pairing) {
        res.status(404).json({ error: 'Match pairing not found in this tournament.' });
        return;
      }

      const { reason, approvalCode, teamARegId, teamBRegId } = (req.body || {}) as {
        reason?: string;
        approvalCode?: string;
        teamARegId?: string;
        teamBRegId?: string | null;
      };

      const cleanReason = String(reason || '').trim();
      if (cleanReason.length < 8 || cleanReason.length > 300) {
        res.status(400).json({
          error: 'Pairing override requires an explicit written governance reason (minimum 8 characters).',
        });
        return;
      }

      const cleanCode = String(approvalCode || '').trim();
      if (!cleanCode) {
        res.status(403).json({
          error: 'Forbidden: A one-time Owner-issued Pairing Approval Code is strictly required.',
        });
        return;
      }

      const codeHash = crypto.createHash('sha256').update(cleanCode).digest('hex');
      const approvals = db.pairing_change_approvals || [];
      const tokenRecord = approvals.find(
        (a) =>
          a.tournamentId === req.params.tournamentId &&
          a.pairingId === req.params.pairingId &&
          a.oneTimeTokenHash === codeHash
      );

      if (!tokenRecord) {
        addAuditLog(
          db,
          req.currentUser!,
          'PAIRING_OVERRIDE_DENIED',
          'match_pairing',
          pairing.id,
          `Blocked pairing override attempt: Invalid or mismatched Owner approval code (Reason: ${cleanReason})`
        );
        saveDb(db);
        res.status(403).json({
          error: 'Forbidden: Invalid or mismatched Owner one-time pairing approval token.',
        });
        return;
      }

      if (tokenRecord.usedAt !== null || tokenRecord.status === 'Consumed' || tokenRecord.status === 'Revoked') {
        res.status(403).json({
          error: 'Forbidden: This Owner one-time pairing approval token has already been used or revoked.',
        });
        return;
      }

      if (Date.now() > tokenRecord.expiresAt || tokenRecord.status === 'Expired') {
        tokenRecord.status = 'Expired';
        saveDb(db);
        res.status(403).json({
          error: 'Forbidden: This Owner one-time pairing approval token has expired.',
        });
        return;
      }

      if (!teamARegId && teamBRegId === undefined) {
        res.status(400).json({ error: 'Provide teamARegId and/or teamBRegId to apply the approved pairing change.' });
        return;
      }

      const nextRegA = teamARegId
        ? db.registrations.find(
            (r) => r.id === teamARegId && r.tournamentId === pairing.tournamentId && r.status === 'Confirmed'
          )
        : db.registrations.find((r) => r.id === pairing.teamARegId);
      if (!nextRegA) {
        res.status(404).json({ error: 'Selected Team A must be a Confirmed registration in this tournament.' });
        return;
      }

      let nextRegB: Registration | null = null;
      if (teamBRegId === null) {
        nextRegB = null;
      } else if (typeof teamBRegId === 'string' && teamBRegId.trim()) {
        const foundB = db.registrations.find(
          (r) => r.id === teamBRegId && r.tournamentId === pairing.tournamentId && r.status === 'Confirmed'
        );
        if (!foundB) {
          res.status(404).json({ error: 'Selected Team B must be a Confirmed registration in this tournament.' });
          return;
        }
        nextRegB = foundB;
      } else if (pairing.teamBRegId) {
        nextRegB = db.registrations.find((r) => r.id === pairing.teamBRegId) || null;
      }

      if (nextRegB && nextRegA.id === nextRegB.id) {
        res.status(400).json({ error: 'Team A and Team B cannot be the same squad.' });
        return;
      }

      // Consume the one-time approval immediately so replay is impossible
      tokenRecord.usedAt = Date.now();
      tokenRecord.usedByAdminId = req.currentAdmin!.id;
      tokenRecord.status = 'Consumed';

      const prevSnap = `${pairing.teamAName} vs ${pairing.teamBName}`;
      pairing.teamARegId = nextRegA.id;
      pairing.teamAName = nextRegA.teamName;
      pairing.teamASlot = nextRegA.slotNumber;
      pairing.teamBRegId = nextRegB ? nextRegB.id : null;
      pairing.teamBName = nextRegB ? nextRegB.teamName : 'BYE (Auto Advance)';
      pairing.teamBSlot = nextRegB ? nextRegB.slotNumber : null;
      pairing.status = nextRegB ? 'Scheduled' : 'Completed';
      pairing.winnerTeamName = nextRegB ? null : nextRegA.teamName;
      pairing.shuffleDigest = `owner-approved-override-${tokenRecord.id}`;

      const newSnap = `${pairing.teamAName} vs ${pairing.teamBName}`;
      addAuditLog(
        db,
        req.currentUser!,
        'CONTROLLED_PAIRING_OVERRIDE',
        'match_pairing',
        pairing.id,
        `Owner-approved pairing update (Approval ${tokenRecord.id}, OwnerReason="${tokenRecord.reason}", AdminReason="${cleanReason}"): ${prevSnap} -> ${newSnap}`,
        { oldValue: prevSnap, newValue: newSnap }
      );

      const affectedUserIds = new Set<string>([nextRegA.userId]);
      if (nextRegB) affectedUserIds.add(nextRegB.userId);
      const nowIso = new Date().toISOString();
      for (const uid of affectedUserIds) {
        db.notifications.unshift({
          id: generateId('not'),
          userId: uid,
          title: `Match Pairing Updated (Owner Approved) — ${pairing.roundName}`,
          message: `Match #${pairing.matchNumber} updated with Owner authorization: ${newSnap}. Reason: ${cleanReason}`,
          type: 'warning',
          readBy: [],
          createdAt: nowIso,
        });
      }

      saveDb(db);
      res.json({ pairing, approvalUsed: tokenRecord.id });
    }
  );

  router.post('/admin/matches/:matchId/results', requireAdmin, requireAdminSection('08'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId && !m.isDeleted);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === match.tournamentId && !t.isDeleted);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const { registrationId, placement, kills, status } = req.body as {
      registrationId?: string;
      placement?: number;
      kills?: number;
      status?: 'Verified' | 'Pending';
    };

    const reg = db.registrations.find(
      (r) => !r.isDeleted && r.id === registrationId && r.tournamentId === tournament.id && r.status === 'Confirmed'
    );
    if (!reg) {
      res.status(404).json({ error: 'Confirmed registration not found for this tournament.' });
      return;
    }

    const placeNum = Number(placement);
    const killsNum = Number(kills);
    if (!Number.isInteger(placeNum) || placeNum < 1 || placeNum > 100) {
      res.status(400).json({ error: 'Placement must be between 1 and 100.' });
      return;
    }
    if (!Number.isInteger(killsNum) || killsNum < 0 || killsNum > 99) {
      res.status(400).json({ error: 'Kills must be a non-negative integer.' });
      return;
    }

    const finalStatus: 'Verified' | 'Pending' = status === 'Pending' ? 'Pending' : 'Verified';
    const kp = killsNum * tournament.killPointValue;
    const pp = tournament.positionPoints[String(placeNum)] ?? 0;
    const totalPoints = kp + pp;
    const nowIso = new Date().toISOString();
    const deterministicId = buildDeterministicResultId(match.id, reg.id);

    const existing = db.results.find(
      (r) => !r.isDeleted && r.matchId === match.id && (r.registrationId === reg.id || r.id === deterministicId)
    );

    if (existing) {
      const wasVerified = existing.status === 'Verified';
      const prevPlacement = existing.placement;
      const prevKills = existing.kills;
      const prevTotalPoints = existing.totalPoints;
      const oldSnap = `#${prevPlacement}, ${prevKills} kills = ${prevTotalPoints} pts (${existing.status})`;

      existing.placement = placeNum;
      existing.kills = killsNum;
      existing.killPoints = kp;
      existing.positionPoints = pp;
      existing.totalPoints = totalPoints;
      existing.status = finalStatus;
      existing.verifiedBy = finalStatus === 'Verified' ? req.currentUser!.id : null;
      existing.verifiedAt = finalStatus === 'Verified' ? nowIso : null;
      existing.rejectionReason = null;
      existing.rejectedAt = null;
      existing.rejectedBy = null;

      const player = db.users.find((u) => u.id === reg.userId);
      if (player) {
        if (wasVerified) {
          player.stats.matchesPlayed = Math.max(0, player.stats.matchesPlayed - 1);
          if (prevPlacement === 1) player.stats.wins = Math.max(0, player.stats.wins - 1);
          player.stats.kills = Math.max(0, player.stats.kills - prevKills);
          player.stats.totalPoints = Math.max(0, player.stats.totalPoints - prevTotalPoints);
        }
        if (finalStatus === 'Verified') {
          player.stats.matchesPlayed += 1;
          if (placeNum === 1) player.stats.wins += 1;
          player.stats.kills += killsNum;
          player.stats.totalPoints += totalPoints;
          if (placeNum === 1 && !player.badges.includes('Booyah Winner')) {
            player.badges.push('Booyah Winner');
          }
        }
        player.rankLevel = calculateRankLevel(player.stats.totalPoints);
      }

      addAuditLog(
        db,
        req.currentUser!,
        'ADMIN_UPSERT_RESULT',
        'result',
        existing.id,
        `Updated manual result for ${reg.teamName}: #${placeNum}, ${killsNum} kills = ${totalPoints} pts`,
        { oldValue: oldSnap, newValue: `#${placeNum}, ${killsNum} kills = ${totalPoints} pts (${finalStatus})` }
      );
      saveDb(db);
      res.json({ result: existing });
      return;
    }

    db.results = db.results.filter((r) => !(r.isDeleted && r.id === deterministicId));

    const newResult: MatchResult = {
      id: deterministicId,
      tournamentId: tournament.id,
      matchId: match.id,
      registrationId: reg.id,
      userId: reg.userId,
      teamName: reg.teamName,
      ign: reg.roster[0]?.ign || reg.captainName || reg.teamName,
      slotNumber: reg.slotNumber || 0,
      placement: placeNum,
      kills: killsNum,
      killPoints: kp,
      positionPoints: pp,
      totalPoints,
      screenshotData: null,
      status: finalStatus,
      verifiedBy: finalStatus === 'Verified' ? req.currentUser!.id : null,
      rejectionReason: null,
      submittedAt: nowIso,
      verifiedAt: finalStatus === 'Verified' ? nowIso : null,
    };

    db.results.unshift(newResult);

    if (finalStatus === 'Verified') {
      const player = db.users.find((u) => u.id === reg.userId);
      if (player) {
        player.stats.matchesPlayed += 1;
        if (placeNum === 1) player.stats.wins += 1;
        player.stats.kills += killsNum;
        player.stats.totalPoints += totalPoints;
        player.rankLevel = calculateRankLevel(player.stats.totalPoints);
        if (placeNum === 1 && !player.badges.includes('Booyah Winner')) {
          player.badges.push('Booyah Winner');
        }
      }
    }

    addAuditLog(
      db,
      req.currentUser!,
      'ADMIN_CREATE_RESULT',
      'result',
      newResult.id,
      `Entered result for ${reg.teamName}: #${placeNum}, ${killsNum} kills = ${totalPoints} pts (${finalStatus})`,
      { oldValue: 'None', newValue: `#${placeNum}, ${killsNum} kills = ${totalPoints} pts` }
    );
    saveDb(db);
    res.status(201).json({ result: newResult });
  });

  router.post('/admin/matches/:matchId/bulk-results', requireAdmin, requireAdminSection('08', '07'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const match = db.tournament_matches.find((m) => m.id === req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === match.tournamentId);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const body = (req.body || {}) as {
      entries?: Array<{ registrationId?: string; kills?: number; placement?: number }>;
      rewardPerKill?: number;
      markMatchCompleted?: boolean;
      publishLeaderboard?: boolean;
      markTournamentCompleted?: boolean;
    };
    const entriesRaw = Array.isArray(body.entries) ? body.entries : [];
    if (entriesRaw.length === 0) {
      res.status(400).json({ error: 'No player/slot kill entries provided.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const savedResults: MatchResult[] = [];
    const killVal = Number(tournament.killPointValue ?? 1) || 1;
    const posMap = tournament.positionPoints || DEFAULT_POSITION_POINTS;
    if (typeof body.rewardPerKill === 'number' && Number.isFinite(body.rewardPerKill) && body.rewardPerKill >= 0) {
      tournament.rewardPerKill = body.rewardPerKill;
    }

    for (let i = 0; i < entriesRaw.length; i++) {
      const raw = entriesRaw[i];
      const regId = String(raw.registrationId || '').trim();
      const reg = db.registrations.find((r) => r.id === regId && r.tournamentId === tournament.id);
      if (!reg) continue;
      const parsedKills = Number(raw.kills ?? 0);
      if (!Number.isFinite(parsedKills) || parsedKills < 0) {
        res.status(400).json({ error: `Invalid negative kills value for ${reg.teamName}.` });
        return;
      }
      const kills = Math.max(0, Math.min(100, Math.floor(parsedKills)));
      const placement = Math.max(1, Math.min(100, Math.floor(Number(raw.placement || i + 1))));
      const kp = Math.min(250, kills * killVal);
      const pp = tournament.winningType === 'KILL_BASED' ? 0 : (posMap[String(placement)] ?? 0);
      const totalPoints = Math.min(500, kp + pp);

      const existing = db.results.find((r) => r.matchId === match.id && r.registrationId === reg.id);
      if (existing) {
        existing.placement = placement;
        existing.kills = kills;
        existing.killPoints = kp;
        existing.positionPoints = pp;
        existing.totalPoints = totalPoints;
        existing.status = 'Verified';
        existing.verifiedBy = req.currentUser!.id;
        existing.rejectionReason = null;
        existing.verifiedAt = nowIso;
        savedResults.push(existing);
      } else {
        const created: MatchResult = {
          id: `res_${match.id}_${reg.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
          tournamentId: tournament.id,
          matchId: match.id,
          registrationId: reg.id,
          userId: reg.userId,
          teamName: reg.teamName,
          ign: reg.captainName || reg.roster?.[0]?.ign || reg.teamName,
          slotNumber: reg.slotNumber || 0,
          placement,
          kills,
          killPoints: kp,
          positionPoints: pp,
          totalPoints,
          screenshotData: null,
          status: 'Verified',
          verifiedBy: req.currentUser!.id,
          rejectionReason: null,
          submittedAt: nowIso,
          verifiedAt: nowIso,
        };
        db.results.unshift(created);
        savedResults.push(created);
      }
    }

    const markCompleted = body.markMatchCompleted !== false;
    const publishNow = body.publishLeaderboard !== false;

    if (markCompleted) {
      match.status = 'Completed';
      match.endedAt = match.endedAt || nowIso;
      match.finishedAt = match.finishedAt || nowIso;
    }
    match.killResultsPublished = publishNow;
    match.killResultsPublishedAt = publishNow ? nowIso : undefined;
    match.resultsPublished = publishNow;
    match.resultsPublishedAt = publishNow ? nowIso : undefined;
    match.updatedAt = nowIso;

    tournament.leaderboardPublished = publishNow;
    if (body.markTournamentCompleted) {
      tournament.status = 'Completed';
    }
    tournament.updatedAt = nowIso;

    let matchHistoryEntry: MatchHistoryEntry | null = null;
    if (markCompleted && publishNow) {
      const archiveRes = archiveCompletedMatchWithPublishedResults(db, {
        matchId: match.id,
        tournamentId: tournament.id,
        adminActor: req.currentAdmin!.email,
        publishedResults: savedResults,
        nowIso,
      });
      if (archiveRes.ok) {
        matchHistoryEntry = archiveRes.entry;
      }
    }

    addAuditLog(
      db,
      req.currentUser!,
      'MATCH_BULK_RESULTS_SAVED',
      'tournament_match',
      match.id,
      `Saved ${savedResults.length} bulk result(s) for ${match.title} (Published=${publishNow}, Completed=${markCompleted})`
    );
    saveDb(db);
    res.json({
      results: savedResults,
      match,
      tournament,
      matchHistoryEntry,
      rewardsCreditedCount: 0,
    });
  });

  router.patch('/admin/results/:id', requireAdmin, requireAdminSection('08'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const result = db.results.find((r) => r.id === req.params.id && !r.isDeleted);
    if (!result) {
      res.status(404).json({ error: 'Result submission not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === result.tournamentId);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const { status, placement, kills, rejectionReason } = req.body as {
      status: 'Verified' | 'Rejected';
      placement?: number;
      kills?: number;
      rejectionReason?: string;
    };

    const wasVerified = result.status === 'Verified';
    const prevPlacement = result.placement;
    const prevKills = result.kills;
    const prevTotalPoints = result.totalPoints;
    const oldSnap = `${result.status} (#${prevPlacement}, ${prevKills} kills = ${prevTotalPoints} pts)`;
    const nowIso = new Date().toISOString();

    if (typeof placement === 'number' && placement >= 1) result.placement = placement;
    if (typeof kills === 'number' && kills >= 0) result.kills = kills;
    result.killPoints = result.kills * tournament.killPointValue;
    result.positionPoints = tournament.positionPoints[String(result.placement)] ?? 0;
    result.totalPoints = result.killPoints + result.positionPoints;
    result.status = status;
    result.verifiedBy = req.currentUser!.id;
    result.verifiedAt = nowIso;
    result.rejectionReason = status === 'Rejected' ? rejectionReason?.trim() || 'Screenshot mismatch' : null;
    result.rejectedAt = status === 'Rejected' ? nowIso : null;
    result.rejectedBy = status === 'Rejected' ? req.currentAdmin!.email : null;

    const player = db.users.find((u) => u.id === result.userId);
    if (player) {
      if (wasVerified) {
        player.stats.matchesPlayed = Math.max(0, player.stats.matchesPlayed - 1);
        if (prevPlacement === 1) player.stats.wins = Math.max(0, player.stats.wins - 1);
        player.stats.kills = Math.max(0, player.stats.kills - prevKills);
        player.stats.totalPoints = Math.max(0, player.stats.totalPoints - prevTotalPoints);
      }
      if (status === 'Verified') {
        player.stats.matchesPlayed += 1;
        if (result.placement === 1) player.stats.wins += 1;
        player.stats.kills += result.kills;
        player.stats.totalPoints += result.totalPoints;
        if (result.placement === 1 && !player.badges.includes('Booyah Winner')) {
          player.badges.push('Booyah Winner');
        }
      }
      player.rankLevel = calculateRankLevel(player.stats.totalPoints);
    }

    db.notifications.unshift({
      id: generateId('not'),
      userId: result.userId,
      title: `Match Result ${status} — ${result.teamName}`,
      message:
        status === 'Verified'
          ? `Rank #${result.placement}, ${result.kills} kills (${result.totalPoints} pts) verified on the official leaderboard.`
          : `Submission rejected: ${result.rejectionReason}. Please re-submit clear proof.`,
      type: 'result',
      readBy: [],
      createdAt: nowIso,
    });

    const newSnap = `${status} (#${result.placement}, ${result.kills} kills = ${result.totalPoints} pts)`;
    addAuditLog(
      db,
      req.currentUser!,
      `RESULT_${status.toUpperCase()}`,
      'result',
      result.id,
      `${status} ${result.teamName} (#${result.placement}, ${result.kills} kills = ${result.totalPoints} pts)`,
      { oldValue: oldSnap, newValue: newSnap }
    );
    saveDb(db);
    res.json({ result });
  });

  router.delete('/admin/results/:id', requireAdmin, requireAdminSection('08'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'match_result',
      originalId: req.params.id,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  // Financial & UTR history deletion is strictly forbidden
  router.delete('/admin/payments/:id', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.status(403).json({
      error: 'Financial payment transactions, UTR verification history, wallet ledgers, and audit logs are protected and cannot be deleted.',
    });
  });

  router.patch('/admin/payments/:id', requireAdmin, requireAdminSection('09'), requireRecentReauth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    const { status, action, adminNote } = req.body as {
      status?: 'Verified' | 'Rejected' | 'Refunded';
      action?: 'Verified' | 'Rejected' | 'Refunded' | 'Request Resubmission';
      adminNote?: string;
    };

    const resolvedAction = action || status;
    if (!resolvedAction) {
      res.status(400).json({ error: 'Payment action/status is required.' });
      return;
    }

    const prevStatus = payment.status;
    const isResubmissionReq = resolvedAction === 'Request Resubmission';
    const nextPaymentStatus: 'Verified' | 'Rejected' | 'Refunded' = isResubmissionReq
      ? 'Rejected'
      : (resolvedAction as 'Verified' | 'Rejected' | 'Refunded');

    payment.status = nextPaymentStatus;
    payment.resubmissionAllowed = isResubmissionReq;
    payment.adminNote =
      adminNote?.trim() ||
      (isResubmissionReq
        ? 'Admin requested payment UTR re-submission'
        : `Processed by ${req.currentUser!.ign}`);
    const nowHistoryIso = new Date().toISOString();
    payment.updatedAt = nowHistoryIso;
    if (!Array.isArray(payment.verificationHistory)) {
      payment.verificationHistory = [];
    }
    payment.verificationHistory.push({
      timestamp: nowHistoryIso,
      status: resolvedAction,
      actor: req.currentUser!.ign,
      note: payment.adminNote,
    });

    const user = db.users.find((u) => u.id === payment.userId);
    const linkedReg = db.registrations.find((r) => r.paymentId === payment.id);

    if (nextPaymentStatus === 'Verified' && prevStatus !== 'Verified') {
      if (payment.type === 'Wallet Top-up' && user) {
        const { wallet } = ensurePlayerIdentityAndWallet(db, user);
        wallet.totalAdminFunding = Number(wallet.totalAdminFunding || 0) + Number(payment.amount || 0);
        applyWalletTransaction(db, {
          userId: user.id,
          type: 'ADMIN_CREDIT',
          amount: payment.amount,
          grossAmount: payment.amount,
          status: 'Completed',
          source: 'verified_wallet_topup',
          adminId: req.currentAdmin!.email,
          verificationStatus: 'Verified',
          referenceId: payment.id,
          referenceType: 'payment',
          description: `Verified Wallet Top-up (${payment.transactionRef})`,
          actor: req.currentAdmin!.email,
        });
      }
      if (payment.type === 'Entry Fee' && payment.gatewayMethod === 'Wallet' && user) {
        captureReservedEntryFee(db, {
          userId: user.id,
          tournamentId: payment.tournamentId || '',
          tournamentTitle: payment.tournamentTitle || 'Tournament',
          registrationId: linkedReg?.id || payment.id,
          paymentId: payment.id,
          amount: payment.amount,
          actor: req.currentAdmin!.email,
        });
      }
      if (payment.type === 'Entry Fee' && payment.tournamentId && linkedReg) {
        linkedReg.paymentStatus = 'Verified';
        linkedReg.resubmissionAllowed = false;

        // Legacy compatibility: older records created before Player Verification workflow lacked teamApproved
        const requiresTeamApproval =
          linkedReg.teamApproved !== undefined ||
          linkedReg.playerVerificationStatus !== undefined ||
          linkedReg.roster.some((p) => p.verificationStatus !== undefined);

        if (requiresTeamApproval) {
          if (linkedReg.status === 'Pending Payment') {
            linkedReg.status = 'Pending Verification';
          }
        } else if (linkedReg.status === 'Pending Payment' || linkedReg.status === 'Waitlisted') {
          const tour = db.tournaments.find((t) => t.id === payment.tournamentId);
          const confirmed = db.registrations.filter(
            (r) => r.tournamentId === payment.tournamentId && r.status === 'Confirmed'
          );
          const usedSlots = new Set(
            confirmed.map((r) => r.slotNumber).filter((s): s is number => s !== null)
          );
          let nextSlot = 1;
          const maxSlots = tour?.maxSlots || 12;
          while (usedSlots.has(nextSlot) && nextSlot <= maxSlots) nextSlot++;
          if (nextSlot <= maxSlots && confirmed.length < maxSlots) {
            linkedReg.status = 'Confirmed';
            linkedReg.slotNumber = nextSlot;
            const hasCompletedPairings = db.match_pairings.some(
              (p) => p.tournamentId === payment.tournamentId && p.status === 'Completed'
            );
            if (confirmed.length + 1 >= 2 && !hasCompletedPairings) {
              generateBlindPairings(db, payment.tournamentId);
            }
          } else {
            linkedReg.status = 'Waitlisted';
            linkedReg.slotNumber = null;
          }
        }
      }
    } else if (nextPaymentStatus === 'Refunded' && prevStatus !== 'Refunded' && user) {
      if (payment.type === 'Entry Fee' && payment.gatewayMethod === 'Wallet' && prevStatus === 'Pending') {
        releaseReservedEntryFee(db, {
          userId: user.id,
          tournamentId: payment.tournamentId || '',
          tournamentTitle: payment.tournamentTitle || 'Tournament',
          registrationId: linkedReg?.id || payment.id,
          paymentId: payment.id,
          amount: payment.amount,
          actor: req.currentAdmin!.email,
          reason: payment.adminNote || 'Admin payment refund/release',
        });
      } else {
        const { wallet } = ensurePlayerIdentityAndWallet(db, user);
        wallet.totalRefunds = Number(wallet.totalRefunds || 0) + Number(payment.amount || 0);
        applyWalletTransaction(db, {
          userId: user.id,
          type: 'ENTRY_FEE_REFUND',
          amount: payment.amount,
          grossAmount: payment.amount,
          status: 'Completed',
          source: 'admin_payment_refund',
          tournamentId: payment.tournamentId,
          adminId: req.currentAdmin!.email,
          verificationStatus: 'Verified',
          referenceId: payment.id,
          referenceType: 'payment_refund',
          description: `Admin payment refund (${payment.transactionRef})`,
          actor: req.currentAdmin!.email,
        });
      }
      if (linkedReg) linkedReg.paymentStatus = 'Refunded';
    } else if (nextPaymentStatus === 'Rejected') {
      if (payment.type === 'Entry Fee' && payment.gatewayMethod === 'Wallet' && prevStatus === 'Pending' && user) {
        releaseReservedEntryFee(db, {
          userId: user.id,
          tournamentId: payment.tournamentId || '',
          tournamentTitle: payment.tournamentTitle || 'Tournament',
          registrationId: linkedReg?.id || payment.id,
          paymentId: payment.id,
          amount: payment.amount,
          actor: req.currentAdmin!.email,
          reason: payment.adminNote || 'Wallet entry payment rejected',
        });
        payment.status = 'Refunded';
      }
      if (linkedReg) {
        linkedReg.paymentStatus = payment.gatewayMethod === 'Wallet' ? 'Refunded' : 'Rejected';
        if (isResubmissionReq && payment.gatewayMethod !== 'Wallet') {
          linkedReg.resubmissionAllowed = true;
          linkedReg.status = 'Pending Payment';
        } else {
          linkedReg.resubmissionAllowed = false;
          linkedReg.status = 'Cancelled';
          linkedReg.teamApproved = false;
          linkedReg.rejectionReason = payment.adminNote;
          linkedReg.slotNumber = null;
          if (payment.tournamentId) promoteWaitlistIfSpace(db, payment.tournamentId);
        }
      }
    }

    db.notifications.unshift({
      id: generateId('not'),
      userId: payment.userId,
      title: isResubmissionReq
        ? `Payment Re-submission Requested — ₹${payment.amount}`
        : `Payment ${nextPaymentStatus} — ₹${payment.amount}`,
      message: isResubmissionReq
        ? `UTR ${payment.transactionRef} could not be verified (${payment.adminNote}). Open Player Dashboard to submit a corrected UTR.`
        : nextPaymentStatus === 'Verified' && linkedReg && linkedReg.status === 'Pending Verification'
        ? `UPI Payment (Ref: ${payment.transactionRef}) is Verified. Awaiting Player Verification & final Team Approval.`
        : `${payment.type} (Ref: ${payment.transactionRef}) marked as ${nextPaymentStatus}.`,
      type: 'payment',
      readBy: [],
      createdAt: new Date().toISOString(),
    });

    addAuditLog(
      db,
      req.currentUser!,
      isResubmissionReq ? 'PAYMENT_RESUBMISSION_REQUESTED' : `PAYMENT_${nextPaymentStatus.toUpperCase()}`,
      'payment',
      payment.id,
      `Marked ${payment.type} ₹${payment.amount} (${payment.transactionRef}) as ${resolvedAction}`,
      { oldValue: `status=${prevStatus}`, newValue: `status=${resolvedAction}` }
    );
    saveDb(db);
    res.json({ payment, registration: linkedReg || null });
  });

  router.get('/admin/payments/export', requireAdmin, requireAdminSection('09', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = 'PaymentID,PlayerIGN,Squad,Type,AmountINR,Method,TransactionRef,Tournament,Status,AdminNote,CreatedAt,UpdatedAt\n';
    const rows = db.payments
      .map((p) =>
        [
          esc(p.id),
          esc(p.userIgn),
          esc(p.squadName || '-'),
          esc(p.type),
          p.amount,
          esc(p.gatewayMethod),
          esc(p.transactionRef),
          esc(p.tournamentTitle || '-'),
          esc(p.status),
          esc(p.adminNote || '-'),
          esc(p.createdAt),
          esc(p.updatedAt),
        ].join(',')
      )
      .join('\n');

    addAuditLog(
      db,
      req.currentUser!,
      'EXPORT_PAYMENTS_REPORT',
      'payment',
      'all',
      `Exported ${db.payments.length} payment transaction records CSV`
    );
    saveDb(db);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="booyah-arena-payments.csv"');
    res.send(header + rows);
  });

  router.patch('/admin/disputes/:id', requireAdmin, requireAdminSection('14'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const dispute = db.disputes.find((d) => d.id === req.params.id);
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }
    const { status, resolutionNote } = req.body as {
      status: 'Under Review' | 'Resolved' | 'Dismissed';
      resolutionNote?: string;
    };
    const prevStatus = dispute.status;
    dispute.status = status;
    dispute.resolutionNote = resolutionNote?.trim() || null;
    dispute.updatedAt = new Date().toISOString();

    db.notifications.unshift({
      id: generateId('not'),
      userId: dispute.reportedByUserId,
      title: `Dispute ${status}`,
      message: dispute.resolutionNote || `Your ${dispute.type} ticket has been updated to ${status}.`,
      type: 'warning',
      readBy: [],
      createdAt: new Date().toISOString(),
    });

    addAuditLog(
      db,
      req.currentUser!,
      'RESOLVE_DISPUTE',
      'dispute',
      dispute.id,
      `${status}: ${dispute.resolutionNote || ''}`,
      { oldValue: `status=${prevStatus}`, newValue: `status=${status}` }
    );
    saveDb(db);
    res.json({ dispute });
  });

  router.delete('/admin/disputes/:id', requireAdmin, requireAdminSection('14'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'dispute',
      originalId: req.params.id,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  router.patch('/admin/players/:id', requireAdmin, requireAdminSection('10'), requireRecentReauth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const player = db.users.find((u) => u.id === req.params.id);
    if (!player) {
      res.status(404).json({ error: 'Player not found.' });
      return;
    }
    const { status, addBadge } = req.body as { status?: 'active' | 'suspended'; addBadge?: string };
    const prevStatus = player.status;
    if (status) player.status = status;
    if (addBadge && !player.badges.includes(addBadge)) player.badges.push(addBadge);

    addAuditLog(
      db,
      req.currentUser!,
      'UPDATE_PLAYER',
      'user',
      player.id,
      `Player ${player.ign} -> status=${player.status}`,
      { oldValue: `status=${prevStatus}`, newValue: `status=${player.status}` }
    );
    saveDb(db);
    res.json({ player: sanitizeUser(player) });
  });

  router.post(
    '/admin/players/:id/verify',
    requireAdmin,
    requireAdminSection('10'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const player = db.users.find((u) => u.id === req.params.id);
      if (!player) {
        res.status(404).json({ error: 'Player not found.' });
        return;
      }
      const { status, note } = (req.body || {}) as {
        status?: 'Verified' | 'Rejected' | 'Pending';
        note?: string;
      };
      if (status !== 'Verified' && status !== 'Rejected' && status !== 'Pending') {
        res.status(400).json({ error: 'Verification status must be Verified, Rejected, or Pending.' });
        return;
      }
      const prev = player.profileVerification || 'Pending';
      player.profileVerification = status;
      player.profileVerificationNote = note?.trim() || null;
      if (status === 'Verified' && !player.badges.includes('Verified Profile')) {
        player.badges.push('Verified Profile');
      }
      if (status === 'Rejected') {
        player.badges = player.badges.filter((b) => b !== 'Verified Profile');
      }

      db.notifications.unshift({
        id: generateId('not'),
        userId: player.id,
        title: `Player Profile Verification: ${status}`,
        message:
          player.profileVerificationNote ||
          (status === 'Verified'
            ? 'Your BOOYAH ARENA player profile and Free Fire UID have been verified.'
            : `Your profile verification status changed to ${status}.`),
        type: status === 'Rejected' ? 'warning' : 'info',
        readBy: [],
        createdAt: new Date().toISOString(),
      });

      addAuditLog(
        db,
        req.currentUser!,
        'VERIFY_PLAYER_PROFILE',
        'user',
        player.id,
        `Player ${player.ign} profile verification -> ${status}`,
        { oldValue: prev, newValue: status }
      );
      saveDb(db);
      res.json({ player: sanitizeUser(player) });
    }
  );

  router.patch(
    '/admin/teams/:id',
    requireAdmin,
    requireAdminSection('10', '14'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const team = db.teams.find((t) => t.id === req.params.id);
      if (!team) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      const { name, tag, mode } = (req.body || {}) as {
        name?: string;
        tag?: string;
        mode?: 'Duo' | 'Squad';
      };
      const prev = `[${team.tag}] ${team.name} (${team.mode})`;
      if (typeof name === 'string' && name.trim().length >= 3) {
        team.name = name.trim().slice(0, 28);
      }
      if (typeof tag === 'string' && tag.trim().length >= 2) {
        team.tag = tag.trim().toUpperCase().slice(0, 5);
      }
      if (mode === 'Duo' || mode === 'Squad') {
        team.mode = mode;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'ADMIN_EDIT_TEAM',
        'team',
        team.id,
        `Updated team ${team.name}`,
        { oldValue: prev, newValue: `[${team.tag}] ${team.name} (${team.mode})` }
      );
      saveDb(db);
      res.json({ team });
    }
  );

  router.delete(
    '/admin/teams/:id/members/:userId',
    requireAdmin,
    requireAdminSection('10', '14'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const team = db.teams.find((t) => t.id === req.params.id);
      if (!team) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      if (req.params.userId === team.captainId) {
        res.status(400).json({ error: 'Cannot remove the team captain from team roster.' });
        return;
      }
      const member = team.members.find((m) => m.userId === req.params.userId);
      if (!member) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }
      team.members = team.members.filter((m) => m.userId !== req.params.userId);
      addAuditLog(
        db,
        req.currentUser!,
        'ADMIN_REMOVE_TEAM_MEMBER',
        'team',
        team.id,
        `Removed ${member.ign} (${member.ffUid}) from team "${team.name}"`
      );
      saveDb(db);
      res.json({ team });
    }
  );

  router.delete('/admin/teams/:id', requireAdmin, requireAdminSection('10', '14'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'team',
      originalId: req.params.id,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  // Prize Distribution Recording (Section 08/09)
  router.post(
    '/admin/tournaments/:id/prize-distributions',
    requireAdmin,
    requireAdminSection('08', '09'),
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const tournament = db.tournaments.find((t) => t.id === req.params.id);
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const {
        userId,
        recipientTeam,
        recipientIgn,
        placementLabel,
        amount,
        payoutMethod,
        transactionRef,
        status,
        note,
      } = (req.body || {}) as {
        userId?: string;
        recipientTeam?: string;
        recipientIgn?: string;
        placementLabel?: string;
        amount?: number;
        payoutMethod?: 'Wallet Credit' | 'UPI Payout' | 'Manual Record';
        transactionRef?: string;
        status?: 'Pending' | 'Distributed' | 'Cancelled';
        note?: string;
      };

      const cleanTeam = String(recipientTeam || '').trim();
      const cleanPlacement = String(placementLabel || '1st Place').trim();
      const amt = Number(amount);
      if (!cleanTeam || !Number.isFinite(amt) || amt <= 0 || amt > 10_000_000) {
        res.status(400).json({ error: 'Valid recipient team and prize amount > 0 are required.' });
        return;
      }

      const method: PrizeDistributionRecord['payoutMethod'] =
        payoutMethod === 'Wallet Credit' || payoutMethod === 'UPI Payout'
          ? payoutMethod
          : 'Manual Record';
      const finalStatus: PrizeDistributionRecord['status'] =
        status === 'Distributed' || status === 'Cancelled' ? status : 'Pending';

      let matchedUser = userId ? db.users.find((u) => u.id === userId) : undefined;
      if (!matchedUser && recipientIgn) {
        matchedUser = db.users.find(
          (u) => u.ign.toLowerCase() === recipientIgn.trim().toLowerCase()
        );
      }
      if (!matchedUser) {
        const reg = db.registrations.find(
          (r) =>
            r.tournamentId === tournament.id &&
            r.status === 'Confirmed' &&
            r.teamName.toLowerCase() === cleanTeam.toLowerCase()
        );
        if (reg) matchedUser = db.users.find((u) => u.id === reg.userId);
      }

      const nowIso = new Date().toISOString();
      const txRef =
        String(transactionRef || '').trim() ||
        `PRZ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      const record: PrizeDistributionRecord = {
        id: generateId('prz'),
        tournamentId: tournament.id,
        tournamentTitle: tournament.title,
        userId: matchedUser?.id || null,
        recipientTeam: cleanTeam,
        recipientIgn: String(recipientIgn || matchedUser?.ign || cleanTeam).trim(),
        placementLabel: cleanPlacement,
        amount: amt,
        payoutMethod: method,
        transactionRef: txRef,
        status: finalStatus,
        note: note?.trim() || null,
        recordedBy: req.currentAdmin!.email,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (!Array.isArray(db.prize_distributions)) db.prize_distributions = [];
      db.prize_distributions.unshift(record);

      if (finalStatus === 'Distributed') {
        if (method === 'Wallet Credit' && matchedUser) {
          applyWalletTransaction(db, {
            userId: matchedUser.id,
            type: 'prize_credit',
            amount: amt,
            referenceId: record.id,
            referenceType: 'prize_distribution',
            description: `${cleanPlacement} prize payout for ${tournament.title}`,
            actor: req.currentAdmin!.email,
          });
        }
        if (matchedUser) {
          db.payments.unshift({
            id: generateId('pay'),
            userId: matchedUser.id,
            userIgn: matchedUser.ign,
            squadName: cleanTeam,
            type: 'Prize Payout',
            amount: amt,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            transactionRef: txRef,
            gatewayMethod: method === 'Wallet Credit' ? 'Wallet' : method === 'UPI Payout' ? 'UPI' : 'System',
            status: 'Verified',
            adminNote: `Prize distribution (${cleanPlacement}) recorded by ${req.currentUser!.ign}`,
            verificationHistory: [
              {
                timestamp: nowIso,
                status: 'Verified',
                actor: req.currentUser!.ign,
                note: `Prize payout (${cleanPlacement} · ${method})`,
              },
            ],
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          db.notifications.unshift({
            id: generateId('not'),
            userId: matchedUser.id,
            title: `Prize Payout Recorded — ₹${amt}`,
            message: `${cleanPlacement} prize (₹${amt}) for ${tournament.title} has been distributed via ${method} (Ref: ${txRef}).`,
            type: 'payment',
            readBy: [],
            createdAt: nowIso,
          });
        }
      }

      addAuditLog(
        db,
        req.currentUser!,
        'RECORD_PRIZE_DISTRIBUTION',
        'prize_distribution',
        record.id,
        `${tournament.title} · ${cleanPlacement}: ₹${amt} to ${cleanTeam} (${method}, ${finalStatus})`
      );
      saveDb(db);
      res.status(201).json({ prizeDistribution: record });
    }
  );

  router.patch(
    '/admin/prize-distributions/:id',
    requireAdmin,
    requireAdminSection('08', '09'),
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const record = (db.prize_distributions || []).find((p) => p.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Prize distribution record not found.' });
        return;
      }
      const { status, transactionRef, note } = (req.body || {}) as {
        status?: PrizeDistributionRecord['status'];
        transactionRef?: string;
        note?: string;
      };
      if (!status || !['Pending', 'Distributed', 'Cancelled'].includes(status)) {
        res.status(400).json({ error: 'Valid prize distribution status is required.' });
        return;
      }
      const prevStatus = record.status;
      record.status = status;
      if (transactionRef?.trim()) record.transactionRef = transactionRef.trim();
      if (typeof note === 'string') record.note = note.trim() || null;
      const nowIso = new Date().toISOString();
      record.updatedAt = nowIso;

      if (status === 'Distributed' && prevStatus !== 'Distributed' && record.userId) {
        const matchedUser = db.users.find((u) => u.id === record.userId);
        if (matchedUser) {
          if (record.payoutMethod === 'Wallet Credit') {
            applyWalletTransaction(db, {
              userId: matchedUser.id,
              type: 'prize_credit',
              amount: record.amount,
              referenceId: record.id,
              referenceType: 'prize_distribution',
              description: `${record.placementLabel} prize payout for ${record.tournamentTitle}`,
              actor: req.currentAdmin!.email,
            });
          }
          db.notifications.unshift({
            id: generateId('not'),
            userId: matchedUser.id,
            title: `Prize Payout Distributed — ₹${record.amount}`,
            message: `${record.placementLabel} prize (₹${record.amount}) for ${record.tournamentTitle} marked Distributed (Ref: ${record.transactionRef}).`,
            type: 'payment',
            readBy: [],
            createdAt: nowIso,
          });
        }
      }

      addAuditLog(
        db,
        req.currentUser!,
        'UPDATE_PRIZE_DISTRIBUTION',
        'prize_distribution',
        record.id,
        `Updated prize payout ${record.id} for ${record.recipientTeam} -> ${status}`,
        { oldValue: prevStatus, newValue: status }
      );
      saveDb(db);
      res.json({ prizeDistribution: record });
    }
  );

  router.patch('/admin/registrations/:id/verify-player', requireAdmin, requireAdminSection('04'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    const { playerIndex, status, note } = req.body as {
      playerIndex?: number;
      status?: 'VERIFIED' | 'REJECTED' | 'PENDING';
      note?: string;
    };
    const idx = Number(playerIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= reg.roster.length) {
      res.status(400).json({ error: 'Valid playerIndex within squad roster is required.' });
      return;
    }
    if (status !== 'VERIFIED' && status !== 'REJECTED' && status !== 'PENDING') {
      res.status(400).json({ error: 'Verification status must be VERIFIED, REJECTED, or PENDING.' });
      return;
    }

    const member = reg.roster[idx];
    const prev = member.verificationStatus || 'PENDING';
    member.verificationStatus = status;
    member.verificationNote = note?.trim() || undefined;

    const statuses = reg.roster.map((m) => m.verificationStatus || 'PENDING');
    if (statuses.some((s) => s === 'REJECTED')) {
      reg.playerVerificationStatus = 'REJECTED';
      reg.verificationTimerStatus = 'REJECTED';
    } else if (statuses.every((s) => s === 'VERIFIED')) {
      reg.playerVerificationStatus = 'VERIFIED';
    } else {
      reg.playerVerificationStatus = 'PENDING';
      if (reg.verificationTimerStatus === 'REJECTED') {
        reg.verificationTimerStatus = 'ACTIVE';
      }
    }

    if (status === 'REJECTED') {
      db.notifications.unshift({
        id: generateId('not'),
        userId: reg.userId,
        title: `Player Verification Flagged — ${reg.teamName}`,
        message: `Player "${member.ign}" (UID ${member.ffUid}) marked REJECTED${member.verificationNote ? `: ${member.verificationNote}` : '.'}`,
        type: 'warning',
        readBy: [],
        createdAt: new Date().toISOString(),
      });
    }

    addAuditLog(
      db,
      req.currentUser!,
      'VERIFY_SQUAD_PLAYER',
      'registration',
      reg.id,
      `${reg.teamName} · Player #${idx + 1} (${member.ign}) -> ${status}`,
      { oldValue: prev, newValue: `${status} (TeamVerif=${reg.playerVerificationStatus})` }
    );
    saveDb(db);
    res.json({ registration: reg });
  });

  router.post('/admin/registrations/:id/approve-team', requireAdmin, requireAdminSection('04'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === reg.tournamentId);
    const maxSlots = tournament?.maxSlots || 100;

    // Require every roster player to be VERIFIED
    const allPlayersVerified =
      reg.roster.length > 0 && reg.roster.every((p) => p.verificationStatus === 'VERIFIED');
    if (!allPlayersVerified || reg.playerVerificationStatus !== 'VERIFIED') {
      res.status(400).json({
        error: 'Cannot approve team: Every player in the squad must be marked VERIFIED first.',
      });
      return;
    }

    // Paid tournaments require payment Verified OR active Wallet reservation (which is atomically captured here upon team approval)
    const requiresPayment = tournament ? tournament.entryType === 'Paid' && tournament.entryFee > 0 : (reg.entryFee ?? 0) > 0;
    const regPayment = reg.paymentId ? db.payments.find((p) => p.id === reg.paymentId) : null;
    if (requiresPayment && reg.paymentStatus !== 'Verified') {
      if (regPayment && regPayment.gatewayMethod === 'Wallet' && regPayment.status === 'Pending') {
        captureReservedEntryFee(db, {
          userId: reg.userId,
          tournamentId: reg.tournamentId,
          tournamentTitle: tournament?.title || regPayment.tournamentTitle || 'Tournament',
          registrationId: reg.id,
          paymentId: regPayment.id,
          amount: regPayment.amount,
          actor: req.currentAdmin!.email,
        });
        regPayment.status = 'Verified';
        regPayment.adminNote = `Captured reserved Wallet entry fee upon Team Approval by ${req.currentAdmin!.email}`;
        regPayment.updatedAt = new Date().toISOString();
        reg.paymentStatus = 'Verified';
      } else {
        res.status(400).json({
          error: 'Cannot approve team: Entry fee payment must be VERIFIED first.',
        });
        return;
      }
    }

    const confirmedOthers = db.registrations.filter(
      (r) => r.tournamentId === reg.tournamentId && r.status === 'Confirmed' && r.id !== reg.id
    );
    const usedSlots = new Set(
      confirmedOthers.map((r) => r.slotNumber).filter((s): s is number => s !== null)
    );
    if (confirmedOthers.length >= maxSlots) {
      res.status(409).json({ error: `Tournament lobby is full (${maxSlots}/${maxSlots} confirmed slots).` });
      return;
    }

    const { slotNumber } = (req.body || {}) as { slotNumber?: number };
    if (typeof slotNumber === 'number') {
      if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > maxSlots) {
        res.status(400).json({ error: `Slot number must be between 1 and ${maxSlots}.` });
        return;
      }
      if (usedSlots.has(slotNumber)) {
        res.status(409).json({ error: `Slot #${slotNumber} is already confirmed for another squad.` });
        return;
      }
      reg.slotNumber = slotNumber;
    } else if (!reg.slotNumber || usedSlots.has(reg.slotNumber)) {
      let s = 1;
      while (usedSlots.has(s) && s <= maxSlots) s++;
      if (s > maxSlots) {
        res.status(409).json({ error: 'No available slot numbers left in lobby.' });
        return;
      }
      reg.slotNumber = s;
    }

    const nowIso = new Date().toISOString();
    reg.teamApproved = true;
    reg.approvedBy = req.currentAdmin!.email;
    reg.approvedAt = nowIso;
    reg.rejectionReason = null;
    reg.status = 'Confirmed';
    reg.verificationTimerStatus = 'VERIFIED';
    reg.verificationStatusReason = 'Squad & payment verified and slot confirmed by Admin.';
    if (!Array.isArray(reg.verificationHistory)) reg.verificationHistory = [];
    reg.verificationHistory.unshift({
      timestamp: nowIso,
      status: 'VERIFIED',
      actor: req.currentAdmin!.email,
      note: `Team approved for Slot #${reg.slotNumber}`,
    });

    const hasCompletedPairings = db.match_pairings.some(
      (p) => p.tournamentId === reg.tournamentId && p.status === 'Completed'
    );
    if (confirmedOthers.length + 1 >= 2 && !hasCompletedPairings) {
      generateBlindPairings(db, reg.tournamentId);
    }

    db.notifications.unshift({
      id: generateId('not'),
      userId: reg.userId,
      title: `Team Approved & Slot #${reg.slotNumber} Confirmed — ${reg.teamName}`,
      message: `${reg.teamName} passed player & payment verification for ${tournament?.title || 'tournament'}. Slot #${reg.slotNumber} is CONFIRMED.`,
      type: 'info',
      readBy: [],
      createdAt: nowIso,
    });

    addAuditLog(
      db,
      req.currentUser!,
      'APPROVE_TEAM_CONFIRM_SLOT',
      'registration',
      reg.id,
      `Approved ${reg.teamName} -> Slot #${reg.slotNumber} Confirmed`
    );
    saveDb(db);
    res.json({ registration: reg });
  });

  router.post('/admin/registrations/:id/reject-team', requireAdmin, requireAdminSection('04'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    const { reason } = (req.body || {}) as { reason?: string };
    const cleanReason = reason?.trim() || 'Rejected during Admin squad verification';
    const prevSlot = reg.slotNumber;
    const nowIso = new Date().toISOString();

    reg.status = 'Rejected';
    reg.teamApproved = false;
    reg.rejectionReason = cleanReason;
    reg.rejectedAt = nowIso;
    reg.rejectedBy = req.currentAdmin!.email;
    reg.resubmissionAllowed = false;
    reg.slotNumber = null;
    reg.verificationTimerStatus = 'REJECTED';
    reg.verificationStatusReason = cleanReason;
    if (!Array.isArray(reg.verificationHistory)) reg.verificationHistory = [];
    reg.verificationHistory.unshift({
      timestamp: nowIso,
      status: 'REJECTED',
      actor: req.currentAdmin!.email,
      note: cleanReason,
    });

    if (reg.paymentId) {
      const pay = db.payments.find((p) => p.id === reg.paymentId);
      if (pay && pay.status === 'Pending') {
        if (pay.gatewayMethod === 'Wallet' && pay.amount > 0) {
          releaseReservedEntryFee(db, {
            userId: reg.userId,
            tournamentId: reg.tournamentId,
            tournamentTitle: pay.tournamentTitle || 'Tournament',
            registrationId: reg.id,
            paymentId: pay.id,
            amount: pay.amount,
            actor: req.currentAdmin!.email,
            reason: cleanReason,
          });
          pay.status = 'Refunded';
          pay.resubmissionAllowed = false;
          pay.adminNote = cleanReason;
          pay.updatedAt = nowIso;
          reg.paymentStatus = 'Refunded';
        } else {
          pay.status = 'Rejected';
          pay.resubmissionAllowed = false;
          pay.adminNote = cleanReason;
          pay.updatedAt = nowIso;
          reg.paymentStatus = 'Rejected';
        }
      }
    }

    promoteWaitlistIfSpace(db, reg.tournamentId);

    db.notifications.unshift({
      id: generateId('not'),
      userId: reg.userId,
      title: `Squad Registration Rejected — ${reg.teamName}`,
      message: `${reg.teamName} was rejected: ${cleanReason}.`,
      type: 'warning',
      readBy: [],
      createdAt: nowIso,
    });

    addAuditLog(
      db,
      req.currentUser!,
      'REJECT_TEAM',
      'registration',
      reg.id,
      `Rejected ${reg.teamName} (released Slot ${prevSlot ?? 'None'}): ${cleanReason}`
    );
    saveDb(db);
    res.json({ registration: reg });
  });

  router.post(
    '/admin/registrations/:id/extend-verification',
    requireAdmin,
    requireAdminSection('04'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const reg = db.registrations.find((r) => r.id === req.params.id);
      if (!reg) {
        res.status(404).json({ error: 'Registration not found.' });
        return;
      }
      if (reg.status === 'Cancelled' || reg.status === 'Confirmed') {
        res.status(400).json({ error: `Cannot extend verification SLA when status is ${reg.status}.` });
        return;
      }
      const { hours, note } = (req.body || {}) as { hours?: number; note?: string };
      const addHours = Math.max(1, Math.min(72, Math.round(Number(hours) || 24)));
      const nowMs = Date.now();
      const baseMs =
        reg.verificationDeadlineAt && new Date(reg.verificationDeadlineAt).getTime() > nowMs
          ? new Date(reg.verificationDeadlineAt).getTime()
          : nowMs;
      const nextDeadlineIso = new Date(baseMs + addHours * 3600_000).toISOString();
      const nowIso = new Date(nowMs).toISOString();

      if (!reg.verificationStartedAt) reg.verificationStartedAt = nowIso;
      reg.verificationDeadlineAt = nextDeadlineIso;
      reg.verificationExpiredAt = null;
      reg.verificationTimerStatus = 'ACTIVE';
      reg.verificationStatusReason =
        note?.trim() || `Admin extended verification SLA by +${addHours}h.`;
      if (!Array.isArray(reg.verificationHistory)) reg.verificationHistory = [];
      reg.verificationHistory.unshift({
        timestamp: nowIso,
        status: 'EXTENDED',
        actor: req.currentAdmin!.email,
        note: reg.verificationStatusReason,
        deadlineAt: nextDeadlineIso,
      });

      db.notifications.unshift({
        id: generateId('not'),
        userId: reg.userId,
        title: `Verification Review Window Extended (+${addHours}h) — ${reg.teamName}`,
        message: `Admin extended the verification window for "${reg.teamName}" until ${new Date(nextDeadlineIso).toLocaleString()}.`,
        type: 'info',
        readBy: [],
        createdAt: nowIso,
      });

      addAuditLog(
        db,
        req.currentUser!,
        'EXTEND_VERIFICATION_SLA',
        'registration',
        reg.id,
        `Extended verification deadline for ${reg.teamName} by +${addHours}h to ${nextDeadlineIso}`
      );
      saveDb(db);
      res.json({ registration: reg });
    }
  );

  router.post(
    '/admin/registrations/sweep-expired',
    requireAdmin,
    requireAdminSection('04'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const summary = runVerificationExpirySweep(db);
      if (summary.expiredCount > 0 || summary.initializedCount > 0) {
        addAuditLog(
          db,
          req.currentUser!,
          'SWEEP_EXPIRED_VERIFICATIONS',
          'registration',
          'batch',
          `Verification sweep marked ${summary.expiredCount} expired (preserved payment proofs), initialized ${summary.initializedCount}`
        );
        saveDb(db);
      }
      res.json({ summary });
    }
  );

  // Admin Section 09: Financial Reconciliation, Refund Approval Queue, & Withdrawal Payout Queue
  router.get('/admin/finance/reconciliation', requireAdmin, requireAdminSection('09', '12'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json({
      reconciliation: computeFinancialReconciliation(db),
      duplicateUtrGroups: detectDuplicateUtrReferences(db).groups,
      refundRequests: db.refund_requests || [],
      withdrawalRequests: db.withdrawal_requests || [],
      walletTransactions: (db.wallet_transactions || []).slice(0, 200),
    });
  });

  router.get('/admin/refunds', requireAdmin, requireAdminSection('09'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json({ refundRequests: db.refund_requests || [] });
  });

  router.post('/admin/refunds/:id/approve', requireAdmin, requireAdminSection('09'), requireRecentReauth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { adminNote } = (req.body || {}) as { adminNote?: string };
    const result = approveRefundRequest(db, req.params.id, req.currentAdmin!.email, adminNote);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    addAuditLog(
      db,
      req.currentUser!,
      'APPROVE_REFUND_REQUEST',
      'refund_request',
      result.refund.id,
      `Approved ₹${result.refund.amount} refund to ${result.refund.userIgn} (Reg ${result.refund.registrationId})`
    );
    saveDb(db);
    res.json({ refundRequest: result.refund, walletTransaction: result.walletTransaction });
  });

  router.post('/admin/refunds/:id/reject', requireAdmin, requireAdminSection('09'), requireRecentReauth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { adminNote } = (req.body || {}) as { adminNote?: string };
    const cleanNote = String(adminNote || '').trim();
    if (cleanNote.length < 4) {
      res.status(400).json({ error: 'Rejection reason (minimum 4 characters) is required.' });
      return;
    }
    const result = rejectRefundRequest(db, req.params.id, req.currentAdmin!.email, cleanNote);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    addAuditLog(
      db,
      req.currentUser!,
      'REJECT_REFUND_REQUEST',
      'refund_request',
      result.refund.id,
      `Rejected ₹${result.refund.amount} refund for ${result.refund.userIgn}: ${cleanNote}`
    );
    saveDb(db);
    res.json({ refundRequest: result.refund });
  });

  router.post('/admin/withdrawals/:id/process', requireAdmin, requireAdminSection('09'), requireRecentReauth, async (req: AuthedRequest, res: Response) => {
    const preDb = getDb();
    const targetWr = (preDb.withdrawal_requests || []).find((w) => w.id === req.params.id);
    const lockUserId = targetWr?.userId || '_global_withdrawal';
    await withWalletLock(lockUserId, async () => {
      const db = getDb();
      const { decision, status, transactionRef, adminNote, payoutProofData, payoutProofNote } = (req.body || {}) as {
        decision?: 'Under Review' | 'Approved' | 'Payout Processing' | 'Paid' | 'Rejected';
        status?: 'Under Review' | 'Approved' | 'Payout Processing' | 'Paid' | 'Rejected';
        transactionRef?: string;
        adminNote?: string;
        payoutProofData?: string | null;
        payoutProofNote?: string | null;
      };
      const resolvedDecision = decision || status;
      const validDecisions = ['Under Review', 'Approved', 'Payout Processing', 'Paid', 'Rejected'];
      if (!resolvedDecision || !validDecisions.includes(resolvedDecision)) {
        res.status(400).json({ error: 'Decision must be Under Review, Approved, Payout Processing, Paid, or Rejected.' });
        return;
      }
      const proofImgCheck = sanitizeProofImage(payoutProofData || undefined);
      if (!proofImgCheck.ok) {
        res.status(400).json({ error: proofImgCheck.error });
        return;
      }
      const result = processWithdrawalRequest(db, req.params.id, resolvedDecision, req.currentAdmin!.email, {
        transactionRef,
        adminNote,
        payoutProofData: proofImgCheck.value,
        payoutProofNote,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        `WITHDRAWAL_${resolvedDecision.replace(/\s+/g, '_').toUpperCase()}`,
        'withdrawal_request',
        result.withdrawal.id,
        `Withdrawal ${result.withdrawal.withdrawalCode || result.withdrawal.id} ₹${result.withdrawal.amount} (${result.withdrawal.maskedDestination || result.withdrawal.upiId}) -> ${resolvedDecision}${result.withdrawal.transactionRef ? ` [${result.withdrawal.transactionRef}]` : ''}`
      );
      saveDb(db);
      res.json({ withdrawalRequest: maskWithdrawalForPlayer(result.withdrawal), walletTransaction: result.walletTransaction || null });
    });
  });

  // Replacement Requests Approval / Rejection + Admin Roster Member Removal (Section 04)
  router.post(
    '/admin/replacement-requests/:id/approve',
    requireAdmin,
    requireAdminSection('04'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const item = (db.replacement_requests || []).find((r) => r.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Replacement request not found.' });
        return;
      }
      if (item.status !== 'Pending') {
        res.status(400).json({ error: `Request is already ${item.status}.` });
        return;
      }
      const reg = db.registrations.find((r) => r.id === item.registrationId);
      if (!reg) {
        res.status(404).json({ error: 'Associated registration not found.' });
        return;
      }
      const dupInTournament = db.registrations.find(
        (r) =>
          r.tournamentId === reg.tournamentId &&
          r.status !== 'Cancelled' &&
          r.roster.some((m) => m.ffUid === item.inFfUid)
      );
      if (dupInTournament) {
        res.status(409).json({
          error: `Cannot approve: UID ${item.inFfUid} is already active under "${dupInTournament.teamName}".`,
        });
        return;
      }
      const memberIdx = reg.roster.findIndex((m) => m.ffUid === item.outFfUid);
      if (memberIdx === -1) {
        res.status(404).json({ error: 'Outgoing player UID is no longer on this registration roster.' });
        return;
      }

      const oldMember = reg.roster[memberIdx];
      reg.roster[memberIdx] = {
        ...oldMember,
        playerName: item.inPlayerName,
        ign: item.inIgn,
        ffUid: item.inFfUid,
        currentRank: item.inRank,
        playerLevel: item.inLevel,
        verificationStatus: 'VERIFIED',
        verificationNote: `Approved replacement (${item.id})`,
      };
      if (memberIdx === 0) {
        reg.captainName = item.inPlayerName;
        reg.captainUid = item.inFfUid;
      }
      const statuses = reg.roster.map((m) => m.verificationStatus || 'PENDING');
      reg.playerVerificationStatus = statuses.every((s) => s === 'VERIFIED')
        ? 'VERIFIED'
        : statuses.some((s) => s === 'REJECTED')
        ? 'REJECTED'
        : 'PENDING';

      const nowIso = new Date().toISOString();
      item.status = 'Approved';
      item.adminNote = String((req.body as { adminNote?: string })?.adminNote || '').trim() || null;
      item.reviewedBy = req.currentAdmin!.email;
      item.updatedAt = nowIso;

      db.notifications.unshift({
        id: generateId('not'),
        userId: reg.userId,
        title: `Player Replacement Approved — ${reg.teamName}`,
        message: `${item.inIgn} (${item.inFfUid}) replaced ${item.outIgn} (${item.outFfUid}) in ${item.tournamentTitle}.`,
        type: 'info',
        readBy: [],
        createdAt: nowIso,
      });

      addAuditLog(
        db,
        req.currentUser!,
        'APPROVE_PLAYER_REPLACEMENT',
        'replacement_request',
        item.id,
        `Approved replacement in ${reg.teamName}: ${item.outIgn} (${item.outFfUid}) -> ${item.inIgn} (${item.inFfUid})`
      );
      saveDb(db);
      res.json({ replacementRequest: item, registration: reg });
    }
  );

  router.post(
    '/admin/replacement-requests/:id/reject',
    requireAdmin,
    requireAdminSection('04'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const item = (db.replacement_requests || []).find((r) => r.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Replacement request not found.' });
        return;
      }
      if (item.status !== 'Pending') {
        res.status(400).json({ error: `Request is already ${item.status}.` });
        return;
      }
      const nowIso = new Date().toISOString();
      const note = String((req.body as { adminNote?: string })?.adminNote || '').trim() || 'Declined by Admin';
      item.status = 'Rejected';
      item.adminNote = note;
      item.reviewedBy = req.currentAdmin!.email;
      item.updatedAt = nowIso;

      db.notifications.unshift({
        id: generateId('not'),
        userId: item.userId,
        title: `Replacement Declined — ${item.teamName}`,
        message: `Replacement request (${item.outIgn} -> ${item.inIgn}) was declined: ${note}`,
        type: 'warning',
        readBy: [],
        createdAt: nowIso,
      });

      addAuditLog(
        db,
        req.currentUser!,
        'REJECT_PLAYER_REPLACEMENT',
        'replacement_request',
        item.id,
        `Rejected replacement in ${item.teamName}: ${note}`
      );
      saveDb(db);
      res.json({ replacementRequest: item });
    }
  );

  router.post(
    '/admin/registrations/:id/remove-player',
    requireAdmin,
    requireAdminSection('04'),
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const reg = db.registrations.find((r) => r.id === req.params.id);
      if (!reg) {
        res.status(404).json({ error: 'Registration not found.' });
        return;
      }
      const { ffUid, reason, removeEntireRegistration } = (req.body || {}) as {
        ffUid?: string;
        reason?: string;
        removeEntireRegistration?: boolean;
      };
      const cleanReason = String(reason || '').trim() || 'Removed by Admin';
      const tour = db.tournaments.find((t) => t.id === reg.tournamentId);
      const minRequired = tour?.mode === 'Solo' ? 1 : tour?.mode === 'Duo' ? 2 : 4;

      if (removeEntireRegistration || !ffUid || reg.roster.length <= minRequired) {
        const prevSlot = reg.slotNumber;
        reg.status = 'Cancelled';
        reg.teamApproved = false;
        reg.rejectionReason = cleanReason;
        reg.slotNumber = null;
        promoteWaitlistIfSpace(db, reg.tournamentId);

        db.notifications.unshift({
          id: generateId('not'),
          userId: reg.userId,
          title: `Entry Removed — ${reg.teamName}`,
          message: `Registration for ${tour?.title || 'tournament'} was removed by Admin: ${cleanReason}`,
          type: 'warning',
          readBy: [],
          createdAt: new Date().toISOString(),
        });

        addAuditLog(
          db,
          req.currentUser!,
          'ADMIN_REMOVE_PLAYER_SLOT',
          'registration',
          reg.id,
          `Removed ${reg.teamName} (released Slot ${prevSlot ?? 'None'}): ${cleanReason}`
        );
        saveDb(db);
        res.json({ registration: reg, slotReleased: true });
        return;
      }

      const target = reg.roster.find((m) => m.ffUid === ffUid.trim());
      if (!target) {
        res.status(404).json({ error: 'Player UID not found in roster.' });
        return;
      }
      reg.roster = reg.roster.filter((m) => m.ffUid !== ffUid.trim());
      addAuditLog(
        db,
        req.currentUser!,
        'ADMIN_REMOVE_ROSTER_PLAYER',
        'registration',
        reg.id,
        `Removed player ${target.ign} (${target.ffUid}) from ${reg.teamName}: ${cleanReason}`
      );
      saveDb(db);
      res.json({ registration: reg, slotReleased: false });
    }
  );

  router.patch('/admin/registrations/:id', requireAdmin, requireAdminSection('04'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reg = db.registrations.find((r) => r.id === req.params.id);
    if (!reg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    const tournament = db.tournaments.find((t) => t.id === reg.tournamentId);
    const maxSlots = tournament?.maxSlots || 100;
    const { status, slotNumber } = req.body as {
      status?: Registration['status'];
      slotNumber?: number | null;
    };

    const prevSnap = `${reg.status} (Slot ${reg.slotNumber ?? 'None'})`;

    const confirmedOthers = db.registrations.filter(
      (r) => r.tournamentId === reg.tournamentId && r.status === 'Confirmed' && r.id !== reg.id
    );
    const usedSlots = new Set(
      confirmedOthers.map((r) => r.slotNumber).filter((s): s is number => s !== null)
    );

    if (typeof slotNumber === 'number') {
      if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > maxSlots) {
        res.status(400).json({ error: `Slot number must be between 1 and ${maxSlots}.` });
        return;
      }
      if (usedSlots.has(slotNumber)) {
        res.status(409).json({ error: `Slot #${slotNumber} is already occupied by another squad.` });
        return;
      }
    }

    if (status === 'Confirmed') {
      const enforcesPlayerVerification =
        reg.teamApproved !== undefined || reg.roster.some((p) => p.verificationStatus !== undefined);
      if (enforcesPlayerVerification) {
        const allVerified = reg.roster.every((p) => p.verificationStatus === 'VERIFIED');
        if (!allVerified || reg.playerVerificationStatus !== 'VERIFIED') {
          res.status(400).json({
            error: 'All squad players must be marked VERIFIED before confirming this team slot.',
          });
          return;
        }
        const requiresPayment = tournament ? tournament.entryType === 'Paid' && tournament.entryFee > 0 : (reg.entryFee ?? 0) > 0;
        if (requiresPayment && reg.paymentStatus !== 'Verified') {
          res.status(400).json({
            error: 'UPI payment must be marked VERIFIED before confirming this team slot.',
          });
          return;
        }
        reg.teamApproved = true;
        reg.approvedBy = req.currentAdmin!.email;
        reg.approvedAt = new Date().toISOString();
      }
      if (confirmedOthers.length >= maxSlots) {
        res.status(409).json({ error: `Tournament lobby is full (${maxSlots}/${maxSlots} slots). Increase max slots or cancel another registration first.` });
        return;
      }
      if (typeof slotNumber === 'number') {
        reg.slotNumber = slotNumber;
      } else if (!reg.slotNumber || usedSlots.has(reg.slotNumber)) {
        let s = 1;
        while (usedSlots.has(s) && s <= maxSlots) s++;
        reg.slotNumber = s <= maxSlots ? s : null;
      }
      reg.status = 'Confirmed';
      if (!enforcesPlayerVerification && reg.paymentId) {
        const pay = db.payments.find((p) => p.id === reg.paymentId);
        if (pay && pay.status === 'Pending') {
          pay.status = 'Verified';
          pay.adminNote = `Verified alongside registration approval by ${req.currentUser!.ign}`;
          pay.updatedAt = new Date().toISOString();
          reg.paymentStatus = 'Verified';
        }
      }
      const hasCompletedPairings = db.match_pairings.some(
        (p) => p.tournamentId === reg.tournamentId && p.status === 'Completed'
      );
      if (confirmedOthers.length + 1 >= 2 && !hasCompletedPairings) {
        generateBlindPairings(db, reg.tournamentId);
      }
    } else if (status === 'Cancelled' || status === 'Rejected') {
      const nowIso = new Date().toISOString();
      reg.status = status;
      reg.teamApproved = false;
      reg.slotNumber = null;
      if (status === 'Rejected') {
        reg.rejectedAt = nowIso;
        reg.rejectedBy = req.currentAdmin!.email;
        reg.rejectionReason = reg.rejectionReason || `Rejected by ${req.currentUser!.ign}`;
      }
      if (reg.paymentId) {
        const pay = db.payments.find((p) => p.id === reg.paymentId);
        if (pay && pay.status === 'Pending') {
          pay.status = 'Rejected';
          pay.adminNote = `Rejected by ${req.currentUser!.ign}`;
          pay.updatedAt = nowIso;
          reg.paymentStatus = 'Rejected';
        }
      }
      promoteWaitlistIfSpace(db, reg.tournamentId);
    } else {
      if (status) reg.status = status;
      if (typeof slotNumber === 'number') reg.slotNumber = slotNumber;
    }

    db.notifications.unshift({
      id: generateId('not'),
      userId: reg.userId,
      title: `Squad Registration ${reg.status} — ${reg.teamName}`,
      message:
        reg.status === 'Confirmed'
          ? `${reg.teamName} is confirmed in Slot #${reg.slotNumber} for ${tournament?.title || 'tournament'}.`
          : `Registration status for ${reg.teamName} was updated to ${reg.status}.`,
      type: 'info',
      readBy: [],
      createdAt: new Date().toISOString(),
    });

    const newSnap = `${reg.status} (Slot ${reg.slotNumber ?? 'None'})`;
    addAuditLog(
      db,
      req.currentUser!,
      'UPDATE_REGISTRATION',
      'registration',
      reg.id,
      `${reg.teamName} -> ${newSnap}`,
      { oldValue: prevSnap, newValue: newSnap }
    );
    saveDb(db);
    res.json({ registration: reg });
  });

  router.delete('/admin/registrations/:id', requireAdmin, requireAdminSection('04'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'registration',
      originalId: req.params.id,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  router.post('/admin/announcements', requireAdmin, requireAdminSection('11'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { title, message, category, pinned } = req.body as {
      title?: string;
      message?: string;
      category?: 'Tournament' | 'System' | 'Winners' | 'Rule Update';
      pinned?: boolean;
    };
    if (!title?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const ann = {
      id: generateId('ann'),
      title: title.trim(),
      message: message.trim(),
      category: category || 'Tournament',
      pinned: Boolean(pinned),
      createdBy: req.currentUser!.ign,
      createdAt: new Date().toISOString(),
    };
    db.announcements.unshift(ann);
    db.notifications.unshift({
      id: generateId('not'),
      userId: 'ALL',
      title: ann.title,
      message: ann.message,
      type: 'info',
      readBy: [],
      createdAt: new Date().toISOString(),
    });
    addAuditLog(
      db,
      req.currentUser!,
      'PUBLISH_ANNOUNCEMENT',
      'announcement',
      ann.id,
      ann.title,
      { oldValue: 'None', newValue: `[${ann.category}] ${ann.title}` }
    );
    saveDb(db);
    res.status(201).json({ announcement: ann });
  });

  router.delete('/admin/announcements/:id', requireAdmin, requireAdminSection('11'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'announcement',
      originalId: req.params.id,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  router.post('/admin/notifications', requireAdmin, requireAdminSection('11'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { targetScope, targetId, title, message, type } = req.body as {
      targetScope?: 'ALL' | 'TOURNAMENT' | 'PLAYER';
      targetId?: string;
      title?: string;
      message?: string;
      type?: 'info' | 'room' | 'result' | 'payment' | 'warning';
    };

    if (!title?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }

    const scope = targetScope || 'ALL';
    const notifType = type || 'info';
    const nowIso = new Date().toISOString();
    let deliveredCount = 0;

    if (scope === 'ALL') {
      db.notifications.unshift({
        id: generateId('not'),
        userId: 'ALL',
        title: title.trim(),
        message: message.trim(),
        type: notifType,
        readBy: [],
        createdAt: nowIso,
      });
      deliveredCount = db.users.filter((u) => u.role === 'player').length;
    } else if (scope === 'TOURNAMENT') {
      if (!targetId) {
        res.status(400).json({ error: 'Select a tournament to notify.' });
        return;
      }
      const userIds = new Set(
        db.registrations
          .filter((r) => r.tournamentId === targetId && r.status === 'Confirmed')
          .map((r) => r.userId)
      );
      for (const uid of userIds) {
        db.notifications.unshift({
          id: generateId('not'),
          userId: uid,
          title: title.trim(),
          message: message.trim(),
          type: notifType,
          readBy: [],
          createdAt: nowIso,
        });
        deliveredCount++;
      }
    } else if (scope === 'PLAYER') {
      const player = db.users.find((u) => u.id === targetId && u.role === 'player');
      if (!player) {
        res.status(404).json({ error: 'Target player not found.' });
        return;
      }
      db.notifications.unshift({
        id: generateId('not'),
        userId: player.id,
        title: title.trim(),
        message: message.trim(),
        type: notifType,
        readBy: [],
        createdAt: nowIso,
      });
      deliveredCount = 1;
    }

    addAuditLog(
      db,
      req.currentUser!,
      'DISPATCH_NOTIFICATION',
      'notification',
      targetId || 'ALL',
      `Sent notification "${title.trim()}" to ${scope} (${deliveredCount} recipient(s))`,
      { oldValue: 'None', newValue: `${scope}: ${title.trim()}` }
    );
    saveDb(db);
    res.status(201).json({ ok: true, deliveredCount });
  });

  router.patch('/admin/tickets/:id', requireAdmin, requireAdminSection('14'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const ticket = db.support_tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const { status, adminReply, priority, assignedAdmin } = req.body as {
      status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
      adminReply?: string;
      priority?: 'low' | 'normal' | 'high' | 'urgent';
      assignedAdmin?: string | null;
    };
    const prevStatus = ticket.status;
    ticket.status = status;
    const nowIso = new Date().toISOString();
    if (priority === 'low' || priority === 'normal' || priority === 'high' || priority === 'urgent') {
      ticket.priority = priority;
    }
    if (assignedAdmin !== undefined) {
      ticket.assignedAdmin = assignedAdmin ? assignedAdmin.trim().slice(0, 120) : null;
    }
    if (status === 'Resolved' || status === 'Closed') {
      ticket.resolvedAt = ticket.resolvedAt || nowIso;
    } else {
      ticket.resolvedAt = null;
    }
    if (adminReply && adminReply.trim()) {
      ticket.adminReply = adminReply.trim();
      if (!Array.isArray(ticket.replies)) ticket.replies = [];
      ticket.replies.push({
        id: generateId('trep'),
        senderRole: 'admin',
        senderIgn: req.currentUser!.ign,
        message: adminReply.trim().slice(0, 800),
        createdAt: nowIso,
      });
    }
    ticket.updatedAt = nowIso;

    db.notifications.unshift({
      id: generateId('not'),
      userId: ticket.userId,
      title: `Support Ticket Updated — ${ticket.subject}`,
      message: ticket.adminReply || `Status updated to ${ticket.status}.`,
      type: 'info',
      readBy: [],
      createdAt: nowIso,
    });
    addAuditLog(
      db,
      req.currentUser!,
      'REPLY_TICKET',
      'support_ticket',
      ticket.id,
      `Updated ticket to ${status} (priority=${ticket.priority || 'normal'})`,
      { oldValue: `status=${prevStatus}`, newValue: `status=${status}` }
    );
    saveDb(db);
    res.json({ ticket });
  });

  router.delete('/admin/tickets/:id', requireAdmin, requireAdminSection('14'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
      recordType: 'support_ticket',
      originalId: req.params.id,
      reason,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDb(db);
    res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
  });

  router.get('/admin/tournaments/:id/export', requireAdmin, requireAdminSection('08', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    const lb = computeTournamentLeaderboard(db, tournament);
    const header = 'Rank,Slot,Team,CaptainIGN,Matches,Booyahs,Kills,KillPts,PosPts,TotalPts\n';
    const rows = lb.entries
      .map(
        (e, i) =>
          `${i + 1},${e.slotNumber ?? '-'},"${e.teamName.replace(/"/g, '""')}","${e.ign}",${e.matchesPlayed},${e.wins},${e.totalKills},${e.killPoints},${e.positionPoints},${e.totalPoints}`
      )
      .join('\n');

    addAuditLog(db, req.currentUser!, 'EXPORT_REPORT', 'tournament', tournament.id, `Exported CSV leaderboard for ${tournament.title}`);
    saveDb(db);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${tournament.id}-report.csv"`);
    res.send(header + rows);
  });

  router.get('/admin/tournaments/:id/registrations/export', requireAdmin, requireAdminSection('04', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header =
      'RegistrationCode,SquadName,SlotNumber,Status,PaymentStatus,TransactionRef,EntryFee,CaptainName,CaptainUID,CaptainContact,Player1Name,Player1IGN,Player1UID,Player2Name,Player2IGN,Player2UID,Player3Name,Player3IGN,Player3UID,Player4Name,Player4IGN,Player4UID,RegisteredAt\n';

    const regs = db.registrations
      .filter((r) => r.tournamentId === tournament.id)
      .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));

    const rows = regs
      .map((r) => {
        const p = r.roster || [];
        return [
          esc(r.registrationCode || r.id),
          esc(r.teamName),
          esc(r.slotNumber ?? 'Waitlist/Pending'),
          esc(r.status),
          esc(r.paymentStatus),
          esc(r.transactionRef || '-'),
          esc(r.entryFee ?? (tournament.entryType === 'Paid' ? tournament.entryFee : 0)),
          esc(r.captainName || p[0]?.playerName || p[0]?.ign || ''),
          esc(r.captainUid || p[0]?.ffUid || ''),
          esc(r.captainContact || '-'),
          esc(p[0]?.playerName || p[0]?.ign || ''),
          esc(p[0]?.ign || ''),
          esc(p[0]?.ffUid || ''),
          esc(p[1]?.playerName || p[1]?.ign || ''),
          esc(p[1]?.ign || ''),
          esc(p[1]?.ffUid || ''),
          esc(p[2]?.playerName || p[2]?.ign || ''),
          esc(p[2]?.ign || ''),
          esc(p[2]?.ffUid || ''),
          esc(p[3]?.playerName || p[3]?.ign || ''),
          esc(p[3]?.ign || ''),
          esc(p[3]?.ffUid || ''),
          esc(r.createdAt),
        ].join(',');
      })
      .join('\n');

    addAuditLog(
      db,
      req.currentUser!,
      'EXPORT_SQUAD_REGISTRATIONS',
      'tournament',
      tournament.id,
      `Exported ${regs.length} squad registration records for ${tournament.title}`
    );
    saveDb(db);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${tournament.id}-squad-registrations.csv"`
    );
    res.send(header + rows);
  });

  router.post('/admin/tournaments/:id/declare-winners', requireAdmin, requireAdminSection('08'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const {
      firstTeam,
      secondTeam,
      thirdTeam,
      mvpIgn,
      notes,
      publishLeaderboard,
      markCompleted,
      broadcastAnnouncement,
    } = req.body as {
      firstTeam?: string;
      secondTeam?: string;
      thirdTeam?: string;
      mvpIgn?: string;
      notes?: string;
      publishLeaderboard?: boolean;
      markCompleted?: boolean;
      broadcastAnnouncement?: boolean;
    };

    if (!firstTeam?.trim()) {
      res.status(400).json({ error: '1st Place Winner Team / Player name is required.' });
      return;
    }

    const prevWinners = tournament.declaredWinners?.firstTeam
      ? `1st=${tournament.declaredWinners.firstTeam}, MVP=${tournament.declaredWinners.mvpIgn || '-'}`
      : 'None';

    const nowIso = new Date().toISOString();
    tournament.declaredWinners = {
      firstTeam: firstTeam.trim(),
      secondTeam: secondTeam?.trim() || '',
      thirdTeam: thirdTeam?.trim() || '',
      mvpIgn: mvpIgn?.trim() || '',
      notes: notes?.trim() || '',
      declaredAt: nowIso,
    };
    if (typeof publishLeaderboard === 'boolean') {
      tournament.leaderboardPublished = publishLeaderboard;
    } else {
      tournament.leaderboardPublished = true;
    }
    if (markCompleted) {
      tournament.status = 'Completed';
    }
    tournament.updatedAt = nowIso;

    const archivedEntries: MatchHistoryEntry[] = [];
    if (markCompleted && tournament.leaderboardPublished !== false) {
      tournament.resultsPublished = true;
      tournament.resultsPublishedAt = nowIso;
      const tourMatches = db.tournament_matches.filter(
        (m) => m.tournamentId === tournament.id && m.status !== 'Cancelled'
      );
      for (const m of tourMatches) {
        const archiveRes = archiveCompletedMatchWithPublishedResults(db, {
          matchId: m.id,
          tournamentId: tournament.id,
          adminActor: req.currentAdmin!.email,
          championTeam: tournament.declaredWinners.firstTeam,
          declaredWinners: tournament.declaredWinners,
          nowIso,
        });
        if (archiveRes.ok) {
          archivedEntries.push(archiveRes.entry);
        }
      }
    }

    if (broadcastAnnouncement) {
      const winnerAnn = {
        id: generateId('ann'),
        title: `Official Winners — ${tournament.title}`,
        message: `1st: ${tournament.declaredWinners.firstTeam}${
          tournament.declaredWinners.secondTeam ? ` | 2nd: ${tournament.declaredWinners.secondTeam}` : ''
        }${
          tournament.declaredWinners.thirdTeam ? ` | 3rd: ${tournament.declaredWinners.thirdTeam}` : ''
        }${tournament.declaredWinners.mvpIgn ? ` | MVP: ${tournament.declaredWinners.mvpIgn}` : ''}`,
        category: 'Winners' as const,
        pinned: true,
        createdBy: req.currentUser!.ign,
        createdAt: nowIso,
      };
      db.announcements.unshift(winnerAnn);
      db.notifications.unshift({
        id: generateId('not'),
        userId: 'ALL',
        title: winnerAnn.title,
        message: winnerAnn.message,
        type: 'result',
        readBy: [],
        createdAt: nowIso,
      });
    }

    const nextWinners = `1st=${tournament.declaredWinners.firstTeam}, MVP=${tournament.declaredWinners.mvpIgn || '-'}`;
    addAuditLog(
      db,
      req.currentUser!,
      'DECLARE_WINNERS',
      'tournament',
      tournament.id,
      `Declared winners for ${tournament.title}: ${nextWinners}`,
      { oldValue: prevWinners, newValue: nextWinners }
    );
    saveDb(db);
    res.json({ tournament, archivedHistoryEntries: archivedEntries });
  });

  // ---------------- ADMIN MATCH HISTORY & SAFE MIGRATION ----------------
  router.get('/admin/match-history', requireAdmin, requireAdminSection('07', '08', '12'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const history = [...(db.match_history || [])].sort(
      (a, b) =>
        new Date(b.publishedAt || b.completedAt).getTime() -
        new Date(a.publishedAt || a.completedAt).getTime()
    );
    const unresolvedCompletedMatches = db.tournament_matches.filter(
      (m) => m.status === 'Completed' && !m.resultsPublished && !m.isArchived && !m.killResultsPublished
    );
    const tourIdSet = new Set(db.tournaments.map((t) => t.id));
    const orphanCancelledRegistrationsCount = db.registrations.filter(
      (r) => r.status === 'Cancelled' && !tourIdSet.has(r.tournamentId)
    ).length;
    res.json({
      matchHistory: history,
      unresolvedCompletedMatches,
      orphanCancelledRegistrationsCount,
    });
  });

  router.post('/admin/match-history/migrate', requireAdmin, requireAdminSection('07', '08', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const report = auditAndMigrateHistoricalData(db);
    addAuditLog(
      db,
      req.currentUser!,
      'MATCH_HISTORY_SAFE_MIGRATION',
      'match_history',
      'migration',
      `Safe historical migration executed (MigratedMatches=${report.successfullyMigrated.matchesToHistory}, ArchivedRegs=${report.successfullyMigrated.registrationsArchived}, Unresolved=${report.unresolvedRecords.completedUnpublishedMatches.length})`
    );
    saveDb(db);
    res.json({
      ok: true,
      report,
      matchHistory: db.match_history || [],
    });
  });

  router.get('/admin/players/export', requireAdmin, requireAdminSection('10', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header =
      'BooyahID,IGN,FreeFireUID,Email,Status,RankLevel,Matches,Wins,Kills,TotalPoints,WalletINR,ArenaPoints,CreatedAt\n';
    const players = db.users.filter((u) => u.role === 'player');
    const rows = players
      .map((p) =>
        [
          esc(p.booyahId),
          esc(p.ign),
          esc(p.ffUid),
          esc(p.email),
          esc(p.status),
          esc(p.rankLevel),
          p.stats.matchesPlayed,
          p.stats.wins,
          p.stats.kills,
          p.stats.totalPoints,
          p.walletBalance,
          p.pointsBalance,
          esc(p.createdAt),
        ].join(',')
      )
      .join('\n');

    addAuditLog(
      db,
      req.currentUser!,
      'EXPORT_PLAYERS',
      'user',
      'all',
      `Exported ${players.length} registered players CSV`
    );
    saveDb(db);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="booyah-arena-players.csv"');
    res.send(header + rows);
  });

  // ---------------- SECTION 15: TOURNAMENT RULES MANAGEMENT ----------------
  router.get('/admin/tournaments/:id/rules', requireAdmin, requireAdminSection('15'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    const norm = getNormalizedTournamentRules(tournament);
    res.json({
      tournament: {
        ...tournament,
        ...norm,
        rulesHistory: Array.isArray(tournament.rulesHistory) ? tournament.rulesHistory : [],
      },
    });
  });

  router.put('/admin/tournaments/:id/rules', requireAdmin, requireAdminSection('15'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const {
      ruleBlocks,
      rulesRichText,
      rulesPublished,
      rulesRequireAck,
      action,
      deletedRuleText,
    } = req.body as {
      ruleBlocks?: TournamentRuleBlock[];
      rulesRichText?: string;
      rulesPublished?: boolean;
      rulesRequireAck?: boolean;
      action?: TournamentRuleVersionEntry['action'];
      deletedRuleText?: string;
    };

    const allowedKinds = new Set<TournamentRuleBlockKind>(['heading', 'numbered', 'bullet', 'notice']);
    const prevNorm = getNormalizedTournamentRules(tournament);
    const nowIso = new Date().toISOString();

    if (typeof rulesRichText === 'string' && rulesRichText.length > 15000) {
      res.status(400).json({ error: 'Rules editor content exceeds 15,000 characters limit.' });
      return;
    }

    let nextBlocks: TournamentRuleBlock[] = prevNorm.ruleBlocks;
    let nextRichText: string = prevNorm.rulesRichText;

    if (Array.isArray(ruleBlocks)) {
      if (ruleBlocks.length > 100) {
        res.status(400).json({ error: 'Maximum 100 rule blocks allowed per tournament.' });
        return;
      }
      nextBlocks = ruleBlocks
        .map((b, idx) => ({
          id:
            typeof b?.id === 'string' && b.id.trim()
              ? b.id.trim().slice(0, 64)
              : `rb_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
          kind: allowedKinds.has(b?.kind as TournamentRuleBlockKind)
            ? (b.kind as TournamentRuleBlockKind)
            : 'numbered',
          text: String(b?.text || '').trim().slice(0, 600),
          updatedAt: nowIso,
        }))
        .filter((b) => b.text.length > 0);
      nextRichText =
        typeof rulesRichText === 'string' && rulesRichText.trim().length > 0
          ? rulesRichText.trim().slice(0, 15000)
          : buildRichTextFromBlocks(nextBlocks);
    } else if (typeof rulesRichText === 'string') {
      nextRichText = rulesRichText.trim().slice(0, 15000);
      nextBlocks = parseRichTextToBlocks(nextRichText);
    }

    const nextPublished =
      typeof rulesPublished === 'boolean' ? rulesPublished : prevNorm.rulesPublished;
    const nextRequireAck =
      typeof rulesRequireAck === 'boolean' ? rulesRequireAck : prevNorm.rulesRequireAck;

    const existingHistory = Array.isArray(tournament.rulesHistory) ? [...tournament.rulesHistory] : [];
    // Preserve baseline v1 snapshot if history was empty before the first rule mutation
    if (existingHistory.length === 0) {
      existingHistory.push({
        version: prevNorm.rulesVersion,
        action: 'created',
        updatedBy: prevNorm.rulesUpdatedBy || 'System',
        updatedById: tournament.createdBy || 'system',
        updatedAt: prevNorm.rulesUpdatedAt,
        published: prevNorm.rulesPublished,
        requireAck: prevNorm.rulesRequireAck,
        ruleBlocksSnapshot: prevNorm.ruleBlocks.map((b) => ({ ...b })),
        richTextSnapshot: prevNorm.rulesRichText,
      });
    }

    const nextVersion = prevNorm.rulesVersion + 1;
    const nextAction: TournamentRuleVersionEntry['action'] =
      action && ['created', 'edited', 'deleted_rule', 'published', 'unpublished', 'saved'].includes(action)
        ? action
        : 'saved';

    const historyEntry: TournamentRuleVersionEntry = {
      version: nextVersion,
      action: nextAction,
      updatedBy: req.currentUser!.ign,
      updatedById: req.currentUser!.id,
      updatedAt: nowIso,
      published: nextPublished,
      requireAck: nextRequireAck,
      ruleBlocksSnapshot: nextBlocks.map((b) => ({ ...b })),
      richTextSnapshot: nextRichText,
      ...(typeof deletedRuleText === 'string' && deletedRuleText.trim()
        ? { deletedRuleText: deletedRuleText.trim().slice(0, 600) }
        : {}),
    };

    existingHistory.unshift(historyEntry);

    tournament.ruleBlocks = nextBlocks;
    tournament.rulesRichText = nextRichText;
    tournament.rules = blocksToPlainRules(nextBlocks);
    tournament.rulesPublished = nextPublished;
    tournament.rulesRequireAck = nextRequireAck;
    tournament.rulesVersion = nextVersion;
    tournament.rulesUpdatedAt = nowIso;
    tournament.rulesUpdatedBy = req.currentUser!.ign;
    tournament.rulesHistory = existingHistory.slice(0, 60);
    tournament.updatedAt = nowIso;

    const auditAction =
      nextAction === 'published'
        ? 'PUBLISH_TOURNAMENT_RULES'
        : nextAction === 'unpublished'
        ? 'UNPUBLISH_TOURNAMENT_RULES'
        : nextAction === 'deleted_rule'
        ? 'DELETE_TOURNAMENT_RULE'
        : 'UPDATE_TOURNAMENT_RULES';

    addAuditLog(
      db,
      req.currentUser!,
      auditAction,
      'tournament_rules',
      tournament.id,
      `[${tournament.title}] Rules v${nextVersion} (${nextAction}) · Published=${nextPublished} · ${nextBlocks.length} rule blocks`,
      {
        oldValue: `v${prevNorm.rulesVersion} · Pub=${prevNorm.rulesPublished} · ${prevNorm.ruleBlocks.length} blocks`,
        newValue: `v${nextVersion} · Pub=${nextPublished} · ${nextBlocks.length} blocks${
          historyEntry.deletedRuleText ? ` · Deleted="${historyEntry.deletedRuleText.slice(0, 60)}"` : ''
        }`,
      }
    );

    saveDb(db);
    res.json({ tournament });
  });

  // ---------------- KNOCKOUT BRACKET MANAGEMENT (SECTION 07) ----------------
  router.post(
    '/admin/tournaments/:id/bracket/generate',
    requireAdmin,
    requireAdminSection('07'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { bracketSize } = req.body as { bracketSize?: 4 | 8 };
      const sizeOpt = bracketSize === 8 || bracketSize === 4 ? bracketSize : undefined;
      const result = generateTournamentBracket(db, req.params.id, sizeOpt);
      if (result.error || !result.matches) {
        res.status(400).json({ error: result.error || 'Could not generate tournament bracket.' });
        return;
      }

      const tour = db.tournaments.find((t) => t.id === req.params.id);
      addAuditLog(
        db,
        req.currentUser!,
        'GENERATE_KNOCKOUT_BRACKET',
        'tournament',
        req.params.id,
        `Generated ${result.matches.length}-match Knockout Bracket for ${tour?.title || req.params.id}`,
        { oldValue: 'None', newValue: `${result.matches.length} bracket matches` }
      );
      saveDb(db);
      res.status(201).json({ matches: result.matches, tournament: tour });
    }
  );

  router.patch(
    '/admin/brackets/matches/:matchId',
    requireAdmin,
    requireAdminSection('07'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { winnerSide, scoreA, scoreB, scheduledAt, status } = req.body as {
        winnerSide?: 'A' | 'B' | 'CLEAR' | null;
        scoreA?: number | null;
        scoreB?: number | null;
        scheduledAt?: string | null;
        status?: BracketMatch['status'];
      };

      const existing = (db.bracket_matches || []).find((m) => m.id === req.params.matchId);
      const prevWinner = existing?.winnerName || 'Pending';

      const outcome = updateBracketMatchOutcome(db, req.params.matchId, {
        winnerSide,
        scoreA,
        scoreB,
        scheduledAt,
        status,
      });

      if (outcome.error || !outcome.match) {
        res.status(outcome.error === 'Bracket match not found.' ? 404 : 400).json({
          error: outcome.error || 'Failed to update bracket match.',
        });
        return;
      }

      addAuditLog(
        db,
        req.currentUser!,
        winnerSide ? 'UPDATE_BRACKET_WINNER' : 'UPDATE_BRACKET_MATCH',
        'bracket_match',
        outcome.match.id,
        `Updated ${outcome.match.label} (${outcome.match.teamAName} vs ${outcome.match.teamBName}) · Winner=${outcome.match.winnerName || 'None'}`,
        {
          oldValue: `Winner=${prevWinner}`,
          newValue: `Winner=${outcome.match.winnerName || 'Cleared'}`,
        }
      );
      saveDb(db);
      res.json({
        match: outcome.match,
        affectedMatches: outcome.affectedMatches || [outcome.match],
        tournament: outcome.tournament || null,
      });
    }
  );

  router.delete(
    '/admin/tournaments/:id/bracket',
    requireAdmin,
    requireAdminSection('07'),
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const tour = db.tournaments.find((t) => t.id === req.params.id);
      if (!tour) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const matchingBrackets = (db.bracket_matches || []).filter((m) => m.tournamentId === tour.id);
      for (const bm of matchingBrackets) {
        moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
          recordType: 'bracket_match',
          originalId: bm.id,
          reason: `Bracket cleared for ${tour.title}`,
        });
      }
      tour.championTeam = null;
      tour.updatedAt = new Date().toISOString();

      addAuditLog(
        db,
        req.currentUser!,
        'CLEAR_KNOCKOUT_BRACKET',
        'tournament',
        tour.id,
        `Moved ${matchingBrackets.length} knockout bracket matches for ${tour.title} to Trash`,
        { oldValue: `${matchingBrackets.length} matches`, newValue: 'In Trash' }
      );
      saveDb(db);
      res.json({ ok: true, movedToTrash: true, trashedCount: matchingBrackets.length });
    }
  );

  // ---------------- SPONSOR / PROMOTION MATCHES (SECTION 03 / 14) ----------------
  function sanitizeWebUrlInput(val: unknown): string {
    const clean = String(val || '').trim();
    if (!clean) return '';
    if (!/^https?:\/\//i.test(clean)) return '';
    return clean.slice(0, 400);
  }

  function sanitizeLogoInput(val: unknown): string {
    const clean = String(val || '').trim();
    if (!clean) return '/src/assets/images/trophy_booyah_championship_1795014633810.jpg';
    if (clean.startsWith('/src/assets/') || /^https?:\/\//i.test(clean)) {
      return clean.slice(0, 500);
    }
    if (clean.startsWith('data:image/')) {
      return clean.slice(0, 140000);
    }
    return '/src/assets/images/trophy_booyah_championship_1795014633810.jpg';
  }

  router.get(
    '/admin/sponsor-matches',
    requireAdmin,
    requireAdminSection('03', '14'),
    (_req: AuthedRequest, res: Response) => {
      const db = getDb();
      res.json({ sponsorMatches: db.sponsor_matches || [] });
    }
  );

  router.post(
    '/admin/sponsor-matches',
    requireAdmin,
    requireAdminSection('03', '14'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const body = req.body as Partial<SponsorMatch>;
      const title = String(body.title || '').trim();
      const sponsorName = String(body.sponsorName || '').trim();
      if (title.length < 3 || sponsorName.length < 2) {
        res.status(400).json({ error: 'Match title (min 3 chars) and Sponsor Name are required.' });
        return;
      }

      const allowedTypes = new Set<SponsorType>(['Guild', 'YouTuber', 'Brand']);
      const sponsorType: SponsorType = allowedTypes.has(body.sponsorType as SponsorType)
        ? (body.sponsorType as SponsorType)
        : 'Guild';

      const attachedTour = body.attachedTournamentId
        ? db.tournaments.find((t) => t.id === body.attachedTournamentId) || null
        : null;

      const scheduledDate = body.scheduledAt ? new Date(body.scheduledAt) : new Date(Date.now() + 86400000);
      const scheduledIso = Number.isNaN(scheduledDate.getTime())
        ? new Date(Date.now() + 86400000).toISOString()
        : scheduledDate.toISOString();

      const nowIso = new Date().toISOString();
      const item: SponsorMatch = {
        id: generateId('spm'),
        title: title.slice(0, 90),
        sponsorName: sponsorName.slice(0, 60),
        sponsorType,
        sponsorHandle: String(body.sponsorHandle || '').trim().slice(0, 60),
        sponsorDescription: String(body.sponsorDescription || '').trim().slice(0, 600),
        sponsorLogoUrl: sanitizeLogoInput(body.sponsorLogoUrl),
        bannerLabel:
          String(body.bannerLabel || '').trim().slice(0, 90) ||
          `Sponsored by ${sponsorName.slice(0, 60)}`,
        instagramUrl: sanitizeWebUrlInput(body.instagramUrl),
        youtubeUrl: sanitizeWebUrlInput(body.youtubeUrl),
        youtubeLiveUrl: sanitizeWebUrlInput(body.youtubeLiveUrl),
        isLive: Boolean(body.isLive),
        attachedTournamentId: attachedTour ? attachedTour.id : null,
        attachedTournamentTitle: attachedTour ? attachedTour.title : null,
        scheduledAt: scheduledIso,
        prizeInfo: String(body.prizeInfo || '').trim().slice(0, 120),
        published: typeof body.published === 'boolean' ? body.published : true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (!Array.isArray(db.sponsor_matches)) db.sponsor_matches = [];
      db.sponsor_matches.unshift(item);

      addAuditLog(
        db,
        req.currentUser!,
        'CREATE_SPONSOR_MATCH',
        'sponsor_match',
        item.id,
        `Created sponsor match "${item.title}" (${item.bannerLabel})`,
        { oldValue: 'None', newValue: `${item.title} · isLive=${item.isLive}` }
      );
      saveDb(db);
      res.status(201).json({ sponsorMatch: item });
    }
  );

  router.patch(
    '/admin/sponsor-matches/:id',
    requireAdmin,
    requireAdminSection('03', '14'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const item = (db.sponsor_matches || []).find((s) => s.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Sponsor match not found.' });
        return;
      }

      const body = req.body as Partial<SponsorMatch>;
      const prevSnap = `${item.title} | isLive=${item.isLive} | published=${item.published}`;

      if (typeof body.title === 'string' && body.title.trim().length >= 3) {
        item.title = body.title.trim().slice(0, 90);
      }
      if (typeof body.sponsorName === 'string' && body.sponsorName.trim().length >= 2) {
        item.sponsorName = body.sponsorName.trim().slice(0, 60);
      }
      if (body.sponsorType && (['Guild', 'YouTuber', 'Brand'] as SponsorType[]).includes(body.sponsorType)) {
        item.sponsorType = body.sponsorType;
      }
      if (typeof body.sponsorHandle === 'string') item.sponsorHandle = body.sponsorHandle.trim().slice(0, 60);
      if (typeof body.sponsorDescription === 'string') {
        item.sponsorDescription = body.sponsorDescription.trim().slice(0, 600);
      }
      if (typeof body.sponsorLogoUrl === 'string') item.sponsorLogoUrl = sanitizeLogoInput(body.sponsorLogoUrl);
      if (typeof body.bannerLabel === 'string' && body.bannerLabel.trim()) {
        item.bannerLabel = body.bannerLabel.trim().slice(0, 90);
      }
      if (typeof body.instagramUrl === 'string') item.instagramUrl = sanitizeWebUrlInput(body.instagramUrl);
      if (typeof body.youtubeUrl === 'string') item.youtubeUrl = sanitizeWebUrlInput(body.youtubeUrl);
      if (typeof body.youtubeLiveUrl === 'string') item.youtubeLiveUrl = sanitizeWebUrlInput(body.youtubeLiveUrl);
      if (typeof body.isLive === 'boolean') item.isLive = body.isLive;
      if (typeof body.published === 'boolean') item.published = body.published;
      if (typeof body.prizeInfo === 'string') item.prizeInfo = body.prizeInfo.trim().slice(0, 120);
      if (body.attachedTournamentId !== undefined) {
        const t = body.attachedTournamentId
          ? db.tournaments.find((tour) => tour.id === body.attachedTournamentId) || null
          : null;
        item.attachedTournamentId = t ? t.id : null;
        item.attachedTournamentTitle = t ? t.title : null;
      }
      if (typeof body.scheduledAt === 'string' && body.scheduledAt.trim()) {
        const d = new Date(body.scheduledAt);
        if (!Number.isNaN(d.getTime())) item.scheduledAt = d.toISOString();
      }
      item.updatedAt = new Date().toISOString();

      addAuditLog(
        db,
        req.currentUser!,
        'UPDATE_SPONSOR_MATCH',
        'sponsor_match',
        item.id,
        `Updated sponsor match "${item.title}"`,
        { oldValue: prevSnap, newValue: `${item.title} | isLive=${item.isLive} | published=${item.published}` }
      );
      saveDb(db);
      res.json({ sponsorMatch: item });
    }
  );

  router.patch(
    '/admin/sponsor-matches/:id/live',
    requireAdmin,
    requireAdminSection('03', '14'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const item = (db.sponsor_matches || []).find((s) => s.id === req.params.id);
      if (!item) {
        res.status(404).json({ error: 'Sponsor match not found.' });
        return;
      }
      const { isLive, youtubeLiveUrl } = req.body as { isLive?: boolean; youtubeLiveUrl?: string };
      const prev = item.isLive;
      item.isLive = typeof isLive === 'boolean' ? isLive : !item.isLive;
      if (typeof youtubeLiveUrl === 'string' && youtubeLiveUrl.trim()) {
        item.youtubeLiveUrl = sanitizeWebUrlInput(youtubeLiveUrl);
      }
      item.updatedAt = new Date().toISOString();

      addAuditLog(
        db,
        req.currentUser!,
        'TOGGLE_SPONSOR_LIVE',
        'sponsor_match',
        item.id,
        `Set YouTube Live status for "${item.title}" to ${item.isLive ? 'LIVE' : 'OFFLINE'}`,
        { oldValue: `isLive=${prev}`, newValue: `isLive=${item.isLive}` }
      );
      saveDb(db);
      res.json({ sponsorMatch: item });
    }
  );

  router.delete(
    '/admin/sponsor-matches/:id',
    requireAdmin,
    requireAdminSection('03', '14'),
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
        recordType: 'sponsor_match',
        originalId: req.params.id,
        reason,
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      saveDb(db);
      res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
    }
  );

  // ---------------- ADMIN TRASH, RESTORE & DEDUPE MANAGEMENT ----------------
  const TRASH_TYPE_SECTION_MAP: Record<string, AdminSectionId[]> = {
    tournament: ['03', '01'],
    match: ['07', '01'],
    registration: ['04', '01'],
    match_result: ['08', '01'],
    team: ['10', '14', '01'],
    sponsor_match: ['03', '14', '01'],
    announcement: ['11', '01'],
    notification: ['11', '01'],
    bracket_match: ['07', '01'],
    support_ticket: ['14', '01'],
    dispute: ['14', '01'],
    match_history: ['07', '08', '01'],
  };

  router.get(
    '/admin/trash',
    requireAdmin,
    requireAdminSection('01', '03', '04', '07', '08', '11', '14'),
    (_req: AuthedRequest, res: Response) => {
      const db = getDb();
      const items = [...(db.admin_trash || [])].sort(
        (a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime()
      );
      res.json({ trashRecords: items });
    }
  );

  router.post(
    '/admin/trash/move',
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const { recordType, originalId, reason } = (req.body || {}) as {
        recordType?: string;
        originalId?: string;
        reason?: string;
      };
      if (!recordType || !originalId) {
        res.status(400).json({ error: 'recordType and originalId are required.' });
        return;
      }
      if (PROTECTED_FINANCIAL_AND_SECURITY_TYPES.has(recordType)) {
        res.status(403).json({
          error: 'Financial payment/wallet ledgers, security logs, and player accounts are protected and cannot be deleted.',
        });
        return;
      }
      const allowedSecs = TRASH_TYPE_SECTION_MAP[recordType];
      if (!allowedSecs) {
        res.status(400).json({ error: `Unsupported Trash recordType: ${recordType}` });
        return;
      }
      if (!hasAdminSection(req.currentAdmin, ...allowedSecs)) {
        res.status(403).json({
          error: `Forbidden: Section permission (${allowedSecs.join(' or ')}) required to move ${recordType} to Trash.`,
        });
        return;
      }
      const db = getDb();
      const outcome = moveRecordToTrash(db, req.currentUser!, req.currentAdmin!.email, {
        recordType: recordType as TrashRecordType,
        originalId,
        reason,
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      if (recordType === 'tournament') {
        void deleteTournamentFromFirestore(originalId);
      }
      saveDb(db);
      res.json({ ok: true, movedToTrash: true, trashRecord: outcome.trashRecord });
    }
  );

  router.post(
    '/admin/trash/:id/restore',
    requireAdmin,
    requireAdminSection('01', '03', '04', '07', '08', '11', '14'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const target = (db.admin_trash || []).find((t) => t.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Trash record not found.' });
        return;
      }
      const allowedSecs = TRASH_TYPE_SECTION_MAP[target.recordType] || ['01'];
      if (!hasAdminSection(req.currentAdmin, ...allowedSecs)) {
        res.status(403).json({
          error: `Forbidden: Section permission (${allowedSecs.join(' or ')}) required to restore ${target.recordType}.`,
        });
        return;
      }
      const outcome = restoreRecordFromTrash(db, req.currentUser!, req.currentAdmin!.email, req.params.id);
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      if (target.recordType === 'tournament') {
        const restoredTour = db.tournaments.find((t) => t.id === target.originalId);
        if (restoredTour) void syncTournamentToFirestore(restoredTour);
      }
      saveDb(db);
      res.json({ ok: true, restoredId: outcome.restoredId, trashRecord: outcome.trashRecord });
    }
  );

  router.delete(
    '/admin/trash/:id/permanent',
    requireAdmin,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      if (!req.currentAdmin!.isOwner && !hasAdminSection(req.currentAdmin, '01')) {
        res.status(403).json({
          error: 'Permanent Deletion is restricted to Project Owner / Section 01 Super Admin only.',
        });
        return;
      }
      const db = getDb();
      const { confirmPermanent, confirmPhrase } = (req.body || {}) as {
        confirmPermanent?: boolean;
        confirmPhrase?: string;
      };
      const outcome = permanentlyDeleteTrashRecord(
        db,
        req.currentUser!,
        req.currentAdmin!.email,
        req.params.id,
        { confirmPermanent, confirmPhrase }
      );
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      if (outcome.recordType === 'tournament') {
        void deleteTournamentFromFirestore(outcome.deletedOriginalId);
      }
      saveDb(db);
      res.json({ ok: true, permanentlyDeleted: true, deletedOriginalId: outcome.deletedOriginalId, recordType: outcome.recordType });
    }
  );

  router.post(
    '/admin/data/dedupe',
    requireAdmin,
    requireAdminSection('01', '04', '08'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const report = dedupeDatabaseRecordsToTrash(db, req.currentAdmin!.email);
      if (report.duplicateRegistrationsQuarantined > 0 || report.duplicateResultsQuarantined > 0) {
        addAuditLog(
          db,
          req.currentUser!,
          'ADMIN_DATA_DEDUPE',
          'system',
          'dedupe_audit',
          `Quarantined ${report.duplicateRegistrationsQuarantined} duplicate registration(s) and ${report.duplicateResultsQuarantined} duplicate result(s) to Trash`
        );
        saveDb(db);
      }
      res.json({ ok: true, report });
    }
  );

  // ---------------- PUBLIC-SAFE CLIENT TELEMETRY ----------------
  const telemetryRateWindow = new Map<string, number>();
  router.post('/telemetry/client-error', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      source?: string;
      feature?: string;
      message?: string;
      stack?: string;
      url?: string;
      statusCode?: number;
    };
    const rawMsg = sanitizeLogText(String(body.message || '').trim(), 280);
    if (!rawMsg || rawMsg.length < 3) {
      res.status(400).json({ error: 'Invalid telemetry payload.' });
      return;
    }
    const ipKey = req.ip || 'unknown';
    const rateKey = `${ipKey}:${rawMsg.slice(0, 60)}`;
    const now = Date.now();
    const lastSeen = telemetryRateWindow.get(rateKey) || 0;
    if (now - lastSeen < 8000) {
      res.json({ ok: true, throttled: true });
      return;
    }
    telemetryRateWindow.set(rateKey, now);
    if (telemetryRateWindow.size > 500) {
      telemetryRateWindow.clear();
    }

    const rawSource = String(body.source || '');
    const source: 'frontend' | 'api' | 'firebase' =
      rawSource === 'api'
        ? 'api'
        : rawSource === 'firebase'
          ? 'firebase'
          : 'frontend';

    const allowedFeatures = new Set<AiErrorFeature>([
      'admin_login',
      'registration_popup',
      'firebase_owner',
      'navigation',
      'payments',
      'database',
      'api',
      'ui',
      'other',
    ]);
    const feature: AiErrorFeature = allowedFeatures.has(body.feature as AiErrorFeature)
      ? (body.feature as AiErrorFeature)
      : inferErrorFeature(rawMsg, body.url);

    const db = getDb();
    const rec = recordRuntimeError(db, {
      source,
      feature,
      message: rawMsg,
      stack: body.stack,
      url: body.url,
      statusCode: typeof body.statusCode === 'number' ? body.statusCode : undefined,
    });
    saveDb(db);
    res.json({ ok: true, id: rec.id });
  });

  // ---------------- BOOYAH ARENA AI ECOSYSTEM & GUARDIAN ----------------
  const ALLOWED_ANALYTICAL_MODULES = new Set<AiModuleId>([
    'assistant',
    'tournament_ai',
    'registration_ai',
    'match_ai',
    'security_ai',
    'bug_ai',
    'firebase_ai',
    'performance_ai',
    'improvement_ai',
    'repair_engineer',
    'system_guardian',
    ...ALL_DEPARTMENT_IDS,
  ]);

  router.get(
    '/admin/ai/dashboard',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (_req: AuthedRequest, res: Response) => {
      const db = getDb();
      res.json(getAiDashboardSnapshot(db));
    }
  );

  router.post(
    '/admin/ai/module',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { moduleId, focusTopic, executionKind } = req.body as {
        moduleId?: AiModuleId;
        focusTopic?: string;
        executionKind?: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background';
      };
      if (!moduleId || !ALLOWED_ANALYTICAL_MODULES.has(moduleId)) {
        res.status(400).json({ error: 'Invalid AI module identifier.' });
        return;
      }
      const result = await runAiModuleAnalysis(db, moduleId, req.currentUser!.email, focusTopic, {
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        executionKind: executionKind || 'manual_readonly',
      });
      if (result.blocked) {
        res.status(423).json({
          ...result,
          error: result.gateReason || 'Blocked by Owner AI Control Center policy.',
        });
        return;
      }
      res.json(result);
    }
  );

  router.post(
    '/admin/ai/analyze',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const started = Date.now();
      const { focusTopic, executionKind } = req.body as {
        focusTopic?: string;
        executionKind?: 'manual_readonly' | 'autonomous';
      };
      const gate = evaluateAiExecutionGate({
        departmentId: 'analysis',
        actionType: 'inspect',
        capability: 'full_scan',
        executionKind: executionKind || 'manual_readonly',
        actor: req.currentUser!.email,
        actorRole: req.currentAdmin?.isOwner ? 'owner' : 'admin',
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
      });
      if (!gate.allowed) {
        res.status(423).json({ error: gate.reason, blocked: true, status: gate.status });
        return;
      }
      appendAiLog(db, {
        module: 'analysis',
        eventType: 'request',
        actor: req.currentUser!.email,
        summary: 'Ran Full Platform Health & Fair-Play Scan',
        details: focusTopic ? `Focus: ${focusTopic}` : 'Full DB scan',
        status: 'ok',
      });
      const report = await runAdminAiAnalysis(db, focusTopic);
      appendAiLog(db, {
        module: 'analysis',
        eventType: report.aiAvailable ? 'response' : 'error',
        actor: req.currentUser!.email,
        summary: report.aiAvailable
          ? 'Health & Fair-Play Scan completed'
          : 'Health Scan AI unavailable (deterministic fallback shown)',
        details: report.aiStatusMessage,
        modelUsed: report.modelUsed || undefined,
        durationMs: Date.now() - started,
        status: report.aiAvailable ? 'ok' : 'warning',
      });
      saveDb(db);
      res.json(report);
    }
  );

  router.post(
    '/admin/ai/ask',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const started = Date.now();
      const { question } = req.body as { question?: string };
      if (!question || question.trim().length < 3) {
        res.status(400).json({ error: 'Please enter an operational question (min 3 characters).' });
        return;
      }
      appendAiLog(db, {
        module: 'analysis',
        eventType: 'request',
        actor: req.currentUser!.email,
        summary: 'Master AI operational query',
        details: sanitizeLogText(question.trim(), 160),
        status: 'ok',
      });
      const result = await queryMasterAiCore(
        db,
        question,
        req.currentUser!.email,
        Boolean(req.currentAdmin?.isOwner)
      );
      if (result.blocked) {
        appendAiLog(db, {
          module: 'analysis',
          eventType: 'execution_blocked',
          actor: req.currentUser!.email,
          summary: 'Master AI query blocked by AI Control policy',
          details: result.aiStatusMessage,
          durationMs: Date.now() - started,
          status: 'warning',
        });
        saveDb(db);
        res.status(423).json({
          ...result,
          error: result.aiStatusMessage,
        });
        return;
      }
      appendAiLog(db, {
        module: 'analysis',
        eventType: 'response',
        actor: req.currentUser!.email,
        summary: 'Master AI answered query',
        details: result.aiStatusMessage,
        modelUsed: result.modelUsed || undefined,
        durationMs: Date.now() - started,
        status: 'ok',
      });
      saveDb(db);
      res.json(result);
    }
  );

  router.post(
    '/admin/ai/errors/:id/resolve',
    requireAdmin,
    requireAdminSection('01', '12'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const errRec = (db.ai_error_events || []).find((e) => e.id === req.params.id);
      if (!errRec) {
        res.status(404).json({ error: 'Captured error event not found.' });
        return;
      }
      errRec.resolved = true;
      appendAiLog(db, {
        module: 'bug_ai',
        eventType: 'response',
        actor: req.currentUser!.email,
        summary: `Marked runtime error "${errRec.id}" resolved`,
        details: errRec.message,
        status: 'ok',
      });
      saveDb(db);
      res.json({ errorEvent: errRec });
    }
  );

  router.post(
    '/admin/ai/alerts/:id/acknowledge',
    requireAdmin,
    requireAdminSection('01', '12', '13'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const alert = (db.ai_alerts || []).find((a) => a.id === req.params.id);
      if (!alert) {
        res.status(404).json({ error: 'AI alert not found.' });
        return;
      }
      alert.acknowledged = true;
      alert.acknowledgedAt = new Date().toISOString();
      alert.acknowledgedBy = req.currentUser!.email;
      saveDb(db);
      res.json({ alert });
    }
  );

  router.post(
    '/admin/ai/repairs/propose',
    requireAdmin,
    requireAdminSection('01', '12'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const body = (req.body || {}) as {
        errorId?: string;
        feature?: AiErrorFeature;
        targetFile?: string;
        issueDescription?: string;
        customPatchHunk?: AiRepairPatchHunk;
      };
      try {
        const proposal = await createAiRepairProposal(db, req.currentUser!, body);
        res.status(201).json({ proposal });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create repair proposal.' });
      }
    }
  );

  router.post(
    '/admin/ai/repairs/:id/guardian-verify',
    requireAdmin,
    requireAdminSection('01', '12'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      try {
        const proposal = await runGuardianVerification(db, req.params.id, req.currentUser!.email);
        res.json({ proposal });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Guardian verification failed.' });
      }
    }
  );

  router.post(
    '/admin/ai/repairs/:id/apply',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { note } = (req.body || {}) as { note?: string };
      try {
        const proposal = await applyApprovedRepair(db, req.currentUser!, req.params.id, note);
        res.json({ proposal });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to apply approved repair.' });
      }
    }
  );

  router.post(
    '/admin/ai/repairs/:id/rollback',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { reason } = (req.body || {}) as { reason?: string };
      try {
        const proposal = rollbackAppliedRepair(db, req.currentUser!, req.params.id, reason);
        res.json({ proposal });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Rollback failed.' });
      }
    }
  );

  router.post(
    '/admin/ai/repairs/:id/reject',
    requireAdmin,
    requireAdminSection('01', '12'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { note, manualReviewOnly } = (req.body || {}) as {
        note?: string;
        manualReviewOnly?: boolean;
      };
      try {
        const proposal = rejectRepairProposal(
          db,
          req.currentUser!,
          req.params.id,
          note,
          Boolean(manualReviewOnly)
        );
        res.json({ proposal });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Repair proposal not found.' });
      }
    }
  );

  // ---------------- OWNER AI CONTROL CENTER, MASTER AI & INFRASTRUCTURE ----------------
  router.get(
    '/owner/ai/control',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (_req: AuthedRequest, res: Response) => {
      const db = getDb();
      res.json(getAiDashboardSnapshot(db));
    }
  );

  router.post(
    '/owner/ai/global-switch',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { enabled } = (req.body || {}) as { enabled?: boolean };
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'Boolean "enabled" flag is required.' });
        return;
      }
      const db = getDb();
      const result = setGlobalAutonomousAi(enabled, req.currentAdmin!.email, 'owner', true);
      if (!result.ok) {
        res.status(403).json({ error: result.error || 'Only the verified Project Owner may toggle Global AI.' });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        enabled ? 'OWNER_ENABLE_GLOBAL_AI' : 'OWNER_DISABLE_GLOBAL_AI',
        'ai_control',
        'global_ai',
        `Set Global Autonomous AI switch to ${enabled ? 'ON' : 'OFF'}`
      );
      saveDb(db);
      res.json({ ok: result.ok, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/automations/:key',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const key = req.params.key as AiAutomationKey;
      const { enabled } = (req.body || {}) as { enabled?: boolean };
      if (!ALL_AUTOMATION_KEYS.includes(key)) {
        res.status(400).json({ error: 'Invalid automation key.' });
        return;
      }
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'Boolean "enabled" flag is required.' });
        return;
      }
      const db = getDb();
      const result = setAutomationControl(key, enabled, req.currentAdmin!.email, 'owner', true);
      if (!result.ok) {
        res.status(403).json({ error: result.error });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_TOGGLE_AI_AUTOMATION',
        'ai_control',
        key,
        `Set AI automation "${key}" to ${enabled ? 'ON' : 'OFF'}`
      );
      saveDb(db);
      res.json({ ok: true, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/departments/:deptId/toggle',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { enabled } = (req.body || {}) as { enabled?: boolean };
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'Boolean "enabled" flag is required.' });
        return;
      }
      const db = getDb();
      const result = setDepartmentEnabled(
        req.params.deptId,
        enabled,
        req.currentAdmin!.email,
        'owner',
        true
      );
      if (!result.ok) {
        res.status(403).json({ error: result.error });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        enabled ? 'OWNER_ENABLE_AI_DEPARTMENT' : 'OWNER_DISABLE_AI_DEPARTMENT',
        'ai_department',
        result.departmentId,
        `Set AI department "${result.departmentId}" to ${enabled ? 'ON' : 'OFF'}`
      );
      saveDb(db);
      res.json({ ok: true, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/config/rollback',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { version } = (req.body || {}) as { version?: number };
      if (typeof version !== 'number') {
        res.status(400).json({ error: 'Numeric configuration version is required.' });
        return;
      }
      const result = rollbackAiConfigVersion(version, req.currentAdmin!.email, true);
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      const db = getDb();
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_ROLLBACK_AI_CONFIG',
        'ai_control',
        `v${version}`,
        `Rolled back AI configuration to v${version}`
      );
      saveDb(db);
      res.json({ ok: true, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/config/approve',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { version } = (req.body || {}) as { version?: number };
      if (typeof version !== 'number') {
        res.status(400).json({ error: 'Numeric configuration version is required.' });
        return;
      }
      const result = approveAiConfigVersion(version, req.currentAdmin!.email, true);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      const db = getDb();
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_APPROVE_LOCK_AI_CONFIG',
        'ai_control',
        `v${version}`,
        `Approved and permanently locked AI configuration v${version}`
      );
      saveDb(db);
      res.json({ ok: true, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/config/manual-change',
    requireAdmin,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const { reason, changedFiles } = (req.body || {}) as { reason?: string; changedFiles?: string[] };
      const result = recordManualOwnerConfigChange(
        req.currentAdmin!.email,
        reason || 'Manual code/configuration change by Project Owner',
        Array.isArray(changedFiles) ? changedFiles : []
      );
      const db = getDb();
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_MANUAL_CONFIG_CHANGE',
        'ai_control',
        `v${result.snapshot.version}`,
        `Registered manual development change v${result.snapshot.version}: ${reason || 'Manual dev edit'}`
      );
      saveDb(db);
      res.json({ ok: true, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/missions',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const { title, objective, targetDepartments, executionKind } = (req.body || {}) as {
        title?: string;
        objective?: string;
        targetDepartments?: AiDepartmentId[];
        executionKind?: 'manual_readonly' | 'autonomous';
      };
      if (!title?.trim() || !objective?.trim()) {
        res.status(400).json({ error: 'Mission title and objective are required.' });
        return;
      }
      const db = getDb();
      const mission = await dispatchMasterMission(db, {
        title,
        objective,
        targetDepartments,
        requestedBy: req.currentUser!.email,
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        executionKind: executionKind || 'manual_readonly',
      });
      res.status(mission.stage === 'Blocked' ? 423 : 201).json({
        mission,
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.post(
    '/owner/ai/missions/:id/approve',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { notes } = (req.body || {}) as { notes?: string };
      const out = approveMasterMission(req.params.id, req.currentAdmin!.email, true, notes);
      if (!out.ok) {
        res.status(400).json({ error: out.error });
        return;
      }
      const db = getDb();
      res.json({ mission: out.mission, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/missions/:id/execute',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const out = await executeApprovedMasterMission(db, req.params.id, req.currentAdmin!.email, true);
      if (!out.ok) {
        res.status(423).json({ error: out.error, mission: out.mission });
        return;
      }
      res.json({ mission: out.mission, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/queue/enqueue',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (req: AuthedRequest, res: Response) => {
      const body = (req.body || {}) as {
        departmentId?: AiDepartmentId;
        title?: string;
        actionType?: string;
        executionKind?: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' | 'recovery' | 'owner_approved';
        automationKey?: AiAutomationKey | null;
        priority?: AiTaskPriority;
        ownerApproved?: boolean;
      };
      if (!body.departmentId || !ALL_DEPARTMENT_IDS.includes(body.departmentId)) {
        res.status(400).json({ error: 'Valid AI departmentId is required.' });
        return;
      }
      const task = enqueueAiTask({
        departmentId: body.departmentId,
        title: body.title || `${body.departmentId} queued task`,
        actionType: body.actionType || 'inspect',
        executionKind: body.executionKind || 'background',
        automationKey: body.automationKey || null,
        priority: body.priority || 'normal',
        createdBy: req.currentUser!.email,
        ownerApproved: Boolean(body.ownerApproved && req.currentAdmin?.isOwner),
      });
      res.status(201).json({ task, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/queue/process-next',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const out = await runQueuedAiWorkerStep(
        db,
        req.currentUser!.email,
        Boolean(req.currentAdmin?.isOwner)
      );
      const isBlockedStatus =
        out.status === 'BLOCKED' ||
        out.status === 'PAUSED_REAUTH_REQUIRED' ||
        out.status === 'WAITING_APPROVAL';
      res.status(isBlockedStatus ? 423 : 200).json({
        ...out,
        ...(isBlockedStatus ? { error: out.reason } : {}),
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.post(
    '/owner/ai/queue/:id/reauthorize',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const out = reauthorizeQueuedTask(req.params.id, req.currentAdmin!.email, true);
      if (!out.ok) {
        res.status(404).json({ error: out.error });
        return;
      }
      res.json({ task: out.task, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/queue/:id/cancel',
    requireAdmin,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const out = cancelQueuedTask(req.params.id, req.currentAdmin!.email);
      if (!out.ok) {
        res.status(404).json({ error: out.error });
        return;
      }
      res.json({ task: out.task, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/scheduler/toggle',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { enabled } = (req.body || {}) as { enabled?: boolean };
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'Boolean "enabled" flag is required.' });
        return;
      }
      const db = getDb();
      const out = setSchedulerRunning(enabled, req.currentAdmin!.email, true, async () => {
        const resScan = await runAiModuleAnalysis(db, 'system_monitoring', 'scheduler_worker', 'Scheduled check', {
          isOwnerActor: false,
          executionKind: 'scheduled',
        });
        return resScan.blocked ? `BLOCKED: ${resScan.gateReason}` : `OK (${resScan.findings.length} finding(s))`;
      });
      if (!out.ok) {
        res.status(423).json({ error: out.error });
        return;
      }
      res.json({ ok: true, running: out.running, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/scheduler/tick',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const out = await runControlledSchedulerTick(
        req.currentUser!.email,
        Boolean(req.currentAdmin?.isOwner),
        async () => {
          const resScan = await runAiModuleAnalysis(db, 'system_monitoring', req.currentUser!.email, 'Scheduled tick', {
            isOwnerActor: Boolean(req.currentAdmin?.isOwner),
            executionKind: 'scheduled',
          });
          return resScan.blocked ? `BLOCKED: ${resScan.gateReason}` : `OK (${resScan.findings.length} finding(s))`;
        }
      );
      res.status(out.executed ? 200 : 423).json({ ...out, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  router.post(
    '/owner/ai/model-engine',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const out = configureModelEngine(req.body || {}, true);
      if (!out.ok) {
        res.status(400).json({ error: out.error, modelEngine: out.modelEngine });
        return;
      }
      res.json({ ok: true, modelEngine: out.modelEngine, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/model-engine/test',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const result = await testExternalModelConnection(true);
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_TEST_AI_MODEL_CONNECTION',
        'ai_model_engine',
        result.modelEngine.externalModelName || 'unconfigured',
        result.ok
          ? `Verified external AI model connection (${result.modelEngine.externalProviderName}/${result.modelEngine.externalModelName})`
          : `External AI connection test failed: ${result.error || 'Unknown error'}`
      );
      saveDb(db);
      res.json({
        ok: result.ok,
        error: result.error || null,
        modelEngine: result.modelEngine,
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.get(
    '/admin/ai/departments/:deptId',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (req: AuthedRequest, res: Response) => {
      const deptId = req.params.deptId as AiDepartmentId;
      if (!ALL_DEPARTMENT_IDS.includes(deptId)) {
        res.status(400).json({ error: 'Invalid AI department identifier.' });
        return;
      }
      const control = getAiControlState();
      const infra = getAiInfrastructureState();
      res.json({
        department: control.departments[deptId],
        memory: infra.departmentMemories[deptId] || null,
        tasks: infra.taskQueue.filter((t) => t.departmentId === deptId).slice(0, 30),
        auditLogs: control.auditLogs.filter((a) => a.moduleId === deptId).slice(0, 30),
        relayMessages: infra.relayMessages
          .filter((m) => m.senderAi === deptId || m.receiverAi === deptId)
          .slice(0, 30),
      });
    }
  );

  router.post(
    '/admin/ai/departments/:deptId/run',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const deptId = req.params.deptId as AiDepartmentId;
      if (!ALL_DEPARTMENT_IDS.includes(deptId)) {
        res.status(400).json({ error: 'Invalid AI department identifier.' });
        return;
      }
      const { focusTopic, executionKind, mode } = (req.body || {}) as {
        focusTopic?: string;
        executionKind?: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background';
        mode?: 'web_research' | 'readonly_check';
      };
      const db = getDb();
      const trimmedTopic = typeof focusTopic === 'string' ? focusTopic.trim() : '';
      const shouldRunLiveWebResearch =
        deptId === 'research' &&
        (mode === 'web_research' ||
          (trimmedTopic.length >= 3 && !trimmedTopic.startsWith('phase2 functional check')));

      if (shouldRunLiveWebResearch) {
        const topic = trimmedTopic || 'Free Fire India Esports tournament governance guidelines';
        const report = await runRealResearchTask(db, {
          topic,
          actor: req.currentUser!.email,
          isOwnerActor: Boolean(req.currentAdmin?.isOwner),
          executionKind: executionKind === 'autonomous' ? 'autonomous' : 'manual_readonly',
        });
        if (report.status === 'Blocked') {
          res.status(423).json({
            advisoryOnly: true,
            blocked: true,
            gateReason: report.errorMessage || 'Blocked by Owner AI Control Center policy.',
            error: report.errorMessage || 'Blocked by Owner AI Control Center policy.',
            moduleId: 'research',
            moduleName: 'Research AI',
            generatedAt: report.completedAt,
            durationMs: report.durationMs,
            metrics: {
              sourcesVerified: 0,
              findingsCount: 0,
              confidencePct: 0,
              status: report.status,
            },
            findings: [],
            recommendations: report.recommendations,
            aiAvailable: false,
            aiStatusMessage: report.errorMessage || 'Research AI blocked',
            aiSummary: null,
            modelUsed: null,
            researchReport: report,
            snapshot: getAiDashboardSnapshot(db),
          });
          return;
        }
        if (report.status === 'Failed') {
          res.status(502).json({
            advisoryOnly: true,
            error: report.errorMessage || 'Real web research failed with zero retrievable verified sources.',
            moduleId: 'research',
            moduleName: 'Research AI',
            generatedAt: report.completedAt,
            durationMs: report.durationMs,
            metrics: {
              sourcesVerified: report.sources.length,
              findingsCount: report.findings.length,
              confidencePct: report.confidenceScorePct,
              status: report.status,
            },
            findings: [],
            recommendations: report.recommendations,
            aiAvailable: false,
            aiStatusMessage: report.errorMessage || 'Research failed',
            aiSummary: null,
            modelUsed: null,
            researchReport: report,
            snapshot: getAiDashboardSnapshot(db),
          });
          return;
        }
        res.json({
          advisoryOnly: true,
          moduleId: 'research',
          moduleName: 'Research AI',
          generatedAt: report.completedAt,
          durationMs: report.durationMs,
          metrics: {
            sourcesVerified: report.sources.length,
            findingsCount: report.findings.length,
            conflictsDetected: report.conflictingInformation.length,
            confidencePct: report.confidenceScorePct,
            provider: report.providerUsed,
          },
          findings: report.findings.map((f, idx) => ({
            id: `${report.id}_f_${idx + 1}`,
            severity:
              f.verificationStatus === 'Conflicting'
                ? ('warning' as const)
                : ('info' as const),
            title: `${f.verificationStatus}: ${f.claim.slice(0, 72)}`,
            detail: f.evidenceSummary,
          })),
          recommendations: report.recommendations,
          aiAvailable: true,
          aiStatusMessage: `Real Web Research (${report.providerUsed}) · ${report.confidenceLevel} (${report.confidenceScorePct}%)`,
          aiSummary: report.supportingEvidence.join(' | '),
          modelUsed: report.providerUsed,
          researchReport: report,
          snapshot: getAiDashboardSnapshot(db),
        });
        return;
      }

      const result = await runAiModuleAnalysis(db, deptId, req.currentUser!.email, focusTopic, {
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        executionKind: executionKind || 'manual_readonly',
      });
      if (result.blocked) {
        res.status(423).json({
          ...result,
          error: result.gateReason || 'Blocked by Owner AI Control Center policy.',
          snapshot: getAiDashboardSnapshot(db),
        });
        return;
      }
      res.json({
        ...result,
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.get(
    '/owner/ai/relay/messages',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (_req: AuthedRequest, res: Response) => {
      const infra = getAiInfrastructureState();
      const msgs = infra.relayMessages || [];
      res.json({
        messages: msgs,
        summary: {
          total: msgs.length,
          verified: msgs.filter((m) => m.verificationStatus === 'Verified').length,
          rejected: msgs.filter((m) => m.verificationStatus === 'Rejected').length,
          blocked: msgs.filter((m) => m.permissionStatus === 'Blocked').length,
          loopDetected: msgs.filter((m) => m.loopDetected).length,
          duplicateBlocked: msgs.filter((m) => m.duplicateBlocked).length,
          conflictDetected: msgs.filter((m) => m.conflictDetected).length,
        },
      });
    }
  );

  router.post(
    '/owner/ai/memory/:deptId/clear',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const deptId = req.params.deptId as AiDepartmentId;
      if (!ALL_DEPARTMENT_IDS.includes(deptId)) {
        res.status(400).json({ error: 'Invalid AI department ID.' });
        return;
      }
      const mem = clearDepartmentMemory(deptId);
      res.json({ memory: mem, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/memory/backup',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { label } = (req.body || {}) as { label?: string };
      const manifest = createAiMemoryBackup(req.currentAdmin!.email, label);
      res.status(201).json({ manifest, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/memory/backups/:id/restore',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { ownerApproved } = (req.body || {}) as { ownerApproved?: boolean };
      const out = restoreAiMemoryBackup(
        req.params.id,
        req.currentAdmin!.email,
        true,
        Boolean(ownerApproved)
      );
      if (!out.ok) {
        res.status(423).json({ error: out.error });
        return;
      }
      res.json({ ok: true, manifest: out.manifest, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/relay/dispatch',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (req: AuthedRequest, res: Response) => {
      const { senderAi, receiverAi, missionId, priority, category, evidence, payloadSummary, loopHops } = (req.body ||
        {}) as {
        senderAi?: AiDepartmentId | 'master_ai';
        receiverAi?: AiDepartmentId | 'master_ai';
        missionId?: string;
        priority?: AiTaskPriority;
        category?: 'diagnostic' | 'verification' | 'alert' | 'coordination' | 'repair' | 'recovery' | 'research' | 'learning';
        evidence?: string;
        payloadSummary?: string;
        loopHops?: number;
      };
      if (!senderAi || !receiverAi || !missionId || !payloadSummary) {
        res.status(400).json({ error: 'senderAi, receiverAi, missionId, and payloadSummary are required.' });
        return;
      }
      const msg = dispatchRelayMessage({
        senderAi,
        receiverAi,
        missionId,
        priority,
        category: category || 'coordination',
        evidence: evidence || '',
        payloadSummary,
        actor: req.currentUser!.email,
        actorRole: req.currentAdmin?.isOwner ? 'owner' : 'admin',
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        loopHops,
      });
      res.status(msg.permissionStatus === 'Blocked' || msg.verificationStatus === 'Rejected' ? 423 : 201).json({
        message: msg,
        snapshot: getAiDashboardSnapshot(getDb()),
      });
    }
  );

  router.post(
    '/owner/ai/execute-action',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (req: AuthedRequest, res: Response) => {
      const {
        departmentId,
        actionType,
        capability,
        executionKind,
        automationKey,
        ownerApproved,
      } = (req.body || {}) as {
        departmentId?: AiDepartmentId;
        actionType?: string;
        capability?: string;
        executionKind?: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' | 'recovery' | 'owner_approved';
        automationKey?: AiAutomationKey | null;
        ownerApproved?: boolean;
      };
      if (!departmentId || !actionType) {
        res.status(400).json({ error: 'departmentId and actionType are required.' });
        return;
      }
      const gate = evaluateAiExecutionGate({
        departmentId,
        actionType,
        capability: capability || actionType,
        executionKind: executionKind || 'autonomous',
        automationKey: automationKey || null,
        actor: req.currentUser!.email,
        actorRole: req.currentAdmin?.isOwner ? 'owner' : 'ai',
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        ownerApproved: Boolean(ownerApproved && req.currentAdmin?.isOwner),
      });
      if (!gate.allowed) {
        res.status(423).json({
          allowed: false,
          status: gate.status,
          error: gate.reason,
          auditEntry: gate.auditEntry,
        });
        return;
      }
      res.json({
        allowed: true,
        status: gate.status,
        reason: gate.reason,
        auditEntry: gate.auditEntry,
      });
    }
  );

  router.post(
    '/owner/ai/security-guardian/scan',
    requireAdmin,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const briefing = runMasterAiSecurityGuardian(db, req.currentAdmin!.email, true, {
        dispatchRelay: true,
      });
      saveDb(db);
      res.json({ briefing, snapshot: getAiDashboardSnapshot(db) });
    }
  );

  // ---------------- PHASE 4: RESEARCH AI, 5-LAYER MEMORY, LEARNING AI, RELAY V2 & SELF-IMPROVE ----------------
  router.get(
    '/owner/ai/research/reports',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (_req: AuthedRequest, res: Response) => {
      const reports = listResearchReports();
      const topicKnowledge = listTopicKnowledge();
      res.json({
        reports,
        topicKnowledge,
        totalReports: reports.length,
        failedReports: reports.filter((r) => r.status === 'Failed').length,
        searchApiConfigured: Boolean(process.env.BOOYAH_SEARCH_API_KEY?.trim()),
      });
    }
  );

  router.post(
    '/admin/ai/research/run',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const { topic, executionKind, missionId } = (req.body || {}) as {
        topic?: string;
        executionKind?: 'manual_readonly' | 'autonomous';
        missionId?: string | null;
      };
      if (!topic || topic.trim().length < 3) {
        res.status(400).json({ error: 'Please provide a research topic (minimum 3 characters).' });
        return;
      }
      const db = getDb();
      const report = await runRealResearchTask(db, {
        topic: topic.trim(),
        actor: req.currentUser!.email,
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        executionKind: executionKind || 'manual_readonly',
        missionId: missionId || null,
      });
      const snapshot = getAiDashboardSnapshot(db);
      if (report.status === 'Blocked') {
        res.status(423).json({
          error: report.errorMessage || 'Research AI blocked by Owner AI Control Center policy.',
          blocked: true,
          report,
          snapshot,
        });
        return;
      }
      if (report.status === 'Failed') {
        res.status(502).json({
          error: report.errorMessage || 'Real web research failed; zero verified sources could be retrieved.',
          failed: true,
          report,
          snapshot,
        });
        return;
      }
      res.json({ report, snapshot });
    }
  );

  router.get(
    '/owner/ai/memory/:deptId/layers',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (req: AuthedRequest, res: Response) => {
      const deptId = req.params.deptId as AiDepartmentId;
      if (!ALL_DEPARTMENT_IDS.includes(deptId)) {
        res.status(400).json({ error: 'Invalid AI department ID.' });
        return;
      }
      const layerParam = typeof req.query.layer === 'string' ? req.query.layer.trim() : '';
      const layer =
        layerParam && ALL_MEMORY_LAYERS.includes(layerParam as AiMemoryLayerName)
          ? (layerParam as AiMemoryLayerName)
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const limitRaw = Number(req.query.limit || 50);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 50;
      const out = queryDepartmentMemoryLayers(deptId, { layer, search, limit });
      res.json({
        departmentId: deptId,
        memory: out.memory,
        matchedEntries: out.matchedEntries,
      });
    }
  );

  router.post(
    '/owner/ai/memory/:deptId/entry',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const deptId = req.params.deptId as AiDepartmentId;
      if (!ALL_DEPARTMENT_IDS.includes(deptId)) {
        res.status(400).json({ error: 'Invalid AI department ID.' });
        return;
      }
      const { layer, key, summary, accuracyTag, sourceRef, confidence } = (req.body || {}) as {
        layer?: AiMemoryLayerName;
        key?: string;
        summary?: string;
        accuracyTag?: 'verified' | 'advisory' | 'anomaly';
        sourceRef?: string;
        confidence?: number;
      };
      if (!layer || !ALL_MEMORY_LAYERS.includes(layer)) {
        res.status(400).json({ error: 'Valid memory layer (working, episodic, knowledge, procedural, feedback) is required.' });
        return;
      }
      if (!key?.trim() || !summary?.trim()) {
        res.status(400).json({ error: 'Memory entry key and summary are required.' });
        return;
      }
      try {
        const memory = writeDepartmentMemoryLayer(deptId, {
          layer,
          key: key.trim(),
          summary: summary.trim(),
          accuracyTag: accuracyTag || 'verified',
          sourceRef: sourceRef?.trim() || `owner:${req.currentAdmin!.email}`,
          confidence: typeof confidence === 'number' ? confidence : undefined,
          writtenBy: req.currentAdmin!.email,
        });
        res.status(201).json({ memory, snapshot: getAiDashboardSnapshot(getDb()) });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Memory write denied.';
        res.status(423).json({ error: message, blocked: true });
      }
    }
  );

  router.post(
    '/owner/ai/memory/:deptId/clear-layer',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const deptId = req.params.deptId as AiDepartmentId;
      const { layer } = (req.body || {}) as { layer?: AiMemoryLayerName };
      if (!ALL_DEPARTMENT_IDS.includes(deptId)) {
        res.status(400).json({ error: 'Invalid AI department ID.' });
        return;
      }
      if (!layer || !ALL_MEMORY_LAYERS.includes(layer)) {
        res.status(400).json({ error: 'Valid memory layer name is required.' });
        return;
      }
      const memory = clearDepartmentMemoryLayer(deptId, layer);
      res.json({ memory, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/learning/curate',
    requireAdmin,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const out = runLearningCurationCycle(db, req.currentAdmin!.email, true);
      const snapshot = getAiDashboardSnapshot(db);
      if (out.blocked) {
        res.status(423).json({ ...out, error: out.reason, snapshot });
        return;
      }
      res.json({ ...out, snapshot });
    }
  );

  router.post(
    '/owner/ai/relay/sweep-timeouts',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (_req: AuthedRequest, res: Response) => {
      const out = sweepExpiredRelayTimeouts();
      res.json({ ...out, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.post(
    '/owner/ai/relay/:messageId/retry',
    requireAdmin,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const out = retryRelayMessage(req.params.messageId, req.currentAdmin!.email, true);
      if (!out.ok) {
        res.status(423).json({ error: out.error || 'Relay retry blocked.' });
        return;
      }
      res.json({ ok: true, message: out.message, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  router.get(
    '/owner/ai/self-improve',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (_req: AuthedRequest, res: Response) => {
      res.json({ cycles: listSelfImprovementCycles() });
    }
  );

  router.post(
    '/owner/ai/self-improve/run',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      const { departmentId, targetArea, skipTscCheck } = (req.body || {}) as {
        departmentId?: AiDepartmentId;
        targetArea?: string;
        skipTscCheck?: boolean;
      };
      if (!targetArea?.trim()) {
        res.status(400).json({ error: 'Target area description is required for sandbox evaluation.' });
        return;
      }
      const db = getDb();
      const cycle = await runSelfImprovementCycle(db, {
        departmentId: departmentId && ALL_DEPARTMENT_IDS.includes(departmentId) ? departmentId : 'development',
        targetArea: targetArea.trim(),
        actor: req.currentAdmin!.email,
        isOwnerActor: true,
        skipTscCheck: Boolean(skipTscCheck),
      });
      const snapshot = getAiDashboardSnapshot(db);
      if (cycle.status === 'Blocked Policy Violation') {
        res.status(403).json({
          error: cycle.blockedReason || 'Blocked protected security/database boundary.',
          blocked: true,
          cycle,
          snapshot,
        });
        return;
      }
      res.status(201).json({ cycle, snapshot });
    }
  );

  router.post(
    '/owner/ai/self-improve/:id/approve',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const out = approveSelfImprovementCycle(req.params.id, req.currentAdmin!.email, true);
      if (!out.ok) {
        res.status(400).json({ error: out.error });
        return;
      }
      res.json({ ok: true, cycle: out.cycle, snapshot: getAiDashboardSnapshot(getDb()) });
    }
  );

  // ---------------- MASTER AI INTELLIGENCE HUB, PROBLEM CENTER & OWNER CHAT ----------------
  router.get(
    '/owner/ai/intelligence/overview',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (req: AuthedRequest, res: Response) => {
      const windowRaw = Number(req.query.windowMinutes || 15);
      const windowMinutes = windowRaw === 10 ? 10 : 15;
      const db = getDb();
      const overview = getIntelligenceHubOverview(db, windowMinutes);
      res.json({ overview });
    }
  );

  router.post(
    '/owner/ai/problems/scan',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const { autoInvestigate } = (req.body || {}) as { autoInvestigate?: boolean };
      const db = getDb();
      const out = await scanAndEnqueueDetectedProblems(db, {
        actor: req.currentUser!.email,
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        autoInvestigate: autoInvestigate !== false,
      });
      res.json({
        ...out,
        overview: getIntelligenceHubOverview(db, 15),
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.post(
    '/owner/ai/problems/trigger',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const { title, description, severity, affectedModules, runImmediately } = (req.body || {}) as {
        title?: string;
        description?: string;
        severity?: 'critical' | 'high' | 'medium' | 'low';
        affectedModules?: string[];
        runImmediately?: boolean;
      };
      if (!title?.trim() || !description?.trim()) {
        res.status(400).json({ error: 'Problem title and description are required.' });
        return;
      }
      const db = getDb();
      const out = await triggerProblemInvestigation(db, {
        title: title.trim(),
        description: description.trim(),
        severity: severity || 'high',
        sourceCategory: 'manual_trigger',
        detectedByAi: req.currentAdmin?.isOwner ? 'owner' : 'master_ai',
        affectedModules,
        actor: req.currentUser!.email,
        isOwnerActor: Boolean(req.currentAdmin?.isOwner),
        runImmediately: runImmediately !== false,
      });
      res.status(201).json({
        ...out,
        overview: getIntelligenceHubOverview(db, 15),
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.post(
    '/owner/ai/problems/:id/investigate',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    async (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const out = await investigateQueuedProblem(
        db,
        req.params.id,
        req.currentUser!.email,
        Boolean(req.currentAdmin?.isOwner)
      );
      if (!out.ok) {
        res.status(out.ticket ? 423 : 404).json({
          error: out.error || 'Investigation blocked or problem not found.',
          ticket: out.ticket,
          overview: getIntelligenceHubOverview(db, 15),
        });
        return;
      }
      res.json({
        ok: true,
        ticket: out.ticket,
        overview: getIntelligenceHubOverview(db, 15),
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.post(
    '/owner/ai/problems/:id/decision',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { decision, note } = (req.body || {}) as {
        decision?: 'approve' | 'reject' | 'resolve';
        note?: string;
      };
      if (!decision || !['approve', 'reject', 'resolve'].includes(decision)) {
        res.status(400).json({ error: 'Valid decision ("approve", "reject", or "resolve") is required.' });
        return;
      }
      const db = getDb();
      const out = decideOnProblemTicket(db, {
        problemId: req.params.id,
        decision,
        note,
        ownerEmail: req.currentAdmin!.email,
        isOwnerActor: true,
      });
      if (!out.ok) {
        res.status(404).json({ error: out.error });
        return;
      }
      res.json({
        ok: true,
        ticket: out.ticket,
        overview: getIntelligenceHubOverview(db, 15),
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.get(
    '/owner/ai/chat',
    requireAdmin,
    requireProjectOwner,
    (_req: AuthedRequest, res: Response) => {
      res.json({
        chatHistory: getOwnerChatHistory(),
      });
    }
  );

  router.post(
    '/owner/ai/chat',
    requireAdmin,
    requireProjectOwner,
    async (req: AuthedRequest, res: Response) => {
      const { message } = (req.body || {}) as { message?: string };
      if (!message?.trim()) {
        res.status(400).json({ error: 'Chat message cannot be empty.' });
        return;
      }
      const db = getDb();
      const out = await postOwnerChatMessage(db, {
        message: message.trim(),
        actorEmail: req.currentAdmin!.email,
        isOwnerActor: true,
      });
      res.json({
        ...out,
        overview: getIntelligenceHubOverview(db, 15),
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.post(
    '/owner/ai/chat/clear',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const out = clearOwnerChatHistory(db, req.currentAdmin!.email, true);
      res.json({
        ...out,
        overview: getIntelligenceHubOverview(db, 15),
      });
    }
  );

  router.post(
    '/owner/ai/knowledge/instruction',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const { title, instruction, targetScope } = (req.body || {}) as {
        title?: string;
        instruction?: string;
        targetScope?: string;
      };
      if (!title?.trim() || !instruction?.trim()) {
        res.status(400).json({ error: 'Instruction title and details are required.' });
        return;
      }
      const out = addOwnerInstruction({
        author: req.currentAdmin!.email,
        isOwnerActor: true,
        title: title.trim(),
        instruction: instruction.trim(),
        targetScope,
      });
      if (!out.ok) {
        res.status(403).json({ error: out.error });
        return;
      }
      const db = getDb();
      res.status(201).json({
        record: out.record,
        overview: getIntelligenceHubOverview(db, 15),
        snapshot: getAiDashboardSnapshot(db),
      });
    }
  );

  router.get(
    '/owner/ai/memory/cross-read',
    requireAdmin,
    requireAdminSection('12', '01', '13'),
    (req: AuthedRequest, res: Response) => {
      const requesterRaw = String(req.query.requesterAi || 'master_ai').trim();
      const targetRaw = String(req.query.targetAi || '').trim() as AiDepartmentId;
      const layerRaw = typeof req.query.layer === 'string' ? req.query.layer.trim() : '';
      const layer =
        layerRaw && ALL_MEMORY_LAYERS.includes(layerRaw as AiMemoryLayerName)
          ? (layerRaw as AiMemoryLayerName)
          : undefined;
      const requesterAi =
        requesterRaw === 'master_ai'
          ? 'master_ai'
          : ALL_DEPARTMENT_IDS.includes(requesterRaw as AiDepartmentId)
            ? (requesterRaw as AiDepartmentId)
            : null;
      if (!requesterAi || !ALL_DEPARTMENT_IDS.includes(targetRaw)) {
        res.status(400).json({ error: 'Valid requesterAi and targetAi parameters are required.' });
        return;
      }
      const ownerOverride = req.query.ownerOverride === 'true' && Boolean(req.currentAdmin?.isOwner);
      const out = checkAndLogCrossAiMemoryRead({
        requesterAi,
        targetAi: targetRaw,
        layer,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        ownerOverride,
      });
      if (!out.allowed) {
        res.status(403).json({ ...out, error: out.reason });
        return;
      }
      res.json(out);
    }
  );

  // ---------------- OWNER-EXCLUSIVE SECURITY, EMERGENCY & RECOVERY CONTROL CENTER ----------------
  router.get(
    '/owner/security/overview',
    requireAdmin,
    requireProjectOwner,
    (_req: AuthedRequest, res: Response) => {
      const db = getDb();
      const integrity = inspectSystemIntegrity(db, { autoInitBaseline: false });
      const auditIntegrity = verifyAuditChain(db);
      const vaultHealth = inspectVaultHealth();
      const ownerAliasPolicy = getOwnerAliasPolicy();
      const guardianBriefing = buildGuardianSecurityBriefing(db);
      const activeSessions = (db.admin_sessions || [])
        .filter((s) => !s.revoked && s.expiresAt > Date.now())
        .sort((a, b) => b.createdAt - a.createdAt);

      res.json({
        incidents: (db.security_incidents || []).slice(0, 1000),
        totalIncidentCount: (db.security_incidents || []).length,
        blocks: (db.security_blocks || []).slice(0, 80),
        activeSessions,
        auditIntegrity,
        vaultHealth,
        ownerAliasPolicy,
        guardianBriefing,
        fileIntegrity: integrity.fileIntegrity,
        externalConnections: integrity.externalConnections,
        baselineInitializedAt: integrity.baselineInitializedAt,
        baselineHistoryCount: integrity.baselineHistoryCount,
        backups: listBackups(),
        backupSchedule: getBackupScheduleConfig(db),
        syncStatus: getFirestoreSyncStatus(),
        settings: db.admin_settings,
      });
    }
  );

  router.get(
    '/owner/persistence/audit',
    requireAdmin,
    requireProjectOwner,
    (_req: AuthedRequest, res: Response) => {
      try {
        const report = runStagingMigrationAudit();
        res.json(report);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    }
  );

  router.post(
    '/owner/security/lockdown',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { enabled, reason } = (req.body || {}) as { enabled?: boolean; reason?: string };
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'Boolean "enabled" flag is required.' });
        return;
      }

      const prevState = Boolean(db.admin_settings.emergencyLockdown);
      const cleanReason = sanitizeLogText(
        reason || (enabled ? 'Emergency Lockdown initiated by Project Owner' : ''),
        280
      );
      db.admin_settings.emergencyLockdown = enabled;
      db.admin_settings.lockdownReason = enabled ? cleanReason : '';
      db.admin_settings.emergencyUpdatedBy = req.currentAdmin!.email;
      db.admin_settings.emergencyUpdatedAt = new Date().toISOString();
      db.admin_settings.updatedBy = req.currentAdmin!.id;
      db.admin_settings.updatedAt = new Date().toISOString();

      let revokedSessionsCount = 0;
      if (enabled) {
        revokedSessionsCount = revokeAllNonOwnerSessions(db);
      }

      recordSecurityIncident(db, {
        type: enabled ? 'EMERGENCY_LOCKDOWN_ENABLED' : 'EMERGENCY_LOCKDOWN_LIFTED',
        severity: enabled ? 'critical' : 'low',
        ip: getClientIp(req),
        actorEmail: req.currentAdmin!.email,
        actorId: req.currentAdmin!.id,
        route: '/api/owner/security/lockdown',
        detail: enabled
          ? `Owner enabled Emergency Lockdown (${revokedSessionsCount} Sub-Admin session(s) revoked). Reason: ${cleanReason}`
          : 'Owner lifted Emergency System Lockdown.',
        resolved: !enabled,
      });

      addAuditLog(
        db,
        req.currentUser!,
        enabled ? 'OWNER_ENABLE_LOCKDOWN' : 'OWNER_DISABLE_LOCKDOWN',
        'admin_settings',
        'security',
        enabled
          ? `Enabled Emergency System Lockdown; revoked ${revokedSessionsCount} non-Owner session(s)`
          : 'Disabled Emergency System Lockdown',
        { oldValue: `lockdown=${prevState}`, newValue: `lockdown=${enabled}` }
      );
      saveDb(db);
      saveEmergencyShutdownState({
        emergencyLockdown: enabled,
        lockdownReason: cleanReason,
        emergencyUpdatedBy: req.currentAdmin!.email,
        emergencyUpdatedAt: db.admin_settings.emergencyUpdatedAt,
      });
      void syncSystemStatusToFirestore({
        emergencyShutdown: Boolean(db.admin_settings.emergencyShutdown),
        shutdownMessage: db.admin_settings.shutdownMessage || '',
        emergencyLockdown: enabled,
        lockdownReason: cleanReason,
        maintenanceMode: Boolean(db.admin_settings.maintenanceMode),
        updatedBy: req.currentAdmin!.email,
        updatedAt: db.admin_settings.emergencyUpdatedAt,
      });

      res.json({
        settings: db.admin_settings,
        revokedSessionsCount,
        systemStatus: getPublicSystemStatus(db),
      });
    }
  );

  router.post(
    '/owner/security/shutdown',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { enabled, message } = (req.body || {}) as { enabled?: boolean; message?: string };
      if (typeof enabled !== 'boolean') {
        res.status(400).json({ error: 'Boolean "enabled" flag is required.' });
        return;
      }

      const prevState = Boolean(db.admin_settings.emergencyShutdown);
      const cleanMessage = sanitizeLogText(
        message ||
          (enabled
            ? 'BOOYAH ARENA is in Emergency System Shutdown ordered by the Project Owner.'
            : ''),
        280
      );
      db.admin_settings.emergencyShutdown = enabled;
      db.admin_settings.shutdownMessage = enabled ? cleanMessage : '';
      db.admin_settings.emergencyUpdatedBy = req.currentAdmin!.email;
      db.admin_settings.emergencyUpdatedAt = new Date().toISOString();
      db.admin_settings.updatedBy = req.currentAdmin!.id;
      db.admin_settings.updatedAt = new Date().toISOString();

      recordSecurityIncident(db, {
        type: enabled ? 'EMERGENCY_SHUTDOWN_ENABLED' : 'EMERGENCY_SHUTDOWN_RECOVERED',
        severity: enabled ? 'critical' : 'low',
        ip: getClientIp(req),
        actorEmail: req.currentAdmin!.email,
        actorId: req.currentAdmin!.id,
        route: '/api/owner/security/shutdown',
        detail: enabled ? `Owner activated Emergency Shutdown: ${cleanMessage}` : 'Owner recovered platform from Emergency Shutdown.',
        resolved: !enabled,
      });

      addAuditLog(
        db,
        req.currentUser!,
        enabled ? 'OWNER_ENABLE_SHUTDOWN' : 'OWNER_DISABLE_SHUTDOWN',
        'admin_settings',
        'security',
        enabled ? `Activated Emergency System Shutdown (${cleanMessage})` : 'Deactivated Emergency System Shutdown',
        { oldValue: `shutdown=${prevState}`, newValue: `shutdown=${enabled}` }
      );
      saveDb(db);
      saveEmergencyShutdownState({
        emergencyShutdown: enabled,
        shutdownMessage: enabled ? cleanMessage : '',
        emergencyUpdatedBy: req.currentAdmin!.email,
        emergencyUpdatedAt: db.admin_settings.emergencyUpdatedAt,
      });
      void syncSystemStatusToFirestore({
        emergencyShutdown: enabled,
        shutdownMessage: enabled ? cleanMessage : '',
        emergencyLockdown: Boolean(db.admin_settings.emergencyLockdown),
        lockdownReason: db.admin_settings.lockdownReason || '',
        maintenanceMode: Boolean(db.admin_settings.maintenanceMode),
        updatedBy: req.currentAdmin!.email,
        updatedAt: db.admin_settings.emergencyUpdatedAt,
      });

      res.json({
        settings: db.admin_settings,
        systemStatus: getPublicSystemStatus(db),
      });
    }
  );

  router.post(
    '/owner/security/sessions/:sessionId/revoke',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const target = db.admin_sessions.find((s) => s.sessionId === req.params.sessionId);
      if (!target) {
        res.status(404).json({ error: 'Admin session not found.' });
        return;
      }
      if (target.sessionId === req.adminSession!.sessionId) {
        res.status(400).json({ error: 'Use Logout to end your own active Owner session.' });
        return;
      }
      target.revoked = true;
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_REVOKE_ADMIN_SESSION',
        'admin_session',
        target.sessionId,
        `Owner terminated session for ${target.email}`
      );
      saveDb(db);
      res.json({ ok: true, sessionId: target.sessionId });
    }
  );

  router.post(
    '/owner/security/sessions/revoke-all-subadmins',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const revokedCount = revokeAllNonOwnerSessions(db);
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_REVOKE_ALL_SUBADMIN_SESSIONS',
        'admin_session',
        'all_subadmins',
        `Owner revoked ${revokedCount} active Sub-Admin session(s)`
      );
      saveDb(db);
      res.json({ ok: true, revokedCount });
    }
  );

  router.post(
    '/owner/security/blocks/:blockId/lift',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const block = liftSecurityBlock(db, req.params.blockId, req.currentAdmin!.email);
      if (!block) {
        res.status(404).json({ error: 'Security block record not found.' });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_LIFT_SECURITY_BLOCK',
        'security_block',
        block.id,
        `Lifted security restriction for ${block.scope}:${block.key}`
      );
      saveDb(db);
      res.json({ block });
    }
  );

  router.post(
    '/owner/security/incidents/:id/investigate',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { note } = (req.body || {}) as { note?: string };
      const incident = investigateSecurityIncident(db, req.params.id, req.currentAdmin!.email, note);
      if (!incident) {
        res.status(404).json({ error: 'Security incident not found.' });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_INVESTIGATE_SECURITY_INCIDENT',
        'security_incident',
        incident.id,
        `Marked incident ${incident.type} under Owner investigation`
      );
      saveDb(db);
      res.json({ incident });
    }
  );

  router.post(
    '/owner/security/incidents/:id/resolve',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { note } = (req.body || {}) as { note?: string };
      const incident = resolveSecurityIncident(db, req.params.id, req.currentAdmin!.email, note);
      if (!incident) {
        res.status(404).json({ error: 'Security incident not found.' });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_RESOLVE_SECURITY_INCIDENT',
        'security_incident',
        incident.id,
        `Resolved incident ${incident.type} (${incident.ip})`
      );
      saveDb(db);
      res.json({ incident });
    }
  );

  router.post(
    '/owner/security/incidents/:id/dismiss-duplicate',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { reason } = (req.body || {}) as { reason?: string };
      try {
        const incident = dismissDuplicateIncident(
          db,
          req.params.id,
          req.currentAdmin!.email,
          reason
        );
        if (!incident) {
          res.status(404).json({ error: 'Security incident not found.' });
          return;
        }
        addAuditLog(
          db,
          req.currentUser!,
          'OWNER_DISMISS_DUPLICATE_INCIDENT',
          'security_incident',
          incident.id,
          `Marked duplicate alert resolved (${incident.type}) without deleting forensic record`
        );
        saveDb(db);
        res.json({ incident });
      } catch (err) {
        res.status(403).json({
          error: err instanceof Error ? err.message : 'Incident cannot be dismissed as duplicate.',
        });
      }
    }
  );

  router.post(
    '/owner/security/incidents/dismiss-duplicates',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { reason } = (req.body || {}) as { reason?: string };
      const out = dismissDuplicateDriftIncidents(db, req.currentAdmin!.email, reason);
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_DISMISS_DUPLICATE_DRIFT_ALERTS',
        'security_incident',
        'batch_drift_duplicates',
        `Dismissed ${out.dismissedCount} duplicate drift alert(s) without deletion (${out.preservedSecurityCount} open auth/probe incidents strictly preserved)`
      );
      saveDb(db);
      res.json(out);
    }
  );

  router.get(
    '/owner/security/incidents/export',
    requireAdmin,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const format = String(req.query.format || 'json').toLowerCase() === 'csv' ? 'csv' : 'json';
      const exported = exportSecurityIncidents(db, format, {
        severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
        type: typeof req.query.type === 'string' ? req.query.type : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
      });
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.send(exported.content);
    }
  );

  router.post(
    '/owner/security/vault/recover',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { mode, reason } = (req.body || {}) as {
        mode?: 'recover' | 'rotate' | 'accept_current';
        reason?: string;
      };
      if (mode !== 'recover' && mode !== 'rotate' && mode !== 'accept_current') {
        res.status(400).json({ error: 'Valid recovery mode ("recover", "rotate", or "accept_current") is required.' });
        return;
      }
      try {
        const result = recoverOrRotateVaultKeys(req.currentAdmin!.email, {
          mode,
          reason: reason || `Owner explicit vault ${mode}`,
        });
        recordSecurityIncident(db, {
          type: 'OWNER_VAULT_KEY_ACTION',
          severity: 'high',
          ip: getClientIp(req),
          actorEmail: req.currentAdmin!.email,
          actorId: req.currentAdmin!.id,
          route: '/api/owner/security/vault/recover',
          detail: `Owner performed vault "${mode}" (${result.previousKeyId} -> ${result.newKeyId}). Retired keys preserved.`,
          resolved: true,
        });
        addAuditLog(
          db,
          req.currentUser!,
          'OWNER_VAULT_KEY_RECOVERY',
          'vault_keyring',
          result.newKeyId,
          `Owner executed vault ${mode} (${result.previousKeyId} -> ${result.newKeyId})`
        );
        saveDb(db);
        res.json({
          vaultHealth: result.vaultHealth,
          previousKeyId: result.previousKeyId,
          newKeyId: result.newKeyId,
          auditIntegrity: verifyAuditChain(db),
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Vault recovery failed.' });
      }
    }
  );

  router.post(
    '/owner/security/owner-aliases/confirm',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { aliases } = (req.body || {}) as {
        aliases?: Array<{ email: string; active: boolean; notes?: string }>;
      };
      if (!Array.isArray(aliases) || aliases.length === 0) {
        res.status(400).json({ error: 'Array of alias states is required.' });
        return;
      }
      try {
        const policy = confirmOwnerAliasPolicy(db, req.currentAdmin!.email, aliases);
        addAuditLog(
          db,
          req.currentUser!,
          'OWNER_CONFIRM_ALIAS_POLICY',
          'owner_auth_policy',
          'aliases',
          `Confirmed Owner aliases: ${policy.aliases.map((a) => `${a.email}=${a.active ? 'active' : 'disabled'}`).join(', ')}`
        );
        saveDb(db);
        res.json({ ownerAliasPolicy: policy });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to confirm Owner aliases.' });
      }
    }
  );

  router.post(
    '/owner/security/integrity/refresh-baseline',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const baseline = refreshIntegrityBaseline(req.currentAdmin!.email);
      const inspection = inspectSystemIntegrity(db, { autoInitBaseline: false });
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_REFRESH_INTEGRITY_BASELINE',
        'system_integrity',
        'baseline',
        `Authorized current cryptographic code/config baseline (${Object.keys(baseline.hashes).length} monitored files)`
      );
      saveDb(db);
      res.json({
        baselineInitializedAt: baseline.initializedAt,
        baselineHistoryCount: inspection.baselineHistoryCount,
        fileIntegrity: inspection.fileIntegrity,
        externalConnections: inspection.externalConnections,
      });
    }
  );

  router.post(
    '/owner/backups/create',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { label } = (req.body || {}) as { label?: string };
      const cfg = getBackupScheduleConfig(db);
      const manifest = createVerifiedBackup(
        db,
        req.currentAdmin!.email,
        label || 'Owner Manual Snapshot',
        undefined,
        { retentionDays: cfg.retentionDays, maxSnapshots: cfg.maxSnapshots }
      );
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_CREATE_BACKUP',
        'system_backup',
        manifest.id,
        `Created AES-256-GCM encrypted & HMAC-signed backup "${manifest.label}" (${manifest.sizeBytes} bytes, sha256=${manifest.sha256.slice(0, 12)}...)`
      );
      saveDb(db);
      res.status(201).json({ backup: manifest, backups: listBackups() });
    }
  );

  router.post(
    '/owner/backups/schedule',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { enabled, intervalHours, retentionDays, maxSnapshots } = (req.body || {}) as {
        enabled?: boolean;
        intervalHours?: number;
        retentionDays?: number;
        maxSnapshots?: number;
      };
      const schedule = updateBackupScheduleConfig(db, req.currentAdmin!.email, {
        enabled,
        intervalHours,
        retentionDays,
        maxSnapshots,
      });
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_UPDATE_BACKUP_SCHEDULE',
        'backup_schedule',
        'config',
        `Updated backup schedule: enabled=${schedule.enabled}, interval=${schedule.intervalHours}h, retention=${schedule.retentionDays}d/${schedule.maxSnapshots} snapshots`
      );
      saveDb(db);
      res.json({ backupSchedule: schedule });
    }
  );

  router.post(
    '/owner/backups/run-scheduled',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const outcome = runScheduledBackupTick(db, {
        force: true,
        actorEmail: req.currentAdmin!.email,
      });
      if (outcome.executed && outcome.manifest) {
        addAuditLog(
          db,
          req.currentUser!,
          'OWNER_RUN_SCHEDULED_BACKUP',
          'system_backup',
          outcome.manifest.id,
          `Triggered scheduled encrypted backup (${outcome.manifest.id})`
        );
      }
      saveDb(db);
      if (!outcome.executed) {
        res.status(500).json({
          error: outcome.error || 'Scheduled backup execution failed.',
          backupSchedule: getBackupScheduleConfig(db),
        });
        return;
      }
      res.status(201).json({
        backup: outcome.manifest,
        backupSchedule: getBackupScheduleConfig(db),
        backups: listBackups(),
      });
    }
  );

  router.post(
    '/owner/backups/:id/verify',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const check = readVerifiedBackup(req.params.id);
      if (!check.ok) {
        res.status(400).json({ verified: false, error: check.reason });
        return;
      }
      res.json({ verified: true, backup: check.manifest });
    }
  );

  router.post(
    '/owner/backups/:id/sandbox-restore-test',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const result = sandboxTestBackup(req.params.id, req.currentAdmin!.email);
      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_SANDBOX_BACKUP_TEST',
        'system_backup',
        req.params.id,
        `Executed non-destructive sandbox restore test on ${req.params.id}: ${result.passed ? 'PASSED' : 'FAILED'}`
      );
      saveDb(db);
      res.status(result.passed ? 200 : 400).json({ result, backups: listBackups() });
    }
  );

  router.get(
    '/owner/backups/:id/download',
    requireAdmin,
    requireProjectOwner,
    (req: AuthedRequest, res: Response) => {
      const check = readVerifiedBackup(req.params.id);
      if (!check.ok) {
        res.status(404).json({ error: check.reason });
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="booyah-arena-${check.manifest.id}.json"`);
      res.send(check.rawPayload);
    }
  );

  router.post(
    '/owner/backups/:id/restore',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const result = restoreVerifiedBackup(db, req.params.id, req.currentAdmin!);
      if (!result.ok) {
        recordSecurityIncident(db, {
          type: 'BACKUP_RESTORE_REJECTED',
          severity: 'high',
          ip: getClientIp(req),
          actorEmail: req.currentAdmin!.email,
          actorId: req.currentAdmin!.id,
          route: `/api/owner/backups/${req.params.id}/restore`,
          detail: result.reason,
        });
        saveDb(db);
        res.status(400).json({ error: result.reason });
        return;
      }

      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_SYSTEM_RESTORE',
        'system_backup',
        result.restoredManifest.id,
        `Restored system state from verified snapshot ${result.restoredManifest.id} (safety checkpoint: ${result.safetyBackupManifest.id})`
      );
      recordSecurityIncident(db, {
        type: 'OWNER_SYSTEM_RESTORE',
        severity: 'high',
        ip: getClientIp(req),
        actorEmail: req.currentAdmin!.email,
        actorId: req.currentAdmin!.id,
        route: `/api/owner/backups/${req.params.id}/restore`,
        detail: `Verified snapshot ${result.restoredManifest.id} restored; safety checkpoint ${result.safetyBackupManifest.id} saved.`,
        resolved: true,
      });
      saveDb(db);

      res.json({
        restoredManifest: result.restoredManifest,
        safetyBackupManifest: result.safetyBackupManifest,
        settings: db.admin_settings,
      });
    }
  );

  // Owner-only: Issue an expiring, single-use Pairing Override Approval Code
  router.post(
    '/owner/pairing-approvals',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { tournamentId, pairingId, reason, ttlMinutes } = (req.body || {}) as {
        tournamentId?: string;
        pairingId?: string;
        reason?: string;
        ttlMinutes?: number;
      };

      if (!tournamentId || !pairingId) {
        res.status(400).json({ error: 'Tournament ID and Pairing ID are required.' });
        return;
      }
      const pairing = db.match_pairings.find(
        (p) => p.id === pairingId && p.tournamentId === tournamentId
      );
      if (!pairing) {
        res.status(404).json({ error: 'Match pairing not found for this tournament.' });
        return;
      }

      const cleanReason = String(reason || '').trim();
      if (cleanReason.length < 8 || cleanReason.length > 300) {
        res.status(400).json({ error: 'Owner approval reason must be 8 to 300 characters.' });
        return;
      }

      const ttl = Math.max(1, Math.min(30, Number(ttlMinutes) || 10));
      const rawCode = `BYH-PAIR-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      const approval: PairingChangeApproval = {
        id: generateId('papp'),
        tournamentId,
        pairingId,
        reason: cleanReason,
        oneTimeTokenHash: codeHash,
        approvedByUid: req.currentAdmin!.uid,
        approvedByEmail: req.currentAdmin!.email,
        expiresAt: nowMs + ttl * 60_000,
        usedAt: null,
        usedByAdminId: null,
        status: 'Active',
        createdAt: nowIso,
      };

      if (!Array.isArray(db.pairing_change_approvals)) db.pairing_change_approvals = [];
      db.pairing_change_approvals.unshift(approval);

      addAuditLog(
        db,
        req.currentUser!,
        'OWNER_ISSUE_PAIRING_APPROVAL',
        'pairing_change_approval',
        approval.id,
        `Issued expiring (${ttl}m) single-use pairing override approval for ${pairing.roundName} Match #${pairing.matchNumber}: ${cleanReason}`
      );
      saveDb(db);

      res.status(201).json({
        approvalCode: rawCode,
        approval: {
          id: approval.id,
          tournamentId: approval.tournamentId,
          pairingId: approval.pairingId,
          reason: approval.reason,
          approvedByEmail: approval.approvedByEmail,
          expiresAt: approval.expiresAt,
          usedAt: approval.usedAt,
          usedByAdminId: approval.usedByAdminId,
          status: approval.status,
          createdAt: approval.createdAt,
        },
      });
    }
  );

  // ---------------- ENTERPRISE WALLET, ADMIN FUNDING, MATCH WINNER CREDIT & WITHDRAWAL MANAGEMENT ----------------
  router.get('/admin/wallets/search', requireAdmin, requireAdminSection('09', '10', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const q = String(req.query.q || '').trim().toLowerCase();
    const players = db.users.filter((u) => u.role === 'player');
    const matches = players
      .filter((p) => {
        if (!q) return true;
        const { wallet } = ensurePlayerIdentityAndWallet(db, p);
        return (
          p.booyahId.toLowerCase().includes(q) ||
          wallet.walletId.toLowerCase().includes(q) ||
          p.ign.toLowerCase().includes(q) ||
          p.ffUid.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q)
        );
      })
      .slice(0, 40)
      .map((p) => {
        const { identity, wallet } = ensurePlayerIdentityAndWallet(db, p);
        const fundings = (db.admin_fundings || []).filter((f) => f.userId === p.id);
        const myFundingCount = fundings.filter((f) => f.adminId === req.currentAdmin!.id).length;
        return {
          user: sanitizeUser(p),
          identity,
          wallet,
          reconciliation: computeUserWalletReconciliation(db, p.id),
          totalAdminFundingCount: fundings.length,
          fundingCountByCurrentAdmin: myFundingCount,
        };
      });
    if (q.length > 0) {
      const single = matches.length === 1 ? matches[0] : null;
      recordWalletIdentityHistory(db, {
        userId: single ? single.user.id : null,
        booyahId: single ? single.user.booyahId : null,
        walletId: single ? single.wallet.walletId : null,
        playerIgn: single ? single.user.ign : null,
        actionType: 'search',
        query: String(req.query.q || '').trim(),
        summary: single
          ? `Searched "${String(req.query.q || '').trim()}" -> matched ${single.user.ign} (${single.user.booyahId} · ${single.wallet.walletId})`
          : `Searched "${String(req.query.q || '').trim()}" -> ${matches.length} player match(es)`,
        actor: req.currentAdmin!.email,
      });
      saveDb(db);
    }
    res.json({ results: matches });
  });

  router.get('/admin/wallets/history', requireAdmin, requireAdminSection('09', '10', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const filterUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const allHistory = Array.isArray(db.wallet_identity_history) ? db.wallet_identity_history : [];
    const history = filterUserId
      ? allHistory.filter((entry) => entry.userId === filterUserId)
      : allHistory;
    res.json({
      history: history.slice(0, 150),
      totalCount: history.length,
      clearedBefore: db.wallet_identity_history_cleared_before || null,
    });
  });

  router.post(
    '/admin/wallets/clear-history',
    requireAdmin,
    requireAdminSection('09', '10', '12'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const rawUserId =
        req.body && typeof req.body === 'object' && typeof (req.body as { userId?: unknown }).userId === 'string'
          ? (req.body as { userId: string }).userId.trim()
          : '';
      const existing = Array.isArray(db.wallet_identity_history) ? db.wallet_identity_history : [];
      const nowIso = new Date().toISOString();
      let clearedCount = 0;

      // Safety invariant: clear ONLY non-financial Player Identity & Wallet History Records.
      // Never mutate users, player_identities, wallets, balances, securityStatus, wallet_transactions, or financial ledgers.
      if (rawUserId) {
        const remaining = existing.filter((entry) => entry.userId !== rawUserId);
        clearedCount = existing.length - remaining.length;
        db.wallet_identity_history = remaining;
        if (!db.wallet_identity_player_cleared_before || typeof db.wallet_identity_player_cleared_before !== 'object') {
          db.wallet_identity_player_cleared_before = {};
        }
        db.wallet_identity_player_cleared_before[rawUserId] = nowIso;
      } else {
        clearedCount = existing.length;
        db.wallet_identity_history = [];
        db.wallet_identity_history_cleared_before = nowIso;
        db.wallet_identity_player_cleared_before = {};
      }

      addAuditLog(
        db,
        req.currentUser!,
        'ADMIN_CLEAR_WALLET_IDENTITY_HISTORY',
        'wallet_identity_history',
        rawUserId || 'all',
        `Cleared ${clearedCount} non-financial Player Identity & Wallet history record(s) (scope=${rawUserId || 'all'}; profiles, balances, ACTIVE statuses & ledgers preserved)`
      );
      saveDb(db);
      res.json({
        cleared: true,
        clearedCount,
        scope: rawUserId ? 'player' : 'all',
        userId: rawUserId || null,
        clearedBefore: nowIso,
        history: db.wallet_identity_history,
      });
    }
  );

  router.get('/admin/wallets/:userId', requireAdmin, requireAdminSection('09', '10', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.userId && u.role === 'player');
    if (!user) {
      res.status(404).json({ error: 'Player not found.' });
      return;
    }
    const { identity, wallet } = ensurePlayerIdentityAndWallet(db, user);
    if (req.query.record === '1') {
      recordWalletIdentityHistory(db, {
        userId: user.id,
        booyahId: user.booyahId,
        walletId: wallet.walletId,
        playerIgn: user.ign,
        actionType: 'inspect',
        summary: `Inspected Identity & Wallet profile for ${user.ign} (${user.booyahId} · ${wallet.walletId})`,
        actor: req.currentAdmin!.email,
      });
      saveDb(db);
    }
    const adminFundings = (db.admin_fundings || []).filter((f) => f.userId === user.id);
    const myFundingCount = adminFundings.filter((f) => f.adminId === req.currentAdmin!.id).length;
    const winningAllocations = (db.match_winning_allocations || []).filter((a) => a.userId === user.id);
    const transactions = (db.wallet_transactions || []).filter((t) => t.userId === user.id).slice(0, 150);
    const withdrawals = (db.withdrawal_requests || [])
      .filter((w) => w.userId === user.id)
      .map(maskWithdrawalForPlayer);
    const disputes = (db.financial_disputes || []).filter((d) => d.userId === user.id);
    const connectedMatches = winningAllocations.map((a) => ({
      allocationId: a.id,
      matchId: a.matchId,
      matchCode: a.matchCode,
      matchTitle: a.matchTitle,
      tournamentId: a.tournamentId,
      tournamentTitle: a.tournamentTitle,
      awardedAmount: a.awardedAmount,
      remainingUnwithdrawnAmount: a.remainingUnwithdrawnAmount,
      creditStatus: a.creditStatus,
      confirmedAt: a.confirmedAt,
    }));

    res.json({
      user: sanitizeUser(user),
      identity,
      wallet,
      reconciliation: computeUserWalletReconciliation(db, user.id),
      totalAdminFundingCount: adminFundings.length,
      fundingCountByCurrentAdmin: myFundingCount,
      adminFundings,
      winningAllocations,
      connectedMatches,
      transactions,
      withdrawals,
      disputes,
    });
  });

  router.post(
    '/admin/wallets/:userId/fund',
    requireAdmin,
    requireAdminSection('09'),
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      await withWalletLock(req.params.userId, async () => {
        const db = getDb();
        const { amount, category, reason, referenceId } = (req.body || {}) as {
          amount?: number;
          category?: 'Manual Deposit' | 'Promotional Bonus' | 'Tournament Compensation' | 'Correction Credit' | 'Other';
          reason?: string;
          referenceId?: string;
        };
        const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : null;
        const validCategories = ['Manual Deposit', 'Promotional Bonus', 'Tournament Compensation', 'Correction Credit', 'Other'];
        const resolvedCat = category && validCategories.includes(category) ? category : 'Manual Deposit';

        const result = fundPlayerWallet(db, {
          userId: req.params.userId,
          adminId: req.currentAdmin!.id,
          adminEmail: req.currentAdmin!.email,
          amount: Number(amount),
          category: resolvedCat,
          reason: String(reason || ''),
          referenceId,
          idempotencyKey: idemKey,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        addAuditLog(
          db,
          req.currentUser!,
          'ADMIN_FUND_WALLET',
          'wallet',
          result.wallet.walletId,
          `Funded ₹${result.fundingRecord.amount} to ${result.fundingRecord.playerIgn} (${result.fundingRecord.booyahId}) [${resolvedCat}] Ref=${result.fundingRecord.referenceId} (${result.fundingCountByThisAdmin}x by this admin, ${result.totalFundingCountForPlayer}x total)`
        );
        saveDb(db);
        res.status(201).json({
          fundingRecord: result.fundingRecord,
          walletTransaction: result.walletTransaction,
          wallet: result.wallet,
          totalFundingCountForPlayer: result.totalFundingCountForPlayer,
          fundingCountByThisAdmin: result.fundingCountByThisAdmin,
        });
      });
    }
  );

  router.post(
    '/admin/wallets/:userId/security-status',
    requireAdmin,
    requireAdminSection('09', '01'),
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      await withWalletLock(req.params.userId, async () => {
        const db = getDb();
        const { status, reason, holdAmount } = (req.body || {}) as {
          status?: 'ACTIVE' | 'UNDER_REVIEW' | 'HOLD' | 'SUSPENDED';
          reason?: string;
          holdAmount?: number | 'ALL';
        };
        if (!status || !['ACTIVE', 'UNDER_REVIEW', 'HOLD', 'SUSPENDED'].includes(status)) {
          res.status(400).json({ error: 'Valid security status (ACTIVE, UNDER_REVIEW, HOLD, SUSPENDED) is required.' });
          return;
        }
        const result = updateWalletSecurityStatus(db, {
          userId: req.params.userId,
          status,
          reason: String(reason || ''),
          holdAmount,
          actor: req.currentAdmin!.email,
          adminId: req.currentAdmin!.id,
        });
        if (!result.ok) {
          res.status(400).json({ error: result.error });
          return;
        }
        addAuditLog(
          db,
          req.currentUser!,
          `WALLET_SECURITY_${status}`,
          'wallet',
          result.wallet.walletId,
          `Updated wallet ${result.wallet.walletId} (${result.wallet.booyahId}) security status -> ${status}: ${reason}`
        );
        const targetPlayer = db.users.find((u) => u.id === req.params.userId);
        recordWalletIdentityHistory(db, {
          userId: req.params.userId,
          booyahId: result.wallet.booyahId,
          walletId: result.wallet.walletId,
          playerIgn: targetPlayer?.ign || null,
          actionType: 'security_status',
          summary: `Wallet security status updated -> ${status}${reason ? `: ${String(reason).trim()}` : ''}`,
          actor: req.currentAdmin!.email,
        });
        saveDb(db);
        res.json({ wallet: result.wallet, walletTransaction: result.walletTransaction });
      });
    }
  );

  router.post(
    '/admin/wallets/:userId/correct',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      await withWalletLock(req.params.userId, async () => {
        const db = getDb();
        const { type, amountDelta, reason, referenceId } = (req.body || {}) as {
          type?: 'PAYMENT_CORRECTION' | 'OWNER_ADJUSTMENT' | 'REVERSAL';
          amountDelta?: number;
          reason?: string;
          referenceId?: string;
        };
        const resolvedType =
          type && ['PAYMENT_CORRECTION', 'OWNER_ADJUSTMENT', 'REVERSAL'].includes(type)
            ? type
            : 'OWNER_ADJUSTMENT';
        const result = applyOwnerWalletCorrection(db, {
          userId: req.params.userId,
          type: resolvedType,
          amountDelta: Number(amountDelta),
          reason: String(reason || ''),
          referenceId: String(referenceId || ''),
          adminId: req.currentAdmin!.id,
          actor: req.currentAdmin!.email,
        });
        if (!result.ok) {
          res.status(400).json({ error: result.error });
          return;
        }
        addAuditLog(
          db,
          req.currentUser!,
          `OWNER_${resolvedType}`,
          'wallet',
          result.wallet.walletId,
          `${resolvedType} ₹${amountDelta} on ${result.wallet.walletId} (${result.wallet.booyahId}): ${reason}`
        );
        saveDb(db);
        res.json({ walletTransaction: result.walletTransaction, wallet: result.wallet });
      });
    }
  );

  router.get('/admin/wallet-withdrawals/overview', requireAdmin, requireAdminSection('09', '12'), (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const withdrawals = (db.withdrawal_requests || []).map((wr) => {
      const user = db.users.find((u) => u.id === wr.userId);
      const { wallet, identity } = user
        ? ensurePlayerIdentityAndWallet(db, user)
        : { wallet: null, identity: null };
      const recon = user ? computeUserWalletReconciliation(db, user.id) : null;
      const fundings = user ? (db.admin_fundings || []).filter((f) => f.userId === user.id) : [];
      const winningAllocations = user
        ? (db.match_winning_allocations || []).filter((a) => a.userId === user.id)
        : [];
      return {
        ...maskWithdrawalForPlayer(wr),
        playerEmail: identity?.email || user?.email || '',
        playerFfUid: identity?.ffUid || user?.ffUid || '',
        wallet,
        reconciliation: recon,
        adminFundingCount: fundings.length,
        adminFundingTotal: fundings.reduce((s, f) => s + f.amount, 0),
        connectedWinnings: winningAllocations,
      };
    });

    const walletsSummary = (db.users || [])
      .filter((u) => u.role === 'player')
      .map((u) => {
        const { wallet, identity } = ensurePlayerIdentityAndWallet(db, u);
        const fundings = (db.admin_fundings || []).filter((f) => f.userId === u.id);
        return {
          user: sanitizeUser(u),
          identity,
          wallet,
          reconciliation: computeUserWalletReconciliation(db, u.id),
          totalAdminFundingCount: fundings.length,
          fundingCountByCurrentAdmin: fundings.filter((f) => f.adminId === req.currentAdmin!.id).length,
        };
      });

    res.json({
      withdrawals,
      wallets: walletsSummary,
      suspendedWallets: walletsSummary.filter((w) => w.wallet.securityStatus !== 'ACTIVE'),
      adminFundings: (db.admin_fundings || []).slice(0, 200),
      financialDisputes: db.financial_disputes || [],
      walletFraudAlerts: db.wallet_fraud_alerts || [],
      unpaidWinningReport: computeMatchUnpaidWinningReport(db),
      reconciliation: computeFinancialReconciliation(db),
      transactions: (db.wallet_transactions || []).slice(0, 250),
    });
  });

  router.post(
    '/admin/financial-disputes/:id/resolve',
    requireAdmin,
    requireAdminSection('09', '14'),
    requireRecentReauth,
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const dispute = (db.financial_disputes || []).find((d) => d.id === req.params.id);
      if (!dispute) {
        res.status(404).json({ error: 'Financial dispute not found.' });
        return;
      }
      const { status, resolutionNote } = (req.body || {}) as {
        status?: 'Under Review' | 'Resolved' | 'Rejected';
        resolutionNote?: string;
      };
      if (!status || !['Under Review', 'Resolved', 'Rejected'].includes(status)) {
        res.status(400).json({ error: 'Valid status (Under Review, Resolved, Rejected) is required.' });
        return;
      }
      const nowIso = new Date().toISOString();
      dispute.status = status;
      dispute.resolutionNote = String(resolutionNote || '').trim() || `Marked ${status} by ${req.currentAdmin!.email}`;
      dispute.resolvedBy = req.currentAdmin!.email;
      dispute.resolvedAt = status === 'Resolved' || status === 'Rejected' ? nowIso : null;
      dispute.updatedAt = nowIso;

      db.notifications.unshift({
        id: generateId('not'),
        userId: dispute.userId,
        title: `Financial Dispute ${status} — ${dispute.category}`,
        message: `${dispute.category} (${dispute.referenceId}): ${dispute.resolutionNote}`,
        type: status === 'Resolved' ? 'payment' : 'warning',
        readBy: [],
        createdAt: nowIso,
      });

      addAuditLog(
        db,
        req.currentUser!,
        `FINANCIAL_DISPUTE_${status.replace(/\s+/g, '_').toUpperCase()}`,
        'financial_dispute',
        dispute.id,
        `${dispute.category} (${dispute.booyahId}) -> ${status}: ${dispute.resolutionNote}`
      );
      saveDb(db);
      res.json({ dispute });
    }
  );

  router.post(
    '/admin/finance/fraud-scan',
    requireAdmin,
    requireAdminSection('09', '01', '12'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const scan = runWalletFraudScan(db);
      addAuditLog(
        db,
        req.currentUser!,
        'RUN_AI_WALLET_FRAUD_SCAN',
        'wallet_fraud_alerts',
        'scan',
        `Read-only AI fraud scan completed (${scan.playersScanned} players, ${scan.withdrawalsScanned} withdrawals, ${scan.newAlertsCount} new alert(s), ${scan.openAlertsCount} open)`
      );
      saveDb(db);
      res.json(scan);
    }
  );

  router.patch(
    '/admin/finance/fraud-alerts/:id',
    requireAdmin,
    requireAdminSection('09', '01'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const alert = (db.wallet_fraud_alerts || []).find((a) => a.id === req.params.id);
      if (!alert) {
        res.status(404).json({ error: 'Fraud alert not found.' });
        return;
      }
      const { status } = (req.body || {}) as { status?: 'Acknowledged' | 'Resolved' | 'Dismissed' };
      if (!status || !['Acknowledged', 'Resolved', 'Dismissed'].includes(status)) {
        res.status(400).json({ error: 'Valid alert status (Acknowledged, Resolved, Dismissed) is required.' });
        return;
      }
      alert.status = status;
      alert.reviewedBy = req.currentAdmin!.email;
      alert.reviewedAt = new Date().toISOString();
      addAuditLog(
        db,
        req.currentUser!,
        `FRAUD_ALERT_${status.toUpperCase()}`,
        'wallet_fraud_alert',
        alert.id,
        `${alert.category} (${alert.booyahId}) marked ${status}`
      );
      saveDb(db);
      res.json({ alert });
    }
  );

  router.post(
    '/admin/matches/:matchId/lifecycle',
    requireAdmin,
    requireAdminSection('07'),
    (req: AuthedRequest, res: Response) => {
      const db = getDb();
      const { toStatus, note } = (req.body || {}) as {
        toStatus?: MatchStatus;
        note?: string;
      };
      if (!toStatus) {
        res.status(400).json({ error: 'Target match lifecycle status (toStatus) is required.' });
        return;
      }
      const result = transitionMatchLifecycle(db, {
        matchId: req.params.matchId,
        toStatus,
        actor: req.currentAdmin!.email,
        note,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      addAuditLog(
        db,
        req.currentUser!,
        'MATCH_LIFECYCLE_TRANSITION',
        'tournament_match',
        result.match.id,
        `${result.match.matchCode || result.match.id} (${result.match.title}) -> ${toStatus}${note ? `: ${note}` : ''}`
      );
      saveDb(db);
      res.json({ match: result.match });
    }
  );

  router.post(
    '/admin/matches/:matchId/announce-winner',
    requireAdmin,
    requireAdminSection('07', '08', '09'),
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      await withTournamentLock(`match:${req.params.matchId}`, async () => {
        const db = getDb();
        const {
          registrationId,
          winnerTeamName,
          winnerPlayerUid,
          winnerUserId,
          placementLabel,
          winningAmount,
          beneficiaryMode,
          customSplits,
          isDraw,
          drawReason,
          notes,
          publishResults,
        } = (req.body || {}) as {
          registrationId?: string;
          winnerTeamName?: string;
          winnerPlayerUid?: string;
          winnerUserId?: string;
          placementLabel?: string;
          winningAmount?: number;
          beneficiaryMode?: 'CAPTAIN_FULL' | 'EQUAL_SPLIT' | 'CUSTOM_SPLIT';
          customSplits?: Array<{ userId: string; amount: number }>;
          isDraw?: boolean;
          drawReason?: string;
          notes?: string;
          publishResults?: boolean;
        };

        const result = announceMatchWinnersAndCredit(db, {
          matchId: req.params.matchId,
          registrationId,
          winnerTeamName,
          winnerPlayerUid,
          winnerUserId,
          placementLabel,
          winningAmount: Number(winningAmount || 0),
          beneficiaryMode: beneficiaryMode || 'CAPTAIN_FULL',
          customSplits,
          isDraw,
          drawReason,
          notes,
          adminId: req.currentAdmin!.id,
          actor: req.currentAdmin!.email,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        let matchHistoryEntry: MatchHistoryEntry | null = null;
        if (publishResults !== false) {
          const archiveRes = archiveCompletedMatchWithPublishedResults(db, {
            matchId: result.match.id,
            tournamentId: result.match.tournamentId,
            adminActor: req.currentAdmin!.email,
            championTeam: result.announcement.teamName,
          });
          if (archiveRes.ok) {
            matchHistoryEntry = archiveRes.entry;
          }
          if (isDraw) {
            result.match.status = 'Draw';
          }
        }

        addAuditLog(
          db,
          req.currentUser!,
          isDraw ? 'MATCH_DECLARED_DRAW' : 'MATCH_WINNER_ANNOUNCED_CREDITED',
          'tournament_match',
          result.match.id,
          isDraw
            ? `${result.match.matchCode || result.match.id} marked Draw: ${drawReason || 'Tie'}`
            : `Announced winner ${result.announcement.winnerName} (${result.announcement.winnerPlayerUid}) for ${result.match.matchCode || result.match.id} · Credited ₹${result.announcement.winningAmount} (${result.announcement.beneficiaryMode})`
        );
        saveDb(db);
        res.status(201).json({
          match: result.match,
          announcement: result.announcement,
          allocations: result.allocations,
          walletTransactions: result.walletTransactions,
          matchHistoryEntry,
        });
      });
    }
  );

  router.post(
    '/admin/matches/:matchId/reverse-winner',
    requireAdmin,
    requireProjectOwner,
    requireRecentReauth,
    async (req: AuthedRequest, res: Response) => {
      await withTournamentLock(`match:${req.params.matchId}`, async () => {
        const db = getDb();
        const { reason } = (req.body || {}) as { reason?: string };
        const result = reverseMatchWinningAllocations(db, {
          matchId: req.params.matchId,
          reason: String(reason || ''),
          adminId: req.currentAdmin!.id,
          actor: req.currentAdmin!.email,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        result.match.resultsPublished = false;
        result.match.resultsPublishedAt = undefined;
        result.match.isArchived = false;
        result.match.archivedAt = undefined;
        if (Array.isArray(db.match_history)) {
          db.match_history = db.match_history.filter(
            (h) => h.matchId !== result.match.id && h.id !== `hist_${result.match.id}`
          );
        }
        const parentTour = db.tournaments.find((t) => t.id === result.match.tournamentId);
        if (parentTour) {
          parentTour.isArchived = false;
          parentTour.resultsPublished = false;
          parentTour.archivedAt = undefined;
        }
        for (const r of db.registrations) {
          if (r.tournamentId === result.match.tournamentId && r.archived) {
            r.archived = false;
            r.archivedAt = null;
          }
        }
        addAuditLog(
          db,
          req.currentUser!,
          'MATCH_WINNER_REVERSED',
          'tournament_match',
          result.match.id,
          `Reversed winning allocations (${result.reversedAllocations.length}) for ${result.match.matchCode || result.match.id}: ${reason}`
        );
        saveDb(db);
        res.json({
          match: result.match,
          reversedAllocations: result.reversedAllocations,
          walletTransactions: result.walletTransactions,
        });
      });
    }
  );

  router.get('/admin/finance/unpaid-winnings', requireAdmin, requireAdminSection('08', '09', '12'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json(computeMatchUnpaidWinningReport(db));
  });

  // ---------------- HEAD-TO-HEAD DIRECT WINNER SELECTION (NO AUTO PAYOUT) ----------------
  router.post(
    '/admin/tournaments/:tournamentId/direct-h2h-winner',
    requireAdmin,
    requireAdminSection('07', '08'),
    async (req: AuthedRequest, res: Response) => {
      await withTournamentLock(`tournament:${req.params.tournamentId}`, async () => {
        const db = getDb();
        const tid = req.params.tournamentId;
        const tour = db.tournaments.find((t) => t.id === tid && !t.isDeleted);
        if (!tour) {
          res.status(404).json({ error: 'Selected tournament not found.' });
          return;
        }

        const body = (req.body || {}) as {
          winningSide?: string;
          regAId?: string;
          regBId?: string;
          matchId?: string;
          h2hFormat?: string;
          notes?: string;
        };
        const winningSideChoice = String(body.winningSide || '').toUpperCase();
        if (winningSideChoice !== 'A' && winningSideChoice !== 'B') {
          res.status(400).json({ error: 'Select winningSide "A" or "B" to announce the winner.' });
          return;
        }
        const winningSide = winningSideChoice as 'A' | 'B';

        const tourRegs = db.registrations.filter((r) => r.tournamentId === tid && !r.isDeleted);
        const derived = deriveTournamentCompetingSides({
          tournament: tour as unknown as import('../src/types.ts').Tournament,
          registrations: tourRegs as unknown as import('../src/types.ts').Registration[],
          formatOverride:
            typeof body.h2hFormat === 'string' && isValidH2HFormat(body.h2hFormat)
              ? body.h2hFormat
              : undefined,
        });

        if (!derived.available || derived.competingRegistrations.length < 2) {
          res.status(400).json({
            error:
              derived.reason ||
              'Both competing teams/players are not available in this tournament yet.',
          });
          return;
        }

        const format = derived.format;
        let chosenPair = derived.pairs[0];
        if (body.regAId && body.regBId) {
          if (body.regAId === body.regBId) {
            res.status(400).json({ error: 'Side A and Side B cannot be the same team or player.' });
            return;
          }
          const matchedPair = derived.pairs.find(
            (p) => p.regA.id === body.regAId && p.regB.id === body.regBId
          );
          if (matchedPair) {
            chosenPair = matchedPair;
          } else {
            const foundA = derived.competingRegistrations.find((r) => r.id === body.regAId);
            const foundB = derived.competingRegistrations.find((r) => r.id === body.regBId);
            if (!foundA || !foundB) {
              res.status(404).json({
                error: 'Selected competing registrations could not be found in this tournament.',
              });
              return;
            }
            const orderedIds = [foundA.id, foundB.id].sort();
            const sideSize = Number(format.split('v')[0]);
            chosenPair = {
              pairIndex: 0,
              pairKey: `${orderedIds[0]}__${orderedIds[1]}`,
              regA: foundA,
              regB: foundB,
              sideA: normalizeH2HSide({
                side: 'A',
                teamName:
                  format === '1v1'
                    ? foundA.roster?.[0]?.ign || foundA.captainName || foundA.teamName
                    : foundA.teamName,
                captainUserId: foundA.userId,
                registrationId: foundA.id,
                players: (foundA.roster?.length
                  ? foundA.roster
                  : [{ ign: foundA.captainName || foundA.teamName, ffUid: foundA.captainUid || '—' }]
                )
                  .slice(0, sideSize)
                  .map((m, idx) => ({
                    slotIndex: idx + 1,
                    userId: idx === 0 ? foundA.userId : '',
                    ign: m.ign || m.playerName || foundA.captainName || foundA.teamName,
                    ffUid: m.ffUid || (idx === 0 ? foundA.captainUid : '—') || '—',
                    registrationId: foundA.id,
                    teamName: foundA.teamName,
                  })),
              }),
              sideB: normalizeH2HSide({
                side: 'B',
                teamName:
                  format === '1v1'
                    ? foundB.roster?.[0]?.ign || foundB.captainName || foundB.teamName
                    : foundB.teamName,
                captainUserId: foundB.userId,
                registrationId: foundB.id,
                players: (foundB.roster?.length
                  ? foundB.roster
                  : [{ ign: foundB.captainName || foundB.teamName, ffUid: foundB.captainUid || '—' }]
                )
                  .slice(0, sideSize)
                  .map((m, idx) => ({
                    slotIndex: idx + 1,
                    userId: idx === 0 ? foundB.userId : '',
                    ign: m.ign || m.playerName || foundB.captainName || foundB.teamName,
                    ffUid: m.ffUid || (idx === 0 ? foundB.captainUid : '—') || '—',
                    registrationId: foundB.id,
                    teamName: foundB.teamName,
                  })),
              }),
            };
          }
        }

        try {
          validateH2HSides({
            format,
            sideA: chosenPair.sideA,
            sideB: chosenPair.sideB,
            requireWalletAccounts: false,
            allowFlexibleRosterSize: true,
          });
        } catch (valErr) {
          res.status(400).json({
            error: valErr instanceof Error ? valErr.message : 'Invalid competing teams or players.',
          });
          return;
        }

        const existingMatches = db.tournament_matches.filter(
          (m) => m.tournamentId === tid && !m.isDeleted && m.matchCategory === 'HEAD_TO_HEAD'
        );
        const pairMatches = existingMatches.filter((m) => {
          if (body.matchId && m.id === body.matchId) return true;
          const aReg = m.sideA?.registrationId;
          const bReg = m.sideB?.registrationId;
          if (!aReg || !bReg) return false;
          return [aReg, bReg].sort().join('__') === chosenPair.pairKey;
        });

        const alreadyDeclared = pairMatches.find(
          (m) => m.winnerDeclared || m.resultPublicationStatus === 'PUBLISHED'
        );
        if (alreadyDeclared) {
          res.status(409).json({
            error: `Duplicate winner declaration blocked: Winner already declared for ${alreadyDeclared.matchCode || alreadyDeclared.id}.`,
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const targetMatch = body.matchId
          ? existingMatches.find((m) => m.id === body.matchId) || null
          : pairMatches[0] || null;
        const mid = targetMatch?.id || generateId('h2h');
        const winningSideData = winningSide === 'A' ? chosenPair.sideA : chosenPair.sideB;
        const losingSideData = winningSide === 'A' ? chosenPair.sideB : chosenPair.sideA;
        const primaryCaptain =
          winningSideData.players.find((p) => p.userId === winningSideData.captainUserId) ||
          winningSideData.players[0];
        const lockKey = `h2h_direct_${mid}_side_${winningSide}`.slice(0, 128);
        const matchCode = (targetMatch?.matchCode || `H2H-${format.toUpperCase()}-${mid.slice(-5).toUpperCase()}`).slice(0, 32);
        const matchTitle = (
          targetMatch?.title ||
          `${chosenPair.sideA.teamName} vs ${chosenPair.sideB.teamName} (${format.toUpperCase()})`
        ).slice(0, 80);

        const announcement = {
          tournamentName: tour.title || 'Head-to-Head Match',
          matchId: mid,
          matchCode,
          mode: tour.mode || 'Squad',
          status: 'Completed',
          winnerName: winningSideData.teamName,
          winnerPlayerUid: primaryCaptain?.ffUid || '—',
          winnerUserId:
            primaryCaptain?.userId ||
            chosenPair[winningSide === 'A' ? 'regA' : 'regB'].userId ||
            '',
          teamName: winningSideData.teamName,
          captainUid: primaryCaptain?.ffUid || '—',
          winningAmount: 0,
          beneficiaryMode: 'CAPTAIN_FULL' as const,
          confirmedAt: nowIso,
          confirmedBy: req.currentAdmin!.email,
          winningCreditStatus: 'Result Confirmed' as const,
          allocationIds: [] as string[],
          notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 300) : null,
        };

        const matchRecord: TournamentMatch = {
          id: mid,
          matchCode,
          tournamentId: tid,
          matchNumber: Math.max(1, Math.min(50, Number(targetMatch?.matchNumber || chosenPair.pairIndex + 1) || 1)),
          title: matchTitle,
          map: String(targetMatch?.map || tour.map || 'Bermuda').slice(0, 32),
          matchType: `H2H ${format.toUpperCase()}`.slice(0, 40),
          scheduledAt: targetMatch?.scheduledAt || tour.startTime || nowIso,
          roomPublishAt: targetMatch?.roomPublishAt ?? null,
          status: 'Completed',
          roomId: targetMatch?.roomId || '',
          roomPassword: targetMatch?.roomPassword || '',
          announcement: targetMatch?.announcement || '',
          matchCategory: 'HEAD_TO_HEAD',
          h2hFormat: format,
          sideA: chosenPair.sideA,
          sideB: chosenPair.sideB,
          winnerPrize: 0,
          prizeDistributionRule: 'CAPTAIN_FULL',
          winningSide,
          winnerDeclared: true,
          winnerDeclaredAt: nowIso,
          winnerDeclaredBy: req.currentAdmin!.email,
          payoutDistributed: false,
          payoutDistributedAt: null,
          payoutRecipients: [],
          rewardLockKey: lockKey,
          resultPublicationStatus: 'PUBLISHED',
          resultsPublished: true,
          resultsPublishedAt: nowIso,
          finishedAt: targetMatch?.finishedAt || nowIso,
          endedAt: targetMatch?.endedAt || nowIso,
          winnerAnnouncement: announcement,
          isArchived: false,
          updatedAt: nowIso,
        };

        const existingIdx = db.tournament_matches.findIndex((m) => m.id === mid);
        if (existingIdx >= 0) {
          db.tournament_matches[existingIdx] = matchRecord;
        } else {
          db.tournament_matches.push(matchRecord);
        }

        const buildDirectHistoryRows = (
          side: typeof chosenPair.sideA,
          reg: typeof chosenPair.regA,
          won: boolean
        ) =>
          side.players.map((p, idx) => ({
            userId: p.userId || reg.userId || '',
            registrationId: reg.id,
            playerName: p.ign,
            teamName: side.teamName,
            playerUid: p.ffUid || (idx === 0 ? reg.captainUid : '—') || '—',
            slotNumber: reg.slotNumber ?? (side.side === 'A' ? 1 : 2),
            placement: won ? 1 : 2,
            kills: 0,
            rewardPerKill: 0,
            killRewardAmount: 0,
            winningRewardAmount: 0,
            totalAmountEarned: 0,
            resultStatus: 'Verified' as const,
            walletCredited: false,
            walletTransactionId: null,
          }));

        const histPlayers = [
          ...buildDirectHistoryRows(chosenPair.sideA, chosenPair.regA, winningSide === 'A'),
          ...buildDirectHistoryRows(chosenPair.sideB, chosenPair.regB, winningSide === 'B'),
        ];
        const participantUserIds = Array.from(
          new Set(
            [
              chosenPair.regA.userId,
              chosenPair.regB.userId,
              ...chosenPair.sideA.players.map((p) => p.userId),
              ...chosenPair.sideB.players.map((p) => p.userId),
            ].filter((uid): uid is string => Boolean(uid && !uid.startsWith('reg_')))
          )
        ).slice(0, 100);

        const histId = `hist_${mid}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        const historyEntry: MatchHistoryEntry = {
          id: histId,
          matchId: mid,
          matchName: matchTitle.slice(0, 120),
          matchCode: matchCode.slice(0, 64),
          tournamentId: tid,
          tournamentName: (tour.title || 'Head-to-Head Tournament').slice(0, 120),
          gameMode: `H2H ${format.toUpperCase()}`,
          map: matchRecord.map || tour.map || 'Bermuda',
          scheduledAt: matchRecord.scheduledAt || nowIso,
          completedAt: matchRecord.finishedAt || nowIso,
          publishedAt: nowIso,
          rewardPerKill: 0,
          totalParticipants: histPlayers.length,
          championTeam: winningSideData.teamName.slice(0, 80),
          players: histPlayers,
          participantUserIds,
          results: [],
          registrations: [],
          declaredWinners: {
            firstTeam: winningSideData.teamName,
            secondTeam: losingSideData.teamName,
            declaredAt: nowIso,
            notes: `Direct H2H ${format.toUpperCase()} · Side ${winningSide} (${winningSideData.teamName}) Won · Declared by ${req.currentAdmin!.email} · Result Only (No Auto Payout)`,
          },
          unresolvedStatus: 'ARCHIVED_PUBLISHED',
          matchCategory: 'HEAD_TO_HEAD',
          matchFormat: format,
          sideATeamName: chosenPair.sideA.teamName.slice(0, 80),
          sideBTeamName: chosenPair.sideB.teamName.slice(0, 80),
          sideAPlayers: chosenPair.sideA.players,
          sideBPlayers: chosenPair.sideB.players,
          winningSide,
          winnerName: winningSideData.teamName.slice(0, 80),
          winnerPrize: 0,
          prizeDistributionRule: 'CAPTAIN_FULL',
          resultPublicationStatus: 'PUBLISHED',
          resultsPublished: true,
          resultsPublishedAt: nowIso,
          isArchived: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        if (!Array.isArray(db.match_history)) db.match_history = [];
        const hIdx = db.match_history.findIndex((h) => h.id === histId || h.matchId === mid);
        if (hIdx >= 0) {
          db.match_history[hIdx] = historyEntry;
        } else {
          db.match_history.push(historyEntry);
        }

        addAuditLog(
          db,
          req.currentUser!,
          'H2H_DIRECT_WINNER_ANNOUNCED',
          'tournament_match',
          mid,
          `Announced Side ${winningSide} (${winningSideData.teamName}) Winner in ${format} tournament "${tour.title}" (${tid}) without wallet payout.`
        );
        saveDb(db);
        res.status(201).json({
          match: matchRecord,
          announcement,
          matchHistoryEntry: historyEntry,
          noPayout: true,
        });
      });
    }
  );

  // ---------------- GOOGLE ADSENSE MANAGEMENT (OWNER PROTECTED) ----------------
  router.get('/admin/adsense/settings', requireAdmin, requireAdminSection('01', '14'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json({ adsenseSettings: db.adsense_settings || buildDefaultAdSenseSettings() });
  });

  router.patch('/admin/adsense/settings', requireAdmin, requireProjectOwner, requireRecentReauth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const current = db.adsense_settings || buildDefaultAdSenseSettings();
    const body = (req.body || {}) as Partial<typeof current>;

    if (typeof body.publisherId === 'string') {
      const cleanPub = body.publisherId.trim();
      if (cleanPub && !/^ca-pub-\d{10,20}$/.test(cleanPub)) {
        res.status(400).json({ error: 'Publisher ID must match official Google AdSense format (e.g. ca-pub-1234567890123456).' });
        return;
      }
      current.publisherId = cleanPub;
    }
    if (typeof body.enabled === 'boolean') {
      if (body.enabled && !current.publisherId) {
        res.status(400).json({ error: 'Configure a verified Google AdSense Publisher ID before activating placements.' });
        return;
      }
      current.enabled = body.enabled;
    }
    if (typeof body.sandboxMode === 'boolean') current.sandboxMode = body.sandboxMode;
    if (typeof body.autoAdsEnabled === 'boolean') current.autoAdsEnabled = body.autoAdsEnabled;
    if (typeof body.policyCompliant === 'boolean') current.policyCompliant = body.policyCompliant;
    // Strict safety rule: never allow AdSense on wallet, payment, withdrawal, or security screens
    current.disallowOnSensitiveViews = true;

    if (Array.isArray(body.adUnits)) {
      current.adUnits = body.adUnits.slice(0, 12).map((u) => ({
        unitId: String(u.unitId || generateId('adunit')).slice(0, 48),
        name: String(u.name || 'Ad Unit').trim().slice(0, 80),
        slotId: String(u.slotId || '').replace(/[^0-9]/g, '').slice(0, 20),
        format: ['auto', 'rectangle', 'horizontal', 'vertical'].includes(u.format) ? u.format : 'auto',
        responsive: Boolean(u.responsive),
        enabled: Boolean(u.enabled),
        placement: ['homepage_banner', 'tournament_listing_header', 'tournament_listing_footer', 'content_page'].includes(u.placement)
          ? u.placement
          : 'content_page',
        deviceTarget: ['all', 'desktop_only', 'mobile_only'].includes(u.deviceTarget) ? u.deviceTarget : 'all',
      }));
    }

    if (body.verificationStatus && ['Unconfigured', 'Pending Verification', 'Verified Active', 'Suspended'].includes(body.verificationStatus)) {
      if (body.verificationStatus === 'Verified Active' && !current.publisherId) {
        res.status(400).json({ error: 'Cannot mark AdSense as Verified Active without a Publisher ID.' });
        return;
      }
      current.verificationStatus = body.verificationStatus;
      if (body.verificationStatus === 'Verified Active') {
        current.lastVerifiedAt = new Date().toISOString();
      }
    } else if (!current.publisherId) {
      current.verificationStatus = 'Unconfigured';
    } else if (current.verificationStatus === 'Unconfigured') {
      current.verificationStatus = 'Pending Verification';
    }

    current.updatedAt = new Date().toISOString();
    current.updatedBy = req.currentAdmin!.email;
    db.adsense_settings = current;

    addAuditLog(
      db,
      req.currentUser!,
      'UPDATE_ADSENSE_SETTINGS',
      'platform_settings',
      'adsense',
      `Updated Google AdSense config (Enabled=${current.enabled}, Sandbox=${current.sandboxMode}, Pub=${current.publisherId || 'unconfigured'}, Status=${current.verificationStatus})`
    );
    saveDb(db);
    res.json({ adsenseSettings: current });
  });

  // ---------------- MULTI-GAME ARCHITECTURE ----------------
  router.get('/games', (_req: Request, res: Response) => {
    const db = getDb();
    res.json({ games: db.game_modules || DEFAULT_GAME_MODULES });
  });

  router.patch('/owner/games/:id', requireAdmin, requireProjectOwner, requireRecentReauth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    if (!Array.isArray(db.game_modules) || db.game_modules.length === 0) {
      db.game_modules = DEFAULT_GAME_MODULES;
    }
    const target = db.game_modules.find((g) => g.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Game module not found.' });
      return;
    }
    const { status } = (req.body || {}) as { status?: 'active' | 'coming_soon' | 'maintenance' };
    if (!status || !['active', 'coming_soon', 'maintenance'].includes(status)) {
      res.status(400).json({ error: 'Valid game status (active, coming_soon, maintenance) is required.' });
      return;
    }
    if (target.id === 'freefire' && status === 'coming_soon') {
      res.status(400).json({ error: 'Free Fire MAX is the primary launch title and cannot be reverted to staging.' });
      return;
    }
    const prevStatus = target.status;
    target.status = status;
    addAuditLog(
      db,
      req.currentUser!,
      'OWNER_UPDATE_GAME_MODULE',
      'game_module',
      target.id,
      `Owner changed game module "${target.name}" status: ${prevStatus} -> ${status} (financial ledger isolation preserved via ${target.financialIsolationKey})`
    );
    saveDb(db);
    res.json({ game: target, games: db.game_modules });
  });

  // ---------------- PROJECT HEALTH DIAGNOSTICS CENTER ----------------
  router.get('/admin/project-health', requireAdmin, requireAdminSection('01', '12'), (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const vault = inspectVaultHealth();
    const auditChain = verifyAuditChain(db);
    const recon = computeFinancialReconciliation(db);
    const aiControl = getAiControlState();
    const adsense = db.adsense_settings || buildDefaultAdSenseSettings();
    const games = db.game_modules || DEFAULT_GAME_MODULES;
    const activeDepts = Object.values(aiControl.departments || {}).filter((d) => d.enabled).length;
    const totalDepts = Object.keys(aiControl.departments || {}).length;
    const openIncidents = (db.security_incidents || []).filter((i) => !i.resolved).length;

    const checks = [
      {
        id: 'backend',
        label: 'Backend API & Locks',
        status: 'HEALTHY',
        detail: 'Express REST server active with wallet & tournament mutex locks.',
      },
      {
        id: 'database',
        label: 'Database & Persistence',
        status: db.users && db.tournaments ? 'HEALTHY' : 'WARNING',
        detail: `${(db.tournaments || []).length} tournaments · ${(db.users || []).length} players · Durable tombstones & shutdown flags.`,
      },
      {
        id: 'wallet_ledger',
        label: 'Wallet & Ledger Integrity',
        status: recon.reconciliationHealthy ? 'HEALTHY' : 'CRITICAL',
        detail: recon.reconciliationHealthy
          ? `Zero discrepancy across ${(db.wallet_transactions || []).length} ledger entries.`
          : `Detected ₹${recon.walletDiscrepancyAmount} ledger discrepancy.`,
      },
      {
        id: 'vault',
        label: 'Vault Keyring & Audit Chain',
        status:
          vault.status === 'healthy' && auditChain.activeChainValid
            ? 'HEALTHY'
            : vault.requiresOwnerRecovery
            ? 'PENDING OWNER APPROVAL'
            : 'CRITICAL',
        detail: `${vault.detail} (${auditChain.statusLabel})`,
      },
      {
        id: 'security',
        label: 'Security Incident Center',
        status: openIncidents === 0 ? 'HEALTHY' : openIncidents > 5 ? 'WARNING' : 'HEALTHY',
        detail: `${openIncidents} open security incident(s) · ${recon.duplicateUtrCount} duplicate UTR cluster(s).`,
      },
      {
        id: 'ai_ecosystem',
        label: 'Master AI & Sub-Agents',
        status: aiControl.globalAutonomousAi ? 'HEALTHY' : 'WARNING',
        detail: `Global Switch: ${aiControl.globalAutonomousAi ? 'ON' : 'OFF (Protected)'} · ${activeDepts}/${totalDepts} departments active.`,
      },
      {
        id: 'emergency',
        label: 'Emergency System Shield',
        status: db.admin_settings?.emergencyShutdown ? 'CRITICAL' : 'HEALTHY',
        detail: db.admin_settings?.emergencyShutdown ? 'Emergency Shutdown ACTIVE' : 'Normal operational mode.',
      },
      {
        id: 'adsense',
        label: 'Google AdSense Config',
        status: !adsense.publisherId
          ? 'NOT CONFIGURED'
          : adsense.sandboxMode
          ? 'WARNING'
          : adsense.enabled
          ? 'HEALTHY'
          : 'PENDING OWNER APPROVAL',
        detail: adsense.publisherId
          ? `${adsense.publisherId} · ${adsense.sandboxMode ? 'Sandbox Preview' : adsense.verificationStatus}`
          : 'Awaiting Owner AdSense Publisher ID configuration.',
      },
      {
        id: 'multigame',
        label: 'Multi-Game Isolation',
        status: 'HEALTHY',
        detail: `${games.filter((g) => g.status === 'active').length}/${games.length} active title(s) · Strict per-game ledger keys enforced.`,
      },
    ];

    res.json({
      checkedAt: new Date().toISOString(),
      overallStatus: checks.some((c) => c.status === 'CRITICAL')
        ? 'CRITICAL'
        : checks.some((c) => c.status === 'WARNING')
        ? 'WARNING'
        : 'HEALTHY',
      checks,
      backupSchedule: db.backup_schedule || null,
    });
  });

  // Read-only legacy JSON snapshot endpoint strictly authenticated via Project Owner's Firebase ID Token
  router.get('/owner/legacy-snapshot', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || '';
      const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!idToken) {
        res.status(401).json({ error: 'Owner Firebase ID token required.' });
        return;
      }
      const verified = await verifyFirebaseIdToken(idToken);
      if (!verified || !verified.email_verified || !isAuthorizedOwnerEmail(verified.email)) {
        res.status(403).json({ error: 'Access denied: Only verified Project Owner may read legacy snapshot.' });
        return;
      }
      const fsMod = await import('node:fs');
      const pathMod = await import('node:path');
      const legacyFile = pathMod.default.resolve(process.cwd(), 'data', 'booyah_arena_db.json');
      if (!fsMod.default.existsSync(legacyFile)) {
        res.json({
          available: false,
          sourcePath: 'data/booyah_arena_db.json',
          counts: {},
          data: {
            users: [],
            wallets: [],
            wallet_transactions: [],
            tournaments: [],
            tournament_matches: [],
            registrations: [],
            payments: [],
            results: [],
            announcements: [],
            sponsor_matches: [],
          },
        });
        return;
      }
      const raw = JSON.parse(fsMod.default.readFileSync(legacyFile, 'utf8')) as Record<string, unknown[]>;
      const users = (raw.users || []) as Array<Record<string, unknown>>;
      const wallets = (raw.wallets || []) as Array<Record<string, unknown>>;
      const wallet_transactions = (raw.wallet_transactions || []) as Array<Record<string, unknown>>;
      const tournaments = (raw.tournaments || []) as Array<Record<string, unknown>>;
      const tournament_matches = (raw.tournament_matches || []) as Array<Record<string, unknown>>;
      const registrations = (raw.registrations || []) as Array<Record<string, unknown>>;
      const payments = (raw.payments || []) as Array<Record<string, unknown>>;
      const results = (raw.results || []) as Array<Record<string, unknown>>;
      const announcements = (raw.announcements || []) as Array<Record<string, unknown>>;
      const sponsor_matches = (raw.sponsor_matches || []) as Array<Record<string, unknown>>;

      const sanitizedUsers = users.map(({ passwordHash: _pw, ...rest }) => rest);

      res.json({
        available: true,
        sourcePath: 'data/booyah_arena_db.json',
        counts: {
          users: sanitizedUsers.length,
          wallets: wallets.length,
          wallet_transactions: wallet_transactions.length,
          tournaments: tournaments.length,
          tournament_matches: tournament_matches.length,
          registrations: registrations.length,
          payments: payments.length,
          results: results.length,
          announcements: announcements.length,
          sponsor_matches: sponsor_matches.length,
        },
        data: {
          users: sanitizedUsers,
          wallets,
          wallet_transactions,
          tournaments,
          tournament_matches,
          registrations,
          payments,
          results,
          announcements,
          sponsor_matches,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to inspect legacy snapshot.' });
    }
  });

  // Player Communication AI (Server-Side @google/genai + Internet Search Grounding -> Master AI Learning Vault)
  router.post('/ai/player-chat', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ error: 'Authentication required. Please sign in first.' });
        return;
      }

      const db = getDb();
      let playerUid = '';
      let playerIgn = 'Player';

      const verifiedFb = await verifyFirebaseIdToken(token);
      if (verifiedFb && verifiedFb.uid && verifiedFb.email_verified !== false) {
        const cleanEmail = (verifiedFb.email || '').trim().toLowerCase();
        const matchedUser = db.users.find(
          (u) =>
            u.firebaseUid === verifiedFb.uid ||
            u.id === verifiedFb.uid ||
            (cleanEmail && u.email.toLowerCase() === cleanEmail)
        );
        playerUid = matchedUser?.id || verifiedFb.uid;
        playerIgn =
          matchedUser?.ign ||
          (typeof verifiedFb.name === 'string' ? verifiedFb.name : '') ||
          (cleanEmail ? cleanEmail.split('@')[0] : 'Player');
      } else {
        const localUser = await resolveAuthUser(req);
        if (!localUser) {
          res.status(401).json({ error: 'Verified sign-in required to chat with BOOYAH ARENA AI.' });
          return;
        }
        playerUid = localUser.id;
        playerIgn = localUser.ign || 'Player';
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
      if (!rawMessage) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }
      if (rawMessage.length > 1500) {
        res.status(400).json({ error: 'Message too long (max 1500 characters).' });
        return;
      }

      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const history = rawHistory
        .slice(-10)
        .filter((item): item is { role: 'user' | 'assistant'; text: string } => {
          if (!item || typeof item !== 'object') return false;
          const r = (item as Record<string, unknown>).role;
          const t = (item as Record<string, unknown>).text;
          return (r === 'user' || r === 'assistant') && typeof t === 'string' && t.trim().length > 0;
        })
        .map((item) => ({ role: item.role, text: item.text.slice(0, 1500) }));

      const clientToursSummary =
        typeof body.tournamentsSummary === 'string' ? body.tournamentsSummary.trim().slice(0, 1200) : '';

      const activeTours = (db.tournaments || [])
        .filter((t) => t.status !== 'Cancelled')
        .slice(0, 8)
        .map(
          (t) =>
            `${t.title} [${t.mode}, ${t.status}, Fee: ₹${t.entryFee}, Prize: ₹${t.prizePool}, Map: ${t.map}, Start: ${t.startTime}]`
        )
        .join('; ');

      const tournamentsSummary = [clientToursSummary, activeTours].filter(Boolean).join(' | ');

      const sup = db.support_settings;
      const pay = db.payment_settings;
      const supportSummary = [
        pay?.upiPaymentEnabled ? `UPI payments enabled (UPI ID: ${pay.upiId || 'in checkout modal'}). Submit exact 12-digit UTR after paying via Google Pay / PhonePe / Paytm.` : '',
        sup?.supportEmail ? `Official Email: ${sup.supportEmail}` : '',
        sup?.whatsappEnabled && sup?.whatsappNumber ? `WhatsApp Support: ${sup.whatsappNumber}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const infra = getAiInfrastructureState();
      const learningMem = infra.departmentMemories?.learning;
      const learnedKnowledgeSummary = (learningMem?.entries || [])
        .slice(0, 8)
        .map((e) => `- ${e.key}: ${e.summary}`)
        .join('\n');

      const aiResult = await runPlayerCommunicationAi({
        playerUid,
        playerIgn: String(body.playerIgn || playerIgn).slice(0, 48),
        message: rawMessage,
        history,
        platformContext: {
          tournamentsSummary,
          supportSummary,
          learnedKnowledgeSummary,
        },
      });

      // Passively teach Master AI Learning Department (strictly non-autonomous learning ingestion)
      try {
        const cleanTopicKey = aiResult.learning.topic.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48) || 'player_chat';
        writeDepartmentMemoryLayer('learning', {
          layer: 'knowledge',
          key: `player_ai_${cleanTopicKey}`,
          summary: aiResult.learning.summaryForMasterAi,
          data: {
            playerUid,
            language: aiResult.learning.languageDetected,
            intent: aiResult.learning.playerIntent,
            groundingCount: aiResult.groundingSources.length,
          },
          accuracyTag: 'advisory',
          sourceRef: aiResult.groundingSources[0]?.url || 'player_communication_ai',
          writtenBy: 'player_communication_ai',
          allowWhenDisabled: false,
        });
        if (aiResult.learning.communicationPattern) {
          writeDepartmentMemoryLayer('learning', {
            layer: 'procedural',
            key: `comm_style_${aiResult.learning.languageDetected.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
            summary: `${aiResult.learning.communicationPattern} -> ${aiResult.learning.learnedStrategy}`.slice(0, 420),
            accuracyTag: 'advisory',
            sourceRef: 'player_communication_ai',
            writtenBy: 'player_communication_ai',
            allowWhenDisabled: false,
          });
        }
      } catch {
        // Non-fatal if learning department was manually disabled by Owner
      }

      res.json({
        ok: true,
        reply: aiResult.reply,
        groundingSources: aiResult.groundingSources,
        learning: aiResult.learning,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate AI response.';
      res.status(500).json({ error: msg });
    }
  });

  // Express API unexpected error catcher (records telemetry cleanly)
  router.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const errMsg = err instanceof Error ? err.message : 'Unhandled API error';
    try {
      const db = getDb();
      recordRuntimeError(db, {
        source: 'backend',
        feature: inferErrorFeature(errMsg, req.originalUrl),
        message: errMsg,
        stack: err instanceof Error ? err.stack : undefined,
        url: req.originalUrl,
        statusCode: 500,
      });
      saveDb(db);
    } catch {
      // ignore telemetry write error during panic
    }
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
