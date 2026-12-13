import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  Check,
  Copy,
  ExternalLink,
  History,
  Landmark,
  ListFilter,
  PlusCircle,
  Radar,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { adminApiFetch, formatDateTime, formatINR } from '../../lib/api';
import type {
  AdminAccountInfo,
  AdminFundingCategory,
  AdminFundingRecord,
  FinancialDispute,
  MatchWinningAllocation,
  PlayerIdentity,
  User,
  WalletAccount,
  WalletFraudAlert,
  WalletIdentityHistoryEntry,
  WalletSecurityStatus,
  WalletTransaction,
  WithdrawalRequest,
} from '../../types';
import type { AdminOverviewData } from './adminTypes';

type FilterTab =
  | 'pending'
  | 'approved'
  | 'paid'
  | 'rejected'
  | 'under_review'
  | 'suspended_wallets'
  | 'payment_disputes'
  | 'history';

interface WalletSearchResult {
  user: User;
  identity: PlayerIdentity;
  wallet: WalletAccount;
  reconciliation: {
    availableBalance: number;
    expectedAvailableBalance: number;
    discrepancyAmount?: number;
    discrepancy?: number;
    healthy: boolean;
    totalAdminFunded: number;
    totalWinningCredited: number;
    totalRefundsCredited: number;
    totalEntryFeesDebited: number;
    totalWithdrawalsPaid: number;
    unwithdrawnWinningRemaining: number;
  };
  totalAdminFundingCount: number;
  fundingCountByCurrentAdmin: number;
}

