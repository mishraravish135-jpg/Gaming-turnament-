import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Coins,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
  Trophy,
  Unlock,
  XCircle,
} from 'lucide-react';
import { adminApiFetch, extractReadableErrorMessage, formatDateTime, formatINR } from '../../lib/api';
import type {
  PlayerCreatedTournament,
  PlayerTournamentPayment,
  PlayerTournamentRequest,
  PlayerTournamentResult,
} from '../../types';
import type { AdminOverviewData } from './adminTypes';

interface SectionPlayerTournamentRequestsProps {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function SectionPlayerTournamentRequests({
  data,
  onNotify,
  onError,
}: SectionPlayerTournamentRequestsProps) {
  const requests = data.playerTournamentRequests || [];
  const tournaments = data.playerCreatedTournaments || [];
  const registrations = data.playerTournamentRegistrations || [];
  const payments = data.playerTournamentPayments || [];
  const results = data.playerTournamentResults || [];

  const [subTab, setSubTab] = useState<'requests' | 'tournaments' | 'payments' | 'payouts'>('requests');
  const [reqFilter, setReqFilter] = useState<string>('ALL');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [feeOverrides, setFeeOverrides] = useState<
    Record<
      string,
      {
        entryFee: string;
        prizePool: string;
        firstPrize: string;
        secondPrize: string;
        perKillReward: string;
      }
    >
  >({});

  const pendingReqCount = useMemo(
    () => requests.filter((r) => r.status === 'Pending' || r.status === 'Changes Requested').length,
    [requests]
  );
  const pendingPayCount = useMemo(
    () => payments.filter((p) => p.status === 'Pending').length,
    [payments]
  );
  const pendingPayoutCount = useMemo(
    () => results.filter((r) => r.prizePayoutStatus === 'Pending Admin Payout').length,
    [results]
  );

  const filteredRequests = useMemo(() => {
    if (reqFilter === 'ALL') return requests;
    return requests.filter((r) => r.status === reqFilter);
  }, [requests, reqFilter]);

  const getOverridesForReq = (req: PlayerTournamentRequest) =>
    feeOverrides[req.id] || {
      entryFee: String(req.entryFee ?? 0),
      prizePool: String(req.prizePool ?? 0),
      firstPrize: String(req.firstPrize ?? 0),
      secondPrize: String(req.secondPrize ?? 0),
      perKillReward: String(req.perKillReward ?? 0),
    };

  const handleRequestDecision = async (
    req: PlayerTournamentRequest,
    decision:
      | 'approve'
      | 'approve_and_publish'
      | 'publish'
      | 'request_changes'
      | 'reject'
      | 'apply_update'
      | 'apply_cancel'
  ) => {
    setBusyKey(`${req.id}_${decision}`);
    try {
      const ov = getOverridesForReq(req);
      await adminApiFetch(`/api/admin/player-tournaments/requests/${encodeURIComponent(req.id)}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          adminNote: (adminNotes[req.id] || '').trim(),
          entryFee: Number(ov.entryFee || 0),
          prizePool: Number(ov.prizePool || 0),
          firstPrize: Number(ov.firstPrize || 0),
          secondPrize: Number(ov.secondPrize || 0),
          perKillReward: Number(ov.perKillReward || 0),
        }),
      });
      onNotify(`Decision "${decision}" applied to "${req.title}".`);
    } catch (err) {
      onError(err, extractReadableErrorMessage(err, 'Failed to process tournament request decision.'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleVerifyPayment = async (pay: PlayerTournamentPayment, status: 'Verified' | 'Failed') => {
    setBusyKey(`pay_${pay.id}_${status}`);
    try {
      await adminApiFetch(`/api/admin/player-tournaments/payments/${encodeURIComponent(pay.id)}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          adminNote: (adminNotes[pay.id] || '').trim(),
        }),
      });
      onNotify(`Player-tournament payment ${pay.transactionRef} marked as ${status}.`);
    } catch (err) {
      onError(err, 'Could not update payment status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePayout = async (res: PlayerTournamentResult, nextStatus: 'Distributed' | 'Pending Admin Payout') => {
    setBusyKey(`payout_${res.id}`);
    try {
      await adminApiFetch(`/api/admin/player-tournaments/results/${encodeURIComponent(res.id)}/payout`, {
        method: 'POST',
        body: JSON.stringify({
          prizePayoutStatus: nextStatus,
        }),
      });
      onNotify(`Prize payout status for "${res.tournamentTitle}" set to ${nextStatus}.`);
    } catch (err) {
      onError(err, 'Could not update prize payout status.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Security & Summary Bar */}
      <div className="rounded-xl border border-amber-500/35 bg-gradient-to-r from-[#110B0C] via-[#0D1017] to-[#090B11] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs sm:text-sm font-bold text-white">
              Player-Created Tournament Approval &amp; Official Payment Governance
            </p>
            <p className="text-[11px] text-slate-400">
              All creator requests remain unpublished until approved here. Paid entries settle strictly to Official Platform UPI/QR &amp; require Admin verification.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="px-2.5 py-1 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35">
            {pendingReqCount} Pending Requests
          </span>
          <span className="px-2.5 py-1 rounded bg-red-500/15 text-red-300 border border-red-500/35">
            {pendingPayCount} Pending Payments
          </span>
          <span className="px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
            {tournaments.length} Approved Hosted
          </span>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: 'requests' as const, label: `Approval Queue (${requests.length})`, badge: pendingReqCount },
          { id: 'tournaments' as const, label: `Approved & Hosted (${tournaments.length})`, badge: 0 },
          { id: 'payments' as const, label: `Official Entry Payments (${payments.length})`, badge: pendingPayCount },
          { id: 'payouts' as const, label: `Results & Prize Payouts (${results.length})`, badge: pendingPayoutCount },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              subTab === tab.id
                ? 'bg-[#FF6B00] text-[#06070B] border-[#FF6B00]'
                : 'bg-[#090B11] text-slate-300 border-white/10 hover:border-amber-500/40'
            }`}
          >
            {tab.label}
            {tab.badge > 0 ? ` · ${tab.badge} due` : ''}
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* 1. REQUESTS APPROVAL QUEUE                                          */}
      {/* =================================================================== */}
      {subTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Pending', 'Changes Requested', 'Approved', 'Published', 'Rejected', 'Cancelled'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setReqFilter(st)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                    reqFilter === st
                      ? 'bg-red-600 text-white border-red-400'
                      : 'bg-[#07090E] text-slate-400 border-white/10'
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>

          {filteredRequests.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#07090E] p-8 text-center text-xs text-slate-400">
              No player-created tournament requests match this filter.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRequests.map((req) => {
                const ov = getOverridesForReq(req);
                const updateOverride = (field: keyof typeof ov, val: string) =>
                  setFeeOverrides((prev) => ({
                    ...prev,
                    [req.id]: { ...ov, [field]: val },
                  }));

                return (
                  <div key={req.id} className="rounded-xl border border-white/10 bg-[#07090E] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <img
                          src={req.bannerUrl || '/src/assets/images/hero_esports_arena_1795014632070.jpg'}
                          alt={req.title}
                          className="h-16 w-24 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold bg-red-600/20 text-red-200 border border-red-500/40">
                              {req.requestType}
                            </span>
                            <h4 className="text-sm sm:text-base font-bold text-white">{req.title}</h4>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-amber-500/40 bg-amber-500/15 text-amber-200">
                              {req.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-1">
                            Creator: <strong className="text-amber-300">{req.creatorIgn}</strong> (FF UID:{' '}
                            <span className="font-mono">{req.creatorFfUid || 'N/A'}</span> · Booyah ID:{' '}
                            <span className="font-mono">{req.creatorBooyahId || 'N/A'}</span>)
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {req.teamMode} · {req.matchFormat} {req.customFormatLabel ? `(${req.customFormatLabel})` : ''} ·{' '}
                            {req.visibility === 'Private' ? (
                              <span className="text-amber-300 inline-flex items-center gap-1">
                                <Lock className="h-3 w-3" /> Private Code:{' '}
                                <code className="font-mono">{req.privateAccessCode || 'N/A'}</code>
                              </span>
                            ) : (
                              <span className="text-emerald-300 inline-flex items-center gap-1">
                                <Unlock className="h-3 w-3" /> Public
                              </span>
                            )}{' '}
                            · Max Slots: {req.maxParticipants} · Start: {formatDateTime(req.startTime)}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">ID: {req.id}</span>
                    </div>

                    {/* Description & Rules Inspection */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-white/[0.07] bg-[#0D1017] p-3">
                        <p className="text-[10px] font-bold uppercase text-slate-400 mb-1 flex items-center gap-1">
                          <FileText className="h-3 w-3" /> Description
                        </p>
                        <p className="text-slate-300 whitespace-pre-wrap">{req.description || 'No description provided.'}</p>
                      </div>
                      <div className="rounded-lg border border-white/[0.07] bg-[#0D1017] p-3">
                        <p className="text-[10px] font-bold uppercase text-slate-400 mb-1 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 text-amber-400" /> Rules Review
                        </p>
                        <p className="text-slate-300 whitespace-pre-wrap">{req.rules || 'Standard platform fair-play rules.'}</p>
                      </div>
                    </div>

                    {/* Official Admin Fee & Prize Control Overrides */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 rounded-lg border border-white/10 bg-[#0D1017] p-3">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Entry Fee (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={ov.entryFee}
                          onChange={(e) => updateOverride('entryFee', e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Prize Pool (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={ov.prizePool}
                          onChange={(e) => updateOverride('prizePool', e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-xs font-mono text-amber-300"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">1st Prize (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={ov.firstPrize}
                          onChange={(e) => updateOverride('firstPrize', e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">2nd Prize (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={ov.secondPrize}
                          onChange={(e) => updateOverride('secondPrize', e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Per Kill (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={ov.perKillReward}
                          onChange={(e) => updateOverride('perKillReward', e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-xs font-mono text-white"
                        />
                      </div>
                    </div>

                    {/* Admin Note & Decision Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={adminNotes[req.id] ?? req.adminNote ?? ''}
                        onChange={(e) => setAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                        placeholder="Optional Admin review note / reason for changes or rejection..."
                        className="flex-1 min-w-[240px] rounded-lg border border-white/15 bg-[#0D1017] px-3 py-2 text-xs text-white"
                      />

                      {req.requestType === 'create' && (
                        <>
                          {(req.status === 'Pending' || req.status === 'Changes Requested') && (
                            <>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => handleRequestDecision(req, 'approve')}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-bold border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Approve Only</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => handleRequestDecision(req, 'approve_and_publish')}
                                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-red-600 to-amber-500 text-white"
                              >
                                <Sparkles className="h-3.5 w-3.5" />
                                <span>Approve &amp; Publish</span>
                              </button>
                            </>
                          )}
                          {req.status === 'Approved' && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => handleRequestDecision(req, 'publish')}
                              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-500 text-[#06070B]"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              <span>Publish Tournament</span>
                            </button>
                          )}
                        </>
                      )}

                      {req.requestType === 'update' && req.status === 'Pending' && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleRequestDecision(req, 'apply_update')}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-500 text-[#06070B]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve &amp; Apply Update</span>
                        </button>
                      )}

                      {req.requestType === 'cancel' && req.status === 'Pending' && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleRequestDecision(req, 'apply_cancel')}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-bold bg-red-600 text-white"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Confirm Tournament Cancellation</span>
                        </button>
                      )}

                      {req.status !== 'Rejected' && req.status !== 'Cancelled' && (
                        <>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleRequestDecision(req, 'request_changes')}
                            className="px-3 py-2 rounded-lg text-xs font-semibold border border-sky-500/40 bg-sky-500/10 text-sky-200"
                          >
                            Request Changes
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleRequestDecision(req, 'reject')}
                            className="px-3 py-2 rounded-lg text-xs font-semibold border border-red-500/40 bg-red-500/10 text-red-200"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. APPROVED & HOSTED PLAYER TOURNAMENTS                             */}
      {/* =================================================================== */}
      {subTab === 'tournaments' && (
        <div className="space-y-3">
          {tournaments.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#07090E] p-8 text-center text-xs text-slate-400">
              No player-created tournaments have been approved yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {tournaments.map((tour) => {
                const countRegs = registrations.filter((r) => r.tournamentId === tour.id).length;
                return (
                  <div key={tour.id} className="rounded-xl border border-white/10 bg-[#07090E] p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-white">{tour.title}</h4>
                        <p className="text-[11px] text-slate-400">
                          Creator: <span className="text-amber-300">{tour.creatorIgn}</span> · {tour.visibility} ·{' '}
                          {tour.teamMode} ({tour.matchFormat})
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-emerald-500/35 bg-emerald-500/15 text-emerald-200">
                        {tour.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 rounded-lg bg-[#0D1017] p-2.5 text-center text-[11px]">
                      <div>
                        <p className="text-slate-400">Slots</p>
                        <p className="font-mono font-bold text-white">
                          {tour.confirmedCount}/{tour.maxParticipants}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Pending</p>
                        <p className="font-mono font-bold text-amber-300">{tour.pendingCount}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">Collected</p>
                        <p className="font-mono font-bold text-emerald-300">{formatINR(tour.totalEntryCollected)}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">Records</p>
                        <p className="font-mono font-bold text-slate-200">{countRegs}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. OFFICIAL PLATFORM PAYMENTS QUEUE                                 */}
      {/* =================================================================== */}
      {subTab === 'payments' && (
        <div className="space-y-3">
          {payments.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#07090E] p-8 text-center text-xs text-slate-400">
              No Paid player-tournament entry payments submitted yet.
            </div>
          ) : (
            payments.map((pay) => (
              <div key={pay.id} className="rounded-xl border border-white/10 bg-[#07090E] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Coins className="h-4 w-4 text-amber-400" />
                    <span className="text-sm font-bold text-white">
                      {pay.tournamentTitle} — {pay.teamName}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-amber-500/35 bg-amber-500/15 text-amber-200">
                      {pay.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 font-mono">
                    Payer: {pay.payerIgn} · Amount: <strong className="text-white">{formatINR(pay.amount)}</strong> · UTR/Ref:{' '}
                    <strong className="text-amber-300">{pay.transactionRef}</strong> · UPI: {pay.officialUpiId}
                  </p>
                </div>

                {pay.status === 'Pending' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={adminNotes[pay.id] || ''}
                      onChange={(e) => setAdminNotes((prev) => ({ ...prev, [pay.id]: e.target.value }))}
                      placeholder="Verification note..."
                      className="rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleVerifyPayment(pay, 'Verified')}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-[#06070B]"
                    >
                      Verify &amp; Confirm Slot
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleVerifyPayment(pay, 'Failed')}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-600/20 border border-red-500/40 text-red-200"
                    >
                      Mark Failed
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. RESULTS & ADMIN PRIZE PAYOUT CONTROL                             */}
      {/* =================================================================== */}
      {subTab === 'payouts' && (
        <div className="space-y-3">
          {results.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#07090E] p-8 text-center text-xs text-slate-400">
              No player-created tournament results published yet.
            </div>
          ) : (
            results.map((res) => (
              <div key={res.id} className="rounded-xl border border-white/10 bg-[#07090E] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Award className="h-4 w-4 text-amber-400" />
                    <span className="text-sm font-bold text-white">{res.tournamentTitle}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-white/15 text-amber-200">
                      {res.prizePayoutStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    🥇 {res.firstPlaceTeam} {res.secondPlaceTeam ? `· 🥈 ${res.secondPlaceTeam}` : ''}{' '}
                    {res.mvpIgn ? `· MVP: ${res.mvpIgn}` : ''} · Total Pool: {formatINR(res.totalPrizeDistributed)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {res.prizePayoutStatus !== 'Distributed' ? (
                    <button
                      type="button"
                      disabled={busyKey === `payout_${res.id}`}
                      onClick={() => handleTogglePayout(res, 'Distributed')}
                      className="px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-500 text-[#06070B]"
                    >
                      Mark Prize Distributed
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey === `payout_${res.id}`}
                      onClick={() => handleTogglePayout(res, 'Pending Admin Payout')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/15 text-slate-300"
                    >
                      Revert to Pending Payout
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
