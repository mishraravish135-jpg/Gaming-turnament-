import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CreditCard,
  FileWarning,
  Filter,
  Landmark,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react';
import { apiFetch, extractReadableErrorMessage, formatDateTime, formatINR } from '../../lib/api';
import type {
  FinancialDispute,
  MatchWinningAllocation,
  Payment,
  RefundRequest,
  User,
  WalletAccount,
  WalletTransaction,
  WithdrawalMethod,
  WithdrawalRequest,
} from '../../types';

export interface UserWalletReconciliationView {
  userId: string;
  availableBalance: number;
  expectedAvailableBalance: number;
  discrepancyAmount?: number;
  discrepancy?: number;
  healthy: boolean;
  reservedEntryBalance: number;
  pendingWithdrawalBalance: number;
  securityHoldAmount: number;
  totalAdminFunded: number;
  totalWinningCredited: number;
  totalRefundsCredited: number;
  totalEntryFeesDebited: number;
  totalWithdrawalsPaid: number;
  unwithdrawnWinningRemaining: number;
}

interface PlayerWalletCenterProps {
  user: User;
  walletAccount?: WalletAccount;
  walletReconciliation?: UserWalletReconciliationView;
  winningAllocations?: MatchWinningAllocation[];
  walletTransactions?: WalletTransaction[];
  refundRequests?: RefundRequest[];
  withdrawalRequests?: WithdrawalRequest[];
  financialDisputes?: FinancialDispute[];
  payments?: Payment[];
  onUserUpdated: (user: User) => void;
  onRefreshDashboard: () => Promise<void>;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

const CANONICAL_TX_FILTERS = [
  { key: 'ALL', label: 'All Ledger Entries' },
  { key: 'ADMIN_CREDIT', label: 'Admin Credits' },
  { key: 'MATCH_WINNING_CREDIT', label: 'Match Winnings' },
  { key: 'MATCH_KILL_REWARD', label: 'Kill Rewards' },
  { key: 'ENTRY_FEE_DEBIT', label: 'Entry Fees' },
  { key: 'ENTRY_FEE_REFUND', label: 'Entry Refunds' },
  { key: 'WITHDRAWAL_RESERVATION', label: 'WD Reservations' },
  { key: 'WITHDRAWAL_PAID', label: 'WD Paid' },
  { key: 'WITHDRAWAL_REFUND', label: 'WD Returned' },
  { key: 'SECURITY_HOLD', label: 'Security Holds' },
  { key: 'SECURITY_RELEASE', label: 'Hold Releases' },
  { key: 'PAYMENT_CORRECTION', label: 'Corrections' },
  { key: 'OWNER_ADJUSTMENT', label: 'Owner Adjustments' },
  { key: 'REVERSAL', label: 'Reversals' },
];

export function PlayerWalletCenter({
  user,
  walletAccount,
  walletReconciliation,
  winningAllocations = [],
  walletTransactions = [],
  refundRequests = [],
  withdrawalRequests = [],
  financialDisputes = [],
  payments = [],
  onUserUpdated,
  onRefreshDashboard,
  onFeedback,
  onError,
}: PlayerWalletCenterProps) {
  // Topup Form State
  const [topupAmount, setTopupAmount] = useState('250');
  const [topupRef, setTopupRef] = useState('');
  const [topupGateway, setTopupGateway] = useState<'UPI' | 'Bank'>('UPI');
  const [topupBusy, setTopupBusy] = useState(false);

  // Withdrawal Form State
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState<WithdrawalMethod>('UPI');
  const [withdrawUpi, setWithdrawUpi] = useState('');
  const [bankHolder, setBankHolder] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankName, setBankName] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  // Ledger Filter State
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [txSearch, setTxSearch] = useState('');

  // Dispute Form State
  const [disputeCategory, setDisputeCategory] =
    useState<FinancialDispute['category']>('Withdrawal Dispute');
  const [disputeRefId, setDisputeRefId] = useState('');
  const [disputeAmount, setDisputeAmount] = useState('100');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [hideBusy, setHideBusy] = useState(false);

