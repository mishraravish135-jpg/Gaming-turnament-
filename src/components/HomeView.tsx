import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  DoorOpen,
  ExternalLink,
  Gamepad2,
  History,
  Instagram,
  Lock,
  Megaphone,
  PlusCircle,
  Radio,
  Shield,
  Shuffle,
  Star,
  Swords,
  Ticket,
  Trophy,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatDateTime, formatINR } from '../lib/api';
import type {
  AdSenseSettings,
  Announcement,
  GameModuleConfig,
  HistoricalRankingAuditData,
  LeaderboardEntry,
  MatchHistoryEntry,
  MatchPairing,
  MostRegisteredPlayerEntry,
  PaymentSettings,
  PublicMatch,
  Registration,
  SlotBoardEntry,
  SponsorMatch,
  SupportSettings,
  SystemStatusBanner,
  Tournament,
  User,
} from '../types';
import { AdSenseSlot } from './AdSenseSlot';
import { Countdown } from './Countdown';
import { CertificateModal } from './CertificateModal';
import { TournamentCard } from './TournamentCard';

export interface OverviewData {
  counters: {
    totalPlayers: number;
    totalTournaments: number;
    liveTournaments: number;
    totalPrizePool: number;
  };
  tournaments: Tournament[];
  topPlayers: User[];
  featuredWinners: {
    tournamentId: string;
    tournamentTitle: string;
    mode: string;
    prizePool: number;
    completedAt: string;
    topThree: LeaderboardEntry[];
    mvp: { ign: string; teamName: string; kills: number; points: number; userId: string } | null;
  }[];
  announcements: Announcement[];
  matchPairings?: MatchPairing[];
  slotBoard?: SlotBoardEntry[];
  publicMatches?: PublicMatch[];
  matchHistory?: MatchHistoryEntry[];
  sponsorMatches?: SponsorMatch[];
  supportSettings?: SupportSettings;
  paymentSettings?: PaymentSettings;
  adsenseSettings?: AdSenseSettings;
  gameModules?: GameModuleConfig[];
  systemStatus?: SystemStatusBanner;
  historicalRankings?: HistoricalRankingAuditData;
  allRegistrations?: Registration[];
}

interface HomeViewProps {
  overview: OverviewData | null;
  loading: boolean;
  onSelectTournament: (id: string, slotNumber?: number) => void;
  onJoinTournament?: (tournament: Tournament, slotNumber?: number) => void;
  onBrowseTournaments: () => void;
  onOpenLeaderboards: () => void;
  onOpenSponsorMatches?: () => void;
}

