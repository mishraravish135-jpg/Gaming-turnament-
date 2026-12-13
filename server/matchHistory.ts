import type {
  BooyahDatabase,
  DeclaredWinners,
  MatchHistoryEntry,
  MatchHistoryPlayerRecord,
  MatchResult,
  Registration,
  Tournament,
  TournamentMatch,
} from './types.ts';
import { roundCurrency } from './finance.ts';
import { createVerifiedBackup } from './security.ts';

export interface MigrationReport {
  timestamp: string;
  backupManifestId?: string;
  totalRecordsFound: {
    tournaments: number;
    matches: number;
    registrations: number;
    results: number;
    payments: number;
  };
  successfullyMigrated: {
    matchesToHistory: number;
    registrationsArchived: number;
    resultsPreserved: number;
    historyEntryIds: string[];
  };
  duplicatesIdentified: {
    count: number;
    details: Array<{
      duplicateId: string;
      originalId: string;
      tournamentId: string;
      teamName: string;
      status: string;
    }>;
  };
  unresolvedRecords: {
    completedUnpublishedMatches: Array<{
      matchId: string;
      tournamentId: string;
      title: string;
      status: string;
      reason: string;
    }>;
    orphanCancelledRegistrations: number;
  };
}

export function isMatchArchivedOrPublished(match: TournamentMatch | undefined | null): boolean {
  if (!match) return false;
  return Boolean(match.resultsPublished || match.isArchived);
}

export function isRegistrationArchived(reg: Registration | undefined | null): boolean {
  if (!reg) return false;
  return Boolean(reg.archived);
}

/**
 * Creates or updates a central Match History entry when a match's results are successfully published by Admin.
 * Strictly enforces Rule 1: A match moves to Match History ONLY after result publication.
 */