  const walletId = walletAccount?.walletId || user.walletId || 'Pending Sync';
  const securityStatus = walletAccount?.securityStatus || 'ACTIVE';
  const availableBalance = walletAccount?.availableBalance ?? user.walletBalance ?? 0;
  const reservedEntryBalance = walletAccount?.reservedEntryBalance ?? 0;
  const pendingWithdrawalBalance = walletAccount?.pendingWithdrawalBalance ?? 0;
  const securityHoldAmount = walletAccount?.securityHoldAmount ?? 0;

  const isSecurityBlocked = securityStatus !== 'ACTIVE';
  const isWithdrawAllowed = !isSecurityBlocked && availableBalance > 0 && (!walletReconciliation || walletReconciliation.healthy);

  const hiddenSet = useMemo(() => new Set(user.walletHiddenIds || []), [user.walletHiddenIds]);
  const visibleWithdrawals = useMemo(
    () => withdrawalRequests.filter((w) => !hiddenSet.has(w.id)),
    [withdrawalRequests, hiddenSet]
  );
  const hiddenWithdrawalsCount = withdrawalRequests.length - visibleWithdrawals.length;
  const visiblePayments = useMemo(
    () => payments.filter((p) => !hiddenSet.has(p.id)),
    [payments, hiddenSet]
  );
  const hiddenPaymentsCount = payments.length - visiblePayments.length;

  const handleHideWalletItems = async (ids: string[], label: string) => {
    if (hideBusy || ids.length === 0) return;
    setHideBusy(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/wallet/hide-records', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      });
      if (res.user) onUserUpdated(res.user);
      onFeedback(`${label} cleared from your view (balance & permanent audit records remain intact).`);
    } catch (err) {
      onError(extractReadableErrorMessage(err, 'Could not hide wallet history items.'));
    } finally {
      setHideBusy(false);
    }
  };

