import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Crosshair,
  Eye,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { adminApiFetch, formatINR } from '../../lib/api';
import {
  H2H_FORMAT_LIST,
  deriveTournamentCompetingSides,
  inferH2HFormatForTournament,
  resolveTournamentWinnerPrize,
} from '../../lib/headToHeadEngine';
import type {
  AdminMatch,
  DeclaredWinnerPlacement,
  H2HFormat,
  MatchResult,
  Registration,
  Tournament,
} from '../../types';

export interface MatchCompletionModalProps {
  isOpen: boolean;
  tournament: Tournament | null;
  match?: AdminMatch | null;
  allMatches: AdminMatch[];
  registrations: Registration[];
  existingResults: MatchResult[];
  onClose: () => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

type PublishResultMode = 'KILL' | 'BOOYAH' | 'DIRECT';

interface SlotKillDraft {
  kills: string;
  placement: string;
}

const ORDINAL_LABELS = [
  '1st Position Winner',
  '2nd Position',
  '3rd Position',
  '4th Position',
  '5th Position',
  '6th Position',
  '7th Position',
  '8th Position',
  '9th Position',
  '10th Position',
  '11th Position',
  '12th Position',
];

function getPlacementPrizeAmount(tournament: Tournament, rank: number): number {
  if (rank === 1) return Number(tournament.prizeDistribution?.first || tournament.firstPrize || 0);
  if (rank === 2) return Number(tournament.prizeDistribution?.second || tournament.secondPrize || 0);
  if (rank === 3) return Number(tournament.prizeDistribution?.third || 0);
  if (rank >= 4) {
    return Number(tournament.prizeDistribution?.extra?.[rank - 4]?.amount || 0);
  }
  return 0;
}

function getRegistrationUidDisplay(reg: Registration): string {
  return reg.captainUid || reg.roster?.[0]?.ffUid || '—';
}

function getRegistrationPlayerDisplay(reg: Registration): string {
  return reg.captainName || reg.roster?.[0]?.ign || reg.teamName;
}

function getRegistrationEntryBadge(reg: Registration, tournament: Tournament): {
  label: string;
  tone: 'emerald' | 'amber' | 'slate' | 'red';
} {
  if (tournament.entryType === 'Free' || reg.paymentStatus === 'Free') {
    return { label: `${reg.status} · Free Entry`, tone: 'emerald' };
  }
  if (reg.paymentStatus === 'Verified') {
    return {
      label: `${reg.status} · Paid ${formatINR(reg.entryFee || tournament.entryFee || 0)}`,
      tone: 'emerald',
    };
  }
  if (reg.paymentStatus === 'Rejected' || reg.paymentStatus === 'Refunded') {
    return { label: `${reg.status} · ${reg.paymentStatus}`, tone: 'red' };
  }
  return {
    label: `${reg.status} · Payment ${reg.paymentStatus || 'Pending'}`,
    tone: 'amber',
  };
}

export function MatchCompletionModal({
  isOpen,
  tournament,
  match,
  allMatches,
  registrations,
  existingResults,
  onClose,
  onNotify,
  onError,
}: MatchCompletionModalProps) {
  const [modeOverride, setModeOverride] = useState<PublishResultMode | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [search, setSearch] = useState('');
  const [expandedRosterIds, setExpandedRosterIds] = useState<Record<string, boolean>>({});

  // Kill-Based state
  const [killDrafts, setKillDrafts] = useState<Record<string, SlotKillDraft>>({});

  // Winning-Based state (direct map: rank -> regId)
  const [rankToRegId, setRankToRegId] = useState<Record<number, string>>({});
  const [maxSelectableRank, setMaxSelectableRank] = useState<number>(6);
  const [mvpRegId, setMvpRegId] = useState('');
  const [notes, setNotes] = useState('');
  const [broadcast, setBroadcast] = useState(true);
  const [confirmRepublish, setConfirmRepublish] = useState(false);

  // Direct H2H state
  const [h2hFormat, setH2hFormat] = useState<H2HFormat>('1v1');
  const [selectedPairIndex, setSelectedPairIndex] = useState(0);
  const [selectedDirectSide, setSelectedDirectSide] = useState<'A' | 'B' | null>(null);
  const [directNoPayout, setDirectNoPayout] = useState(false);

  // Preview confirmation step + submission state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const tourMatches = useMemo(
    () =>
      tournament
        ? allMatches
            .filter((m) => m.tournamentId === tournament.id)
            .sort((a, b) => a.matchNumber - b.matchNumber)
        : [],
    [allMatches, tournament]
  );

  const selectedMatchObj = useMemo(
    () => tourMatches.find((m) => m.id === selectedMatchId) || match || tourMatches[0] || null,
    [tourMatches, selectedMatchId, match]
  );

  const activeRegs = useMemo(() => {
    if (!tournament) return [];
    return registrations
      .filter((r) => r.tournamentId === tournament.id && r.status !== 'Cancelled')
      .sort((a, b) => {
        const aConfirmed = a.status === 'Confirmed' ? 0 : 1;
        const bConfirmed = b.status === 'Confirmed' ? 0 : 1;
        if (aConfirmed !== bConfirmed) return aConfirmed - bConfirmed;
        return (a.slotNumber ?? 999) - (b.slotNumber ?? 999);
      });
  }, [registrations, tournament]);

  const defaultMode: PublishResultMode = useMemo(() => {
    if (!tournament) return 'BOOYAH';
    if (tournament.winningType === 'KILL_BASED') return 'KILL';
    const isH2HMatch =
      match?.matchCategory === 'HEAD_TO_HEAD' ||
      tourMatches.some((m) => m.matchCategory === 'HEAD_TO_HEAD');
    if (isH2HMatch || activeRegs.length === 2) return 'DIRECT';
    return 'BOOYAH';
  }, [tournament, match, tourMatches, activeRegs.length]);

  const effectiveMode: PublishResultMode = modeOverride || defaultMode;

