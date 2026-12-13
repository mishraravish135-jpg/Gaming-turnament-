import React, { useEffect, useState } from 'react';
import { Crown, GitBranch, RefreshCw, RotateCcw, Trash2, Trophy } from 'lucide-react';
import { adminApiFetch } from '../../lib/api';
import type { BracketMatch, BracketRound } from '../../types';
import type { AdminOverviewData } from './adminTypes';

interface SectionBracketProps {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

const ROUND_ORDER: BracketRound[] = ['Quarterfinals', 'Semifinals', 'Final'];

export function SectionBracketManagement({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: SectionBracketProps) {
  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const [bracketSize, setBracketSize] = useState<4 | 8>(4);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [scoreInputs, setScoreInputs] = useState<Record<string, { a: string; b: string }>>({});

  const tourMatches = (data.bracketMatches || [])
    .filter((m) => (activeTour ? m.tournamentId === activeTour.id : false))
    .sort((a, b) => a.roundOrder - b.roundOrder || a.matchNumber - b.matchNumber);

  const confirmedCount = activeTour
    ? data.registrations.filter(
        (r) => r.tournamentId === activeTour.id && r.status === 'Confirmed'
      ).length
    : 0;

  useEffect(() => {
    const next: Record<string, { a: string; b: string }> = {};
    for (const m of tourMatches) {
      next[m.id] = {
        a: m.scoreA !== null && m.scoreA !== undefined ? String(m.scoreA) : '',
        b: m.scoreB !== null && m.scoreB !== undefined ? String(m.scoreB) : '',
      };
    }
    setScoreInputs(next);
  }, [activeTour?.id, data.bracketMatches]);

  const handleGenerate = async () => {
    if (!activeTour) return;
    setBusyId('generate');
    try {
      await adminApiFetch<{
        matches: BracketMatch[];
        tournament?: { championTeam?: string | null };
      }>(`/api/admin/tournaments/${activeTour.id}/bracket/generate`, {
        method: 'POST',
        body: JSON.stringify({ bracketSize }),
      });
      onNotify(
        `Generated ${bracketSize}-team knockout bracket for "${activeTour.title}".`
      );
    } catch (e) {
      onError(e, 'Failed to generate knockout bracket.');
    } finally {
      setBusyId(null);
    }
  };

  const handleClearBracket = async () => {
    if (!activeTour || tourMatches.length === 0) return;
    setBusyId('clear');
    try {
      await adminApiFetch(`/api/admin/tournaments/${activeTour.id}/bracket`, {
        method: 'DELETE',
      });
      onNotify(`Cleared knockout bracket for "${activeTour.title}".`);
    } catch (e) {
      onError(e, 'Failed to clear tournament bracket.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateMatch = async (
    match: BracketMatch,
    payload: {
      winnerSide?: 'A' | 'B' | 'CLEAR';
      status?: BracketMatch['status'];
    }
  ) => {
    setBusyId(match.id);
    try {
      const s = scoreInputs[match.id];
      const parsedA = s?.a !== '' && s?.a !== undefined ? Number(s.a) : match.scoreA;
      const parsedB = s?.b !== '' && s?.b !== undefined ? Number(s.b) : match.scoreB;
      await adminApiFetch<{
        match: BracketMatch;
        affectedMatches?: BracketMatch[];
        tournament?: { championTeam?: string | null } | null;
      }>(`/api/admin/brackets/matches/${match.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          scoreA: Number.isFinite(parsedA as number) ? parsedA : null,
          scoreB: Number.isFinite(parsedB as number) ? parsedB : null,
          ...(payload.winnerSide !== undefined ? { winnerSide: payload.winnerSide } : {}),
          ...(payload.status ? { status: payload.status } : {}),
        }),
      });
      onNotify(
        payload.winnerSide === 'CLEAR'
          ? `Reset winner for ${match.label} and cleared downstream progression.`
          : `Updated ${match.label} bracket progression.`
      );
    } catch (e) {
      onError(e, 'Failed to update bracket match.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Tournament selector & bracket generator controls */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div className="md:col-span-1">
            <label className="block text-slate-400 mb-1">Select Tournament</label>
            <select
              value={activeTour?.id || ''}
              onChange={(e) => onSelectTourId(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              {data.tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Bracket Format</label>
            <select
              value={bracketSize}
              onChange={(e) => setBracketSize(Number(e.target.value) === 8 ? 8 : 4)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              <option value={4}>4-Team Knockout (Semifinals → Final)</option>
              <option value={8}>8-Team Knockout (Quarterfinals → Semis → Final)</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!activeTour || busyId === 'generate'}
              onClick={() => void handleGenerate()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap"
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>{tourMatches.length > 0 ? 'Regenerate Bracket' : 'Generate Bracket'}</span>
            </button>
            {tourMatches.length > 0 && (
              <button
                type="button"
                disabled={busyId === 'clear'}
                onClick={() => void handleClearBracket()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded font-semibold text-red-300 border border-red-500/35 hover:bg-red-500/10 disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
          <span>
            Confirmed squads available for seeding:{' '}
            <strong className="font-mono text-[#00D4FF] tabular-nums">{confirmedCount}</strong>{' '}
            (empty seeds auto-assign BYE and advance opponent automatically).
          </span>
          <span>
            Changing an earlier round winner automatically resets and updates downstream rounds.
          </span>
        </div>
      </div>

      {/* Champion Banner */}
      {activeTour?.championTeam && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Crown className="h-5 w-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                Tournament Champion Crowned
              </p>
              <p className="font-display text-lg font-bold text-white truncate">
                {activeTour.championTeam}
              </p>
            </div>
          </div>
          <Trophy className="h-5 w-5 text-amber-300 shrink-0" />
        </div>
      )}

      {/* Round-by-Round Bracket Controls */}
      {tourMatches.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-8 text-center text-slate-400">
          No knockout bracket generated yet for{' '}
          <span className="text-white font-semibold">{activeTour?.title || 'this tournament'}</span>.
          Choose 4-Team or 8-Team format above and click{' '}
          <span className="text-[#00D4FF] font-semibold">Generate Bracket</span>.
        </div>
      ) : (
        <div className="space-y-5">
          {ROUND_ORDER.map((round) => {
            const roundMatches = tourMatches.filter((m) => m.round === round);
            if (roundMatches.length === 0) return null;
            return (
              <div
                key={round}
                className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                  <h4 className="font-display text-lg font-bold text-white uppercase tracking-wide">
                    {round}
                  </h4>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {roundMatches.filter((m) => m.status === 'Completed').length}/
                    {roundMatches.length} Completed
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {roundMatches.map((m) => {
                    const scores = scoreInputs[m.id] || { a: '', b: '' };
                    const canPickA =
                      m.teamAName && m.teamAName !== 'TBD' && m.teamAName !== 'BYE';
                    const canPickB =
                      m.teamBName && m.teamBName !== 'TBD' && m.teamBName !== 'BYE';
                    const winnerIsA =
                      Boolean(m.winnerName) &&
                      m.winnerName === m.teamAName &&
                      (m.winnerRegId === m.teamARegId || !m.winnerRegId);
                    const winnerIsB =
                      Boolean(m.winnerName) &&
                      m.winnerName === m.teamBName &&
                      (m.winnerRegId === m.teamBRegId || !m.winnerRegId);

                    return (
                      <div
                        key={m.id}
                        className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#00D4FF]">
                            {m.label}
                          </span>
                          <div className="flex items-center gap-2">
                            <select
                              value={m.status}
                              disabled={busyId === m.id}
                              onChange={(e) =>
                                void handleUpdateMatch(m, {
                                  status: e.target.value as BracketMatch['status'],
                                })
                              }
                              className="rounded border border-white/15 bg-[#06070B] px-2 py-1 text-[11px] text-white"
                            >
                              <option value="Pending">Pending</option>
                              <option value="Scheduled">Scheduled</option>
                              <option value="Live">Live</option>
                              <option value="Completed">Completed</option>
                            </select>
                            {m.winnerName && (
                              <button
                                type="button"
                                disabled={busyId === m.id}
                                onClick={() => void handleUpdateMatch(m, { winnerSide: 'CLEAR' })}
                                title="Clear winner and reset downstream slots"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-500/35 text-amber-300 hover:bg-amber-500/10 whitespace-nowrap"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Reset</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Team A row */}
                        <div
                          className={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 ${
                            winnerIsA
                              ? 'border-emerald-500/45 bg-emerald-500/10'
                              : 'border-white/[0.06] bg-[#06070B]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                              {m.teamASeed ? `#${m.teamASeed}` : '—'}
                            </span>
                            <span className="font-semibold text-white truncate">
                              {m.teamAName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              min={0}
                              max={999}
                              placeholder="Pts"
                              value={scores.a}
                              onChange={(e) =>
                                setScoreInputs((prev) => ({
                                  ...prev,
                                  [m.id]: { ...scores, a: e.target.value },
                                }))
                              }
                              className="w-14 rounded border border-white/15 bg-[#0D1017] px-2 py-1 text-center font-mono text-white tabular-nums"
                            />
                            <button
                              type="button"
                              disabled={!canPickA || busyId === m.id}
                              onClick={() => void handleUpdateMatch(m, { winnerSide: 'A' })}
                              className={`px-2.5 py-1 rounded font-bold whitespace-nowrap ${
                                winnerIsA
                                  ? 'bg-emerald-400 text-[#06070B]'
                                  : 'border border-white/15 text-slate-200 hover:border-[#00D4FF]'
                              } disabled:opacity-40`}
                            >
                              {winnerIsA ? 'Winner ✓' : 'Set Win'}
                            </button>
                          </div>
                        </div>

                        {/* Team B row */}
                        <div
                          className={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 ${
                            winnerIsB
                              ? 'border-emerald-500/45 bg-emerald-500/10'
                              : 'border-white/[0.06] bg-[#06070B]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                              {m.teamBSeed ? `#${m.teamBSeed}` : '—'}
                            </span>
                            <span className="font-semibold text-white truncate">
                              {m.teamBName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              min={0}
                              max={999}
                              placeholder="Pts"
                              value={scores.b}
                              onChange={(e) =>
                                setScoreInputs((prev) => ({
                                  ...prev,
                                  [m.id]: { ...scores, b: e.target.value },
                                }))
                              }
                              className="w-14 rounded border border-white/15 bg-[#0D1017] px-2 py-1 text-center font-mono text-white tabular-nums"
                            />
                            <button
                              type="button"
                              disabled={!canPickB || busyId === m.id}
                              onClick={() => void handleUpdateMatch(m, { winnerSide: 'B' })}
                              className={`px-2.5 py-1 rounded font-bold whitespace-nowrap ${
                                winnerIsB
                                  ? 'bg-emerald-400 text-[#06070B]'
                                  : 'border border-white/15 text-slate-200 hover:border-[#00D4FF]'
                              } disabled:opacity-40`}
                            >
                              {winnerIsB ? 'Winner ✓' : 'Set Win'}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {m.nextMatchId
                              ? `Advances winner to next round (Slot ${m.nextSlot})`
                              : 'Championship Final'}
                          </span>
                          <button
                            type="button"
                            disabled={busyId === m.id}
                            onClick={() => void handleUpdateMatch(m, {})}
                            className="inline-flex items-center gap-1 text-[#00D4FF] hover:underline whitespace-nowrap"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Save Scores</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
