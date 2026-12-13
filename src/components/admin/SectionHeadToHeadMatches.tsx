import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { adminApiFetch, formatDateTime, formatINR } from '../../lib/api';
import {
  H2H_FORMAT_LIST,
  computeH2HPayoutShares,
  deriveTournamentCompetingSides,
  inferH2HFormatForTournament,
  resolveTournamentWinnerPrize,
} from '../../lib/headToHeadEngine';
import type {
  AdminMatch,
  H2HFormat,
  H2HPayoutRecipient,
  WinningBeneficiaryMode,
} from '../../types';
import type { AdminOverviewData } from './adminTypes';

interface SectionHeadToHeadMatchesProps {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
  onOpenTournaments: () => void;
}

export function SectionHeadToHeadMatches({
  data,
  onNotify,
  onError,
  onOpenTournaments: _onOpenTournaments,
}: SectionHeadToHeadMatchesProps) {
  // ---------------------------------------------------------------------------
  // 1. DIRECT TOURNAMENT WINNER SELECTION STATE (AUTO-LOADED COMPETING TEAMS)
  // ---------------------------------------------------------------------------
  const [directTourId, setDirectTourId] = useState<string>('');
  const [directFormat, setDirectFormat] = useState<H2HFormat>('1v1');
  const [selectedPairIndex, setSelectedPairIndex] = useState<number>(0);
  const [selectedDirectSide, setSelectedDirectSide] = useState<'A' | 'B' | null>(null);
  const [directConfirmOpen, setDirectConfirmOpen] = useState<boolean>(false);
  const [directNoPayout, setDirectNoPayout] = useState<boolean>(false);
  const [directNotes, setDirectNotes] = useState<string>('');
  const [submittingDirectWinner, setSubmittingDirectWinner] = useState<boolean>(false);
  const [localDeclaredPairs, setLocalDeclaredPairs] = useState<Record<string, AdminMatch>>({});

  // ---------------------------------------------------------------------------
  // 2. CUSTOM H2H MATCH CREATOR STATE (ADVANCED / MULTI-MATCH)
  // ---------------------------------------------------------------------------
  const [selectedTourId, setSelectedTourId] = useState<string>('');
  const [format, setFormat] = useState<H2HFormat>('1v1');
  const [matchTitle, setMatchTitle] = useState<string>('');
  const [mapName, setMapName] = useState<string>('Bermuda');
  const [scheduledAt, setScheduledAt] = useState<string>('');
  const [roomId, setRoomId] = useState<string>('');
  const [roomPassword, setRoomPassword] = useState<string>('');
  const [winnerPrizeInput, setWinnerPrizeInput] = useState<string>('');
  const [distributionRule, setDistributionRule] = useState<WinningBeneficiaryMode>('CAPTAIN_FULL');

  const [sideATeam, setSideATeam] = useState<string>('Team Alpha');
  const [sideAPlayers, setSideAPlayers] = useState<Array<{ ign: string; ffUid: string; userId: string }>>([
    { ign: '', ffUid: '', userId: '' },
  ]);

  const [sideBTeam, setSideBTeam] = useState<string>('Team Bravo');
  const [sideBPlayers, setSideBPlayers] = useState<Array<{ ign: string; ffUid: string; userId: string }>>([
    { ign: '', ffUid: '', userId: '' },
  ]);

  const [creatingMatch, setCreatingMatch] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Card Winner Confirmation Modal
  const [declareCtx, setDeclareCtx] = useState<{
    match: AdminMatch;
    winningSide: 'A' | 'B';
    noPayout: boolean;
  } | null>(null);
  const [declareNotes, setDeclareNotes] = useState<string>('');
  const [submittingDeclare, setSubmittingDeclare] = useState<boolean>(false);

  // Migration Preview Modal
  const [migrationModalOpen, setMigrationModalOpen] = useState<boolean>(false);
  const [migrationReport, setMigrationReport] = useState<any | null>(null);
  const [migratingLoading, setMigratingLoading] = useState<boolean>(false);

  const tournaments = useMemo(() => data.tournaments || [], [data.tournaments]);
  const allRegistrations = useMemo(() => data.registrations || [], [data.registrations]);
  const allPlayers = useMemo(() => data.players || [], [data.players]);

  const directTour = useMemo(
    () => tournaments.find((t) => t.id === directTourId) || null,
    [tournaments, directTourId]
  );

  const activeTour = useMemo(
    () => tournaments.find((t) => t.id === selectedTourId) || null,
    [tournaments, selectedTourId]
  );

  const allMatches = useMemo(() => {
    return (data.matches || []).filter(
      (m) => m.matchCategory === 'HEAD_TO_HEAD' && !m.isArchived && !m.resultsPublished
    );
  }, [data.matches]);

  const registeredPlayerOptions = useMemo(() => {
    return allPlayers.map((p) => ({
      userId: p.id,
      ign: p.ign || p.email || 'Player',
      ffUid: p.ffUid || p.booyahId || '—',
    }));
  }, [allPlayers]);

  // Derived competing teams/players for Direct Winner Selection
  const directCompeting = useMemo(() => {
    if (!directTour) {
      return null;
    }
    return deriveTournamentCompetingSides({
      tournament: directTour,
      registrations: allRegistrations,
      formatOverride: directFormat,
    });
  }, [directTour, allRegistrations, directFormat]);

  const activePair = useMemo(() => {
    if (!directCompeting || !directCompeting.available || directCompeting.pairs.length === 0) {
      return null;
    }
    const safeIdx = Math.min(selectedPairIndex, directCompeting.pairs.length - 1);
    return directCompeting.pairs[Math.max(0, safeIdx)] || null;
  }, [directCompeting, selectedPairIndex]);

  const activePairSettledMatch = useMemo(() => {
    if (!directTourId || !activePair) return null;
    const localMatch = localDeclaredPairs[`${directTourId}_${activePair.pairKey}`];
    if (localMatch) return localMatch;

    return (
      allMatches.find((m) => {
        if (m.tournamentId !== directTourId) return false;
        if (!m.winnerDeclared && m.resultPublicationStatus !== 'PUBLISHED') return false;
        const aReg = m.sideA?.registrationId;
        const bReg = m.sideB?.registrationId;
        if (aReg && bReg) {
          return [aReg, bReg].sort().join('__') === activePair.pairKey;
        }
        return true;
      }) || null
    );
  }, [directTourId, activePair, allMatches, localDeclaredPairs]);

  const directResolvedPrize = useMemo(() => {
    if (!directTour) return 0;
    return (
      resolveTournamentWinnerPrize(directTour) ||
      Number(directTour.prizeDistribution?.first || directTour.firstPrize || 0)
    );
  }, [directTour]);

  const handleDirectTournamentSelect = (tid: string) => {
    setDirectTourId(tid);
    setSelectedPairIndex(0);
    setSelectedDirectSide(null);
    setDirectConfirmOpen(false);
    setDirectNotes('');
    const tour = tournaments.find((t) => t.id === tid);
    if (tour) {
      const tourRegs = allRegistrations.filter(
        (r) => r.tournamentId === tid && r.status !== 'Cancelled'
      );
      setDirectFormat(inferH2HFormatForTournament(tour, tourRegs));
      const pAmt =
        resolveTournamentWinnerPrize(tour) ||
        Number(tour.prizeDistribution?.first || tour.firstPrize || 0);
      setDirectNoPayout(pAmt <= 0);
    }
  };

  const handleAnnounceDirectWinnerConfirm = async () => {
    if (!directTour || !activePair || !selectedDirectSide || submittingDirectWinner) return;
    setSubmittingDirectWinner(true);
    try {
      const noPayoutFlag = directNoPayout || directResolvedPrize <= 0;
      const res = await adminApiFetch<{
        match: AdminMatch;
        noPayout?: boolean;
        announcement?: { winningAmount?: number };
      }>(`/api/admin/tournaments/${encodeURIComponent(directTour.id)}/direct-h2h-winner`, {
        method: 'POST',
        body: JSON.stringify({
          winningSide: selectedDirectSide,
          regAId: activePair.regA.id,
          regBId: activePair.regB.id,
          h2hFormat: directFormat,
          noPayout: noPayoutFlag,
          notes: directNotes.trim() || undefined,
        }),
      });

      const winningName =
        selectedDirectSide === 'A' ? activePair.sideA.teamName : activePair.sideB.teamName;
      setLocalDeclaredPairs({});
      setDirectConfirmOpen(false);
      setSelectedDirectSide(null);
      setDirectNotes('');
      const paidAmt = Number(res.announcement?.winningAmount || 0);
      onNotify(
        `Winner Published: ${winningName} (${res.match.matchCode || res.match.id}) archived to Match History${
          paidAmt > 0 ? ` · Credited ${formatINR(paidAmt)} to winner wallet.` : ' (Result Only).'
        }`
      );
    } catch (err) {
      onError(err, 'Failed to announce match winner.');
    } finally {
      setSubmittingDirectWinner(false);
    }
  };

  const handleFormatChange = (nextFmt: H2HFormat) => {
    setFormat(nextFmt);
    const size = Number(nextFmt.split('v')[0]);
    if (nextFmt === '1v1') setDistributionRule('CAPTAIN_FULL');
    else if (distributionRule === 'CAPTAIN_FULL') setDistributionRule('EQUAL_SPLIT');

    setSideAPlayers(
      Array.from({ length: size }, (_, i) => sideAPlayers[i] || { ign: '', ffUid: '', userId: '' })
    );
    setSideBPlayers(
      Array.from({ length: size }, (_, i) => sideBPlayers[i] || { ign: '', ffUid: '', userId: '' })
    );
  };

  const handleSelectTournament = (tid: string) => {
    setSelectedTourId(tid);
    const t = tournaments.find((x) => x.id === tid);
    if (t) {
      const p = resolveTournamentWinnerPrize(t);
      if (p > 0) setWinnerPrizeInput(String(p));
      if (t.map) setMapName(t.map);
      const tourRegs = allRegistrations.filter(
        (r) => r.tournamentId === tid && r.status !== 'Cancelled' && r.paymentStatus !== 'Rejected'
      );
      if (tourRegs.length >= 2) {
        const inferred = inferH2HFormatForTournament(t, tourRegs);
        const derived = deriveTournamentCompetingSides({
          tournament: t,
          registrations: tourRegs,
          formatOverride: inferred,
        });
        if (derived.available && derived.pairs[0]) {
          const p0 = derived.pairs[0];
          const sz = Number(inferred.split('v')[0]);
          setFormat(inferred);
          setSideATeam(p0.sideA.teamName);
          setSideBTeam(p0.sideB.teamName);
          setSideAPlayers(
            Array.from({ length: sz }, (_, idx) => {
              const slot = p0.sideA.players[idx];
              return slot
                ? { ign: slot.ign, ffUid: slot.ffUid, userId: slot.userId }
                : { ign: '', ffUid: '', userId: '' };
            })
          );
          setSideBPlayers(
            Array.from({ length: sz }, (_, idx) => {
              const slot = p0.sideB.players[idx];
              return slot
                ? { ign: slot.ign, ffUid: slot.ffUid, userId: slot.userId }
                : { ign: '', ffUid: '', userId: '' };
            })
          );
        }
      }
    }
  };

  const handleCreateH2HMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTourId) {
      onError(new Error('Please select a parent tournament.'), 'Tournament missing.');
      return;
    }
    setCreatingMatch(true);
    try {
      const sideAData = {
        side: 'A' as const,
        teamName: sideATeam.trim() || 'Side A',
        captainUserId: sideAPlayers[0]?.userId || '',
        players: sideAPlayers.map((p, idx) => ({
          slotIndex: idx + 1,
          userId: p.userId.trim() || `reg_dummy_${idx}_${Date.now()}`,
          ign: p.ign.trim() || `Player A${idx + 1}`,
          ffUid: p.ffUid.trim() || '—',
        })),
      };

      const sideBData = {
        side: 'B' as const,
        teamName: sideBTeam.trim() || 'Side B',
        captainUserId: sideBPlayers[0]?.userId || '',
        players: sideBPlayers.map((p, idx) => ({
          slotIndex: idx + 1,
          userId: p.userId.trim() || `reg_dummy_b_${idx}_${Date.now()}`,
          ign: p.ign.trim() || `Player B${idx + 1}`,
          ffUid: p.ffUid.trim() || '—',
        })),
      };

      const prizeNum =
        winnerPrizeInput !== ''
          ? Number(winnerPrizeInput)
          : activeTour
          ? resolveTournamentWinnerPrize(activeTour)
          : 0;

      await adminApiFetch<{ match: AdminMatch }>('/api/admin/h2h-matches', {
        method: 'POST',
        body: JSON.stringify({
          tournamentId: selectedTourId,
          h2hFormat: format,
          title:
            matchTitle.trim() ||
            `${sideAData.teamName} vs ${sideBData.teamName} (${format.toUpperCase()})`,
          map: mapName,
          scheduledAt: scheduledAt
            ? new Date(scheduledAt).toISOString()
            : activeTour?.startTime || new Date().toISOString(),
          roomId: roomId.trim(),
          roomPassword: roomPassword.trim(),
          winnerPrize: prizeNum,
          prizeDistributionRule: format === '1v1' ? 'CAPTAIN_FULL' : distributionRule,
          sideA: sideAData,
          sideB: sideBData,
        }),
      });
      onNotify(`Head-to-Head ${format.toUpperCase()} match created successfully.`);
      setMatchTitle('');
      setRoomId('');
      setRoomPassword('');
    } catch (err) {
      onError(err, 'Could not create Head-to-Head match.');
    } finally {
      setCreatingMatch(false);
    }
  };

  const handleDeclareWinnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declareCtx || submittingDeclare) return;
    setSubmittingDeclare(true);
    try {
      const res = await adminApiFetch<{
        match: AdminMatch;
        announcement?: { winningAmount?: number; winnerName?: string };
      }>(`/api/admin/h2h-matches/${encodeURIComponent(declareCtx.match.id)}/declare-winner`, {
        method: 'POST',
        body: JSON.stringify({
          winningSide: declareCtx.winningSide,
          noPayout: declareCtx.noPayout,
          notes: declareNotes.trim() || undefined,
        }),
      });
      if (declareCtx.noPayout) {
        onNotify(
          `Successfully announced Side ${declareCtx.winningSide} (${res.announcement?.winnerName || 'Winner'})! Match marked Completed (No Wallet Payout).`
        );
      } else {
        onNotify(
          `Successfully declared Side ${declareCtx.winningSide} winner! Credited ${formatINR(res.announcement?.winningAmount || 0)} to player wallets.`
        );
      }
      setDeclareCtx(null);
      setDeclareNotes('');
    } catch (err) {
      onError(err, 'Failed to declare winner.');
    } finally {
      setSubmittingDeclare(false);
    }
  };

  const handleRunMigrationPreview = async () => {
    setMigratingLoading(true);
    try {
      const json = await adminApiFetch<any>('/api/admin/h2h-migration/preview');
      setMigrationReport(json);
      setMigrationModalOpen(true);
    } catch (err) {
      onError(err, 'Could not fetch migration preview.');
    } finally {
      setMigratingLoading(false);
    }
  };

  const handleApplyMigration = async () => {
    setMigratingLoading(true);
    try {
      const json = await adminApiFetch<any>('/api/admin/h2h-migration/apply', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify('Safe historical migration completed successfully. All legacy records tagged & locked.');
      setMigrationReport(json);
    } catch (err) {
      onError(err, 'Migration apply failed.');
    } finally {
      setMigratingLoading(false);
    }
  };

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMatches.filter((m) => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (q) {
        const text = `${m.title} ${m.matchCode} ${m.sideA?.teamName} ${m.sideB?.teamName}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [allMatches, statusFilter, searchQuery]);

  const directWinningName =
    selectedDirectSide === 'A'
      ? activePair?.sideA.teamName
      : selectedDirectSide === 'B'
      ? activePair?.sideB.teamName
      : '';

  return (
    <div className="space-y-6 text-xs relative">
      {/* 1. TOP HEADER BANNER */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-[#00D4FF]/10 border border-[#00D4FF]/35 text-[#00D4FF] font-mono font-bold text-[11px] uppercase tracking-wider">
            <Swords className="h-3.5 w-3.5" />
            <span>Head-to-Head Match / Direct Winner Declaration</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-white">
            Direct Winner Selection (1v1 to 8v8)
          </h2>
          <p className="text-slate-400 text-xs">
            Select a Parent Tournament to auto-load both competing sides, choose the single winner, and announce the result cleanly without touching wallets or payment records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={migratingLoading}
            onClick={() => void handleRunMigrationPreview()}
            className="px-3.5 py-2 rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-[#00D4FF] font-bold flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${migratingLoading ? 'animate-spin' : ''}`} />
            <span>Safe Migration &amp; Audit</span>
          </button>
        </div>
      </div>

      {/* 2. AUTO-LOAD COMPETING SIDES & DIRECT WINNER SELECTION */}
      <section className="rounded-xl border border-[#00D4FF]/35 bg-[#090B10] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-[#00D4FF]/15 border border-[#00D4FF]/40 flex items-center justify-center text-[#00D4FF]">
              <Trophy className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                Direct Winner Selection — Auto-Loaded Competing Teams
              </h3>
              <p className="text-[11px] text-slate-400">
                Tournament select karne par dono competing Teams/Players automatically load ho jate hain. Confirming archives the match to Match History Vault and clears active room credentials.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 font-mono text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Auto-Archive &amp; Prize Aware</span>
          </span>
        </div>

        {/* Step 1: Select Parent Tournament + Format */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1.5">
              1. Select Parent Tournament *
            </label>
            <select
              value={directTourId}
              onChange={(e) => handleDirectTournamentSelect(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm text-white focus:border-[#00D4FF] focus:outline-none"
            >
              <option value="">Select Parent Tournament to Auto-Load Teams...</option>
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.mode} · {t.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">
              2. Match Format (1v1–8v8)
            </label>
            <select
              value={directFormat}
              disabled={!directTourId}
              onChange={(e) => {
                setDirectFormat(e.target.value as H2HFormat);
                setSelectedDirectSide(null);
              }}
              className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2.5 text-sm font-mono font-bold text-white focus:border-[#00D4FF] focus:outline-none disabled:opacity-50"
            >
              {H2H_FORMAT_LIST.map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()} ({f.split('v')[0]} vs {f.split('v')[0]})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Step 2: Auto-Loaded Both Competing Sides */}
        {!directTour ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#06070B] p-8 text-center space-y-2">
            <Users className="h-8 w-8 text-[#00D4FF] mx-auto opacity-80" />
            <p className="text-sm font-semibold text-white">Select a Parent Tournament Above</p>
            <p className="text-xs text-slate-400 max-w-lg mx-auto">
              Dono registered competing Teams (ya Solo Players) yahan side-by-side boxes me apne aap load ho jayenge.
            </p>
          </div>
        ) : !directCompeting?.available || !activePair ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-10 w-10 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1 flex-1">
              <p className="text-sm font-bold text-amber-200">
                Both Competing Sides Not Available — Winner Declaration Disabled
              </p>
              <p className="text-xs text-amber-100/90 leading-relaxed">
                {directCompeting?.reason ||
                  'Is tournament me abhi dono competing teams ya players available nahi hain. Winner ghoshit karne ki anumati nahi hai.'}
              </p>
            </div>
            <button
              type="button"
              disabled
              className="px-4 py-2 rounded-lg bg-white/10 text-slate-400 font-bold text-xs cursor-not-allowed shrink-0"
            >
              Announce Winner (Disabled)
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Multiple Pairs Switcher (only shown if tournament has >2 registered teams/players; Pair #1 is auto-loaded) */}
            {directCompeting.pairs.length > 1 && (
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-300">
                  Matchup Pair ({directCompeting.pairs.length} auto-paired matchups found):
                </span>
                <select
                  value={selectedPairIndex}
                  onChange={(e) => {
                    setSelectedPairIndex(Number(e.target.value) || 0);
                    setSelectedDirectSide(null);
                  }}
                  className="rounded border border-[#00D4FF]/40 bg-[#0D1017] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {directCompeting.pairs.map((pair, idx) => (
                    <option key={pair.pairKey} value={idx}>
                      Matchup #{idx + 1}: {pair.sideA.teamName} vs {pair.sideB.teamName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Existing Declared Winner Lock Notice */}
            {activePairSettledMatch && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Lock className="h-5 w-5 text-emerald-300 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-emerald-200">
                      Completed · Winner Declared:{' '}
                      {activePairSettledMatch.winningSide === 'A'
                        ? activePairSettledMatch.sideA?.teamName
                        : activePairSettledMatch.sideB?.teamName}
                    </p>
                    <p className="text-[11px] font-mono text-emerald-100/80">
                      Match ID: {activePairSettledMatch.id} · Tournament: {directTour.id} · Duplicate overwrite blocked.
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 font-mono text-[11px] font-bold text-emerald-200">
                  COMPLETED
                </span>
              </div>
            )}

            {/* Two Separate Side-by-Side Boxes: Team/Player A vs Team/Player B */}
            <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-stretch">
              {/* BOX A */}
              <div
                className={`lg:col-span-5 rounded-xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                  activePairSettledMatch?.winningSide === 'A' || selectedDirectSide === 'A'
                    ? 'border-emerald-400 bg-emerald-500/10 shadow-lg shadow-emerald-500/10'
                    : 'border-[#00D4FF]/35 bg-[#06070B]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#00D4FF]">
                      {directFormat === '1v1' ? 'TEAM / PLAYER A' : 'TEAM A'}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
                      Slot #{activePair.regA.slotNumber ?? '1'} · {activePair.regA.status}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-display text-xl font-extrabold text-white break-words">
                      {activePair.sideA.teamName}
                    </h4>
                    <p className="text-[11px] font-mono text-slate-400">
                      Reg: {activePair.regA.id} · Captain: {activePair.regA.captainName || activePair.sideA.teamName}
                    </p>
                  </div>

                  {/* Players in Side A */}
                  <div className="space-y-1.5 rounded-lg border border-white/[0.08] bg-[#0D1017] p-3">
                    <p className="text-[10px] font-mono uppercase text-slate-400">
                      {directFormat === '1v1' ? 'Registered Solo Player' : `Team A Roster (${activePair.sideA.players.length})`}
                    </p>
                    {activePair.sideA.players.map((pl, idx) => (
                      <div
                        key={`sideA_p_${idx}`}
                        className="flex items-center justify-between gap-2 text-xs font-mono text-slate-200 py-1 border-b border-white/[0.05] last:border-b-0"
                      >
                        <span className="font-semibold truncate">
                          #{idx + 1} {pl.ign}
                        </span>
                        <span className="text-slate-400 shrink-0">UID {pl.ffUid || '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(activePairSettledMatch) || submittingDirectWinner}
                  onClick={() => setSelectedDirectSide(selectedDirectSide === 'A' ? null : 'A')}
                  className={`w-full py-2.5 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                    activePairSettledMatch?.winningSide === 'A'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : selectedDirectSide === 'A'
                      ? 'bg-emerald-500 text-[#06070B] shadow-md'
                      : 'bg-[#00D4FF]/15 hover:bg-[#00D4FF] text-[#00D4FF] hover:text-[#06070B] border border-[#00D4FF]/40'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {activePairSettledMatch?.winningSide === 'A'
                      ? `Declared Winner: ${activePair.sideA.teamName}`
                      : selectedDirectSide === 'A'
                      ? `Selected as Winner: ${activePair.sideA.teamName}`
                      : `Select ${activePair.sideA.teamName} as Winner`}
                  </span>
                </button>
              </div>

              {/* CENTER VS */}
              <div className="lg:col-span-1 flex items-center justify-center py-1">
                <div className="px-3 py-1.5 rounded-lg border border-white/15 bg-[#0D1017] font-mono text-xs font-extrabold text-[#A855F7]">
                  VS
                </div>
              </div>

              {/* BOX B */}
              <div
                className={`lg:col-span-5 rounded-xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                  activePairSettledMatch?.winningSide === 'B' || selectedDirectSide === 'B'
                    ? 'border-emerald-400 bg-emerald-500/10 shadow-lg shadow-emerald-500/10'
                    : 'border-[#FF6B00]/35 bg-[#06070B]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#FF6B00]">
                      {directFormat === '1v1' ? 'TEAM / PLAYER B' : 'TEAM B'}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
                      Slot #{activePair.regB.slotNumber ?? '2'} · {activePair.regB.status}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-display text-xl font-extrabold text-white break-words">
                      {activePair.sideB.teamName}
                    </h4>
                    <p className="text-[11px] font-mono text-slate-400">
                      Reg: {activePair.regB.id} · Captain: {activePair.regB.captainName || activePair.sideB.teamName}
                    </p>
                  </div>

                  {/* Players in Side B */}
                  <div className="space-y-1.5 rounded-lg border border-white/[0.08] bg-[#0D1017] p-3">
                    <p className="text-[10px] font-mono uppercase text-slate-400">
                      {directFormat === '1v1' ? 'Registered Solo Player' : `Team B Roster (${activePair.sideB.players.length})`}
                    </p>
                    {activePair.sideB.players.map((pl, idx) => (
                      <div
                        key={`sideB_p_${idx}`}
                        className="flex items-center justify-between gap-2 text-xs font-mono text-slate-200 py-1 border-b border-white/[0.05] last:border-b-0"
                      >
                        <span className="font-semibold truncate">
                          #{idx + 1} {pl.ign}
                        </span>
                        <span className="text-slate-400 shrink-0">UID {pl.ffUid || '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(activePairSettledMatch) || submittingDirectWinner}
                  onClick={() => setSelectedDirectSide(selectedDirectSide === 'B' ? null : 'B')}
                  className={`w-full py-2.5 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                    activePairSettledMatch?.winningSide === 'B'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : selectedDirectSide === 'B'
                      ? 'bg-emerald-500 text-[#06070B] shadow-md'
                      : 'bg-[#FF6B00]/15 hover:bg-[#FF6B00] text-[#FF6B00] hover:text-[#06070B] border border-[#FF6B00]/40'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {activePairSettledMatch?.winningSide === 'B'
                      ? `Declared Winner: ${activePair.sideB.teamName}`
                      : selectedDirectSide === 'B'
                      ? `Selected as Winner: ${activePair.sideB.teamName}`
                      : `Select ${activePair.sideB.teamName} as Winner`}
                  </span>
                </button>
              </div>
            </div>

            {/* ANNOUNCE WINNER ACTION BAR (Visible once ONE Winner is selected) */}
            {!activePairSettledMatch && selectedDirectSide && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-mono font-bold text-emerald-300 uppercase">
                    Single Winner Selected — Ready to Announce
                  </p>
                  <p className="text-sm font-bold text-white">
                    Winner: {directWinningName} (Side {selectedDirectSide}) · Format {directFormat.toUpperCase()}
                  </p>
                  <p className="text-[11px] text-slate-300">
                    Click Announce Winner to review confirmation popup before marking the match Completed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDirectConfirmOpen(true)}
                  className="px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#06070B] font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shrink-0 transition-all"
                >
                  <Trophy className="h-4 w-4" />
                  <span>Announce Winner</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. CREATE CUSTOM HEAD-TO-HEAD MATCH FORM (PRESERVED FOR MULTI-MATCH / MANUAL SETUP) */}
      <div className="rounded-xl border border-white/[0.08] bg-[#090B10] p-5 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[#FF6B00]/15 border border-[#FF6B00]/35 flex items-center justify-center text-[#FF6B00]">
              <Plus className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-white">Create Custom Head-to-Head Match (Optional)</h3>
              <p className="text-[11px] text-slate-400">Manually schedule extra custom 1v1–8v8 rounds if multiple rounds are needed beyond registered tournament pairs.</p>
            </div>
          </div>
          <span className="font-mono text-[11px] text-amber-300 font-semibold">ADMIN EXCLUSIVE</span>
        </div>

        <form onSubmit={handleCreateH2HMatch} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-slate-400 mb-1">Select Match Format</label>
              <select
                value={format}
                onChange={(e) => handleFormatChange(e.target.value as H2HFormat)}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white font-mono font-bold text-xs focus:border-[#00D4FF] focus:outline-none"
              >
                {H2H_FORMAT_LIST.map((f) => (
                  <option key={f} value={f}>
                    {f.toUpperCase()} ({Number(f.split('v')[0])} vs {Number(f.split('v')[0])})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Parent Tournament *</label>
              <select
                value={selectedTourId}
                onChange={(e) => handleSelectTournament(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
                required
              >
                <option value="">Select Tournament...</option>
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.mode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Winner Prize (₹) — Optional</label>
              <input
                type="number"
                min={0}
                value={winnerPrizeInput}
                onChange={(e) => setWinnerPrizeInput(e.target.value)}
                placeholder={activeTour ? String(resolveTournamentWinnerPrize(activeTour)) : '0'}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Scheduled Start Time</label>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-slate-400 mb-1">Match Title / Custom Label</label>
              <input
                type="text"
                value={matchTitle}
                onChange={(e) => setMatchTitle(e.target.value)}
                placeholder="e.g. Team Hawk vs Team Viper (1v1 Final)"
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Room ID (Optional)</label>
              <input
                type="text"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                placeholder="e.g. 8392018"
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Room Password (Optional)</label>
              <input
                type="text"
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="e.g. BOOYAH99"
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
              />
            </div>
          </div>

          {/* SIDE A & SIDE B ROSTER ASSIGNMENT */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-white/[0.08]">
            {/* Side A */}
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#00D4FF]" />
                  <span>Side A Squad / Player</span>
                </span>
                <input
                  type="text"
                  value={sideATeam}
                  onChange={(e) => setSideATeam(e.target.value)}
                  placeholder="Side A Team Name"
                  className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1 text-white text-xs max-w-[180px]"
                />
              </div>

              <div className="space-y-2.5">
                {sideAPlayers.map((p, idx) => (
                  <div key={idx} className="rounded-lg border border-white/[0.06] bg-[#0D1017] p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-slate-400 font-bold">Slot #{idx + 1}</span>
                      <select
                        onChange={(e) => {
                          const uid = e.target.value;
                          const found = allPlayers.find((ap) => ap.id === uid);
                          if (found) {
                            const next = [...sideAPlayers];
                            next[idx] = {
                              userId: found.id,
                              ign: found.ign || found.email || 'Player',
                              ffUid: found.ffUid || found.booyahId || '—',
                            };
                            setSideAPlayers(next);
                          }
                        }}
                        className="rounded bg-[#171C28] text-[#00D4FF] text-[10px] font-mono px-2 py-1 border border-white/10"
                      >
                        <option value="">Quick Select Registered Player...</option>
                        {registeredPlayerOptions.map((opt) => (
                          <option key={opt.userId} value={opt.userId}>
                            {opt.ign} ({opt.ffUid})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={p.ign}
                        onChange={(e) => {
                          const next = [...sideAPlayers];
                          next[idx].ign = e.target.value;
                          setSideAPlayers(next);
                        }}
                        placeholder="Player IGN *"
                        className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-white text-xs"
                        required
                      />
                      <input
                        type="text"
                        value={p.ffUid}
                        onChange={(e) => {
                          const next = [...sideAPlayers];
                          next[idx].ffUid = e.target.value;
                          setSideAPlayers(next);
                        }}
                        placeholder="Free Fire UID"
                        className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1 font-mono text-xs text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Side B */}
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#FF6B00]" />
                  <span>Side B Squad / Player</span>
                </span>
                <input
                  type="text"
                  value={sideBTeam}
                  onChange={(e) => setSideBTeam(e.target.value)}
                  placeholder="Side B Team Name"
                  className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1 text-white text-xs max-w-[180px]"
                />
              </div>

              <div className="space-y-2.5">
                {sideBPlayers.map((p, idx) => (
                  <div key={idx} className="rounded-lg border border-white/[0.06] bg-[#0D1017] p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-slate-400 font-bold">Slot #{idx + 1}</span>
                      <select
                        onChange={(e) => {
                          const uid = e.target.value;
                          const found = allPlayers.find((ap) => ap.id === uid);
                          if (found) {
                            const next = [...sideBPlayers];
                            next[idx] = {
                              userId: found.id,
                              ign: found.ign || found.email || 'Player',
                              ffUid: found.ffUid || found.booyahId || '—',
                            };
                            setSideBPlayers(next);
                          }
                        }}
                        className="rounded bg-[#171C28] text-[#FF6B00] text-[10px] font-mono px-2 py-1 border border-white/10"
                      >
                        <option value="">Quick Select Registered Player...</option>
                        {registeredPlayerOptions.map((opt) => (
                          <option key={opt.userId} value={opt.userId}>
                            {opt.ign} ({opt.ffUid})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={p.ign}
                        onChange={(e) => {
                          const next = [...sideBPlayers];
                          next[idx].ign = e.target.value;
                          setSideBPlayers(next);
                        }}
                        placeholder="Player IGN *"
                        className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-white text-xs"
                        required
                      />
                      <input
                        type="text"
                        value={p.ffUid}
                        onChange={(e) => {
                          const next = [...sideBPlayers];
                          next[idx].ffUid = e.target.value;
                          setSideBPlayers(next);
                        }}
                        placeholder="Free Fire UID"
                        className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1 font-mono text-xs text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {format !== '1v1' && (
            <div className="flex flex-wrap items-center justify-between gap-4 p-3 rounded-lg border border-white/[0.08] bg-[#06070B]">
              <div>
                <p className="font-semibold text-white">Prize Distribution Rule (when Prize &gt; ₹0)</p>
                <p className="text-[11px] text-slate-400">Used only if a non-zero payout match is run separately.</p>
              </div>
              <div className="flex items-center gap-2">
                {[
                  { id: 'CAPTAIN_FULL', label: 'Captain Full' },
                  { id: 'EQUAL_SPLIT', label: 'Equal Split (Exact Paise)' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setDistributionRule(r.id as WinningBeneficiaryMode)}
                    className={`px-3 py-1.5 rounded text-xs font-bold transition-colors ${
                      distributionRule === r.id
                        ? 'bg-[#00D4FF] text-[#06070B]'
                        : 'border border-white/15 text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={creatingMatch}
            className="w-full py-3 rounded-xl bg-[#FF6B00] hover:bg-[#FB923C] text-[#06070B] font-extrabold text-sm shadow-lg flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <Swords className="h-4 w-4" />
            <span>{creatingMatch ? 'Creating Match...' : `Create Head-to-Head ${format.toUpperCase()} Match`}</span>
          </button>
        </form>
      </div>

      {/* 4. HEAD-TO-HEAD MATCHES LIST */}
      <div className="space-y-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search H2H match, team, code..."
              className="w-full rounded border border-white/15 bg-[#0D1017] pl-9 pr-3 py-2 text-white text-xs focus:border-[#00D4FF] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded border border-white/15 bg-[#0D1017] px-3.5 py-2 text-white text-xs focus:border-[#00D4FF] focus:outline-none min-h-[36px]"
            >
              <option value="ALL">All Statuses ({allMatches.length})</option>
              <option value="Upcoming">Upcoming / Scheduled</option>
              <option value="Completed">Completed · Winner Declared</option>
            </select>
          </div>
        </div>

        {filteredMatches.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-10 text-center space-y-3">
            <Swords className="h-10 w-10 text-[#00D4FF] mx-auto opacity-70" />
            <h3 className="font-display text-lg font-bold text-white">No Active Head-to-Head Matches</h3>
            <p className="text-slate-400 text-xs max-w-md mx-auto leading-relaxed">
              Use Direct Winner Selection above to announce winners from a Parent Tournament, or create a custom H2H match. Published matches automatically move to Match History Vault.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredMatches.map((m) => {
              const isSettled = Boolean(m.winnerDeclared || m.payoutDistributed || m.rewardLockKey);
              const formatLabel = (m.h2hFormat || '1v1').toUpperCase();
              const sideA = m.sideA;
              const sideB = m.sideB;
              const prize = m.winnerPrize || 0;

              return (
                <div
                  key={m.id}
                  className={`rounded-xl border bg-[#0D1017] p-5 space-y-4 transition-all ${
                    isSettled ? 'border-emerald-500/30' : 'border-white/[0.08] hover:border-[#00D4FF]/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/30">
                        H2H {formatLabel}
                      </span>
                      <span className="font-mono text-xs text-slate-400">{m.matchCode || m.id}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                        isSettled
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                      }`}
                    >
                      {isSettled ? `COMPLETED · WINNER SIDE ${m.winningSide}` : m.status || 'Upcoming'}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-lg font-bold text-white">{m.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Tournament: <strong className="text-slate-200">{m.tournamentId}</strong> · Map:{' '}
                      {m.map} · {formatDateTime(m.scheduledAt)}
                    </p>
                  </div>

                  {/* Side A vs Side B Matchup Card */}
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/[0.06] bg-[#06070B] p-3 text-xs">
                    <div className={`space-y-1.5 p-2 rounded ${m.winningSide === 'A' ? 'bg-emerald-500/10 border border-emerald-500/30' : ''}`}>
                      <p className="font-bold text-[#00D4FF] flex items-center justify-between">
                        <span>Side A: {sideA?.teamName}</span>
                        {m.winningSide === 'A' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                      </p>
                      <div className="space-y-0.5 text-[11px] text-slate-300 font-mono">
                        {(sideA?.players || []).map((p, idx) => (
                          <div key={idx} className="truncate">
                            #{idx + 1} {p.ign} <span className="text-slate-500">({p.ffUid})</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className={`space-y-1.5 p-2 rounded ${m.winningSide === 'B' ? 'bg-emerald-500/10 border border-emerald-500/30' : ''}`}>
                      <p className="font-bold text-[#FF6B00] flex items-center justify-between">
                        <span>Side B: {sideB?.teamName}</span>
                        {m.winningSide === 'B' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                      </p>
                      <div className="space-y-0.5 text-[11px] text-slate-300 font-mono">
                        {(sideB?.players || []).map((p, idx) => (
                          <div key={idx} className="truncate">
                            #{idx + 1} {p.ign} <span className="text-slate-500">({p.ffUid})</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Direct Declare Winner Buttons or Settlement Details */}
                  {isSettled ? (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1.5 font-mono text-[11px]">
                      <p className="text-emerald-300 font-bold flex items-center gap-1.5">
                        <Award className="h-4 w-4" />
                        <span>
                          {m.payoutDistributed
                            ? 'Winner Settled & Wallets Credited'
                            : 'Match Completed · Result Confirmed (No Auto Payout)'}
                        </span>
                      </p>
                      <p className="text-slate-300">
                        Winning Side:{' '}
                        <strong>{m.winningSide === 'A' ? sideA?.teamName : sideB?.teamName}</strong>{' '}
                        (Side {m.winningSide})
                      </p>
                      {Array.isArray(m.payoutRecipients) && m.payoutRecipients.length > 0 && (
                        <div className="pt-1 text-slate-400">
                          Recipients:{' '}
                          {m.payoutRecipients.map((r: H2HPayoutRecipient) => `${r.ign} (${formatINR(r.amount)})`).join(', ')}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() =>
                          setDeclareCtx({
                            match: m,
                            winningSide: 'A',
                            noPayout: prize <= 0,
                          })
                        }
                        className="py-2.5 rounded-lg bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] font-bold text-xs flex items-center justify-center gap-1.5 shadow transition-all"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        <span>Select {sideA?.teamName || 'Side A'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeclareCtx({
                            match: m,
                            winningSide: 'B',
                            noPayout: prize <= 0,
                          })
                        }
                        className="py-2.5 rounded-lg bg-[#FF6B00] hover:bg-[#FB923C] text-[#06070B] font-bold text-xs flex items-center justify-center gap-1.5 shadow transition-all"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        <span>Select {sideB?.teamName || 'Side B'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. DIRECT TOURNAMENT WINNER CONFIRMATION MODAL (RESULT ONLY / ZERO PAYOUT) */}
      {directConfirmOpen && directTour && activePair && selectedDirectSide && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!submittingDirectWinner) setDirectConfirmOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-emerald-500/40 bg-[#0E111A] p-6 space-y-4 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Confirm Winner Announcement
                  </h3>
                  <p className="text-xs text-slate-400">
                    {directTour.title} · {directFormat.toUpperCase()} Head-to-Head
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingDirectWinner}
                onClick={() => setDirectConfirmOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3 text-xs">
              <div className="flex justify-between font-mono">
                <span className="text-slate-400">Matchup:</span>
                <span className="text-white font-semibold">
                  {activePair.sideA.teamName} vs {activePair.sideB.teamName}
                </span>
              </div>
              <div className="flex justify-between font-mono">
                <span className="text-slate-400">Declared Winner:</span>
                <span className="text-emerald-400 font-bold">
                  {directWinningName} (Side {selectedDirectSide})
                </span>
              </div>
              <div className="flex justify-between font-mono">
                <span className="text-slate-400">New Match Status:</span>
                <span className="text-[#00D4FF] font-bold">Completed · Move to History</span>
              </div>
              <div className="flex justify-between font-mono">
                <span className="text-slate-400">Winner Prize Pool:</span>
                <span className="text-emerald-400 font-bold">
                  {directResolvedPrize > 0 && !directNoPayout
                    ? formatINR(directResolvedPrize)
                    : '₹0 (Result Only)'}
                </span>
              </div>

              {directResolvedPrize > 0 ? (
                <label className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-[11px] text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={directNoPayout}
                    onChange={(e) => setDirectNoPayout(e.target.checked)}
                    className="mt-0.5 accent-amber-400"
                  />
                  <span>
                    Result Only (Skip Wallet Payout of {formatINR(directResolvedPrize)} — otherwise prize credits automatically to the winner&apos;s wallet).
                  </span>
                </label>
              ) : (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-[11px] text-emerald-200">
                  Result Confirmation Only: No automatic wallet payout configured on this tournament. Match moves to Match History Vault and clears active room credentials.
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1">Verification Note (Optional)</label>
                <input
                  type="text"
                  value={directNotes}
                  onChange={(e) => setDirectNotes(e.target.value)}
                  placeholder="e.g. Official result verified from custom room lobby"
                  className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white text-xs"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submittingDirectWinner}
                onClick={() => setDirectConfirmOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#171C28] text-slate-300 hover:text-white border border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingDirectWinner}
                onClick={() => void handleAnnounceDirectWinnerConfirm()}
                className="px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#06070B] text-xs font-extrabold flex items-center gap-1.5 shadow-lg disabled:opacity-50"
              >
                <Trophy className="h-4 w-4" />
                <span>{submittingDirectWinner ? 'Announcing...' : 'Confirm & Announce Winner'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. MATCH CARD WINNER CONFIRMATION MODAL */}
      {declareCtx && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!submittingDeclare) setDeclareCtx(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#00D4FF]/40 bg-[#0E111A] p-6 space-y-4 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#00D4FF]/15 border border-[#00D4FF]/40 flex items-center justify-center text-[#00D4FF]">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">Confirm Direct Winner Declaration</h3>
                  <p className="text-xs text-slate-400">
                    Declaring Side {declareCtx.winningSide} winner for &ldquo;{declareCtx.match.title}&rdquo;
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeclareCtx(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-slate-400">Winning Side:</span>
                <span className="text-white font-bold">
                  {declareCtx.winningSide === 'A' ? declareCtx.match.sideA?.teamName : declareCtx.match.sideB?.teamName}
                </span>
              </div>
              <div className="flex justify-between text-xs font-mono">
                <span className="text-slate-400">Match Status:</span>
                <span className="text-emerald-400 font-bold">Completed</span>
              </div>

              {declareCtx.noPayout ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-[11px] text-emerald-200">
                  Direct Result Confirmation Only — No wallet or payment transaction will be created.
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Winner Prize:</span>
                    <span className="text-emerald-400 font-bold">{formatINR(declareCtx.match.winnerPrize || 0)}</span>
                  </div>
                  <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-300">Exact Wallet Credits Breakdown:</p>
                    {(() => {
                      try {
                        const winningSideData =
                          declareCtx.winningSide === 'A'
                            ? declareCtx.match.sideA!
                            : declareCtx.match.sideB!;
                        const shares = computeH2HPayoutShares({
                          winningSide: winningSideData,
                          winnerPrize: declareCtx.match.winnerPrize || 0,
                          distributionRule: (declareCtx.match.prizeDistributionRule || 'CAPTAIN_FULL') as WinningBeneficiaryMode,
                        });
                        return shares.map((s, idx) => (
                          <div key={idx} className="flex justify-between text-xs font-mono text-emerald-300 bg-[#0D1017] p-2 rounded">
                            <span>{s.ign} ({s.ffUid})</span>
                            <strong className="font-bold">{formatINR(s.amount)}</strong>
                          </div>
                        ));
                      } catch (err) {
                        return (
                          <p className="text-red-400 text-xs">
                            {err instanceof Error ? err.message : 'Invalid payout shares'}
                          </p>
                        );
                      }
                    })()}
                  </div>
                </>
              )}

              <div>
                <label className="block text-slate-400 mb-1">Admin Notes (Optional)</label>
                <input
                  type="text"
                  value={declareNotes}
                  onChange={(e) => setDeclareNotes(e.target.value)}
                  placeholder="e.g. Verified via custom lobby result screenshot"
                  className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white text-xs"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submittingDeclare}
                onClick={() => setDeclareCtx(null)}
                className="px-4 py-2 rounded-lg bg-[#171C28] text-slate-300 hover:text-white border border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingDeclare}
                onClick={(e) => void handleDeclareWinnerSubmit(e)}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg"
              >
                <Trophy className="h-4 w-4" />
                <span>
                  {submittingDeclare
                    ? 'Saving...'
                    : declareCtx.noPayout
                    ? 'Confirm & Announce Winner'
                    : 'Confirm Winner & Credit Wallets'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. SAFE MIGRATION PREVIEW MODAL */}
      {migrationModalOpen && migrationReport && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setMigrationModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-[#00D4FF]/40 bg-[#0E111A] p-6 space-y-4 shadow-2xl relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2.5">
                <RefreshCw className="h-5 w-5 text-[#00D4FF]" />
                <h3 className="font-display text-xl font-bold text-white">Safe Historical Migration &amp; Audit Report</h3>
              </div>
              <button
                type="button"
                onClick={() => setMigrationModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
              <div className="rounded bg-[#06070B] p-3">
                <p className="text-slate-400 text-[10px]">Total Tournaments</p>
                <p className="text-white font-bold text-base">{migrationReport.totalTournaments}</p>
              </div>
              <div className="rounded bg-[#06070B] p-3">
                <p className="text-slate-400 text-[10px]">Legacy MVP Tours</p>
                <p className="text-[#A855F7] font-bold text-base">{migrationReport.legacyMvpTournamentsCount}</p>
              </div>
              <div className="rounded bg-[#06070B] p-3">
                <p className="text-slate-400 text-[10px]">Head-to-Head Matches</p>
                <p className="text-[#00D4FF] font-bold text-base">{migrationReport.h2hMatchesCount}</p>
              </div>
              <div className="rounded bg-[#06070B] p-3">
                <p className="text-slate-400 text-[10px]">Standard Matches</p>
                <p className="text-emerald-400 font-bold text-base">{migrationReport.standardMatchesCount}</p>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#06070B] p-4">
              <p className="font-semibold text-white">Non-Destructive Migration Guarantees:</p>
              <ul className="space-y-1.5 text-slate-300 text-xs">
                {(migrationReport.safetyGuarantees || []).map((g: string, idx: number) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const dataStr =
                    'data:text/json;charset=utf-8,' +
                    encodeURIComponent(JSON.stringify(migrationReport, null, 2));
                  const downloadAnchor = document.createElement('a');
                  downloadAnchor.setAttribute('href', dataStr);
                  downloadAnchor.setAttribute('download', `booyah_h2h_migration_audit_${Date.now()}.json`);
                  document.body.appendChild(downloadAnchor);
                  downloadAnchor.click();
                  downloadAnchor.remove();
                  onNotify('Migration audit report downloaded successfully as JSON.');
                }}
                className="px-4 py-2 rounded-lg bg-[#171C28] text-slate-300 hover:text-white border border-white/10 text-xs font-semibold"
              >
                Download Audit JSON
              </button>
              <button
                type="button"
                disabled={migratingLoading}
                onClick={() => void handleApplyMigration()}
                className="px-5 py-2 rounded-lg bg-[#00D4FF] hover:bg-[#38BDF8] text-[#06070B] text-xs font-extrabold flex items-center gap-1.5 shadow-lg"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${migratingLoading ? 'animate-spin' : ''}`} />
                <span>{migratingLoading ? 'Applying Migration Tags...' : 'Apply Additive Tags & Locks'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
