import { Crown, GitBranch, Trophy } from 'lucide-react';
import type { BracketMatch, BracketRound } from '../types';

interface TournamentBracketProps {
  bracketMatches: BracketMatch[];
  championTeam?: string | null;
}

const ROUND_ORDER: BracketRound[] = ['Quarterfinals', 'Semifinals', 'Final'];

function MatchBox({ match }: { match: BracketMatch }) {
  const winnerIsA =
    Boolean(match.winnerName) &&
    match.winnerName === match.teamAName &&
    (match.winnerRegId === match.teamARegId || !match.winnerRegId);
  const winnerIsB =
    Boolean(match.winnerName) &&
    match.winnerName === match.teamBName &&
    (match.winnerRegId === match.teamBRegId || !match.winnerRegId);

  return (
    <div className="rounded-lg border border-white/[0.1] bg-[#06070B] p-3 space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono font-bold text-[#00D4FF] truncate">{match.label}</span>
        <span
          className={`font-mono uppercase shrink-0 ${
            match.status === 'Live'
              ? 'text-red-400 font-bold'
              : match.status === 'Completed'
              ? 'text-emerald-400'
              : 'text-slate-400'
          }`}
        >
          {match.status}
        </span>
      </div>

      {/* Team A */}
      <div
        className={`flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 min-w-0 ${
          winnerIsA
            ? 'border-emerald-500/45 bg-emerald-500/10'
            : 'border-white/[0.06] bg-[#0D1017]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
            {match.teamASeed ? `#${match.teamASeed}` : '—'}
          </span>
          <span
            className={`text-xs font-semibold truncate ${
              winnerIsA ? 'text-white' : match.teamAName === 'BYE' ? 'text-slate-500' : 'text-slate-200'
            }`}
          >
            {match.teamAName}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.scoreA !== null && match.scoreA !== undefined && (
            <span className="font-mono text-xs font-bold text-white tabular-nums">
              {match.scoreA}
            </span>
          )}
          {winnerIsA && (
            <span className="font-mono text-[10px] font-bold uppercase text-emerald-400">
              WIN
            </span>
          )}
        </div>
      </div>

      {/* Team B */}
      <div
        className={`flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 min-w-0 ${
          winnerIsB
            ? 'border-emerald-500/45 bg-emerald-500/10'
            : 'border-white/[0.06] bg-[#0D1017]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
            {match.teamBSeed ? `#${match.teamBSeed}` : '—'}
          </span>
          <span
            className={`text-xs font-semibold truncate ${
              winnerIsB ? 'text-white' : match.teamBName === 'BYE' ? 'text-slate-500' : 'text-slate-200'
            }`}
          >
            {match.teamBName}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.scoreB !== null && match.scoreB !== undefined && (
            <span className="font-mono text-xs font-bold text-white tabular-nums">
              {match.scoreB}
            </span>
          )}
          {winnerIsB && (
            <span className="font-mono text-[10px] font-bold uppercase text-emerald-400">
              WIN
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function TournamentBracket({ bracketMatches, championTeam }: TournamentBracketProps) {
  if (!bracketMatches || bracketMatches.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 flex items-center gap-3 text-xs text-slate-400">
        <GitBranch className="h-4 w-4 text-[#00D4FF] shrink-0" />
        <span>
          Knockout bracket tree will appear once Admin generates the tournament bracket from confirmed squads.
        </span>
      </div>
    );
  }

  const roundsPresent = ROUND_ORDER.filter((r) =>
    bracketMatches.some((m) => m.round === r)
  );

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <GitBranch className="h-5 w-5 text-[#00D4FF] shrink-0" />
          <div className="min-w-0">
            <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
              Official Knockout Bracket
            </h3>
            <p className="text-xs text-slate-400">
              Live winner progression from opening round to Championship Final.
            </p>
          </div>
        </div>

        {championTeam && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 min-w-0">
            <Crown className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="text-xs font-bold text-amber-200 truncate">
              Champion: {championTeam}
            </span>
          </div>
        )}
      </div>

      {/* Desktop Connected Tree (lg+) */}
      <div className="hidden lg:grid gap-6 items-stretch" style={{ gridTemplateColumns: `repeat(${roundsPresent.length + (championTeam ? 1 : 0)}, minmax(0, 1fr))` }}>
        {roundsPresent.map((round) => {
          const matches = bracketMatches
            .filter((m) => m.round === round)
            .sort((a, b) => a.matchNumber - b.matchNumber);
          return (
            <div key={round} className="flex flex-col justify-between gap-3 min-w-0">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#A855F7] text-center">
                {round}
              </p>
              <div className="flex-1 flex flex-col justify-around gap-4">
                {matches.map((m) => (
                  <MatchBox key={m.id} match={m} />
                ))}
              </div>
            </div>
          );
        })}

        {championTeam && (
          <div className="flex flex-col justify-between gap-3 min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300 text-center">
              Champion
            </p>
            <div className="flex-1 flex items-center">
              <div className="w-full rounded-xl border border-amber-400/45 bg-amber-500/10 p-4 text-center space-y-2">
                <Trophy className="h-7 w-7 text-amber-300 mx-auto" />
                <p className="font-mono text-[10px] uppercase tracking-wider text-amber-200">
                  Tournament Winner
                </p>
                <p className="font-display text-xl font-bold text-white break-words">
                  {championTeam}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Stacked Vertical Rounds (< lg, zero horizontal scroll) */}
      <div className="lg:hidden space-y-5">
        {roundsPresent.map((round) => {
          const matches = bracketMatches
            .filter((m) => m.round === round)
            .sort((a, b) => a.matchNumber - b.matchNumber);
          return (
            <div key={round} className="space-y-2.5 min-w-0">
              <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-[#A855F7]">
                {round}
              </h4>
              <div className="space-y-2.5">
                {matches.map((m) => (
                  <MatchBox key={m.id} match={m} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
