import type {
  AdminMatch,
  Announcement,
  BooyahDatabase,
  BracketMatch,
  Dispute,
  MatchHistoryEntry,
  MatchResult,
  NotificationItem,
  Registration,
  SponsorMatch,
  SupportTicket,
  Team,
  Tournament,
  TrashRecord,
  TrashRecordType,
  User,
} from './types.ts';
import { addAuditLog, generateId, promoteWaitlistIfSpace, recordTombstone, removeTombstone } from './db.ts';

export const PROTECTED_FINANCIAL_AND_SECURITY_TYPES = new Set<string>([
  'payment',
  'payments',
  'utr_index',
  'wallet',
  'wallets',
  'wallet_transaction',
  'wallet_transactions',
  'withdrawal',
  'withdrawal_request',
  'withdrawal_requests',
  'refund',
  'refund_request',
  'refund_requests',
  'admin_funding',
  'admin_fundings',
  'audit_log',
  'audit_logs',
  'security_incident',
  'security_incidents',
  'fraud_alert',
  'wallet_fraud_alerts',
  'financial_dispute',
  'financial_disputes',
  'player_account',
  'user',
  'users',
  'admin_account',
  'admin_accounts',
]);

export function buildDeterministicResultId(matchId: string, registrationId: string): string {
  return `res_${matchId}_${registrationId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function isNotDeleted<T extends { isDeleted?: boolean }>(item: T | null | undefined): boolean {
  return Boolean(item) && item!.isDeleted !== true;
}

export interface DedupeAuditReport {
  duplicateRegistrationsQuarantined: number;
  duplicateResultsQuarantined: number;
  quarantinedIds: string[];
}

export function dedupeDatabaseRecordsToTrash(
  db: BooyahDatabase,
  actor = 'system_audit_cleanup'
): DedupeAuditReport {
  if (!Array.isArray(db.admin_trash)) {
    db.admin_trash = [];
  }
  const nowIso = new Date().toISOString();
  const report: DedupeAuditReport = {
    duplicateRegistrationsQuarantined: 0,
    duplicateResultsQuarantined: 0,
    quarantinedIds: [],
  };

  // 1. Deduplicate registrations:
  // For Cancelled/Rejected rows, group by (tournamentId, userId, lowerTeamName, status).
  // For Active rows (Confirmed/Pending/Waitlisted), group by (tournamentId, userId).
  const keptRegistrations: Registration[] = [];
  const regByKey = new Map<string, Registration>();
  const statusRank: Record<string, number> = {
    Confirmed: 5,
    'Pending Verification': 4,
    'Pending Payment': 3,
    Waitlisted: 2,
    Rejected: 1,
    Cancelled: 0,
  };

  const sortedRegs = [...(db.registrations || [])].sort((a, b) => {
    const rankDiff = (statusRank[b.status] ?? 0) - (statusRank[a.status] ?? 0);
    if (rankDiff !== 0) return rankDiff;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });

  const alreadyTrashedOriginalIds = new Set(
    db.admin_trash.map((t) => `${t.recordType}:${t.originalId}`)
  );

  for (const reg of sortedRegs) {
    if (reg.isDeleted) {
      keptRegistrations.push(reg);
      continue;
    }
    const isTerminal = reg.status === 'Cancelled' || reg.status === 'Rejected';
    const key = isTerminal
      ? `term|${reg.tournamentId}|${reg.userId}|${(reg.teamName || '').trim().toLowerCase()}|${reg.status}`
      : `active|${reg.tournamentId}|${reg.userId}`;

    if (!regByKey.has(key)) {
      regByKey.set(key, reg);
      keptRegistrations.push(reg);
    } else {
      const trashId = `trash_dup_${reg.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      if (!alreadyTrashedOriginalIds.has(`registration:${reg.id}`)) {
        const tour = (db.tournaments || []).find((t) => t.id === reg.tournamentId);
        db.admin_trash.unshift({
          id: trashId,
          recordType: 'registration',
          originalCollection: 'registrations',
          originalId: reg.id,
          recordName: `${reg.teamName} (${reg.registrationCode || reg.id}) [Duplicate]`,
          tournamentId: reg.tournamentId,
          tournamentName: tour?.title || reg.tournamentId,
          matchId: null,
          matchTitle: null,
          playerOrTeamName: reg.teamName,
          userId: reg.userId,
          statusBeforeDelete: reg.status,
          snapshot: { ...reg, isDeleted: true },
          deletedBy: actor,
          deletedByUid: 'system',
          deletedAt: nowIso,
          reason: 'Auto-quarantined duplicate registration record during Admin database cleanup audit',
        });
        alreadyTrashedOriginalIds.add(`registration:${reg.id}`);
      }
      report.duplicateRegistrationsQuarantined += 1;
      report.quarantinedIds.push(reg.id);
    }
  }

  if (report.duplicateRegistrationsQuarantined > 0) {
    db.registrations = keptRegistrations;
  }

  // 2. Deduplicate match results: one unique non-deleted result per (matchId, registrationId or userId)
  const keptResults: MatchResult[] = [];
  const resByKey = new Map<string, MatchResult>();
  const resPriority: Record<string, number> = {
    Verified: 3,
    Pending: 2,
    Rejected: 1,
  };
  const sortedResults = [...(db.results || [])].sort((a, b) => {
    const pDiff = (resPriority[b.status] ?? 0) - (resPriority[a.status] ?? 0);
    if (pDiff !== 0) return pDiff;
    return new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime();
  });

  for (const resItem of sortedResults) {
    if (resItem.isDeleted) {
      keptResults.push(resItem);
      continue;
    }
    const key = `${resItem.matchId}|${resItem.registrationId || resItem.userId}`;
    if (!resByKey.has(key)) {
      resByKey.set(key, resItem);
      keptResults.push(resItem);
    } else {
      const trashId = `trash_dup_${resItem.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      if (!alreadyTrashedOriginalIds.has(`match_result:${resItem.id}`)) {
        const tour = (db.tournaments || []).find((t) => t.id === resItem.tournamentId);
        const m = (db.tournament_matches || []).find((mt) => mt.id === resItem.matchId);
        db.admin_trash.unshift({
          id: trashId,
          recordType: 'match_result',
          originalCollection: 'results',
          originalId: resItem.id,
          recordName: `${resItem.teamName} · #${resItem.placement} (${resItem.kills} kills) [Duplicate]`,
          tournamentId: resItem.tournamentId,
          tournamentName: tour?.title || resItem.tournamentId,
          matchId: resItem.matchId,
          matchTitle: m?.title || resItem.matchId,
          playerOrTeamName: resItem.teamName,
          userId: resItem.userId,
          statusBeforeDelete: resItem.status,
          snapshot: { ...resItem, isDeleted: true },
          deletedBy: actor,
          deletedByUid: 'system',
          deletedAt: nowIso,
          reason: 'Auto-quarantined duplicate match result record during Admin cleanup audit',
        });
        alreadyTrashedOriginalIds.add(`match_result:${resItem.id}`);
      }
      report.duplicateResultsQuarantined += 1;
      report.quarantinedIds.push(resItem.id);
    }
  }

  if (report.duplicateResultsQuarantined > 0) {
    db.results = keptResults;
  }

  return report;
}