  useEffect(() => {
    if (!isOpen || !tournament) return;
    setModeOverride(null);
    setSearch('');
    setExpandedRosterIds({});
    setPreviewOpen(false);
    const initialMatchId = match?.id || tourMatches[0]?.id || '';
    setSelectedMatchId(initialMatchId);

    // Pre-fill kill drafts
    const nextKills: Record<string, SlotKillDraft> = {};
    const matchRes = existingResults.filter(
      (r) => r.tournamentId === tournament.id && (!initialMatchId || r.matchId === initialMatchId)
    );
    activeRegs.forEach((reg, idx) => {
      const found = matchRes.find((mr) => mr.registrationId === reg.id);
      nextKills[reg.id] = {
        kills: found ? String(found.kills) : '0',
        placement: found ? String(found.placement) : String(idx + 1),
      };
    });
    setKillDrafts(nextKills);

    // Pre-fill winning-based placements
    const extraCount = tournament.prizeDistribution?.extra?.length || 0;
    const initialRankLimit = Math.max(6, 3 + extraCount);
    setMaxSelectableRank(Math.min(12, initialRankLimit));
    const dw = tournament.declaredWinners;
    const nextRankMap: Record<number, string> = {};
    for (let r = 1; r <= initialRankLimit; r++) {
      const fp = dw?.placements?.find((p) => p.rank === r);
      if (fp?.registrationId) {
        nextRankMap[r] = fp.registrationId;
        continue;
      }
      const targetName =
        r === 1 ? dw?.firstTeam : r === 2 ? dw?.secondTeam : r === 3 ? dw?.thirdTeam : fp?.teamName;
      if (targetName) {
        const matched = activeRegs.find((reg) => reg.teamName === targetName);
        if (matched) nextRankMap[r] = matched.id;
      }
    }
    setRankToRegId(nextRankMap);
    setMvpRegId(dw?.mvpRegistrationId || '');
    setNotes(dw?.notes || '');
    setConfirmRepublish(false);

    // Direct H2H pre-setup
    setH2hFormat(inferH2HFormatForTournament(tournament, activeRegs));
    setSelectedPairIndex(0);
    setSelectedDirectSide(null);
    const resolvedH2HPrize =
      resolveTournamentWinnerPrize(tournament) || getPlacementPrizeAmount(tournament, 1);
    setDirectNoPayout(resolvedH2HPrize <= 0);
  }, [isOpen, tournament?.id, match?.id]);

