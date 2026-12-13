import crypto from 'node:crypto';
import type {
  BooyahDatabase,
  MatchKillRecord,
  Tournament,
  TournamentMatch,
  Registration,
  KillScreenshotStatus,
  KillVerificationStatus,
} from './types.ts';
import { generateId, ensurePlayerIdentityAndWallet, addAuditLog } from './db.ts';
import { applyWalletTransaction, roundCurrency, withWalletLock } from './finance.ts';
import { archiveCompletedMatchWithPublishedResults } from './matchHistory.ts';

export const RESULT_PREPARATION_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Ensures all confirmed players in a match have a corresponding MatchKillRecord.
 */
export function ensureMatchKillRecords(
  db: BooyahDatabase,
  matchId: string
): { match: TournamentMatch; tournament: Tournament; records: MatchKillRecord[] } | null {
  const match = db.tournament_matches.find((m) => m.id === matchId);
  if (!match) return null;
  const tournament = db.tournaments.find((t) => t.id === match.tournamentId);
  if (!tournament) return null;

  if (!Array.isArray(db.match_kill_records)) {
    db.match_kill_records = [];
  }

  const confirmedRegs = db.registrations.filter(
    (r) => r.tournamentId === tournament.id && r.status === 'Confirmed'
  );

  const nowIso = new Date().toISOString();
  const rewardRate = Number(tournament.rewardPerKill || 0);

  for (const reg of confirmedRegs) {
    // If roster has players, add each roster player; otherwise add registration captain
    const participants =
      Array.isArray(reg.roster) && reg.roster.length > 0
        ? reg.roster
        : [
            {
              userId: reg.userId,
              ign: reg.captainName || reg.teamName,
              ffUid: reg.captainUid || '',
              playerName: reg.captainName || reg.teamName,
              role: 'Captain' as const,
            },
          ];

    for (const p of participants) {
      const pUserId = p.userId || reg.userId || '';
      const pFfUid = String(p.ffUid || '').trim();
      const pIgn = String(p.ign || p.playerName || reg.teamName).trim();

      const existing = db.match_kill_records.find(
        (k) =>
          k.matchId === match.id &&
          ((pUserId && k.userId === pUserId) || (pFfUid && k.playerUid === pFfUid))
      );

      if (!existing) {
        const user = db.users.find((u) => (pUserId && u.id === pUserId) || (pFfUid && u.ffUid === pFfUid));
        const newRecord: MatchKillRecord = {
          id: generateId('kil'),
          tournamentId: tournament.id,
          matchId: match.id,
          registrationId: reg.id,
          userId: user?.id || pUserId || generateId('usr'),
          playerName: user?.ign || pIgn,
          playerIgn: user?.ign || pIgn,
          playerUid: user?.ffUid || pFfUid || '-',
          booyahId: user?.booyahId || 'BYH-000000',
          gameMode: tournament.gameMode || 'Classic Squad',
          registrationStatus: reg.status,
          submittedKills: null,
          verifiedKills: 0,
          screenshotData: null,
          screenshotSubmittedAt: null,
          screenshotStatus: 'Not Submitted',
          verificationStatus: 'Pending Verification',
          verificationFeedback: null,
          verifiedBy: null,
          verifiedAt: null,
          rewardPerKill: rewardRate,
          totalReward: 0,
          walletStatus: 'Wallet Pending',
          walletCreditedAt: null,
          walletTransactionId: null,
          auditHistory: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.match_kill_records.push(newRecord);
      } else {
        // Keep rewardPerKill in sync with tournament rate if updated
        if (existing.rewardPerKill !== rewardRate && existing.walletStatus !== 'Wallet Credited') {
          existing.rewardPerKill = rewardRate;
          existing.totalReward = roundCurrency(existing.verifiedKills * rewardRate);
          existing.updatedAt = nowIso;
        }
      }
    }
  }

  const matchRecords = db.match_kill_records.filter((k) => k.matchId === match.id);
  return { match, tournament, records: matchRecords };
}

/**
 * Updates individual player kill count with full audit history.
 */
export function updatePlayerKillCount(
  db: BooyahDatabase,
  params: {
    matchId: string;
    recordId: string;
    verifiedKills: number;
    adminActor: string;
    note?: string;
  }
): { ok: true; record: MatchKillRecord } | { ok: false; error: string; status: number } {
  if (!Array.isArray(db.match_kill_records)) db.match_kill_records = [];
  const record = db.match_kill_records.find((r) => r.id === params.recordId && r.matchId === params.matchId);
  if (!record) {
    return { ok: false, error: 'Kill record not found.', status: 404 };
  }

  const match = db.tournament_matches.find((m) => m.id === params.matchId);
  if (match?.killResultsPublished && record.walletStatus === 'Wallet Credited') {
    return {
      ok: false,
      error: 'Cannot modify kill count after match results have been published and wallets credited.',
      status: 400,
    };
  }

  const rawKills = Number(params.verifiedKills);
  if (!Number.isFinite(rawKills) || rawKills < 0 || !Number.isInteger(rawKills)) {
    return { ok: false, error: 'Kill count must be a non-negative whole number (integer >= 0).', status: 400 };
  }

  const prevKills = record.verifiedKills;
  const nowIso = new Date().toISOString();

  record.verifiedKills = rawKills;
  record.totalReward = roundCurrency(rawKills * record.rewardPerKill);
  record.updatedAt = nowIso;

  if (!Array.isArray(record.auditHistory)) record.auditHistory = [];
  record.auditHistory.unshift({
    timestamp: nowIso,
    actor: params.adminActor,
    action: 'UPDATE_KILLS',
    previousKills: prevKills,
    newKills: rawKills,
    note: params.note || `Admin set verified kills to ${rawKills}`,
  });

  return { ok: true, record };
}

/**
 * Approves, rejects, or requests resubmission for uploaded screenshot evidence.
 */
export function verifyPlayerKillProof(
  db: BooyahDatabase,
  params: {
    matchId: string;
    recordId: string;
    decision: 'Approved' | 'Rejected' | 'Resubmission Required';
    feedback?: string;
    adminActor: string;
  }
): { ok: true; record: MatchKillRecord } | { ok: false; error: string; status: number } {
  if (!Array.isArray(db.match_kill_records)) db.match_kill_records = [];
  const record = db.match_kill_records.find((r) => r.id === params.recordId && r.matchId === params.matchId);
  if (!record) {
    return { ok: false, error: 'Kill record not found.', status: 404 };
  }

  const nowIso = new Date().toISOString();
  record.screenshotStatus = params.decision;
  record.verifiedBy = params.adminActor;
  record.verifiedAt = nowIso;
  record.verificationFeedback = params.feedback?.trim() || null;
  record.updatedAt = nowIso;

  if (params.decision === 'Approved') {
    record.verificationStatus = 'Verified';
  } else if (params.decision === 'Rejected') {
    record.verificationStatus = 'Rejected';
  } else {
    record.verificationStatus = 'Pending Verification';
  }

  if (!Array.isArray(record.auditHistory)) record.auditHistory = [];
  record.auditHistory.unshift({
    timestamp: nowIso,
    actor: params.adminActor,
    action: `PROOF_${params.decision.toUpperCase().replace(/\s+/g, '_')}`,
    note: params.feedback || `Screenshot marked ${params.decision}`,
  });

  // Player notification
  if (record.userId) {
    if (!Array.isArray(db.notifications)) db.notifications = [];
    db.notifications.unshift({
      id: generateId('not'),
      userId: record.userId,
      title: `Kill Proof ${params.decision} — Match #${record.matchId}`,
      message:
        params.decision === 'Approved'
          ? `Your kill proof was verified by Admin (${record.verifiedKills} kills recorded).`
          : params.decision === 'Rejected'
          ? `Your kill proof was rejected: ${params.feedback || 'Unclear match result screenshot'}.`
          : `New kill screenshot requested: ${params.feedback || 'Please upload a clear scoreboard screenshot'}.`,
      type: params.decision === 'Approved' ? 'result' : 'warning',
      readBy: [],
      createdAt: nowIso,
    });
  }

  return { ok: true, record };
}

/**
 * Player uploads kill proof screenshot and claimed kills.
 */
export function submitPlayerKillProof(
  db: BooyahDatabase,
  params: {
    matchId: string;
    userId: string;
    claimedKills: number;
    screenshotData: string;
  }
): { ok: true; record: MatchKillRecord } | { ok: false; error: string; status: number } {
  const match = db.tournament_matches.find((m) => m.id === params.matchId);
  if (!match) return { ok: false, error: 'Match not found.', status: 404 };
  const tournament = db.tournaments.find((t) => t.id === match.tournamentId);
  if (!tournament) return { ok: false, error: 'Parent tournament not found.', status: 404 };

  if (tournament.winningType !== 'KILL_BASED') {
    return { ok: false, error: 'Proof submission is only applicable for Kill-Based tournaments.', status: 400 };
  }

  if (match.killResultsPublished) {
    return { ok: false, error: 'Results for this match have already been published.', status: 400 };
  }

  // Sanitize screenshot data: base64 image PNG/JPEG/WEBP under ~5MB
  const rawData = String(params.screenshotData || '').trim();
  if (!rawData.startsWith('data:image/') || rawData.length > 7_000_000) {
    return {
      ok: false,
      error: 'Invalid screenshot format. Please upload a PNG, JPEG, or WEBP image under 5MB.',
      status: 400,
    };
  }

  const rawKills = Number(params.claimedKills);
  if (!Number.isFinite(rawKills) || rawKills < 0 || !Number.isInteger(rawKills)) {
    return { ok: false, error: 'Submitted kill count must be a non-negative integer.', status: 400 };
  }

  // Ensure record exists
  ensureMatchKillRecords(db, match.id);
  const user = db.users.find((u) => u.id === params.userId);
  const record = (db.match_kill_records || []).find(
    (k) =>
      k.matchId === match.id &&
      (k.userId === params.userId || (user && user.ffUid && k.playerUid === user.ffUid))
  );

  if (!record) {
    return {
      ok: false,
      error: 'You are not a confirmed registered player in this match.',
      status: 403,
    };
  }

  const nowIso = new Date().toISOString();
  record.submittedKills = rawKills;
  record.screenshotData = rawData;
  record.screenshotSubmittedAt = nowIso;
  record.screenshotStatus = 'Submitted';
  record.verificationStatus = 'Pending Verification';
  record.verificationFeedback = null;
  record.updatedAt = nowIso;

  if (!Array.isArray(record.auditHistory)) record.auditHistory = [];
  record.auditHistory.unshift({
    timestamp: nowIso,
    actor: user?.ign || 'player',
    action: 'SUBMIT_PROOF',
    previousKills: record.verifiedKills,
    newKills: rawKills,
    note: `Player uploaded screenshot claiming ${rawKills} kills`,
  });

  if (!Array.isArray(db.notifications)) db.notifications = [];
  db.notifications.unshift({
    id: generateId('not'),
    userId: record.userId,
    title: `Kill Screenshot Submitted — ${match.title}`,
    message: `Submitted ${rawKills} claimed kills with screenshot proof. Admin verification in progress.`,
    type: 'info',
    readBy: [],
    createdAt: nowIso,
  });

  return { ok: true, record };
}

/**
 * 30-Minute Result Publishing & Automated Wallet Reward Crediting System.
 * Enforces:
 * 1. Match completion timestamp check (30-minute minimum preparation window).
 * 2. 100% verification check (blocks if any submitted proof or entered kill is unverified).
 * 3. Idempotent atomic wallet crediting for all eligible players (Verified Kills × Reward Per Kill = Total Reward).
 */
export async function publishKillMatchResultsAndCredit(
  db: BooyahDatabase,
  params: {
    matchId: string;
    adminActor: string;
    overrideCountdown?: boolean; // For authorized emergency/manual override if needed
  }
): Promise<
  | {
      ok: true;
      match: TournamentMatch;
      records: MatchKillRecord[];
      creditedCount: number;
      totalAmountCredited: number;
    }
  | { ok: false; error: string; status: number; remainingSeconds?: number }
> {
  const match = db.tournament_matches.find((m) => m.id === params.matchId);
  if (!match) return { ok: false, error: 'Match not found.', status: 404 };
  const tournament = db.tournaments.find((t) => t.id === match.tournamentId);
  if (!tournament) return { ok: false, error: 'Parent tournament not found.', status: 404 };

  if (tournament.winningType !== 'KILL_BASED') {
    return { ok: false, error: 'This match does not belong to a Kill-Based tournament.', status: 400 };
  }

  if (match.killResultsPublished) {
    return { ok: false, error: 'Results for this match have already been published.', status: 400 };
  }

  // 12.1 30-Minute Countdown Verification
  if (!match.finishedAt) {
    return {
      ok: false,
      error: 'Match must be marked Finished before the 30-minute result preparation window can start.',
      status: 400,
    };
  }

  const finishedTime = new Date(match.finishedAt).getTime();
  const elapsedMs = Date.now() - finishedTime;
  const remainingMs = RESULT_PREPARATION_WINDOW_MS - elapsedMs;

  if (remainingMs > 0 && !params.overrideCountdown) {
    const remSec = Math.ceil(remainingMs / 1000);
    const remMins = Math.floor(remSec / 60);
    const remSecs = remSec % 60;
    return {
      ok: false,
      error: `30-minute result preparation window is active. Please wait ${remMins}m ${remSecs}s before publishing.`,
      status: 400,
      remainingSeconds: remSec,
    };
  }

  // Ensure all confirmed players have records
  ensureMatchKillRecords(db, match.id);
  const matchRecords = (db.match_kill_records || []).filter((k) => k.matchId === match.id);

  // 12.2 Verification Check
  // Check if any player who submitted proof or has non-zero claimed/verified kills is unverified
  const unverifiedRecords = matchRecords.filter(
    (k) =>
      k.verificationStatus === 'Pending Verification' &&
      (k.screenshotStatus === 'Submitted' ||
        k.screenshotStatus === 'Pending Verification' ||
        (k.submittedKills !== null && k.submittedKills > 0) ||
        k.verifiedKills > 0)
  );

  if (unverifiedRecords.length > 0) {
    match.killPublishDelayed = true;
    return {
      ok: false,
      error: `Cannot publish results: ${unverifiedRecords.length} player(s) still have pending verification or unreviewed evidence. Complete all verifications before publishing.`,
      status: 400,
    };
  }

  const nowIso = new Date().toISOString();
  match.killResultsPublished = true;
  match.killResultsPublishedAt = nowIso;
  match.killPublishDelayed = false;
  match.status = 'Completed';
  match.updatedAt = nowIso;

  const rewardRate = Number(tournament.rewardPerKill || 0);
  let creditedCount = 0;
  let totalAmountCredited = 0;

  // Process atomic, idempotent wallet rewards for each player
  for (const record of matchRecords) {
    const verifiedKills = Number(record.verifiedKills || 0);
    const reward = roundCurrency(verifiedKills * rewardRate);

    record.rewardPerKill = rewardRate;
    record.totalReward = reward;
    record.updatedAt = nowIso;

    if (reward > 0 && record.walletStatus !== 'Wallet Credited' && record.userId) {
      await withWalletLock(record.userId, async () => {
        const user = db.users.find((u) => u.id === record.userId);
        if (!user) return;

        const idempotencyKey = `kill_reward:${match.id}:${record.userId}`;
        const existingTx = (db.wallet_transactions || []).find(
          (t) => t.referenceId === idempotencyKey
        );

        if (!existingTx) {
          const { wallet } = ensurePlayerIdentityAndWallet(db, user);
          const tx = applyWalletTransaction(db, {
            userId: user.id,
            type: 'KILL_REWARD',
            amount: reward,
            grossAmount: reward,
            referenceId: idempotencyKey,
            referenceType: 'kill_match_reward',
            matchId: match.id,
            matchCode: match.matchCode || null,
            tournamentId: tournament.id,
            description: `Kill Match Reward: ${verifiedKills} verified kill(s) × ₹${rewardRate} (${match.title})`,
            actor: params.adminActor,
            adminId: params.adminActor,
            verificationStatus: 'Verified',
          });

          wallet.totalVerifiedWinning = roundCurrency(wallet.totalVerifiedWinning + reward);
          wallet.updatedAt = nowIso;

          record.walletStatus = 'Wallet Credited';
          record.walletCreditedAt = nowIso;
          record.walletTransactionId = tx.id;
          creditedCount++;
          totalAmountCredited = roundCurrency(totalAmountCredited + reward);

          if (!Array.isArray(db.notifications)) db.notifications = [];
          db.notifications.unshift({
            id: generateId('not'),
            userId: user.id,
            title: `Kill Reward Credited — ₹${reward}`,
            message: `Congratulations! ₹${reward} has been credited to your BOOYAH ARENA wallet for ${verifiedKills} verified kill(s) in ${match.title}.`,
            type: 'payment',
            readBy: [],
            createdAt: nowIso,
          });
        } else {
          record.walletStatus = 'Wallet Credited';
          record.walletCreditedAt = existingTx.createdAt;
          record.walletTransactionId = existingTx.id;
        }
      });
    } else if (reward === 0) {
      record.walletStatus = 'N/A';
    }
  }

  // Sync kill records to verified results and archive into central Match History
  const sortedKillRecords = [...matchRecords].sort((a, b) => b.verifiedKills - a.verifiedKills);
  const generatedResults: import('./types.ts').MatchResult[] = sortedKillRecords.map((kr, idx) => {
    const existingRes = (db.results || []).find(
      (r) => r.matchId === match.id && (r.registrationId === kr.registrationId || r.userId === kr.userId)
    );
    const kp = kr.verifiedKills * Number(tournament.killPointValue || 1);
    const resultItem: import('./types.ts').MatchResult = existingRes
      ? {
          ...existingRes,
          kills: kr.verifiedKills,
          killPoints: kp,
          totalPoints: kp + Number(existingRes.positionPoints || 0),
          status: 'Verified',
          verifiedBy: params.adminActor,
          verifiedAt: nowIso,
        }
      : {
          id: generateId('res'),
          tournamentId: tournament.id,
          matchId: match.id,
          registrationId: kr.registrationId || '',
          userId: kr.userId,
          teamName: kr.teamName || kr.playerName,
          ign: kr.playerName,
          slotNumber: kr.slotNumber || 0,
          placement: idx + 1,
          kills: kr.verifiedKills,
          killPoints: kp,
          positionPoints: 0,
          totalPoints: kp,
          screenshotData: kr.screenshotData || null,
          status: 'Verified',
          verifiedBy: params.adminActor,
          rejectionReason: null,
          submittedAt: kr.screenshotSubmittedAt || nowIso,
          verifiedAt: nowIso,
        };
    if (existingRes) {
      Object.assign(existingRes, resultItem);
    } else {
      db.results.unshift(resultItem);
    }
    return resultItem;
  });

  archiveCompletedMatchWithPublishedResults(db, {
    matchId: match.id,
    tournamentId: tournament.id,
    adminActor: params.adminActor,
    publishedResults: generatedResults,
    nowIso,
  });

  // Audit log
  addAuditLog(
    db,
    { id: params.adminActor, email: params.adminActor, ign: 'Admin' } as any,
    'PUBLISH_KILL_MATCH_RESULTS',
    'tournament_match',
    match.id,
    `Published results for ${match.title} (${creditedCount} players credited ₹${totalAmountCredited} total)`
  );

  return {
    ok: true,
    match,
    records: matchRecords,
    creditedCount,
    totalAmountCredited,
  };
}
