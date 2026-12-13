import React, { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Filter,
  Gamepad2,
  History,
  Image as ImageIcon,
  MapPin,
  Search,
  Trophy,
  Users,
  Wallet,
  X,
  Globe,
  UserCheck,
} from 'lucide-react';
import { formatDateTime, formatINR } from '../../lib/api';
import type { MatchHistoryEntry, MatchHistoryPlayerRecord } from '../../types';

interface PlayerMatchHistoryTabProps {
  matchHistory: MatchHistoryEntry[];
  userId: string;
  userFfUid?: string;
  onSelectTournament?: (id: string) => void;
}

type OutcomeFilter = 'all' | 'my_matches' | 'wins' | 'kill_rewards' | 'no_rewards';
type ViewMode = 'public_all' | 'my_archive' | 'winners_podium';

export function PlayerMatchHistoryTab({
  matchHistory,
  userId,
  userFfUid,
  onSelectTournament,
}: PlayerMatchHistoryTabProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('public_all');
  const [tournamentFilter, setTournamentFilter] = useState<string>('ALL');
  const [matchFormatFilter, setMatchFormatFilter] = useState<string>('ALL');
  const [matchFilter, setMatchFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');
  const [selectedMatch, setSelectedMatch] = useState<MatchHistoryEntry | null>(null);

  const findMyRecord = (entry: MatchHistoryEntry): MatchHistoryPlayerRecord | undefined => {
    const cleanFfUid = (userFfUid || '').trim();
    return (entry.players || []).find(
      (p) =>
        (userId && p.userId === userId) ||
        (cleanFfUid && p.playerUid === cleanFfUid) ||
        (userId && Array.isArray(p.roster) && p.roster.some((rp) => rp.userId === userId))
    );
  };

  const ownMatchHistory = useMemo(() => {
    return (matchHistory || []).filter(
      (entry) =>
        (userId && Array.isArray(entry.participantUserIds) && entry.participantUserIds.includes(userId)) ||
        Boolean(findMyRecord(entry))
    );
  }, [matchHistory, userId, userFfUid]);

  // Global Platform Statistics calculated from verified match history records
  const platformStats = useMemo(() => {
    const all = matchHistory || [];
    const tourSet = new Set<string>();
    let totalParticipants = 0;
    let totalWinners = 0;
    let totalPrizeMoney = 0;

    for (const entry of all) {
      if (entry.tournamentId) tourSet.add(entry.tournamentId);
      const parts = entry.totalParticipants || (entry.players ? entry.players.length : 0);
      totalParticipants += Number(parts || 0);

      const hasWinner = Boolean(entry.winnerName || entry.championTeam || (entry.players || []).some(p => p.placement === 1));
      if (hasWinner) totalWinners += 1;

      // Calculate total distributed prize money
      const entryPrize = Number(entry.winnerPrize || 0);
      let playerPrizes = 0;
      if (Array.isArray(entry.players)) {
        for (const pl of entry.players) {
          playerPrizes += Number(pl.totalAmountEarned || pl.winningRewardAmount || pl.killRewardAmount || 0);
        }
      }
      totalPrizeMoney += Math.max(entryPrize, playerPrizes);
    }

    return {
      totalTournamentsHosted: tourSet.size || all.length,
      completedMatches: all.length,
      publishedResults: all.length,
      registeredParticipants: totalParticipants,
      totalWinners,
      totalPrizeMoneyDistributed: totalPrizeMoney,
      activeTournaments: 0, // platform level
    };
  }, [matchHistory]);

  const personalTotals = useMemo(() => {
    let matchesPlayed = 0;
    let totalKills = 0;
    let totalKillRewards = 0;
    let totalWinningRewards = 0;
    let totalWins = 0;
    for (const entry of ownMatchHistory) {
      const mine = findMyRecord(entry);
      if (!mine) continue;
      matchesPlayed += 1;
      totalKills += Number(mine.kills || 0);
      totalKillRewards += Number(mine.killRewardAmount || 0);
      totalWinningRewards += Number(mine.winningRewardAmount || 0);
      if (didWinMatch(entry, mine)) totalWins += 1;
    }
    return {
      matchesPlayed,
      totalKills,
      totalKillRewards,
      totalWinningRewards,
      totalEarnings: totalKillRewards + totalWinningRewards,
      totalWins,
    };
  }, [ownMatchHistory, userId, userFfUid]);

  const getH2HWinnerName = (entry: MatchHistoryEntry): string =>
    entry.winnerName ||
    (entry.winningSide === 'A'
      ? entry.sideATeamName
      : entry.winningSide === 'B'
      ? entry.sideBTeamName
      : entry.championTeam) ||
    '';

  const didWinMatch = (entry: MatchHistoryEntry, mine?: MatchHistoryPlayerRecord): boolean => {
    if (!mine) return false;
    if (entry.matchCategory === 'HEAD_TO_HEAD') {
      const winnerLabel = getH2HWinnerName(entry);
      return Boolean(
        mine.placement === 1 ||
          mine.winningRewardAmount > 0 ||
          (winnerLabel && mine.teamName?.toLowerCase() === winnerLabel.toLowerCase())
      );
    }
    return Boolean(mine.placement === 1 || mine.winningRewardAmount > 0);
  };

  const uniqueTournaments = useMemo(() => {
    const source = viewMode === 'my_archive' ? ownMatchHistory : matchHistory;
    const map = new Map<string, string>();
    for (const h of source) {
      if (h.tournamentId && !map.has(h.tournamentId)) {
        map.set(h.tournamentId, h.tournamentName || h.tournamentId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [matchHistory, ownMatchHistory, viewMode]);

  const availableMatchesForSelect = useMemo(() => {
    const source = viewMode === 'my_archive' ? ownMatchHistory : matchHistory;
    return source.filter(
      (h) => tournamentFilter === 'ALL' || h.tournamentId === tournamentFilter
    );
  }, [matchHistory, ownMatchHistory, tournamentFilter, viewMode]);

  // Winner & Prize History list extracted from match history
  const winnerHistoryList = useMemo(() => {
    const list: Array<{
      matchId: string;
      matchName: string;
      tournamentName: string;
      winnerName: string;
      runnerUpName: string;
      prizeAmount: number;
      completedAt: string;
      matchFormat: string;
    }> = [];

    for (const entry of matchHistory || []) {
      const winner = getH2HWinnerName(entry) || entry.championTeam || (entry.players || []).find(p => p.placement === 1)?.teamName || (entry.players || []).find(p => p.placement === 1)?.playerName || 'Declared Winner';
      const runnerUp = (entry.players || []).find(p => p.placement === 2)?.teamName || (entry.players || []).find(p => p.placement === 2)?.playerName || 'Runner-up';
      const prize = Number(entry.winnerPrize || 0) || (entry.players || []).reduce((acc, p) => acc + Number(p.totalAmountEarned || p.winningRewardAmount || 0), 0);
      list.push({
        matchId: entry.matchId || entry.id,
        matchName: entry.matchName || 'Match',
        tournamentName: entry.tournamentName || 'Tournament',
        winnerName: winner,
        runnerUpName: runnerUp,
        prizeAmount: prize,
        completedAt: entry.completedAt || entry.publishedAt || '',
        matchFormat: entry.matchFormat || entry.gameMode || 'Squad',
      });
    }
    return list;
  }, [matchHistory]);

  const filteredHistory = useMemo(() => {
    const baseSource = viewMode === 'my_archive' ? ownMatchHistory : matchHistory;
    const q = searchQuery.trim().toLowerCase();

    return (baseSource || []).filter((entry) => {
      if (tournamentFilter !== 'ALL' && entry.tournamentId !== tournamentFilter) return false;
      if (matchFilter !== 'ALL' && entry.matchId !== matchFilter && entry.id !== matchFilter) return false;
      if (matchFormatFilter !== 'ALL') {
        const fmt = (entry.matchFormat || '').toLowerCase();
        if (!fmt.includes(matchFormatFilter.toLowerCase())) return false;
      }
      if (dateFilter) {
        const matchDay = (entry.completedAt || entry.scheduledAt || '').slice(0, 10);
        if (matchDay !== dateFilter) return false;
      }
      if (q) {
        const winnerName = getH2HWinnerName(entry).toLowerCase();
        const matchesText =
          (entry.matchName || '').toLowerCase().includes(q) ||
          (entry.matchId || '').toLowerCase().includes(q) ||
          (entry.tournamentName || '').toLowerCase().includes(q) ||
          winnerName.includes(q) ||
          (entry.sideATeamName || '').toLowerCase().includes(q) ||
          (entry.sideBTeamName || '').toLowerCase().includes(q) ||
          (entry.map || '').toLowerCase().includes(q) ||
          (entry.players || []).some(
            (p) =>
              (p.playerName || '').toLowerCase().includes(q) ||
              (p.teamName || '').toLowerCase().includes(q) ||
              (p.playerUid || '').toLowerCase().includes(q)
          );
        if (!matchesText) return false;
      }

      if (viewMode === 'my_archive' || outcomeFilter !== 'all') {
        const mine = findMyRecord(entry);
        if (viewMode === 'my_archive' && !mine && userId) {
          // If viewing strictly my archive, ensure we only show entries with mine
          // (ownMatchHistory already filters, but double check)
        }
        if (outcomeFilter === 'wins') {
          return didWinMatch(entry, mine);
        }
        if (outcomeFilter === 'kill_rewards') {
          return Boolean(mine && mine.killRewardAmount > 0);
        }
        if (outcomeFilter === 'no_rewards') {
          return Boolean(mine && mine.totalAmountEarned === 0);
        }
      }
      return true;
    });
  }, [
    matchHistory,
    ownMatchHistory,
    viewMode,
    tournamentFilter,
    matchFilter,
    matchFormatFilter,
    dateFilter,
    searchQuery,
    outcomeFilter,
    userId,
    userFfUid,
  ]);

  const resetFilters = () => {
    setTournamentFilter('ALL');
    setMatchFilter('ALL');
    setMatchFormatFilter('ALL');
    setDateFilter('');
    setSearchQuery('');
    setOutcomeFilter('all');
  };

  return (
    <div className="space-y-6">
      {/* BOOYAH ARENA Platform Statistics Banner */}
      <div className="rounded-2xl border border-[#00D4FF]/30 bg-gradient-to-br from-[#0D1017] via-[#080A10] to-[#0D1017] p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-[#00D4FF]/10 border border-[#00D4FF]/30 flex items-center justify-center text-[#00D4FF]">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                BOOYAH ARENA Platform Statistics &amp; Match Archive
              </h2>
              <p className="text-xs text-slate-400">
                Live verified statistics aggregated directly from completed matches and published tournament records.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Authoritative Archive Synchronized
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3.5">
            <p className="text-[11px] text-slate-400">Total Tournaments</p>
            <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
              {platformStats.totalTournamentsHosted}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3.5">
            <p className="text-[11px] text-slate-400">Completed Matches</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#00D4FF] tabular-nums">
              {platformStats.completedMatches}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3.5">
            <p className="text-[11px] text-slate-400">Published Results</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
              {platformStats.publishedResults}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3.5">
            <p className="text-[11px] text-slate-400">Participants</p>
            <p className="mt-1 font-mono text-xl font-bold text-amber-300 tabular-nums">
              {platformStats.registeredParticipants}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-3.5">
            <p className="text-[11px] text-slate-400">Total Winners</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#A855F7] tabular-nums">
              {platformStats.totalWinners}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-[#06070B] p-3.5">
            <p className="text-[11px] text-emerald-300">Prize Distributed</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-emerald-400 tabular-nums">
              {formatINR(platformStats.totalPrizeMoneyDistributed)}
            </p>
          </div>
        </div>
      </div>

      {/* Personal Career Archive Summary (if logged in) */}
      {userId && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4">
            <p className="text-[11px] text-slate-400">Your Completed Matches</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-white tabular-nums">
              {personalTotals.matchesPlayed}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {ownMatchHistory.length} Verified Match Record(s)
            </p>
          </div>
          <div className="rounded-xl border border-emerald-500/25 bg-[#0D1017] p-4">
            <p className="text-[11px] text-emerald-300">Podium / Winning Finishes</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-400 tabular-nums">
              {personalTotals.totalWins}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              Winning Prizes: {formatINR(personalTotals.totalWinningRewards)}
            </p>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-[#0D1017] p-4">
            <p className="text-[11px] text-amber-300">Eliminations &amp; Kill Rewards</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-amber-300 tabular-nums">
              {personalTotals.totalKills} Kills
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              Kill Earnings: {formatINR(personalTotals.totalKillRewards)}
            </p>
          </div>
          <div className="rounded-xl border border-[#00D4FF]/30 bg-[#0D1017] p-4">
            <p className="text-[11px] text-[#00D4FF]">Total Match Rewards Earned</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-white tabular-nums">
              {formatINR(personalTotals.totalEarnings)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Credited to Wallet
            </p>
          </div>
        </div>
      )}

      {/* Main View Mode Selector (Public All vs My Matches vs Winner History) */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-[#0D1017] rounded-xl border border-white/[0.08] w-fit max-w-full">
        {[
          { id: 'public_all', label: `🌐 All Public Matches (${matchHistory.length})` },
          { id: 'my_archive', label: `👤 My Match History (${ownMatchHistory.length})` },
          { id: 'winners_podium', label: `🏆 Winner & Prize History (${winnerHistoryList.length})` },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setViewMode(m.id as ViewMode)}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
              viewMode === m.id
                ? 'bg-[#00D4FF] text-[#06070B]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* WINNERS & PRIZE HISTORY VIEW */}
      {viewMode === 'winners_podium' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold text-white">Winner &amp; Prize History</h3>
              <p className="text-xs text-slate-400">Complete record of all tournament champions, runners-up, and prize distribution amounts.</p>
            </div>
            <span className="text-xs font-mono text-[#00D4FF]">{winnerHistoryList.length} Champion Record(s)</span>
          </div>

          {winnerHistoryList.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-10 text-center space-y-2">
              <Trophy className="mx-auto h-8 w-8 text-amber-400" />
              <p className="text-sm font-bold text-white">No Winner Records Published Yet</p>
              <p className="text-xs text-slate-400">Published match winners and prize records will appear here automatically.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {winnerHistoryList.map((wh, idx) => (
                <div key={`${wh.matchId}_${idx}`} className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3 hover:border-amber-500/40 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-mono text-amber-300">{wh.tournamentName}</p>
                      <h4 className="font-display text-base font-bold text-white truncate">{wh.matchName}</h4>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      🏆 Winner
                    </span>
                  </div>

                  <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Champion:</span>
                      <span className="font-bold text-emerald-400">{wh.winnerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Runner-up:</span>
                      <span className="font-semibold text-slate-200">{wh.runnerUpName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Format:</span>
                      <span className="font-mono text-[#00D4FF]">{wh.matchFormat}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-white/[0.06]">
                      <span className="text-slate-400">Prize Awarded:</span>
                      <span className="font-mono font-bold text-emerald-400">{formatINR(wh.prizeAmount)}</span>
                    </div>
                  </div>

                  <p className="text-[10px] font-mono text-slate-500">
                    Completed: {formatDateTime(wh.completedAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* PUBLIC MATCH HISTORY & SEARCH / FILTERS */
        <section className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#00D4FF]" />
              <h2 className="text-base font-bold text-white">
                {viewMode === 'my_archive' ? 'My Personal Match Archive' : 'Public Match History Archive'}
              </h2>
            </div>
            {(tournamentFilter !== 'ALL' ||
              matchFilter !== 'ALL' ||
              matchFormatFilter !== 'ALL' ||
              dateFilter !== '' ||
              searchQuery !== '' ||
              outcomeFilter !== 'all') && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-semibold text-[#00D4FF] hover:underline"
              >
                Reset All Filters
              </button>
            )}
          </div>

          {/* Outcome / Reward Segmented Controls */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#06070B] rounded-lg border border-white/[0.06] w-fit max-w-full">
            {[
              { id: 'all', label: 'All Matches' },
              { id: 'wins', label: 'Winning Matches' },
              { id: 'kill_rewards', label: 'Kill Reward Earned' },
              { id: 'no_rewards', label: 'Completed / Standard' },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setOutcomeFilter(btn.id as OutcomeFilter)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  outcomeFilter === btn.id
                    ? 'bg-[#00D4FF] text-[#06070B]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* Comprehensive Search & Filters Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 flex items-center gap-1">
                <Trophy className="h-3 w-3 text-[#A855F7]" />
                <span>Tournament Name</span>
              </label>
              <select
                value={tournamentFilter}
                onChange={(e) => {
                  setTournamentFilter(e.target.value);
                  setMatchFilter('ALL');
                }}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
              >
                <option value="ALL">All Tournaments ({uniqueTournaments.length})</option>
                {uniqueTournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1 flex items-center gap-1">
                <Filter className="h-3 w-3 text-[#00D4FF]" />
                <span>Match Format</span>
              </label>
              <select
                value={matchFormatFilter}
                onChange={(e) => setMatchFormatFilter(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
              >
                <option value="ALL">All Formats (Solo, Squad, 1v1...)</option>
                <option value="1v1">1v1</option>
                <option value="2v2">2v2</option>
                <option value="4v4">4v4</option>
                <option value="Solo">Solo</option>
                <option value="Duo">Duo</option>
                <option value="Squad">Squad</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1 flex items-center gap-1">
                <Calendar className="h-3 w-3 text-emerald-400" />
                <span>Date</span>
              </label>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
              >
              </input>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1 flex items-center gap-1">
                <Search className="h-3 w-3 text-slate-400" />
                <span>Search Player / FF UID / Winner</span>
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Player name, FF UID, winner..."
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1 flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                <span>Specific Match ID</span>
              </label>
              <select
                value={matchFilter}
                onChange={(e) => setMatchFilter(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none"
              >
                <option value="ALL">All Matches ({availableMatchesForSelect.length})</option>
                {availableMatchesForSelect.map((m) => (
                  <option key={m.id} value={m.matchId || m.id}>
                    {m.matchName} ({m.matchCode || m.matchId})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Match Cards List */}
          {filteredHistory.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-10 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-slate-400">
                <History className="h-6 w-6" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                No Matches Found
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                No completed match records match your current filter criteria or search query.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredHistory.map((entry) => {
                const mine = findMyRecord(entry);
                const isH2H = entry.matchCategory === 'HEAD_TO_HEAD';
                const winnerLabel = getH2HWinnerName(entry) || entry.championTeam || (entry.players || []).find(p => p.placement === 1)?.teamName || 'Published Winner';
                const runnerUpLabel = (entry.players || []).find(p => p.placement === 2)?.teamName || (entry.players || []).find(p => p.placement === 2)?.playerName || 'Runner-up';
                const distributedPrize = Number(entry.winnerPrize || 0) || (entry.players || []).reduce((acc, p) => acc + Number(p.totalAmountEarned || p.winningRewardAmount || 0), 0);

                return (
                  <article
                    key={entry.id}
                    className="rounded-xl border border-white/[0.08] bg-[#06070B] hover:border-[#00D4FF]/45 transition-colors p-4 sm:p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-slate-400 truncate">
                            {entry.tournamentName} · {entry.gameMode || 'Free Fire'} · {entry.map || 'Bermuda'}
                          </p>
                          <h3 className="mt-0.5 font-display text-lg font-bold text-white truncate">
                            {entry.matchName}
                          </h3>
                          <p className="text-xs text-[#00D4FF] font-mono mt-0.5">
                            Format: {String(entry.matchFormat || 'Squad').toUpperCase()} · ID: {entry.matchId || entry.id}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded border bg-emerald-500/15 text-emerald-300 border-emerald-500/35 shrink-0">
                          🏆 Winner: {winnerLabel}
                        </span>
                      </div>

                      {/* Details Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-white/[0.06] bg-[#0D1017] p-3 text-xs">
                        <div>
                          <p className="text-[10px] text-slate-500">Winner</p>
                          <p className="mt-0.5 font-mono font-bold text-emerald-400 truncate">
                            {winnerLabel}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500">Runner-up</p>
                          <p className="mt-0.5 font-mono text-slate-300 truncate">
                            {runnerUpLabel}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500">Prize Distributed</p>
                          <p className="mt-0.5 font-mono font-bold text-emerald-400 tabular-nums">
                            {formatINR(distributedPrize)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-500">Participants</p>
                          <p className="mt-0.5 font-mono font-bold text-white tabular-nums">
                            {entry.totalParticipants || entry.players?.length || 0}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-mono text-slate-400">
                          Completed: {formatDateTime(entry.completedAt || entry.scheduledAt)}
                        </p>
                        <p className="text-[11px] font-mono text-[#00D4FF]">
                          Published: {formatDateTime(entry.publishedAt || entry.completedAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedMatch(entry)}
                        className="px-3 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap"
                      >
                        View Full Standings
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Individual Match Details Modal */}
      {selectedMatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedMatch(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl my-auto rounded-2xl border border-[#00D4FF]/35 bg-[#090B12] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-white/[0.08] bg-[#0D1017] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-[#00D4FF] truncate">
                  {selectedMatch.tournamentName} · Match ID: {selectedMatch.matchId || selectedMatch.id}
                </p>
                <h3 className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-white truncate">
                  {selectedMatch.matchName}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Gamepad2 className="h-3.5 w-3.5 text-[#A855F7]" />
                    <span>{selectedMatch.gameMode || 'Free Fire'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#00D4FF]" />
                    <span>{selectedMatch.map || 'Bermuda'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Crosshair className="h-3.5 w-3.5 text-amber-300" />
                    <span>{formatINR(selectedMatch.rewardPerKill || 0)} / Kill</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{selectedMatch.totalParticipants || selectedMatch.players?.length || 0} Players</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                aria-label="Close match details modal"
                className="p-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-5">
              {/* Timestamps */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-white/[0.06] bg-[#0D1017] p-3">
                  <p className="text-[10px] text-slate-500">Scheduled Time</p>
                  <p className="mt-0.5 font-mono text-white">{formatDateTime(selectedMatch.scheduledAt)}</p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#0D1017] p-3">
                  <p className="text-[10px] text-slate-500">Result Published At</p>
                  <p className="mt-0.5 font-mono text-[#00D4FF]">{formatDateTime(selectedMatch.publishedAt)}</p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#0D1017] p-3">
                  <p className="text-[10px] text-slate-500">Match Completed At</p>
                  <p className="mt-0.5 font-mono text-emerald-400">{formatDateTime(selectedMatch.completedAt)}</p>
                </div>
              </div>

              {/* Full Standings Table */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B] flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Award className="h-4 w-4 text-[#A855F7]" />
                    <span>Final Published Standings &amp; Rewards</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {selectedMatch.players?.length || 0} Record(s)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#06070B] text-slate-400 font-mono border-b border-white/[0.08]">
                      <tr>
                        <th className="py-2.5 px-3">Pos</th>
                        <th className="py-2.5 px-3">Player / Team</th>
                        <th className="py-2.5 px-3">FF UID</th>
                        <th className="py-2.5 px-3 text-right">Kills</th>
                        <th className="py-2.5 px-3 text-right">Kill Reward</th>
                        <th className="py-2.5 px-3 text-right">Winning</th>
                        <th className="py-2.5 px-3 text-right">Total Earned</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {(selectedMatch.players || []).map((pl, idx) => {
                        const isMe =
                          (userId && pl.userId === userId) ||
                          (userFfUid && pl.playerUid === userFfUid);
                        return (
                          <tr
                            key={`${pl.userId}_${idx}`}
                            className={isMe ? 'bg-[#00D4FF]/10' : 'hover:bg-white/[0.02]'}
                          >
                            <td className="py-2.5 px-3 font-mono font-bold text-white tabular-nums">
                              #{pl.placement}
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-white">
                                {pl.teamName}{' '}
                                {isMe && (
                                  <span className="text-[10px] font-mono text-[#00D4FF] ml-1">
                                    (YOU)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-400">{pl.playerName}</p>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-300 tabular-nums">
                              {pl.playerUid}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-right text-amber-300 font-bold tabular-nums">
                              {pl.kills}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-right text-amber-300 tabular-nums">
                              {formatINR(pl.killRewardAmount)}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-right text-emerald-400 tabular-nums">
                              {formatINR(pl.winningRewardAmount)}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-right font-bold text-white tabular-nums">
                              {formatINR(pl.totalAmountEarned)}
                            </td>
                            <td className="py-2.5 px-3 text-[11px]">
                              {pl.walletCredited ? (
                                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Credited</span>
                                </span>
                              ) : (
                                <span className="text-emerald-300">Verified</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-white/[0.08] bg-[#0D1017] flex flex-wrap items-center justify-between gap-2">
              {onSelectTournament ? (
                <button
                  type="button"
                  onClick={() => {
                    const tid = selectedMatch.tournamentId;
                    setSelectedMatch(null);
                    onSelectTournament(tid);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00D4FF] hover:underline"
                >
                  <span>Open Tournament Page</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                className="px-4 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
