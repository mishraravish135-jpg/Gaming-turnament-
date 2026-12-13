import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Download,
  Eye,
  KeyRound,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { adminApiFetch, formatDateTime, formatINR } from '../../lib/api';
import type {
  AdminMatch,
  DeclaredWinnerPlacement,
  MatchPairing,
  MatchResult,
  MatchStatus,
  Payment,
  RefundRequest,
  Registration,
  Tournament,
  WithdrawalRequest,
} from '../../types';
import { toDatetimeLocalValue, type AdminOverviewData } from './adminTypes';

/* ============================================================================
 * SECTION 07 — MATCH MANAGEMENT
 * ==========================================================================*/
interface Section07Props {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  canAccessRoomSecurity: boolean;
  isOwner?: boolean;
  onOpenRoomSecurity: () => void;
  onTriggerCompletionModal?: (tournament: Tournament, match: AdminMatch) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section07MatchManagement({
  data,
  selectedTourId,
  onSelectTourId,
  canAccessRoomSecurity,
  isOwner,
  onOpenRoomSecurity,
  onTriggerCompletionModal,
  onNotify,
  onError,
}: Section07Props) {
  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const selectedTourMatches = data.matches
    .filter((m) => (activeTour ? m.tournamentId === activeTour.id : false))
    .sort((a, b) => a.matchNumber - b.matchNumber);
  const activeTourRegs = data.registrations.filter(
    (r) => activeTour && r.tournamentId === activeTour.id && r.status !== 'Cancelled'
  );

  const [winnerDrafts, setWinnerDrafts] = useState<
    Record<
      string,
      {
        open: boolean;
        regId: string;
        placementLabel: string;
        amount: string;
        beneficiaryMode: 'CAPTAIN_FULL' | 'EQUAL_SPLIT' | 'CUSTOM_SPLIT';
        isDraw: boolean;
        drawReason: string;
        notes: string;
        busy: boolean;
      }
    >
  >({});

  const [mName, setMName] = useState('');
  const [mNumber, setMNumber] = useState('1');
  const [mScheduledAt, setMScheduledAt] = useState('');
  const [mMap, setMMap] = useState<string>(activeTour?.map || 'Bermuda');
  const [mType, setMType] = useState<string>(activeTour?.gameMode || 'Battle Royale');
  const [mStatus, setMStatus] = useState<MatchStatus>('Upcoming');
  const [mAnnouncement, setMAnnouncement] = useState('');
  const [mRoomId, setMRoomId] = useState('');
  const [mRoomPassword, setMRoomPassword] = useState('');
  const [mRoomPublishAt, setMRoomPublishAt] = useState('');
  const [confirmDeleteMatchId, setConfirmDeleteMatchId] = useState<string | null>(null);

  const [matchEdits, setMatchEdits] = useState<
    Record<
      string,
      {
        title: string;
        matchNumber: string;
        map: string;
        matchType: string;
        status: MatchStatus;
        announcement: string;
        scheduledAt: string;
        roomId: string;
        roomPassword: string;
        roomPublishAt: string;
      }
    >
  >({});

  useEffect(() => {
    if (activeTour) {
      setMMap(activeTour.map);
      setMType(activeTour.gameMode || 'Battle Royale');
    }
  }, [activeTour]);

  useEffect(() => {
    const next: typeof matchEdits = {};
    for (const m of data.matches) {
      next[m.id] = {
        title: m.title,
        matchNumber: String(m.matchNumber),
        map: m.map,
        matchType: m.matchType || 'Battle Royale',
        status: m.status,
        announcement: m.announcement || '',
        scheduledAt: toDatetimeLocalValue(m.scheduledAt),
        roomId: m.roomId || '',
        roomPassword: m.roomPassword || '',
        roomPublishAt: toDatetimeLocalValue(m.roomPublishAt),
      };
    }
    setMatchEdits(next);
  }, [data.matches]);

  const handleCreateManualMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTour) return;
    if (!mName.trim() || !mScheduledAt) {
      onError(new Error('Match Name and Scheduled Date & Time are required.'), 'Missing fields.');
      return;
    }
    try {
      const res = await adminApiFetch<{ match: AdminMatch }>(
        `/api/admin/tournaments/${activeTour.id}/matches`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: mName.trim(),
            matchNumber: Number(mNumber) || undefined,
            map: mMap,
            matchType: mType,
            scheduledAt: new Date(mScheduledAt).toISOString(),
            status: mStatus,
            announcement: mAnnouncement.trim(),
            roomId: mRoomId.trim(),
            roomPassword: mRoomPassword.trim(),
            roomPublishAt: mRoomPublishAt ? new Date(mRoomPublishAt).toISOString() : null,
          }),
        }
      );
      setMName('');
      setMNumber(String((Number(mNumber) || 1) + 1));
      setMScheduledAt('');
      setMAnnouncement('');
      setMRoomId('');
      setMRoomPassword('');
      setMRoomPublishAt('');
      onNotify(`Match "${res.match.title}" scheduled.`);
    } catch (e) {
      onError(e, 'Failed to create match.');
    }
  };

  const handleSaveMatchSchedule = async (m: AdminMatch) => {
    const edit = matchEdits[m.id];
    if (!edit) return;
    try {
      const res = await adminApiFetch<{ match: AdminMatch }>(`/api/admin/matches/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: edit.title,
          matchNumber: Number(edit.matchNumber) || undefined,
          map: edit.map,
          matchType: edit.matchType,
          status: edit.status,
          announcement: edit.announcement,
          scheduledAt: edit.scheduledAt ? new Date(edit.scheduledAt).toISOString() : undefined,
          roomId: edit.roomId.trim(),
          roomPassword: edit.roomPassword.trim(),
          roomPublishAt: edit.roomPublishAt ? new Date(edit.roomPublishAt).toISOString() : null,
        }),
      });
      onNotify(`Match #${res.match.matchNumber} schedule & room credentials updated.`);
    } catch (e) {
      onError(e, 'Failed to update match.');
    }
  };

  const handleDeleteMatch = async (matchId: string) => {
    try {
      await adminApiFetch(`/api/admin/matches/${matchId}`, { method: 'DELETE' });
      setConfirmDeleteMatchId(null);
      onNotify('Match removed from schedule.');
    } catch (e) {
      onError(e, 'Failed to delete match.');
    }
  };

  const handleRunBlindDraw = async (tourId: string) => {
    try {
      const res = await adminApiFetch<{ digest: string | null }>(
        `/api/tournaments/${tourId}/auto-pairings`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      onNotify(`Cryptographic Blind Matchmaking completed (${res.digest || 'rng'}).`);
    } catch (e) {
      onError(e, 'Could not run blind matchmaking.');
    }
  };

  const handleRecordPairingWinner = async (pairingId: string, winnerTeamName: string) => {
    try {
      const res = await adminApiFetch<{ nextRoundCreated: MatchPairing[] }>(
        `/api/admin/pairings/${pairingId}/winner`,
        { method: 'POST', body: JSON.stringify({ winnerTeamName }) }
      );
      const nextMsg =
        res.nextRoundCreated && res.nextRoundCreated.length > 0
          ? `Winner recorded (${winnerTeamName}) and next Knockout round auto-paired!`
          : `Verified winner recorded: ${winnerTeamName}.`;
      onNotify(nextMsg);
    } catch (e) {
      onError(e, 'Could not record pairing winner.');
    }
  };

  const handleLifecycleTransition = async (matchId: string, toStatus: MatchStatus, note?: string) => {
    const currentMatch = data.matches.find((m) => m.id === matchId);
    if (
      activeTour &&
      currentMatch &&
      ['Completed', 'Result Pending'].includes(toStatus) &&
      ['Live', 'Running', 'In Progress', 'Room Open', 'Room Details Published'].includes(currentMatch.status) &&
      onTriggerCompletionModal
    ) {
      onTriggerCompletionModal(activeTour, currentMatch);
      return;
    }
    try {
      const res = await adminApiFetch<{ match: AdminMatch }>(
        `/api/admin/matches/${matchId}/lifecycle`,
        {
          method: 'POST',
          body: JSON.stringify({ toStatus, note }),
        }
      );
      onNotify(`${res.match.matchCode || res.match.id} transitioned -> ${res.match.status}.`);
    } catch (e) {
      onError(e, 'Failed to change match lifecycle status.');
    }
  };

  const handleAnnounceWinnerCredit = async (m: AdminMatch) => {
    const draft = winnerDrafts[m.id];
    if (!draft || draft.busy) return;
    setWinnerDrafts((prev) => ({ ...prev, [m.id]: { ...draft, busy: true } }));
    try {
      const res = await adminApiFetch<{
        match: AdminMatch;
        announcement: { winnerName: string; winningAmount: number };
      }>(`/api/admin/matches/${m.id}/announce-winner`, {
        method: 'POST',
        body: JSON.stringify(
          draft.isDraw
            ? {
                isDraw: true,
                drawReason: draft.drawReason.trim() || 'Match ended in official Draw',
                notes: draft.notes.trim(),
              }
            : {
                registrationId: draft.regId || undefined,
                placementLabel: draft.placementLabel.trim() || '1st Place Winner',
                winningAmount: Number(draft.amount),
                beneficiaryMode: draft.beneficiaryMode,
                notes: draft.notes.trim(),
              }
        ),
      });
      setWinnerDrafts((prev) => ({
        ...prev,
        [m.id]: { ...draft, open: false, busy: false },
      }));
      onNotify(
        draft.isDraw
          ? `${m.matchCode || m.id} marked Draw.`
          : `Winner announced (${res.announcement.winnerName}) & ${formatINR(
              res.announcement.winningAmount
            )} credited directly to verified Wallet!`
      );
    } catch (e) {
      setWinnerDrafts((prev) => ({ ...prev, [m.id]: { ...draft, busy: false } }));
      onError(e, 'Could not announce winner & credit wallet.');
    }
  };

  const handleReverseWinnerCredit = async (matchId: string) => {
    try {
      const res = await adminApiFetch<{ match: AdminMatch }>(
        `/api/admin/matches/${matchId}/reverse-winner`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: 'Audited Owner correction prior to updated result' }),
        }
      );
      onNotify(`Winning credit reversed for ${res.match.matchCode || res.match.id}.`);
    } catch (e) {
      onError(e, 'Could not reverse match winning credit.');
    }
  };

  const selectedPairings = (data.matchPairings || []).filter((p) =>
    activeTour ? p.tournamentId === activeTour.id : true
  );
  const hasCompletedPairing = selectedPairings.some((p) => p.status === 'Completed');

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#06070B] p-4">
        <p className="text-slate-400">
          Schedule matches, edit maps/types/announcements, and run cryptographic blind bracket pairings.
        </p>
        <select
          value={activeTour?.id || ''}
          onChange={(e) => onSelectTourId(e.target.value)}
          className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
        >
          {data.tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.status})
            </option>
          ))}
        </select>
      </div>

      {/* Create Match Manually */}
      {activeTour && (
        <form
          onSubmit={handleCreateManualMatch}
          className="rounded-xl border border-[#00D4FF]/30 bg-[#06070B] p-5 space-y-4"
        >
          <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-[#00D4FF]" />
            <span>Create Match — {activeTour.title}</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="lg:col-span-2">
              <label className="block text-slate-400 mb-1">Match Name *</label>
              <input
                type="text"
                required
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="e.g. Qualifier Lobby A — Bermuda"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Match Number *</label>
              <input
                type="number"
                min={1}
                required
                value={mNumber}
                onChange={(e) => setMNumber(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Match Status</label>
              <select
                value={mStatus}
                onChange={(e) => setMStatus(e.target.value as MatchStatus)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="Upcoming">Upcoming</option>
                <option value="Live">Live</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Match Time *</label>
              <input
                type="datetime-local"
                required
                value={mScheduledAt}
                onChange={(e) => setMScheduledAt(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Map Selection *</label>
              <input
                type="text"
                required
                value={mMap}
                onChange={(e) => setMMap(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Match Type *</label>
              <input
                type="text"
                required
                value={mType}
                onChange={(e) => setMType(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Custom Room ID (Optional)</label>
              <input
                type="text"
                value={mRoomId}
                onChange={(e) => setMRoomId(e.target.value)}
                placeholder="Free Fire Room ID"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Room Password (Optional)</label>
              <input
                type="text"
                value={mRoomPassword}
                onChange={(e) => setMRoomPassword(e.target.value)}
                placeholder="Room Password"
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Auto-Publish Timer (Room Details Release)</label>
              <input
                type="datetime-local"
                value={mRoomPublishAt}
                onChange={(e) => setMRoomPublishAt(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div className="flex items-end gap-2 lg:col-span-3">
              <div className="flex-1">
                <label className="block text-slate-400 mb-1">Announcement</label>
                <input
                  type="text"
                  value={mAnnouncement}
                  onChange={(e) => setMAnnouncement(e.target.value)}
                  placeholder="Lobby notice..."
                  className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded whitespace-nowrap"
              >
                Add Match
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Scheduled Matches History & Editor (Room Secrets Masked Here) */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
        <h4 className="font-display text-lg font-bold text-white">
          Match Schedule & History ({selectedTourMatches.length})
        </h4>
        {selectedTourMatches.length === 0 ? (
          <p className="text-slate-500">No matches scheduled yet for this tournament.</p>
        ) : (
          <div className="space-y-3">
            {selectedTourMatches.map((m) => {
              const edit = matchEdits[m.id] || {
                title: m.title,
                matchNumber: String(m.matchNumber),
                map: m.map,
                matchType: m.matchType || 'Battle Royale',
                status: m.status,
                announcement: m.announcement || '',
                scheduledAt: toDatetimeLocalValue(m.scheduledAt),
              };
              const isReleased =
                m.status === 'Room Details Published' ||
                m.status === 'Room Open' ||
                m.status === 'Live';

              const draft = winnerDrafts[m.id] || {
                open: false,
                regId: activeTourRegs[0]?.id || '',
                placementLabel: '1st Place Winner',
                amount: String(activeTour?.prizeDistribution?.first || activeTour?.prizePool || 500),
                beneficiaryMode: 'CAPTAIN_FULL' as const,
                isDraw: false,
                drawReason: '',
                notes: '',
                busy: false,
              };

              return (
                <div
                  key={m.id}
                  className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-[#00D4FF] font-bold">
                      {m.matchCode || m.id} · Lifecycle: <strong className="text-white">{m.status}</strong>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleLifecycleTransition(m.id, 'Ready')}
                        className="px-2 py-1 rounded border border-white/15 text-slate-300 hover:border-[#00D4FF]"
                      >
                        Ready
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLifecycleTransition(m.id, 'Running')}
                        className="px-2 py-1 rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 font-semibold"
                      >
                        Run Match
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLifecycleTransition(m.id, 'Result Pending')}
                        className="px-2 py-1 rounded border border-amber-500/35 bg-amber-500/10 text-amber-300 font-semibold"
                      >
                        End → Complete / Results
                      </button>
                      {activeTour && onTriggerCompletionModal && (
                        <button
                          type="button"
                          onClick={() => onTriggerCompletionModal(activeTour, m)}
                          className="px-2.5 py-1 rounded bg-emerald-400 hover:bg-emerald-300 text-[#06070B] font-bold"
                        >
                          Publish Kills / Winners
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setWinnerDrafts((prev) => ({
                            ...prev,
                            [m.id]: { ...draft, open: !draft.open },
                          }))
                        }
                        className="px-2.5 py-1 rounded bg-[#A855F7] text-white font-bold"
                      >
                        {draft.open ? 'Close Winner Form' : 'Announce Winner & Credit Wallet'}
                      </button>
                    </div>
                  </div>

                  {m.winnerAnnouncement && (
                    <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-emerald-200 font-semibold">
                        Confirmed Winner: {m.winnerAnnouncement.winnerName} ({m.winnerAnnouncement.teamName}) ·{' '}
                        {formatINR(m.winnerAnnouncement.winningAmount)} · {m.winnerAnnouncement.winningCreditStatus}
                      </span>
                      {isOwner && m.winnerAnnouncement.status === 'Completed' && (
                        <button
                          type="button"
                          onClick={() => void handleReverseWinnerCredit(m.id)}
                          className="px-2 py-1 rounded border border-red-500/40 text-red-200 hover:bg-red-500/20 font-semibold"
                        >
                          Owner Reverse Credit
                        </button>
                      )}
                    </div>
                  )}

                  {draft.open && (
                    <div className="rounded-lg border border-[#A855F7]/35 bg-[#06070B] p-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">
                          Announce Winner &amp; Auto-Credit Wallet ({m.matchCode || m.id})
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-amber-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.isDraw}
                            onChange={(e) =>
                              setWinnerDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...draft, isDraw: e.target.checked },
                              }))
                            }
                          />
                          <span>Mark Match Draw (No Payout)</span>
                        </label>
                      </div>

                      {draft.isDraw ? (
                        <input
                          type="text"
                          value={draft.drawReason}
                          onChange={(e) =>
                            setWinnerDrafts((prev) => ({
                              ...prev,
                              [m.id]: { ...draft, drawReason: e.target.value },
                            }))
                          }
                          placeholder="Reason for match Draw..."
                          className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                        />
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <select
                            value={draft.regId}
                            onChange={(e) =>
                              setWinnerDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...draft, regId: e.target.value },
                              }))
                            }
                            className="sm:col-span-2 rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                          >
                            {activeTourRegs.length === 0 ? (
                              <option value="">No registered squads in tournament</option>
                            ) : (
                              activeTourRegs.map((r) => (
                                <option key={r.id} value={r.id}>
                                  Slot #{r.slotNumber ?? '-'} · {r.teamName} ({r.captainName} · {r.status})
                                </option>
                              ))
                            )}
                          </select>
                          <input
                            type="text"
                            value={draft.placementLabel}
                            onChange={(e) =>
                              setWinnerDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...draft, placementLabel: e.target.value },
                              }))
                            }
                            placeholder="Placement (e.g. 1st Place Winner)"
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                          />
                          <input
                            type="number"
                            min={1}
                            value={draft.amount}
                            onChange={(e) =>
                              setWinnerDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...draft, amount: e.target.value },
                              }))
                            }
                            placeholder="Winning Prize (₹)"
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                          />
                          <select
                            value={draft.beneficiaryMode}
                            onChange={(e) =>
                              setWinnerDrafts((prev) => ({
                                ...prev,
                                [m.id]: {
                                  ...draft,
                                  beneficiaryMode: e.target.value as typeof draft.beneficiaryMode,
                                },
                              }))
                            }
                            className="sm:col-span-2 rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                          >
                            <option value="CAPTAIN_FULL">CAPTAIN_FULL (Solo / Captain receives 100%)</option>
                            <option value="EQUAL_SPLIT">EQUAL_SPLIT (Divide across linked squad players)</option>
                          </select>
                          <input
                            type="text"
                            value={draft.notes}
                            onChange={(e) =>
                              setWinnerDrafts((prev) => ({
                                ...prev,
                                [m.id]: { ...draft, notes: e.target.value },
                              }))
                            }
                            placeholder="Result verification note..."
                            className="sm:col-span-2 rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                          />
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={draft.busy}
                          onClick={() => void handleAnnounceWinnerCredit(m)}
                          className="px-4 py-2 rounded font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50"
                        >
                          {draft.busy
                            ? 'Crediting...'
                            : draft.isDraw
                            ? 'Confirm Official Draw'
                            : 'Confirm Winner & Credit Wallet'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
                    <input
                      type="text"
                      value={edit.title}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, title: e.target.value },
                        }))
                      }
                      className="lg:col-span-2 rounded border border-white/15 bg-[#06070B] px-3 py-1.5 font-bold text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={edit.matchNumber}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, matchNumber: e.target.value },
                        }))
                      }
                      className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 font-mono text-white"
                    />
                    <select
                      value={edit.status}
                      onChange={(e) => {
                        const nextVal = e.target.value as MatchStatus;
                        if (
                          activeTour &&
                          nextVal === 'Completed' &&
                          ['Live', 'Running', 'In Progress', 'Room Open', 'Room Details Published'].includes(m.status) &&
                          onTriggerCompletionModal
                        ) {
                          onTriggerCompletionModal(activeTour, m);
                          return;
                        }
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, status: nextVal },
                        }));
                      }}
                      className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
                    >
                      <option value="Upcoming">Upcoming</option>
                      <option value="Ready">Ready</option>
                      <option value="Running">Running</option>
                      <option value="Live">Live</option>
                      <option value="Result Pending">Result Pending</option>
                      <option value="Completed">Completed</option>
                      <option value="Draw">Draw</option>
                      <option value="Disputed">Disputed</option>
                      <option value="Cancelled">Cancelled</option>
                      <option value="Room Details Published">Room Details Published</option>
                    </select>
                    <div className="flex items-center justify-end gap-2">
                      {(() => {
                        const isLiveMatch =
                          ['Live', 'Running', 'In Progress', 'Room Open', 'Result Pending', 'Verifying'].includes(m.status) ||
                          (m.status === 'Room Details Published' &&
                            activeTour?.status !== 'Completed' &&
                            activeTour?.status !== 'Cancelled') ||
                          activeTour?.status === 'Live';
                        const hasWinnerLock = Boolean(
                          m.winnerAnnouncement &&
                            m.winnerAnnouncement.winningAmount > 0 &&
                            m.winnerAnnouncement.winningCreditStatus !== 'Disputed'
                        );
                        if (isLiveMatch || hasWinnerLock) {
                          return (
                            <button
                              type="button"
                              disabled
                              className="p-1.5 rounded border border-white/10 text-slate-600 cursor-not-allowed opacity-60"
                              title={
                                hasWinnerLock
                                  ? 'Match has active winner payout credit; reverse credit before deleting'
                                  : 'Live/active matches cannot be deleted before completion or cancellation'
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          );
                        }
                        if (confirmDeleteMatchId === m.id) {
                          return (
                            <div className="inline-flex items-center gap-1 rounded border border-red-500/45 bg-red-500/10 px-1.5 py-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteMatch(m.id)}
                                className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold text-[11px]"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMatchId(null)}
                                className="px-2 py-0.5 rounded border border-white/15 text-slate-300 hover:text-white text-[11px]"
                              >
                                Cancel
                              </button>
                            </div>
                          );
                        }
                        return (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMatchId(m.id)}
                            className="p-1.5 rounded border border-white/10 text-slate-400 hover:text-red-400"
                            title="Delete Match"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                    <input
                      type="datetime-local"
                      value={edit.scheduledAt}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, scheduledAt: e.target.value },
                        }))
                      }
                      className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 font-mono text-white"
                      title="Match Scheduled Time"
                    />
                    <input
                      type="text"
                      value={edit.map}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, map: e.target.value },
                        }))
                      }
                      placeholder="Map"
                      className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                    />
                    <input
                      type="text"
                      value={edit.matchType}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, matchType: e.target.value },
                        }))
                      }
                      placeholder="Match Type"
                      className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                    />
                    <input
                      type="text"
                      value={edit.roomId}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, roomId: e.target.value },
                        }))
                      }
                      placeholder="Custom Room ID"
                      className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 font-mono text-white"
                    />
                    <input
                      type="text"
                      value={edit.roomPassword}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, roomPassword: e.target.value },
                        }))
                      }
                      placeholder="Room Password"
                      className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 font-mono text-white"
                    />
                    <input
                      type="datetime-local"
                      value={edit.roomPublishAt}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, roomPublishAt: e.target.value },
                        }))
                      }
                      className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 font-mono text-white"
                      title="Auto-Publish Timer"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <input
                      type="text"
                      value={edit.announcement}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [m.id]: { ...edit, announcement: e.target.value },
                        }))
                      }
                      placeholder="Match announcement..."
                      className="flex-1 min-w-[200px] rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-mono text-[11px] ${
                          isReleased ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        Room Status:{' '}
                        {isReleased
                          ? 'Released (Vault)'
                          : m.roomId
                          ? 'Configured · Hidden'
                          : 'Not Set'}
                      </span>
                      {canAccessRoomSecurity && (
                        <button
                          type="button"
                          onClick={onOpenRoomSecurity}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[#A855F7] border border-[#A855F7]/35 hover:bg-[#A855F7]/10 rounded whitespace-nowrap"
                        >
                          <KeyRound className="h-3 w-3" />
                          <span>Section 05 Vault</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSaveMatchSchedule(m)}
                        className="px-3.5 py-1.5 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded whitespace-nowrap"
                      >
                        Save Match
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Blind Auto-Matchmaking Fight Schedule — STRICTLY for Clash Squad tournaments */}
      {activeTour && activeTour.gameMode && activeTour.gameMode.toLowerCase().includes('clash') ? (
        <div className="rounded-xl border border-[#A855F7]/30 bg-[#06070B] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Shuffle className="h-4 w-4 text-[#A855F7]" />
                <span>Cryptographic Blind Matchmaking Pairings (Clash Squad Only)</span>
              </h4>
              <p className="text-slate-400">
                Unbiased CSPRNG opponent pairing & automatic Knockout progression for Clash Squad.
              </p>
            </div>
            {!hasCompletedPairing && (
              <button
                type="button"
                onClick={() => void handleRunBlindDraw(activeTour.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] rounded whitespace-nowrap"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>Run Clash Squad Blind Draw</span>
              </button>
            )}
          </div>

          {selectedPairings.length === 0 ? (
            <p className="text-slate-500">
              No blind pairings generated yet (minimum 2 confirmed squads required).
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {selectedPairings.map((p) => (
                <div
                  key={p.id}
                  className="rounded border border-white/[0.08] bg-[#0D1017] p-3.5 space-y-2"
                >
                  <div className="flex justify-between text-[11px] font-mono text-slate-400">
                    <span className="text-[#A855F7]">
                      {p.roundName} · Match #{p.matchNumber}
                    </span>
                    <span>{formatDateTime(p.scheduledTime)}</span>
                  </div>
                  <p className="font-display text-lg font-bold text-white">
                    {p.teamAName} <span className="text-[#00D4FF] mx-1">VS</span> {p.teamBName}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-500">{p.shuffleDigest}</span>
                    {p.status === 'Completed' ? (
                      <span className="font-bold text-emerald-400">Winner: {p.winnerTeamName}</span>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleRecordPairingWinner(p.id, p.teamAName)}
                          className="px-2.5 py-1 font-bold text-[#06070B] bg-emerald-400 rounded"
                        >
                          {p.teamAName} Won
                        </button>
                        {p.teamBRegId && (
                          <button
                            type="button"
                            onClick={() => void handleRecordPairingWinner(p.id, p.teamBName)}
                            className="px-2.5 py-1 font-bold text-[#06070B] bg-[#00D4FF] rounded"
                          >
                            {p.teamBName} Won
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 text-xs text-slate-400 flex items-center gap-3">
          <Shuffle className="h-4 w-4 text-slate-500 shrink-0" />
          <div>
            <span className="font-semibold text-slate-300">Auto Matchmaking Pairings:</span> Restricted exclusively to <span className="text-[#A855F7] font-semibold">Clash Squad</span> tournaments. This tournament is configured as <span className="text-[#00D4FF] font-semibold">{activeTour?.gameMode || 'Battle Royale'}</span>.
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * SECTION 08 — RESULTS & LEADERBOARD (Format-Aware Kill Sheet + Booyah Dropdowns)
 * ==========================================================================*/
interface Section08Props {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  onPreviewImage: (url: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

const WINNER_ORDINAL_LABELS = [
  '1st Place Winner',
  '2nd Place',
  '3rd Place',
  '4th Place',
  '5th Place',
  '6th Place',
  '7th Place',
  '8th Place',
  '9th Place',
  '10th Place',
  '11th Place',
  '12th Place',
];

export function Section08ResultsLeaderboard({
  data,
  selectedTourId,
  onSelectTourId,
  onPreviewImage,
  onNotify,
  onError,
}: Section08Props) {
  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const selectedTourMatches = data.matches
    .filter((m) => (activeTour ? m.tournamentId === activeTour.id : false))
    .sort((a, b) => a.matchNumber - b.matchNumber);
  const activeTourRegs = data.registrations
    .filter((r) => activeTour && r.tournamentId === activeTour.id && r.status !== 'Cancelled')
    .sort((a, b) => {
      const aConf = a.status === 'Confirmed' ? 0 : 1;
      const bConf = b.status === 'Confirmed' ? 0 : 1;
      if (aConf !== bConf) return aConf - bConf;
      return (a.slotNumber ?? 999) - (b.slotNumber ?? 999);
    });
  const confirmedTourRegs = activeTourRegs.filter((r) => r.status === 'Confirmed');

  // Auto-detect scoring mode + Hide/Show toggles
  const isKillFormat = activeTour?.winningType === 'KILL_BASED';
  const [showScoringMatrix, setShowScoringMatrix] = useState(false);
  const [showManualSingle, setShowManualSingle] = useState(false);
  const [showAlternatePanel, setShowAlternatePanel] = useState(false);
  const [killExpanded, setKillExpanded] = useState(false);
  const [booyahExpanded, setBooyahExpanded] = useState(false);

  // Kill-based 50-slot bulk entry state
  const [bulkMatchId, setBulkMatchId] = useState('');
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkDrafts, setBulkDrafts] = useState<Record<string, { kills: string; placement: string }>>({});
  const [bulkBusy, setBulkBusy] = useState(false);

  // Scoring matrix state
  const [killPts, setKillPts] = useState('1');
  const [posPts, setPosPts] = useState<Record<number, number>>({});

  // Manual Single Result Entry (collapsed by default)
  const [resMatchId, setResMatchId] = useState('');
  const [resRegId, setResRegId] = useState('');
  const [resPlacement, setResPlacement] = useState('1');
  const [resKills, setResKills] = useState('0');
  const [resStatus, setResStatus] = useState<'Verified' | 'Pending'>('Verified');
  const [resultEdits, setResultEdits] = useState<
    Record<string, { placement: string; kills: string }>
  >({});

  // Booyah Winner Declaration (All-player table + per-row rank selector)
  const [slotWinnerIds, setSlotWinnerIds] = useState<string[]>(['', '', '', '', '', '']);
  const [winnerSearch, setWinnerSearch] = useState('');
  const [mvpRegId, setMvpRegId] = useState('');
  const [wNotes, setWNotes] = useState('');
  const [wMarkCompleted, setWMarkCompleted] = useState(true);
  const [wBroadcast, setWBroadcast] = useState(true);
  const [wConfirmRepublish, setWConfirmRepublish] = useState(false);
  const [wBusy, setWBusy] = useState(false);
  const [confirmPublishMode, setConfirmPublishMode] = useState<'KILL' | 'BOOYAH' | null>(null);

  useEffect(() => {
    if (!activeTour) return;
    setKillPts(String(activeTour.killPointValue));
    setPosPts({ ...activeTour.positionPoints });
    setShowAlternatePanel(false);
    setKillExpanded(false);
    setBooyahExpanded(false);
    setWinnerSearch('');
    setConfirmPublishMode(null);
    setBulkMatchId(selectedTourMatches[0]?.id || '');

    const extraCount = activeTour.prizeDistribution?.extra?.length || 0;
    const slotsNeeded = Math.max(6, 3 + extraCount);
    const dw = activeTour.declaredWinners;
    setSlotWinnerIds(
      Array.from({ length: slotsNeeded }, (_, idx) => {
        const fp = dw?.placements?.find((p) => p.rank === idx + 1);
        if (fp?.registrationId) return fp.registrationId;
        const targetName =
          idx === 0
            ? dw?.firstTeam
            : idx === 1
            ? dw?.secondTeam
            : idx === 2
            ? dw?.thirdTeam
            : fp?.teamName;
        if (targetName) {
          const m = activeTourRegs.find((r) => r.teamName === targetName);
          if (m) return m.id;
        }
        return '';
      })
    );
    setMvpRegId(dw?.mvpRegistrationId || '');
    setWNotes(dw?.notes || '');
    setWConfirmRepublish(false);
  }, [activeTour?.id]);

  // Populate bulk kill drafts when tournament/match/results update
  useEffect(() => {
    if (!activeTour) return;
    const targetMid = bulkMatchId || selectedTourMatches[0]?.id || '';
    const matchRes = data.results.filter(
      (r) => r.tournamentId === activeTour.id && (!targetMid || r.matchId === targetMid)
    );
    const next: Record<string, { kills: string; placement: string }> = {};
    activeTourRegs.forEach((reg, idx) => {
      const found = matchRes.find((mr) => mr.registrationId === reg.id);
      next[reg.id] = {
        kills: found ? String(found.kills) : '0',
        placement: found ? String(found.placement) : String(idx + 1),
      };
    });
    setBulkDrafts(next);
  }, [activeTour?.id, bulkMatchId, data.results.length, activeTourRegs.length]);

  useEffect(() => {
    const next: typeof resultEdits = {};
    for (const r of data.results) {
      next[r.id] = { placement: String(r.placement), kills: String(r.kills) };
    }
    setResultEdits(next);
  }, [data.results]);

  const tourStandings = (() => {
    if (!activeTour) return [];
    const verified = data.results.filter(
      (r) => r.tournamentId === activeTour.id && r.status === 'Verified'
    );
    const map = new Map<
      string,
      {
        registrationId: string;
        slotNumber: number;
        teamName: string;
        ign: string;
        matches: number;
        wins: number;
        kills: number;
        points: number;
      }
    >();
    for (const r of verified) {
      const prev = map.get(r.registrationId) || {
        registrationId: r.registrationId,
        slotNumber: r.slotNumber || 0,
        teamName: r.teamName,
        ign: r.ign,
        matches: 0,
        wins: 0,
        kills: 0,
        points: 0,
      };
      prev.matches += 1;
      if (r.placement === 1) prev.wins += 1;
      prev.kills += r.kills;
      prev.points += r.totalPoints;
      if (r.slotNumber) prev.slotNumber = r.slotNumber;
      map.set(r.registrationId, prev);
    }
    return Array.from(map.values()).sort((a, b) =>
      activeTour.winningType === 'KILL_BASED'
        ? b.kills - a.kills || b.points - a.points || b.wins - a.wins
        : b.points - a.points || b.wins - a.wins || b.kills - a.kills
    );
  })();

  const handleSaveScoringMatrix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTour) return;
    try {
      const res = await adminApiFetch<{ tournament: Tournament }>(
        `/api/admin/tournaments/${activeTour.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            killPointValue: Math.max(1, Number(killPts) || 1),
            positionPoints: posPts,
          }),
        }
      );
      onNotify(`Scoring rules & point matrix updated for ${res.tournament.title}.`);
    } catch (e) {
      onError(e, 'Failed to save scoring matrix.');
    }
  };

  const handleToggleLeaderboardPublish = async () => {
    if (!activeTour) return;
    try {
      const res = await adminApiFetch<{ tournament: Tournament }>(
        `/api/admin/tournaments/${activeTour.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            leaderboardPublished: activeTour.leaderboardPublished === false,
          }),
        }
      );
      onNotify(
        res.tournament.leaderboardPublished !== false
          ? 'Official Leaderboard published live.'
          : 'Official Leaderboard hidden.'
      );
    } catch (e) {
      onError(e, 'Failed to toggle leaderboard.');
    }
  };

  const handleAutoRankBulkKills = () => {
    const sorted = [...activeTourRegs].sort((a, b) => {
      const ka = Math.max(0, Math.floor(Number(bulkDrafts[a.id]?.kills) || 0));
      const kb = Math.max(0, Math.floor(Number(bulkDrafts[b.id]?.kills) || 0));
      if (kb !== ka) return kb - ka;
      return (a.slotNumber ?? 999) - (b.slotNumber ?? 999);
    });
    setBulkDrafts((prev) => {
      const next = { ...prev };
      sorted.forEach((reg, idx) => {
        const curr = prev[reg.id] || { kills: '0', placement: String(idx + 1) };
        next[reg.id] = { ...curr, placement: String(idx + 1) };
      });
      return next;
    });
  };

  const handleBulkKillsSubmit = async () => {
    if (!activeTour) return;
    if (activeTourRegs.length === 0) {
      onError(new Error('No registered players/slots found in this tournament.'), 'No players found.');
      return;
    }
    setBulkBusy(true);
    try {
      let targetMid = bulkMatchId || selectedTourMatches[0]?.id || '';
      if (!targetMid) {
        const created = await adminApiFetch<{ match: AdminMatch }>(
          `/api/admin/tournaments/${activeTour.id}/matches`,
          {
            method: 'POST',
            body: JSON.stringify({
              title: `${activeTour.title} — Match 1`,
              matchNumber: 1,
              map: activeTour.map,
              matchType: activeTour.gameMode || 'Battle Royale',
              scheduledAt: activeTour.startTime,
              status: 'Completed',
            }),
          }
        );
        targetMid = created.match.id;
        setBulkMatchId(targetMid);
      }

      const entries = activeTourRegs.map((reg, idx) => {
        const draft = bulkDrafts[reg.id] || { kills: '0', placement: String(idx + 1) };
        return {
          registrationId: reg.id,
          kills: Math.max(0, Math.min(50, Math.floor(Number(draft.kills) || 0))),
          placement: Math.max(1, Math.min(50, Math.floor(Number(draft.placement) || idx + 1))),
        };
      });

      await adminApiFetch<{ match: AdminMatch; tournament: Tournament }>(
        `/api/admin/matches/${targetMid}/bulk-results`,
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
      setConfirmPublishMode(null);
      onNotify(
        `Saved ${entries.length} kill records, archived "${activeTour.title}" to Match History, and cleared active room credentials!`
      );
    } catch (e) {
      onError(e, 'Failed to save all slot kills.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleManualResultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resMatchId || !resRegId) {
      onError(new Error('Select both a Match and Confirmed Squad/Player.'), 'Missing fields.');
      return;
    }
    try {
      const res = await adminApiFetch<{ result: MatchResult }>(
        `/api/admin/matches/${resMatchId}/results`,
        {
          method: 'POST',
          body: JSON.stringify({
            registrationId: resRegId,
            placement: Number(resPlacement),
            kills: Number(resKills),
            status: resStatus,
          }),
        }
      );
      onNotify(`Result saved for ${res.result.teamName} (${res.result.totalPoints} pts).`);
    } catch (e) {
      onError(e, 'Failed to save match result.');
    }
  };

  const handleVerifyResult = async (resId: string, status: 'Verified' | 'Rejected') => {
    const edit = resultEdits[resId];
    try {
      await adminApiFetch<{ result: MatchResult }>(`/api/admin/results/${resId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          placement: edit ? Number(edit.placement) : undefined,
          kills: edit ? Number(edit.kills) : undefined,
          rejectionReason:
            status === 'Rejected' ? 'Scoreboard proof did not match submitted stats.' : undefined,
        }),
      });
      onNotify(`Result marked ${status} & leaderboard recalculated.`);
    } catch (e) {
      onError(e, 'Result verification failed.');
    }
  };

  const getSlotPrizeForRank = (rank: number) => {
    if (!activeTour) return 0;
    if (rank === 1) return Number(activeTour.prizeDistribution?.first || activeTour.firstPrize || 0);
    if (rank === 2) return Number(activeTour.prizeDistribution?.second || activeTour.secondPrize || 0);
    if (rank === 3) return Number(activeTour.prizeDistribution?.third || 0);
    return Number(activeTour.prizeDistribution?.extra?.[rank - 4]?.amount || 0);
  };

  const assignWinnerRowPosition = (regId: string, nextPos: number | null) => {
    setSlotWinnerIds((prev) =>
      prev.map((currId, idx) => {
        const rank = idx + 1;
        if (nextPos !== null && rank === nextPos) return regId;
        if (currId === regId) return '';
        return currId;
      })
    );
  };

  const executeDeclareWinnersPublish = async () => {
    if (!activeTour) return;
    const isAlreadyPublished = Boolean(activeTour.resultsPublished && activeTour.declaredWinners);
    const firstReg = activeTourRegs.find((r) => r.id === slotWinnerIds[0]);
    if (!firstReg) {
      onError(new Error('Please select the 1st Place winner beside a registered player/squad.'), '1st Place required.');
      return;
    }
    if (isAlreadyPublished && !wConfirmRepublish) {
      onError(
        new Error('Results are already published for this tournament. Check "Confirm Republish" to update standings without issuing duplicate rewards.'),
        'Already published.'
      );
      return;
    }
    setWBusy(true);
    try {
      const regMap = new Map(activeTourRegs.map((r) => [r.id, r]));
      const placements: DeclaredWinnerPlacement[] = slotWinnerIds
        .map((regId, idx): DeclaredWinnerPlacement | null => {
          const r = regMap.get(regId);
          if (!r) return null;
          const prize = getSlotPrizeForRank(idx + 1);
          const capUid = r.captainUid || r.roster?.[0]?.ffUid;
          const entry: DeclaredWinnerPlacement = {
            rank: idx + 1,
            label: WINNER_ORDINAL_LABELS[idx] || `#${idx + 1} Place`,
            registrationId: r.id,
            teamName: r.teamName,
            slotNumber: r.slotNumber ?? null,
          };
          if (r.captainName) entry.captainName = r.captainName;
          if (capUid) entry.captainUid = capUid;
          if (typeof prize === 'number' && Number.isFinite(prize) && prize > 0) {
            entry.prizeAmount = prize;
          }
          return entry;
        })
        .filter((x): x is DeclaredWinnerPlacement => x !== null);

      const secondReg = regMap.get(slotWinnerIds[1] || '');
      const thirdReg = regMap.get(slotWinnerIds[2] || '');
      const mvpReg = regMap.get(mvpRegId);
      const mvpUidVal = mvpReg ? mvpReg.captainUid || mvpReg.roster?.[0]?.ffUid : '';
      const targetMid = selectedTourMatches[0]?.id || '';

      const payload: Record<string, unknown> = {
        firstTeam: firstReg.teamName,
        placements,
        scoringFormat: activeTour.winningType || 'BOOYAH_BASED',
        publishLeaderboard: true,
        markCompleted: wMarkCompleted,
        broadcastAnnouncement: wBroadcast,
      };
      if (secondReg?.teamName) payload.secondTeam = secondReg.teamName;
      if (thirdReg?.teamName) payload.thirdTeam = thirdReg.teamName;
      if (mvpReg) {
        payload.mvpIgn = mvpReg.captainName || mvpReg.teamName;
        payload.mvpRegistrationId = mvpReg.id;
        if (mvpUidVal) payload.mvpUid = mvpUidVal;
      }
      if (wNotes.trim()) payload.notes = wNotes.trim();
      if (targetMid) payload.matchId = targetMid;
      if (isAlreadyPublished && wConfirmRepublish) payload.confirmRepublish = true;

      const res = await adminApiFetch<{ tournament: Tournament }>(
        `/api/admin/tournaments/${activeTour.id}/declare-winners`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setConfirmPublishMode(null);
      onNotify(
        `Official winners published & "${res.tournament.title}" moved to Match History Vault (active room credentials cleared).`
      );
    } catch (e) {
      onError(e, 'Failed to declare winners.');
    } finally {
      setWBusy(false);
    }
  };

  const handleDeclareWinners = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTour) return;
    const isAlreadyPublished = Boolean(activeTour.resultsPublished && activeTour.declaredWinners);
    const firstReg = activeTourRegs.find((r) => r.id === slotWinnerIds[0]);
    if (!firstReg) {
      onError(new Error('Please assign 1st Place Winner beside a registered player/squad.'), '1st Place required.');
      return;
    }
    if (isAlreadyPublished && !wConfirmRepublish) {
      onError(
        new Error('Results are already published for this tournament. Check "Confirm Republish" to update standings without issuing duplicate rewards.'),
        'Already published.'
      );
      return;
    }
    setConfirmPublishMode('BOOYAH');
  };

  const handleExportLeaderboardCsv = async (tourId: string) => {
    try {
      const csv = await adminApiFetch<string>(`/api/admin/tournaments/${tourId}/export`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tourId}-leaderboard-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Leaderboard CSV exported.');
    } catch (e) {
      onError(e, 'Leaderboard export failed.');
    }
  };

  const showKillPanel = isKillFormat || showAlternatePanel;
  const showBooyahPanel = !isKillFormat || showAlternatePanel;
  const filteredBulkRegs = activeTourRegs.filter((r) => {
    if (!bulkSearch.trim()) return true;
    const q = bulkSearch.trim().toLowerCase();
    return (
      String(r.slotNumber ?? '').includes(q) ||
      r.teamName.toLowerCase().includes(q) ||
      (r.captainName || '').toLowerCase().includes(q) ||
      (r.captainUid || '').toLowerCase().includes(q) ||
      (r.roster || []).some(
        (p) => (p.ign || '').toLowerCase().includes(q) || (p.ffUid || '').toLowerCase().includes(q)
      )
    );
  });

  const formatSquadDropdownLabel = (r: Registration) => {
    const uid = r.captainUid || r.roster?.[0]?.ffUid || '—';
    const cap = r.captainName || r.roster?.[0]?.ign || r.teamName;
    return `UID ${uid} · ${cap} · ${r.teamName} (Slot #${r.slotNumber ?? '-'})`;
  };

  const matchesWinnerQuery = (r: Registration) => {
    if (!winnerSearch.trim()) return true;
    const q = winnerSearch.trim().toLowerCase();
    return (
      String(r.slotNumber ?? '').includes(q) ||
      r.teamName.toLowerCase().includes(q) ||
      (r.captainName || '').toLowerCase().includes(q) ||
      (r.captainUid || '').toLowerCase().includes(q) ||
      (r.roster || []).some(
        (p) => (p.ign || '').toLowerCase().includes(q) || (p.ffUid || '').toLowerCase().includes(q)
      )
    );
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Toolbar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto min-w-0">
          <select
            value={activeTour?.id || ''}
            onChange={(e) => {
              onSelectTourId(e.target.value);
              setResMatchId('');
              setResRegId('');
            }}
            className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          >
            {data.tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.status} · {t.winningType === 'KILL_BASED' ? 'Kill Base' : 'Booyah/Points'})
              </option>
            ))}
          </select>

          {activeTour && (
            <>
              <button
                type="button"
                onClick={() => void handleToggleLeaderboardPublish()}
                className={`px-3 py-2 font-semibold rounded border whitespace-nowrap ${
                  activeTour.leaderboardPublished !== false
                    ? 'border-emerald-500/35 text-emerald-300 bg-emerald-500/10'
                    : 'border-amber-500/35 text-amber-300 bg-amber-500/10'
                }`}
              >
                {activeTour.leaderboardPublished !== false
                  ? 'Leaderboard Published'
                  : 'Leaderboard Hidden (Publish Now)'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !showAlternatePanel;
                  setShowAlternatePanel(next);
                  if (next) {
                    if (isKillFormat) setBooyahExpanded(true);
                    else setKillExpanded(true);
                  }
                }}
                className="px-3 py-2 rounded border border-white/15 bg-[#0D1017] text-slate-300 hover:border-[#00D4FF] whitespace-nowrap"
              >
                {showAlternatePanel
                  ? `Hide ${isKillFormat ? 'Booyah' : 'Kill'} Form`
                  : `Show ${isKillFormat ? 'Booyah Winners' : 'All-Slot Kill Table'}`}
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTour && (
            <button
              type="button"
              onClick={() => setShowScoringMatrix((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-white/15 text-slate-300 hover:border-[#00D4FF] whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#00D4FF]" />
              <span>{showScoringMatrix ? 'Hide Point Matrix' : 'Point Matrix'}</span>
            </button>
          )}
          {activeTour && (
            <button
              type="button"
              onClick={() => void handleExportLeaderboardCsv(activeTour.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-bold text-[#06070B] bg-[#00D4FF] rounded whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Scoring Rules & Point Matrix (Hidden by default unless opened) */}
      {activeTour && showScoringMatrix && (
        <form
          onSubmit={handleSaveScoringMatrix}
          className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#00D4FF]" />
              <span>Scoring Rules — Kill &amp; Placement Points Matrix</span>
            </h4>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Kill Point Value:</span>
              <input
                type="number"
                min={1}
                max={10}
                value={killPts}
                onChange={(e) => setKillPts(e.target.value)}
                className="w-16 rounded border border-white/15 bg-[#0D1017] px-2 py-1 font-mono text-white"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded whitespace-nowrap"
              >
                Save Matrix
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((rank) => (
              <div key={rank} className="rounded border border-white/[0.06] bg-[#0D1017] p-2">
                <label className="block text-[10px] font-mono text-slate-400 mb-1">#{rank}</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={posPts[rank] ?? 0}
                  onChange={(e) =>
                    setPosPts((prev) => ({ ...prev, [rank]: Number(e.target.value) }))
                  }
                  className="w-full rounded border border-white/15 bg-[#06070B] px-2 py-1 font-mono text-white"
                />
              </div>
            ))}
          </div>
        </form>
      )}

      {/* KILL-BASED ALL-SLOTS BULK KILL ENTRY TABLE (Collapsible with Hide/Open) */}
      {activeTour && showKillPanel && (
        <div className="rounded-xl border border-[#00D4FF]/35 bg-[#06070B] overflow-hidden">
          <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Crosshair className="h-4 w-4 text-[#00D4FF]" />
                <span>Kill-Based All-Slot Leaderboard Entry ({activeTourRegs.length} Players)</span>
              </h4>
              <p className="text-slate-400">
                All registered players/squads on one screen. Enter kills per player and review live prize calculations before publishing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setKillExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#00D4FF] font-semibold whitespace-nowrap shrink-0"
            >
              {killExpanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Hide Kill Table</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Open Kill Table</span>
                </>
              )}
            </button>
          </div>

          {killExpanded && (
            <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-white/[0.06] space-y-4">
              {(() => {
                const totalKillsCount = activeTourRegs.reduce(
                  (sum, r) => sum + Math.max(0, Math.min(50, Math.floor(Number(bulkDrafts[r.id]?.kills) || 0))),
                  0
                );
                const rpk = Number(activeTour.rewardPerKill || 0);
                const totalKillPool = rpk > 0 ? totalKillsCount * rpk : 0;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#0D1017] p-3">
                    <div className="flex flex-wrap items-center gap-4 font-mono">
                      <span>
                        Registered: <strong className="text-white">{activeTourRegs.length}</strong>
                      </span>
                      <span>
                        Total Kills: <strong className="text-amber-300">{totalKillsCount}</strong>
                      </span>
                      <span>
                        {rpk > 0 ? 'Total Kill Prize: ' : 'Total Kill Points: '}
                        <strong className="text-emerald-400">
                          {rpk > 0
                            ? formatINR(totalKillPool)
                            : `${totalKillsCount * (activeTour.killPointValue || 1)} pts`}
                        </strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedTourMatches.length > 0 && (
                        <select
                          value={bulkMatchId}
                          onChange={(e) => setBulkMatchId(e.target.value)}
                          className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                        >
                          {selectedTourMatches.map((m) => (
                            <option key={m.id} value={m.id}>
                              Match #{m.matchNumber}: {m.title}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={handleAutoRankBulkKills}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 font-semibold"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Auto-Rank by Kills</span>
                      </button>
                      <div className="relative w-52">
                        <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={bulkSearch}
                          onChange={(e) => setBulkSearch(e.target.value)}
                          placeholder="Search player, UID, slot..."
                          className="w-full rounded border border-white/15 bg-[#06070B] pl-8 pr-3 py-1.5 text-white"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {activeTourRegs.length === 0 ? (
                <p className="p-6 text-center text-slate-400">
                  No active registrations in this tournament yet.
                </p>
              ) : (
                <>
                  <div className="rounded-lg border border-white/[0.08] overflow-hidden">
                    <div className="overflow-x-auto max-h-[440px]">
                      <table className="w-full text-left">
                        <thead className="sticky top-0 bg-[#0D1017] border-b border-white/[0.08] text-slate-400 z-10">
                          <tr>
                            <th className="py-2.5 px-3">Slot #</th>
                            <th className="py-2.5 px-3">Player / Team</th>
                            <th className="py-2.5 px-3">Free Fire UID</th>
                            <th className="py-2.5 px-3">Registration Details</th>
                            <th className="py-2.5 px-3 w-28">Kills (0–50)</th>
                            <th className="py-2.5 px-3 w-24">Rank #</th>
                            <th className="py-2.5 px-3 text-right">
                              {activeTour.rewardPerKill && activeTour.rewardPerKill > 0
                                ? 'Kill Reward'
                                : 'Kill Points'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {filteredBulkRegs.map((reg, idx) => {
                            const draft = bulkDrafts[reg.id] || {
                              kills: '0',
                              placement: String(idx + 1),
                            };
                            const kNum = Math.max(0, Math.min(50, Number(draft.kills) || 0));
                            const rewardAmt =
                              activeTour.rewardPerKill && activeTour.rewardPerKill > 0
                                ? kNum * activeTour.rewardPerKill
                                : 0;
                            return (
                              <tr key={reg.id} className="hover:bg-white/[0.02]">
                                <td className="py-2 px-3 font-mono font-bold text-[#00D4FF] tabular-nums">
                                  #{reg.slotNumber ?? '-'}
                                </td>
                                <td className="py-2 px-3">
                                  <p className="font-semibold text-white">
                                    {reg.captainName || reg.roster?.[0]?.ign || reg.teamName}
                                  </p>
                                  <p className="text-[11px] text-slate-400">Team: {reg.teamName}</p>
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-300 tabular-nums">
                                  {reg.captainUid || reg.roster?.[0]?.ffUid || '—'}
                                </td>
                                <td className="py-2 px-3 font-mono text-[10px]">
                                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
                                    {reg.status} · {reg.paymentStatus}
                                  </span>
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="number"
                                    min={0}
                                    max={50}
                                    value={draft.kills}
                                    onChange={(e) =>
                                      setBulkDrafts((prev) => ({
                                        ...prev,
                                        [reg.id]: { ...draft, kills: e.target.value },
                                      }))
                                    }
                                    className="w-20 rounded border border-white/20 bg-[#0D1017] px-2.5 py-1 font-mono font-bold text-white tabular-nums"
                                  />
                                </td>
                                <td className="py-2 px-3">
                                  <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={draft.placement}
                                    onChange={(e) =>
                                      setBulkDrafts((prev) => ({
                                        ...prev,
                                        [reg.id]: { ...draft, placement: e.target.value },
                                      }))
                                    }
                                    className="w-16 rounded border border-white/15 bg-[#0D1017] px-2 py-1 font-mono text-slate-200 tabular-nums"
                                  />
                                </td>
                                <td className="py-2 px-3 font-mono text-right font-bold text-emerald-400 tabular-nums">
                                  {rewardAmt > 0
                                    ? formatINR(rewardAmt)
                                    : `${kNum * (activeTour.killPointValue || 1)} pts`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setConfirmPublishMode('KILL')}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 font-extrabold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded-lg shadow disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Publish Winner &amp; Kill Leaderboard</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* BOOYAH-BASED ALL-PLAYER POSITION SELECTOR */}
      {activeTour && showBooyahPanel && (
        <div className="rounded-xl border border-[#A855F7]/30 bg-[#06070B] overflow-hidden">
          <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#A855F7]" />
                <span>Winning-Based Result Publish ({activeTourRegs.length} Registered Players)</span>
              </h4>
              <p className="text-slate-400 truncate">
                {activeTour.declaredWinners ? (
                  <span className="font-mono text-emerald-400 font-semibold">
                    1st: {activeTour.declaredWinners.firstTeam}
                    {activeTour.declaredWinners.secondTeam
                      ? ` · 2nd: ${activeTour.declaredWinners.secondTeam}`
                      : ''}
                    {activeTour.declaredWinners.thirdTeam
                      ? ` · 3rd: ${activeTour.declaredWinners.thirdTeam}`
                      : ''}
                  </span>
                ) : (
                  'View all registered players below and select 1st, 2nd, 3rd+ positions directly beside each player.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBooyahExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#A855F7] font-semibold whitespace-nowrap shrink-0"
            >
              {booyahExpanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Open Winners</span>
                </>
              )}
            </button>
          </div>

          {booyahExpanded && (
            <form
              onSubmit={handleDeclareWinners}
              className="px-4 sm:px-5 pb-5 pt-4 border-t border-white/[0.06] space-y-4"
            >
              {activeTourRegs.length === 0 ? (
                <div className="rounded border border-amber-500/35 bg-amber-500/10 p-3 text-amber-200">
                  No registered squads or players available in this tournament yet.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Assign winning positions directly beside any player/team below (duplicate positions clear automatically).
                    </span>
                    <div className="relative w-full sm:w-64">
                      <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={winnerSearch}
                        onChange={(e) => setWinnerSearch(e.target.value)}
                        placeholder="Filter by UID, name, slot #..."
                        className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-1.5 text-white"
                      />
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/[0.08] overflow-hidden">
                    <div className="overflow-x-auto max-h-[420px]">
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
                          {activeTourRegs.filter(matchesWinnerQuery).map((r) => {
                            const rankIdx = slotWinnerIds.findIndex((id) => id === r.id);
                            const assignedRank = rankIdx >= 0 ? rankIdx + 1 : null;
                            const rowPrize = assignedRank ? getSlotPrizeForRank(assignedRank) : 0;
                            return (
                              <tr
                                key={r.id}
                                className={
                                  assignedRank === 1
                                    ? 'bg-emerald-500/10'
                                    : assignedRank
                                    ? 'bg-[#A855F7]/10'
                                    : 'hover:bg-white/[0.02]'
                                }
                              >
                                <td className="py-2.5 px-3 font-mono font-bold text-[#00D4FF] tabular-nums">
                                  #{r.slotNumber ?? '-'}
                                </td>
                                <td className="py-2.5 px-3">
                                  <p className="font-semibold text-white">
                                    {r.captainName || r.roster?.[0]?.ign || r.teamName}
                                  </p>
                                  <p className="text-[11px] text-slate-400">Team: {r.teamName}</p>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-slate-200 tabular-nums">
                                  {r.captainUid || r.roster?.[0]?.ffUid || '—'}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[10px]">
                                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
                                    {r.status} · {r.paymentStatus}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3">
                                  <select
                                    value={assignedRank ? String(assignedRank) : ''}
                                    onChange={(e) => {
                                      const nextRank = e.target.value ? Number(e.target.value) : null;
                                      assignWinnerRowPosition(r.id, nextRank);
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
                                    {slotWinnerIds.map((_, idx) => {
                                      const rankNum = idx + 1;
                                      const pAmt = getSlotPrizeForRank(rankNum);
                                      return (
                                        <option key={rankNum} value={String(rankNum)}>
                                          {WINNER_ORDINAL_LABELS[idx] || `#${rankNum} Place`}
                                          {pAmt > 0 ? ` (${formatINR(pAmt)})` : ''}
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
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#E9D5FF] mb-1">
                        Tournament MVP (Optional)
                      </label>
                      <select
                        value={mvpRegId}
                        onChange={(e) => setMvpRegId(e.target.value)}
                        className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                      >
                        <option value="">Select MVP UID / player...</option>
                        {activeTourRegs
                          .filter((r) => r.id === mvpRegId || matchesWinnerQuery(r))
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {formatSquadDropdownLabel(r)}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Winner Note</label>
                      <input
                        type="text"
                        value={wNotes}
                        onChange={(e) => setWNotes(e.target.value)}
                        placeholder="Payout / match verification note..."
                        className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                      />
                    </div>

                    <div className="flex flex-col justify-center gap-1.5 text-slate-300">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={wMarkCompleted}
                          onChange={(e) => setWMarkCompleted(e.target.checked)}
                          className="accent-[#00D4FF]"
                        />
                        <span>Mark Completed &amp; Archive</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={wBroadcast}
                          onChange={(e) => setWBroadcast(e.target.checked)}
                          className="accent-[#A855F7]"
                        />
                        <span>Broadcast Announcement</span>
                      </label>
                      {activeTour.resultsPublished && activeTour.declaredWinners && (
                        <label className="inline-flex items-center gap-2 cursor-pointer text-amber-300">
                          <input
                            type="checkbox"
                            checked={wConfirmRepublish}
                            onChange={(e) => setWConfirmRepublish(e.target.checked)}
                            className="accent-amber-400"
                          />
                          <span>Confirm Republish (no duplicate rewards)</span>
                        </label>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {slotWinnerIds.length < 12 && (
                        <button
                          type="button"
                          onClick={() => setSlotWinnerIds((prev) => [...prev, ''])}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded border border-white/15 bg-[#0D1017] text-slate-300 hover:border-[#00D4FF]"
                        >
                          <Plus className="h-3.5 w-3.5 text-[#00D4FF]" />
                          <span>+{slotWinnerIds.length + 1}th</span>
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={wBusy}
                        className="inline-flex items-center gap-1.5 py-2.5 px-5 font-extrabold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded-lg shadow disabled:opacity-50 whitespace-nowrap"
                      >
                        <Award className="h-4 w-4" />
                        <span>{wBusy ? 'Publishing...' : 'Publish Winner'}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </form>
          )}
        </div>
      )}

      {/* CONFIRM PUBLISH PREVIEW MODAL (Section 08) */}
      {confirmPublishMode && activeTour && (
        <div
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!bulkBusy && !wBusy) setConfirmPublishMode(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-emerald-500/40 bg-[#0D1017] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
                  <Eye className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-display text-lg font-bold text-white">
                    Confirm Publish Preview — {activeTour.title}
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Mode: {confirmPublishMode === 'KILL' ? 'Kill-Based Leaderboard' : 'Winning Positions'} ·{' '}
                    {activeTourRegs.length} Registered Players
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={bulkBusy || wBusy}
                onClick={() => setConfirmPublishMode(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {confirmPublishMode === 'KILL' ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-2 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Total Kills Recorded:</span>
                  <strong className="text-amber-300">
                    {activeTourRegs.reduce(
                      (s, r) => s + Math.max(0, Math.min(50, Math.floor(Number(bulkDrafts[r.id]?.kills) || 0))),
                      0
                    )}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Total Kill Prize Distribution:</span>
                  <strong className="text-emerald-400">
                    {activeTour.rewardPerKill && activeTour.rewardPerKill > 0
                      ? formatINR(
                          activeTourRegs.reduce(
                            (s, r) =>
                              s +
                              Math.max(0, Math.min(50, Math.floor(Number(bulkDrafts[r.id]?.kills) || 0))) *
                                (activeTour.rewardPerKill || 0),
                            0
                          )
                        )
                      : 'Points Leaderboard Only'}
                  </strong>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-2 text-xs">
                {slotWinnerIds.map((regId, idx) => {
                  const r = activeTourRegs.find((x) => x.id === regId);
                  if (!r) return null;
                  const pAmt = getSlotPrizeForRank(idx + 1);
                  return (
                    <div key={idx} className="flex items-center justify-between gap-2 font-mono">
                      <span className="text-white">
                        {WINNER_ORDINAL_LABELS[idx] || `#${idx + 1}`}:{' '}
                        <strong>{r.teamName}</strong> ({r.captainName || r.teamName})
                      </span>
                      <span className="text-emerald-400 font-bold">{formatINR(pAmt)}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="rounded-lg border border-[#00D4FF]/30 bg-[#00D4FF]/10 px-3 py-2 text-[11px] text-[#00D4FF]">
              Confirming will publish results, lock duplicate payouts, clear active Room ID &amp; Password, and move the match to Match History Vault.
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={bulkBusy || wBusy}
                onClick={() => setConfirmPublishMode(null)}
                className="px-4 py-2 rounded-lg border border-white/15 bg-[#171C28] text-slate-200 hover:text-white font-semibold"
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={bulkBusy || wBusy}
                onClick={() =>
                  void (confirmPublishMode === 'KILL'
                    ? handleBulkKillsSubmit()
                    : executeDeclareWinnersPublish())
                }
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#06070B] font-extrabold shadow"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {bulkBusy || wBusy ? 'Publishing & Archiving...' : 'Confirm Publish'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Single Result Entry (Collapsed by Default with Hide/Show Toggle) */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-white">Manual Single Result Entry</h4>
            <p className="text-[11px] text-slate-400">
              Record or adjust an individual squad&apos;s match placement &amp; kills.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowManualSingle((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
          >
            {showManualSingle ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Hide Form</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Open Form</span>
              </>
            )}
          </button>
        </div>

        {showManualSingle && (
          <form
            onSubmit={handleManualResultSubmit}
            className="p-4 pt-3 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-slate-400 mb-1">Match *</label>
              <select
                required
                value={resMatchId}
                onChange={(e) => setResMatchId(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="">Select match...</option>
                {selectedTourMatches.map((m) => (
                  <option key={m.id} value={m.id}>
                    Match #{m.matchNumber}: {m.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="block text-slate-400 mb-1">Confirmed Squad *</label>
              <select
                required
                value={resRegId}
                onChange={(e) => setResRegId(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="">Select squad...</option>
                {confirmedTourRegs.map((r) => (
                  <option key={r.id} value={r.id}>
                    Slot #{r.slotNumber ?? '-'} · {r.teamName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Rank (#1–50)</label>
              <input
                type="number"
                min={1}
                max={50}
                required
                value={resPlacement}
                onChange={(e) => setResPlacement(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Kills</label>
              <input
                type="number"
                min={0}
                max={50}
                required
                value={resKills}
                onChange={(e) => setResKills(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
              />
            </div>
            <div className="lg:col-span-2">
              <select
                value={resStatus}
                onChange={(e) => setResStatus(e.target.value as 'Verified' | 'Pending')}
                className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="Verified">Record as Verified</option>
                <option value="Pending">Save as Pending Review</option>
              </select>
            </div>
            <div className="lg:col-span-4 flex justify-end">
              <button
                type="submit"
                className="px-5 py-2 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded"
              >
                Save Match Result
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Standings Preview */}
      {activeTour && (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
            <h4 className="font-semibold text-white">
              Live Standings — {activeTour.title}
            </h4>
            <span className="font-mono text-slate-400">
              {activeTour.winningType === 'KILL_BASED'
                ? 'Sorted by Total Kills'
                : `${activeTour.killPointValue} pt/kill`}
            </span>
          </div>
          {tourStandings.length === 0 ? (
            <p className="p-6 text-center text-slate-500">No verified match results yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2.5 px-4">Rank</th>
                    <th className="py-2.5 px-4">Slot #</th>
                    <th className="py-2.5 px-4">Squad / Player</th>
                    <th className="py-2.5 px-4 text-right">Matches</th>
                    <th className="py-2.5 px-4 text-right">Booyahs</th>
                    <th className="py-2.5 px-4 text-right">Kills</th>
                    <th className="py-2.5 px-4 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {tourStandings.map((row, idx) => (
                    <tr key={row.registrationId}>
                      <td className="py-2.5 px-4 font-mono font-bold text-white">#{idx + 1}</td>
                      <td className="py-2.5 px-4 font-mono text-[#00D4FF] tabular-nums">
                        {row.slotNumber ? `#${row.slotNumber}` : '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-white">{row.teamName}</p>
                        <p className="text-slate-500">{row.ign}</p>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                        {row.matches}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-emerald-400 tabular-nums">
                        {row.wins}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-slate-200 tabular-nums font-bold">
                        {row.kills}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right font-bold text-[#00D4FF] tabular-nums">
                        {row.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Results & Proof Queue */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08]">
          <h4 className="font-semibold text-white">
            Match Result &amp; Screenshot Verification ({data.results.length})
          </h4>
        </div>
        <div className="divide-y divide-white/[0.06] max-h-96 overflow-y-auto">
          {data.results.map((r) => {
            const edit = resultEdits[r.id] || {
              placement: String(r.placement),
              kills: String(r.kills),
            };
            return (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-bold ${
                        r.status === 'Pending'
                          ? 'text-amber-300'
                          : r.status === 'Verified'
                          ? 'text-emerald-400'
                          : 'text-red-400'
                      }`}
                    >
                      {r.status}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {r.totalPoints} pts
                    </span>
                  </div>
                  <p className="font-bold text-white">
                    {r.teamName} ({r.ign}) — Slot #{r.slotNumber}
                  </p>
                  {r.screenshotData ? (
                    <button
                      type="button"
                      onClick={() => onPreviewImage(r.screenshotData || '')}
                      className="text-[#00D4FF] hover:underline"
                    >
                      Inspect Submitted Screenshot
                    </button>
                  ) : (
                    <span className="text-slate-500">Admin entry</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex items-center gap-1 text-slate-400">
                    <span>Rank</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={edit.placement}
                      onChange={(e) =>
                        setResultEdits((prev) => ({
                          ...prev,
                          [r.id]: { ...edit, placement: e.target.value },
                        }))
                      }
                      className="w-14 rounded border border-white/15 bg-[#0D1017] px-2 py-1 font-mono text-white"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-slate-400">
                    <span>Kills</span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={edit.kills}
                      onChange={(e) =>
                        setResultEdits((prev) => ({
                          ...prev,
                          [r.id]: { ...edit, kills: e.target.value },
                        }))
                      }
                      className="w-14 rounded border border-white/15 bg-[#0D1017] px-2 py-1 font-mono text-white"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleVerifyResult(r.id, 'Verified')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 font-bold text-[#06070B] bg-emerald-400 rounded whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    <span>{r.status === 'Verified' ? 'Save' : 'Verify'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleVerifyResult(r.id, 'Rejected')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-red-300 border border-red-500/30 rounded whitespace-nowrap"
                  >
                    <XCircle className="h-3 w-3" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SECTION 09 — PAYMENTS & TRANSACTIONS (Grouped by Tournament->Match->Slot)
 * ==========================================================================*/
interface Section09Props {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

interface EnrichedLedgerPayment {
  pay: Payment;
  reg: Registration | null;
  tour: Tournament | null;
  match: AdminMatch | null;
  slotNumber: number | null;
  groupKey: string;
  groupTitle: string;
  groupSchedule: string;
  matchCompleted: boolean;
}

export function Section09PaymentsTransactions({ data, onNotify, onError }: Section09Props) {
  const [statusFilter, setStatusFilter] = useState<'All' | Payment['status']>('All');
  const [tourFilter, setTourFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [expandedPayIds, setExpandedPayIds] = useState<Record<string, boolean>>({});
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [refundNotes, setRefundNotes] = useState<Record<string, string>>({});
  const [wdNotes, setWdNotes] = useState<Record<string, string>>({});
  const [wdUtrRefs, setWdUtrRefs] = useState<Record<string, string>>({});
  const [busyFinanceId, setBusyFinanceId] = useState<string | null>(null);
  const [copiedUpiWdId, setCopiedUpiWdId] = useState<string | null>(null);

  const handleCopyWdValue = async (val: string, key: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedUpiWdId(key);
      setTimeout(() => setCopiedUpiWdId(null), 1800);
      onNotify(`Copied ${val} to clipboard.`);
    } catch {
      onNotify(`Destination: ${val}`);
    }
  };

  const recon = data.financialReconciliation;
  const dupUtrGroups = data.duplicateUtrGroups || [];
  const dupUtrSet = new Set(dupUtrGroups.map((g) => g.transactionRef));
  const refundRequests = data.refundRequests || [];
  const withdrawalRequests = data.withdrawalRequests || [];

  const verifiedTotal = data.payments
    .filter((p) => p.status === 'Verified')
    .reduce((acc, p) => acc + p.amount, 0);
  const pendingTotal = data.payments
    .filter((p) => p.status === 'Pending')
    .reduce((acc, p) => acc + p.amount, 0);
  const refundedTotal = data.payments
    .filter((p) => p.status === 'Refunded')
    .reduce((acc, p) => acc + p.amount, 0);

  const archivedCount = data.payments.filter((p) => Boolean(p.archivedFromQueue)).length;

  const tourById = new Map(data.tournaments.map((t) => [t.id, t]));
  const matchById = new Map(data.matches.map((m) => [m.id, m]));
  const firstMatchByTourId = new Map<string, AdminMatch>();
  for (const m of [...data.matches].sort((a, b) => a.matchNumber - b.matchNumber)) {
    if (!firstMatchByTourId.has(m.tournamentId)) {
      firstMatchByTourId.set(m.tournamentId, m);
    }
  }

  const enrichedFiltered: EnrichedLedgerPayment[] = data.payments
    .filter((p) => (showArchived ? true : !p.archivedFromQueue))
    .filter((p) => (statusFilter === 'All' ? true : p.status === statusFilter))
    .filter((p) => (tourFilter === 'ALL' ? true : (p.tournamentId || 'WALLET') === tourFilter))
    .map((pay) => {
      const reg =
        data.registrations.find((r) => r.paymentId === pay.id) ||
        (pay.tournamentId
          ? data.registrations.find(
              (r) => r.userId === pay.userId && r.tournamentId === pay.tournamentId
            )
          : undefined) ||
        null;
      const tour = pay.tournamentId ? tourById.get(pay.tournamentId) || null : null;
      const match = pay.matchId
        ? matchById.get(pay.matchId) || null
        : pay.tournamentId
        ? firstMatchByTourId.get(pay.tournamentId) || null
        : null;
      const slotNumber = pay.slotNumber ?? reg?.slotNumber ?? null;
      const groupKey = tour
        ? `${tour.id}__${match?.id || 'PRIMARY'}`
        : pay.tournamentId
        ? `${pay.tournamentId}__PRIMARY`
        : 'WALLET';
      const groupTitle =
        tour?.title || pay.tournamentTitle || 'Wallet Top-up & Direct Ledger';
      const groupSchedule = match
        ? `${match.title} · ${formatDateTime(match.scheduledAt)}`
        : tour
        ? `Match Time: ${formatDateTime(tour.startTime)}`
        : 'Platform Wallet / Refunds';
      const matchCompleted = Boolean(
        tour?.status === 'Completed' || (match && ['Completed', 'Draw'].includes(match.status))
      );
      return {
        pay,
        reg,
        tour,
        match,
        slotNumber,
        groupKey,
        groupTitle,
        groupSchedule,
        matchCompleted,
      };
    })
    .filter(({ pay, reg, slotNumber, groupTitle }) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        String(slotNumber ?? '').includes(q) ||
        pay.userIgn.toLowerCase().includes(q) ||
        (pay.squadName || '').toLowerCase().includes(q) ||
        pay.transactionRef.toLowerCase().includes(q) ||
        groupTitle.toLowerCase().includes(q) ||
        (reg?.captainUid || '').toLowerCase().includes(q)
      );
    });

  const groupedLedger = (() => {
    const map = new Map<
      string,
      {
        key: string;
        title: string;
        schedule: string;
        statusLabel: string;
        items: EnrichedLedgerPayment[];
      }
    >();
    for (const item of enrichedFiltered) {
      const existing = map.get(item.groupKey);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.groupKey, {
          key: item.groupKey,
          title: item.groupTitle,
          schedule: item.groupSchedule,
          statusLabel: item.tour?.status || item.pay.type,
          items: [item],
        });
      }
    }
    const list = Array.from(map.values());
    for (const g of list) {
      g.items.sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));
    }
    return list;
  })();

  const handlePaymentAction = async (
    pay: Payment,
    action: 'Verified' | 'Rejected' | 'Refunded' | 'Request Resubmission'
  ) => {
    setBusyFinanceId(pay.id);
    try {
      await adminApiFetch<{ payment: Payment; registration: Registration | null }>(
        `/api/admin/payments/${pay.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action, adminNote: adminNotes[pay.id] || undefined }),
        }
      );
      onNotify(
        action === 'Request Resubmission'
          ? `UTR re-submission enabled for ${pay.squadName || pay.userIgn}.`
          : `Payment marked ${action}.`
      );
    } catch (e) {
      onError(e, 'Payment update failed.');
    } finally {
      setBusyFinanceId(null);
    }
  };

  const handleArchivePayment = async (pay: Payment, archived: boolean) => {
    setBusyFinanceId(pay.id);
    try {
      await adminApiFetch(`/api/admin/payments/${pay.id}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({ archived }),
      });
      setConfirmArchiveId(null);
      onNotify(
        archived
          ? `Removed payment ${pay.transactionRef} from payments queue.`
          : `Restored payment ${pay.transactionRef} to payments queue.`
      );
    } catch (e) {
      onError(e, 'Could not archive payment.');
    } finally {
      setBusyFinanceId(null);
    }
  };

  const handleApproveRefund = async (rf: RefundRequest) => {
    setBusyFinanceId(rf.id);
    try {
      await adminApiFetch(`/api/admin/refunds/${rf.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ adminNote: refundNotes[rf.id] || undefined }),
      });
      onNotify(`Approved refund of ${formatINR(rf.amount)} to ${rf.userIgn} wallet.`);
    } catch (e) {
      onError(e, 'Failed to approve refund request.');
    } finally {
      setBusyFinanceId(null);
    }
  };

  const handleRejectRefund = async (rf: RefundRequest) => {
    const note = (refundNotes[rf.id] || '').trim();
    if (note.length < 4) {
      onError(new Error('Rejection reason (minimum 4 characters) is required.'), 'Rejection reason required.');
      return;
    }
    setBusyFinanceId(rf.id);
    try {
      await adminApiFetch(`/api/admin/refunds/${rf.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ adminNote: note }),
      });
      onNotify(`Rejected refund request ${rf.id}.`);
    } catch (e) {
      onError(e, 'Failed to reject refund request.');
    } finally {
      setBusyFinanceId(null);
    }
  };

  const handleProcessWithdrawal = async (
    wd: WithdrawalRequest,
    decision: 'Approved' | 'Paid' | 'Rejected'
  ) => {
    setBusyFinanceId(wd.id);
    try {
      await adminApiFetch(`/api/admin/withdrawals/${wd.id}/process`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          transactionRef: wdUtrRefs[wd.id] || undefined,
          adminNote: wdNotes[wd.id] || undefined,
        }),
      });
      onNotify(`Withdrawal ${wd.id} (${formatINR(wd.amount)}) marked ${decision}.`);
    } catch (e) {
      onError(e, 'Withdrawal processing failed.');
    } finally {
      setBusyFinanceId(null);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Financial Reconciliation Summary */}
      {recon && (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-[#00D4FF]" />
              <h4 className="font-semibold text-white">Financial Ledger Reconciliation</h4>
            </div>
            <span
              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                recon.reconciliationHealthy
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35'
                  : 'bg-red-500/15 text-red-300 border border-red-500/40'
              }`}
            >
              {recon.reconciliationHealthy
                ? 'Ledger Balanced (₹0 Discrepancy)'
                : `Discrepancy ${formatINR(recon.walletDiscrepancyAmount)}`}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="text-[11px] text-slate-400">Entry Fees Verified</p>
              <p className="mt-1 font-mono font-bold text-emerald-400 tabular-nums">
                {formatINR(recon.totalEntryFeesVerified)}
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="text-[11px] text-slate-400">Pending Aging</p>
              <p className="mt-1 font-mono font-bold text-amber-300 tabular-nums">
                {recon.pendingPaymentsCount} ({recon.pendingOver12hCount} &gt;12h · {recon.pendingOver24hCount} &gt;24h)
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="text-[11px] text-slate-400">Refund Queue</p>
              <p className="mt-1 font-mono font-bold text-[#00D4FF] tabular-nums">
                {recon.pendingRefundsCount} Pend ({formatINR(recon.pendingRefundsAmount)})
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="text-[11px] text-slate-400">Prizes Distributed</p>
              <p className="mt-1 font-mono font-bold text-white tabular-nums">
                {formatINR(recon.totalPrizesDistributed)}
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="text-[11px] text-slate-400">Withdrawals Paid</p>
              <p className="mt-1 font-mono font-bold text-white tabular-nums">
                {formatINR(recon.totalWithdrawalsPaid)} ({recon.pendingWithdrawalsCount} pend)
              </p>
            </div>
            <div className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="text-[11px] text-slate-400">Wallet Liability</p>
              <p className="mt-1 font-mono font-bold text-[#A855F7] tabular-nums">
                {formatINR(recon.totalPlayerWalletLiability)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate UTR Alert Banner */}
      {dupUtrGroups.length > 0 && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/20 p-4 space-y-2">
          <div className="flex items-center gap-2 text-red-300 font-semibold">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
            <span>Duplicate UTR Detection Alert ({dupUtrGroups.length} flagged reference(s))</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {dupUtrGroups.map((g) => (
              <div key={g.transactionRef} className="rounded border border-red-500/30 bg-[#06070B] p-2.5 font-mono text-[11px]">
                <span className="text-red-300 font-bold">{g.transactionRef}</span> ·{' '}
                <span className="text-white">{g.count} submissions</span> ·{' '}
                <span className="text-slate-400">Total {formatINR(g.totalAmount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Transaction Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4">
          <p className="text-slate-400">Verified Payments Total</p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
            {formatINR(verifiedTotal)}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4">
          <p className="text-slate-400">Pending Verification</p>
          <p className="mt-1 font-mono text-xl font-bold text-amber-300 tabular-nums">
            {formatINR(pendingTotal)}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4">
          <p className="text-slate-400">Refunded Total</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-200 tabular-nums">
            {formatINR(refundedTotal)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', 'Pending', 'Verified', 'Rejected', 'Refunded'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded border whitespace-nowrap ${
                statusFilter === st
                  ? 'border-[#00D4FF] text-[#00D4FF] bg-[#00D4FF]/10 font-semibold'
                  : 'border-white/15 text-slate-300 hover:border-white/30'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <select
            value={tourFilter}
            onChange={(e) => setTourFilter(e.target.value)}
            className="rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white max-w-full sm:max-w-[230px] truncate"
          >
            <option value="ALL">All Tournaments &amp; Wallet</option>
            {data.tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.status})
              </option>
            ))}
            <option value="WALLET">Wallet Top-ups Only</option>
          </select>

          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`px-3 py-1.5 rounded border whitespace-nowrap ${
                showArchived
                  ? 'border-[#A855F7] text-[#E9D5FF] bg-[#A855F7]/15 font-semibold'
                  : 'border-white/15 text-slate-300 hover:border-white/30'
              }`}
            >
              {showArchived ? 'Hide Archived' : `Show Archived (${archivedCount})`}
            </button>
          )}

          <div className="relative flex-1 sm:w-56">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search slot #, squad, UTR..."
              className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-1.5 text-white"
            />
          </div>
        </div>
      </div>

      {/* Grouped Entry Fees & Payments (Tournament -> Match Date/Time -> Slot #) */}
      {groupedLedger.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-8 text-center text-slate-500">
          No payment transactions match the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedLedger.map((group) => {
            const groupSum = group.items.reduce((s, item) => s + item.pay.amount, 0);
            const pendingCnt = group.items.filter((i) => i.pay.status === 'Pending').length;
            return (
              <div
                key={group.key}
                className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0D1017] flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-lg font-bold text-white break-words">
                        {group.title}
                      </span>
                      <span className="font-mono text-[11px] text-[#00D4FF] font-semibold">
                        [{group.statusLabel}]
                      </span>
                      {pendingCnt > 0 && (
                        <span className="font-mono text-[11px] text-amber-300 font-bold">
                          · {pendingCnt} Pending
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-slate-400">{group.schedule}</p>
                  </div>
                  <div className="font-mono text-right shrink-0">
                    <span className="text-slate-300 tabular-nums">{group.items.length} Record(s)</span>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="text-emerald-400 font-bold tabular-nums">{formatINR(groupSum)}</span>
                  </div>
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {group.items.map(({ pay, reg, slotNumber, matchCompleted }) => {
                    const isDup = dupUtrSet.has(pay.transactionRef);
                    const isExpanded = Boolean(expandedPayIds[pay.id]);
                    const canArchive =
                      pay.status === 'Verified' ||
                      pay.status === 'Refunded' ||
                      pay.status === 'Rejected' ||
                      matchCompleted;

                    return (
                      <div
                        key={pay.id}
                        className={`${
                          pay.archivedFromQueue
                            ? 'opacity-65'
                            : isDup
                            ? 'bg-red-950/15'
                            : undefined
                        }`}
                      >
                        <div className="p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                              <span className="text-[#00D4FF] font-bold tabular-nums">
                                {slotNumber ? `Slot #${slotNumber}` : pay.type}
                              </span>
                              <span className="text-slate-600">·</span>
                              <span className="text-white font-bold tabular-nums">
                                {formatINR(pay.amount)}
                              </span>
                              <span className="text-slate-600">·</span>
                              <span className="text-slate-300 break-all">UTR: {pay.transactionRef}</span>
                              <span className="text-slate-600">·</span>
                              <span
                                className={`font-bold ${
                                  pay.status === 'Verified'
                                    ? 'text-emerald-400'
                                    : pay.status === 'Pending'
                                    ? 'text-amber-300'
                                    : pay.status === 'Rejected'
                                    ? 'text-red-400'
                                    : 'text-slate-300'
                                }`}
                              >
                                {pay.status}
                              </span>
                              {isDup && <span className="text-red-400 font-bold">[DUP UTR]</span>}
                            </div>
                            <p className="text-sm font-bold text-white break-words">
                              {pay.squadName || pay.userIgn}{' '}
                              <span className="text-xs font-normal text-slate-400">
                                ({pay.userIgn}) · via {pay.gatewayMethod}
                              </span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {pay.archivedFromQueue ? (
                              <button
                                type="button"
                                disabled={busyFinanceId === pay.id}
                                onClick={() => void handleArchivePayment(pay, false)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#A855F7]/40 text-[#E9D5FF] hover:bg-[#A855F7]/15 whitespace-nowrap"
                              >
                                <ArchiveRestore className="h-3.5 w-3.5" />
                                <span>Restore</span>
                              </button>
                            ) : (
                              canArchive && (
                                confirmArchiveId === pay.id ? (
                                  <div className="inline-flex items-center gap-1.5 rounded border border-red-500/45 bg-red-500/10 px-2 py-1">
                                    <button
                                      type="button"
                                      disabled={busyFinanceId === pay.id}
                                      onClick={() => void handleArchivePayment(pay, true)}
                                      className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmArchiveId(null)}
                                      className="px-2 py-0.5 rounded border border-white/15 text-slate-300 hover:text-white"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmArchiveId(pay.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 text-slate-300 hover:text-red-300 hover:border-red-500/40 whitespace-nowrap"
                                    title="Remove from queue (keeps financial totals intact)"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Delete</span>
                                  </button>
                                )
                              )
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPayIds((prev) => ({
                                  ...prev,
                                  [pay.id]: !prev[pay.id],
                                }))
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border font-semibold whitespace-nowrap ${
                                isExpanded
                                  ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                                  : 'border-white/20 bg-[#0D1017] text-white hover:border-[#00D4FF]'
                              }`}
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronUp className="h-3.5 w-3.5" />
                                  <span>Hide Slot</span>
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="h-3.5 w-3.5" />
                                  <span>Open Slot</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-4 pb-4 pt-3 border-t border-white/[0.06] bg-[#0D1017]/60 space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono text-slate-400">
                              <div>
                                Captain:{' '}
                                <span className="text-white font-semibold">
                                  {reg?.captainName || pay.userIgn}
                                </span>
                                {reg?.captainUid ? (
                                  <span className="text-[#00D4FF]"> (UID {reg.captainUid})</span>
                                ) : null}
                              </div>
                              <div>
                                Reg Status:{' '}
                                <span className="text-slate-200">{reg?.status || 'Direct'}</span>
                              </div>
                              <div>
                                Submitted:{' '}
                                <span className="text-slate-200">{formatDateTime(pay.createdAt)}</span>
                              </div>
                            </div>

                            {pay.proofData && (
                              <div className="rounded border border-white/10 bg-[#06070B] p-2.5 flex items-center justify-between gap-2">
                                <span className="text-slate-400">Payment Proof Attached</span>
                                <a
                                  href={pay.proofData}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#00D4FF] hover:underline font-semibold"
                                >
                                  Open Proof Screenshot
                                </a>
                              </div>
                            )}

                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <input
                                type="text"
                                value={adminNotes[pay.id] ?? pay.adminNote ?? ''}
                                onChange={(e) =>
                                  setAdminNotes((prev) => ({ ...prev, [pay.id]: e.target.value }))
                                }
                                placeholder="Admin verification note..."
                                className="flex-1 rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                              />
                              {pay.status === 'Pending' && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busyFinanceId === pay.id}
                                    onClick={() => void handlePaymentAction(pay, 'Verified')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Approve</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyFinanceId === pay.id}
                                    onClick={() => void handlePaymentAction(pay, 'Request Resubmission')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-amber-300 border border-amber-500/35 hover:bg-amber-500/10 rounded disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    <span>Re-submit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyFinanceId === pay.id}
                                    onClick={() => void handlePaymentAction(pay, 'Rejected')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    <span>Reject</span>
                                  </button>
                                </div>
                              )}
                              {pay.status === 'Verified' && (
                                <button
                                  type="button"
                                  disabled={busyFinanceId === pay.id}
                                  onClick={() => void handlePaymentAction(pay, 'Refunded')}
                                  className="px-3 py-1.5 text-amber-300 border border-amber-500/35 hover:bg-amber-500/10 rounded disabled:opacity-50 whitespace-nowrap"
                                >
                                  Refund to Wallet
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Refund Approval Queue & Withdrawal Payout Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
          <h4 className="font-semibold text-white">
            Paid Cancellation Refund Queue ({refundRequests.length})
          </h4>
          {refundRequests.length === 0 ? (
            <p className="text-slate-500">No refund requests awaiting or processed yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {refundRequests.map((rf) => (
                <div key={rf.id} className="rounded border border-white/[0.06] bg-[#0D1017] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {rf.userIgn} · {rf.tournamentTitle}
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        rf.status === 'Approved'
                          ? 'text-emerald-400'
                          : rf.status === 'Rejected'
                          ? 'text-red-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {rf.status} · {formatINR(rf.amount)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{rf.reason}</p>
                  {rf.status === 'Pending' ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={refundNotes[rf.id] ?? ''}
                        onChange={(e) =>
                          setRefundNotes((prev) => ({ ...prev, [rf.id]: e.target.value }))
                        }
                        placeholder="Admin note (required >=4 chars to reject)..."
                        className="flex-1 min-w-[160px] rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-white"
                      />
                      <button
                        type="button"
                        disabled={busyFinanceId === rf.id}
                        onClick={() => void handleApproveRefund(rf)}
                        className="px-2.5 py-1 font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded disabled:opacity-50"
                      >
                        Approve &amp; Credit Wallet
                      </button>
                      <button
                        type="button"
                        disabled={busyFinanceId === rf.id}
                        onClick={() => void handleRejectRefund(rf)}
                        className="px-2.5 py-1 text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] font-mono text-slate-500">
                      Reviewed by {rf.reviewedBy || 'admin'}
                      {rf.reviewedAt ? ` · ${formatDateTime(rf.reviewedAt)}` : ''}
                      {rf.adminNote ? ` · Note: ${rf.adminNote}` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
          <h4 className="font-semibold text-white">
            Player UPI Withdrawal Payout Queue ({withdrawalRequests.length})
          </h4>
          {withdrawalRequests.length === 0 ? (
            <p className="text-slate-500">No player withdrawal requests queued.</p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {withdrawalRequests.map((wd) => {
                const isBank = wd.method === 'Bank' && Boolean(wd.bankDetails);
                return (
                <div key={wd.id} className="rounded border border-white/[0.06] bg-[#0D1017] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-semibold text-white">
                        {wd.userIgn} ·{' '}
                        <span className="text-slate-400 font-mono text-[11px]">
                          {wd.method || 'UPI'}
                        </span>
                      </span>
                      {!isBank && wd.upiId && (
                        <>
                          <span className="font-mono text-[#00D4FF] select-all">{wd.upiId}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopyWdValue(wd.upiId, `upi_${wd.id}`)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 text-[10px] font-semibold"
                          >
                            {copiedUpiWdId === `upi_${wd.id}` ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedUpiWdId === `upi_${wd.id}` ? 'Copied' : 'Copy UPI'}</span>
                          </button>
                        </>
                      )}
                    </div>
                    <span
                      className={`font-mono font-bold ${
                        wd.status === 'Paid'
                          ? 'text-emerald-400'
                          : wd.status === 'Approved'
                          ? 'text-[#00D4FF]'
                          : wd.status === 'Rejected'
                          ? 'text-red-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {wd.status} · {formatINR(wd.amount)}
                    </span>
                  </div>
                  {isBank && wd.bankDetails && (
                    <div className="rounded border border-[#00D4FF]/25 bg-[#06070B] p-2.5 font-mono text-[11px] space-y-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-300">
                        <span>
                          Holder:{' '}
                          <strong className="text-white select-all">
                            {wd.bankDetails.accountHolderName}
                          </strong>
                        </span>
                        <span>
                          Bank:{' '}
                          <strong className="text-white select-all">
                            {wd.bankDetails.bankName}
                          </strong>
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-300">
                          A/C:{' '}
                          <strong className="text-[#00D4FF] select-all">
                            {wd.bankDetails.accountNumber}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyWdValue(
                              wd.bankDetails?.accountNumber || '',
                              `ac_${wd.id}`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 text-[10px] font-semibold"
                        >
                          {copiedUpiWdId === `ac_${wd.id}` ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedUpiWdId === `ac_${wd.id}` ? 'Copied A/C' : 'Copy A/C'}</span>
                        </button>
                        <span className="text-slate-300">
                          IFSC:{' '}
                          <strong className="text-emerald-400 select-all">
                            {wd.bankDetails.ifscCode}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyWdValue(
                              wd.bankDetails?.ifscCode || '',
                              `ifsc_${wd.id}`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-[10px] font-semibold"
                        >
                          {copiedUpiWdId === `ifsc_${wd.id}` ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedUpiWdId === `ifsc_${wd.id}` ? 'Copied IFSC' : 'Copy IFSC'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {(wd.status === 'Pending' || wd.status === 'Approved') ? (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={wdUtrRefs[wd.id] ?? wd.transactionRef ?? ''}
                          onChange={(e) =>
                            setWdUtrRefs((prev) => ({ ...prev, [wd.id]: e.target.value }))
                          }
                          placeholder="UPI Payout UTR Reference..."
                          className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1 font-mono text-white"
                        />
                        <input
                          type="text"
                          value={wdNotes[wd.id] ?? wd.adminNote ?? ''}
                          onChange={(e) =>
                            setWdNotes((prev) => ({ ...prev, [wd.id]: e.target.value }))
                          }
                          placeholder="Payout / rejection note..."
                          className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-white"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {wd.status === 'Pending' && (
                          <button
                            type="button"
                            disabled={busyFinanceId === wd.id}
                            onClick={() => void handleProcessWithdrawal(wd, 'Approved')}
                            className="px-2.5 py-1 font-semibold text-[#00D4FF] border border-[#00D4FF]/35 hover:bg-[#00D4FF]/10 rounded disabled:opacity-50"
                          >
                            Approve Queue
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyFinanceId === wd.id}
                          onClick={() => void handleProcessWithdrawal(wd, 'Paid')}
                          className="px-2.5 py-1 font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded disabled:opacity-50"
                        >
                          Mark Paid
                        </button>
                        <button
                          type="button"
                          disabled={busyFinanceId === wd.id}
                          onClick={() => void handleProcessWithdrawal(wd, 'Rejected')}
                          className="px-2.5 py-1 text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded disabled:opacity-50"
                        >
                          Reject &amp; Restore Wallet
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] font-mono text-slate-500">
                      {wd.transactionRef ? `UTR ${wd.transactionRef} · ` : ''}
                      {wd.reviewedBy ? `By ${wd.reviewedBy}` : ''}
                      {wd.adminNote ? ` · ${wd.adminNote}` : ''}
                    </p>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