  const handleRestoreWalletItems = async (ids: string[], label: string) => {
    if (hideBusy || ids.length === 0) return;
    setHideBusy(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/wallet/restore-records', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      });
      if (res.user) onUserUpdated(res.user);
      onFeedback(`${label} restored to your wallet view.`);
    } catch (err) {
      onError(extractReadableErrorMessage(err, 'Could not restore wallet history items.'));
    } finally {
      setHideBusy(false);
    }
  };

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return walletTransactions.filter((tx) => {
      if (txTypeFilter !== 'ALL') {
        if (txTypeFilter === 'MATCH_KILL_REWARD') {
          if (tx.type !== 'MATCH_KILL_REWARD' && tx.type !== 'KILL_REWARD' && !(Number(tx.killRewardAmount || 0) > 0)) {
            return false;
          }
        } else if (tx.type !== txTypeFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.referenceId.toLowerCase().includes(q) ||
        (tx.matchCode || '').toLowerCase().includes(q) ||
        (tx.matchName || '').toLowerCase().includes(q) ||
        (tx.tournamentName || '').toLowerCase().includes(q) ||
        (tx.playerName || '').toLowerCase().includes(q) ||
        tx.type.toLowerCase().includes(q)
      );
    });
  }, [walletTransactions, txTypeFilter, txSearch]);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topupBusy) return;
    setTopupBusy(true);
    try {
      await apiFetch('/api/wallet/topup', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(topupAmount),
          transactionRef: topupRef.trim(),
          gatewayMethod: topupGateway,
        }),
      });
      setTopupRef('');
      onFeedback('Payment reference submitted. Admin verification is required before wallet credit.');
      await onRefreshDashboard();
    } catch (err) {
      onError(extractReadableErrorMessage(err, 'Payment submission failed.'));
    } finally {
      setTopupBusy(false);
    }
  };

  const handleWithdrawRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (withdrawing) return;
    const amt = Number(withdrawAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onError('Please enter a valid withdrawal amount greater than ₹0.');
      return;
    }
    if (amt > availableBalance) {
      onError(`Withdrawal amount exceeds available balance (${formatINR(availableBalance)}).`);
      return;
    }
    if (withdrawMethod === 'UPI' && withdrawUpi.trim().length < 3) {
      onError('Please enter a valid UPI ID.');
      return;
    }
    if (
      withdrawMethod === 'Bank' &&
      (!bankHolder.trim() || bankAccount.trim().length < 6 || bankIfsc.trim().length < 6 || !bankName.trim())
    ) {
      onError('Please enter complete Account Holder Name, Account Number, IFSC Code, and Bank Name.');
      return;
    }
    setWithdrawing(true);
    try {
      const payload =
        withdrawMethod === 'UPI'
          ? {
              amount: amt,
              method: 'UPI',
              upiId: withdrawUpi.trim(),
            }
          : {
              amount: amt,
              method: 'Bank',
              bankDetails: {
                accountHolderName: bankHolder.trim(),
                accountNumber: bankAccount.trim(),
                ifscCode: bankIfsc.trim().toUpperCase(),
                bankName: bankName.trim(),
              },
            };

      const res = await apiFetch<{ withdrawal: WithdrawalRequest; user: User }>(
        '/api/wallet/withdraw',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      if (res.user) onUserUpdated(res.user);
      setWithdrawUpi('');
      setBankHolder('');
      setBankAccount('');
      setBankIfsc('');
      setBankName('');
      onFeedback(
        `Withdrawal ${res.withdrawal.withdrawalCode || res.withdrawal.id} for ${formatINR(
          res.withdrawal.amount
        )} submitted (${res.withdrawal.maskedDestination || res.withdrawal.upiId}). Status: Pending Admin Review.`
      );
      await onRefreshDashboard();
    } catch (err) {
      onError(extractReadableErrorMessage(err, 'Withdrawal request failed.'));
    } finally {
      setWithdrawing(false);
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disputeBusy) return;
    setDisputeBusy(true);
    try {
      await apiFetch('/api/wallet/disputes', {
        method: 'POST',
        body: JSON.stringify({
          category: disputeCategory,
          referenceId: disputeRefId.trim() || 'GENERAL',
          amount: Number(disputeAmount) || 0,
          reason: disputeReason.trim(),
        }),
      });
      setDisputeRefId('');
      setDisputeReason('');
      onFeedback('Financial dispute logged for Operations & Payment review.');
      await onRefreshDashboard();
    } catch (err) {
      onError(extractReadableErrorMessage(err, 'Could not submit financial dispute.'));
    } finally {
      setDisputeBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Permanent Identity & Security Banner */}
      <div className="rounded-xl border border-[#00D4FF]/30 bg-[#0D1017] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#00D4FF]">
            Permanent Verified Player Financial Identity
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="text-slate-300">
              Booyah UID: <strong className="font-mono text-white">{user.booyahId}</strong>
            </span>
            <span className="text-slate-300">
              Personal Wallet ID: <strong className="font-mono text-[#A855F7]">{walletId}</strong>
            </span>
            <span className="text-slate-300">
              Free Fire UID: <strong className="font-mono text-white">{user.ffUid || 'Pending'}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border font-mono font-bold ${
              securityStatus === 'ACTIVE'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/40 bg-red-500/15 text-red-300'
            }`}
          >
            {securityStatus === 'ACTIVE' ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" />
            )}
            <span>Wallet Security: {securityStatus}</span>
          </span>
          {walletReconciliation && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border font-mono text-[11px] ${
                walletReconciliation.healthy
                  ? 'border-[#00D4FF]/30 bg-[#00D4FF]/10 text-[#00D4FF]'
                  : 'border-red-500/40 bg-red-500/15 text-red-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {walletReconciliation.healthy
                  ? 'Ledger Balanced'
                  : `Audit Hold (${formatINR(walletReconciliation.discrepancyAmount ?? walletReconciliation.discrepancy ?? 0)})`}
              </span>
            </span>
          )}
        </div>
      </div>

      {isSecurityBlocked && (
        <div className="rounded-xl border border-red-500/45 bg-red-500/10 p-4 flex items-start gap-3 text-xs text-red-200">
          <Lock className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-red-300">
              Wallet Security Action Active ({securityStatus})
            </p>
            <p>
              {walletAccount?.securityReason ||
                'Your wallet is temporarily placed under security review. Withdrawals and wallet entry payments are paused until Operations clears the hold.'}
            </p>
          </div>
        </div>
      )}

      {/* 4 Wallet Balance Buckets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-emerald-500/30 bg-[#0D1017] p-4">
          <p className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5 text-emerald-400" />
            <span>Available Balance</span>
          </p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {formatINR(availableBalance)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Usable for entries &amp; payouts</p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4">
          <p className="text-[11px] font-mono text-slate-400">Reserved Entry Fees</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-extrabold text-[#00D4FF] tabular-nums">
            {formatINR(reservedEntryBalance)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Held for pending slot approval</p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4">
          <p className="text-[11px] font-mono text-slate-400">Pending Withdrawals</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-extrabold text-[#A855F7] tabular-nums">
            {formatINR(pendingWithdrawalBalance)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Locked awaiting payout settlement</p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4">
          <p className="text-[11px] font-mono text-slate-400">Security Hold / Lifetime Wins</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-extrabold text-amber-300 tabular-nums">
            {securityHoldAmount > 0
              ? formatINR(securityHoldAmount)
              : formatINR(walletAccount?.totalVerifiedWinning ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {securityHoldAmount > 0 ? 'Security hold balance' : 'Total verified match winnings'}
          </p>
        </div>
      </div>

      {/* Main Grid: Actions Left + Match Winnings / Withdrawals / Ledger Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Left Column: Withdrawal Request + Top-up + Dispute */}
        <div className="lg:col-span-4 min-w-0 space-y-5">
          {/* Withdrawal Request Card */}
          <form
            onSubmit={handleWithdrawRequest}
            className="rounded-xl border border-[#A855F7]/35 bg-[#0D1017] p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                <Landmark className="h-4 w-4 text-[#A855F7]" />
                <span>Request Withdrawal</span>
              </p>
              <span className="font-mono text-[11px] text-[#00D4FF]">
                Available: {formatINR(availableBalance)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setWithdrawMethod('UPI')}
                className={`py-2 px-3 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  withdrawMethod === 'UPI'
                    ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                    : 'border-white/15 bg-[#06070B] text-slate-400'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>UPI ID</span>
              </button>
              <button
                type="button"
                onClick={() => setWithdrawMethod('Bank')}
                className={`py-2 px-3 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  withdrawMethod === 'Bank'
                    ? 'border-[#A855F7] bg-[#A855F7]/15 text-[#A855F7]'
                    : 'border-white/15 bg-[#06070B] text-slate-400'
                }`}
              >
                <Landmark className="h-3.5 w-3.5" />
                <span>Bank Account</span>
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Withdrawal Amount (INR)
              </label>
              <input
                type="number"
                min={1}
                max={availableBalance > 0 ? availableBalance : 50000}
                step="1"
                required
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm font-mono text-white"
              />
            </div>

            {withdrawMethod === 'UPI' ? (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Your Verified UPI ID</label>
                <input
                  type="text"
                  required
                  value={withdrawUpi}
                  onChange={(e) => setWithdrawUpi(e.target.value)}
                  placeholder="player@okicici"
                  className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="text"
                  required
                  value={bankHolder}
                  onChange={(e) => setBankHolder(e.target.value)}
                  placeholder="Account Holder Full Name"
                  className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  placeholder="Bank Account Number (9–18 digits)"
                  className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={bankIfsc}
                    onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                    placeholder="IFSC (e.g. HDFC0001234)"
                    className="rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white uppercase"
                  />
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Bank Name"
                    className="rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Withdrawal reserves funds immediately into Pending Payouts and links FIFO to your unwithdrawn match winnings until Admin verifies external settlement.
            </p>

            <button
              type="submit"
              disabled={withdrawing || !isWithdrawAllowed}
              className="w-full py-2 px-3.5 text-xs font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-45 rounded-md transition-colors"
            >
              {withdrawing
                ? 'Reserving & Submitting...'
                : isSecurityBlocked
                ? `Blocked (${securityStatus})`
                : availableBalance <= 0
                ? 'No Balance to Withdraw'
                : `Submit ${withdrawMethod} Withdrawal`}
            </button>
          </form>

          {/* Manual Top-up Submission */}
          <form
            onSubmit={handleTopup}
            className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-3"
          >
            <p className="text-xs font-semibold text-white flex items-center gap-1.5">
              <CreditCard className="h-3.5 w-3.5 text-[#00D4FF]" />
              <span>Submit Manual UPI / Bank Top-up Proof</span>
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Submit your UTR reference for Admin verification before wallet credit.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={50}
                max={50000}
                required
                value={topupAmount}
                onChange={(e) => setTopupAmount(e.target.value)}
                placeholder="Amount (₹)"
                className="rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm font-mono text-white"
              />
              <select
                value={topupGateway}
                onChange={(e) => setTopupGateway(e.target.value as 'UPI' | 'Bank')}
                className="rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
              >
                <option value="UPI">UPI</option>
                <option value="Bank">Bank IMPS</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={topupRef}
              onChange={(e) => setTopupRef(e.target.value)}
              placeholder="UTR / Transaction Reference ID"
              className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
            />
            <button
              type="submit"
              disabled={topupBusy}
              className="w-full py-2 px-3.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md disabled:opacity-50 transition-colors"
            >
              {topupBusy ? 'Submitting...' : 'Submit Top-up Proof'}
            </button>
          </form>

          {/* Financial Dispute Submission */}
          <form
            onSubmit={handleSubmitDispute}
            className="rounded-xl border border-amber-500/25 bg-[#0D1017] p-4 sm:p-5 space-y-3"
          >
            <p className="text-xs font-semibold text-white flex items-center gap-1.5">
              <FileWarning className="h-3.5 w-3.5 text-amber-300" />
              <span>Raise Payment / Prize Dispute</span>
            </p>
            <select
              value={disputeCategory}
              onChange={(e) => setDisputeCategory(e.target.value as FinancialDispute['category'])}
              className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
            >
              <option value="Withdrawal Dispute">Withdrawal Dispute</option>
              <option value="Prize Winning Dispute">Prize Winning Dispute</option>
              <option value="Wallet Credit Dispute">Wallet Credit Dispute</option>
              <option value="Entry Fee Dispute">Entry Fee Dispute</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={disputeRefId}
                onChange={(e) => setDisputeRefId(e.target.value)}
                placeholder="Match Code / WD ID"
                className="rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
              />
              <input
                type="number"
                min={0}
                value={disputeAmount}
                onChange={(e) => setDisputeAmount(e.target.value)}
                placeholder="Amount (₹)"
                className="rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <textarea
              required
              minLength={8}
              rows={2}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Explain exact discrepancy, match code, or missing payout reference..."
              className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={disputeBusy}
              className="w-full py-2 text-xs font-bold text-amber-200 border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 rounded-md disabled:opacity-50"
            >
              {disputeBusy ? 'Submitting...' : 'Submit Financial Dispute'}
            </button>
          </form>
        </div>

        {/* Right Column: Match-Wise Winning History, Withdrawal Timeline, Immutable Ledger */}
        <div className="lg:col-span-8 min-w-0 space-y-5">
          {/* Match-Wise Winning History & Allocation Tracker */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-400" />
                <span>Match-Wise Winning History &amp; Withdrawal Allocation</span>
              </h2>
              <span className="font-mono text-[11px] text-emerald-400">
                {winningAllocations.length} Match Award(s) · Unwithdrawn:{' '}
                {formatINR(
                  winningAllocations.reduce((s, a) => s + (a.remainingUnwithdrawnAmount || 0), 0)
                )}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2.5 px-3 sm:px-4">Match &amp; Tournament</th>
                    <th className="py-2.5 px-3 sm:px-4">Awarded</th>
                    <th className="py-2.5 px-3 sm:px-4">Allocated / Paid</th>
                    <th className="py-2.5 px-3 sm:px-4">Unwithdrawn</th>
                    <th className="py-2.5 px-3 sm:px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {winningAllocations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        No verified match winning credits recorded yet.
                      </td>
                    </tr>
                  ) : (
                    winningAllocations.map((alloc) => (
                      <tr key={alloc.id}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">
                            <span className="font-mono text-[#00D4FF] mr-1.5">{alloc.matchCode}</span>
                            {alloc.tournamentTitle}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {alloc.placementLabel} · {alloc.beneficiaryMode} · {formatDateTime(alloc.confirmedAt)}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-emerald-400 tabular-nums">
                          {formatINR(alloc.awardedAmount)}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300 tabular-nums">
                          {formatINR(alloc.allocatedToWithdrawalAmount)} / {formatINR(alloc.externallyPaidAmount)}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-amber-300 tabular-nums">
                          {formatINR(alloc.remainingUnwithdrawnAmount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`inline-block font-mono text-[11px] font-semibold px-2 py-0.5 rounded border ${
                              alloc.creditStatus === 'Fully Withdrawn'
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                : alloc.creditStatus === 'Disputed'
                                ? 'border-red-500/35 bg-red-500/10 text-red-300'
                                : 'border-[#00D4FF]/35 bg-[#00D4FF]/10 text-[#00D4FF]'
                            }`}
                          >
                            {alloc.creditStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Filterable Immutable Personal Wallet Ledger */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Immutable Financial Wallet Ledger</h2>
              <span className="font-mono text-[11px] text-[#00D4FF]">
                {filteredTransactions.length} / {walletTransactions.length} Entry(s)
              </span>
            </div>

            <div className="px-4 py-3 border-b border-white/[0.06] bg-[#06070B]/70 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-slate-400 text-xs">
                <Filter className="h-3.5 w-3.5" />
              </div>
              <select
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-xs text-white"
              >
                {CANONICAL_TX_FILTERS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Search match code, ref ID, description..."
                className="flex-1 min-w-[180px] rounded border border-white/15 bg-[#0D1017] px-3 py-1.5 text-xs text-white"
              />
            </div>

            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#0D1017]">
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2.5 px-3 sm:px-4">Type &amp; Status</th>
                    <th className="py-2.5 px-3 sm:px-4">Description / Traceability</th>
                    <th className="py-2.5 px-3 sm:px-4">Delta</th>
                    <th className="py-2.5 px-3 sm:px-4 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400">
                        No ledger transactions match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3 px-4">
                          <span className="font-mono uppercase text-[11px] font-bold text-[#00D4FF] block">
                            {tx.type.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 block mt-0.5">
                            Status: <span className="text-emerald-400 font-semibold">{tx.status || 'Completed'}</span>
                            {tx.matchCode ? ` · ${tx.matchCode}` : ''}
                          </span>
                          <span className="font-mono text-[9px] text-slate-500 block truncate max-w-[140px]" title={tx.id}>
                            ID: {tx.id}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-white font-medium">{tx.description}</p>
                          {(tx.tournamentName || tx.matchName) && (
                            <p className="text-[11px] text-[#A855F7] font-semibold mt-0.5">
                              {tx.tournamentName ? `Tournament: ${tx.tournamentName}` : ''}
                              {tx.tournamentName && tx.matchName ? ' · ' : ''}
                              {tx.matchName ? `Match: ${tx.matchName}` : ''}
                            </p>
                          )}
                          {(tx.killRewardAmount !== undefined || tx.winningRewardAmount !== undefined) && (
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-mono">
                              {tx.killRewardAmount !== undefined && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                  Kill Reward: {formatINR(tx.killRewardAmount)}
                                </span>
                              )}
                              {tx.winningRewardAmount !== undefined && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                                  Winning Reward: {formatINR(tx.winningRewardAmount)}
                                </span>
                              )}
                            </div>
                          )}
                          <p className="text-[10px] font-mono text-slate-500 mt-1">
                            Ref: {tx.referenceId} · {formatDateTime(tx.createdAt)}
                          </p>
                        </td>
                        <td
                          className={`py-3 px-4 font-mono font-bold tabular-nums ${
                            tx.amount > 0
                              ? 'text-emerald-400'
                              : tx.amount < 0
                              ? 'text-red-300'
                              : 'text-slate-300'
                          }`}
                        >
                          <div>
                            {tx.amount > 0
                              ? `+${formatINR(tx.amount)}`
                              : tx.amount < 0
                              ? `-${formatINR(Math.abs(tx.amount))}`
                              : `${formatINR(tx.grossAmount || 0)} (Settle)`}
                          </div>
                          {(tx.previousBalance !== undefined || tx.balanceBefore !== undefined) && (
                            <div className="text-[10px] font-normal text-slate-400">
                              Prev: {formatINR(tx.previousBalance ?? tx.balanceBefore)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-right text-white tabular-nums">
                          <span className="font-bold">{formatINR(tx.newBalance ?? tx.balanceAfter)}</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Withdrawals, Financial Disputes & Refunds */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Withdrawals with 7-stage progress, destination details & non-destructive Hide/Restore */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-white">
                  Withdrawal Requests ({visibleWithdrawals.length})
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {hiddenWithdrawalsCount > 0 && (
                    <button
                      type="button"
                      disabled={hideBusy}
                      onClick={() =>
                        handleRestoreWalletItems(
                          withdrawalRequests.filter((w) => hiddenSet.has(w.id)).map((w) => w.id),
                          'Hidden withdrawals'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-[#00D4FF] border border-[#00D4FF]/30 bg-[#00D4FF]/10 rounded hover:bg-[#00D4FF]/20 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Restore ({hiddenWithdrawalsCount})</span>
                    </button>
                  )}
                  {visibleWithdrawals.length > 0 && (
                    <button
                      type="button"
                      disabled={hideBusy}
                      onClick={() =>
                        handleHideWalletItems(
                          visibleWithdrawals.map((w) => w.id),
                          'Withdrawal list'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-slate-300 border border-white/15 bg-white/[0.04] rounded hover:text-white hover:border-red-400/40 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3 text-red-400" />
                      <span>Clear View</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="divide-y divide-white/[0.05] max-h-[300px] overflow-y-auto">
                {visibleWithdrawals.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">
                    {hiddenWithdrawalsCount > 0
                      ? 'All withdrawal rows are hidden from your view (use Restore above anytime).'
                      : 'No withdrawal requests submitted.'}
                  </p>
                ) : (
                  visibleWithdrawals.map((wd) => (
                    <div key={wd.id} className="p-3.5 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-white truncate">
                          {wd.withdrawalCode || wd.id} · {wd.method || 'UPI'} (
                          {wd.method === 'Bank' && wd.bankDetails
                            ? `${wd.bankDetails.bankName} · A/C ${wd.bankDetails.accountNumber} · ${wd.bankDetails.ifscCode}`
                            : wd.upiId || wd.maskedDestination}
                          )
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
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
                            {wd.stage || wd.status} · {formatINR(wd.amount)}
                          </span>
                          <button
                            type="button"
                            disabled={hideBusy}
                            onClick={() => handleHideWalletItems([wd.id], 'Withdrawal item')}
                            title="Hide from your history view (wallet balance & permanent audit kept safe)"
                            className="p-1 text-slate-500 hover:text-red-400 rounded hover:bg-white/[0.05] disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] font-mono text-slate-500">
                        {formatDateTime(wd.createdAt)}
                        {wd.transactionRef ? ` · Payout Ref: ${wd.transactionRef}` : ''}
                      </p>
                      {wd.linkedMatchAllocations && wd.linkedMatchAllocations.length > 0 && (
                        <p className="text-[11px] text-[#00D4FF]">
                          Linked Winnings:{' '}
                          {wd.linkedMatchAllocations
                            .map((l) => `${l.matchCode} (${formatINR(l.allocatedAmount)})`)
                            .join(', ')}
                        </p>
                      )}
                      {wd.adminNote && (
                        <p className="text-[11px] text-slate-300">Admin Note: {wd.adminNote}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Financial Disputes & Refunds */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.08] bg-[#090B10]">
                <h3 className="text-xs font-semibold text-white">
                  Financial Disputes ({financialDisputes.length}) &amp; Refunds ({refundRequests.length})
                </h3>
              </div>
              <div className="divide-y divide-white/[0.05] max-h-[300px] overflow-y-auto">
                {financialDisputes.length === 0 && refundRequests.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">No financial disputes or refund requests.</p>
                ) : (
                  <>
                    {financialDisputes.map((fd) => (
                      <div key={fd.id} className="p-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white truncate">
                            {fd.category} · {fd.referenceId}
                          </span>
                          <span
                            className={`font-mono font-bold ${
                              fd.status === 'Resolved'
                                ? 'text-emerald-400'
                                : fd.status === 'Rejected'
                                ? 'text-red-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {fd.status} {fd.amount > 0 ? `· ${formatINR(fd.amount)}` : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">{fd.reason}</p>
                        {fd.resolutionNote && (
                          <p className="text-[11px] text-[#00D4FF]">Resolution: {fd.resolutionNote}</p>
                        )}
                      </div>
                    ))}
                    {refundRequests.map((rf) => (
                      <div key={rf.id} className="p-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white truncate">Refund · {rf.tournamentTitle}</span>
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
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Payment & Top-up Verification History */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Payment &amp; Top-up Verification History ({visiblePayments.length})
                </h2>
                <p className="text-[11px] text-slate-400">
                  Hiding items clears only your display list; wallet balance &amp; audit ledger stay untouched.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {hiddenPaymentsCount > 0 && (
                  <button
                    type="button"
                    disabled={hideBusy}
                    onClick={() =>
                      handleRestoreWalletItems(
                        payments.filter((p) => hiddenSet.has(p.id)).map((p) => p.id),
                        'Hidden payment records'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#00D4FF] border border-[#00D4FF]/30 bg-[#00D4FF]/10 rounded hover:bg-[#00D4FF]/20 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Restore Hidden ({hiddenPaymentsCount})</span>
                  </button>
                )}
                {visiblePayments.length > 0 && (
                  <button
                    type="button"
                    disabled={hideBusy}
                    onClick={() =>
                      handleHideWalletItems(
                        visiblePayments.map((p) => p.id),
                        'Payment history view'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-300 border border-white/15 bg-white/[0.04] rounded hover:text-white hover:border-red-400/40 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3 text-red-400" />
                    <span>Clear View</span>
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Reference ID</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Hide</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {visiblePayments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">
                        {hiddenPaymentsCount > 0
                          ? 'All payment history entries are hidden from view (click Restore Hidden above anytime).'
                          : 'No transactions recorded.'}
                      </td>
                    </tr>
                  ) : (
                    visiblePayments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">{pay.type}</p>
                          <p className="text-slate-500">{pay.tournamentTitle || formatDateTime(pay.createdAt)}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">{pay.transactionRef}</td>
                        <td className="py-3 px-4 text-slate-300">{pay.gatewayMethod}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              pay.status === 'Verified'
                                ? 'text-emerald-400'
                                : pay.status === 'Pending'
                                ? 'text-amber-300'
                                : pay.status === 'Refunded'
                                ? 'text-[#00D4FF]'
                                : 'text-red-400'
                            }`}
                          >
                            {pay.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-right font-bold text-white tabular-nums">
                          {formatINR(pay.amount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={hideBusy}
                            onClick={() => handleHideWalletItems([pay.id], 'Payment entry')}
                            title="Hide from your history view (wallet balance & permanent audit kept safe)"
                            className="p-1.5 text-slate-500 hover:text-red-400 rounded hover:bg-white/[0.05] disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
