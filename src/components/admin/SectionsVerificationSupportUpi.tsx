import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Grid2x2,
  Mail,
  MessageCircle,
  PhoneCall,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { adminApiFetch, formatDateTime, formatINR } from '../../lib/api';
import type { AdminMatch, Payment, PaymentSettings, Registration, SupportSettings, Tournament } from '../../types';
import { UpiQrMatrix } from '../SquadRegistrationModal';
import { VerificationCountdown } from '../VerificationCountdown';
import type { AdminOverviewData } from './adminTypes';

interface SharedTourProps {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

interface SharedSimpleProps {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

/* ============================================================================
 * 03. PLAYER VERIFICATION (Slot-Collapsed + Open/Hide Slot + Completed Archive)
 * ==========================================================================*/
export function SectionPlayerVerification({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: SharedTourProps) {
  const [filterMode, setFilterMode] = useState<'PENDING' | 'ALL' | 'VERIFIED' | 'REJECTED'>('ALL');
  const [selectedMatchId, setSelectedMatchId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [expandedRegIds, setExpandedRegIds] = useState<Record<string, boolean>>({});
  const [confirmArchiveRegId, setConfirmArchiveRegId] = useState<string | null>(null);
  const [playerNotes, setPlayerNotes] = useState<Record<string, string>>({});
  const [teamNotes, setTeamNotes] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const tourMatches = data.matches
    .filter((m) => (activeTour ? m.tournamentId === activeTour.id : false))
    .sort((a, b) => a.matchNumber - b.matchNumber);

  useEffect(() => {
    setSelectedMatchId('ALL');
  }, [activeTour?.id]);

  const activeMatch =
    selectedMatchId !== 'ALL'
      ? tourMatches.find((m) => m.id === selectedMatchId) || null
      : tourMatches[0] || null;

  const isTourOrMatchCompleted = Boolean(
    activeTour?.status === 'Completed' ||
      (activeMatch && ['Completed', 'Draw'].includes(activeMatch.status))
  );

  const tourRegs = data.registrations
    .filter((r) => (activeTour ? r.tournamentId === activeTour.id : true))
    .filter((r) => r.status !== 'Cancelled')
    .filter((r) => (showArchived ? true : !r.archivedFromQueue))
    .filter((r) => {
      if (filterMode === 'ALL') return true;
      return (r.playerVerificationStatus || 'PENDING') === filterMode;
    })
    .filter((r) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        String(r.slotNumber ?? '').includes(q) ||
        r.teamName.toLowerCase().includes(q) ||
        (r.captainName || '').toLowerCase().includes(q) ||
        (r.captainUid || '').toLowerCase().includes(q) ||
        (r.registrationCode || '').toLowerCase().includes(q) ||
        (r.roster || []).some(
          (p) =>
            (p.playerName || '').toLowerCase().includes(q) ||
            (p.ign || '').toLowerCase().includes(q) ||
            (p.ffUid || '').toLowerCase().includes(q)
        )
      );
    })
    .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));

  const archivedCount = data.registrations.filter(
    (r) => (activeTour ? r.tournamentId === activeTour.id : true) && r.status !== 'Cancelled' && r.archivedFromQueue
  ).length;