export function archiveCompletedMatchWithPublishedResults(
  db: BooyahDatabase,
  params: {
    matchId: string;
    tournamentId?: string;
    adminActor: string;
    publishedResults?: MatchResult[];
    championTeam?: string | null;
    declaredWinners?: DeclaredWinners | null;
    nowIso?: string;
  }
): { ok: true; entry: MatchHistoryEntry } | { ok: false; error: string } {
  if (!Array.isArray(db.match_history)) {
    db.match_history = [];
  }

  const nowIso = params.nowIso || new Date().toISOString();
  let match = (db.tournament_matches || []).find((m) => m.id === params.matchId);
  const tourId = params.tournamentId || match?.tournamentId;
  const tournament = (db.tournaments || []).find((t) => t.id === tourId);

  if (!match && !params.publishedResults?.length) {
    return { ok: false, error: `Match ${params.matchId} not found and no result records provided.` };
  }

  // If match was from an older completed tournament not currently in tournament_matches array,
  // synthesize from existing results/metadata
  if (!match) {
    const firstRes = params.publishedResults?.[0];
    match = {
      id: params.matchId,
      matchCode: params.matchId,
      tournamentId: tourId || firstRes?.tournamentId || 'trn_archive',
      matchNumber: 1,
      title: `Match ${params.matchId}`,
      map: tournament?.map || 'Bermuda',
      scheduledAt: nowIso,
      status: 'Completed',
      roomId: '',
      roomPassword: '',
      announcement: '',
      resultsPublished: true,
      resultsPublishedAt: nowIso,
      isArchived: true,
      archivedAt: nowIso,
      updatedAt: nowIso,
    };
  } else {
    match.status = 'Completed';
    match.resultsPublished = true;
    match.killResultsPublished = true;
    match.resultsPublishedAt = nowIso;
    match.isArchived = true;
    match.archivedAt = nowIso;
    match.updatedAt = nowIso;
  }

  const matchResults = (params.publishedResults || db.results || []).filter(
    (r) => r.matchId === match!.id || (tourId && r.tournamentId === tourId)
  );

  const matchRegs = (db.registrations || []).filter(
    (r) => r.tournamentId === (tourId || match!.tournamentId)
  );

  const regById = new Map<string, Registration>();
  const regByTeam = new Map<string, Registration>();
  for (const r of matchRegs) {
    regById.set(r.id, r);
    regByTeam.set(r.teamName.trim().toLowerCase(), r);
  }

  const rewardPerKillRate = Number(tournament?.rewardPerKill || 0);
  const playerMap = new Map<string, MatchHistoryPlayerRecord>();

  // 1. Process from verified results
  for (const res of matchResults) {
    const reg = (res.registrationId ? regById.get(res.registrationId) : undefined) ||
      regByTeam.get(res.teamName.trim().toLowerCase());
    const k = res.registrationId || res.userId || `${res.teamName}_${res.slotNumber}`;
    const kills = Number(res.kills || 0);
    const placement = Number(res.placement || 1);
    const killRewardAmount = roundCurrency(kills * rewardPerKillRate);
    const winningRewardAmount = tournament?.declaredWinners?.placements?.find(
      (p) => p.teamName?.toLowerCase() === res.teamName.toLowerCase() || p.rank === placement
    )?.prizeAmount ?? (placement === 1 ? (tournament?.firstPrize || 0) : 0);

    playerMap.set(k, {
      userId: res.userId,
      registrationId: reg?.id || res.registrationId,
      playerName: res.ign || reg?.captainName || res.teamName,
      teamName: res.teamName,
      playerUid: reg?.captainUid || reg?.roster?.[0]?.ffUid || '—',
      slotNumber: res.slotNumber || reg?.slotNumber || null,
      placement,
      kills,
      rewardPerKill: rewardPerKillRate,
      killRewardAmount,
      winningRewardAmount,
      totalAmountEarned: roundCurrency(killRewardAmount + winningRewardAmount),
      resultStatus: 'Verified',
      walletCredited: Boolean(winningRewardAmount > 0 || killRewardAmount > 0),
      roster: reg?.roster,
      paymentStatus: reg?.paymentStatus,
      paymentId: reg?.paymentId,
      transactionRef: reg?.transactionRef,
      verificationHistory: reg?.verificationHistory,
    });
  }

  // 2. Also ensure all confirmed registrations are preserved in historical participant record
  for (const reg of matchRegs) {
    if (reg.status === 'Confirmed' && !playerMap.has(reg.id)) {
      playerMap.set(reg.id, {
        userId: reg.userId,
        registrationId: reg.id,
        playerName: reg.captainName || reg.roster?.[0]?.ign || reg.teamName,
        teamName: reg.teamName,
        playerUid: reg.captainUid || reg.roster?.[0]?.ffUid || '—',
        slotNumber: reg.slotNumber,
        placement: 99,
        kills: 0,
        rewardPerKill: rewardPerKillRate,
        killRewardAmount: 0,
        winningRewardAmount: 0,
        totalAmountEarned: 0,
        resultStatus: 'Verified',
        walletCredited: false,
        roster: reg.roster,
        paymentStatus: reg.paymentStatus,
        paymentId: reg.paymentId,
        transactionRef: reg.transactionRef,
        verificationHistory: reg.verificationHistory,
      });
    }
  }

  const players = Array.from(playerMap.values()).sort(
    (a, b) => a.placement - b.placement || b.kills - a.kills
  );

  const histId = `hist_${match.id}`;
  const championTeam =
    params.championTeam ||
    tournament?.championTeam ||
    tournament?.declaredWinners?.firstTeam ||
    players[0]?.teamName ||
    null;

  const participantIdsSet = new Set<string>();
  for (const p of players) {
    if (p.userId) participantIdsSet.add(p.userId);
    for (const member of p.roster || []) {
      if (member.userId) participantIdsSet.add(member.userId);
    }
  }
  for (const r of matchRegs) {
    if (r.userId) participantIdsSet.add(r.userId);
    for (const member of r.roster || []) {
      if (member.userId) participantIdsSet.add(member.userId);
    }
  }
  const participantUserIds = Array.from(participantIdsSet).slice(0, 100);

  const entry: MatchHistoryEntry = {
    id: histId,
    matchId: match.id,
    matchName: match.title,
    matchCode: match.matchCode || match.id,
    tournamentId: tournament?.id || match.tournamentId,
    tournamentName: tournament?.title || 'Tournament',
    gameMode: match.matchType || tournament?.gameMode || tournament?.mode || 'Battle Royale',
    map: match.map || tournament?.map || 'Bermuda',
    scheduledAt: match.scheduledAt || tournament?.startTime || nowIso,
    completedAt: match.finishedAt || match.endedAt || nowIso,
    publishedAt: nowIso,
    rewardPerKill: rewardPerKillRate,
    totalParticipants: players.length,
    championTeam,
    players,
    participantUserIds,
    results: matchResults,
    registrations: matchRegs,
    declaredWinners: params.declaredWinners || tournament?.declaredWinners || null,
    unresolvedStatus: 'ARCHIVED_PUBLISHED',
    createdAt: match.scheduledAt || nowIso,
    updatedAt: nowIso,
  };

  // Upsert into db.match_history
  const existingIdx = db.match_history.findIndex((h) => h.id === histId || h.matchId === match!.id);
  if (existingIdx >= 0) {
    db.match_history[existingIdx] = entry;
  } else {
    db.match_history.push(entry);
  }

  // Check if tournament has any remaining active/unpublished sibling matches
  const siblingMatches = (db.tournament_matches || []).filter(
    (m) => m.tournamentId === (tournament?.id || match!.tournamentId) && m.id !== match!.id
  );
  const hasActiveMatches = siblingMatches.some((m) => !m.isArchived && !m.resultsPublished);

  if (!tournament || !hasActiveMatches) {
    // Remove registrations from active sections by flagging them archived
    for (const r of matchRegs) {
      r.archived = true;
      r.archivedAt = nowIso;
    }
    if (tournament) {
      tournament.resultsPublished = true;
      tournament.leaderboardPublished = true;
      tournament.isArchived = true;
      tournament.archivedAt = nowIso;
      tournament.status = 'Completed';
    }
  }

  return { ok: true, entry };
}

