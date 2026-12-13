import { useMemo, useState } from 'react';
import { Calendar, Gamepad2, ListFilter, Search } from 'lucide-react';
import { formatDateTime, formatINR } from '../lib/api';
import type {
  AdSenseSettings,
  GameModuleConfig,
  Tournament,
  TournamentMode,
  TournamentStatus,
} from '../types';
import { AdSenseSlot } from './AdSenseSlot';
import { TournamentCard } from './TournamentCard';

interface TournamentsViewProps {
  tournaments: Tournament[];
  gameModules?: GameModuleConfig[];
  adsenseSettings?: AdSenseSettings;
  onSelectTournament: (id: string) => void;
  onJoinTournament?: (tournament: Tournament) => void;
}

export function TournamentsView({
  tournaments,
  gameModules = [],
  adsenseSettings,
  onSelectTournament,
  onJoinTournament,
}: TournamentsViewProps) {
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'All' | TournamentStatus>('All');
  const [modeFilter, setModeFilter] = useState<'All' | TournamentMode>('All');
  const [entryFilter, setEntryFilter] = useState<'All' | 'Free' | 'Paid'>('All');
  const [query, setQuery] = useState('');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'calendar'>('grid');

  const filtered = useMemo(() => {
    return tournaments.filter((t) => {
      if (t.isArchived || t.resultsPublished) return false;
      if (gameFilter !== 'all' && (t.gameId || 'freefire') !== gameFilter) return false;
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (modeFilter !== 'All' && t.mode !== modeFilter) return false;
      if (entryFilter !== 'All' && t.entryType !== entryFilter) return false;
      if (
        query.trim() &&
        !t.title.toLowerCase().includes(query.trim().toLowerCase()) &&
        !t.map.toLowerCase().includes(query.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [tournaments, gameFilter, statusFilter, modeFilter, entryFilter, query]);

  const selectedGameModule = gameModules.find((g) => g.id === gameFilter) || null;

  const sortedBySchedule = useMemo(() => {
    return [...filtered].sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );
  }, [filtered]);

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#00D4FF]">TOURNAMENT DIRECTORY</p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-extrabold text-white">
            Active & Scheduled Lobbies
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Filter by format, entry type, or switch to schedule calendar view.
          </p>
        </div>

        {/* Layout Toggle */}
        <div className="flex items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => setLayoutMode('grid')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              layoutMode === 'grid' ? 'bg-[#1A2030] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListFilter className="h-3.5 w-3.5" />
            <span>Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('calendar')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              layoutMode === 'calendar' ? 'bg-[#1A2030] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Calendar</span>
          </button>
        </div>
      </div>

      <AdSenseSlot
        placement="tournament_listing_header"
        adsenseSettings={adsenseSettings}
        currentView="tournaments"
      />

      {gameModules.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0D1017] p-2.5">
          <span className="inline-flex items-center gap-1.5 px-2 text-[11px] font-semibold text-slate-400">
            <Gamepad2 className="h-3.5 w-3.5 text-[#A855F7]" />
            Game Title:
          </span>
          <button
            type="button"
            onClick={() => setGameFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              gameFilter === 'all' ? 'bg-[#00D4FF] text-[#06070B]' : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            All Titles
          </button>
          {gameModules.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGameFilter(g.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                gameFilter === g.id ? 'bg-[#00D4FF] text-[#06070B]' : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <span>{g.name}</span>
              <span
                className={`font-mono text-[9px] px-1.5 py-0.5 rounded ${
                  gameFilter === g.id
                    ? 'bg-black/20 text-[#06070B]'
                    : g.status === 'active'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {g.status === 'active' ? 'ACTIVE' : 'STAGING'}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Status tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08] max-w-full">
            {(['All', 'Live', 'Upcoming', 'Completed', 'Cancelled'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === s
                    ? 'bg-[#00D4FF] text-[#06070B]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {/* Mode tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08] max-w-full">
            {(['All', 'Solo', 'Duo', 'Squad'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  modeFilter === m
                    ? 'bg-[#A855F7] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Entry type tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08] max-w-full">
            {(['All', 'Free', 'Paid'] as const).map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setEntryFilter(e)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  entryFilter === e
                    ? 'bg-[#1C2333] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {e}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-64 shrink-0">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tournament or map..."
            className="w-full min-h-[40px] rounded-md border border-white/10 bg-[#0D1017] pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-8 sm:p-12 text-center">
          <p className="text-base font-semibold text-white">
            {selectedGameModule && selectedGameModule.status !== 'active'
              ? `${selectedGameModule.name} is staged for Owner activation`
              : 'No tournaments match your filters'}
          </p>
          <p className="mt-1 text-sm text-slate-400">
            {selectedGameModule && selectedGameModule.status !== 'active'
              ? `Financial ledger partition ${selectedGameModule.financialIsolationKey} is ready. Switch back to Free Fire MAX or All Titles to join active lobbies.`
              : 'Reset status or mode filters to view available lobbies.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setGameFilter('all');
              setStatusFilter('All');
              setModeFilter('All');
              setEntryFilter('All');
              setQuery('');
            }}
            className="mt-4 px-3.5 py-1.5 text-xs font-semibold text-[#06070B] bg-[#00D4FF] rounded-md"
          >
            Reset Filters
          </button>
        </div>
      ) : layoutMode === 'calendar' ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] divide-y divide-white/[0.06] overflow-hidden">
          {sortedBySchedule.map((t) => {
            const confirmed = t.confirmedCount ?? 0;
            const nowMs = Date.now();
            const regOpenMs = t.registrationOpenAt ? new Date(t.registrationOpenAt).getTime() : 0;
            const regDeadlineMs = t.registrationDeadline
              ? new Date(t.registrationDeadline).getTime()
              : Number.POSITIVE_INFINITY;
            const isOpenToRegister =
              t.status === 'Upcoming' &&
              !t.registrationClosed &&
              nowMs >= regOpenMs &&
              nowMs <= regDeadlineMs;
            return (
              <div
                key={t.id}
                onClick={() => onSelectTournament(t.id)}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] cursor-pointer transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-5 min-w-0">
                  <div className="sm:w-36 shrink-0">
                    <p className="font-mono text-xs text-[#00D4FF]">{formatDateTime(t.startTime)}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{t.status}</p>
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-xl font-bold text-white truncate">{t.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {t.mode} · {t.map} · {t.entryType === 'Free' ? 'Free Entry' : formatINR(t.entryFee)}
                      {t.rewardPerKill ? ` · Per Kill ${formatINR(t.rewardPerKill)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-4 sm:gap-6">
                  <div>
                    <p className="text-[11px] text-slate-500">Prize Pool</p>
                    <p className="font-mono text-sm font-bold text-white tabular-nums">
                      {formatINR(t.prizePool)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Slots</p>
                    <p className="font-mono text-sm font-bold text-slate-200 tabular-nums">
                      {confirmed}/{t.maxSlots}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isOpenToRegister && onJoinTournament) {
                        onJoinTournament(t);
                      } else {
                        onSelectTournament(t.id);
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      isOpenToRegister
                        ? 'text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] font-bold'
                        : 'text-white bg-[#171C28] border border-white/15 hover:border-[#00D4FF]'
                    }`}
                  >
                    {isOpenToRegister ? 'Join Tournament' : 'Open'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filtered.map((t) => (
            <TournamentCard
              key={t.id}
              tournament={t}
              onSelect={(id) => onSelectTournament(id)}
              onJoin={onJoinTournament ? (tour) => onJoinTournament(tour) : undefined}
            />
          ))}
        </div>
      )}

      <AdSenseSlot
        placement="tournament_listing_footer"
        adsenseSettings={adsenseSettings}
        currentView="tournaments"
      />
    </div>
  );
}