export function HomeView({
  overview,
  loading,
  onSelectTournament,
  onJoinTournament,
  onBrowseTournaments,
  onOpenLeaderboards,
  onOpenSponsorMatches,
}: HomeViewProps) {
  const [slotDrawerOpen, setSlotDrawerOpen] = useState(true);
  const [slotTourId, setSlotTourId] = useState<string>('');
  const [selectedGameId, setSelectedGameId] = useState<string>('freefire');
  const [certData, setCertData] = useState<{
    tournamentTitle: string;
    tournamentId: string;
    winnerName: string;
    captainIgn: string;
    rankLabel: string;
    totalPoints: number;
    totalKills: number;
    prizeAmount: number;
  } | null>(null);

  const top10MostRegistered = useMemo<MostRegisteredPlayerEntry[]>(() => {
    if (overview?.historicalRankings?.top10?.length) {
      return overview.historicalRankings.top10;
    }
    const matchHistory = overview?.matchHistory || [];
    const topPlayers = overview?.topPlayers || [];
    const allRegs = overview?.allRegistrations || [];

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

      const user = topPlayers.find(u => (cleanUid && (u.id === cleanUid || u.uid === cleanUid)) || (cleanFf && u.ffUid === cleanFf));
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

    for (const r of allRegs) {
      if (r.status === 'Cancelled' || r.status === 'Rejected') continue;
      const key = `tour_${r.tournamentId}`;
      const p = getOrInit(r.userId, r.captainUid, r.captainName || r.teamName);
      if (p) {
        p.matchesSet.add(key);
        if (r.status === 'Confirmed' || r.paymentStatus === 'Verified') p.confirmedCount += 1;
      }
    }

    for (const h of matchHistory) {
      const key = h.matchId || h.id;
      const winnerName = (h.winnerName || h.championTeam || '').toLowerCase();
      for (const pl of h.players || []) {
        const p = getOrInit(pl.userId, pl.playerUid, pl.playerName || pl.teamName);
        if (p) {
          p.matchesSet.add(key);
          p.confirmedCount += 1;
          if (pl.placement === 1 || Number(pl.winningRewardAmount || 0) > 0 || (winnerName && pl.teamName?.toLowerCase() === winnerName)) {
            p.wins += 1;
          }
        }
      }
    }

    const distinct = Array.from(new Set(playerMap.values()));
    const list: MostRegisteredPlayerEntry[] = distinct.map(p => {
      const totalRegisteredMatches = p.matchesSet.size;
      const totalConfirmedRegistrations = Math.max(p.confirmedCount, totalRegisteredMatches);
      const winRate = totalRegisteredMatches > 0 ? Math.round((p.wins / totalRegisteredMatches) * 100) : 0;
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
      if (b.totalRegisteredMatches !== a.totalRegisteredMatches) return b.totalRegisteredMatches - a.totalRegisteredMatches;
      if (b.totalVerifiedWins !== a.totalVerifiedWins) return b.totalVerifiedWins - a.totalVerifiedWins;
      return b.totalConfirmedRegistrations - a.totalConfirmedRegistrations;
    });

    list.forEach((p, idx) => { p.rank = idx + 1; });
    return list.slice(0, 10);
  }, [overview?.historicalRankings, overview?.matchHistory, overview?.topPlayers, overview?.allRegistrations]);

  const registrationAnalytics = useMemo(() => {
    if (overview?.historicalRankings) {
      const audit = overview.historicalRankings;
      const top = audit.top10[0];
      return {
        totalMatches: audit.totalMatchesScanned,
        totalRegistrations: audit.totalRegistrationsFound,
        topPlayerName: top ? top.playerName : 'N/A',
        topPlayerRegistrations: top ? top.totalRegisteredMatches : 0,
      };
    }
    const matchHistory = overview?.matchHistory || [];
    const allRegs = overview?.allRegistrations || [];
    let totalRegs = allRegs.length;
    for (const entry of matchHistory) {
      totalRegs += (entry.players || []).length;
    }
    const topPlayer = top10MostRegistered[0];
    return {
      totalMatches: matchHistory.length,
      totalRegistrations: totalRegs,
      topPlayerName: topPlayer ? topPlayer.playerName : 'N/A',
      topPlayerRegistrations: topPlayer ? topPlayer.totalRegisteredMatches : 0,
    };
  }, [overview?.historicalRankings, overview?.matchHistory, overview?.allRegistrations, top10MostRegistered]);

  const [inspectingPlayer, setInspectingPlayer] = useState<MostRegisteredPlayerEntry | null>(null);

  const inspectedPlayerMatches = useMemo(() => {
    if (!inspectingPlayer) return [];
    const uid = inspectingPlayer.userId;
    const ff = inspectingPlayer.ffUid;
    return (overview?.matchHistory || []).filter((m) =>
      (m.players || []).some(
        (p) => (uid && p.userId === uid) || (ff && p.playerUid === ff)
      )
    );
  }, [inspectingPlayer, overview?.matchHistory]);

  if (loading || !overview) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-8 space-y-6">
        <div className="h-[320px] rounded-xl bg-[#0D1017] border border-white/[0.08] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-xl bg-[#0D1017] border border-white/[0.08] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const gameModules = overview.gameModules || [];
  const activeGameMeta = gameModules.find((g) => g.id === selectedGameId) || gameModules[0];
  const visibleActiveTournaments = overview.tournaments.filter(
    (t) => !t.isArchived && !t.resultsPublished
  );
  const gameScopedTournaments =
    selectedGameId === 'all'
      ? visibleActiveTournaments
      : visibleActiveTournaments.filter((t) => (t.gameId || 'freefire') === selectedGameId);

  const liveTournaments = gameScopedTournaments.filter((t) => t.status === 'Live');
  const upcomingTournaments = gameScopedTournaments.filter((t) => t.status === 'Upcoming');
  const primaryFeatured =
    visibleActiveTournaments.find((t) => t.status === 'Live') ||
    visibleActiveTournaments.find((t) => t.status === 'Upcoming') ||
    visibleActiveTournaments[0];

  return (
    <div className="pb-14">
      {/* 1. HERO SECTION */}
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <div className="absolute inset-0">
          <img
            src="/src/assets/images/hero_esports_arena_1795014632070.jpg"
            alt="BOOYAH ARENA Free Fire Championship Stage"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#06070B] via-[#06070B]/80 to-[#06070B]/40" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#06070B] via-[#06070B]/65 to-transparent" />
        </div>

        <div className="relative mx-auto max-w-[1360px] px-4 sm:px-6 py-8 sm:py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
            <motion.div
              className="lg:col-span-7 space-y-4 sm:space-y-5 min-w-0"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="text-[11px] sm:text-xs font-semibold tracking-widest text-[#00D4FF]">
                FREE FIRE COMPETITIVE ESPORTS CIRCUIT
              </p>
              <h1
                className="font-display font-extrabold text-white tracking-tight text-balance leading-[1.03]"
                style={{ fontSize: 'clamp(2rem, 4.5vw, 3.75rem)' }}
              >
                Command Every Drop. Claim the Booyah Crown.
              </h1>
              <p className="max-w-xl text-sm sm:text-base text-slate-300 leading-relaxed">
                Verified Free Fire Solo, Duo, and Squad tournaments with automated slot allocation, timed room credential security, per-kill instant rewards, and transparent tie-breaker leaderboards.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onBrowseTournaments}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-lg transition-colors whitespace-nowrap shadow-lg shadow-[#00D4FF]/20"
                >
                  <span>Explore Tournaments</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                {primaryFeatured && (
                  <button
                    type="button"
                    onClick={() => onSelectTournament(primaryFeatured.id)}
                    className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white border border-white/20 bg-[#0D1017]/90 hover:border-[#A855F7] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>
                      {primaryFeatured.status === 'Live' ? 'Enter Live Lobby' : 'View Featured Bracket'}
                    </span>
                    <ChevronRight className="h-4 w-4 text-[#A855F7]" />
                  </button>
                )}
              </div>
            </motion.div>

            {/* Right Hero Spotlight Card */}
            {primaryFeatured && (
              <motion.div
                className="lg:col-span-5 min-w-0"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="rounded-xl border border-[#00D4FF]/30 bg-[#0D1017]/95 backdrop-blur-md p-5 min-w-0 shadow-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-semibold text-[#00D4FF]">
                      {primaryFeatured.status === 'Live' ? 'LIVE MATCH SERIES' : 'FEATURED TOURNAMENT'}
                    </span>
                    <span className="font-mono truncate">
                      {primaryFeatured.mode} · {primaryFeatured.map}
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-white truncate">
                    {primaryFeatured.title}
                  </h2>
                  <div
                    className={`mt-3.5 grid ${
                      primaryFeatured.rewardPerKill ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
                    } gap-3 py-3 border-y border-white/[0.08]`}
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-400">Prize Pool</p>
                      <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-emerald-400 tabular-nums truncate">
                        {formatINR(primaryFeatured.prizePool)}
                      </p>
                    </div>
                    {primaryFeatured.rewardPerKill ? (
                      <div className="min-w-0">
                        <p className="text-[11px] text-amber-400">Kill Reward</p>
                        <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-amber-300 tabular-nums truncate">
                          {formatINR(primaryFeatured.rewardPerKill)}
                        </p>
                      </div>
                    ) : null}
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-400">Entry</p>
                      <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-[#00D4FF] tabular-nums truncate">
                        {primaryFeatured.entryType === 'Free' ? 'Free' : formatINR(primaryFeatured.entryFee)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-400">Available</p>
                      <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-white tabular-nums">
                        {Math.max(0, primaryFeatured.maxSlots - (primaryFeatured.confirmedCount ?? 0))}/{primaryFeatured.maxSlots}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                    <Countdown
                      targetIso={primaryFeatured.startTime}
                      variant="segmented"
                      label={primaryFeatured.status === 'Live' ? 'TOURNAMENT STARTED' : 'TOURNAMENT STARTS IN'}
                    />
                    <button
                      type="button"
                      onClick={() => onSelectTournament(primaryFeatured.id)}
                      className="w-auto min-h-[38px] px-4 py-2 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      Open Hub
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        </div>
      </section>

      {/* 2. COMPACT PREMIUM STATS CONTAINER (2x2 MOBILE / 4-COL DESKTOP) */}
      <section className="mx-auto max-w-[1360px] px-4 sm:px-6 pt-6">
        <div className="rounded-xl border border-white/10 bg-[#0A0D14] p-3 sm:p-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            <div className="h-full min-w-0 rounded-lg border border-white/[0.08] bg-[#0E121B] p-3 sm:p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-slate-400 truncate">
                  Registered Players
                </span>
                <Users className="h-4 w-4 text-[#00D4FF] shrink-0" />
              </div>
              <p className="font-mono text-xl sm:text-2xl lg:text-[26px] font-extrabold text-white tabular-nums leading-none">
                {overview.counters.totalPlayers.toLocaleString()}
              </p>
            </div>

            <div className="h-full min-w-0 rounded-lg border border-[#00D4FF]/20 bg-[#0E121B] p-3 sm:p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-slate-400 truncate">
                  Tournaments Hosted
                </span>
                <Trophy className="h-4 w-4 text-[#00D4FF] shrink-0" />
              </div>
              <p className="font-mono text-xl sm:text-2xl lg:text-[26px] font-extrabold text-[#00D4FF] tabular-nums leading-none">
                {overview.counters.totalTournaments.toLocaleString()}
              </p>
            </div>

            <div className="h-full min-w-0 rounded-lg border border-[#A855F7]/25 bg-[#0E121B] p-3 sm:p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-slate-400 truncate">
                  Live Active Lobbies
                </span>
                <Swords className="h-4 w-4 text-[#A855F7] shrink-0" />
              </div>
              <p className="font-mono text-xl sm:text-2xl lg:text-[26px] font-extrabold text-[#A855F7] tabular-nums leading-none">
                {overview.counters.liveTournaments.toLocaleString()}
              </p>
            </div>

            <div className="h-full min-w-0 rounded-lg border border-emerald-500/20 bg-[#0E121B] p-3 sm:p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-slate-400 truncate">
                  Total Circuit Prize Pool
                </span>
                <Award className="h-4 w-4 text-emerald-400 shrink-0" />
              </div>
              <p className="font-mono text-xl sm:text-2xl lg:text-[26px] font-extrabold text-emerald-400 tabular-nums leading-none truncate">
                {formatINR(overview.counters.totalPrizePool)}
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 space-y-10 sm:space-y-12 pt-6 sm:pt-8">
        {/* 2A. CENTRAL MULTI-GAME ARCHITECTURE SELECTOR & SAFE HOMEPAGE ADSENSE SLOT */}
        {gameModules.length > 0 && (
          <section className="rounded-xl border border-white/10 bg-[#0D1017] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#A855F7]">
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>ESPORTS TITLE SELECTOR · ISOLATED GAME PARTITIONS</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Select a supported title to browse lobbies. Multi-game ledgers remain isolated per game.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {gameModules.map((gm) => {
                const isSelected = selectedGameId === gm.id;
                return (
                  <button
                    key={gm.id}
                    type="button"
                    onClick={() => setSelectedGameId(gm.id)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-white'
                        : 'border-white/10 bg-[#070A10] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span>{gm.name}</span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                        gm.status === 'active'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {gm.status === 'active' ? 'LIVE' : 'STAGING'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <AdSenseSlot
          placement="homepage_banner"
          adsenseSettings={overview.adsenseSettings}
          currentView="home"
        />

        {/* 2B. INTERACTIVE MATCH SLOTS & PRE-BOOKING STATUS */}
        {(() => {
          const activeList = [...upcomingTournaments, ...liveTournaments].filter(
            (t) => t.status !== 'Completed'
          );
          const chosenTour =
            activeList.find((t) => t.id === slotTourId) ||
            upcomingTournaments[0] ||
            primaryFeatured;
          if (!chosenTour) return null;

          const tourSlots = (overview.slotBoard || []).filter(
            (s) =>
              s.tournamentId === chosenTour.id &&
              s.status !== 'Cancelled' &&
              s.status !== 'Waitlisted'
          );
          const slotMap = new Map<number, SlotBoardEntry>();
          for (const entry of tourSlots) {
            if (entry.slotNumber >= 1 && entry.slotNumber <= chosenTour.maxSlots) {
              slotMap.set(entry.slotNumber, entry);
            }
          }
          const availableCount = Math.max(0, chosenTour.maxSlots - slotMap.size);
          const nextMatch = (overview.publicMatches || []).find(
            (m) =>
              m.tournamentId === chosenTour.id &&
              m.status !== 'Completed' &&
              m.status !== 'Draw'
          );

          const upcomingFights = (overview.matchPairings || [])
            .filter((p) => p.tournamentId === chosenTour.id)
            .slice(0, 4);

          return (
            <section className="rounded-xl border border-white/10 bg-[#0D1017] p-4 sm:p-6 min-w-0">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-2 text-[11px] sm:text-xs font-semibold text-[#00D4FF]">
                    <Ticket className="h-3.5 w-3.5 shrink-0" />
                    <span>SLOTS & PRE-BOOKING STATUS</span>
                  </div>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
                    Select Match Slots & Pre-Book
                  </h2>
                  <p className="mt-1 text-xs text-slate-300 tabular-nums">
                    Total Slots:{' '}
                    <span className="font-mono font-bold text-[#00D4FF]">{chosenTour.maxSlots}</span>
                    <span className="mx-2 text-slate-600">·</span>
                    Available Slots:{' '}
                    <span className="font-mono font-bold text-emerald-400">{availableCount}</span>
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto min-w-0">
                  {activeList.length > 1 && (
                    <select
                      value={chosenTour.id}
                      onChange={(e) => setSlotTourId(e.target.value)}
                      aria-label="Select tournament for slot booking"
                      className="w-full sm:w-[250px] md:w-[280px] max-w-full min-h-[40px] rounded-md border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#00D4FF] focus:outline-none truncate"
                    >
                      {activeList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({t.status})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Room Info & Lock Banner (Credentials strictly hidden until confirmed & released) */}
              <div className="mt-4 rounded-lg border border-[#00D4FF]/25 bg-[#06070B] p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg border border-[#00D4FF]/35 bg-[#00D4FF]/10 flex items-center justify-center text-[#00D4FF] shrink-0">
                    <DoorOpen className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-display text-base font-bold text-white break-words">
                        {nextMatch ? nextMatch.title : `${chosenTour.title} Custom Room`}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-400">
                        · {nextMatch?.status || chosenTour.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Match Schedule:{' '}
                      <span className="font-mono text-[#00D4FF]">
                        {formatDateTime(nextMatch?.scheduledAt || chosenTour.startTime)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto min-w-0">
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] sm:text-xs font-medium text-amber-300 min-w-0">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span className="leading-snug">
                      {nextMatch?.hasCredentialsSet
                        ? 'Credentials Ready — Unlock in Lobby Hub'
                        : 'Room ID unlocks for confirmed slot holders'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSlotDrawerOpen((prev) => !prev)}
                      className="w-auto px-3 py-1.5 text-xs font-semibold text-slate-200 border border-white/15 bg-[#0D1017] hover:border-[#00D4FF] rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5"
                    >
                      <span>{slotDrawerOpen ? 'Hide Slot' : 'Show Slot'}</span>
                      {slotDrawerOpen ? (
                        <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTournament(chosenTour.id)}
                      className="w-auto px-3 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center"
                    >
                      Open Room Hub
                    </button>
                  </div>
                </div>
              </div>

              {/* Interactive Slot Grid */}
              {slotDrawerOpen && (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                    {Array.from({ length: chosenTour.maxSlots }, (_, idx) => {
                      const slotNum = idx + 1;
                      const booked = slotMap.get(slotNum);
                      const isWindowClosed =
                        chosenTour.status !== 'Upcoming' ||
                        Boolean(chosenTour.registrationClosed) ||
                        (chosenTour.registrationOpenAt
                          ? Date.now() < new Date(chosenTour.registrationOpenAt).getTime()
                          : false) ||
                        Date.now() > new Date(chosenTour.registrationDeadline).getTime();
                      const isOpenToBook = !isWindowClosed && !booked;
                      return (
                        <button
                          key={slotNum}
                          type="button"
                          onClick={() =>
                            isOpenToBook && onJoinTournament
                              ? onJoinTournament(chosenTour, slotNum)
                              : isOpenToBook
                              ? onSelectTournament(chosenTour.id, slotNum)
                              : onSelectTournament(chosenTour.id)
                          }
                          className={`min-h-[76px] rounded-lg border p-2.5 text-center transition-colors flex flex-col items-center justify-center min-w-0 ${
                            booked
                              ? 'border-[#A855F7]/35 bg-[#120F1D] text-slate-200 hover:border-[#A855F7]/60'
                              : isOpenToBook
                              ? 'border-white/10 bg-[#06070B] hover:border-[#00D4FF] text-slate-300'
                              : 'border-white/[0.06] bg-[#06070B]/70 text-slate-500'
                          }`}
                        >
                          <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                            Slot #{slotNum}
                          </p>
                          <p className="mt-1 w-full font-display text-sm font-bold text-white truncate">
                            {booked ? booked.teamName : 'Available'}
                          </p>
                          {!booked && (
                            <p
                              className={`mt-0.5 text-[11px] font-medium ${
                                isOpenToBook ? 'text-[#00D4FF]' : 'text-slate-500'
                              }`}
                            >
                              {isOpenToBook ? 'Tap to Book' : 'Closed'}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
                    <div className="flex items-start sm:items-center gap-2 text-xs text-slate-400 min-w-0">
                      <Shuffle className="h-3.5 w-3.5 text-[#A855F7] shrink-0 mt-0.5 sm:mt-0" />
                      <span>
                        Opponents are paired automatically via cryptographic random draw — zero manual matching.
                      </span>
                    </div>
                    {chosenTour.status === 'Upcoming' && !chosenTour.registrationClosed && (
                      <button
                        type="button"
                        onClick={() =>
                          onJoinTournament
                            ? onJoinTournament(chosenTour)
                            : onSelectTournament(chosenTour.id)
                        }
                        className="w-auto self-start sm:self-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        <span>Register {chosenTour.mode} Now</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Live Blind Fight Schedule Preview */}
              {upcomingFights.length > 0 && (
                <div className="mt-5 pt-4 border-t border-white/[0.08]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Swords className="h-4 w-4 text-[#A855F7] shrink-0" />
                      <h3 className="text-sm font-bold text-white truncate">
                        Auto-Generated Fight Schedule ({chosenTour.title})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectTournament(chosenTour.id)}
                      className="text-xs font-semibold text-[#00D4FF] hover:underline whitespace-nowrap"
                    >
                      View Bracket & All Matchups
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {upcomingFights.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-lg border border-white/[0.08] bg-[#06070B] px-3.5 py-3 flex items-center justify-between gap-3 text-xs min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-mono text-[#A855F7] truncate">
                            {p.roundName} · Match #{p.matchNumber}
                          </p>
                          <p className="mt-0.5 font-display text-base font-bold text-white truncate">
                            {p.teamAName} <span className="text-[#00D4FF] mx-1">vs</span> {p.teamBName}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                            {formatDateTime(p.scheduledTime)} · {p.shuffleDigest}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-semibold ${
                            p.status === 'Completed' ? 'text-emerald-400' : 'text-[#00D4FF]'
                          }`}
                        >
                          {p.winnerTeamName ? `Winner: ${p.winnerTeamName}` : p.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })()}

        {/* 3. LIVE & UPCOMING TOURNAMENTS */}
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
            <div>
              <p className="text-xs font-semibold text-[#00D4FF]">ACTIVE & SCHEDULED BRACKETS</p>
              <h2 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-white">
                Live & Upcoming Tournaments
              </h2>
            </div>
            <button
              type="button"
              onClick={onBrowseTournaments}
              className="text-xs sm:text-sm font-medium text-slate-300 hover:text-[#00D4FF] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <span>View all tournaments</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {activeGameMeta && activeGameMeta.status !== 'active' && gameScopedTournaments.length === 0 ? (
            <div className="rounded-xl border border-amber-500/30 bg-[#0D1017] p-6 text-center space-y-2">
              <p className="font-mono text-xs font-semibold text-amber-300">
                {activeGameMeta.name.toUpperCase()} · OWNER-GATED STAGING MODULE
              </p>
              <h3 className="font-display text-xl font-bold text-white">
                Pending Project Owner Activation
              </h3>
              <p className="text-xs text-slate-400 max-w-xl mx-auto">
                {activeGameMeta.name} ({activeGameMeta.publisher}) is pre-configured with isolated ledger partition{' '}
                <span className="font-mono text-slate-200">{activeGameMeta.financialIsolationKey}</span> and player ID field{' '}
                <span className="font-mono text-slate-200">{activeGameMeta.gameIdFieldName}</span>. Add your UID in Player Dashboard to prepare for launch.
              </p>
            </div>
          ) : [...liveTournaments, ...upcomingTournaments].length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-8 text-center space-y-2">
              <p className="font-display text-lg font-bold text-white">
                No Active or Upcoming Tournaments Right Now
              </p>
              <p className="text-xs text-slate-400">
                Check back soon for new tournaments, or visit your Player Dashboard Match History tab to view your completed matches.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {[...liveTournaments, ...upcomingTournaments].slice(0, 6).map((t) => (
                <TournamentCard
                  key={t.id}
                  tournament={t}
                  onSelect={(id) => onSelectTournament(id)}
                  onJoin={onJoinTournament ? (tour) => onJoinTournament(tour) : undefined}
                />
              ))}
            </div>
          )}
        </section>

        {/* 🏆 BOOYAH ARENA – TOP 10 PLAYERS (HOMEPAGE SHOWCASE) */}
        {top10MostRegistered.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  <span>HALL OF FAME · MOST REGISTERED PLAYERS</span>
                </p>
                <h2 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-white">
                  🏆 BOOYAH ARENA – TOP 10 PLAYERS
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ranked by total historical tournament & match registrations · Tie-breaker: Highest verified wins
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenLeaderboards}
                className="text-xs sm:text-sm font-medium text-slate-300 hover:text-[#00D4FF] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <span>View full leaderboards</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Registration & Match History Analytics Summary */}
            <div className="rounded-xl border border-amber-500/30 bg-[#0D1017] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <p className="text-[11px] text-slate-400">Total Completed Matches</p>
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {top10MostRegistered.slice(0, 10).map((player) => {
                const rank = player.rank;
                const isGold = rank === 1;
                const isSilver = rank === 2;
                const isBronze = rank === 3;
                return (
                  <div
                    key={player.userId || player.ffUid}
                    onClick={() => setInspectingPlayer(player)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') setInspectingPlayer(player); }}
                    className={`rounded-xl border p-4 flex items-center justify-between gap-4 transition-all cursor-pointer hover:scale-[1.01] ${
                      isGold
                        ? 'border-amber-500/60 bg-gradient-to-r from-amber-500/20 via-[#0D1017] to-[#0D1017] shadow-lg shadow-amber-500/10'
                        : isSilver
                        ? 'border-slate-300/50 bg-gradient-to-r from-slate-300/15 via-[#0D1017] to-[#0D1017]'
                        : isBronze
                        ? 'border-amber-700/50 bg-gradient-to-r from-amber-700/20 via-[#0D1017] to-[#0D1017]'
                        : 'border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/40'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`h-11 w-11 rounded-xl flex items-center justify-center font-display font-extrabold text-sm sm:text-base shrink-0 ${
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
                        className="h-11 w-11 rounded-xl object-cover border border-white/15 shrink-0"
                      />

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-base font-bold text-white truncate">
                            {player.playerName}
                          </h3>
                          {isGold && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              #1 Most Registered
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-slate-400 truncate">
                          UID: <span className="text-white">{player.ffUid}</span> · <span className="text-amber-300 font-semibold">{player.totalConfirmedRegistrations} बार रजिस्टर</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 sm:gap-5 font-mono text-right shrink-0">
                      <div>
                        <p className="text-[10px] text-slate-400">Matches</p>
                        <p className="text-base font-extrabold text-[#00D4FF] tabular-nums">
                          {player.totalRegisteredMatches}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400">Wins</p>
                        <p className="text-base font-extrabold text-emerald-400 tabular-nums">
                          {player.totalVerifiedWins}
                        </p>
                      </div>
                      <div className="hidden sm:block">
                        <p className="text-[10px] text-slate-400">Win Rate</p>
                        <p className="text-base font-extrabold text-[#A855F7] tabular-nums">
                          {player.winRate}%
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 3B. SPONSOR & CREATOR SHOWCASE MATCHES */}
        {(overview.sponsorMatches?.length || 0) > 0 && (
          <section className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 min-w-0 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#A855F7] flex items-center gap-1.5">
                  <Star className="h-3.5 w-3.5 shrink-0" />
                  <span>GUILD & CREATOR SHOWDOWNS</span>
                </p>
                <h2 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-white">
                  Sponsor & Promotion Matches
                </h2>
              </div>
              {onOpenSponsorMatches && (
                <button
                  type="button"
                  onClick={onOpenSponsorMatches}
                  className="text-xs sm:text-sm font-medium text-slate-300 hover:text-[#00D4FF] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <span>View all sponsor matches</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(overview.sponsorMatches || []).slice(0, 3).map((sm) => (
                <div
                  key={sm.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3.5 min-w-0 ${
                    sm.isLive
                      ? 'border-red-500/45 bg-red-500/[0.04]'
                      : 'border-white/[0.08] bg-[#080A0F]'
                  }`}
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {sm.sponsorLogoUrl && (
                          <img
                            src={sm.sponsorLogoUrl}
                            alt={sm.sponsorName}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-lg object-cover border border-white/15 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00D4FF] truncate">
                            {sm.bannerLabel || `Sponsored by ${sm.sponsorName}`}
                          </p>
                          <h3 className="font-display text-lg font-bold text-white truncate">
                            {sm.title}
                          </h3>
                        </div>
                      </div>
                      {sm.isLive && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-red-300 border border-red-500/45 bg-red-500/15 px-2 py-0.5 rounded shrink-0">
                          <Radio className="h-3 w-3" />
                          <span>LIVE</span>
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-400 truncate">
                      {sm.sponsorType}: <span className="text-slate-200 font-semibold">{sm.sponsorName}</span> ·{' '}
                      {formatDateTime(sm.scheduledAt)}
                    </p>

                    {sm.sponsorDescription && (
                      <p className="text-xs text-slate-300 line-clamp-2">{sm.sponsorDescription}</p>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      {sm.instagramUrl && (
                        <a
                          href={sm.instagramUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-pink-300 hover:underline"
                        >
                          <Instagram className="h-3.5 w-3.5" />
                          <span>IG</span>
                        </a>
                      )}
                      {sm.youtubeUrl && (
                        <a
                          href={sm.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-red-300 hover:underline"
                        >
                          <Youtube className="h-3.5 w-3.5" />
                          <span>YT</span>
                        </a>
                      )}
                    </div>

                    {sm.isLive && (sm.youtubeLiveUrl || sm.youtubeUrl) ? (
                      <a
                        href={sm.youtubeLiveUrl || sm.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded font-bold text-white bg-red-500 hover:bg-red-600 whitespace-nowrap"
                      >
                        <Youtube className="h-3.5 w-3.5" />
                        <span>Watch Live</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : sm.attachedTournamentId ? (
                      <button
                        type="button"
                        onClick={() => onSelectTournament(sm.attachedTournamentId!)}
                        className="px-3 py-1.5 rounded font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] whitespace-nowrap"
                      >
                        Open Lobby
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4. FEATURED WINNERS & HALL OF FAME */}
        {overview.featuredWinners.length > 0 && (
          <section className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 lg:p-7 min-w-0">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
              <div className="lg:col-span-4 space-y-3 min-w-0">
                <div className="aspect-square max-w-[180px] sm:max-w-[220px] rounded-lg overflow-hidden border border-white/10 bg-[#06070B]">
                  <img
                    src="/src/assets/images/trophy_booyah_championship_1795014633810.jpg"
                    alt="Booyah Championship Trophy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#A855F7]">HALL OF FAME</p>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
                    Featured Champions
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-400">
                    Verified tournament podiums with official kill & placement audit records.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-8 space-y-4 min-w-0">
                {overview.featuredWinners.slice(0, 2).map((fw) => (
                  <div
                    key={fw.tournamentId}
                    className="rounded-lg border border-white/[0.08] bg-[#080A0F] p-4 sm:p-5 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-white/[0.08]">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-400">
                          {fw.mode} · Prize Pool {formatINR(fw.prizePool)}
                        </p>
                        <h3 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5 truncate">
                          {fw.tournamentTitle}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        {fw.mvp && (
                          <div className="text-left sm:text-right">
                            <p className="text-[11px] text-[#A855F7] font-semibold">Tournament MVP</p>
                            <p className="text-xs sm:text-sm font-mono font-bold text-white">
                              {fw.mvp.ign} · {fw.mvp.kills} Kills
                            </p>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectTournament(fw.tournamentId)}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-200 border border-white/15 rounded hover:border-[#00D4FF] whitespace-nowrap"
                        >
                          Full Results
                        </button>
                      </div>
                    </div>

                    <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {fw.topThree.map((entry, idx) => {
                        const rankLabels = ['1st Place Champion', '2nd Place Runner-Up', '3rd Place Finalist'];
                        const prizeShares = [0.55, 0.25, 0.12];
                        const prizeAmt = Math.round(fw.prizePool * prizeShares[idx]);
                        return (
                          <div
                            key={entry.registrationId}
                            className="rounded-md border border-white/[0.06] bg-[#0D1017] p-3.5 flex flex-col justify-between min-w-0"
                          >
                            <div className="min-w-0">
                              <p
                                className={`text-[11px] font-semibold ${
                                  idx === 0
                                    ? 'text-[#00D4FF]'
                                    : idx === 1
                                    ? 'text-slate-300'
                                    : 'text-amber-400'
                                }`}
                              >
                                {rankLabels[idx]}
                              </p>
                              <p className="mt-1 font-display text-lg sm:text-xl font-bold text-white truncate">
                                {entry.teamName}
                              </p>
                              <p className="text-xs text-slate-400 truncate">
                                {entry.ign} · {entry.totalPoints} pts ({entry.totalKills} kills)
                              </p>
                            </div>
                            <div className="mt-3 pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-emerald-400 tabular-nums">
                                {formatINR(prizeAmt)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setCertData({
                                    tournamentTitle: fw.tournamentTitle,
                                    tournamentId: fw.tournamentId,
                                    winnerName: entry.teamName,
                                    captainIgn: entry.ign,
                                    rankLabel: rankLabels[idx],
                                    totalPoints: entry.totalPoints,
                                    totalKills: entry.totalKills,
                                    prizeAmount: prizeAmt,
                                  })
                                }
                                className="text-xs font-medium text-[#00D4FF] hover:underline"
                              >
                                Certificate
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 5. TOP PLAYERS & LATEST ANNOUNCEMENTS */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Top Players */}
          <div className="lg:col-span-7 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <p className="text-xs font-semibold text-[#00D4FF]">WEEKLY STANDINGS</p>
                <h2 className="mt-0.5 font-display text-2xl font-bold text-white">
                  Top Ranked Players
                </h2>
              </div>
              <button
                type="button"
                onClick={onOpenLeaderboards}
                className="text-xs font-semibold text-slate-300 hover:text-[#00D4FF] whitespace-nowrap"
              >
                Full Leaderboards
              </button>
            </div>

            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400 whitespace-nowrap">
                    <th className="py-2.5 pr-3 font-medium">Rank</th>
                    <th className="py-2.5 pr-3 font-medium">Player</th>
                    <th className="py-2.5 pr-3 font-medium">Tier</th>
                    <th className="py-2.5 pr-3 font-medium text-right">Booyahs</th>
                    <th className="py-2.5 pr-3 font-medium text-right">Kills</th>
                    <th className="py-2.5 font-medium text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {overview.topPlayers.slice(0, 6).map((p, idx) => (
                    <tr key={p.id} className="hover:bg-white/[0.02] whitespace-nowrap">
                      <td className="py-2.5 pr-3 font-mono text-xs font-bold text-slate-300 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={p.avatarUrl}
                            alt={p.ign}
                            referrerPolicy="no-referrer"
                            className="h-7 w-7 rounded object-cover border border-white/10 shrink-0"
                          />
                          <div>
                            <p className="font-semibold text-white">{p.ign}</p>
                            <p className="text-[11px] font-mono text-slate-500">{p.booyahId}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[#A855F7] font-medium">{p.rankLevel}</td>
                      <td className="py-2.5 pr-3 font-mono text-right text-slate-200 tabular-nums">
                        {p.stats.wins}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-right text-slate-200 tabular-nums">
                        {p.stats.kills}
                      </td>
                      <td className="py-2.5 font-mono text-right font-bold text-[#00D4FF] tabular-nums">
                        {p.stats.totalPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Latest Announcements */}
          <div className="lg:col-span-5 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-xs font-semibold text-[#A855F7]">OPERATIONS BRIEFING</p>
                <h2 className="mt-0.5 font-display text-2xl font-bold text-white">
                  Latest Announcements
                </h2>
              </div>
              <Megaphone className="h-4 w-4 text-slate-500 shrink-0" />
            </div>

            <div className="space-y-3.5">
              {overview.announcements.slice(0, 4).map((ann) => (
                <div
                  key={ann.id}
                  className="pb-3.5 border-b border-white/[0.06] last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-medium text-[#00D4FF]">{ann.category}</span>
                    <span className="font-mono text-[11px]">{formatDateTime(ann.createdAt)}</span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-white break-words">{ann.title}</h3>
                  <p className="mt-1 text-xs text-slate-400 leading-relaxed break-words">{ann.message}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 6. PLATFORM INTEGRITY PILLARS */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 pt-1">
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5">
            <Shield className="h-5 w-5 text-[#00D4FF]" />
            <h3 className="mt-2.5 font-display text-xl font-bold text-white">
              Timed Room Credential Vault
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
              Room IDs and passwords unlock exclusively for confirmed slot holders right before drop time.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5">
            <Trophy className="h-5 w-5 text-[#A855F7]" />
            <h3 className="mt-2.5 font-display text-xl font-bold text-white">
              Screenshot & Tie-Breaker Engine
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
              Every match scoreboard screenshot is admin-verified before kill points, placement points, and MVPs finalize.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5">
            <Users className="h-5 w-5 text-emerald-400" />
            <h3 className="mt-2.5 font-display text-xl font-bold text-white">
              Squad Rosters & Priority Waitlist
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
              Build Duo or Squad lineups with verified Free Fire UIDs and receive instant slot promotion if teams withdraw.
            </p>
          </div>
        </section>
      </div>

      {certData && (
        <CertificateModal
          open={true}
          onClose={() => setCertData(null)}
          {...certData}
        />
      )}

      {inspectingPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0A0D14] p-5 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`h-12 w-12 rounded-xl flex items-center justify-center font-display font-extrabold text-lg shrink-0 ${
                    inspectingPlayer.rank === 1
                      ? 'bg-amber-500 text-[#06070B] shadow-md shadow-amber-500/30'
                      : inspectingPlayer.rank === 2
                      ? 'bg-slate-300 text-[#06070B]'
                      : inspectingPlayer.rank === 3
                      ? 'bg-amber-700 text-white'
                      : 'bg-white/10 text-white font-mono'
                  }`}
                >
                  {inspectingPlayer.rank === 1 ? '🥇' : inspectingPlayer.rank === 2 ? '🥈' : inspectingPlayer.rank === 3 ? '🥉' : `#${inspectingPlayer.rank}`}
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                    {inspectingPlayer.playerName}
                    <span className="text-xs font-mono font-normal text-slate-400">UID: {inspectingPlayer.ffUid}</span>
                  </h3>
                  <p className="text-xs text-amber-300">
                    Rank #{inspectingPlayer.rank} · {inspectingPlayer.totalConfirmedRegistrations} Total Confirmed Registrations
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingPlayer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick stats grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3 text-center">
                <p className="text-[11px] text-slate-400">Total Matches</p>
                <p className="font-mono text-xl font-bold text-[#00D4FF] tabular-nums mt-0.5">
                  {inspectingPlayer.totalRegisteredMatches}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3 text-center">
                <p className="text-[11px] text-slate-400">Registrations</p>
                <p className="font-mono text-xl font-bold text-amber-400 tabular-nums mt-0.5">
                  {inspectingPlayer.totalConfirmedRegistrations}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3 text-center">
                <p className="text-[11px] text-slate-400">Verified Wins</p>
                <p className="font-mono text-xl font-bold text-emerald-400 tabular-nums mt-0.5">
                  {inspectingPlayer.totalVerifiedWins}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-3 text-center">
                <p className="text-[11px] text-slate-400">Win Rate</p>
                <p className="font-mono text-xl font-bold text-[#A855F7] tabular-nums mt-0.5">
                  {inspectingPlayer.winRate}%
                </p>
              </div>
            </div>

            {/* Match participation history */}
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <History className="h-4 w-4 text-[#00D4FF]" />
                <span>Verified Match History &amp; Participation ({inspectedPlayerMatches.length})</span>
              </h4>
              {inspectedPlayerMatches.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-6 text-center text-xs text-slate-400">
                  Player registrations verified in historical archive. Specific match scorecard logs will appear as further matches are archived.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {inspectedPlayerMatches.map((m) => {
                    const playerRecord = (m.players || []).find(
                      (p) => (inspectingPlayer.userId && p.userId === inspectingPlayer.userId) || (inspectingPlayer.ffUid && p.playerUid === inspectingPlayer.ffUid)
                    );
                    const isWinner = (m.winnerName || '').toLowerCase().includes(inspectingPlayer.playerName.toLowerCase()) || playerRecord?.placement === 1;
                    return (
                      <div
                        key={m.id || m.matchId}
                        className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-white">{m.tournamentName || m.matchName || 'Tournament Match'}</p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {m.matchFormat || m.gameMode || 'Squad'} · {formatDateTime(m.completedAt || m.scheduledAt)}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                            isWinner ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-white/10 text-slate-300'
                          }`}>
                            {isWinner ? '🏆 Winner / Booyah' : `Placement: #${playerRecord?.placement || '-'}`}
                          </span>
                          {Number(playerRecord?.winningRewardAmount || 0) > 0 && (
                            <p className="text-[11px] font-mono font-bold text-amber-400 mt-0.5">
                              +{formatINR(Number(playerRecord?.winningRewardAmount))}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setInspectingPlayer(null);
                  onOpenLeaderboards();
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#00D4FF] text-[#06070B] hover:bg-[#00D4FF]/90 transition-colors"
              >
                View Full Circuit Leaderboard
              </button>
              <button
                type="button"
                onClick={() => setInspectingPlayer(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#171C28] text-slate-300 hover:text-white transition-colors"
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