/**
 * Performs safe, idempotent historical data migration.
 * 1. Creates verified backup.
 * 2. Migrates previously completed & result-published matches directly into Match History.
 * 3. Identifies and preserves completed but unpublished matches in pending management state.
 * 4. Identifies duplicate cancelled registrations.
 * 5. Does not touch wallet balances, payment ledgers, or withdrawal history.
 */
export function auditAndMigrateHistoricalData(db: BooyahDatabase): MigrationReport {
  if (!Array.isArray(db.match_history)) {
    db.match_history = [];
  }

  // 1. Create safety backup
  let backupManifestId = '';
  try {
    const manifest = createVerifiedBackup(db, 'migration_engine@booyah.gg', 'Pre-Match-History-Migration Snapshot');
    backupManifestId = manifest.id;
  } catch (err) {
    console.warn('[Migration] Backup warning (non-fatal):', err);
  }

  const report: MigrationReport = {
    timestamp: new Date().toISOString(),
    backupManifestId,
    totalRecordsFound: {
      tournaments: (db.tournaments || []).length,
      matches: (db.tournament_matches || []).length,
      registrations: (db.registrations || []).length,
      results: (db.results || []).length,
      payments: (db.payments || []).length,
    },
    successfullyMigrated: {
      matchesToHistory: 0,
      registrationsArchived: 0,
      resultsPreserved: 0,
      historyEntryIds: [],
    },
    duplicatesIdentified: {
      count: 0,
      details: [],
    },
    unresolvedRecords: {
      completedUnpublishedMatches: [],
      orphanCancelledRegistrations: 0,
    },
  };

  // 2. Identify duplicate registrations
  const seenRegs = new Map<string, Registration>();
  for (const reg of db.registrations || []) {
    const key = `${reg.tournamentId}_${reg.userId}_${reg.teamName.trim().toLowerCase()}`;
    if (seenRegs.has(key)) {
      const orig = seenRegs.get(key)!;
      report.duplicatesIdentified.count += 1;
      report.duplicatesIdentified.details.push({
        duplicateId: reg.id,
        originalId: orig.id,
        tournamentId: reg.tournamentId,
        teamName: reg.teamName,
        status: reg.status,
      });
    } else {
      seenRegs.set(key, reg);
    }
  }

  // 3. Identify completed matches that DO NOT have published results
  // As required by Rule 1 & 2: keep them OUTSIDE Match History until Admin publishes results!
  for (const m of db.tournament_matches || []) {
    if (m.status === 'Completed' && !m.killResultsPublished && !m.resultsPublished) {
      report.unresolvedRecords.completedUnpublishedMatches.push({
        matchId: m.id,
        tournamentId: m.tournamentId,
        title: m.title,
        status: m.status,
        reason: 'Match is marked Completed but results have not been published by Admin. Retained in pending management section.',
      });
    }
  }

  // 4. Identify previously completed/deleted matches with verified, published results (e.g. trn_comp_neon)
  // Find all distinct tournament IDs in results
  const resultsByTour = new Map<string, MatchResult[]>();
  for (const res of db.results || []) {
    const list = resultsByTour.get(res.tournamentId) || [];
    list.push(res);
    resultsByTour.set(res.tournamentId, list);
  }

  for (const [tourId, tourResults] of resultsByTour.entries()) {
    // Check if this tournament exists in active tournaments
    const activeTour = (db.tournaments || []).find((t) => t.id === tourId);
    // If tournament has verified results that were verified/published by admin
    const verifiedResults = tourResults.filter((r) => r.status === 'Verified' && r.verifiedAt);
    if (verifiedResults.length > 0) {
      // Group by matchId
      const byMatch = new Map<string, MatchResult[]>();
      for (const vr of verifiedResults) {
        const mList = byMatch.get(vr.matchId) || [];
        mList.push(vr);
        byMatch.set(vr.matchId, mList);
      }

      for (const [matchId, matchResList] of byMatch.entries()) {
        const existingMatch = (db.tournament_matches || []).find((m) => m.id === matchId);
        // Only migrate to match history if results are published or it belongs to an old verified tournament
        const isOldCompleted = !activeTour || activeTour.status === 'Completed' || (existingMatch && (existingMatch.resultsPublished || existingMatch.killResultsPublished));
        if (isOldCompleted) {
          const archiveRes = archiveCompletedMatchWithPublishedResults(db, {
            matchId,
            tournamentId: tourId,
            adminActor: 'migration_system',
            publishedResults: matchResList,
            nowIso: report.timestamp,
          });

          if (archiveRes.ok) {
            report.successfullyMigrated.matchesToHistory += 1;
            report.successfullyMigrated.historyEntryIds.push(archiveRes.entry.id);
            report.successfullyMigrated.resultsPreserved += matchResList.length;
          }
        }
      }
    }
  }

  // Count registrations marked archived
  report.successfullyMigrated.registrationsArchived = (db.registrations || []).filter((r) => r.archived).length;

  // Count orphan cancelled registrations (e.g. trn_up_squad_free)
  report.unresolvedRecords.orphanCancelledRegistrations = (db.registrations || []).filter(
    (r) => r.status === 'Cancelled' && !(db.tournaments || []).some((t) => t.id === r.tournamentId)
  ).length;

  return report;
}