export function moveRecordToTrash(
  db: BooyahDatabase,
  actorUser: User,
  actorEmail: string,
  params: {
    recordType: TrashRecordType;
    originalId: string;
    reason?: string;
  }
): { ok: true; trashRecord: TrashRecord } | { ok: false; status: number; error: string } {
  const { recordType, originalId, reason } = params;
  if (PROTECTED_FINANCIAL_AND_SECURITY_TYPES.has(recordType)) {
    return {
      ok: false,
      status: 403,
      error: 'Financial payment/wallet ledgers, security logs, and player accounts are protected and cannot be deleted.',
    };
  }
  if (!Array.isArray(db.admin_trash)) {
    db.admin_trash = [];
  }
  const nowIso = new Date().toISOString();
  const cleanReason = reason?.trim() ? reason.trim().slice(0, 300) : 'Moved to Trash by Admin';
  const trashId = generateId('trash');

  const markDeletedMeta = <T extends Record<string, unknown>>(item: T): T => {
    (item as Record<string, unknown>).isDeleted = true;
    (item as Record<string, unknown>).deletedAt = nowIso;
    (item as Record<string, unknown>).deletedBy = actorEmail;
    (item as Record<string, unknown>).trashId = trashId;
    return item;
  };

  let trashRecord: TrashRecord | null = null;

  switch (recordType) {
    case 'tournament': {
      const target = (db.tournaments || []).find((t) => t.id === originalId && !t.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Tournament not found.' };

      const LIVE_MATCH_STATUSES = new Set<string>([
        'Live',
        'Running',
        'In Progress',
        'Room Open',
        'Result Pending',
        'Verifying',
      ]);
      const tourMatches = (db.tournament_matches || []).filter(
        (m) => m.tournamentId === target.id && !m.isDeleted
      );
      const hasActiveMatch = tourMatches.some(
        (m) =>
          LIVE_MATCH_STATUSES.has(m.status) ||
          (m.status === 'Room Details Published' &&
            target.status !== 'Completed' &&
            target.status !== 'Cancelled')
      );
      const hasSettledWinning =
        tourMatches.some(
          (m) =>
            Boolean(
              m.winnerAnnouncement &&
                m.winnerAnnouncement.winningAmount > 0 &&
                m.winnerAnnouncement.winningCreditStatus !== 'Disputed'
            )
        ) ||
        (db.match_winning_allocations || []).some(
          (a) => a.tournamentId === target.id && a.creditStatus !== 'Disputed'
        );

      if (target.status === 'Live' || hasActiveMatch) {
        return {
          ok: false,
          status: 409,
          error: 'Cannot delete a Live or active tournament while matches are running. Complete or cancel matches first.',
        };
      }
      if (hasSettledWinning && target.status !== 'Cancelled') {
        return {
          ok: false,
          status: 409,
          error: 'Cannot delete a tournament with settled winning payouts. Reverse payouts or mark Cancelled first.',
        };
      }

      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      snapshot._trashedMatches = JSON.parse(JSON.stringify(tourMatches));
      db.tournaments = (db.tournaments || []).filter((t) => t.id !== target.id);
      db.tournament_matches = (db.tournament_matches || []).filter((m) => m.tournamentId !== target.id);
      recordTombstone(target.id, 'tournament', actorUser?.ign || actorEmail);
      trashRecord = {
        id: trashId,
        recordType: 'tournament',
        originalCollection: 'tournaments',
        originalId: target.id,
        recordName: target.title,
        tournamentId: target.id,
        tournamentName: target.title,
        matchId: null,
        matchTitle: null,
        playerOrTeamName: null,
        userId: null,
        statusBeforeDelete: target.status,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'match': {
      const target = (db.tournament_matches || []).find((m) => m.id === originalId && !m.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Match not found.' };
      const parentTour = (db.tournaments || []).find((t) => t.id === target.tournamentId);
      const ACTIVE_LIVE_STATUSES = new Set<string>([
        'Live',
        'Running',
        'In Progress',
        'Room Open',
        'Result Pending',
        'Verifying',
      ]);
      const isRoomLiveInOpenTour =
        target.status === 'Room Details Published' &&
        parentTour?.status !== 'Completed' &&
        parentTour?.status !== 'Cancelled';
      if (ACTIVE_LIVE_STATUSES.has(target.status) || isRoomLiveInOpenTour || parentTour?.status === 'Live') {
        return {
          ok: false,
          status: 409,
          error: 'Live or active matches cannot be deleted before completion or cancellation.',
        };
      }
      const hasActiveWinnerCredit =
        Boolean(
          target.winnerAnnouncement &&
            target.winnerAnnouncement.winningAmount > 0 &&
            target.winnerAnnouncement.winningCreditStatus !== 'Disputed'
        ) ||
        (db.match_winning_allocations || []).some(
          (a) => a.matchId === target.id && a.creditStatus !== 'Disputed'
        );
      if (hasActiveWinnerCredit) {
        return {
          ok: false,
          status: 409,
          error: 'Cannot delete a match with active verified winner payouts. Reverse the winning credit first.',
        };
      }
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.tournament_matches = (db.tournament_matches || []).filter((m) => m.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'match',
        originalCollection: 'tournament_matches',
        originalId: target.id,
        recordName: `${target.title} (${target.matchCode || `Match #${target.matchNumber}`})`,
        tournamentId: target.tournamentId,
        tournamentName: parentTour?.title || target.tournamentId,
        matchId: target.id,
        matchTitle: target.title,
        playerOrTeamName: null,
        userId: null,
        statusBeforeDelete: target.status,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'registration': {
      const target = (db.registrations || []).find((r) => r.id === originalId && !r.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Registration not found.' };
      const parentTour = (db.tournaments || []).find((t) => t.id === target.tournamentId);
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      const prevStatus = target.status;
      db.registrations = (db.registrations || []).filter((r) => r.id !== target.id);
      if (prevStatus === 'Confirmed' || prevStatus === 'Pending Verification' || prevStatus === 'Pending Payment') {
        promoteWaitlistIfSpace(db, target.tournamentId);
      }
      trashRecord = {
        id: trashId,
        recordType: 'registration',
        originalCollection: 'registrations',
        originalId: target.id,
        recordName: `${target.teamName} (${target.registrationCode || target.id})`,
        tournamentId: target.tournamentId,
        tournamentName: parentTour?.title || target.tournamentId,
        matchId: null,
        matchTitle: null,
        playerOrTeamName: `${target.teamName} · ${target.captainName || target.roster?.[0]?.ign || ''}`.trim(),
        userId: target.userId,
        statusBeforeDelete: prevStatus,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'match_result': {
      const target = (db.results || []).find((r) => r.id === originalId && !r.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Match result record not found.' };
      const parentTour = (db.tournaments || []).find((t) => t.id === target.tournamentId);
      const parentMatch = (db.tournament_matches || []).find((m) => m.id === target.matchId);
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      const prevStatus = target.status;
      // Roll back player stats if removing a verified result from active pool
      if (prevStatus === 'Verified') {
        const player = (db.users || []).find((u) => u.id === target.userId);
        if (player) {
          player.stats.matchesPlayed = Math.max(0, player.stats.matchesPlayed - 1);
          if (target.placement === 1) player.stats.wins = Math.max(0, player.stats.wins - 1);
          player.stats.kills = Math.max(0, player.stats.kills - target.kills);
          player.stats.totalPoints = Math.max(0, player.stats.totalPoints - target.totalPoints);
        }
      }
      db.results = (db.results || []).filter((r) => r.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'match_result',
        originalCollection: 'results',
        originalId: target.id,
        recordName: `${target.teamName} — Rank #${target.placement}, ${target.kills} Kills (${prevStatus})`,
        tournamentId: target.tournamentId,
        tournamentName: parentTour?.title || target.tournamentId,
        matchId: target.matchId,
        matchTitle: parentMatch?.title || target.matchId,
        playerOrTeamName: `${target.teamName} (${target.ign})`,
        userId: target.userId,
        statusBeforeDelete: prevStatus,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'team': {
      const target = (db.teams || []).find((tm) => tm.id === originalId && !tm.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Team not found.' };
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.teams = (db.teams || []).filter((tm) => tm.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'team',
        originalCollection: 'teams',
        originalId: target.id,
        recordName: `[${target.tag}] ${target.name}`,
        tournamentId: null,
        tournamentName: null,
        matchId: null,
        matchTitle: null,
        playerOrTeamName: target.name,
        userId: target.captainId,
        statusBeforeDelete: target.mode,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'sponsor_match': {
      const target = (db.sponsor_matches || []).find((s) => s.id === originalId && !s.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Sponsor match not found.' };
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.sponsor_matches = (db.sponsor_matches || []).filter((s) => s.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'sponsor_match',
        originalCollection: 'sponsor_matches',
        originalId: target.id,
        recordName: target.title,
        tournamentId: target.attachedTournamentId || null,
        tournamentName: target.attachedTournamentTitle || null,
        matchId: null,
        matchTitle: null,
        playerOrTeamName: target.sponsorName,
        userId: null,
        statusBeforeDelete: target.published ? 'Published' : 'Hidden',
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'announcement': {
      const target = (db.announcements || []).find((a) => a.id === originalId && !a.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Announcement not found.' };
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.announcements = (db.announcements || []).filter((a) => a.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'announcement',
        originalCollection: 'announcements',
        originalId: target.id,
        recordName: target.title,
        tournamentId: null,
        tournamentName: null,
        matchId: null,
        matchTitle: null,
        playerOrTeamName: target.category,
        userId: null,
        statusBeforeDelete: target.pinned ? 'Pinned' : 'Published',
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'notification': {
      const target = (db.notifications || []).find((n) => n.id === originalId && !n.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Notification not found.' };
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.notifications = (db.notifications || []).filter((n) => n.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'notification',
        originalCollection: 'notifications',
        originalId: target.id,
        recordName: target.title,
        tournamentId: null,
        tournamentName: null,
        matchId: null,
        matchTitle: null,
        playerOrTeamName: target.userId,
        userId: target.userId,
        statusBeforeDelete: target.type,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'bracket_match': {
      const target = (db.bracket_matches || []).find((b) => b.id === originalId && !b.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Bracket match not found.' };
      const parentTour = (db.tournaments || []).find((t) => t.id === target.tournamentId);
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.bracket_matches = (db.bracket_matches || []).filter((b) => b.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'bracket_match',
        originalCollection: 'bracket_matches',
        originalId: target.id,
        recordName: `${target.label}: ${target.teamAName} vs ${target.teamBName}`,
        tournamentId: target.tournamentId,
        tournamentName: parentTour?.title || target.tournamentId,
        matchId: target.id,
        matchTitle: target.label,
        playerOrTeamName: `${target.teamAName} vs ${target.teamBName}`,
        userId: null,
        statusBeforeDelete: target.status,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'support_ticket': {
      const target = (db.support_tickets || []).find((t) => t.id === originalId && !t.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Support ticket not found.' };
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.support_tickets = (db.support_tickets || []).filter((t) => t.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'support_ticket',
        originalCollection: 'support_tickets',
        originalId: target.id,
        recordName: target.subject,
        tournamentId: null,
        tournamentName: null,
        matchId: null,
        matchTitle: null,
        playerOrTeamName: target.userIgn,
        userId: target.userId,
        statusBeforeDelete: target.status,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    case 'dispute': {
      const target = (db.disputes || []).find((d) => d.id === originalId && !d.isDeleted);
      if (!target) return { ok: false, status: 404, error: 'Dispute record not found.' };
      const parentTour = (db.tournaments || []).find((t) => t.id === target.tournamentId);
      const snapshot = JSON.parse(JSON.stringify(target)) as Record<string, unknown>;
      db.disputes = (db.disputes || []).filter((d) => d.id !== target.id);
      trashRecord = {
        id: trashId,
        recordType: 'dispute',
        originalCollection: 'disputes',
        originalId: target.id,
        recordName: `${target.type} — ${target.reportedByIgn}`,
        tournamentId: target.tournamentId,
        tournamentName: parentTour?.title || target.tournamentId,
        matchId: target.matchId,
        matchTitle: null,
        playerOrTeamName: target.reportedPlayerIgn || target.reportedByIgn,
        userId: target.reportedByUserId,
        statusBeforeDelete: target.status,
        snapshot,
        deletedBy: actorEmail,
        deletedByUid: actorUser.id,
        deletedAt: nowIso,
        reason: cleanReason,
      };
      break;
    }

    default:
      return { ok: false, status: 400, error: `Unsupported record type for Trash: ${recordType}` };
  }

  db.admin_trash.unshift(trashRecord);
  addAuditLog(
    db,
    actorUser,
    'MOVE_TO_TRASH',
    recordType,
    originalId,
    `Moved ${recordType} "${trashRecord.recordName}" to Trash (${cleanReason})`,
    { oldValue: trashRecord.statusBeforeDelete || 'Active', newValue: 'In Trash' }
  );

  return { ok: true, trashRecord };
}

export function restoreRecordFromTrash(
  db: BooyahDatabase,
  actorUser: User,
  actorEmail: string,
  trashId: string
): { ok: true; trashRecord: TrashRecord; restoredId: string } | { ok: false; status: number; error: string } {
  if (!Array.isArray(db.admin_trash)) {
    return { ok: false, status: 404, error: 'Trash record not found.' };
  }
  const idx = db.admin_trash.findIndex((t) => t.id === trashId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Trash record not found.' };
  }
  const item = db.admin_trash[idx];
  const nowIso = new Date().toISOString();

  const clearDeletedMeta = <T extends Record<string, unknown>>(obj: T): T => {
    delete (obj as Record<string, unknown>).isDeleted;
    delete (obj as Record<string, unknown>).deletedAt;
    delete (obj as Record<string, unknown>).deletedBy;
    delete (obj as Record<string, unknown>).trashId;
    return obj;
  };

  const restoreToCollection = <T extends { id: string }>(arr: T[] | undefined, fallbackObj: T): T[] => {
    const list = Array.isArray(arr) ? arr : [];
    const existing = list.find((el) => el.id === item.originalId);
    if (existing) {
      clearDeletedMeta(existing as unknown as Record<string, unknown>);
      return list;
    }
    const cloned = clearDeletedMeta(JSON.parse(JSON.stringify(fallbackObj)) as Record<string, unknown>);
    return [cloned as unknown as T, ...list];
  };

  switch (item.recordType) {
    case 'tournament': {
      removeTombstone(item.originalId);
      const tourCopy = JSON.parse(JSON.stringify(item.snapshot)) as Record<string, unknown>;
      const childMatches = Array.isArray(tourCopy._trashedMatches)
        ? (tourCopy._trashedMatches as AdminMatch[])
        : [];
      delete tourCopy._trashedMatches;
      db.tournaments = restoreToCollection(db.tournaments, tourCopy as unknown as Tournament);
      for (const cm of childMatches) {
        if (cm && cm.id && !db.tournament_matches.some((m) => m.id === cm.id)) {
          const cleanMatch = clearDeletedMeta(JSON.parse(JSON.stringify(cm)) as Record<string, unknown>);
          db.tournament_matches.push(cleanMatch as unknown as AdminMatch);
        }
      }
      break;
    }
    case 'match':
      db.tournament_matches = restoreToCollection(db.tournament_matches, item.snapshot as unknown as AdminMatch);
      break;
    case 'registration': {
      db.registrations = restoreToCollection(db.registrations, item.snapshot as unknown as Registration);
      const restoredReg = db.registrations.find((r) => r.id === item.originalId);
      if (restoredReg && item.snapshot.slotNumber && restoredReg.status === 'Confirmed') {
        const slotTaken = db.registrations.some(
          (r) =>
            r.id !== restoredReg.id &&
            !r.isDeleted &&
            r.tournamentId === restoredReg.tournamentId &&
            r.status === 'Confirmed' &&
            r.slotNumber === item.snapshot.slotNumber
        );
        restoredReg.slotNumber = slotTaken ? null : Number(item.snapshot.slotNumber);
      }
      break;
    }
    case 'match_result': {
      // Enforce one unique active result per match+registration before restoring
      const dupActive = (db.results || []).some(
        (r) =>
          !r.isDeleted &&
          r.id !== item.originalId &&
          r.matchId === item.matchId &&
          r.registrationId === (item.snapshot as Partial<MatchResult>).registrationId
      );
      if (dupActive) {
        return {
          ok: false,
          status: 409,
          error: 'Another active result already exists for this team in the same match. Delete or replace it before restoring.',
        };
      }
      db.results = restoreToCollection(db.results, item.snapshot as unknown as MatchResult);
      const restoredRes = db.results.find((r) => r.id === item.originalId);
      if (restoredRes && restoredRes.status === 'Verified') {
        const player = (db.users || []).find((u) => u.id === restoredRes.userId);
        if (player) {
          player.stats.matchesPlayed += 1;
          if (restoredRes.placement === 1) player.stats.wins += 1;
          player.stats.kills += restoredRes.kills;
          player.stats.totalPoints += restoredRes.totalPoints;
        }
      }
      break;
    }
    case 'team':
      db.teams = restoreToCollection(db.teams, item.snapshot as unknown as Team);
      break;
    case 'sponsor_match':
      db.sponsor_matches = restoreToCollection(db.sponsor_matches, item.snapshot as unknown as SponsorMatch);
      break;
    case 'announcement':
      db.announcements = restoreToCollection(db.announcements, item.snapshot as unknown as Announcement);
      break;
    case 'notification':
      db.notifications = restoreToCollection(db.notifications, item.snapshot as unknown as NotificationItem);
      break;
    case 'bracket_match':
      db.bracket_matches = restoreToCollection(db.bracket_matches, item.snapshot as unknown as BracketMatch);
      break;
    case 'support_ticket':
      db.support_tickets = restoreToCollection(db.support_tickets, item.snapshot as unknown as SupportTicket);
      break;
    case 'dispute':
      db.disputes = restoreToCollection(db.disputes, item.snapshot as unknown as Dispute);
      break;
    case 'match_history':
      db.match_history = restoreToCollection(db.match_history, item.snapshot as unknown as MatchHistoryEntry);
      break;
  }

  db.admin_trash.splice(idx, 1);
  addAuditLog(
    db,
    actorUser,
    'RESTORE_FROM_TRASH',
    item.recordType,
    item.originalId,
    `Restored ${item.recordType} "${item.recordName}" from Trash (${nowIso})`,
    { oldValue: 'In Trash', newValue: item.statusBeforeDelete || 'Restored' }
  );

  return { ok: true, trashRecord: { ...item, restoredAt: nowIso, restoredBy: actorEmail }, restoredId: item.originalId };
}

export function permanentlyDeleteTrashRecord(
  db: BooyahDatabase,
  actorUser: User,
  actorEmail: string,
  trashId: string,
  confirmation: { confirmPermanent?: boolean; confirmPhrase?: string }
): { ok: true; deletedOriginalId: string; recordType: TrashRecordType } | { ok: false; status: number; error: string } {
  if (!confirmation.confirmPermanent || String(confirmation.confirmPhrase || '').trim().toUpperCase() !== 'PERMANENTLY DELETE') {
    return {
      ok: false,
      status: 400,
      error: 'Step 2 confirmation required: Check confirmation and type "PERMANENTLY DELETE" to permanently erase this record.',
    };
  }
  if (!Array.isArray(db.admin_trash)) {
    return { ok: false, status: 404, error: 'Trash record not found.' };
  }
  const idx = db.admin_trash.findIndex((t) => t.id === trashId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Trash record not found.' };
  }
  const item = db.admin_trash[idx];

  switch (item.recordType) {
    case 'tournament':
      db.tournaments = (db.tournaments || []).filter((t) => t.id !== item.originalId);
      db.tournament_matches = (db.tournament_matches || []).filter((m) => m.tournamentId !== item.originalId);
      break;
    case 'match':
      db.tournament_matches = (db.tournament_matches || []).filter((m) => m.id !== item.originalId);
      break;
    case 'registration':
      db.registrations = (db.registrations || []).filter((r) => r.id !== item.originalId);
      break;
    case 'match_result':
      db.results = (db.results || []).filter((r) => r.id !== item.originalId);
      break;
    case 'team':
      db.teams = (db.teams || []).filter((t) => t.id !== item.originalId);
      break;
    case 'sponsor_match':
      db.sponsor_matches = (db.sponsor_matches || []).filter((s) => s.id !== item.originalId);
      break;
    case 'announcement':
      db.announcements = (db.announcements || []).filter((a) => a.id !== item.originalId);
      break;
    case 'notification':
      db.notifications = (db.notifications || []).filter((n) => n.id !== item.originalId);
      break;
    case 'bracket_match':
      db.bracket_matches = (db.bracket_matches || []).filter((b) => b.id !== item.originalId);
      break;
    case 'support_ticket':
      db.support_tickets = (db.support_tickets || []).filter((t) => t.id !== item.originalId);
      break;
    case 'dispute':
      db.disputes = (db.disputes || []).filter((d) => d.id !== item.originalId);
      break;
    case 'match_history':
      db.match_history = (db.match_history || []).filter((h) => h.id !== item.originalId);
      break;
  }

  db.admin_trash.splice(idx, 1);
  recordTombstone(item.originalId, item.recordType, actorEmail);
  addAuditLog(
    db,
    actorUser,
    'PERMANENT_DELETE_RECORD',
    item.recordType,
    item.originalId,
    `Permanently deleted ${item.recordType} "${item.recordName}" from Trash`,
    { oldValue: 'In Trash', newValue: 'Permanently Deleted' }
  );

  return { ok: true, deletedOriginalId: item.originalId, recordType: item.recordType };
}