  // Refresh kill drafts if match selection switches
  useEffect(() => {
    if (!isOpen || !tournament || !selectedMatchId) return;
    const matchRes = existingResults.filter(
      (r) => r.tournamentId === tournament.id && r.matchId === selectedMatchId
    );
    setKillDrafts((prev) => {
      const next = { ...prev };
      activeRegs.forEach((reg, idx) => {
        const found = matchRes.find((mr) => mr.registrationId === reg.id);
        if (found) {
          next[reg.id] = { kills: String(found.kills), placement: String(found.placement) };
        } else if (!next[reg.id]) {
          next[reg.id] = { kills: '0', placement: String(idx + 1) };
        }
      });
      return next;
    });
  }, [selectedMatchId, isOpen, tournament, activeRegs, existingResults]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        if (previewOpen) setPreviewOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, busy, previewOpen, onClose]);

  const directCompeting = useMemo(() => {
    if (!tournament) return null;
    return deriveTournamentCompetingSides({
      tournament,
      registrations,
      formatOverride: h2hFormat,
    });
  }, [tournament, registrations, h2hFormat]);

  const activePair = useMemo(() => {
    if (!directCompeting || !directCompeting.available || directCompeting.pairs.length === 0) {
      return null;
    }
    const safeIdx = Math.min(selectedPairIndex, directCompeting.pairs.length - 1);
    return directCompeting.pairs[Math.max(0, safeIdx)] || null;
  }, [directCompeting, selectedPairIndex]);

  const activePairSettledMatch = useMemo(() => {
    if (!tournament || !activePair) return null;
    return (
      tourMatches.find((m) => {
        if (m.matchCategory !== 'HEAD_TO_HEAD') return false;
        if (!m.winnerDeclared && m.resultPublicationStatus !== 'PUBLISHED') return false;
        const aReg = m.sideA?.registrationId;
        const bReg = m.sideB?.registrationId;
        if (aReg && bReg) {
          return [aReg, bReg].sort().join('__') === activePair.pairKey;
        }
        return false;
      }) || null
    );
  }, [tournament, activePair, tourMatches]);

  if (!isOpen || !tournament) return null;

  const isAlreadyPublished = Boolean(
    tournament.resultsPublished ||
      tournament.isArchived ||
      (tournament.declaredWinners && tournament.leaderboardPublished)
  );

  const filteredRegs = activeRegs.filter((r) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      String(r.slotNumber ?? '').includes(q) ||
      r.teamName.toLowerCase().includes(q) ||
      (r.captainName || '').toLowerCase().includes(q) ||
      (r.captainUid || '').toLowerCase().includes(q) ||
      (r.transactionRef || '').toLowerCase().includes(q) ||
      (r.roster || []).some(
        (p) => (p.ign || '').toLowerCase().includes(q) || (p.ffUid || '').toLowerCase().includes(q)
      )
    );
  });

  // Kill-Based live summary calculations
  const killSummary = (() => {
    let totalKills = 0;
    let totalKillPrize = 0;
    const rewardPerKill = Number(tournament.rewardPerKill || 0);
    const killPt = Number(tournament.killPointValue || 1);
    const rankedRows = activeRegs.map((reg, idx) => {
      const draft = killDrafts[reg.id] || { kills: '0', placement: String(idx + 1) };
      const kills = Math.max(0, Math.min(50, Math.floor(Number(draft.kills) || 0)));
      const placement = Math.max(1, Math.min(50, Math.floor(Number(draft.placement) || idx + 1)));
      const reward = rewardPerKill > 0 ? kills * rewardPerKill : 0;
      const points =
        (tournament.positionPoints?.[placement] || 0) + kills * killPt;
      totalKills += kills;
      totalKillPrize += reward;
      return { reg, kills, placement, reward, points };
    });
    rankedRows.sort((a, b) => b.kills - a.kills || a.placement - b.placement);
    return { totalKills, totalKillPrize, rewardPerKill, killPt, rankedRows };
  })();

  // Reverse map regId -> rank for Winning-Based per-row position dropdown
  const regIdToRank = new Map<string, number>();
  Object.entries(rankToRegId).forEach(([rankStr, regId]) => {
    const rNum = Number(rankStr);
    if (regId && rNum >= 1) regIdToRank.set(regId, rNum);
  });

  const handleAssignRowRank = (regId: string, nextRank: number | null) => {
    setRankToRegId((prev) => {
      const next: Record<number, string> = {};
      // Keep existing assignments except any pointing to this regId or the target nextRank
      Object.entries(prev).forEach(([rKey, existingRegId]) => {
        const rNum = Number(rKey);
        if (!existingRegId) return;
        if (existingRegId === regId) return;
        if (nextRank !== null && rNum === nextRank) return;
        next[rNum] = existingRegId;
      });
      if (nextRank !== null && nextRank >= 1) {
        next[nextRank] = regId;
      }
      return next;
    });
  };

  const handleAutoRankByKills = () => {
    const sorted = [...activeRegs].sort((a, b) => {
      const ka = Math.max(0, Math.floor(Number(killDrafts[a.id]?.kills) || 0));
      const kb = Math.max(0, Math.floor(Number(killDrafts[b.id]?.kills) || 0));
      if (kb !== ka) return kb - ka;
      return (a.slotNumber ?? 999) - (b.slotNumber ?? 999);
    });
    setKillDrafts((prev) => {
      const next = { ...prev };
      sorted.forEach((reg, idx) => {
        const curr = prev[reg.id] || { kills: '0', placement: String(idx + 1) };
        next[reg.id] = { ...curr, placement: String(idx + 1) };
      });
      return next;
    });
  };

  // Winning-Based computed placements & total prize
  const winningPlacements: DeclaredWinnerPlacement[] = useMemo(() => {
    const regMap = new Map(activeRegs.map((r) => [r.id, r]));
    const rows: DeclaredWinnerPlacement[] = [];
    for (let rank = 1; rank <= maxSelectableRank; rank++) {
      const regId = rankToRegId[rank];
      if (!regId) continue;
      const r = regMap.get(regId);
      if (!r) continue;
      const prize = getPlacementPrizeAmount(tournament, rank);
      const capUid = getRegistrationUidDisplay(r);
      const entry: DeclaredWinnerPlacement = {
        rank,
        label: ORDINAL_LABELS[rank - 1] || `#${rank} Position`,
        registrationId: r.id,
        teamName: r.teamName,
        slotNumber: r.slotNumber ?? null,
      };
      if (r.captainName) entry.captainName = r.captainName;
      if (capUid && capUid !== '—') entry.captainUid = capUid;
      if (prize > 0) entry.prizeAmount = prize;
      rows.push(entry);
    }
    return rows;
  }, [rankToRegId, maxSelectableRank, activeRegs, tournament]);

  const totalBooyahPrize = useMemo(
    () => winningPlacements.reduce((sum, p) => sum + Number(p.prizeAmount || 0), 0),
    [winningPlacements]
  );

  // Direct H2H resolved prize
  const resolvedH2HPrize =
    resolveTournamentWinnerPrize(tournament) || getPlacementPrizeAmount(tournament, 1);
  const effectiveH2HPayout = directNoPayout ? 0 : resolvedH2HPrize;

  const validateAndOpenPreview = () => {
    if (activeRegs.length === 0) {
      onError(new Error('No registered players or squads found in this tournament.'), 'No players found.');
      return;
    }
    if (effectiveMode === 'BOOYAH') {
      if (!rankToRegId[1]) {
        onError(
          new Error('Please assign 1st Position Winner beside a registered player or squad.'),
          '1st Position required.'
        );
        return;
      }
      if (isAlreadyPublished && !confirmRepublish) {
        onError(
          new Error(
            'Results are already published. Check "Confirm Republish" to update standings without duplicate wallet payouts.'
          ),
          'Already published.'
        );
        return;
      }
    } else if (effectiveMode === 'KILL') {
      if (isAlreadyPublished && !confirmRepublish) {
        onError(
          new Error(
            'This match is already archived/published. Confirm Republish before modifying kill standings.'
          ),
          'Already published.'
        );
        return;
      }
    } else if (effectiveMode === 'DIRECT') {
      if (!directCompeting?.available || !activePair) {
        onError(
          new Error(directCompeting?.reason || 'Both competing sides are required for Direct Winner selection.'),
          'Competing sides missing.'
        );
        return;
      }
      if (activePairSettledMatch) {
        onError(
          new Error('This Head-to-Head matchup already has a declared winner.'),
          'Duplicate blocked.'
        );
        return;
      }
      if (!selectedDirectSide) {
        onError(
          new Error('Please select Team A or Team B as the Winning Side first.'),
          'Select winner side.'
        );
        return;
      }
    }
    setPreviewOpen(true);
  };

  const handleConfirmPublish = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (effectiveMode === 'KILL') {
        let targetMatchId = selectedMatchId;
        if (!targetMatchId) {
          const created = await adminApiFetch<{ match: AdminMatch }>(
            `/api/admin/tournaments/${tournament.id}/matches`,
            {
              method: 'POST',
              body: JSON.stringify({
                title: `${tournament.title} — Final Match`,
                matchNumber: 1,
                map: tournament.map,
                matchType: tournament.gameMode || 'Battle Royale',
                scheduledAt: tournament.startTime,
                status: 'Completed',
              }),
            }
          );
          targetMatchId = created.match.id;
        }

        const entries = activeRegs.map((reg, idx) => {
          const draft = killDrafts[reg.id] || { kills: '0', placement: String(idx + 1) };
          return {
            registrationId: reg.id,
            kills: Math.max(0, Math.min(50, Math.floor(Number(draft.kills) || 0))),
            placement: Math.max(1, Math.min(50, Math.floor(Number(draft.placement) || idx + 1))),
          };
        });

        await adminApiFetch<{ match: AdminMatch; tournament: Tournament }>(
          `/api/admin/matches/${targetMatchId}/bulk-results`,
          {
            method: 'POST',
            body: JSON.stringify({
              entries,
              publishLeaderboard: true,
              markMatchCompleted: true,
              markTournamentCompleted: true,
            }),
          }
        );
        onNotify(
          `Published ${entries.length} kill records, archived match to History, and cleared active Room credentials for "${tournament.title}".`
        );
        onClose();
        return;
      }

      if (effectiveMode === 'BOOYAH') {
        const regById = new Map(activeRegs.map((r) => [r.id, r]));
        const firstReg = regById.get(rankToRegId[1] || '');
        if (!firstReg) {
          throw new Error('1st Position Winner registration not found.');
        }
        const secondReg = regById.get(rankToRegId[2] || '');
        const thirdReg = regById.get(rankToRegId[3] || '');
        const mvpReg = regById.get(mvpRegId);
        const mvpUidVal = mvpReg ? getRegistrationUidDisplay(mvpReg) : '';
        const targetMid = selectedMatchId || match?.id || '';

        const payload: Record<string, unknown> = {
          firstTeam: firstReg.teamName,
          placements: winningPlacements,
          scoringFormat: tournament.winningType || 'BOOYAH_BASED',
          publishLeaderboard: true,
          markCompleted: true,
          broadcastAnnouncement: broadcast,
        };
        if (secondReg?.teamName) payload.secondTeam = secondReg.teamName;
        if (thirdReg?.teamName) payload.thirdTeam = thirdReg.teamName;
        if (mvpReg) {
          payload.mvpIgn = mvpReg.captainName || mvpReg.teamName;
          payload.mvpRegistrationId = mvpReg.id;
          if (mvpUidVal && mvpUidVal !== '—') payload.mvpUid = mvpUidVal;
        }
        if (notes.trim()) payload.notes = notes.trim();
        if (targetMid) payload.matchId = targetMid;
        if (isAlreadyPublished && confirmRepublish) payload.confirmRepublish = true;

        await adminApiFetch<{ tournament: Tournament }>(
          `/api/admin/tournaments/${tournament.id}/declare-winners`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        onNotify(
          `Published winners, archived "${tournament.title}" to Match History Vault, and cleared Room ID & Password.`
        );
        onClose();
        return;
      }

      // DIRECT Head-to-Head mode
      if (!activePair || !selectedDirectSide) {
        throw new Error('Competing pair or winning side is not selected.');
      }
      const res = await adminApiFetch<{ match: AdminMatch }>(
        `/api/admin/tournaments/${encodeURIComponent(tournament.id)}/direct-h2h-winner`,
        {
          method: 'POST',
          body: JSON.stringify({
            winningSide: selectedDirectSide,
            regAId: activePair.regA.id,
            regBId: activePair.regB.id,
            h2hFormat,
            noPayout: directNoPayout || resolvedH2HPrize <= 0,
            matchId: selectedMatchObj?.matchCategory === 'HEAD_TO_HEAD' ? selectedMatchObj.id : undefined,
            notes: notes.trim() || undefined,
          }),
        }
      );
      const winName =
        selectedDirectSide === 'A' ? activePair.sideA.teamName : activePair.sideB.teamName;
      onNotify(
        `Winner Published: ${winName} (${res.match.matchCode || res.match.id}) archived to Match History.`
      );
      onClose();
    } catch (e) {
      onError(e, 'Failed to publish match winner & archive.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkCompletedRemindLater = async () => {
    setBusy(true);
    try {
      const targetMatchId = selectedMatchId || match?.id;
      if (targetMatchId) {
        await adminApiFetch<{ match: AdminMatch }>(
          `/api/admin/matches/${targetMatchId}/lifecycle`,
          {
            method: 'POST',
            body: JSON.stringify({ toStatus: 'Result Pending' }),
          }
        );
      }
      await adminApiFetch<{ tournament: Tournament }>(
        `/api/admin/tournaments/${tournament.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'Completed',
            leaderboardPublished: false,
          }),
        }
      );
      onNotify(`"${tournament.title}" marked Completed — reminder set to publish results.`);
      onClose();
    } catch (e) {
      onError(e, 'Could not mark match completed.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={() => (!busy ? onClose() : undefined)}
    >
      <div
        className="w-full max-w-5xl max-h-[94vh] flex flex-col rounded-xl border border-[#00D4FF]/40 bg-[#0D1017] text-xs shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.08] bg-[#06070B]">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#00D4FF] flex items-center gap-1.5">
              {effectiveMode === 'KILL' ? (
                <>
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>KILL-BASED RESULT PUBLISH · ALL REGISTERED PLAYERS</span>
                </>
              ) : effectiveMode === 'DIRECT' ? (
                <>
                  <Swords className="h-3.5 w-3.5 text-[#FF6B00]" />
                  <span>DIRECT H2H WINNER PUBLISH · 1V1 TO 8V8</span>
                </>
              ) : (
                <>
                  <Trophy className="h-3.5 w-3.5 text-[#A855F7]" />
                  <span>WINNING-BASED RESULT PUBLISH · RANK &amp; PRIZE SELECTION</span>
                </>
              )}
            </p>
            <h3 className="mt-0.5 font-display text-xl sm:text-2xl font-bold text-white break-words">
              {tournament.title}
            </h3>
            <p className="text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{tournament.mode}</span>
              <span>·</span>
              <span>{tournament.map}</span>
              <span>·</span>
              <span>
                Registered Players:{' '}
                <strong className="font-mono text-white tabular-nums">{activeRegs.length}</strong>
              </span>
              {tournament.entryType === 'Free' ? (
                <span className="font-mono text-emerald-400 font-semibold">· Free Entry</span>
              ) : (
                <span className="font-mono text-[#00D4FF] font-semibold">
                  · Entry {formatINR(tournament.entryFee)}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!previewOpen && (
              <div className="inline-flex rounded-lg border border-white/15 bg-[#0D1017] p-0.5">
                {[
                  { id: 'KILL', label: 'Kill-Based' },
                  { id: 'BOOYAH', label: 'Winning Positions' },
                  { id: 'DIRECT', label: 'Direct Winner' },
                ].map((mOpt) => (
                  <button
                    key={mOpt.id}
                    type="button"
                    onClick={() => setModeOverride(mOpt.id as PublishResultMode)}
                    className={`px-2.5 py-1.5 rounded-md font-semibold text-[11px] transition-colors whitespace-nowrap ${
                      effectiveMode === mOpt.id
                        ? 'bg-[#00D4FF] text-[#06070B]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mOpt.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="p-1.5 rounded border border-white/15 text-slate-400 hover:text-white"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* BODY: EITHER CONFIRM PUBLISH PREVIEW OR RESULT EDITOR */}
        {previewOpen ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#090B11]">
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-start gap-3">
              <Eye className="h-5 w-5 text-emerald-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="font-display text-lg font-bold text-white">
                  Confirm Publish Preview — Verify Before Finalizing
                </h4>
                <p className="text-slate-200 leading-relaxed">
                  Confirming will atomically publish official results, archive full player &amp; payment records to{' '}
                  <strong>Match History</strong>, permanently clear active Room ID &amp; Password, and remove this match from active panels.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                <p className="text-[10px] text-slate-400 font-sans">Tournament</p>
                <p className="text-white font-bold mt-0.5 truncate">{tournament.title}</p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                <p className="text-[10px] text-slate-400 font-sans">Target Match</p>
                <p className="text-[#00D4FF] font-bold mt-0.5 truncate">
                  {selectedMatchObj ? `#${selectedMatchObj.matchNumber}: ${selectedMatchObj.title}` : `${tournament.title} Final`}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                <p className="text-[10px] text-slate-400 font-sans">Registered Squads / Players</p>
                <p className="text-white font-bold mt-0.5">{activeRegs.length} Registered</p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                <p className="text-[10px] text-slate-400 font-sans">Total Prize Distribution</p>
                <p className="text-emerald-400 font-bold text-base mt-0.5">
                  {effectiveMode === 'KILL'
                    ? killSummary.totalKillPrize > 0
                      ? formatINR(killSummary.totalKillPrize)
                      : `${killSummary.totalKills * killSummary.killPt} Points`
                    : effectiveMode === 'DIRECT'
                    ? effectiveH2HPayout > 0
                      ? formatINR(effectiveH2HPayout)
                      : 'Result Only (₹0)'
                    : formatINR(totalBooyahPrize)}
                </p>
              </div>
            </div>

            {/* Mode-Specific Preview Breakdown */}
            {effectiveMode === 'KILL' && (
              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    Kill Leaderboard Summary ({killSummary.totalKills} Total Kills)
                  </span>
                  <span className="font-mono text-emerald-400 font-bold">
                    {killSummary.rewardPerKill > 0
                      ? `${formatINR(killSummary.rewardPerKill)} / kill`
                      : `${killSummary.killPt} pt / kill`}
                  </span>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.05]">
                  {killSummary.rankedRows.map((row) => (
                    <div key={row.reg.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">
                          Rank #{row.placement} · {row.reg.teamName}{' '}
                          <span className="text-slate-400 font-normal">
                            ({getRegistrationPlayerDisplay(row.reg)} · UID {getRegistrationUidDisplay(row.reg)})
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-4 font-mono shrink-0">
                        <span className="text-amber-300 font-bold">{row.kills} Kills</span>
                        <span className="text-emerald-400 font-bold">
                          {row.reward > 0 ? formatINR(row.reward) : `${row.points} pts`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {effectiveMode === 'BOOYAH' && (
              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Official Winning Positions ({winningPlacements.length} Ranked)
                  </span>
                  <span className="font-mono text-emerald-400 font-bold">
                    Pool Total: {formatINR(totalBooyahPrize)}
                  </span>
                </div>
                <div className="divide-y divide-white/[0.05]">
                  {winningPlacements.map((p) => (
                    <div key={p.rank} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono font-bold mr-2">
                          {p.label}
                        </span>
                        <strong className="text-white">{p.teamName}</strong>
                        <span className="text-slate-400 ml-2 font-mono text-[11px]">
                          {p.captainName ? `${p.captainName} · ` : ''}UID {p.captainUid || '—'} (Slot #{p.slotNumber ?? '-'})
                        </span>
                      </div>
                      <span className="font-mono font-bold text-emerald-400">
                        {formatINR(p.prizeAmount || 0)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {effectiveMode === 'DIRECT' && activePair && selectedDirectSide && (
              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5">
                    <p className="text-[10px] font-mono uppercase text-emerald-300 font-bold">
                      Winner (Side {selectedDirectSide})
                    </p>
                    <p className="text-base font-bold text-white mt-0.5">
                      {selectedDirectSide === 'A' ? activePair.sideA.teamName : activePair.sideB.teamName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-300 mt-1">
                      Prize: {effectiveH2HPayout > 0 ? formatINR(effectiveH2HPayout) : 'Result Confirmed Only (₹0)'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#0D1017] p-3.5">
                    <p className="text-[10px] font-mono uppercase text-slate-400 font-bold">
                      Runner-Up / Loser (Side {selectedDirectSide === 'A' ? 'B' : 'A'})
                    </p>
                    <p className="text-base font-bold text-slate-200 mt-0.5">
                      {selectedDirectSide === 'A' ? activePair.sideB.teamName : activePair.sideA.teamName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 mt-1">Status: Completed</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* EDITOR BODY */
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Match Lobby Selector + Search Bar */}
            <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex flex-wrap items-center justify-between gap-3">
              {tourMatches.length > 0 ? (
                <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                  <span className="text-slate-400 font-semibold whitespace-nowrap">Match Lobby:</span>
                  <select
                    value={selectedMatchId}
                    onChange={(e) => setSelectedMatchId(e.target.value)}
                    className="flex-1 rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white"
                  >
                    {tourMatches.map((m) => (
                      <option key={m.id} value={m.id}>
                        Match #{m.matchNumber}: {m.title} ({m.status})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-slate-300">
                  <Users className="h-4 w-4 text-[#00D4FF]" />
                  <span>
                    Showing all <strong className="text-white">{activeRegs.length}</strong> registered players/squads
                  </span>
                </div>
              )}

              {effectiveMode !== 'DIRECT' && (
                <div className="relative w-full sm:w-72">
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter player name, FF UID, team, slot #..."
                    className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-1.5 text-white"
                  />
                </div>
              )}
            </div>

            {isAlreadyPublished && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-3 text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    Results were already published for this tournament. Duplicate wallet payouts are automatically locked.
                  </span>
                </div>
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmRepublish}
                    onChange={(e) => setConfirmRepublish(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <span>Confirm Republish (Update Standings Only)</span>
                </label>
              </div>
            )}

            {/* MODE A: KILL-BASED */}
            {effectiveMode === 'KILL' && (
              <div className="space-y-3">
                <div className="rounded-lg border border-[#00D4FF]/25 bg-[#06070B] p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 font-mono">
                    <div>
                      <span className="text-slate-400">Players: </span>
                      <strong className="text-white">{activeRegs.length}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Total Kills: </span>
                      <strong className="text-amber-300">{killSummary.totalKills}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">
                        {killSummary.rewardPerKill > 0 ? 'Total Kill Prize: ' : 'Total Kill Points: '}
                      </span>
                      <strong className="text-emerald-400">
                        {killSummary.rewardPerKill > 0
                          ? formatINR(killSummary.totalKillPrize)
                          : `${killSummary.totalKills * killSummary.killPt} pts`}
                      </strong>
                    </div>
                    <span className="text-slate-400">
                      ({killSummary.rewardPerKill > 0 ? `${formatINR(killSummary.rewardPerKill)} / kill` : `${killSummary.killPt} pt / kill`})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoRankByKills}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 font-semibold"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Auto-Rank by Kills</span>
                  </button>
                </div>

                {activeRegs.length === 0 ? (
                  <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-8 text-center text-slate-400">
                    No registered squads or players in this tournament yet.
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/[0.08] bg-[#06070B] overflow-hidden">
                    <div className="overflow-x-auto max-h-[45vh]">
                      <table className="w-full text-left">
                        <thead className="sticky top-0 bg-[#0D1017] border-b border-white/[0.08] text-slate-400 z-10">
                          <tr>
                            <th className="py-2.5 px-3">Slot #</th>
                            <th className="py-2.5 px-3">Player / Team Name</th>
                            <th className="py-2.5 px-3">Free Fire UID</th>
                            <th className="py-2.5 px-3">Registration / Fee</th>
                            <th className="py-2.5 px-3 w-28">Kills (0–50)</th>
                            <th className="py-2.5 px-3 w-24">Rank #</th>
                            <th className="py-2.5 px-3 text-right">
                              {killSummary.rewardPerKill > 0 ? 'Kill Reward' : 'Points'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {filteredRegs.map((reg, idx) => {
                            const draft = killDrafts[reg.id] || {
                              kills: '0',
                              placement: String(idx + 1),
                            };
                            const killsNum = Math.max(0, Math.min(50, Number(draft.kills) || 0));
                            const rewardAmt =
                              killSummary.rewardPerKill > 0
                                ? killsNum * killSummary.rewardPerKill
                                : 0;
                            const badge = getRegistrationEntryBadge(reg, tournament);
                            return (
                              <tr key={reg.id} className="hover:bg-white/[0.02]">
                                <td className="py-2 px-3 font-mono font-bold text-[#00D4FF] tabular-nums">
                                  #{reg.slotNumber ?? '-'}
                                </td>
                                <td className="py-2 px-3">
                                  <p className="font-semibold text-white">{getRegistrationPlayerDisplay(reg)}</p>
                                  <p className="text-[11px] text-slate-400">Team: {reg.teamName}</p>
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-200 tabular-nums">
                                  {getRegistrationUidDisplay(reg)}
                                </td>
                                <td className="py-2 px-3">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded font-mono text-[10px] border ${
                                      badge.tone === 'emerald'
                                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                        : badge.tone === 'amber'
                                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                                        : badge.tone === 'red'
                                        ? 'border-red-500/30 bg-red-500/10 text-red-300'
                                        : 'border-white/10 bg-white/5 text-slate-300'
                                    }`}
                                  >
                                    {badge.label}
                                  </span>
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="number"
                                    min={0}
                                    max={50}
                                    value={draft.kills}
                                    onChange={(e) =>
                                      setKillDrafts((prev) => ({
                                        ...prev,
                                        [reg.id]: { ...draft, kills: e.target.value },
                                      }))
                                    }
                                    className="w-20 rounded border border-white/20 bg-[#0D1017] px-2.5 py-1 font-mono font-bold text-white tabular-nums focus:border-[#00D4FF]"
                                  />
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={draft.placement}
                                    onChange={(e) =>
                                      setKillDrafts((prev) => ({
                                        ...prev,
                                        [reg.id]: { ...draft, placement: e.target.value },
                                      }))
                                    }
                                    className="w-16 rounded border border-white/15 bg-[#0D1017] px-2 py-1 font-mono text-slate-200 tabular-nums"
                                  />
                                </td>
                                <td className="py-2 px-3 font-mono text-right font-bold tabular-nums text-emerald-400">
                                  {rewardAmt > 0
                                    ? formatINR(rewardAmt)
                                    : `${killsNum * killSummary.killPt} pts`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* MODE B: WINNING-BASED (ALL REGISTERED PLAYERS + PER-ROW POSITION SELECTOR) */}
            {effectiveMode === 'BOOYAH' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-[#A855F7]/30 bg-[#06070B] p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-slate-300">
                      Assign winning positions directly beside any registered player/squad below:
                    </span>
                    <span className="font-mono text-emerald-400 font-bold">
                      Total Selected Prize: {formatINR(totalBooyahPrize)}
                    </span>
                  </div>
                  {maxSelectableRank < 12 && (
                    <button
                      type="button"
                      onClick={() => setMaxSelectableRank((v) => Math.min(12, v + 1))}
                      className="px-2.5 py-1 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#00D4FF] text-[11px] font-semibold"
                    >
                      + Allow #{maxSelectableRank + 1} Position
                    </button>
                  )}
                </div>

                {activeRegs.length === 0 ? (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-amber-200">
                    No registered squads or players found in this tournament yet.
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/[0.08] bg-[#06070B] overflow-hidden">
                    <div className="overflow-x-auto max-h-[42vh]">
                      <table className="w-full text-left">
                        <thead className="sticky top-0 bg-[#0D1017] border-b border-white/[0.08] text-slate-400 z-10">
                          <tr>
                            <th className="py-2.5 px-3">Slot #</th>
                            <th className="py-2.5 px-3">Player / Team</th>
                            <th className="py-2.5 px-3">Free Fire UID</th>
                            <th className="py-2.5 px-3">Registration</th>
                            <th className="py-2.5 px-3 w-52">Winning Position</th>
                            <th className="py-2.5 px-3 text-right">Prize Won</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {filteredRegs.map((reg) => {
                            const assignedRank = regIdToRank.get(reg.id) || null;
                            const rowPrize = assignedRank
                              ? getPlacementPrizeAmount(tournament, assignedRank)
                              : 0;
                            const badge = getRegistrationEntryBadge(reg, tournament);
                            const hasSquadRoster = (reg.roster?.length || 0) > 1;
                            const isRosterExpanded = Boolean(expandedRosterIds[reg.id]);
                            return (
                              <React.Fragment key={reg.id}>
                                <tr
                                  className={
                                    assignedRank === 1
                                      ? 'bg-emerald-500/10'
                                      : assignedRank
                                      ? 'bg-[#A855F7]/10'
                                      : 'hover:bg-white/[0.02]'
                                  }
                                >
                                  <td className="py-2.5 px-3 font-mono font-bold text-[#00D4FF] tabular-nums">
                                    #{reg.slotNumber ?? '-'}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center gap-2">
                                      <p className="font-semibold text-white">
                                        {getRegistrationPlayerDisplay(reg)}
                                      </p>
                                      {mvpRegId === reg.id && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#A855F7]/25 text-[#E9D5FF] border border-[#A855F7]/40 font-mono text-[10px] font-bold">
                                          MVP
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-400">
                                      Team: {reg.teamName}
                                      {hasSquadRoster && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedRosterIds((prev) => ({
                                              ...prev,
                                              [reg.id]: !prev[reg.id],
                                            }))
                                          }
                                          className="ml-2 text-[#00D4FF] hover:underline"
                                        >
                                          {isRosterExpanded
                                            ? 'Hide Squad'
                                            : `View Roster (${reg.roster?.length})`}
                                        </button>
                                      )}
                                    </p>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-slate-200 tabular-nums">
                                    {getRegistrationUidDisplay(reg)}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded font-mono text-[10px] border ${
                                        badge.tone === 'emerald'
                                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                          : badge.tone === 'amber'
                                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                                          : badge.tone === 'red'
                                          ? 'border-red-500/30 bg-red-500/10 text-red-300'
                                          : 'border-white/10 bg-white/5 text-slate-300'
                                      }`}
                                    >
                                      {badge.label}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <select
                                      value={assignedRank ? String(assignedRank) : ''}
                                      onChange={(e) => {
                                        const val = e.target.value ? Number(e.target.value) : null;
                                        handleAssignRowRank(reg.id, val);
                                      }}
                                      className={`w-full rounded border px-2.5 py-1.5 font-semibold text-xs ${
                                        assignedRank === 1
                                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                          : assignedRank
                                          ? 'border-[#A855F7]/60 bg-[#A855F7]/20 text-white'
                                          : 'border-white/15 bg-[#0D1017] text-slate-300'
                                      }`}
                                    >
                                      <option value="">Unplaced</option>
                                      {Array.from({ length: maxSelectableRank }, (_, i) => i + 1).map((rank) => {
                                        const prize = getPlacementPrizeAmount(tournament, rank);
                                        return (
                                          <option key={rank} value={String(rank)}>
                                            {ORDINAL_LABELS[rank - 1] || `#${rank} Position`}
                                            {prize > 0 ? ` (${formatINR(prize)})` : ''}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                                    {assignedRank ? (
                                      <span className="text-emerald-400">{formatINR(rowPrize)}</span>
                                    ) : (
                                      <span className="text-slate-600">—</span>
                                    )}
                                  </td>
                                </tr>
                                {isRosterExpanded && reg.roster && (
                                  <tr className="bg-[#090B10]">
                                    <td colSpan={6} className="px-4 py-2 text-[11px] font-mono text-slate-300">
                                      Squad Roster:{' '}
                                      {reg.roster
                                        .map((rm, rIdx) => `#${rIdx + 1} ${rm.ign || rm.playerName} (UID ${rm.ffUid})`)
                                        .join(' · ')}
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
                  <div className="rounded-lg border border-[#A855F7]/30 bg-[#06070B] p-3 space-y-1.5">
                    <label className="block font-semibold text-[#E9D5FF] flex items-center gap-1.5">
                      <Award className="h-3.5 w-3.5 text-[#A855F7]" />
                      <span>Tournament MVP (Optional)</span>
                    </label>
                    <select
                      value={mvpRegId}
                      onChange={(e) => setMvpRegId(e.target.value)}
                      className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                    >
                      <option value="">Select MVP player/UID...</option>
                      {activeRegs.map((r) => (
                        <option key={r.id} value={r.id}>
                          Slot #{r.slotNumber ?? '-'} · {getRegistrationPlayerDisplay(r)} · UID{' '}
                          {getRegistrationUidDisplay(r)} ({r.teamName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 space-y-2">
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Official winner / payout note (optional)..."
                      className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white"
                    />
                    <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={broadcast}
                        onChange={(e) => setBroadcast(e.target.checked)}
                        className="accent-[#A855F7]"
                      />
                      <span>Broadcast official Winner Announcement to players</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* MODE C: DIRECT WINNER (1V1 – 8V8 HEAD-TO-HEAD) */}
            {effectiveMode === 'DIRECT' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-[#00D4FF]/30 bg-[#06070B] p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-slate-300">Match Format:</span>
                    <select
                      value={h2hFormat}
                      onChange={(e) => {
                        setH2hFormat(e.target.value as H2HFormat);
                        setSelectedDirectSide(null);
                      }}
                      className="rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 font-mono font-bold text-white"
                    >
                      {H2H_FORMAT_LIST.map((f) => (
                        <option key={f} value={f}>
                          {f.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>

                  {directCompeting && directCompeting.pairs.length > 1 && (
                    <select
                      value={selectedPairIndex}
                      onChange={(e) => {
                        setSelectedPairIndex(Number(e.target.value) || 0);
                        setSelectedDirectSide(null);
                      }}
                      className="rounded border border-[#00D4FF]/40 bg-[#0D1017] px-3 py-1.5 font-semibold text-white"
                    >
                      {directCompeting.pairs.map((pair, idx) => (
                        <option key={pair.pairKey} value={idx}>
                          Matchup #{idx + 1}: {pair.sideA.teamName} vs {pair.sideB.teamName}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-slate-400">Winner Prize:</span>
                    <strong className="text-emerald-400">
                      {resolvedH2HPrize > 0 ? formatINR(resolvedH2HPrize) : '₹0 (Result Only)'}
                    </strong>
                  </div>
                </div>

                {!directCompeting?.available || !activePair ? (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 flex items-center gap-3 text-amber-200">
                    <AlertTriangle className="h-5 w-5 text-amber-300 shrink-0" />
                    <span>
                      {directCompeting?.reason ||
                        'Both competing teams or players must be registered before announcing a Direct Winner.'}
                    </span>
                  </div>
                ) : (
                  <>
                    {activePairSettledMatch && (
                      <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-center gap-2 text-emerald-200">
                        <Lock className="h-4 w-4 text-emerald-300 shrink-0" />
                        <span>
                          Winner already declared:{' '}
                          <strong>
                            {activePairSettledMatch.winningSide === 'A'
                              ? activePairSettledMatch.sideA?.teamName
                              : activePairSettledMatch.sideB?.teamName}
                          </strong>
                          . Duplicate declaration is blocked.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(['A', 'B'] as const).map((side) => {
                        const sideData = side === 'A' ? activePair.sideA : activePair.sideB;
                        const sideReg = side === 'A' ? activePair.regA : activePair.regB;
                        const isSelected = selectedDirectSide === side;
                        const isSettledWinner = activePairSettledMatch?.winningSide === side;
                        const feeBadge = getRegistrationEntryBadge(sideReg, tournament);
                        return (
                          <div
                            key={side}
                            className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                              isSettledWinner || isSelected
                                ? 'border-emerald-400 bg-emerald-500/10'
                                : side === 'A'
                                ? 'border-[#00D4FF]/35 bg-[#06070B]'
                                : 'border-[#FF6B00]/35 bg-[#06070B]'
                            }`}
                          >
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`font-mono text-[11px] font-bold uppercase ${
                                    side === 'A' ? 'text-[#00D4FF]' : 'text-[#FF6B00]'
                                  }`}
                                >
                                  {h2hFormat === '1v1' ? `Player ${side}` : `Team ${side}`}
                                </span>
                                <span className="font-mono text-[10px] text-slate-300 px-2 py-0.5 rounded bg-white/5 border border-white/10">
                                  Slot #{sideReg.slotNumber ?? '-'} · {feeBadge.label}
                                </span>
                              </div>
                              <h4 className="font-display text-xl font-bold text-white break-words">
                                {sideData.teamName}
                              </h4>
                              <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-2.5 space-y-1 font-mono text-[11px]">
                                {sideData.players.map((pl, idx) => (
                                  <div key={idx} className="flex items-center justify-between gap-2 text-slate-200">
                                    <span className="truncate">
                                      #{idx + 1} {pl.ign}
                                    </span>
                                    <span className="text-slate-400 shrink-0">UID {pl.ffUid || '—'}</span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={Boolean(activePairSettledMatch)}
                              onClick={() => setSelectedDirectSide(isSelected ? null : side)}
                              className={`w-full py-2.5 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
                                isSelected
                                  ? 'bg-emerald-500 text-[#06070B]'
                                  : side === 'A'
                                  ? 'bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/40 hover:bg-[#00D4FF] hover:text-[#06070B]'
                                  : 'bg-[#FF6B00]/15 text-[#FF6B00] border border-[#FF6B00]/40 hover:bg-[#FF6B00] hover:text-[#06070B]'
                              }`}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>
                                {isSelected
                                  ? `Selected Winner: ${sideData.teamName}`
                                  : `Select ${sideData.teamName} as Winner`}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex-1 min-w-[200px]">
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Verification / referee note (optional)..."
                          className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white"
                        />
                      </div>
                      {resolvedH2HPrize > 0 && (
                        <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={directNoPayout}
                            onChange={(e) => setDirectNoPayout(e.target.checked)}
                            className="accent-amber-400"
                          />
                          <span>Result Only (Skip Wallet Payout of {formatINR(resolvedH2HPrize)})</span>
                        </label>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-4 border-t border-white/[0.08] bg-[#06070B] flex flex-wrap items-center justify-between gap-3">
          {previewOpen ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPreviewOpen(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-white/15 text-slate-200 hover:text-white font-semibold disabled:opacity-50"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Edit</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmPublish()}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg font-extrabold text-sm text-[#06070B] bg-emerald-400 hover:bg-emerald-300 shadow-lg disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{busy ? 'Publishing & Archiving...' : 'Confirm Publish'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleMarkCompletedRemindLater()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Mark Completed Only (Remind Me Later)</span>
              </button>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="px-3.5 py-2 rounded border border-white/15 text-slate-300 hover:text-white disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={validateAndOpenPreview}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-extrabold text-sm text-[#06070B] bg-emerald-400 hover:bg-emerald-300 shadow-lg disabled:opacity-50 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Publish Winner</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