  const handleVerifyPlayer = async (
    reg: Registration,
    playerIndex: number,
    status: 'VERIFIED' | 'REJECTED' | 'PENDING'
  ) => {
    const key = `${reg.id}_${playerIndex}`;
    setBusyKey(key);
    try {
      await adminApiFetch<{ registration: Registration }>(
        `/api/admin/registrations/${reg.id}/verify-player`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            playerIndex,
            status,
            note: playerNotes[key] || undefined,
          }),
        }
      );
      onNotify(
        `Player #${playerIndex + 1} (${reg.roster[playerIndex]?.ign || ''}) in ${reg.teamName} marked ${status}.`
      );
    } catch (e) {
      onError(e, 'Failed to update player verification.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleApproveTeam = async (reg: Registration) => {
    setBusyKey(`approve_${reg.id}`);
    try {
      const res = await adminApiFetch<{ registration: Registration }>(
        `/api/admin/registrations/${reg.id}/approve-team`,
        {
          method: 'POST',
          body: JSON.stringify({ slotNumber: reg.slotNumber ?? undefined }),
        }
      );
      onNotify(
        `Team "${res.registration.teamName}" APPROVED & Slot #${res.registration.slotNumber} CONFIRMED.`
      );
    } catch (e) {
      onError(e, 'Team approval failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectTeam = async (reg: Registration) => {
    setBusyKey(`reject_${reg.id}`);
    try {
      await adminApiFetch<{ registration: Registration }>(
        `/api/admin/registrations/${reg.id}/reject-team`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: teamNotes[reg.id] || undefined }),
        }
      );
      onNotify(`Team "${reg.teamName}" rejected and held slot released.`);
    } catch (e) {
      onError(e, 'Team rejection failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleExtendVerification = async (reg: Registration) => {
    setBusyKey(`extend_${reg.id}`);
    try {
      await adminApiFetch(`/api/admin/registrations/${reg.id}/extend-verification`, {
        method: 'POST',
        body: JSON.stringify({ hours: 24 }),
      });
      onNotify(`Extended 24h verification deadline for ${reg.teamName}.`);
    } catch (e) {
      onError(e, 'Failed to extend verification deadline.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleArchiveToggle = async (reg: Registration, archived: boolean) => {
    setBusyKey(`archive_${reg.id}`);
    try {
      await adminApiFetch(`/api/admin/registrations/${reg.id}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({
          archived,
          userId: reg.userId,
          tournamentId: reg.tournamentId,
        }),
      });
      setConfirmArchiveRegId(null);
      onNotify(
        archived
          ? `Removed "${reg.teamName}" (Slot #${reg.slotNumber ?? '-'}) from active verification queue.`
          : `Restored "${reg.teamName}" to verification queue.`
      );
    } catch (e) {
      onError(e, 'Could not archive registration from queue.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-xl border border-[#00D4FF]/25 bg-[#06070B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto min-w-0">
            <select
              value={activeTour?.id || ''}
              onChange={(e) => onSelectTourId(e.target.value)}
              className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              {data.tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.mode} · {t.status})
                </option>
              ))}
            </select>

            {tourMatches.length > 0 && (
              <select
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="ALL">All Matches ({tourMatches.length})</option>
                {tourMatches.map((m) => (
                  <option key={m.id} value={m.id}>
                    Match #{m.matchNumber}: {m.title} ({formatDateTime(m.scheduledAt)})
                  </option>
                ))}
              </select>
            )}

            <select
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
              className="w-full sm:w-auto rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              <option value="ALL">All Verification States</option>
              <option value="PENDING">Pending Verification</option>
              <option value="VERIFIED">All Players Verified</option>
              <option value="REJECTED">Rejected Player Flagged</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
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
            <div className="relative flex-1 sm:w-60">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search slot #, squad, UID..."
                className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-1.5 text-white"
              />
            </div>
          </div>
        </div>

        {activeTour && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
            <span>
              Selected:{' '}
              <strong className="text-white">{activeTour.title}</strong>
              {' · '}Schedule:{' '}
              <span className="font-mono text-slate-200">
                {formatDateTime(activeMatch?.scheduledAt || activeTour.startTime)}
              </span>
            </span>
            <span className="font-mono text-slate-300">
              {isTourOrMatchCompleted
                ? 'Match Completed — Completed slot records can be archived from queue.'
                : 'Slots are hidden by default — click "Open Slot" to inspect roster & approve/reject.'}
            </span>
          </div>
        )}
      </div>

      {tourRegs.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-8 text-center text-slate-400">
          No squad registrations match this verification filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {tourRegs.map((reg) => {
            const roster = reg.roster || [];
            const verifiedPlayerCount = roster.filter((p) => p.verificationStatus === 'VERIFIED').length;
            const allVerified = roster.length > 0 && verifiedPlayerCount === roster.length;
            const requiresPay = activeTour
              ? activeTour.entryType === 'Paid' && activeTour.entryFee > 0
              : (reg.entryFee ?? 0) > 0;
            const payOk = !requiresPay || reg.paymentStatus === 'Verified';
            const isExpanded = Boolean(expandedRegIds[reg.id]);
            const captainDisplay =
              reg.captainName || roster[0]?.playerName || roster[0]?.ign || 'Captain';

            return (
              <div
                key={reg.id}
                className={`rounded-xl border bg-[#06070B] transition-colors ${
                  reg.archivedFromQueue
                    ? 'border-white/[0.06] opacity-70'
                    : isExpanded
                    ? 'border-[#00D4FF]/35'
                    : 'border-white/[0.08]'
                }`}
              >
                {/* Compact Collapsed Slot Summary Row */}
                <div className="p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="text-[#00D4FF] font-bold tabular-nums">
                        {reg.slotNumber ? `Slot #${reg.slotNumber}` : 'Waitlist'}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-300">{reg.registrationCode || reg.id}</span>
                      <span className="text-slate-600">·</span>
                      <span className={payOk ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                        Pay: {reg.paymentStatus}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span
                        className={
                          allVerified
                            ? 'text-emerald-400 font-semibold'
                            : reg.playerVerificationStatus === 'REJECTED'
                            ? 'text-red-400 font-semibold'
                            : 'text-amber-300 font-semibold'
                        }
                      >
                        Players: {verifiedPlayerCount}/{roster.length}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span
                        className={
                          reg.teamApproved && reg.status === 'Confirmed'
                            ? 'text-emerald-400 font-bold'
                            : 'text-[#A855F7] font-bold'
                        }
                      >
                        {reg.teamApproved && reg.status === 'Confirmed' ? 'APPROVED' : reg.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-display text-lg font-bold text-white break-words">
                        {captainDisplay}
                      </span>
                      <span className="text-slate-400">
                        · Team: <strong className="text-slate-200">{reg.teamName}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {reg.archivedFromQueue ? (
                      <button
                        type="button"
                        disabled={busyKey === `archive_${reg.id}`}
                        onClick={() => void handleArchiveToggle(reg, false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#A855F7]/40 text-[#E9D5FF] hover:bg-[#A855F7]/15 whitespace-nowrap"
                      >
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        <span>Restore</span>
                      </button>
                    ) : (
                      isTourOrMatchCompleted && (
                        confirmArchiveRegId === reg.id ? (
                          <div className="inline-flex items-center gap-1.5 rounded border border-red-500/45 bg-red-500/10 px-2 py-1">
                            <button
                              type="button"
                              disabled={busyKey === `archive_${reg.id}`}
                              onClick={() => void handleArchiveToggle(reg, true)}
                              className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveRegId(null)}
                              className="px-2 py-0.5 rounded border border-white/15 text-slate-300 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmArchiveRegId(reg.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 text-slate-300 hover:text-red-300 hover:border-red-500/40 whitespace-nowrap"
                            title="Remove completed slot from queue"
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
                        setExpandedRegIds((prev) => ({ ...prev, [reg.id]: !prev[reg.id] }))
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

                {/* Expanded Slot Detail View */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-white/[0.06] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        Captain UID:{' '}
                        <span className="font-mono text-[#00D4FF]">
                          {reg.captainUid || roster[0]?.ffUid || '—'}
                        </span>
                        {reg.captainContact ? ` · Contact: ${reg.captainContact}` : ''}
                        {reg.transactionRef ? ` · UTR: ${reg.transactionRef}` : ''}
                      </span>
                      <VerificationCountdown
                        verificationStartedAt={reg.verificationStartedAt}
                        verificationDeadlineAt={reg.verificationDeadlineAt}
                        verificationExpiredAt={reg.verificationExpiredAt}
                        verificationTimerStatus={reg.verificationTimerStatus}
                        variant="compact"
                      />
                    </div>

                    {/* 4 Roster Cards with Individual Verify / Reject Controls */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {roster.map((player, idx) => {
                        const pKey = `${reg.id}_${idx}`;
                        const vStatus = player.verificationStatus || 'PENDING';
                        return (
                          <div
                            key={pKey}
                            className={`rounded-lg border p-3.5 space-y-2.5 ${
                              vStatus === 'VERIFIED'
                                ? 'border-emerald-500/30 bg-emerald-500/5'
                                : vStatus === 'REJECTED'
                                ? 'border-red-500/35 bg-red-500/5'
                                : 'border-white/10 bg-[#0D1017]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#A855F7]">
                                {idx === 0 ? 'PLAYER 1 – CAPTAIN' : `PLAYER ${idx + 1}`}
                              </span>
                              <span
                                className={`font-mono text-[11px] font-bold ${
                                  vStatus === 'VERIFIED'
                                    ? 'text-emerald-400'
                                    : vStatus === 'REJECTED'
                                    ? 'text-red-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                {vStatus}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                              <p className="text-slate-400 truncate">
                                Name: <span className="text-white font-semibold">{player.playerName || player.ign}</span>
                              </p>
                              <p className="text-slate-400 truncate">
                                IGN: <span className="text-white font-semibold">{player.ign}</span>
                              </p>
                              <p className="text-slate-400 truncate">
                                FF UID: <span className="font-mono text-[#00D4FF]">{player.ffUid}</span>
                              </p>
                              <p className="text-slate-400 truncate">
                                Rank / Lv:{' '}
                                <span className="text-slate-200 font-semibold">
                                  {player.currentRank || '—'} · Lv.{player.playerLevel ?? '—'}
                                </span>
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <input
                                type="text"
                                value={playerNotes[pKey] ?? player.verificationNote ?? ''}
                                onChange={(e) =>
                                  setPlayerNotes((prev) => ({ ...prev, [pKey]: e.target.value }))
                                }
                                placeholder="Optional note / mismatch reason..."
                                className="flex-1 min-w-[140px] rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-[11px] text-white"
                              />
                              <button
                                type="button"
                                disabled={busyKey === pKey}
                                onClick={() => void handleVerifyPlayer(reg, idx, 'VERIFIED')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Verify</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === pKey}
                                onClick={() => void handleVerifyPlayer(reg, idx, 'REJECTED')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded disabled:opacity-50"
                              >
                                <XCircle className="h-3 w-3" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Final Team Approval Action Bar */}
                    <div className="rounded-lg border border-white/10 bg-[#0D1017] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className={allVerified ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                            {allVerified ? '✓ All Players Verified' : '• Verify players or Approve Team directly'}
                          </span>
                          {requiresPay && (
                            <span className={payOk ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                              {payOk ? '✓ UPI Payment Verified' : '• Verify UPI Payment in Pending Payments'}
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={teamNotes[reg.id] ?? ''}
                          onChange={(e) =>
                            setTeamNotes((prev) => ({ ...prev, [reg.id]: e.target.value }))
                          }
                          placeholder="Team rejection reason (if rejecting squad)..."
                          className="w-full sm:max-w-md rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-[11px] text-white"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!(reg.status === 'Confirmed' && reg.teamApproved) && (
                          <>
                            <button
                              type="button"
                              disabled={busyKey === `extend_${reg.id}`}
                              onClick={() => void handleExtendVerification(reg)}
                              className="inline-flex items-center gap-1 px-3 py-2 font-semibold text-amber-300 border border-amber-500/35 hover:bg-amber-500/10 rounded disabled:opacity-50 whitespace-nowrap"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              <span>Extend +24h</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `approve_${reg.id}`}
                              onClick={() => void handleApproveTeam(reg)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded disabled:opacity-50 whitespace-nowrap"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>Approve Team &amp; Confirm Slot</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busyKey === `reject_${reg.id}`}
                          onClick={() => void handleRejectTeam(reg)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded disabled:opacity-50 whitespace-nowrap"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject Team</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 04 & 05. PENDING PAYMENTS / VERIFIED PAYMENTS QUEUE (Tournament->Match->Slot)
 * ==========================================================================*/
interface EnrichedQueuePayment {
  pay: Payment;
  reg: Registration | null;
  tour: Tournament | null;
  match: AdminMatch | null;
  slotNumber: number | null;
  groupKey: string;
  groupTitle: string;
  groupSubtitle: string;
  matchCompleted: boolean;
}

export function SectionPaymentsQueue({
  data,
  mode,
  onNotify,
  onError,
}: SharedSimpleProps & { mode: 'Pending' | 'Verified' }) {
  const [search, setSearch] = useState('');
  const [tourFilter, setTourFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [expandedPayIds, setExpandedPayIds] = useState<Record<string, boolean>>({});
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const tourById = new Map(data.tournaments.map((t) => [t.id, t]));
  const matchById = new Map(data.matches.map((m) => [m.id, m]));
  const firstMatchByTourId = new Map<string, AdminMatch>();
  for (const m of [...data.matches].sort((a, b) => a.matchNumber - b.matchNumber)) {
    if (!firstMatchByTourId.has(m.tournamentId)) {
      firstMatchByTourId.set(m.tournamentId, m);
    }
  }

  const archivedCount = data.payments.filter(
    (p) => p.status === mode && Boolean(p.archivedFromQueue)
  ).length;

  const enrichedItems: EnrichedQueuePayment[] = data.payments
    .filter((p) => p.status === mode)
    .filter((p) => (showArchived ? true : !p.archivedFromQueue))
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
        tour?.title || pay.tournamentTitle || 'Wallet Top-up / Platform Payments';
      const scheduleStr = match
        ? `${match.title} · ${formatDateTime(match.scheduledAt)}`
        : tour
        ? `Match Time: ${formatDateTime(tour.startTime)}`
        : 'Direct Account Credits';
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
        groupSubtitle: scheduleStr,
        matchCompleted,
      };
    })
    .filter(({ pay, reg, slotNumber, groupTitle }) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        String(slotNumber ?? '').includes(q) ||
        pay.userIgn.toLowerCase().includes(q) ||
        (pay.squadName || '').toLowerCase().includes(q) ||
        pay.transactionRef.toLowerCase().includes(q) ||
        groupTitle.toLowerCase().includes(q) ||
        (reg?.captainUid || '').toLowerCase().includes(q)
      );
    });

  const grouped = (() => {
    const map = new Map<
      string,
      {
        key: string;
        title: string;
        subtitle: string;
        statusLabel: string;
        items: EnrichedQueuePayment[];
      }
    >();
    for (const item of enrichedItems) {
      const existing = map.get(item.groupKey);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.groupKey, {
          key: item.groupKey,
          title: item.groupTitle,
          subtitle: item.groupSubtitle,
          statusLabel: item.tour?.status || (item.pay.type === 'Wallet Top-up' ? 'Wallet' : 'Active'),
          items: [item],
        });
      }
    }
    const groups = Array.from(map.values());
    for (const g of groups) {
      g.items.sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));
    }
    return groups;
  })();

  const totalAmount = enrichedItems.reduce((acc, item) => acc + item.pay.amount, 0);

  const handleAction = async (
    pay: Payment,
    action: 'Verified' | 'Rejected' | 'Refunded' | 'Request Resubmission'
  ) => {
    setBusyId(pay.id);
    try {
      await adminApiFetch<{ payment: Payment; registration: Registration | null }>(
        `/api/admin/payments/${pay.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            action,
            adminNote: adminNotes[pay.id] || undefined,
          }),
        }
      );
      onNotify(
        action === 'Request Resubmission'
          ? `UTR re-submission enabled for ${pay.squadName || pay.userIgn}.`
          : `Payment ${pay.transactionRef} marked ${action}.`
      );
    } catch (e) {
      onError(e, 'Payment action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleArchivePayment = async (pay: Payment, archived: boolean) => {
    setBusyId(pay.id);
    try {
      await adminApiFetch(`/api/admin/payments/${pay.id}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({ archived }),
      });
      setConfirmArchiveId(null);
      onNotify(
        archived
          ? `Removed payment ${pay.transactionRef} from active queue.`
          : `Restored payment ${pay.transactionRef} to queue.`
      );
    } catch (e) {
      onError(e, 'Could not archive payment record.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-slate-400">
            {mode === 'Pending'
              ? 'Pending UPI Verification (Grouped by Tournament → Match → Slot)'
              : 'Verified Payments (Grouped by Tournament → Match → Slot)'}
          </p>
          <p
            className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${
              mode === 'Pending' ? 'text-amber-300' : 'text-emerald-400'
            }`}
          >
            {enrichedItems.length} Transaction(s) · {formatINR(totalAmount)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <select
            value={tourFilter}
            onChange={(e) => setTourFilter(e.target.value)}
            className="rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-white max-w-full sm:max-w-[240px] truncate"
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
              {showArchived ? 'Hide Archived' : `Archived (${archivedCount})`}
            </button>
          )}

          <div className="relative flex-1 sm:w-56">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search slot #, squad, UTR..."
              className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-1.5 text-white"
            />
          </div>
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-8 text-center text-slate-400">
          {mode === 'Pending'
            ? 'No pending UPI payments waiting for verification.'
            : 'No verified payments recorded yet.'}
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => {
            const groupSum = group.items.reduce((s, i) => s + i.pay.amount, 0);
            return (
              <div
                key={group.key}
                className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden"
              >
                {/* Tournament -> Match Header */}
                <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0D1017] flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-lg font-bold text-white break-words">
                        {group.title}
                      </span>
                      <span className="font-mono text-[11px] text-[#00D4FF] font-semibold">
                        [{group.statusLabel}]
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-400">{group.subtitle}</p>
                  </div>
                  <div className="font-mono text-right shrink-0">
                    <span className="text-slate-300 font-semibold tabular-nums">
                      {group.items.length} Slot(s)
                    </span>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="text-emerald-400 font-bold tabular-nums">
                      {formatINR(groupSum)}
                    </span>
                  </div>
                </div>

                {/* Slot-level Expandable Rows (Collapsed by Default) */}
                <div className="divide-y divide-white/[0.06]">
                  {group.items.map(({ pay, reg, slotNumber, matchCompleted }) => {
                    const isDupUtr = (data.duplicateUtrGroups || []).some(
                      (g) => g.transactionRef === pay.transactionRef
                    );
                    const ageHours = (Date.now() - Date.parse(pay.createdAt)) / 3600_000;
                    const isOverdue = mode === 'Pending' && Number.isFinite(ageHours) && ageHours >= 12;
                    const isExpanded = Boolean(expandedPayIds[pay.id]);
                    const canArchive =
                      pay.status === 'Verified' ||
                      pay.status === 'Refunded' ||
                      pay.status === 'Rejected' ||
                      matchCompleted;

                    return (
                      <div
                        key={pay.id}
                        className={`transition-colors ${
                          pay.archivedFromQueue
                            ? 'opacity-65'
                            : isDupUtr
                            ? 'bg-red-950/15'
                            : isOverdue
                            ? 'bg-amber-950/10'
                            : undefined
                        }`}
                      >
                        {/* Compact Slot Summary Bar */}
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
                              <span className="text-slate-300 break-all">
                                UTR: {pay.transactionRef}
                              </span>
                              {isDupUtr && (
                                <span className="text-red-400 font-bold">[DUPLICATE UTR]</span>
                              )}
                              {isOverdue && (
                                <span className="text-amber-300 font-bold">
                                  [OVERDUE {ageHours >= 24 ? '24h+' : '12h+'}]
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-white break-words">
                              {pay.squadName || pay.userIgn}{' '}
                              <span className="text-xs font-normal text-slate-400">
                                ({pay.userIgn}) · {pay.gatewayMethod}
                              </span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {pay.archivedFromQueue ? (
                              <button
                                type="button"
                                disabled={busyId === pay.id}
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
                                      disabled={busyId === pay.id}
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
                                    title="Remove from queue (keeps ledger totals)"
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

                        {/* Expanded Slot Details & Verification Controls */}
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
                                <span className="text-slate-400">Payment Screenshot Attached</span>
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
                                placeholder="Verification note..."
                                className="rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-white flex-1"
                              />
                              {mode === 'Pending' ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busyId === pay.id}
                                    onClick={() => void handleAction(pay, 'Verified')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Verify &amp; Approve</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === pay.id}
                                    onClick={() => void handleAction(pay, 'Request Resubmission')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-amber-300 border border-amber-500/35 hover:bg-amber-500/10 rounded disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    <span>Request Re-submit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === pay.id}
                                    onClick={() => void handleAction(pay, 'Rejected')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    <span>Reject</span>
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyId === pay.id}
                                  onClick={() => void handleAction(pay, 'Refunded')}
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
    </div>
  );
}

/* ============================================================================
 * 06. SLOT MANAGEMENT (Interactive Visual Lobby Slot Board + Reassignment)
 * ==========================================================================*/
export function SectionSlotManagement({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: SharedTourProps) {
  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const maxSlots = activeTour?.maxSlots || 12;
  const activeRegs = data.registrations.filter(
    (r) => (!activeTour || r.tournamentId === activeTour.id) && r.status !== 'Cancelled'
  );
  const slotMap = new Map<number, Registration>();
  for (const r of activeRegs) {
    if (r.slotNumber !== null) slotMap.set(r.slotNumber, r);
  }
  const confirmedSlots = activeRegs.filter((r) => r.status === 'Confirmed').length;
  const heldPendingSlots = activeRegs.filter(
    (r) => r.status !== 'Confirmed' && r.slotNumber !== null
  ).length;
  const availableSlots = Math.max(0, maxSlots - confirmedSlots - heldPendingSlots);

  const handleReassignSlot = async (reg: Registration, slotNumber: number) => {
    try {
      await adminApiFetch<{ registration: Registration }>(
        `/api/admin/registrations/${reg.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: reg.status, slotNumber }),
        }
      );
      onNotify(`Moved ${reg.teamName} to Slot #${slotNumber}.`);
    } catch (e) {
      onError(e, 'Could not reassign slot.');
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={activeTour?.id || ''}
          onChange={(e) => onSelectTourId(e.target.value)}
          className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
        >
          {data.tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.mode})
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <span className="text-emerald-400">Confirmed: {confirmedSlots}</span>
          <span className="text-amber-300">Held Pending: {heldPendingSlots}</span>
          <span className="text-[#00D4FF]">Open: {availableSlots}</span>
        </div>
      </div>

      {/* Visual Slot Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {Array.from({ length: maxSlots }, (_, idx) => idx + 1).map((slotNum) => {
          const occupant = slotMap.get(slotNum);
          const isConfirmed = occupant?.status === 'Confirmed';
          return (
            <div
              key={slotNum}
              className={`rounded-lg border p-3 space-y-1.5 ${
                isConfirmed
                  ? 'border-emerald-500/40 bg-emerald-500/10'
                  : occupant
                  ? 'border-amber-500/35 bg-amber-500/10'
                  : 'border-white/[0.08] bg-[#06070B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                <span className="font-bold text-white flex items-center gap-1">
                  <Grid2x2 className="h-3 w-3 text-[#00D4FF]" />
                  Slot #{slotNum}
                </span>
                <span
                  className={
                    isConfirmed
                      ? 'text-emerald-400 font-bold'
                      : occupant
                      ? 'text-amber-300 font-bold'
                      : 'text-slate-500'
                  }
                >
                  {isConfirmed ? 'CONFIRMED' : occupant ? 'HELD' : 'OPEN'}
                </span>
              </div>
              {occupant ? (
                <>
                  <p className="font-semibold text-white truncate text-xs">{occupant.teamName}</p>
                  <p className="text-[11px] font-medium text-[#00D4FF] truncate">
                    {occupant.captainName || occupant.roster?.[0]?.playerName || occupant.roster?.[0]?.ign || 'Player'}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400 truncate">
                    UID: {occupant.captainUid || occupant.roster?.[0]?.ffUid || '—'}
                  </p>
                </>
              ) : (
                <p className="text-slate-500">Available for booking</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Slot Reassignment */}
      {activeRegs.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
          <h4 className="font-semibold text-white">Reassign Team Slot Number</h4>
          <div className="divide-y divide-white/[0.06]">
            {activeRegs.map((reg) => (
              <div
                key={reg.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">
                    {reg.teamName}{' '}
                    <span className="font-mono text-[11px] text-slate-400">
                      ({reg.status})
                    </span>
                  </p>
                </div>
                <select
                  value={reg.slotNumber ?? ''}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (num) void handleReassignSlot(reg, num);
                  }}
                  className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 font-mono text-white"
                >
                  <option value="">
                    {reg.slotNumber ? `Slot #${reg.slotNumber}` : 'Select Slot'}
                  </option>
                  {Array.from({ length: maxSlots }, (_, i) => i + 1).map((s) => (
                    <option key={s} value={s}>
                      Slot #{s}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 10. CONFIRMED TEAMS (Verified & Approved Squads Directory)
 * ==========================================================================*/
export function SectionConfirmedTeams({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: SharedTourProps) {
  const [search, setSearch] = useState('');
  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const confirmed = data.registrations
    .filter((r) => (activeTour ? r.tournamentId === activeTour.id : true))
    .filter((r) => r.status === 'Confirmed')
    .filter((r) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        r.teamName.toLowerCase().includes(q) ||
        (r.registrationCode || '').toLowerCase().includes(q) ||
        (r.roster || []).some((p) => (p.ign || '').toLowerCase().includes(q) || (p.ffUid || '').includes(q))
      );
    })
    .sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));

  const handleExportCsv = async () => {
    if (!activeTour) return;
    try {
      const csv = await adminApiFetch<string>(
        `/api/admin/tournaments/${activeTour.id}/registrations/export`
      );
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeTour.id}-confirmed-teams.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Confirmed teams CSV exported.');
    } catch (e) {
      onError(e, 'CSV export failed.');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
        <select
          value={activeTour?.id || ''}
          onChange={(e) => onSelectTourId(e.target.value)}
          className="w-full sm:w-auto max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
        >
          {data.tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.mode})
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-60">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search confirmed team..."
              className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-1.5 text-white"
            />
          </div>
          {activeTour && (
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-bold text-[#06070B] bg-[#00D4FF] rounded whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {confirmed.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-8 text-center text-slate-400">
          No confirmed teams yet for this tournament.
        </div>
      ) : (
        <div className="space-y-3">
          {confirmed.map((reg) => (
            <div
              key={reg.id}
              className="rounded-xl border border-emerald-500/25 bg-[#06070B] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
                <div>
                  <span className="font-mono text-[#00D4FF] font-bold">
                    Slot #{reg.slotNumber ?? '-'} · {reg.registrationCode || reg.id}
                  </span>
                  <h4 className="font-display text-xl font-bold text-white">{reg.teamName}</h4>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Confirmed &amp; Room Eligible</span>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {(reg.roster || []).map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-white/[0.06] bg-[#0D1017] p-2.5 space-y-0.5"
                  >
                    <p className="font-semibold text-white truncate">
                      {m.playerName || m.ign} ({m.ign})
                    </p>
                    <p className="font-mono text-[11px] text-[#00D4FF]">UID {m.ffUid}</p>
                    {(m.currentRank || m.playerLevel) && (
                      <p className="text-[11px] text-slate-400">
                        {m.currentRank || '—'} · Lv.{m.playerLevel ?? '—'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 07. CONTACT SUPPORT SETTINGS
 * ==========================================================================*/
export function SectionContactSupportSettings({ data, onNotify, onError }: SharedSimpleProps) {
  const [supportPhone, setSupportPhone] = useState(data.supportSettings?.supportPhone || '');
  const [whatsappNumber, setWhatsappNumber] = useState(data.supportSettings?.whatsappNumber || '');
  const [supportEmail, setSupportEmail] = useState(data.supportSettings?.supportEmail || '');
  const [whatsappEnabled, setWhatsappEnabled] = useState(
    Boolean(data.supportSettings?.whatsappEnabled)
  );
  const [supportMessage, setSupportMessage] = useState(data.supportSettings?.supportMessage || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data.supportSettings) return;
    setSupportPhone(data.supportSettings.supportPhone || '');
    setWhatsappNumber(data.supportSettings.whatsappNumber || '');
    setSupportEmail(data.supportSettings.supportEmail || '');
    setWhatsappEnabled(Boolean(data.supportSettings.whatsappEnabled));
    setSupportMessage(data.supportSettings.supportMessage || '');
  }, [data.supportSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminApiFetch<{ supportSettings: SupportSettings }>(
        '/api/admin/support-settings',
        {
          method: 'PATCH',
          body: JSON.stringify({
            supportPhone,
            whatsappNumber,
            supportEmail,
            whatsappEnabled,
            supportMessage,
          }),
        }
      );
      onNotify('Contact Support settings saved and synced live to player pages.');
    } catch (e) {
      onError(e, 'Failed to save Contact Support settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4 text-xs">
      <div className="rounded-xl border border-[#00D4FF]/25 bg-[#06070B] p-4 text-slate-300 leading-relaxed">
        Changes saved here update the public <span className="text-white font-semibold">Contact Support</span> menu page and Player Dashboard Support tab immediately. Leave a field blank to hide that channel.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-slate-300 mb-1 flex items-center gap-1.5">
            <PhoneCall className="h-3.5 w-3.5 text-[#00D4FF]" />
            <span>Support Mobile Number</span>
          </label>
          <input
            type="text"
            value={supportPhone}
            onChange={(e) => setSupportPhone(e.target.value)}
            placeholder="e.g. +91 98XXXXXXXX"
            className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
          />
        </div>

        <div>
          <label className="block text-slate-300 mb-1 flex items-center gap-1.5">
            <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
            <span>WhatsApp Support Number</span>
          </label>
          <input
            type="text"
            value={whatsappNumber}
            onChange={(e) => setWhatsappNumber(e.target.value)}
            placeholder="e.g. +91 98XXXXXXXX"
            className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
          />
        </div>

        <div>
          <label className="block text-slate-300 mb-1 flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5 text-[#A855F7]" />
            <span>Support Email</span>
          </label>
          <input
            type="email"
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
            placeholder="support@yourdomain.com"
            className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
          />
        </div>
      </div>

      <label className="flex items-center justify-between rounded-lg border border-white/15 bg-[#06070B] px-4 py-3 cursor-pointer">
        <span className="text-slate-200 font-medium">
          Enable WhatsApp Support Button for Players
        </span>
        <input
          type="checkbox"
          checked={whatsappEnabled}
          onChange={(e) => setWhatsappEnabled(e.target.checked)}
          className="accent-emerald-400"
        />
      </label>

      <div>
        <label className="block text-slate-300 mb-1">Support Desk Message / Hours</label>
        <textarea
          rows={3}
          value={supportMessage}
          onChange={(e) => setSupportMessage(e.target.value)}
          placeholder="Message shown to players on Contact Support page..."
          className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
        />
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 font-bold uppercase tracking-wider text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Contact Support Settings'}
        </button>
      </div>
    </form>
  );
}

/* ============================================================================
 * 08. UPI PAYMENT SETTINGS
 * ==========================================================================*/
export function SectionUpiPaymentSettings({ data, onNotify, onError }: SharedSimpleProps) {
  const [upiId, setUpiId] = useState(data.paymentSettings?.upiId || '');
  const [paymentInstructions, setPaymentInstructions] = useState(
    data.paymentSettings?.paymentInstructions || ''
  );
  const [upiPaymentEnabled, setUpiPaymentEnabled] = useState(
    data.paymentSettings?.upiPaymentEnabled !== false
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data.paymentSettings) return;
    setUpiId(data.paymentSettings.upiId || '');
    setPaymentInstructions(data.paymentSettings.paymentInstructions || '');
    setUpiPaymentEnabled(data.paymentSettings.upiPaymentEnabled !== false);
  }, [data.paymentSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminApiFetch<{ paymentSettings: PaymentSettings }>(
        '/api/admin/payment-settings',
        {
          method: 'PATCH',
          body: JSON.stringify({
            upiId,
            paymentInstructions,
            upiPaymentEnabled,
          }),
        }
      );
      onNotify('Official UPI Payment settings updated.');
    } catch (e) {
      onError(e, 'Failed to save UPI settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-slate-300 mb-1 flex items-center gap-1.5">
            <Smartphone className="h-3.5 w-3.5 text-[#00D4FF]" />
            <span>Official Merchant UPI ID *</span>
          </label>
          <input
            type="text"
            required
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="merchant@okaxis"
            className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
          />
        </div>

        <div className="flex items-end">
          <label className="w-full flex items-center justify-between rounded-lg border border-white/15 bg-[#06070B] px-4 py-2.5 cursor-pointer">
            <span className="text-slate-200 font-medium">Accept Paid UPI Registrations</span>
            <input
              type="checkbox"
              checked={upiPaymentEnabled}
              onChange={(e) => setUpiPaymentEnabled(e.target.checked)}
              className="accent-[#00D4FF]"
            />
          </label>
        </div>
      </div>

      <div>
        <label className="block text-slate-300 mb-1">Player Payment Instructions</label>
        <textarea
          rows={3}
          value={paymentInstructions}
          onChange={(e) => setPaymentInstructions(e.target.value)}
          placeholder="Step-by-step instructions shown during checkout..."
          className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
        />
      </div>

      {!upiPaymentEnabled && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 flex items-center gap-2 text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" />
          <span>Paid tournament UPI submissions are currently paused for players.</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 font-bold uppercase tracking-wider text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save UPI Settings'}
        </button>
      </div>
    </form>
  );
}

/* ============================================================================
 * 09. QR CODE MANAGEMENT (Upload, Compress & Live Preview)
 * ==========================================================================*/
export function SectionQrCodeManagement({ data, onNotify, onError }: SharedSimpleProps) {
  const [qrCodeUrl, setQrCodeUrl] = useState(data.paymentSettings?.qrCodeUrl || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data.paymentSettings) return;
    setQrCodeUrl(data.paymentSettings.qrCodeUrl || '');
  }, [data.paymentSettings]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(120, Math.round(img.width * scale));
        const h = Math.max(120, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let compressed = canvas.toDataURL('image/webp', 0.85);
        if (compressed.length > 95000) {
          compressed = canvas.toDataURL('image/jpeg', 0.75);
        }
        setQrCodeUrl(compressed);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const saveQr = async (nextUrl: string) => {
    setSaving(true);
    try {
      const res = await adminApiFetch<{ paymentSettings: PaymentSettings }>(
        '/api/admin/payment-settings',
        {
          method: 'PATCH',
          body: JSON.stringify({ qrCodeUrl: nextUrl }),
        }
      );
      setQrCodeUrl(res.paymentSettings.qrCodeUrl);
      onNotify(nextUrl ? 'Official UPI QR Code saved.' : 'Custom QR cleared (using dynamic UPI QR).');
    } catch (e) {
      onError(e, 'Failed to save QR Code.');
    } finally {
      setSaving(false);
    }
  };

  const fallbackUpiUri = data.paymentSettings?.upiId
    ? `upi://pay?pa=${encodeURIComponent(data.paymentSettings.upiId)}&pn=${encodeURIComponent(
        'BOOYAH ARENA'
      )}&cu=INR`
    : '';

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 text-xs">
      <div className="md:col-span-5 rounded-xl border border-white/[0.08] bg-[#06070B] p-5 flex flex-col items-center justify-center gap-3 text-center">
        <p className="font-mono text-[11px] uppercase tracking-wider text-[#00D4FF] flex items-center gap-1.5">
          <QrCode className="h-3.5 w-3.5" />
          <span>Active Checkout QR Preview</span>
        </p>
        {qrCodeUrl ? (
          <img
            src={qrCodeUrl}
            alt="Configured UPI QR Code"
            className="h-44 w-44 rounded-xl object-contain bg-white p-2 border-2 border-[#00D4FF]/50"
          />
        ) : fallbackUpiUri ? (
          <UpiQrMatrix value={fallbackUpiUri} />
        ) : (
          <div className="h-40 w-40 rounded-xl border border-white/10 flex items-center justify-center text-slate-500">
            No QR Configured
          </div>
        )}
        <p className="text-[11px] text-slate-400">
          {qrCodeUrl
            ? 'Custom Admin QR Image active across checkout & UTR re-submission'
            : 'Using dynamic UPI QR generated from configured UPI ID'}
        </p>
      </div>

      <div className="md:col-span-7 rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-4">
        <div>
          <label className="block text-slate-300 font-semibold mb-1.5">
            Upload Official UPI QR Image (PNG / JPG / WebP)
          </label>
          <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#00D4FF]/40 bg-[#0D1017] px-4 py-4 cursor-pointer hover:bg-[#00D4FF]/5">
            <Upload className="h-4 w-4 text-[#00D4FF]" />
            <span className="text-slate-200 font-medium">Choose QR Code Image File</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        <div>
          <label className="block text-slate-300 mb-1">Or Paste QR Image URL</label>
          <input
            type="text"
            value={qrCodeUrl}
            onChange={(e) => setQrCodeUrl(e.target.value)}
            placeholder="https://... or uploaded image data"
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {qrCodeUrl && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveQr('')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Custom QR</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveQr(qrCodeUrl)}
            className="px-5 py-2 font-bold uppercase tracking-wider text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save QR Code'}
          </button>
        </div>
      </div>
    </div>
  );
}
