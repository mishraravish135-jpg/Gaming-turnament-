import { useState } from 'react';
import { formatDateTime, formatINR } from '../lib/api';
import type { Tournament } from '../types';
import { Countdown } from './Countdown';
import { Trophy, X } from 'lucide-react';

interface TournamentCardProps {
  tournament: Tournament;
  onSelect: (id: string) => void;
  onJoin?: (tournament: Tournament) => void;
}

export function TournamentCard({ tournament: t, onSelect, onJoin }: TournamentCardProps) {
  const [showPrizeModal, setShowPrizeModal] = useState(false);
  const confirmed = t.confirmedCount ?? 0;
  const pct = Math.min(100, Math.round((confirmed / t.maxSlots) * 100));
  const isFull = confirmed >= t.maxSlots;
  const isBeforeOpen = t.registrationOpenAt
    ? Date.now() < new Date(t.registrationOpenAt).getTime()
    : false;
  const isAfterClose = Date.now() > new Date(t.registrationDeadline).getTime();
  const isOpenToRegister =
    t.status === 'Upcoming' && !t.registrationClosed && !isBeforeOpen && !isAfterClose;

  const statusColor =
    t.status === 'Live'
      ? 'text-emerald-400'
      : t.status === 'Upcoming'
      ? 'text-[#00D4FF]'
      : t.status === 'Cancelled'
      ? 'text-red-400'
      : 'text-slate-400';

  const prizes = t.prizeDistribution || {
    first: t.firstPrize || 0,
    second: t.secondPrize || 0,
    third: 0,
    mvp: 0,
    extra: [],
  };

  return (
    <>
      <article
        onClick={() => onSelect(t.id)}
        className="group cursor-pointer rounded-xl border border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/55 transition-colors overflow-hidden flex flex-col justify-between min-w-0"
      >
        <div className="min-w-0">
          {/* Compact Banner */}
          <div className="relative h-32 sm:h-36 w-full overflow-hidden bg-[#121622]">
            <img
              src={t.bannerUrl}
              alt={t.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1017] via-[#0D1017]/35 to-transparent" />
            <div className="absolute bottom-2.5 left-3.5 right-3.5 flex items-center justify-between gap-2 text-[11px]">
              <span className={`font-bold uppercase tracking-wider shrink-0 ${statusColor}`}>
                {t.status}
              </span>
              <span className="font-mono text-slate-200 truncate">
                {formatDateTime(t.startTime)}
              </span>
            </div>
          </div>

          {/* Body */}
          <div className="p-4 space-y-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400">
                <span className="text-slate-200 font-medium">{t.mode}</span>
                {t.gameMode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t.gameMode}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{t.map}</span>
              </div>
              <h3 className="mt-1 font-display text-xl sm:text-[22px] font-bold text-white leading-tight line-clamp-1 group-hover:text-[#00D4FF] transition-colors">
                {t.title}
              </h3>
            </div>

            {/* Unified Compact Metrics Strip: Entry Fee · Per Kill · Prize Pool · Countdown */}
            <div
              className={`grid ${
                t.rewardPerKill ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
              } gap-2.5 rounded-lg border border-white/[0.07] bg-[#06070B] px-3 py-2.5 text-xs`}
            >
              <div className="min-w-0">
                <p className="text-[10px] text-slate-500">Entry Fee</p>
                <p className="mt-0.5 font-mono font-bold text-[#00D4FF] tabular-nums truncate">
                  {t.entryType === 'Free' ? 'Free Entry' : formatINR(t.entryFee)}
                </p>
              </div>
              {t.rewardPerKill ? (
                <div className="min-w-0 sm:border-l sm:border-white/[0.06] sm:pl-2">
                  <p className="text-[10px] text-amber-400 font-medium">Per Kill</p>
                  <p className="mt-0.5 font-mono font-bold text-amber-300 tabular-nums truncate">
                    {formatINR(t.rewardPerKill)}
                  </p>
                </div>
              ) : null}
              <div className="min-w-0">
                <p className="text-[10px] text-slate-500">Prize Pool</p>
                <p className="mt-0.5 font-mono font-bold text-emerald-400 tabular-nums truncate">
                  {formatINR(t.prizePool)}
                </p>
              </div>
              <div className="min-w-0 text-right">
                <p className="text-[10px] text-slate-500">
                  {t.status === 'Upcoming' ? 'Starts In' : 'Status'}
                </p>
                <div className="mt-0.5 truncate">
                  {t.status === 'Upcoming' || t.status === 'Live' ? (
                    <Countdown targetIso={t.startTime} />
                  ) : (
                    <span className="font-mono text-xs font-semibold text-slate-300">
                      {t.status}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Available Slots Bar & Prize List Button */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400 truncate">
                  {isFull
                    ? `Lobby Full (${t.waitlistCount || 0} Waitlist)`
                    : `${Math.max(0, t.maxSlots - confirmed)} Slots Available`}
                </span>
                <span className="font-mono font-semibold text-white tabular-nums shrink-0">
                  {confirmed}/{t.maxSlots} Filled
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isFull ? 'bg-[#A855F7]' : 'bg-gradient-to-r from-[#00D4FF] to-emerald-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="pt-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowPrizeModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00D4FF] hover:underline"
                >
                  <Trophy className="h-3.5 w-3.5" />
                  <span>View Prize Breakdown</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Card Footer CTA */}
        <div className="px-4 py-3 border-t border-white/[0.06] bg-[#090B10]">
          {isOpenToRegister ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (onJoin) onJoin(t);
                else onSelect(t.id);
              }}
              className="w-full min-h-[40px] px-4 py-2 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors flex items-center justify-center shadow-sm"
            >
              {isFull ? 'Join Priority Waitlist' : `Register ${t.mode} Now`}
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(t.id);
              }}
              className="w-full min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-200 border border-white/15 bg-[#121622] hover:border-[#00D4FF] rounded-md transition-colors flex items-center justify-center"
            >
              {t.status === 'Upcoming' && t.registrationClosed
                ? 'Registration Closed · View Lobby'
                : t.status === 'Live'
                ? 'Open Live Match Hub'
                : 'View Results & Bracket'}
            </button>
          )}
        </div>
      </article>

      {/* Quick Prize List Modal */}
      {showPrizeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-[#00D4FF]/40 bg-[#0D1017] p-6 space-y-4 shadow-2xl relative"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-[#00D4FF]" />
                <h3 className="font-display text-lg font-bold text-white">Prize Breakdown & List</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrizeModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex items-center justify-between">
                <span className="text-slate-400">Total Prize Pool</span>
                <span className="font-mono text-base font-extrabold text-emerald-400">
                  {formatINR(t.prizePool)}
                </span>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex items-center justify-between">
                <span className="text-slate-400">Entry Fee</span>
                <span className="font-mono text-sm font-bold text-[#00D4FF]">
                  {t.entryType === 'Free' ? 'Free' : formatINR(t.entryFee)}
                </span>
              </div>
              {t.winningType && (
                <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex items-center justify-between">
                  <span className="text-slate-400">Win Type Format</span>
                  <span className="font-mono font-bold text-purple-400">{t.winningType}</span>
                </div>
              )}
              {t.rewardPerKill ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex items-center justify-between">
                  <span className="text-slate-400">Reward Per Kill</span>
                  <span className="font-mono text-sm font-bold text-amber-300">
                    {formatINR(t.rewardPerKill)} / kill
                  </span>
                </div>
              ) : null}

              <div className="space-y-2 pt-2">
                <p className="font-semibold text-slate-300">Position Prize Breakdown:</p>
                <div className="space-y-1.5 font-mono">
                  {(prizes.first || t.firstPrize) ? (
                    <div className="flex justify-between p-2 rounded bg-white/[0.02] border border-white/[0.05]">
                      <span className="text-slate-300">1st Place Prize</span>
                      <span className="text-emerald-400 font-bold">
                        {formatINR(prizes.first || t.firstPrize || 0)}
                      </span>
                    </div>
                  ) : null}
                  {(prizes.second || t.secondPrize) ? (
                    <div className="flex justify-between p-2 rounded bg-white/[0.02] border border-white/[0.05]">
                      <span className="text-slate-300">2nd Place Prize</span>
                      <span className="text-emerald-400 font-bold">
                        {formatINR(prizes.second || t.secondPrize || 0)}
                      </span>
                    </div>
                  ) : null}
                  {prizes.third ? (
                    <div className="flex justify-between p-2 rounded bg-white/[0.02] border border-white/[0.05]">
                      <span className="text-slate-300">3rd Place Prize</span>
                      <span className="text-emerald-400 font-bold">{formatINR(prizes.third)}</span>
                    </div>
                  ) : null}
                  {Array.isArray(prizes.extra) &&
                    prizes.extra.map((ex, idx) => (
                      <div key={idx} className="flex justify-between p-2 rounded bg-white/[0.02] border border-white/[0.05]">
                        <span className="text-slate-300">{ex.label}</span>
                        <span className="text-emerald-400 font-bold">{formatINR(ex.amount)}</span>
                      </div>
                    ))}
                  {prizes.mvp ? (
                    <div className="flex justify-between p-2 rounded bg-white/[0.02] border border-white/[0.05]">
                      <span className="text-purple-300">MVP Bonus Reward</span>
                      <span className="text-purple-400 font-bold">{formatINR(prizes.mvp)}</span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowPrizeModal(false);
                onSelect(t.id);
              }}
              className="w-full py-2 px-3.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
            >
              View Full Tournament Lobby & Register
            </button>
          </div>
        </div>
      )}
    </>
  );
}
