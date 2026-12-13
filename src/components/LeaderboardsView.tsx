import { useEffect, useMemo, useState } from 'react';
import { Award, Trophy, Gamepad2, Flame, Users, CheckCircle2 } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import type {
  HistoricalRankingAuditData,
  LeaderboardEntry,
  MatchHistoryEntry,
  MostRegisteredPlayerEntry,
  Registration,
  Tournament,
  User,
} from '../types';

interface LeaderboardsViewProps {
  tournaments: Tournament[];
  topPlayers: User[];
  matchHistory?: MatchHistoryEntry[];
  allRegistrations?: Registration[];
  historicalRankings?: HistoricalRankingAuditData;
  onSelectTournament: (id: string) => void;
}

export function LeaderboardsView({
  tournaments,
  topPlayers,
  matchHistory = [],
  allRegistrations = [],
  historicalRankings,
  onSelectTournament,
}: LeaderboardsViewProps) {
  const [tab, setTab] = useState<'tournaments' | 'players' | 'most_played'>('most_played');
  const [selectedTourId, setSelectedTourId] = useState<string>(
    tournaments.find((t) => t.status === 'Live' || t.status === 'Completed')?.id ||
      tournaments[0]?.id ||
      ''
  );

  useEffect(() => {
    if (!selectedTourId && tournaments.length > 0) {
      const next =
        tournaments.find((t) => t.status === 'Live' || t.status === 'Completed')?.id ||
        tournaments[0]?.id ||
        '';
      if (next) setSelectedTourId(next);
    }
  }, [selectedTourId, tournaments]);

  const [board, setBoard] = useState<{
    entries: LeaderboardEntry[];
    mvp: { ign: string; teamName: string; kills: number; points: number } | null;
    tournament: Tournament | null;
  }>({ entries: [], mvp: null, tournament: null });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedTourId) return;
    let active = true;
    setLoading(true);
    apiFetch<{
      tournament: Tournament;
      leaderboard: {
        entries: LeaderboardEntry[];
        mvp: { ign: string; teamName: string; kills: number; points: number } | null;
      };
    }>(`/api/tournaments/${selectedTourId}`)
      .then((res) => {
        if (!active) return;
        setBoard({
          entries: res.leaderboard.entries,
          mvp: res.leaderboard.mvp,
          tournament: res.tournament,
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTourId]);

  // Top 10 Most Registered Players Calculation (synced with historicalRankings)
  const top10MostRegistered = useMemo<MostRegisteredPlayerEntry[]>(() => {
    if (historicalRankings?.top10?.length) {
      return historicalRankings.top10;
    }

    const playerMap = new Map<
      string,
      {
        userId: string;
        ign: string;
        avatarUrl: string;
        ffUid: string;
        matchesSet: Set<string>;
        confirmedCount: number;
        wins: number;
      }
    >();

    const getOrInit = (uid?: string, ffUid?: string, fallbackIgn?: string) => {
      const cleanUid = (uid || '').trim();
      const cleanFf = (ffUid || '').trim();
      if (!cleanUid && !cleanFf) return null;

      let p = cleanUid ? playerMap.get(cleanUid) : undefined;
      if (!p && cleanFf) {
        for (const pl of playerMap.values()) {
          if (pl.ffUid === cleanFf) { p = pl; break; }
        }
      }
      if (p) return p;

      const user = topPlayers.find(
        (u) => (cleanUid && (u.id === cleanUid || u.uid === cleanUid)) || (cleanFf && u.ffUid === cleanFf)
      );
      const newP = {
        userId: cleanUid || user?.id || cleanFf,
        ign: user?.ign || fallbackIgn || 'Player',
        avatarUrl: user?.avatarUrl || '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
        ffUid: cleanFf || user?.ffUid || '10000000',
        matchesSet: new Set<string>(),
        confirmedCount: Number(user?.stats?.matchesPlayed || 0),
        wins: Number(user?.stats?.wins || 0),
      };
      playerMap.set(newP.userId, newP);
      return newP;
    };

    for (const u of topPlayers) {
      getOrInit(u.id || u.uid, u.ffUid, u.ign);
    }

    for (const r of allRegistrations || []) {
      if (r.status === 'Cancelled' || r.status === 'Rejected') continue;
      const key = `tour_${r.tournamentId}`;
      const p = getOrInit(r.userId, r.captainUid, r.captainName || r.teamName);
      if (p) {
        p.matchesSet.add(key);
        if (r.status === 'Confirmed' || r.paymentStatus === 'Verified') p.confirmedCount += 1;
      }
    }

    for (const h of matchHistory || []) {
      const key = h.matchId || h.id;
      const winnerName = (h.winnerName || h.championTeam || '').toLowerCase();
      for (const pl of h.players || []) {
        const p = getOrInit(pl.userId, pl.playerUid, pl.playerName || pl.teamName);
        if (p) {
          p.matchesSet.add(key);
          p.confirmedCount += 1;
          if (
            pl.placement === 1 ||
            Number(pl.winningRewardAmount || 0) > 0 ||
            (winnerName && pl.teamName?.toLowerCase() === winnerName)
          ) {
            p.wins += 1;
          }
        }
      }
    }

    const distinct = Array.from(new Set(playerMap.values()));
    const list: MostRegisteredPlayerEntry[] = distinct.map((p) => {
      const totalRegisteredMatches = p.matchesSet.size;
      const totalConfirmedRegistrations = Math.max(p.confirmedCount, totalRegisteredMatches);
      const winRate =
        totalRegisteredMatches > 0 ? Math.round((p.wins / totalRegisteredMatches) * 100) : 0;
      return {
        rank: 0,
        userId: p.userId,
        playerName: p.ign,
        avatarUrl: p.avatarUrl,
        ffUid: p.ffUid,
        totalRegisteredMatches,
        totalConfirmedRegistrations,
        totalVerifiedWins: p.wins,
        winRate,
      };
    });

    list.sort((a, b) => {
      if (b.totalRegisteredMatches !== a.totalRegisteredMatches)
        return b.totalRegisteredMatches - a.totalRegisteredMatches;
      if (b.totalVerifiedWins !== a.totalVerifiedWins)
        return b.totalVerifiedWins - a.totalVerifiedWins;
      return b.totalConfirmedRegistrations - a.totalConfirmedRegistrations;
    });

    list.forEach((p, idx) => {
      p.rank = idx + 1;
    });
    return list.slice(0, 10);
  }, [historicalRankings, topPlayers, matchHistory, allRegistrations]);

  const registrationAnalytics = useMemo(() => {
    if (historicalRankings) {
      const top = historicalRankings.top10[0];
      return {
        totalMatches: historicalRankings.totalMatchesScanned,
        totalRegistrations: historicalRankings.totalRegistrationsFound,
        topPlayerName: top ? top.playerName : 'N/A',
        topPlayerRegistrations: top ? top.totalRegisteredMatches : 0,
      };
    }
    let totalRegs = (allRegistrations || []).length;
    for (const entry of matchHistory || []) {
      totalRegs += (entry.players || []).length;
    }
    const topPlayer = top10MostRegistered[0];
    return {
      totalMatches: (matchHistory || []).length,
      totalRegistrations: totalRegs,
      topPlayerName: topPlayer ? topPlayer.playerName : 'N/A',
      topPlayerRegistrations: topPlayer ? topPlayer.totalRegisteredMatches : 0,
    };
  }, [historicalRankings, matchHistory, allRegistrations, top10MostRegistered]);

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#00D4FF]">RANKINGS &amp; HALL OF FAME</p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-extrabold text-white">
            Circuit Leaderboards
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Verified tournament standings, player rankings, and the Top 10 Most Registered Players leaderboard.
          </p>
        </div>

        <div className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab('most_played')}
            className={`px-3 sm:px-4 py-2 text-xs font-bold rounded-md transition-colors text-center whitespace-nowrap ${
              tab === 'most_played'
                ? 'bg-gradient-to-r from-red-600 to-amber-500 text-white shadow-md'
                : 'text-amber-300 hover:text-white'
            }`}
          >
            🏆 Top 10 Most Registered
          </button>
          <button
            type="button"
            onClick={() => setTab('tournaments')}
            className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-md transition-colors text-center ${
              tab === 'tournaments' ? 'bg-[#00D4FF] text-[#06070B]' : 'text-slate-400 hover:text-white'
            }`}
          >
            Tournament Standings
          </button>
          <button
            type="button"
            onClick={() => setTab('players')}
            className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-md transition-colors text-center ${
              tab === 'players' ? 'bg-[#00D4FF] text-[#06070B]' : 'text-slate-400 hover:text-white'
            }`}
          >
            Player Rankings
          </button>
        </div>
      </div>

      {tab === 'tournaments' ? (
        <div className="space-y-6 min-w-0">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <select
              value={selectedTourId}
              onChange={(e) => setSelectedTourId(e.target.value)}
              className="w-full md:w-auto md:max-w-md max-w-full truncate rounded-md border border-white/15 bg-[#0D1017] px-3.5 py-2.5 text-sm text-white focus:border-[#00D4FF] focus:outline-none min-h-[40px]"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.status} · {t.mode})
                </option>
              ))}
            </select>

            {board.tournament && (
              <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 text-xs text-slate-400">
                <span className="break-words">Tie-Breaker Order: {board.tournament.tieBreakers.join(' → ')}</span>
                <button
                  type="button"
                  onClick={() => onSelectTournament(board.tournament!.id)}
                  className="w-auto self-start sm:self-auto px-3 py-1.5 text-xs font-semibold text-white bg-[#171C28] border border-white/15 rounded-md hover:border-[#00D4FF] text-center whitespace-nowrap"
                >
                  Open Tournament Page
                </button>
              </div>
            )}
          </div>

          {board.mvp && (
            <div className="rounded-xl border border-[#A855F7]/30 bg-[#0D1017] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="h-10 w-10 rounded-lg bg-[#A855F7]/15 border border-[#A855F7]/40 flex items-center justify-center">
                  <Award className="h-5 w-5 text-[#A855F7]" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#A855F7]">TOURNAMENT MVP</p>
                  <p className="font-display text-2xl font-bold text-white">
                    {board.mvp.ign} <span className="text-sm font-sans font-normal text-slate-400">({board.mvp.teamName})</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-6 font-mono">
                <div>
                  <p className="text-xs text-slate-400">Eliminations</p>
                  <p className="text-lg font-bold text-white tabular-nums">{board.mvp.kills}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Total Points</p>
                  <p className="text-lg font-bold text-[#00D4FF] tabular-nums">{board.mvp.points}</p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden min-w-0">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-400">Calculating standings...</div>
            ) : board.entries.length === 0 ? (
              <div className="p-8 sm:p-10 text-center text-sm text-slate-400">
                No verified matches recorded for this tournament yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#090B10] text-xs text-slate-400">
                      <th className="py-3 px-4 font-medium">Rank</th>
                      <th className="py-3 px-4 font-medium">Team / Player</th>
                      <th className="py-3 px-4 font-medium text-right">Slot</th>
                      <th className="py-3 px-4 font-medium text-right">Matches</th>
                      <th className="py-3 px-4 font-medium text-right">Booyahs</th>
                      <th className="py-3 px-4 font-medium text-right">Kills</th>
                      <th className="py-3 px-4 font-medium text-right">Kill Pts</th>
                      <th className="py-3 px-4 font-medium text-right">Pos Pts</th>
                      <th className="py-3 px-4 font-medium text-right">Total Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {board.entries.map((e, i) => (
                      <tr key={e.registrationId} className="hover:bg-white/[0.02]">
                        <td className="py-3.5 px-4 font-mono font-bold text-white tabular-nums">
                          #{i + 1}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-white">{e.teamName}</p>
                          <p className="text-xs text-slate-400">{e.ign}</p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-right text-slate-400 tabular-nums">
                          {e.slotNumber ?? '-'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                          {e.matchesPlayed}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-right text-emerald-400 font-semibold tabular-nums">
                          {e.wins}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-right text-slate-200 tabular-nums">
                          {e.totalKills}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                          {e.killPoints}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                          {e.positionPoints}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-right font-bold text-[#00D4FF] tabular-nums">
                          {e.totalPoints}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : tab === 'most_played' ? (
        /* 🏆 TOP 10 MOST REGISTERED PLAYERS LEADERBOARD */
        <div className="space-y-6">
          <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-[#0D1017] to-[#0D1017] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-xl">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                <Trophy className="h-6 w-6" />
              </div>
              <div>
                <span className="text-xs font-mono font-bold text-amber-400 tracking-wider uppercase">
                  🏆 TOP 10 MOST REGISTERED PLAYERS
                </span>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white mt-0.5">
                  Most Registered Players Hall of Fame
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ranked by total historical tournament &amp; match registrations · Tie-breaker: Highest verified wins.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
              Top 10 Active Circuit
            </span>
          </div>

          {/* Registration & Match History Analytics Summary */}
          <div className="rounded-xl border border-amber-500/30 bg-[#0D1017] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p className="text-[11px] text-slate-400">Total Historical Matches</p>
              <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                {registrationAnalytics.totalMatches} Matches
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Total Player Registrations</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#00D4FF] tabular-nums">
                {registrationAnalytics.totalRegistrations} Registrations
              </p>
            </div>
            <div>
              <p className="text-[11px] text-amber-300 font-semibold">Most Registered Player</p>
              <p className="mt-1 font-display text-base font-bold text-amber-400 truncate">
                {registrationAnalytics.topPlayerName} <span className="font-mono text-xs text-white">({registrationAnalytics.topPlayerRegistrations} बार रजिस्टर)</span>
              </p>
            </div>
          </div>

          {top10MostRegistered.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-12 text-center space-y-3">
              <Gamepad2 className="mx-auto h-10 w-10 text-slate-500" />
              <h3 className="font-display text-lg font-bold text-white">No Registration Records Yet</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Historical tournament &amp; match registrations will automatically populate the Top 10 Most Registered Players leaderboard.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {top10MostRegistered.map((player) => {
                const rank = player.rank;
                const isGold = rank === 1;
                const isSilver = rank === 2;
                const isBronze = rank === 3;

                return (
                  <div
                    key={player.userId || player.ffUid}
                    className={`rounded-xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 transition-all ${
                      isGold
                        ? 'border-amber-500/60 bg-gradient-to-r from-amber-500/20 via-[#0D1017] to-[#0D1017] shadow-lg shadow-amber-500/10'
                        : isSilver
                        ? 'border-slate-300/50 bg-gradient-to-r from-slate-300/15 via-[#0D1017] to-[#0D1017]'
                        : isBronze
                        ? 'border-amber-700/50 bg-gradient-to-r from-amber-700/20 via-[#0D1017] to-[#0D1017]'
                        : 'border-white/[0.08] bg-[#0D1017] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div
                        className={`h-10 w-10 sm:h-12 sm:w-12 rounded-xl flex items-center justify-center font-display font-extrabold text-base sm:text-lg shrink-0 ${
                          isGold
                            ? 'bg-amber-500 text-[#06070B] shadow-md shadow-amber-500/30'
                            : isSilver
                            ? 'bg-slate-300 text-[#06070B]'
                            : isBronze
                            ? 'bg-amber-700 text-white'
                            : 'bg-white/10 text-white font-mono'
                        }`}
                      >
                        {isGold ? '🥇' : isSilver ? '🥈' : isBronze ? '🥉' : `#${rank}`}
                      </div>

                      <img
                        src={player.avatarUrl}
                        alt={player.playerName}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 sm:h-14 sm:w-14 rounded-xl object-cover border border-white/15 shrink-0"
                      />

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                            {player.playerName}
                          </h3>
                          {isGold && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              #1 Most Registered
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-400 mt-0.5">
                          Free Fire UID: <span className="text-white">{player.ffUid}</span> ·{' '}
                          <span className="text-amber-300 font-semibold">
                            {player.totalConfirmedRegistrations} Confirmed Registrations
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-6 sm:gap-8 font-mono">
                      <div className="text-right">
                        <p className="text-[11px] text-slate-400">Registered Matches</p>
                        <p className="text-lg sm:text-xl font-extrabold text-[#00D4FF] tabular-nums">
                          {player.totalRegisteredMatches}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-400">Confirmed Regs</p>
                        <p className="text-lg sm:text-xl font-extrabold text-amber-400 tabular-nums">
                          {player.totalConfirmedRegistrations}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-400">Verified Wins</p>
                        <p className="text-lg sm:text-xl font-extrabold text-emerald-400 tabular-nums">
                          {player.totalVerifiedWins}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-400">Win Rate</p>
                        <p className="text-lg sm:text-xl font-extrabold text-[#A855F7] tabular-nums">
                          {player.winRate}%
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#090B10] text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Rank</th>
                  <th className="py-3 px-4 font-medium">Player</th>
                  <th className="py-3 px-4 font-medium">Free Fire UID</th>
                  <th className="py-3 px-4 font-medium">Rank Tier</th>
                  <th className="py-3 px-4 font-medium text-right">Matches</th>
                  <th className="py-3 px-4 font-medium text-right">Booyahs</th>
                  <th className="py-3 px-4 font-medium text-right">Kills</th>
                  <th className="py-3 px-4 font-medium text-right">Career Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {topPlayers.map((p, idx) => (
                  <tr key={p.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-mono font-bold text-white tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={p.avatarUrl}
                          alt={p.ign}
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded object-cover border border-white/10"
                        />
                        <div>
                          <p className="font-semibold text-white">{p.ign}</p>
                          <p className="text-xs font-mono text-slate-500">{p.booyahId}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-300 tabular-nums">
                      {p.ffUid}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A855F7]">
                        <Trophy className="h-3.5 w-3.5" />
                        <span>{p.rankLevel}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                      {p.stats.matchesPlayed}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-emerald-400 font-semibold tabular-nums">
                      {p.stats.wins}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-slate-200 tabular-nums">
                      {p.stats.kills}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right font-bold text-[#00D4FF] tabular-nums">
                      {p.stats.totalPoints}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
