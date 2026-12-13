import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Download,
  History,
  Megaphone,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { adminApiFetch, formatDateTime, formatINR } from '../../lib/api';
import { AdminPlayerPreviewModal } from '../AdminPlayerPreviewModal';
import type { AdminAccountInfo, AdminExtensionFlag, AdminSectionId, Announcement, SupportTicket, User } from '../../types';
import { ADMIN_SECTIONS, type AdminOverviewData } from './adminTypes';

/* ============================================================================
 * SECTION 10 — PLAYER MANAGEMENT
 * ==========================================================================*/
interface Section10Props {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section10PlayerManagement({ data, onNotify, onError }: Section10Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [activeProfileTab, setActiveProfileTab] = useState<
    'overview' | 'games' | 'wallet_bonus' | 'payments' | 'security' | 'audit'
  >('overview');
  const [suspendModalOpen, setSuspendModalOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspending, setSuspending] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const filteredPlayers = data.players.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      p.ign.toLowerCase().includes(q) ||
      p.booyahId.toLowerCase().includes(q) ||
      p.ffUid.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q)
    );
  });

  const inspectedPlayer =
    data.players.find((p) => p.id === selectedPlayerId) || null;

  const inspectedWallet = inspectedPlayer
    ? (data.wallets || []).find((w) => w.userId === inspectedPlayer.id) || {
        walletId: inspectedPlayer.walletId || `WAL-${inspectedPlayer.booyahId.replace('BYH-', '')}`,
        userId: inspectedPlayer.id,
        booyahId: inspectedPlayer.booyahId,
        currency: 'INR',
        availableBalance: inspectedPlayer.walletBalance || 0,
        reservedEntryBalance: 0,
        pendingWithdrawalBalance: 0,
        securityHoldAmount: 0,
        totalVerifiedWinning: 0,
        totalAdminFunding: 0,
        adminFundingCount: 0,
        totalRefunds: 0,
        totalEntryFees: 0,
        totalCompletedWithdrawals: 0,
        openingBalance: inspectedPlayer.walletBalance || 0,
        securityStatus: inspectedPlayer.status === 'suspended' ? 'SUSPENDED' : 'ACTIVE',
        securityReason: null,
        securityUpdatedBy: null,
        securityUpdatedAt: null,
        createdAt: inspectedPlayer.createdAt,
        updatedAt: inspectedPlayer.updatedAt || inspectedPlayer.createdAt,
      }
    : null;

  const inspectedRegs = inspectedPlayer
    ? data.registrations.filter(
        (r) => r.userId === inspectedPlayer.id || r.captainUid === inspectedPlayer.ffUid
      )
    : [];
  const inspectedPays = inspectedPlayer
    ? (data.payments || []).filter((p) => p.userId === inspectedPlayer.id)
    : [];
  const inspectedTxs = inspectedPlayer
    ? (data.walletTransactions || []).filter((t) => t.userId === inspectedPlayer.id)
    : [];
  const inspectedAuditLogs = inspectedPlayer
    ? (data.auditLogs || []).filter(
        (l) => l.targetId === inspectedPlayer.id || l.targetId === inspectedPlayer.booyahId
      )
    : [];
  const inspectedTickets = inspectedPlayer
    ? (data.tickets || []).filter((st: SupportTicket) => st.userId === inspectedPlayer.id)
    : [];

  const handleTogglePlayerSuspend = async (p: User) => {
    const nextStatus = p.status === 'active' ? 'suspended' : 'active';
    try {
      await adminApiFetch(`/api/admin/players/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, reason: suspendReason || 'Admin action' }),
      });
      onNotify(`Player ${p.ign} account status updated -> ${nextStatus}.`);
      setSuspendModalOpen(false);
      setSuspendReason('');
    } catch (e) {
      onError(e, 'Player status update failed.');
    }
  };

  const handleToggleWalletSuspend = async () => {
    if (!inspectedPlayer || suspending) return;
    setSuspending(true);
    const nextSecStatus = inspectedWallet?.securityStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    try {
      await adminApiFetch(`/api/admin/wallets/${inspectedPlayer.id}/security-status`, {
        method: 'POST',
        body: JSON.stringify({
          status: nextSecStatus,
          reason: suspendReason.trim() || 'Admin intelligence console update',
        }),
      });
      onNotify(`Wallet for ${inspectedPlayer.ign} marked ${nextSecStatus}.`);
      setSuspendModalOpen(false);
      setSuspendReason('');
    } catch (e) {
      onError(e, 'Wallet suspension update failed.');
    } finally {
      setSuspending(false);
    }
  };

  const handleExportPlayersCsv = async () => {
    try {
      const csv = await adminApiFetch<string>('/api/admin/players/export');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'booyah-arena-players.csv';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Players CSV exported.');
    } catch (e) {
      onError(e, 'Failed to export players.');
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Search & Action Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search UID (FF UID, Booyah ID, IGN, Email)..."
            className="w-full rounded border border-white/15 bg-[#0D1017] pl-9 pr-3 py-2 text-white"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-bold text-amber-300 bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 rounded whitespace-nowrap"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Player Preview (Simulation Mode)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportPlayersCsv()}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Players CSV</span>
          </button>
        </div>
      </div>

      <AdminPlayerPreviewModal
        isOpen={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        adminUser={{ id: 'admin-preview-user', ign: 'Admin' } as User}
      />

      {/* Players Directory Table */}
      {!inspectedPlayer ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
            <span className="font-semibold text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-[#00D4FF]" />
              <span>Player Intelligence Directory ({filteredPlayers.length})</span>
            </span>
            <span className="font-mono text-slate-400 text-[11px]">
              Click any Player UID or IGN to open full profile
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400 font-mono">
                  <th className="py-3 px-4">Booyah ID</th>
                  <th className="py-3 px-4">Player Profile</th>
                  <th className="py-3 px-4">Player UID (FF UID)</th>
                  <th className="py-3 px-4">Wallet Balance</th>
                  <th className="py-3 px-4">Stats (M/W/K/Pts)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredPlayers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No players found matching the search query.
                    </td>
                  </tr>
                ) : (
                  filteredPlayers.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono text-[#00D4FF] font-bold">
                        <button
                          type="button"
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="hover:underline text-left"
                        >
                          {p.booyahId}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="font-semibold text-white hover:text-[#00D4FF] text-left block"
                        >
                          {p.ign}
                        </button>
                        <p className="text-slate-500 text-[11px]">{p.email}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300">
                        <button
                          type="button"
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="hover:underline text-[#00D4FF]"
                        >
                          {p.ffUid}
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono text-white tabular-nums">
                        {formatINR(p.walletBalance)}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300 tabular-nums">
                        {p.stats.matchesPlayed}/{p.stats.wins}/{p.stats.kills}/{p.stats.totalPoints}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            p.status === 'active' ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="px-3 py-1 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] font-semibold hover:bg-[#00D4FF]/20"
                        >
                          View Intelligence Profile
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ====================================================================
         * COMPLETE PLAYER INTELLIGENCE & ACTIVITY CENTER (DETAIL VIEW)
         * ==================================================================== */
        <div className="rounded-xl border border-[#00D4FF]/40 bg-[#06070B] p-5 space-y-5">
          {/* Top Profile Header & Back Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedPlayerId(null)}
                className="px-3 py-1.5 rounded border border-white/15 bg-[#0D1017] text-slate-300 hover:text-white font-semibold flex items-center gap-1.5"
              >
                <span>← Back to Directory</span>
              </button>
              <div>
                <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <span>{inspectedPlayer.ign}</span>
                  <span className="font-mono text-xs text-[#00D4FF]">({inspectedPlayer.booyahId})</span>
                </h3>
                <p className="font-mono text-slate-400 text-[11px]">
                  Player UID: <strong className="text-white">{inspectedPlayer.ffUid}</strong> · Joined:{' '}
                  {formatDateTime(inspectedPlayer.createdAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded font-mono text-xs font-bold ${
                  inspectedPlayer.status === 'active'
                    ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border border-red-500/40 bg-red-500/10 text-red-300'
                }`}
              >
                Account: {inspectedPlayer.status.toUpperCase()}
              </span>
              <span
                className={`px-3 py-1 rounded font-mono text-xs font-bold ${
                  inspectedWallet?.securityStatus === 'ACTIVE'
                    ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border border-amber-500/40 bg-amber-500/10 text-amber-300'
                }`}
              >
                Wallet: {inspectedWallet?.securityStatus || 'ACTIVE'}
              </span>
              <button
                type="button"
                onClick={() => setSuspendModalOpen(true)}
                className={`px-3 py-1.5 rounded border font-semibold text-xs ${
                  inspectedPlayer.status === 'active'
                    ? 'border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                {inspectedPlayer.status === 'active' ? 'Suspend Account / Wallet' : 'Restore Account / Wallet'}
              </button>
            </div>
          </div>

          {/* Sub-Navigation Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-white/[0.08] pb-3">
            {[
              { id: 'overview', label: 'Basic Info & Overview' },
              { id: 'games', label: `Game Activity (${inspectedRegs.length} Registrations)` },
              { id: 'wallet_bonus', label: `Wallet & Bonus Points (${formatINR(inspectedWallet?.availableBalance || 0)})` },
              { id: 'payments', label: `Payment History (${inspectedPays.length})` },
              { id: 'security', label: `Security & Activity History (${inspectedAuditLogs.length})` },
              { id: 'audit', label: `Admin Audit Trail (${inspectedAuditLogs.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveProfileTab(tab.id as typeof activeProfileTab)}
                className={`px-3.5 py-2 rounded-lg font-bold text-xs transition-colors ${
                  activeProfileTab === tab.id
                    ? 'bg-[#00D4FF]/15 border border-[#00D4FF] text-[#00D4FF]'
                    : 'bg-[#0D1017] border border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: BASIC INFO & OVERVIEW */}
          {activeProfileTab === 'overview' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3">
                <h4 className="font-semibold text-white border-b border-white/[0.08] pb-2">
                  Identity &amp; Account
                </h4>
                <div className="space-y-2 text-slate-300">
                  <p>
                    <span className="text-slate-500 block">IGN / Name</span>
                    <strong className="text-white text-sm">{inspectedPlayer.ign}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500 block">Booyah ID</span>
                    <strong className="font-mono text-[#00D4FF]">{inspectedPlayer.booyahId}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500 block">Free Fire UID (Player UID)</span>
                    <strong className="font-mono text-emerald-400">{inspectedPlayer.ffUid}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500 block">Email Address</span>
                    <span className="font-mono">{inspectedPlayer.email}</span>
                  </p>
                  <p>
                    <span className="text-slate-500 block">Referral Code</span>
                    <strong className="font-mono">{inspectedPlayer.referralCode || '—'}</strong>
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3">
                <h4 className="font-semibold text-white border-b border-white/[0.08] pb-2">
                  Multi-Game Isolation &amp; Status
                </h4>
                <div className="space-y-2 text-slate-300">
                  <p>
                    <span className="text-slate-500 block">Primary Game Profile</span>
                    <strong className="text-white">Free Fire MAX (UID: {inspectedPlayer.ffUid})</strong>
                  </p>
                  <p>
                    <span className="text-slate-500 block">Secondary Game Profiles</span>
                    <span className="text-slate-400">PUBG Mobile / BGMI / CODM (Isolated data profiles)</span>
                  </p>
                  <p>
                    <span className="text-slate-500 block">Verification Status</span>
                    <span className="text-emerald-400 font-semibold">Verified Player</span>
                  </p>
                  <p>
                    <span className="text-slate-500 block">Account Status</span>
                    <span className={inspectedPlayer.status === 'active' ? 'text-emerald-400' : 'text-red-400'}>
                      {inspectedPlayer.status.toUpperCase()}
                    </span>
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3">
                <h4 className="font-semibold text-white border-b border-white/[0.08] pb-2">
                  Performance Statistics
                </h4>
                <div className="grid grid-cols-2 gap-3 text-slate-300 font-mono">
                  <div className="rounded bg-[#06070B] p-2.5">
                    <span className="text-[10px] text-slate-500 block">Matches Played</span>
                    <span className="text-base font-bold text-white tabular-nums">
                      {inspectedPlayer.stats.matchesPlayed}
                    </span>
                  </div>
                  <div className="rounded bg-[#06070B] p-2.5">
                    <span className="text-[10px] text-slate-500 block">Tournament Wins</span>
                    <span className="text-base font-bold text-emerald-400 tabular-nums">
                      {inspectedPlayer.stats.wins}
                    </span>
                  </div>
                  <div className="rounded bg-[#06070B] p-2.5">
                    <span className="text-[10px] text-slate-500 block">Total Kills</span>
                    <span className="text-base font-bold text-[#00D4FF] tabular-nums">
                      {inspectedPlayer.stats.kills}
                    </span>
                  </div>
                  <div className="rounded bg-[#06070B] p-2.5">
                    <span className="text-[10px] text-slate-500 block">Total Points</span>
                    <span className="text-base font-bold text-[#A855F7] tabular-nums">
                      {inspectedPlayer.stats.totalPoints}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: GAME ACTIVITY HISTORY (STRICT ISOLATION) */}
          {activeProfileTab === 'games' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-4">
                <p className="font-semibold text-white">Multi-Game Data Isolation Notice</p>
                <p className="text-slate-400 mt-0.5">
                  Free Fire MAX records are strictly isolated from PUBG Mobile, BGMI, and CODM profiles to ensure zero cross-game data mixing.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Free Fire MAX Registrations &amp; Tournaments ({inspectedRegs.length})
                  </span>
                </div>
                {inspectedRegs.length === 0 ? (
                  <p className="p-6 text-center text-slate-500">No tournament registrations found for this player.</p>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {inspectedRegs.map((reg) => (
                      <div key={reg.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-white">
                            {reg.teamName} <span className="font-mono text-slate-400">({reg.registrationCode || reg.id})</span>
                          </p>
                          <p className="font-mono text-xs text-[#00D4FF] mt-0.5">
                            Tournament ID: {reg.tournamentId} · Slot #{reg.slotNumber || 'Pending'} · Payment: {reg.paymentStatus}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-emerald-400">
                          {reg.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: WALLET & BONUS POINTS HISTORY */}
          {activeProfileTab === 'wallet_bonus' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#00D4FF]/30 bg-[#0D1017] p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h4 className="font-display text-lg font-bold text-white">
                    Wallet Liability &amp; Bonus Points Ledger
                  </h4>
                  <p className="text-slate-400 mt-0.5 font-mono text-[11px]">
                    Wallet ID: {inspectedWallet?.walletId} · Status: {inspectedWallet?.securityStatus}
                  </p>
                </div>
                <div className="text-right font-mono">
                  <span className="text-emerald-400 font-bold text-base block tabular-nums">
                    Available Balance: {formatINR(inspectedWallet?.availableBalance || 0)}
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    Bonus Points Balance:{' '}
                    <strong className="text-[#A855F7] tabular-nums">
                      {inspectedPlayer.pointsBalance || 0} pts
                    </strong>
                  </span>
                </div>
              </div>

              {/* Strict Bonus Points Rules Banner */}
              <div className="rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/10 p-3.5 space-y-1.5 text-xs text-purple-200">
                <p className="font-bold text-purple-100">Immutable Bonus Points Governance Rules</p>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-purple-300">
                  <li>Bonus Points do not represent real money and cannot be purchased, withdrawn, transferred, or converted into cash.</li>
                  <li>Bonus Points may only be used for eligible free-entry events and non-monetary rewards.</li>
                  <li>Every balance adjustment creates an immutable audit record. Direct manual balance overrides by admin are prohibited.</li>
                </ul>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08]">
                  <span className="font-semibold text-white">Wallet Transaction History ({inspectedTxs.length})</span>
                </div>
                {inspectedTxs.length === 0 ? (
                  <p className="p-6 text-center text-slate-500">No wallet transactions recorded.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#06070B] text-slate-400 font-mono border-b border-white/[0.08]">
                        <tr>
                          <th className="py-2.5 px-3">Date &amp; ID</th>
                          <th className="py-2.5 px-3">Type &amp; Status</th>
                          <th className="py-2.5 px-3">Match / Tournament / Desc</th>
                          <th className="py-2.5 px-3 text-right">Rewards Breakdown</th>
                          <th className="py-2.5 px-3 text-right">Credited / Delta</th>
                          <th className="py-2.5 px-3 text-right">Prev → New Bal</th>
                          <th className="py-2.5 px-3">Ref / Match ID</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {inspectedTxs.map((tx) => {
                          const prevBal = tx.previousBalance ?? tx.balanceBefore ?? 0;
                          const nextBal = tx.newBalance ?? tx.balanceAfter ?? 0;
                          const isCredit =
                            nextBal > prevBal ||
                            (nextBal === prevBal && tx.amount >= 0);
                          return (
                            <tr key={tx.id} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                                <div>{formatDateTime(tx.createdAt)}</div>
                                <div className="text-[10px] text-slate-500">{tx.id}</div>
                              </td>
                              <td className="py-2.5 px-3 font-mono">
                                <div className="font-semibold text-slate-200">{tx.type}</div>
                                <div className="text-[10px] text-emerald-400">{tx.status || 'Completed'}</div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-300 max-w-[300px] break-words">
                                {(tx.tournamentName || tx.matchName) && (
                                  <div className="text-[10px] font-semibold text-[#A855F7] mb-0.5">
                                    {tx.tournamentName || ''}
                                    {tx.tournamentName && tx.matchName ? ' · ' : ''}
                                    {tx.matchName || ''}
                                  </div>
                                )}
                                <div>{tx.description}</div>
                                <div className="text-[10px] text-slate-500">
                                  Player: {tx.playerName || inspectedPlayer.ign} · Actor: {tx.actor || 'System'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-right whitespace-nowrap tabular-nums">
                                {tx.killRewardAmount !== undefined || tx.winningRewardAmount !== undefined ? (
                                  <div className="space-y-0.5 text-[10px]">
                                    <div className="text-amber-300">
                                      Kill: {formatINR(tx.killRewardAmount || 0)}
                                    </div>
                                    <div className="text-emerald-300">
                                      Win: {formatINR(tx.winningRewardAmount || 0)}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-500">—</span>
                                )}
                              </td>
                              <td
                                className={`py-2.5 px-3 font-mono font-bold text-right tabular-nums whitespace-nowrap ${
                                  isCredit ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                {isCredit ? '+' : '-'}
                                {formatINR(Math.abs(tx.totalCreditedAmount ?? tx.amount))}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-300 text-right tabular-nums whitespace-nowrap">
                                {formatINR(prevBal)} → {formatINR(nextBal)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[10px] text-[#00D4FF] whitespace-nowrap">
                                <div>{tx.referenceId || tx.id}</div>
                                {tx.matchId && (
                                  <div className="text-slate-400">Match: {tx.matchId}</div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PAYMENT HISTORY & TRANSACTION AUDIT */}
          {activeProfileTab === 'payments' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Authorized Payment &amp; Deposit Records ({inspectedPays.length})
                  </span>
                </div>
                {inspectedPays.length === 0 ? (
                  <p className="p-6 text-center text-slate-500">No payment records found for this player.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#06070B] text-slate-400 font-mono border-b border-white/[0.08]">
                        <tr>
                          <th className="py-2.5 px-3">Transaction ID</th>
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3">Category / Type</th>
                          <th className="py-2.5 px-3">UTR / Reference</th>
                          <th className="py-2.5 px-3 text-right">Amount</th>
                          <th className="py-2.5 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {inspectedPays.map((pay) => (
                          <tr key={pay.id} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 px-3 font-mono text-[#00D4FF]">{pay.id}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-400 tabular-nums">
                              {formatDateTime(pay.createdAt)}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-white">{pay.type}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-300">
                              {pay.transactionRef || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-emerald-400 text-right tabular-nums">
                              {formatINR(pay.amount)}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`font-semibold ${
                                  pay.status === 'Verified'
                                    ? 'text-emerald-400'
                                    : pay.status === 'Pending'
                                    ? 'text-amber-300'
                                    : 'text-red-400'
                                }`}
                              >
                                {pay.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: SECURITY & ACCOUNT ACTIVITY HISTORY */}
          {activeProfileTab === 'security' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3">
                <h4 className="font-semibold text-white">Security &amp; Account Status Summary</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-slate-300">
                  <div className="rounded bg-[#06070B] p-3 space-y-1">
                    <span className="text-[10px] text-slate-500 block">Account Status</span>
                    <strong className={inspectedPlayer.status === 'active' ? 'text-emerald-400' : 'text-red-400'}>
                      {inspectedPlayer.status.toUpperCase()}
                    </strong>
                  </div>
                  <div className="rounded bg-[#06070B] p-3 space-y-1">
                    <span className="text-[10px] text-slate-500 block">Wallet Security Status</span>
                    <strong className={inspectedWallet?.securityStatus === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-300'}>
                      {inspectedWallet?.securityStatus || 'ACTIVE'}
                    </strong>
                  </div>
                  <div className="rounded bg-[#06070B] p-3 space-y-1">
                    <span className="text-[10px] text-slate-500 block">Support Tickets Filed</span>
                    <strong className="text-white">{inspectedTickets.length} ticket(s)</strong>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-2">
                <h4 className="font-semibold text-white">Support Tickets History</h4>
                {inspectedTickets.length === 0 ? (
                  <p className="text-slate-500 text-[11px]">No support tickets recorded for this player.</p>
                ) : (
                  <div className="space-y-2">
                    {inspectedTickets.map((t: SupportTicket) => (
                      <div key={t.id} className="rounded border border-white/[0.06] bg-[#06070B] p-3 text-[11px] space-y-1">
                        <div className="flex justify-between text-slate-400 font-mono">
                          <span>{t.category} · #{t.id}</span>
                          <span>{formatDateTime(t.createdAt)}</span>
                        </div>
                        <p className="font-semibold text-white">{t.subject}</p>
                        <p className="text-slate-300">{t.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: ADMIN AUDIT TRAIL */}
          {activeProfileTab === 'audit' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08]">
                  <span className="font-semibold text-white">
                    Immutable Admin Audit Log Trail ({inspectedAuditLogs.length})
                  </span>
                </div>
                {inspectedAuditLogs.length === 0 ? (
                  <p className="p-6 text-center text-slate-500">No audit logs recorded for this player.</p>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {inspectedAuditLogs.map((log) => (
                      <div key={log.id} className="p-4 space-y-1 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[#00D4FF] font-bold uppercase">
                            {log.action} · Target: {log.targetType} ({log.targetId})
                          </span>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {formatDateTime(log.createdAt)}
                          </span>
                        </div>
                        <p className="text-slate-200">{log.details}</p>
                        <p className="font-mono text-slate-500">Admin ID: {log.adminId} ({log.adminIgn})</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUSPEND / UNSUSPEND MODAL */}
      {suspendModalOpen && inspectedPlayer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!suspending) setSuspendModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-red-500/40 bg-[#0D1017] p-6 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-white">
              {inspectedPlayer.status === 'active' ? 'Suspend Player Account & Wallet' : 'Restore Player Account'}
            </h3>
            <p className="text-slate-400 leading-relaxed">
              Target Player: <strong className="text-white">{inspectedPlayer.ign}</strong> ({inspectedPlayer.booyahId}).
              {inspectedPlayer.status === 'active'
                ? ' This will block player logins, tournament registrations, and wallet operations while preserving historical records.'
                : ' This will restore normal account and wallet functionality.'}
            </p>
            <div className="space-y-1.5">
              <label className="block font-semibold text-slate-300">Mandatory Reason / Audit Note:</label>
              <textarea
                required
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Enter detailed reason for account status change..."
                className="w-full rounded border border-white/15 bg-[#06070B] p-2.5 text-white"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={suspending}
                onClick={() => setSuspendModalOpen(false)}
                className="px-4 py-2 font-semibold text-slate-300 border border-white/15 rounded hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={suspending || !suspendReason.trim()}
                onClick={() => {
                  void handleTogglePlayerSuspend(inspectedPlayer);
                  void handleToggleWalletSuspend();
                }}
                className="px-4 py-2 font-bold text-white bg-red-600 hover:bg-red-500 rounded disabled:opacity-50"
              >
                {suspending ? 'Processing...' : 'Confirm Status Change'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * SECTION 11 — NOTIFICATIONS & ANNOUNCEMENTS
 * ==========================================================================*/
interface Section11Props {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section11NotificationsAnnouncements({ data, onNotify, onError }: Section11Props) {
  // Direct Notification Dispatcher
  const [notifScope, setNotifScope] = useState<'ALL' | 'TOURNAMENT' | 'PLAYER'>('ALL');
  const [notifTourId, setNotifTourId] = useState(data.tournaments[0]?.id || '');
  const [notifPlayerId, setNotifPlayerId] = useState(data.players[0]?.id || '');
  const [notifType, setNotifType] = useState<'info' | 'room' | 'result' | 'payment' | 'warning'>(
    'info'
  );
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');

  // Official Announcement Broadcaster
  const [annCat, setAnnCat] = useState<'Tournament' | 'System' | 'Winners' | 'Rule Update'>(
    'Tournament'
  );
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annPinned, setAnnPinned] = useState(true);

  const handleDispatchNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminApiFetch<{ ok: boolean; deliveredCount: number }>(
        '/api/admin/notifications',
        {
          method: 'POST',
          body: JSON.stringify({
            targetScope: notifScope,
            targetId:
              notifScope === 'TOURNAMENT'
                ? notifTourId
                : notifScope === 'PLAYER'
                ? notifPlayerId
                : undefined,
            title: notifTitle,
            message: notifMessage,
            type: notifType,
          }),
        }
      );
      setNotifTitle('');
      setNotifMessage('');
      onNotify(`Direct notification dispatched to ${res.deliveredCount} player(s).`);
    } catch (e) {
      onError(e, 'Failed to send notification.');
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApiFetch<{ announcement: Announcement }>('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle,
          message: annMsg,
          category: annCat,
          pinned: annPinned,
        }),
      });
      setAnnTitle('');
      setAnnMsg('');
      onNotify('Official announcement published.');
    } catch (e) {
      onError(e, 'Failed to publish announcement.');
    }
  };

  const handleDeleteAnnouncement = async (annId: string) => {
    try {
      await adminApiFetch(`/api/admin/announcements/${annId}`, { method: 'DELETE' });
      onNotify('Announcement deleted.');
    } catch (e) {
      onError(e, 'Failed to delete announcement.');
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Direct Targeted Player Notifications */}
        <form
          onSubmit={handleDispatchNotification}
          className="rounded-xl border border-[#00D4FF]/30 bg-[#06070B] p-5 space-y-3"
        >
          <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <BellRing className="h-4 w-4 text-[#00D4FF]" />
            <span>Direct In-App Notification Dispatcher</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={notifScope}
              onChange={(e) => setNotifScope(e.target.value as typeof notifScope)}
              className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              <option value="ALL">All Active Players</option>
              <option value="TOURNAMENT">Confirmed Squads in Tournament</option>
              <option value="PLAYER">Single Specific Player</option>
            </select>
            <select
              value={notifType}
              onChange={(e) => setNotifType(e.target.value as typeof notifType)}
              className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              <option value="info">System / Match Info</option>
              <option value="room">Room Alert</option>
              <option value="result">Result Alert</option>
              <option value="payment">Payment Alert</option>
              <option value="warning">Warning / Fair-Play Notice</option>
            </select>
          </div>

          {notifScope === 'TOURNAMENT' && (
            <select
              value={notifTourId}
              onChange={(e) => setNotifTourId(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              {data.tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}

          {notifScope === 'PLAYER' && (
            <select
              value={notifPlayerId}
              onChange={(e) => setNotifPlayerId(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              {data.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.ign} ({p.booyahId})
                </option>
              ))}
            </select>
          )}

          <input
            type="text"
            required
            value={notifTitle}
            onChange={(e) => setNotifTitle(e.target.value)}
            placeholder="Notification Title"
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          />
          <textarea
            required
            rows={3}
            value={notifMessage}
            onChange={(e) => setNotifMessage(e.target.value)}
            placeholder="Direct alert message shown inside player dashboards..."
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          />
          <button
            type="submit"
            className="w-full py-2 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded"
          >
            Send Direct Notification
          </button>
        </form>

        {/* Official Website Announcement Broadcaster */}
        <form
          onSubmit={handlePublishAnnouncement}
          className="rounded-xl border border-[#A855F7]/30 bg-[#06070B] p-5 space-y-3"
        >
          <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#A855F7]" />
            <span>Official Arena Announcement Broadcaster</span>
          </h4>
          <select
            value={annCat}
            onChange={(e) => setAnnCat(e.target.value as typeof annCat)}
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          >
            <option value="Tournament">Tournament Update</option>
            <option value="Winners">Winners Crowned</option>
            <option value="Rule Update">Rule Update</option>
            <option value="System">System / Maintenance Notice</option>
          </select>
          <input
            type="text"
            required
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            placeholder="Announcement headline"
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          />
          <textarea
            required
            rows={3}
            value={annMsg}
            onChange={(e) => setAnnMsg(e.target.value)}
            placeholder="Message broadcast across home feed & player notification centers..."
            className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
          />
          <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={annPinned}
              onChange={(e) => setAnnPinned(e.target.checked)}
              className="accent-[#A855F7]"
            />
            <span>Pin announcement at top of public bulletin</span>
          </label>
          <button
            type="submit"
            className="w-full py-2 font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] rounded"
          >
            Publish Official Announcement
          </button>
        </form>
      </div>

      {/* Recent Announcements Feed */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
        <h4 className="font-semibold text-white">
          Published Announcements ({data.announcements.length})
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-64 overflow-y-auto">
          {data.announcements.map((a) => (
            <div key={a.id} className="rounded border border-white/[0.06] bg-[#0D1017] p-3 relative group">
              <div className="flex justify-between items-start gap-2 text-[11px] text-slate-400">
                <span className="font-semibold text-[#00D4FF]">{a.category}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums">{formatDateTime(a.createdAt)}</span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAnnouncement(a.id)}
                    className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete Announcement"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="font-bold text-white mt-1 pr-6">{a.title}</p>
              <p className="text-slate-400 mt-0.5">{a.message}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SECTION 12 — REPORTS & ANALYTICS
 * ==========================================================================*/
interface Section12Props {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section12ReportsAnalytics({ data, onNotify, onError }: Section12Props) {
  const downloadCsvEndpoint = async (endpoint: string, filename: string, label: string) => {
    try {
      const csv = await adminApiFetch<string>(endpoint);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`${label} exported.`);
    } catch (e) {
      onError(e, `Failed to export ${label}.`);
    }
  };

  const confirmedSquadsCount =
    data.stats.confirmedSquads ?? data.stats.verifiedRegistrations;
  const availableSlotsCount = data.stats.availableSlots ?? 0;
  const totalRegsCount = data.stats.totalRegistrations ?? data.registrations.length;
  const sponsorCount = data.stats.totalSponsorMatches ?? (data.sponsorMatches?.length || 0);
  const liveSponsorCount =
    data.stats.liveSponsorMatches ??
    (data.sponsorMatches?.filter((m) => m.isLive).length || 0);

  const kpis = [
    { label: 'Total Players', val: String(data.stats.totalPlayers), tone: 'text-white' },
    { label: 'Suspended Players', val: String(data.stats.suspendedPlayers), tone: 'text-red-400' },
    { label: 'Total Tournaments', val: String(data.stats.totalTournaments), tone: 'text-[#00D4FF]' },
    { label: 'Total Registrations', val: String(totalRegsCount), tone: 'text-slate-100' },
    { label: 'Confirmed Squads', val: String(confirmedSquadsCount), tone: 'text-emerald-400' },
    { label: 'Available Slots', val: String(availableSlotsCount), tone: 'text-[#00D4FF]' },
    { label: 'Pending Payments', val: String(data.stats.pendingPayments), tone: 'text-amber-300' },
    { label: 'Verified Revenue', val: formatINR(data.stats.verifiedRevenue), tone: 'text-emerald-400' },
    { label: 'Live Matches', val: String(data.stats.liveMatches), tone: 'text-[#A855F7]' },
    { label: 'Completed Matches', val: String(data.stats.completedMatches), tone: 'text-slate-200' },
    {
      label: 'Sponsor Matches (Live)',
      val: `${sponsorCount} (${liveSponsorCount})`,
      tone: liveSponsorCount > 0 ? 'text-red-400' : 'text-slate-200',
    },
    { label: 'Open Disputes / Tickets', val: `${data.stats.openDisputes} / ${data.stats.openTickets}`, tone: 'text-amber-300' },
  ];

  const trends = data.registrationTrends || [];

  const gatewayTotals = data.payments.reduce<Record<string, { count: number; total: number }>>(
    (acc, p) => {
      if (!acc[p.gatewayMethod]) acc[p.gatewayMethod] = { count: 0, total: 0 };
      acc[p.gatewayMethod].count += 1;
      if (p.status === 'Verified') acc[p.gatewayMethod].total += p.amount;
      return acc;
    },
    {}
  );

  return (
    <div className="space-y-5 text-xs">
      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4">
            <p className="text-slate-400 truncate">{k.label}</p>
            <p className={`mt-1 font-display text-2xl font-bold font-mono tabular-nums ${k.tone}`}>
              {k.val}
            </p>
          </div>
        ))}
      </div>

      {/* Registration Trends by Tournament */}
      {trends.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
          <h4 className="font-semibold text-white">Registration Fill Trends by Tournament</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {trends.map((tr) => (
              <div
                key={tr.tournamentId}
                className="rounded-lg border border-white/[0.06] bg-[#0D1017] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white truncate">{tr.title}</span>
                  <span className="font-mono text-[11px] text-[#00D4FF] tabular-nums shrink-0">
                    {tr.confirmedSquads}/{tr.maxSlots} ({tr.fillPercent}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded bg-[#06070B] overflow-hidden">
                  <div
                    className="h-full bg-[#00D4FF] transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, tr.fillPercent))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>{tr.pendingSquads} pending verification/payment</span>
                  <span>{tr.availableSlots} slots open</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tournament Reports CSV Table */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-white flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#00D4FF]" />
            <span>Tournament Reports</span>
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void downloadCsvEndpoint(
                  '/api/admin/players/export',
                  'booyah-arena-players.csv',
                  'Players CSV'
                )
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-white/15 rounded text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Players CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadCsvEndpoint(
                  '/api/admin/payments/export',
                  'booyah-arena-payments.csv',
                  'Payments CSV'
                )
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 font-bold text-[#06070B] bg-[#00D4FF] rounded whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Payments CSV</span>
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400">
                <th className="py-2.5 px-4">Tournament</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Confirmed / Slots</th>
                <th className="py-2.5 px-4">Prize Pool</th>
                <th className="py-2.5 px-4 text-right">CSV Reports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {data.tournaments.map((t) => {
                const confirmed = data.registrations.filter(
                  (r) => r.tournamentId === t.id && r.status === 'Confirmed'
                ).length;
                return (
                  <tr key={t.id}>
                    <td className="py-2.5 px-4 font-semibold text-white">{t.title}</td>
                    <td className="py-2.5 px-4 text-slate-300">{t.status}</td>
                    <td className="py-2.5 px-4 font-mono text-[#00D4FF] tabular-nums">
                      {confirmed}/{t.maxSlots}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-400 tabular-nums">
                      {formatINR(t.prizePool)}
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          void downloadCsvEndpoint(
                            `/api/admin/tournaments/${t.id}/registrations/export`,
                            `${t.id}-squads.csv`,
                            'Squads CSV'
                          )
                        }
                        className="px-2.5 py-1 border border-white/15 rounded text-slate-200 hover:border-[#00D4FF]"
                      >
                        Squads CSV
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadCsvEndpoint(
                            `/api/admin/tournaments/${t.id}/export`,
                            `${t.id}-leaderboard.csv`,
                            'Leaderboard CSV'
                          )
                        }
                        className="px-2.5 py-1 border border-[#A855F7]/40 rounded text-[#E9D5FF] hover:bg-[#A855F7]/15"
                      >
                        Standings CSV
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Gateway Analytics */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-2">
        <h4 className="font-semibold text-white">Payment Reports by Gateway</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Object.entries(gatewayTotals).map(([method, info]) => (
            <div key={method} className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="font-semibold text-white">{method}</p>
              <p className="font-mono text-emerald-400 tabular-nums mt-0.5">
                {formatINR(info.total)} verified · {info.count} txn(s)
              </p>
            </div>
          ))}
          {Object.keys(gatewayTotals).length === 0 && (
            <p className="text-slate-500">No payment records available yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SECTION 13 — ADMIN AUDIT LOG
 * ==========================================================================*/
export function Section13AdminAuditLog({ data }: { data: AdminOverviewData }) {
  const [query, setQuery] = useState('');
  const filtered = data.auditLogs.filter((log) => {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      log.adminIgn.toLowerCase().includes(q) ||
      log.action.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      (log.oldValue || '').toLowerCase().includes(q) ||
      (log.newValue || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold text-white flex items-center gap-2">
          <History className="h-4 w-4 text-[#00D4FF]" />
          <span>Immutable Admin Audit Trail ({filtered.length})</span>
        </span>
        <div className="relative w-full sm:w-72">
          <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter action, admin, old/new value..."
            className="w-full rounded border border-white/15 bg-[#06070B] pl-8 pr-3 py-1.5 text-white"
          />
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
        <div className="overflow-x-auto max-h-[460px]">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Admin</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Old Value</th>
                <th className="py-3 px-4">New Value</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-[#A855F7]">{log.adminIgn}</td>
                  <td className="py-2.5 px-4 font-mono text-[#00D4FF]">{log.action}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-400 max-w-[180px] truncate">
                    {log.oldValue || '—'}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-emerald-300 max-w-[180px] truncate">
                    {log.newValue || '—'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-300">{log.details}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No matching audit records.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * SECTION 14 — OTHER ACCESS & ADDITIONAL CONTROLS
 * ==========================================================================*/
interface Section14Props {
  data: AdminOverviewData;
  currentAdmin: AdminAccountInfo;
  onJumpToSection: (id: AdminSectionId) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function Section14OtherControls({
  data,
  currentAdmin,
  onJumpToSection,
  onNotify,
  onError,
}: Section14Props) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [ticketStatuses, setTicketStatuses] = useState<
    Record<string, 'Open' | 'In Progress' | 'Resolved' | 'Closed'>
  >({});
  const [ticketPriorities, setTicketPriorities] = useState<
    Record<string, 'low' | 'normal' | 'high' | 'urgent'>
  >({});
  const [ticketAssignees, setTicketAssignees] = useState<Record<string, string>>({});
  const [extName, setExtName] = useState('');
  const [extDesc, setExtDesc] = useState('');
  const [extensions, setExtensions] = useState<AdminExtensionFlag[]>(
    data.settings?.customExtensions || []
  );

  useEffect(() => {
    setExtensions(data.settings?.customExtensions || []);
  }, [data.settings?.customExtensions]);

  const handleResolveDispute = async (id: string, status: 'Resolved' | 'Dismissed') => {
    try {
      await adminApiFetch(`/api/admin/disputes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNote: notes[id] || `Marked ${status} by Admin`,
        }),
      });
      onNotify(`Dispute ${status}.`);
    } catch (e) {
      onError(e, 'Failed to update dispute.');
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    defaultStatus: 'Open' | 'In Progress' | 'Resolved' | 'Closed',
    defaultPriority: 'low' | 'normal' | 'high' | 'urgent',
    defaultAssignee: string
  ) => {
    const nextStatus = ticketStatuses[ticketId] || defaultStatus;
    const nextPriority = ticketPriorities[ticketId] || defaultPriority;
    const nextAssignee =
      ticketAssignees[ticketId] !== undefined ? ticketAssignees[ticketId] : defaultAssignee;
    try {
      await adminApiFetch(`/api/admin/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          priority: nextPriority,
          assignedAdmin: nextAssignee.trim() || null,
          adminReply: notes[ticketId]?.trim() || undefined,
        }),
      });
      onNotify(`Support ticket updated (${nextStatus} · ${nextPriority}).`);
    } catch (e) {
      onError(e, 'Failed to update ticket.');
    }
  };

  const saveExtensions = async (next: AdminExtensionFlag[]) => {
    if (!data.settings) return;
    try {
      const securityFields = {
        sessionTimeoutMinutes: data.settings?.sessionTimeoutMinutes ?? 30,
        reauthWindowMinutes: data.settings?.reauthWindowMinutes ?? 10,
        requireVerifiedEmail: data.settings?.requireVerifiedEmail ?? true,
        maintenanceMode: data.settings?.maintenanceMode ?? false,
        autoCloseFullTournaments: data.settings?.autoCloseFullTournaments ?? true,
      };
      await adminApiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          ...securityFields,
          customExtensions: next,
        }),
      });
      setExtensions(next);
      onNotify('Custom admin extension modules updated.');
    } catch (e) {
      onError(e, 'Failed to save extension modules.');
    }
  };

  const handleAddExtension = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extName.trim()) return;
    const next: AdminExtensionFlag[] = [
      ...extensions,
      {
        key: `ext_${Date.now()}`,
        label: extName.trim(),
        notes: extDesc.trim() || 'Custom Admin Extension Hook',
        enabled: true,
      },
    ];
    setExtName('');
    setExtDesc('');
    await saveExtensions(next);
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Disputes & Fair-Play Reports */}
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
          <h4 className="font-semibold text-white">
            Disputes & Fair-Play Reports ({data.disputes.length})
          </h4>
          {data.disputes.length === 0 ? (
            <p className="text-slate-500">No disputes filed.</p>
          ) : (
            <div className="space-y-3 max-h-72 overflow-y-auto">
              {data.disputes.map((d) => (
                <div
                  key={d.id}
                  className="rounded border border-white/[0.06] bg-[#0D1017] p-3.5 space-y-2"
                >
                  <div className="flex justify-between">
                    <span className="font-bold text-amber-300">{d.type}</span>
                    <span className="text-slate-400">{d.status}</span>
                  </div>
                  <p className="text-slate-300">
                    Filed by <span className="font-semibold text-white">{d.reportedByIgn}</span>
                    {d.reportedPlayerIgn ? ` vs ${d.reportedPlayerIgn}` : ''}: {d.reason}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={notes[d.id] || ''}
                      onChange={(e) => setNotes((p) => ({ ...p, [d.id]: e.target.value }))}
                      placeholder="Resolution note..."
                      className="flex-1 rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleResolveDispute(d.id, 'Resolved')}
                      className="px-2.5 py-1 font-bold text-[#06070B] bg-emerald-400 rounded"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveDispute(d.id, 'Dismissed')}
                      className="px-2.5 py-1 text-slate-300 border border-white/15 rounded"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Support Tickets */}
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
          <h4 className="font-semibold text-white">
            Support Tickets ({data.tickets.length})
          </h4>
          {data.tickets.length === 0 ? (
            <p className="text-slate-500">No open support tickets.</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {data.tickets.map((t) => {
                const curPriority = ticketPriorities[t.id] || t.priority || 'normal';
                const curStatus = ticketStatuses[t.id] || t.status;
                const curAssignee =
                  ticketAssignees[t.id] !== undefined
                    ? ticketAssignees[t.id]
                    : t.assignedAdmin || currentAdmin.email;
                return (
                  <div
                    key={t.id}
                    className="rounded border border-white/[0.06] bg-[#0D1017] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white">
                          {t.subject} ({t.userIgn})
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                            (t.priority || 'normal') === 'urgent'
                              ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                              : (t.priority || 'normal') === 'high'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'bg-white/5 text-slate-300 border border-white/10'
                          }`}
                        >
                          {t.priority || 'normal'}
                        </span>
                      </div>
                      <span className="text-[#00D4FF] font-semibold">{t.status}</span>
                    </div>
                    <p className="text-slate-400">{t.message}</p>
                    {(t.assignedAdmin || t.resolvedAt) && (
                      <p className="text-[11px] font-mono text-slate-500">
                        {t.assignedAdmin ? `Assigned: ${t.assignedAdmin}` : ''}
                        {t.assignedAdmin && t.resolvedAt ? ' · ' : ''}
                        {t.resolvedAt ? `Resolved: ${formatDateTime(t.resolvedAt)}` : ''}
                      </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={curStatus}
                        onChange={(e) =>
                          setTicketStatuses((p) => ({
                            ...p,
                            [t.id]: e.target.value as 'Open' | 'In Progress' | 'Resolved' | 'Closed',
                          }))
                        }
                        aria-label={`Status for ticket ${t.subject}`}
                        className="rounded border border-white/15 bg-[#06070B] px-2 py-1 text-white"
                      >
                        <option value="Open">Open</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Closed">Closed</option>
                      </select>
                      <select
                        value={curPriority}
                        onChange={(e) =>
                          setTicketPriorities((p) => ({
                            ...p,
                            [t.id]: e.target.value as 'low' | 'normal' | 'high' | 'urgent',
                          }))
                        }
                        aria-label={`Priority for ticket ${t.subject}`}
                        className="rounded border border-white/15 bg-[#06070B] px-2 py-1 text-white"
                      >
                        <option value="low">low</option>
                        <option value="normal">normal</option>
                        <option value="high">high</option>
                        <option value="urgent">urgent</option>
                      </select>
                      <input
                        type="text"
                        value={curAssignee}
                        onChange={(e) =>
                          setTicketAssignees((p) => ({ ...p, [t.id]: e.target.value }))
                        }
                        placeholder="Assigned Admin..."
                        className="rounded border border-white/15 bg-[#06070B] px-2 py-1 font-mono text-white"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={notes[t.id] || ''}
                        onChange={(e) => setNotes((p) => ({ ...p, [t.id]: e.target.value }))}
                        placeholder="Admin reply..."
                        className="flex-1 rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateTicket(
                            t.id,
                            t.status,
                            t.priority || 'normal',
                            t.assignedAdmin || ''
                          )
                        }
                        className="px-2.5 py-1 font-bold text-[#06070B] bg-[#00D4FF] rounded whitespace-nowrap"
                      >
                        Update Ticket
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Registered Squad Teams Directory */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
        <h4 className="font-semibold text-white">
          Registered Squads & Teams ({data.teams.length})
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-60 overflow-y-auto">
          {data.teams.map((tm) => (
            <div key={tm.id} className="rounded border border-white/[0.06] bg-[#0D1017] p-3">
              <p className="font-bold text-white">
                [{tm.tag}] {tm.name} <span className="text-[#A855F7]">· {tm.mode}</span>
              </p>
              <p className="text-slate-400 mt-1">
                {tm.members.map((m) => `${m.ign} (${m.ffUid})`).join(' · ')}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Sub-Admin Access Matrix + Custom Future Admin Extension Modules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-white">Sub-Admin Section Matrix (01–15)</h4>
            {currentAdmin.isOwner && (
              <button
                type="button"
                onClick={() => onJumpToSection('02')}
                className="text-[#00D4FF] hover:underline"
              >
                Edit in Section 02
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {ADMIN_SECTIONS.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded border border-white/[0.05] bg-[#0D1017] px-2.5 py-1.5"
              >
                <span className="text-slate-300 truncate">
                  <span className="font-mono text-[#A855F7] mr-1">{s.id}</span>
                  {s.title}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
          <h4 className="font-semibold text-white flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#A855F7]" />
            <span>Custom / Future Admin Modules</span>
          </h4>
          {currentAdmin.isOwner && (
            <form onSubmit={handleAddExtension} className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={extName}
                onChange={(e) => setExtName(e.target.value)}
                placeholder="Module Name (e.g. Sponsor Banners)"
                className="flex-1 min-w-[140px] rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
              />
              <input
                type="text"
                value={extDesc}
                onChange={(e) => setExtDesc(e.target.value)}
                placeholder="Module purpose..."
                className="flex-1 min-w-[140px] rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 font-bold text-[#06070B] bg-[#00D4FF] rounded"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>
          )}
          <div className="space-y-2">
            {extensions.length === 0 ? (
              <p className="text-slate-500">No custom extension modules registered yet.</p>
            ) : (
              extensions.map((ext) => (
                <div
                  key={ext.key}
                  className="flex items-center justify-between rounded border border-white/[0.06] bg-[#0D1017] px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-white">{ext.label}</p>
                    <p className="text-slate-400 text-[11px]">{ext.notes}</p>
                  </div>
                  {currentAdmin.isOwner && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void saveExtensions(
                            extensions.map((x) =>
                              x.key === ext.key ? { ...x, enabled: !x.enabled } : x
                            )
                          )
                        }
                        className={`px-2 py-0.5 rounded border text-[11px] ${
                          ext.enabled
                            ? 'border-emerald-500/35 text-emerald-300'
                            : 'border-white/15 text-slate-400'
                        }`}
                      >
                        {ext.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void saveExtensions(extensions.filter((x) => x.key !== ext.key))
                        }
                        className="p-1 text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