interface Props {
  data: AdminOverviewData;
  currentAdmin: AdminAccountInfo;
  onJumpToMatch: (tournamentId: string, matchId: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function SectionWalletWithdrawalManagement({
  data,
  currentAdmin,
  onJumpToMatch,
  onNotify,
  onError,
}: Props) {
  const [activeSection, setActiveSection] = useState<'player_wallet' | 'withdrawals_disputes'>('player_wallet');
  const [walletActionTab, setWalletActionTab] = useState<'fund' | 'security' | 'correction'>('fund');
  const [txSearchQuery, setTxSearchQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<
    'ALL' | 'ADMIN' | 'WINNINGS' | 'ENTRY_FEE' | 'WITHDRAWALS_REFUNDS'
  >('ALL');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<WalletSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');

  // Admin Funding Form
  const [fundAmount, setFundAmount] = useState('500');
  const [fundCategory, setFundCategory] = useState<AdminFundingCategory>('Manual Deposit');
  const [fundReason, setFundReason] = useState('');
  const [fundRef, setFundRef] = useState('');
  const [fundingBusy, setFundingBusy] = useState(false);

  // Security Hold / Status Form
  const [secStatus, setSecStatus] = useState<WalletSecurityStatus>('HOLD');
  const [secHoldAmount, setSecHoldAmount] = useState('');
  const [secReason, setSecReason] = useState('');
  const [secBusy, setSecBusy] = useState(false);

  // Owner Correction Form
  const [corrType, setCorrType] = useState<'PAYMENT_CORRECTION' | 'OWNER_ADJUSTMENT' | 'REVERSAL'>('OWNER_ADJUSTMENT');
  const [corrDelta, setCorrDelta] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [corrBusy, setCorrBusy] = useState(false);

  // Queue Filter & Inspector
  const [activeTab, setActiveTab] = useState<FilterTab>('pending');
  const [selectedWdId, setSelectedWdId] = useState<string | null>(null);
  const [payoutRef, setPayoutRef] = useState<Record<string, string>>({});
  const [payoutProofNote, setPayoutProofNote] = useState<Record<string, string>>({});
  const [adminWdNote, setAdminWdNote] = useState<Record<string, string>>({});
  const [wdBusyId, setWdBusyId] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState<string | null>(null);

  // Disputes & AI Fraud Scan
  const [disputeNote, setDisputeNote] = useState<Record<string, string>>({});
  const [fraudScanning, setFraudScanning] = useState(false);

  // Player Identity & Wallet History + Clear History Modal
  const [historyEntries, setHistoryEntries] = useState<WalletIdentityHistoryEntry[]>(() =>
    Array.isArray(data.walletIdentityHistory) ? data.walletIdentityHistory : []
  );
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [clearHistoryModalOpen, setClearHistoryModalOpen] = useState(false);
  const [clearHistoryScope, setClearHistoryScope] = useState<'all' | 'selected'>('all');
  const [clearingHistory, setClearingHistory] = useState(false);

  const loadIdentityWalletHistory = async () => {
    try {
      const res = await adminApiFetch<{ history?: WalletIdentityHistoryEntry[] }>('/api/admin/wallets/history');
      setHistoryEntries(Array.isArray(res?.history) ? res.history : []);
    } catch {
      // ignore background history sync errors so search & wallet operations never fail
    }
  };

  const runSearch = async (qOverride?: string) => {
    setSearching(true);
    try {
      const q = (qOverride ?? searchQuery).trim();
      const res = await adminApiFetch<{ results: WalletSearchResult[] }>(
        `/api/admin/wallets/search?q=${encodeURIComponent(q)}`
      );
      setSearchResults(Array.isArray(res.results) ? res.results : []);
      if (!selectedPlayerId && Array.isArray(res.results) && res.results.length > 0) {
        setSelectedPlayerId(res.results[0].user.id);
      }
      if (q.length > 0) {
        await loadIdentityWalletHistory();
      }
    } catch (e) {
      onError(e, 'Failed to search player wallets.');
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    void runSearch('');
    void loadIdentityWalletHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.wallets?.length, data.walletTransactions?.length]);

  useEffect(() => {
    if (!clearHistoryModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !clearingHistory) {
        setClearHistoryModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearHistoryModalOpen, clearingHistory]);

  const selectedPlayer = useMemo(
    () =>
      searchResults.find((r) => r.user.id === selectedPlayerId) ||
      searchResults[0] ||
      null,
    [searchResults, selectedPlayerId]
  );

  const withdrawals = useMemo(() => data.withdrawalRequests || [], [data.withdrawalRequests]);
  const filteredWithdrawals = useMemo(() => {
    return withdrawals.filter((w) => {
      if (activeTab === 'pending') return w.status === 'Pending';
      if (activeTab === 'under_review') return w.status === 'Under Review';
      if (activeTab === 'approved') return w.status === 'Approved';
      if (activeTab === 'paid') return w.status === 'Paid';
      if (activeTab === 'rejected') return w.status === 'Rejected';
      return true;
    });
  }, [withdrawals, activeTab]);

  const activeWithdrawal = useMemo(() => {
    return (
      withdrawals.find((w) => w.id === selectedWdId) ||
      filteredWithdrawals[0] ||
      null
    );
  }, [withdrawals, filteredWithdrawals, selectedWdId]);

  const suspendedWallets = useMemo(
    () => (data.wallets || []).filter((w) => w.securityStatus !== 'ACTIVE'),
    [data.wallets]
  );

  const financialDisputes = useMemo(() => data.financialDisputes || [], [data.financialDisputes]);
  const fraudAlerts = useMemo(() => data.walletFraudAlerts || [], [data.walletFraudAlerts]);
  const unpaidReport = data.unpaidWinningReport;
  const recon = data.financialReconciliation;

  const selectedPlayerTransactions = useMemo(() => {
    if (!selectedPlayer) return [];
    const uid = selectedPlayer.user.id;
    const wid = selectedPlayer.wallet.walletId;
    const allForPlayer = (data.walletTransactions || [])
      .filter((t) => t.userId === uid || (wid && t.walletId === wid))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    return allForPlayer.filter((t) => {
      if (txTypeFilter === 'ADMIN') {
        if (
          ![
            'ADMIN_CREDIT',
            'OWNER_ADJUSTMENT',
            'PAYMENT_CORRECTION',
            'REVERSAL',
            'SECURITY_HOLD',
            'SECURITY_RELEASE',
            'admin_adjustment',
          ].includes(t.type)
        ) {
          return false;
        }
      } else if (txTypeFilter === 'WINNINGS') {
        if (
          !['MATCH_WINNING_CREDIT', 'KILL_REWARD', 'MATCH_KILL_REWARD', 'prize_credit'].includes(t.type)
        ) {
          return false;
        }
      } else if (txTypeFilter === 'ENTRY_FEE') {
        if (!['ENTRY_FEE_DEBIT', 'entry_fee'].includes(t.type)) return false;
      } else if (txTypeFilter === 'WITHDRAWALS_REFUNDS') {
        if (
          ![
            'WITHDRAWAL_RESERVATION',
            'WITHDRAWAL_PAID',
            'WITHDRAWAL_REFUND',
            'ENTRY_FEE_REFUND',
            'withdrawal',
            'refund',
            'topup',
          ].includes(t.type)
        ) {
          return false;
        }
      }

      if (!txSearchQuery.trim()) return true;
      const q = txSearchQuery.trim().toLowerCase();
      return (
        (t.id || '').toLowerCase().includes(q) ||
        (t.type || '').toLowerCase().includes(q) ||
        (t.referenceId || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.actor || '').toLowerCase().includes(q)
      );
    });
  }, [data.walletTransactions, selectedPlayer, txSearchQuery, txTypeFilter]);

  const selectedPlayerWithdrawals = useMemo(() => {
    if (!selectedPlayer) return [];
    const uid = selectedPlayer.user.id;
    return withdrawals
      .filter((w) => w.userId === uid)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [withdrawals, selectedPlayer]);

  const copyUidAndSearch = async (booyahId: string, userId: string) => {
    try {
      await navigator.clipboard.writeText(booyahId);
      setCopiedUid(booyahId);
      setTimeout(() => setCopiedUid(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
    setActiveSection('player_wallet');
    setSearchQuery(booyahId);
    setSelectedPlayerId(userId);
    await runSearch(booyahId);
  };

  const copyUpiToClipboard = async (value: string, key: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedUpi(key);
      setTimeout(() => setCopiedUpi(null), 1800);
      onNotify(`Copied ${value} to clipboard.`);
    } catch {
      onNotify(`Destination: ${value}`);
    }
  };

  const handleFundWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayer || fundingBusy) return;
    setFundingBusy(true);
    try {
      const res = await adminApiFetch<{
        fundingRecord: AdminFundingRecord;
        totalFundingCountForPlayer: number;
        fundingCountByThisAdmin: number;
      }>(`/api/admin/wallets/${selectedPlayer.user.id}/fund`, {
        method: 'POST',
        headers: {
          'Idempotency-Key': `fund_${selectedPlayer.user.id}_${Date.now()}`,
        },
        body: JSON.stringify({
          amount: Number(fundAmount),
          category: fundCategory,
          reason: fundReason.trim(),
          referenceId: fundRef.trim() || undefined,
        }),
      });
      setFundReason('');
      setFundRef('');
      onNotify(
        `Credited ${formatINR(res.fundingRecord.amount)} to ${res.fundingRecord.playerIgn} (${res.fundingRecord.booyahId}). Admin Count: ${res.fundingCountByThisAdmin}x by you (${res.totalFundingCountForPlayer}x total).`
      );
      await runSearch();
    } catch (e) {
      onError(e, 'Could not fund player wallet.');
    } finally {
      setFundingBusy(false);
    }
  };

  const handleSecurityUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayer || secBusy) return;
    setSecBusy(true);
    try {
      await adminApiFetch(`/api/admin/wallets/${selectedPlayer.user.id}/security-status`, {
        method: 'POST',
        body: JSON.stringify({
          status: secStatus,
          reason: secReason.trim(),
          holdAmount: secStatus === 'HOLD' && secHoldAmount.trim() ? Number(secHoldAmount) : undefined,
        }),
      });
      setSecReason('');
      setSecHoldAmount('');
      onNotify(`Updated ${selectedPlayer.user.booyahId} wallet security -> ${secStatus}.`);
      await runSearch();
      await loadIdentityWalletHistory();
    } catch (e) {
      onError(e, 'Security status update failed.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleConfirmClearHistory = async () => {
    if (clearingHistory) return;
    setClearingHistory(true);
    try {
      const targetUserId =
        clearHistoryScope === 'selected' && selectedPlayer ? selectedPlayer.user.id : undefined;
      const res = await adminApiFetch<{
        cleared: boolean;
        clearedCount: number;
        scope: 'all' | 'player';
        history?: WalletIdentityHistoryEntry[];
      }>('/api/admin/wallets/clear-history', {
        method: 'POST',
        body: JSON.stringify(targetUserId ? { userId: targetUserId } : {}),
      });
      setHistoryEntries(Array.isArray(res.history) ? res.history : []);
      setClearHistoryModalOpen(false);
      onNotify(
        `Cleared ${res.clearedCount} Player Identity & Wallet history record(s). All player names, BOOYAH UIDs, Wallet IDs, balances, ACTIVE statuses & financial ledgers remain unchanged.`
      );
      await runSearch(searchQuery);
    } catch (e) {
      onError(e, 'Could not clear Player Identity & Wallet history.');
    } finally {
      setClearingHistory(false);
    }
  };

  const handleOwnerCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayer || corrBusy) return;
    setCorrBusy(true);
    try {
      await adminApiFetch(`/api/admin/wallets/${selectedPlayer.user.id}/correct`, {
        method: 'POST',
        body: JSON.stringify({
          type: corrType,
          amountDelta: Number(corrDelta),
          reason: corrReason.trim(),
          referenceId: `CORR-${Date.now().toString(36).toUpperCase()}`,
        }),
      });
      setCorrDelta('');
      setCorrReason('');
      onNotify(`Owner audited correction (${corrType}) posted for ${selectedPlayer.user.booyahId}.`);
      await runSearch();
    } catch (e) {
      onError(e, 'Owner correction failed.');
    } finally {
      setCorrBusy(false);
    }
  };

  const handleProcessWithdrawal = async (
    wd: WithdrawalRequest,
    nextStatus: 'Under Review' | 'Approved' | 'Payout Processing' | 'Paid' | 'Rejected'
  ) => {
    if (wdBusyId) return;
    setWdBusyId(wd.id);
    try {
      await adminApiFetch(`/api/admin/withdrawals/${wd.id}/process`, {
        method: 'POST',
        body: JSON.stringify({
          decision: nextStatus,
          transactionRef: payoutRef[wd.id]?.trim() || undefined,
          payoutProofNote: payoutProofNote[wd.id]?.trim() || undefined,
          adminNote: adminWdNote[wd.id]?.trim() || undefined,
        }),
      });
      onNotify(`Withdrawal ${wd.withdrawalCode || wd.id} updated -> ${nextStatus}.`);
      await runSearch();
    } catch (e) {
      onError(e, 'Withdrawal update failed.');
    } finally {
      setWdBusyId(null);
    }
  };

  const handleResolveDispute = async (
    d: FinancialDispute,
    status: 'Under Review' | 'Resolved' | 'Rejected'
  ) => {
    try {
      await adminApiFetch(`/api/admin/financial-disputes/${d.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          resolutionNote: disputeNote[d.id]?.trim() || `Marked ${status}`,
        }),
      });
      onNotify(`Financial dispute ${d.id} marked ${status}.`);
    } catch (e) {
      onError(e, 'Could not resolve financial dispute.');
    }
  };

  const handleRunFraudScan = async () => {
    if (fraudScanning) return;
    setFraudScanning(true);
    try {
      const res = await adminApiFetch<{
        playersScanned: number;
        withdrawalsScanned: number;
        newAlertsCount: number;
        openAlertsCount: number;
      }>('/api/admin/finance/fraud-scan', { method: 'POST', body: JSON.stringify({}) });
      onNotify(
        `Read-only AI Fraud Scan complete: ${res.playersScanned} wallets & ${res.withdrawalsScanned} withdrawals checked (${res.newAlertsCount} new alert(s), ${res.openAlertsCount} open).`
      );
    } catch (e) {
      onError(e, 'AI Fraud Scan failed.');
    } finally {
      setFraudScanning(false);
    }
  };

  const handleUpdateAlert = async (alertId: string, status: 'Acknowledged' | 'Resolved' | 'Dismissed') => {
    try {
      await adminApiFetch(`/api/admin/finance/fraud-alerts/${alertId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify(`Alert ${alertId} marked ${status}.`);
    } catch (e) {
      onError(e, 'Failed to update alert.');
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Financial Ecosystem Health Strip */}
      {recon && (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div>
            <p className="text-[11px] text-slate-400">Wallet Liability</p>
            <p className="font-mono text-base font-bold text-white tabular-nums">
              {formatINR(recon.totalPlayerWalletLiability)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Admin Funded</p>
            <p className="font-mono text-base font-bold text-[#00D4FF] tabular-nums">
              {formatINR(recon.totalAdminFundingAmount ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Match Winnings</p>
            <p className="font-mono text-base font-bold text-emerald-400 tabular-nums">
              {formatINR(recon.totalMatchWinningCredited ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Pending Withdrawals</p>
            <p className="font-mono text-base font-bold text-[#A855F7] tabular-nums">
              {recon.pendingWithdrawalsCount} ({formatINR(recon.pendingWithdrawalsAmount)})
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Unwithdrawn Winnings</p>
            <p className="font-mono text-base font-bold text-amber-300 tabular-nums">
              {formatINR(recon.totalUnwithdrawnWinningLiability ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Ledger Discrepancy</p>
            <p
              className={`font-mono text-base font-bold tabular-nums ${
                recon.reconciliationHealthy ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {recon.reconciliationHealthy ? '₹0 (Healthy)' : formatINR(recon.walletDiscrepancyAmount)}
            </p>
          </div>
        </div>
      )}

      {/* Dedicated Section Switcher inside Wallet Management */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('player_wallet')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'player_wallet'
                ? 'bg-[#00D4FF]/15 border border-[#00D4FF] text-[#00D4FF]'
                : 'bg-[#0D1017] border border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Player Wallet ({searchResults.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('withdrawals_disputes')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'withdrawals_disputes'
                ? 'bg-[#A855F7]/15 border border-[#A855F7] text-[#A855F7]'
                : 'bg-[#0D1017] border border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>
              Withdrawals, Disputes &amp; Fraud (
              {withdrawals.filter((w) => w.status === 'Pending' || w.status === 'Under Review').length} pending)
            </span>
          </button>
        </div>

        <span className="font-mono text-[11px] text-slate-400 px-2">
          {activeSection === 'player_wallet'
            ? 'Dedicated Player Balance & Transaction Ledger'
            : 'Withdrawal Queue, Unpaid Winnings & Fraud Scan'}
        </span>
      </div>

      {/* ========================================================================
       * DEDICATED PLAYER WALLET SECTION
       * ======================================================================*/}
      {activeSection === 'player_wallet' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Directory: Player Search & Inspection History */}
            <div className="lg:col-span-4 rounded-xl border border-[#00D4FF]/30 bg-[#06070B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-[#00D4FF]" />
                  <span>Player Wallet Directory</span>
                </h4>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowHistoryPanel((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                      showHistoryPanel
                        ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                        : 'border-white/15 bg-[#0D1017] text-slate-300 hover:text-white'
                    }`}
                  >
                    <History className="h-3 w-3" />
                    <span>History ({historyEntries.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClearHistoryScope('all');
                      setClearHistoryModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border border-red-500/35 bg-red-500/10 text-red-300 hover:bg-red-500/20 hover:border-red-400 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void runSearch();
                    }}
                    placeholder="BYH-..., WAL-..., IGN, FF UID..."
                    className="w-full rounded border border-white/15 bg-[#0D1017] pl-8 pr-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={searching}
                  onClick={() => void runSearch()}
                  className="px-3.5 py-2 rounded font-bold bg-[#00D4FF] text-[#06070B] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {searching ? '...' : 'Search'}
                </button>
              </div>

              {showHistoryPanel && (
                <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                      <History className="h-3.5 w-3.5 text-[#00D4FF]" />
                      <span>Identity &amp; Wallet Logs ({historyEntries.length})</span>
                    </p>
                    <span className="text-[10px] font-mono text-slate-400">
                      Session logs only
                    </span>
                  </div>
                  {historyEntries.length === 0 ? (
                    <p className="text-[11px] text-slate-500 py-2 text-center">
                      No old Player Identity &amp; Wallet history records.
                    </p>
                  ) : (
                    <div className="max-h-[150px] overflow-y-auto divide-y divide-white/[0.05]">
                      {historyEntries.slice(0, 30).map((entry) => (
                        <div key={entry.id} className="py-1.5 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[#00D4FF] uppercase text-[10px] font-bold">
                              {entry.actionType.replace('_', ' ')}
                              {entry.booyahId ? ` · ${entry.booyahId}` : ''}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                              {formatDateTime(entry.createdAt)}
                            </span>
                          </div>
                          <p className="text-slate-300 break-words">{entry.summary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="max-h-[380px] overflow-y-auto space-y-1.5 pr-0.5">
                {searchResults.length === 0 ? (
                  <p className="p-4 text-slate-500 text-center border border-white/[0.08] rounded-lg bg-[#0D1017]">
                    No matching player wallets found.
                  </p>
                ) : (
                  searchResults.map((item) => {
                    const isSelected = selectedPlayer?.user.id === item.user.id;
                    return (
                      <button
                        key={item.user.id}
                        type="button"
                        onClick={() => setSelectedPlayerId(item.user.id)}
                        className={`w-full text-left rounded-lg border p-3 transition-colors ${
                          isSelected
                            ? 'border-[#00D4FF]/60 bg-[#00D4FF]/[0.08]'
                            : 'border-white/[0.06] bg-[#0D1017] hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white truncate">
                            {item.user.ign} ·{' '}
                            <span className="font-mono text-[#00D4FF]">{item.user.booyahId}</span>
                          </span>
                          <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                            {formatINR(item.wallet.availableBalance)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1 font-mono">
                          <span className="truncate">{item.wallet.walletId} · {item.wallet.securityStatus}</span>
                          <span className="tabular-nums shrink-0">
                            {item.totalAdminFundingCount}x funded
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Workspace: Balance Breakdown, Actions & Individual Transaction History */}
            <div className="lg:col-span-8 space-y-4">
              {!selectedPlayer ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-8 text-center text-slate-400">
                  Select a player from the directory to manage their balance and view their transaction history.
                </div>
              ) : (
                <>
                  {/* Individual Player Balance Card */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-xl font-bold text-white">
                            {selectedPlayer.user.ign}
                          </h4>
                          <span className="font-mono text-xs font-bold text-[#00D4FF]">
                            {selectedPlayer.user.booyahId}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span
                            className={`font-mono text-[11px] font-bold ${
                              selectedPlayer.wallet.securityStatus === 'ACTIVE'
                                ? 'text-emerald-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {selectedPlayer.wallet.securityStatus}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-400 mt-0.5 break-all">
                          Wallet: {selectedPlayer.wallet.walletId} · FF UID: {selectedPlayer.user.ffUid || '—'} · Email: {selectedPlayer.user.email}
                        </p>
                      </div>

                      <div className="text-right font-mono shrink-0">
                        <span className="text-[11px] text-slate-400 block">Admin Funding Count</span>
                        <span className="text-white font-bold tabular-nums">
                          {selectedPlayer.fundingCountByCurrentAdmin}x by you · {selectedPlayer.totalAdminFundingCount}x total
                        </span>
                      </div>
                    </div>

                    {/* 5 Balance Metrics */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3">
                        <p className="text-[10px] text-slate-400">Available</p>
                        <p className="mt-1 font-mono text-base font-bold text-emerald-400 tabular-nums">
                          {formatINR(selectedPlayer.wallet.availableBalance)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3">
                        <p className="text-[10px] text-slate-400">Reserved Entry</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#00D4FF] tabular-nums">
                          {formatINR(selectedPlayer.wallet.reservedEntryBalance ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3">
                        <p className="text-[10px] text-slate-400">Pending Withdrawal</p>
                        <p className="mt-1 font-mono text-base font-bold text-[#A855F7] tabular-nums">
                          {formatINR(selectedPlayer.wallet.pendingWithdrawalBalance ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3">
                        <p className="text-[10px] text-slate-400">Security Hold</p>
                        <p className="mt-1 font-mono text-base font-bold text-amber-300 tabular-nums">
                          {formatINR(selectedPlayer.wallet.securityHoldAmount ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3 col-span-2 sm:col-span-1">
                        <p className="text-[10px] text-slate-400">Ledger Check</p>
                        <p
                          className={`mt-1 font-mono text-xs font-bold tabular-nums ${
                            selectedPlayer.reconciliation?.healthy !== false
                              ? 'text-emerald-400'
                              : 'text-red-400'
                          }`}
                        >
                          {selectedPlayer.reconciliation?.healthy !== false
                            ? 'Matched (₹0 diff)'
                            : `Diff ${formatINR(
                                selectedPlayer.reconciliation.discrepancyAmount ??
                                  selectedPlayer.reconciliation.discrepancy ??
                                  0
                              )}`}
                        </p>
                      </div>
                    </div>

                    {/* Compact Action Switcher: Fund | Security Hold | Owner Correction */}
                    <div className="pt-2 border-t border-white/[0.08] space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setWalletActionTab('fund')}
                          className={`px-3 py-1.5 rounded font-semibold border transition-colors whitespace-nowrap ${
                            walletActionTab === 'fund'
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                              : 'border-white/10 bg-[#0D1017] text-slate-400 hover:text-white'
                          }`}
                        >
                          Fund Wallet
                        </button>
                        <button
                          type="button"
                          onClick={() => setWalletActionTab('security')}
                          className={`px-3 py-1.5 rounded font-semibold border transition-colors whitespace-nowrap ${
                            walletActionTab === 'security'
                              ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                              : 'border-white/10 bg-[#0D1017] text-slate-400 hover:text-white'
                          }`}
                        >
                          Security Hold / Status
                        </button>
                        {currentAdmin.isOwner && (
                          <button
                            type="button"
                            onClick={() => setWalletActionTab('correction')}
                            className={`px-3 py-1.5 rounded font-semibold border transition-colors whitespace-nowrap ${
                              walletActionTab === 'correction'
                                ? 'border-[#A855F7]/60 bg-[#A855F7]/15 text-[#A855F7]'
                                : 'border-white/10 bg-[#0D1017] text-slate-400 hover:text-white'
                            }`}
                          >
                            Owner Ledger Correction
                          </button>
                        )}
                      </div>

                      {walletActionTab === 'fund' && (
                        <form onSubmit={handleFundWallet} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <input
                            type="number"
                            min={1}
                            max={100000}
                            required
                            value={fundAmount}
                            onChange={(e) => setFundAmount(e.target.value)}
                            placeholder="Amount (₹)"
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                          />
                          <select
                            value={fundCategory}
                            onChange={(e) => setFundCategory(e.target.value as AdminFundingCategory)}
                            className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-2 text-white"
                          >
                            <option value="Manual Deposit">Manual Deposit</option>
                            <option value="Promotional Bonus">Promotional Bonus</option>
                            <option value="Tournament Compensation">Tournament Compensation</option>
                            <option value="Correction Credit">Correction Credit</option>
                            <option value="Other">Other</option>
                          </select>
                          <input
                            type="text"
                            value={fundRef}
                            onChange={(e) => setFundRef(e.target.value)}
                            placeholder="Ref / UTR (optional)"
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                          />
                          <button
                            type="submit"
                            disabled={fundingBusy}
                            className="inline-flex items-center justify-center gap-1.5 rounded font-bold bg-emerald-500 text-[#06070B] hover:bg-emerald-400 px-3 py-2 disabled:opacity-50 whitespace-nowrap"
                          >
                            <PlusCircle className="h-3.5 w-3.5" />
                            <span>{fundingBusy ? 'Crediting...' : 'Credit Balance'}</span>
                          </button>
                          <input
                            type="text"
                            required
                            minLength={4}
                            value={fundReason}
                            onChange={(e) => setFundReason(e.target.value)}
                            placeholder="Mandatory Admin funding reason / audit note..."
                            className="sm:col-span-4 rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                          />
                        </form>
                      )}

                      {walletActionTab === 'security' && (
                        <form onSubmit={handleSecurityUpdate} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <select
                            value={secStatus}
                            onChange={(e) => setSecStatus(e.target.value as WalletSecurityStatus)}
                            className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-2 text-white"
                          >
                            <option value="ACTIVE">ACTIVE (Release Hold)</option>
                            <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                            <option value="HOLD">HOLD (Freeze Balance)</option>
                            <option value="SUSPENDED">SUSPENDED</option>
                          </select>
                          <input
                            type="number"
                            min={1}
                            disabled={secStatus !== 'HOLD'}
                            value={secHoldAmount}
                            onChange={(e) => setSecHoldAmount(e.target.value)}
                            placeholder={secStatus === 'HOLD' ? 'Hold ₹ (optional)' : 'Hold ₹ N/A'}
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white disabled:opacity-45"
                          />
                          <input
                            type="text"
                            required
                            minLength={4}
                            value={secReason}
                            onChange={(e) => setSecReason(e.target.value)}
                            placeholder="Security action reason..."
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                          />
                          <button
                            type="submit"
                            disabled={secBusy}
                            className="rounded font-bold bg-amber-500 text-[#06070B] hover:bg-amber-400 px-3 py-2 disabled:opacity-50 whitespace-nowrap"
                          >
                            {secBusy ? 'Applying...' : 'Apply Status'}
                          </button>
                        </form>
                      )}

                      {walletActionTab === 'correction' && currentAdmin.isOwner && (
                        <form onSubmit={handleOwnerCorrection} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <select
                            value={corrType}
                            onChange={(e) => setCorrType(e.target.value as typeof corrType)}
                            className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-2 text-white"
                          >
                            <option value="OWNER_ADJUSTMENT">OWNER_ADJUSTMENT</option>
                            <option value="PAYMENT_CORRECTION">PAYMENT_CORRECTION</option>
                            <option value="REVERSAL">REVERSAL</option>
                          </select>
                          <input
                            type="number"
                            step="1"
                            required
                            value={corrDelta}
                            onChange={(e) => setCorrDelta(e.target.value)}
                            placeholder="Delta (+/- ₹)"
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
                          />
                          <input
                            type="text"
                            required
                            minLength={5}
                            value={corrReason}
                            onChange={(e) => setCorrReason(e.target.value)}
                            placeholder="Owner correction audit note..."
                            className="rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
                          />
                          <button
                            type="submit"
                            disabled={corrBusy}
                            className="rounded font-bold bg-[#A855F7] text-white hover:bg-[#9333EA] px-3 py-2 disabled:opacity-50 whitespace-nowrap"
                          >
                            {corrBusy ? 'Posting...' : 'Post Correction'}
                          </button>
                        </form>
                      )}
                    </div>
                  </div>

                  {/* Selected Player Withdrawal Payout Details (UPI / Bank) */}
                  {selectedPlayerWithdrawals.length > 0 && (
                    <div className="rounded-xl border border-[#A855F7]/35 bg-[#06070B] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
                          <Landmark className="h-4 w-4 text-[#A855F7]" />
                          <span>
                            Player Withdrawal Payout Details ({selectedPlayerWithdrawals.length})
                          </span>
                        </h4>
                        <span className="font-mono text-[11px] text-slate-400">
                          Copy UPI ID or Bank Account to send payout
                        </span>
                      </div>
                      <div className="space-y-2.5 max-h-[260px] overflow-y-auto">
                        {selectedPlayerWithdrawals.map((wd) => {
                          const isBank = wd.method === 'Bank' && Boolean(wd.bankDetails);
                          const bankSummary =
                            isBank && wd.bankDetails
                              ? `Holder: ${wd.bankDetails.accountHolderName} | Bank: ${wd.bankDetails.bankName} | A/C: ${wd.bankDetails.accountNumber} | IFSC: ${wd.bankDetails.ifscCode}`
                              : '';
                          return (
                            <div
                              key={wd.id}
                              className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] text-[#00D4FF] font-bold">
                                    {wd.withdrawalCode || wd.id}
                                  </span>
                                  <span className="font-mono font-bold text-emerald-400">
                                    {formatINR(wd.amount)}
                                  </span>
                                  <span className="text-[11px] font-semibold text-amber-300">
                                    {wd.stage || wd.status}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedWdId(wd.id);
                                    setActiveTab('pending');
                                    setActiveSection('withdrawals_disputes');
                                  }}
                                  className="px-2.5 py-1 rounded border border-[#A855F7]/45 bg-[#A855F7]/10 text-[#A855F7] hover:bg-[#A855F7]/20 text-[11px] font-semibold"
                                >
                                  Open in Queue
                                </button>
                              </div>
                              {isBank && wd.bankDetails ? (
                                <div className="rounded border border-[#00D4FF]/25 bg-[#06070B] p-2.5 font-mono text-[11px] space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-200">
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
                                        void copyUpiToClipboard(
                                          wd.bankDetails?.accountNumber || '',
                                          `pw_ac_${wd.id}`
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 text-[10px] font-semibold"
                                    >
                                      {copiedUpi === `pw_ac_${wd.id}` ? (
                                        <Check className="h-3 w-3 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                      <span>{copiedUpi === `pw_ac_${wd.id}` ? 'Copied' : 'Copy A/C'}</span>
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
                                        void copyUpiToClipboard(
                                          wd.bankDetails?.ifscCode || '',
                                          `pw_ifsc_${wd.id}`
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-[10px] font-semibold"
                                    >
                                      {copiedUpi === `pw_ifsc_${wd.id}` ? (
                                        <Check className="h-3 w-3 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                      <span>{copiedUpi === `pw_ifsc_${wd.id}` ? 'Copied' : 'Copy IFSC'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void copyUpiToClipboard(bankSummary, `pw_all_${wd.id}`)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-white/20 bg-white/5 text-slate-200 hover:border-[#00D4FF] text-[10px] font-semibold"
                                    >
                                      <Copy className="h-3 w-3" />
                                      <span>{copiedUpi === `pw_all_${wd.id}` ? 'Copied All' : 'Copy All'}</span>
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#00D4FF]/25 bg-[#06070B] px-3 py-2">
                                  <span className="font-mono text-xs text-slate-300 break-all">
                                    UPI ID:{' '}
                                    <strong className="text-[#00D4FF] select-all">
                                      {wd.upiId || wd.maskedDestination}
                                    </strong>
                                  </span>
                                  {wd.upiId && (
                                    <button
                                      type="button"
                                      onClick={() => void copyUpiToClipboard(wd.upiId, `pw_upi_${wd.id}`)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00D4FF]/45 bg-[#00D4FF]/15 text-[#00D4FF] hover:bg-[#00D4FF]/25 text-[11px] font-semibold whitespace-nowrap"
                                    >
                                      {copiedUpi === `pw_upi_${wd.id}` ? (
                                        <Check className="h-3 w-3 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                      <span>{copiedUpi === `pw_upi_${wd.id}` ? 'UPI Copied' : 'Copy UPI'}</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Individual Player Transaction History Table */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#06070B] overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5 bg-[#0A0C12]">
                      <div className="flex items-center gap-2">
                        <ArrowLeftRight className="h-4 w-4 text-[#00D4FF]" />
                        <h4 className="font-display text-base font-bold text-white">
                          Player Transaction History ({selectedPlayerTransactions.length})
                        </h4>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                          <ListFilter className="h-3 w-3 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <select
                            value={txTypeFilter}
                            onChange={(e) =>
                              setTxTypeFilter(e.target.value as typeof txTypeFilter)
                            }
                            aria-label="Filter transaction category"
                            className="rounded border border-white/15 bg-[#0D1017] pl-7 pr-2.5 py-1 text-[11px] text-white"
                          >
                            <option value="ALL">All Types</option>
                            <option value="ADMIN">Admin Adjustments</option>
                            <option value="WINNINGS">Winnings &amp; Rewards</option>
                            <option value="ENTRY_FEE">Entry Fees</option>
                            <option value="WITHDRAWALS_REFUNDS">Withdrawals &amp; Refunds</option>
                          </select>
                        </div>
                        <div className="relative">
                          <Search className="h-3 w-3 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={txSearchQuery}
                            onChange={(e) => setTxSearchQuery(e.target.value)}
                            placeholder="Filter ref / description..."
                            className="rounded border border-white/15 bg-[#0D1017] pl-7 pr-2.5 py-1 text-[11px] text-white w-44"
                          />
                        </div>
                      </div>
                    </div>

                    {selectedPlayerTransactions.length === 0 ? (
                      <p className="p-6 text-center text-slate-500">
                        No wallet transactions recorded for this player matching the selected filters.
                      </p>
                    ) : (
                      <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-[#0D1017] text-slate-400 font-mono sticky top-0 border-b border-white/[0.08]">
                            <tr>
                              <th className="py-2 px-3 font-semibold">Time</th>
                              <th className="py-2 px-3 font-semibold">Type</th>
                              <th className="py-2 px-3 font-semibold">Reference</th>
                              <th className="py-2 px-3 font-semibold">Description</th>
                              <th className="py-2 px-3 font-semibold text-right">Amount</th>
                              <th className="py-2 px-3 font-semibold text-right">Balance</th>
                              <th className="py-2 px-3 font-semibold">Actor</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.05]">
                            {selectedPlayerTransactions.map((tx) => {
                              const isCredit =
                                tx.balanceAfter > tx.balanceBefore ||
                                (tx.balanceAfter === tx.balanceBefore && tx.amount >= 0);
                              return (
                                <tr key={tx.id} className="hover:bg-white/[0.02]">
                                  <td className="py-2 px-3 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                                    {formatDateTime(tx.createdAt)}
                                  </td>
                                  <td className="py-2 px-3 font-mono font-semibold text-slate-200 whitespace-nowrap">
                                    {tx.type}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[#00D4FF] whitespace-nowrap">
                                    {tx.referenceId || tx.id}
                                  </td>
                                  <td className="py-2 px-3 text-slate-300 max-w-[260px] break-words">
                                    {tx.description}
                                  </td>
                                  <td
                                    className={`py-2 px-3 font-mono font-bold text-right whitespace-nowrap tabular-nums ${
                                      isCredit ? 'text-emerald-400' : 'text-red-400'
                                    }`}
                                  >
                                    {isCredit ? '+' : '-'}
                                    {formatINR(Math.abs(tx.amount))}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-slate-300 text-right whitespace-nowrap tabular-nums">
                                    {formatINR(tx.balanceBefore)} → {formatINR(tx.balanceAfter)}
                                  </td>
                                  <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                                    {tx.actor || 'System'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {activeSection === 'withdrawals_disputes' && (
        <>
          {/* WITHDRAWAL QUEUE + 8 REQUIRED FILTER TABS + AUDIT INSPECTOR */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Landmark className="h-4 w-4 text-[#A855F7]" />
            <span>Admin Payment &amp; Withdrawal Management Console</span>
          </h4>
          <button
            type="button"
            disabled={fraudScanning}
            onClick={() => void handleRunFraudScan()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] disabled:opacity-50"
          >
            <Radar className="h-3.5 w-3.5" />
            <span>{fraudScanning ? 'Scanning...' : 'Run Read-Only AI Fraud Scan'}</span>
          </button>
        </div>

        {/* 8 Required Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'pending', label: `Pending (${withdrawals.filter((w) => w.status === 'Pending').length})` },
            { id: 'under_review', label: `Under Review (${withdrawals.filter((w) => w.status === 'Under Review').length})` },
            { id: 'approved', label: `Approved (${withdrawals.filter((w) => w.status === 'Approved').length})` },
            { id: 'paid', label: `Paid (${withdrawals.filter((w) => w.status === 'Paid').length})` },
            { id: 'rejected', label: `Rejected (${withdrawals.filter((w) => w.status === 'Rejected').length})` },
            { id: 'suspended_wallets', label: `Suspended Wallets (${suspendedWallets.length})` },
            { id: 'payment_disputes', label: `Payment Disputes (${financialDisputes.length})` },
            { id: 'history', label: `Withdrawal History (${withdrawals.length})` },
          ].map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setActiveTab(tabItem.id as FilterTab)}
              className={`px-3 py-1.5 rounded text-xs font-semibold border transition-colors ${
                activeTab === tabItem.id
                  ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                  : 'border-white/10 bg-[#0D1017] text-slate-400 hover:text-white'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        {activeTab === 'suspended_wallets' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {suspendedWallets.length === 0 ? (
              <p className="text-slate-500">All player wallets are currently ACTIVE.</p>
            ) : (
              suspendedWallets.map((w) => (
                <div key={w.walletId} className="rounded-lg border border-red-500/35 bg-[#0D1017] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      {w.booyahId} · {w.walletId}
                    </span>
                    <span className="font-mono text-red-400 font-bold">{w.securityStatus}</span>
                  </div>
                  <p className="text-slate-300">
                    Available: {formatINR(w.availableBalance)} · Hold: {formatINR(w.securityHoldAmount)}
                  </p>
                  <p className="text-slate-400">{w.securityReason || 'Under administrative hold'}</p>
                  <button
                    type="button"
                    onClick={() => void copyUidAndSearch(w.booyahId, w.userId)}
                    className="px-2.5 py-1 rounded border border-[#00D4FF]/40 text-[#00D4FF] font-semibold"
                  >
                    Inspect Wallet
                  </button>
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'payment_disputes' ? (
          <div className="space-y-3">
            {financialDisputes.length === 0 ? (
              <p className="text-slate-500">No financial disputes raised by players.</p>
            ) : (
              financialDisputes.map((d) => (
                <div key={d.id} className="rounded-lg border border-amber-500/30 bg-[#0D1017] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      {d.category} · {d.playerIgn} ({d.booyahId}) · Ref: {d.referenceId}
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      {d.status} {d.amount > 0 ? `· ${formatINR(d.amount)}` : ''}
                    </span>
                  </div>
                  <p className="text-slate-300">{d.reason}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={disputeNote[d.id] || ''}
                      onChange={(e) => setDisputeNote((p) => ({ ...p, [d.id]: e.target.value }))}
                      placeholder="Resolution audit note..."
                      className="flex-1 min-w-[200px] rounded border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleResolveDispute(d, 'Under Review')}
                      className="px-3 py-1.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 font-semibold"
                    >
                      Under Review
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveDispute(d, 'Resolved')}
                      className="px-3 py-1.5 rounded bg-emerald-500 text-[#06070B] font-bold"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveDispute(d, 'Rejected')}
                      className="px-3 py-1.5 rounded bg-red-500/20 border border-red-500/40 text-red-200 font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Queue List */}
            <div className="lg:col-span-5 space-y-2 max-h-[520px] overflow-y-auto">
              {filteredWithdrawals.length === 0 ? (
                <p className="p-4 text-slate-500 border border-white/[0.08] rounded-lg bg-[#0D1017]">
                  No withdrawal requests in this queue.
                </p>
              ) : (
                filteredWithdrawals.map((wd) => {
                  const isSel = activeWithdrawal?.id === wd.id;
                  const isBankMethod = wd.method === 'Bank' && Boolean(wd.bankDetails);
                  const fullDestination = isBankMethod
                    ? `${wd.bankDetails?.accountHolderName || ''} · ${wd.bankDetails?.bankName || 'Bank'} · A/C ${wd.bankDetails?.accountNumber || ''} · IFSC ${wd.bankDetails?.ifscCode || ''}`
                    : wd.upiId || wd.maskedDestination || '';
                  const copyTargetValue = isBankMethod
                    ? wd.bankDetails?.accountNumber || ''
                    : wd.upiId || '';
                  return (
                    <div
                      key={wd.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedWdId(wd.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedWdId(wd.id);
                        }
                      }}
                      className={`w-full text-left rounded-lg border p-3.5 space-y-1.5 transition-colors cursor-pointer ${
                        isSel
                          ? 'border-[#00D4FF] bg-[#00D4FF]/10'
                          : 'border-white/[0.08] bg-[#0D1017] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">
                          {wd.userIgn} · <span className="font-mono text-[#00D4FF]">{wd.booyahId || wd.userId}</span>
                        </span>
                        <span className="font-mono font-extrabold text-emerald-400">
                          {formatINR(wd.amount)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                        <span className="break-all">
                          {wd.method || 'UPI'}: <span className="text-[#00D4FF] font-semibold">{fullDestination}</span>
                        </span>
                        <div className="flex items-center gap-2">
                          {copyTargetValue && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void copyUpiToClipboard(copyTargetValue, `list_${wd.id}`);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 text-[10px] font-semibold whitespace-nowrap"
                            >
                              {copiedUpi === `list_${wd.id}` ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{copiedUpi === `list_${wd.id}` ? 'Copied' : isBankMethod ? 'Copy A/C' : 'Copy UPI'}</span>
                            </button>
                          )}
                          <span className="text-amber-300 font-semibold">{wd.stage || wd.status}</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Deep Withdrawal Audit Inspector Panel */}
            <div className="lg:col-span-7">
              {!activeWithdrawal ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#0D1017] p-6 text-center text-slate-500">
                  Select any withdrawal request to inspect connected match winnings, Admin funding count, ledger health, and payout proof.
                </div>
              ) : (
                (() => {
                  const wdPlayerWallet = (data.wallets || []).find((w) => w.userId === activeWithdrawal.userId);
                  const wdPlayerFundings = (data.adminFundings || []).filter((f) => f.userId === activeWithdrawal.userId);
                  const wdPlayerWinnings: MatchWinningAllocation[] = (data.matchWinningAllocations || []).filter(
                    (a) => a.userId === activeWithdrawal.userId
                  );
                  const wdPlayerTxs: WalletTransaction[] = (data.walletTransactions || []).filter(
                    (t) => t.userId === activeWithdrawal.userId
                  );
                  const currentAdminFundingCount = wdPlayerFundings.filter(
                    (f) => f.adminId === currentAdmin.id
                  ).length;
                  const activeIsBank =
                    activeWithdrawal.method === 'Bank' && Boolean(activeWithdrawal.bankDetails);
                  const activeFullUpi = activeWithdrawal.upiId || '';
                  const activeBankSummary =
                    activeIsBank && activeWithdrawal.bankDetails
                      ? `Holder: ${activeWithdrawal.bankDetails.accountHolderName} | Bank: ${activeWithdrawal.bankDetails.bankName} | A/C: ${activeWithdrawal.bankDetails.accountNumber} | IFSC: ${activeWithdrawal.bankDetails.ifscCode}`
                      : '';

                  return (
                    <div className="rounded-xl border border-[#A855F7]/35 bg-[#0D1017] p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                        <div className="space-y-1.5 min-w-0">
                          <p className="font-mono text-[11px] text-[#00D4FF]">
                            {activeWithdrawal.withdrawalCode || activeWithdrawal.id} · Stage: {activeWithdrawal.stage || activeWithdrawal.status}
                          </p>
                          <h5 className="font-display text-xl font-bold text-white">
                            {activeWithdrawal.userIgn} · {formatINR(activeWithdrawal.amount)}
                          </h5>
                          {activeIsBank && activeWithdrawal.bankDetails ? (
                            <div className="rounded-lg border border-[#00D4FF]/30 bg-[#06070B] p-3 text-[11px] font-mono space-y-2">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-200">
                                <span>
                                  Holder:{' '}
                                  <strong className="text-white select-all">
                                    {activeWithdrawal.bankDetails.accountHolderName}
                                  </strong>
                                </span>
                                <span>
                                  Bank:{' '}
                                  <strong className="text-white select-all">
                                    {activeWithdrawal.bankDetails.bankName}
                                  </strong>
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-slate-300">
                                  A/C:{' '}
                                  <span className="text-[#00D4FF] font-bold select-all">
                                    {activeWithdrawal.bankDetails.accountNumber}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyUpiToClipboard(
                                      activeWithdrawal.bankDetails?.accountNumber || '',
                                      `insp_ac_${activeWithdrawal.id}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 font-semibold"
                                >
                                  {copiedUpi === `insp_ac_${activeWithdrawal.id}` ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                  <span>
                                    {copiedUpi === `insp_ac_${activeWithdrawal.id}` ? 'Copied A/C' : 'Copy A/C'}
                                  </span>
                                </button>
                                <span className="text-slate-300">
                                  IFSC:{' '}
                                  <span className="text-emerald-400 font-bold select-all">
                                    {activeWithdrawal.bankDetails.ifscCode}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyUpiToClipboard(
                                      activeWithdrawal.bankDetails?.ifscCode || '',
                                      `insp_ifsc_${activeWithdrawal.id}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 font-semibold"
                                >
                                  {copiedUpi === `insp_ifsc_${activeWithdrawal.id}` ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                  <span>
                                    {copiedUpi === `insp_ifsc_${activeWithdrawal.id}` ? 'Copied IFSC' : 'Copy IFSC'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyUpiToClipboard(activeBankSummary, `insp_all_${activeWithdrawal.id}`)
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-white/20 bg-white/5 text-slate-200 hover:border-[#00D4FF] font-semibold"
                                >
                                  <Copy className="h-3 w-3" />
                                  <span>
                                    {copiedUpi === `insp_all_${activeWithdrawal.id}` ? 'Copied All' : 'Copy All'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#00D4FF]/30 bg-[#06070B] px-3 py-2">
                              <span className="font-mono text-xs text-slate-300">
                                UPI ID:{' '}
                                <span className="text-[#00D4FF] font-bold select-all">
                                  {activeFullUpi || activeWithdrawal.maskedDestination}
                                </span>
                              </span>
                              {activeFullUpi && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyUpiToClipboard(activeFullUpi, `insp_${activeWithdrawal.id}`)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00D4FF]/45 bg-[#00D4FF]/15 text-[#00D4FF] hover:bg-[#00D4FF]/25 text-[11px] font-semibold"
                                >
                                  {copiedUpi === `insp_${activeWithdrawal.id}` ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  <span>{copiedUpi === `insp_${activeWithdrawal.id}` ? 'UPI Copied!' : 'Copy UPI ID'}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void copyUidAndSearch(
                              activeWithdrawal.booyahId || activeWithdrawal.userId,
                              activeWithdrawal.userId
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#00D4FF]/40 text-[#00D4FF] font-semibold hover:bg-[#00D4FF]/10"
                        >
                          {copiedUid === (activeWithdrawal.booyahId || activeWithdrawal.userId) ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>Copy Player UID &amp; Search History</span>
                        </button>
                      </div>

                      {/* Balance Audit Summary */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Admin Funded</span>
                          <span className="font-mono font-bold text-[#00D4FF]">
                            {formatINR(wdPlayerFundings.reduce((s, f) => s + f.amount, 0))} ({currentAdminFundingCount}x you / {wdPlayerFundings.length}x total)
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Verified Match Winnings</span>
                          <span className="font-mono font-bold text-emerald-400">
                            {formatINR(wdPlayerWinnings.reduce((s, a) => s + a.awardedAmount, 0))}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Wallet Available / Pending WD</span>
                          <span className="font-mono font-bold text-white">
                            {formatINR(wdPlayerWallet?.availableBalance ?? 0)} / {formatINR(wdPlayerWallet?.pendingWithdrawalBalance ?? 0)}
                          </span>
                        </div>
                      </div>

                      {/* Connected Winning Matches */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                          <Award className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Connected Match Winning Allocations ({wdPlayerWinnings.length})</span>
                        </p>
                        {wdPlayerWinnings.length === 0 ? (
                          <p className="text-[11px] text-amber-300">
                            No verified match winning credits linked to this player (likely Admin Funding or Refund balance).
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                            {wdPlayerWinnings.map((alloc) => (
                              <div
                                key={alloc.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/[0.08] bg-[#06070B] px-3 py-2 text-[11px]"
                              >
                                <div>
                                  <span className="font-mono text-[#00D4FF] font-bold mr-1.5">{alloc.matchCode}</span>
                                  <span className="text-white font-semibold">{alloc.tournamentTitle}</span>
                                  <span className="text-slate-400 ml-2">
                                    Awarded {formatINR(alloc.awardedAmount)} · Unwithdrawn {formatINR(alloc.remainingUnwithdrawnAmount)}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onJumpToMatch(alloc.tournamentId, alloc.matchId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#A855F7]/40 text-[#A855F7] hover:bg-[#A855F7]/15 font-semibold"
                                >
                                  <span>Open Match</span>
                                  <ExternalLink className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Recent Wallet Transactions Mini-Audit */}
                      <p className="text-[11px] font-mono text-slate-400">
                        Recent Ledger Movements: {wdPlayerTxs.length} entries recorded.
                      </p>

                      {/* External Payout Proof & Action Controls */}
                      {activeWithdrawal.status !== 'Paid' && activeWithdrawal.status !== 'Rejected' && (
                        <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={payoutRef[activeWithdrawal.id] || ''}
                              onChange={(e) =>
                                setPayoutRef((p) => ({ ...p, [activeWithdrawal.id]: e.target.value }))
                              }
                              placeholder="External Bank/UPI Transaction Ref (>=4 chars for Paid)"
                              className="rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                            />
                            <input
                              type="text"
                              value={payoutProofNote[activeWithdrawal.id] || ''}
                              onChange={(e) =>
                                setPayoutProofNote((p) => ({ ...p, [activeWithdrawal.id]: e.target.value }))
                              }
                              placeholder="External Payout Proof Note / Receipt ID"
                              className="rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                            />
                          </div>
                          <input
                            type="text"
                            value={adminWdNote[activeWithdrawal.id] || ''}
                            onChange={(e) =>
                              setAdminWdNote((p) => ({ ...p, [activeWithdrawal.id]: e.target.value }))
                            }
                            placeholder="Admin review / rejection reason note..."
                            className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={Boolean(wdBusyId)}
                              onClick={() => void handleProcessWithdrawal(activeWithdrawal, 'Under Review')}
                              className="px-3 py-1.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-200 font-semibold"
                            >
                              Under Review
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(wdBusyId)}
                              onClick={() => void handleProcessWithdrawal(activeWithdrawal, 'Approved')}
                              className="px-3 py-1.5 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/15 text-[#00D4FF] font-semibold"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(wdBusyId)}
                              onClick={() => void handleProcessWithdrawal(activeWithdrawal, 'Payout Processing')}
                              className="px-3 py-1.5 rounded border border-[#A855F7]/40 bg-[#A855F7]/15 text-[#A855F7] font-semibold"
                            >
                              Payout Processing
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(wdBusyId)}
                              onClick={() => void handleProcessWithdrawal(activeWithdrawal, 'Paid')}
                              className="px-3.5 py-1.5 rounded bg-emerald-500 text-[#06070B] font-bold"
                            >
                              Confirm Paid (With Ref)
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(wdBusyId)}
                              onClick={() => void handleProcessWithdrawal(activeWithdrawal, 'Rejected')}
                              className="px-3 py-1.5 rounded bg-red-500/20 border border-red-500/40 text-red-200 font-semibold"
                            >
                              Reject &amp; Return Funds
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        )}
      </div>

      {/* MATCH-WISE UNPAID WINNING REPORT & READ-ONLY AI FRAUD ALERTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Award className="h-4 w-4 text-amber-300" />
              <span>Match-Wise Unpaid Winning Detection</span>
            </h4>
            <span className="font-mono text-[11px] text-amber-300">
              {unpaidReport?.totalMatchesWithUnpaidWinnings ?? 0} Matches · {formatINR(unpaidReport?.totalUnwithdrawnAmount ?? 0)}
            </span>
          </div>
          <div className="space-y-2 max-h-[240px] overflow-y-auto">
            {!unpaidReport || !unpaidReport.items || unpaidReport.items.length === 0 ? (
              <p className="text-slate-500">All verified match winnings have been withdrawn.</p>
            ) : (
              (unpaidReport.items || []).map((item) => (
                <div
                  key={`${item.matchId}-${item.userId}`}
                  className="rounded border border-white/[0.08] bg-[#0D1017] p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-white">
                      <span className="font-mono text-[#00D4FF] mr-1">{item.matchCode}</span>
                      {item.playerIgn} ({item.booyahId})
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {item.tournamentTitle} · Awarded {formatINR(item.awardedAmount)} · Unwithdrawn{' '}
                      <strong className="text-amber-300">{formatINR(item.remainingUnwithdrawnAmount)}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToMatch(item.tournamentId, item.matchId)}
                    className="px-2.5 py-1 rounded border border-[#00D4FF]/35 text-[#00D4FF] font-semibold"
                  >
                    Open Match
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-red-500/25 bg-[#06070B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-400" />
              <span>AI Financial Fraud &amp; Risk Alerts (Read-Only)</span>
            </h4>
            <span className="font-mono text-[11px] text-red-300">
              {fraudAlerts.filter((a) => a.status === 'Open').length} Open / {fraudAlerts.length} Total
            </span>
          </div>
          <div className="space-y-2 max-h-[240px] overflow-y-auto">
            {fraudAlerts.length === 0 ? (
              <p className="text-slate-500">No active wallet fraud alerts. Run scan above to audit patterns.</p>
            ) : (
              fraudAlerts.map((al: WalletFraudAlert) => (
                <div
                  key={al.id}
                  className="rounded border border-white/[0.08] bg-[#0D1017] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      [{al.severity.toUpperCase()}] {al.title} · {al.booyahId}
                    </span>
                    <span className="font-mono text-[11px] text-[#00D4FF]">{al.status}</span>
                  </div>
                  <p className="text-[11px] text-slate-300">{al.detail}</p>
                  {al.status === 'Open' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleUpdateAlert(al.id, 'Acknowledged')}
                        className="px-2 py-1 rounded border border-[#00D4FF]/35 text-[#00D4FF]"
                      >
                        Acknowledge
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUpdateAlert(al.id, 'Resolved')}
                        className="px-2 py-1 rounded border border-emerald-500/35 text-emerald-300"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyUidAndSearch(al.booyahId, al.userId)}
                        className="px-2 py-1 rounded border border-amber-500/35 text-amber-300"
                      >
                        Inspect Wallet
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
        </>
      )}
      {clearHistoryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-wallet-history-title"
          onClick={() => {
            if (!clearingHistory) setClearHistoryModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-amber-500/40 bg-[#0D1017] p-6 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-300 shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="clear-wallet-history-title" className="font-display text-lg font-bold text-white">
                    Clear Player Identity &amp; Wallet History?
                  </h3>
                  <p className="text-[11px] font-mono text-slate-400">
                    Admin Section · Player Identity &amp; Wallet History Cleanup
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => setClearHistoryModalOpen(false)}
                aria-label="Close confirmation popup"
                className="p-1 text-slate-400 hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2 text-amber-100">
              <p className="font-bold text-amber-200 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Warning &amp; Data Protection Guarantee</span>
              </p>
              <p className="leading-relaxed">
                This action will permanently clear old non-financial <strong>Player Identity &amp; Wallet History Records</strong> (search queries, profile inspection logs, and non-ledger activity history).
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-emerald-200">
                <li>
                  Player Names, BOOYAH UIDs, Wallet IDs, current Wallet Balances, Wallet Status (ACTIVE / Hold / Suspended), and Player Profiles will <strong>NOT</strong> be modified or deleted.
                </li>
                <li>
                  Real-money Transactions, Payouts, and the Financial Ledger are strictly protected and will <strong>NOT</strong> be deleted.
                </li>
              </ul>
            </div>

            {selectedPlayer && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-300">Select Clear Scope:</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={clearingHistory}
                    onClick={() => setClearHistoryScope('all')}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      clearHistoryScope === 'all'
                        ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-white'
                        : 'border-white/10 bg-[#06070B] text-slate-400 hover:text-white'
                    }`}
                  >
                    <p className="font-semibold">All History Records</p>
                    <p className="text-[10px] font-mono text-slate-400">
                      {historyEntries.length} total record(s)
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={clearingHistory}
                    onClick={() => setClearHistoryScope('selected')}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      clearHistoryScope === 'selected'
                        ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-white'
                        : 'border-white/10 bg-[#06070B] text-slate-400 hover:text-white'
                    }`}
                  >
                    <p className="font-semibold truncate">Only {selectedPlayer.user.ign}</p>
                    <p className="text-[10px] font-mono text-slate-400">
                      {selectedPlayer.user.booyahId} ·{' '}
                      {historyEntries.filter((h) => h.userId === selectedPlayer.user.id).length} record(s)
                    </p>
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => setClearHistoryModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-300 border border-white/15 rounded-md hover:text-white hover:border-white/30 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => void handleConfirmClearHistory()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-500 rounded-md transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{clearingHistory ? 'Clearing...' : 'Confirm Clear History'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
