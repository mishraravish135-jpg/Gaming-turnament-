import { ensurePlayerIdentityAndWallet, generateId } from './db.ts';
import type {
  AdminFundingCategory,
  AdminFundingRecord,
  BooyahDatabase,
  CanonicalWalletTransactionType,
  FinancialDispute,
  FinancialReconciliationSummary,
  IdempotencyRecord,
  MatchStatus,
  MatchWinnerAnnouncement,
  MatchWinningAllocation,
  RefundRequest,
  TournamentMatch,
  User,
  WalletAccount,
  WalletSecurityStatus,
  WalletTransaction,
  WalletTransactionType,
  WinningAllocationStatus,
  WinningBeneficiaryMode,
  WithdrawalBankDetails,
  WithdrawalMethod,
  WithdrawalRequest,
  WithdrawalStage,
} from './types.ts';

const tournamentQueues = new Map<string, Promise<unknown>>();
const walletQueues = new Map<string, Promise<unknown>>();

export function roundCurrency(val: number): number {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

/**
 * Serializes concurrent critical registration & slot-allocation mutations per tournamentId
 * so two players claiming the last slot never race or assign duplicate slot numbers.
 */
export async function withTournamentLock<T>(
  tournamentId: string,
  fn: () => Promise<T> | T
): Promise<T> {
  const key = tournamentId || '_global';
  const prev = tournamentQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  tournamentQueues.set(key, chained);

  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (tournamentQueues.get(key) === chained) {
      tournamentQueues.delete(key);
    }
  }
}

/**
 * Serializes wallet mutations per userId so concurrent debits, winnings, or withdrawals never race.
 */
export async function withWalletLock<T>(
  userId: string,
  fn: () => Promise<T> | T
): Promise<T> {
  const key = userId || '_global_wallet';
  const prev = walletQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  walletQueues.set(key, chained);

  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (walletQueues.get(key) === chained) {
      walletQueues.delete(key);
    }
  }
}

export function maskUpiId(upi: string): string {
  const clean = String(upi || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean ? '***' : '';
  const local = clean.slice(0, atIdx);
  const handle = clean.slice(atIdx);
  if (local.length <= 2) return `${local[0] || '*'}*${handle}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(6, Math.max(2, local.length - 3)))}${local.slice(-1)}${handle}`;
}

export function maskAccountNumber(acct: string): string {
  const digits = String(acct || '').replace(/\s+/g, '');
  if (digits.length <= 4) return digits ? `****${digits}` : '';
  return `${'X'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function formatMaskedWithdrawalDestination(
  method: WithdrawalMethod,
  upiId: string,
  bankDetails?: WithdrawalBankDetails | null
): string {
  if (method === 'Bank' && bankDetails) {
    return `${bankDetails.bankName} · ${maskAccountNumber(bankDetails.accountNumber)} (${bankDetails.ifscCode})`;
  }
  return maskUpiId(upiId);
}

export function maskWithdrawalForPlayer(wr: WithdrawalRequest): WithdrawalRequest {
  const method: WithdrawalMethod = wr.method || (wr.bankDetails ? 'Bank' : 'UPI');
  const maskedBank = wr.bankDetails
    ? {
        ...wr.bankDetails,
        accountNumber: maskAccountNumber(wr.bankDetails.accountNumber),
      }
    : null;
  return {
    ...wr,
    method,
    upiId: method === 'UPI' ? maskUpiId(wr.upiId) : '',
    bankDetails: maskedBank,
    maskedDestination:
      wr.maskedDestination ||
      formatMaskedWithdrawalDestination(method, wr.upiId, wr.bankDetails),
  };
}

export function getIdempotentResponse(
  db: BooyahDatabase,
  userId: string,
  endpoint: string,
  idempotencyKey?: string | null
): IdempotencyRecord | null {
  if (!idempotencyKey || !idempotencyKey.trim()) return null;
  const cleanKey = idempotencyKey.trim().slice(0, 128);
  const now = Date.now();
  if (!Array.isArray(db.idempotency_records)) {
    db.idempotency_records = [];
    return null;
  }
  db.idempotency_records = db.idempotency_records.filter((r) => r.expiresAt > now);
  return (
    db.idempotency_records.find(
      (r) => r.key === cleanKey && r.userId === userId && r.endpoint === endpoint
    ) || null
  );
}

export function saveIdempotentResponse(
  db: BooyahDatabase,
  params: {
    key?: string | null;
    userId: string;
    endpoint: string;
    statusCode: number;
    body: Record<string, unknown>;
    ttlMs?: number;
  }
): void {
  if (!params.key || !params.key.trim()) return;
  const cleanKey = params.key.trim().slice(0, 128);
  if (!Array.isArray(db.idempotency_records)) {
    db.idempotency_records = [];
  }
  const now = Date.now();
  db.idempotency_records = db.idempotency_records.filter(
    (r) =>
      r.expiresAt > now &&
      !(r.key === cleanKey && r.userId === params.userId && r.endpoint === params.endpoint)
  );
  db.idempotency_records.unshift({
    key: cleanKey,
    userId: params.userId,
    endpoint: params.endpoint,
    statusCode: params.statusCode,
    body: params.body,
    createdAt: now,
    expiresAt: now + (params.ttlMs || 24 * 3600_000),
  });
  if (db.idempotency_records.length > 500) {
    db.idempotency_records = db.idempotency_records.slice(0, 500);
  }
}

export function applyWalletTransaction(
  db: BooyahDatabase,
  input: {
    userId: string;
    type: WalletTransactionType;
    amount: number;
    grossAmount?: number;
    allowZeroAvailableDelta?: boolean;
    status?: WalletTransaction['status'];
    source?: string;
    matchId?: string | null;
    matchCode?: string | null;
    tournamentId?: string | null;
    adminId?: string | null;
    verificationStatus?: string | null;
    auditRecordId?: string | null;
    referenceId: string;
    referenceType: string;
    description: string;
    actor: string;
  }
): WalletTransaction {
  if (!Number.isFinite(input.amount)) {
    throw new Error('Wallet transaction amount must be a finite number.');
  }
  if (!input.allowZeroAvailableDelta && input.amount === 0) {
    throw new Error('Wallet transaction amount must be a finite non-zero number.');
  }
  const user = db.users.find((u) => u.id === input.userId);
  if (!user) {
    throw new Error('Target player account not found for wallet transaction.');
  }

  const { wallet } = ensurePlayerIdentityAndWallet(db, user);
  const delta = roundCurrency(input.amount);
  const balanceBefore = roundCurrency(Number(user.walletBalance || 0));
  const balanceAfter = roundCurrency(balanceBefore + delta);

  if (balanceAfter < 0) {
    throw new Error(
      `Insufficient wallet balance: current ₹${balanceBefore}, requested debit ₹${Math.abs(delta)}.`
    );
  }

  const nowIso = new Date().toISOString();
  user.walletBalance = balanceAfter;
  wallet.availableBalance = balanceAfter;
  wallet.updatedAt = nowIso;

  const grossAmount = roundCurrency(
    input.grossAmount !== undefined ? Math.abs(input.grossAmount) : Math.abs(delta)
  );

  const tx: WalletTransaction = {
    id: generateId('wtx'),
    userId: user.id,
    playerUid: user.booyahId,
    walletId: wallet.walletId,
    userIgn: user.ign,
    type: input.type,
    amount: delta,
    grossAmount,
    currency: 'INR',
    balanceBefore,
    balanceAfter,
    status: input.status || 'Completed',
    source: input.source || input.referenceType,
    matchId: input.matchId ?? null,
    matchCode: input.matchCode ?? null,
    tournamentId: input.tournamentId ?? null,
    adminId: input.adminId ?? null,
    verificationStatus: input.verificationStatus ?? 'Verified',
    referenceId: input.referenceId,
    referenceType: input.referenceType,
    auditRecordId: input.auditRecordId ?? null,
    description: input.description.slice(0, 280),
    actor: input.actor.slice(0, 120),
    createdAt: nowIso,
  };

  if (!Array.isArray(db.wallet_transactions)) {
    db.wallet_transactions = [];
  }
  db.wallet_transactions.unshift(tx);
  return tx;
}

export function computeUserWalletReconciliation(db: BooyahDatabase, userId: string): {
  userId: string;
  booyahId: string;
  walletId: string;
  availableBalance: number;
  reservedEntryBalance: number;
  pendingWithdrawalBalance: number;
  securityHoldAmount: number;
  expectedAvailableBalance: number;
  ledgerSum: number;
  discrepancyAmount: number;
  healthy: boolean;
  transactionCount: number;
  breakdown: {
    adminCredits: number;
    winningCredits: number;
    refunds: number;
    positiveCorrections: number;
    securityReleases: number;
    entryDebitsAndReservations: number;
    withdrawalReservations: number;
    withdrawalPaid: number;
    withdrawalRefunds: number;
    negativeCorrections: number;
    securityHolds: number;
  };
} | null {
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);
  const txs = (db.wallet_transactions || []).filter((t) => t.userId === userId);

  let chainDiscrepancy = 0;
  let ledgerSum = 0;
  const breakdown = {
    adminCredits: 0,
    winningCredits: 0,
    refunds: 0,
    positiveCorrections: 0,
    securityReleases: 0,
    entryDebitsAndReservations: 0,
    withdrawalReservations: 0,
    withdrawalPaid: 0,
    withdrawalRefunds: 0,
    negativeCorrections: 0,
    securityHolds: 0,
  };

  for (const t of txs) {
    const amt = roundCurrency(t.amount);
    ledgerSum = roundCurrency(ledgerSum + amt);
    if (Math.abs(roundCurrency(t.balanceBefore + amt) - roundCurrency(t.balanceAfter)) > 0.01) {
      chainDiscrepancy += Math.abs(t.balanceBefore + amt - t.balanceAfter);
    }
    const gross = roundCurrency(t.grossAmount ?? Math.abs(amt));
    switch (t.type) {
      case 'ADMIN_CREDIT':
      case 'topup':
        breakdown.adminCredits = roundCurrency(breakdown.adminCredits + amt);
        break;
      case 'MATCH_WINNING_CREDIT':
      case 'KILL_REWARD':
      case 'MATCH_KILL_REWARD':
      case 'prize_credit':
        breakdown.winningCredits = roundCurrency(breakdown.winningCredits + amt);
        break;
      case 'ENTRY_FEE_REFUND':
      case 'refund':
        breakdown.refunds = roundCurrency(breakdown.refunds + amt);
        break;
      case 'WITHDRAWAL_REFUND':
        breakdown.withdrawalRefunds = roundCurrency(breakdown.withdrawalRefunds + amt);
        break;
      case 'ENTRY_FEE_DEBIT':
      case 'entry_fee':
        breakdown.entryDebitsAndReservations = roundCurrency(
          breakdown.entryDebitsAndReservations + Math.abs(Math.min(0, amt))
        );
        break;
      case 'WITHDRAWAL_RESERVATION':
      case 'withdrawal':
        breakdown.withdrawalReservations = roundCurrency(
          breakdown.withdrawalReservations + Math.abs(Math.min(0, amt))
        );
        break;
      case 'WITHDRAWAL_PAID':
        breakdown.withdrawalPaid = roundCurrency(breakdown.withdrawalPaid + gross);
        break;
      case 'SECURITY_HOLD':
        breakdown.securityHolds = roundCurrency(
          breakdown.securityHolds + Math.abs(Math.min(0, amt))
        );
        break;
      case 'SECURITY_RELEASE':
        breakdown.securityReleases = roundCurrency(
          breakdown.securityReleases + Math.max(0, amt)
        );
        break;
      case 'PAYMENT_CORRECTION':
      case 'OWNER_ADJUSTMENT':
      case 'REVERSAL':
      case 'admin_adjustment':
        if (amt >= 0) {
          breakdown.positiveCorrections = roundCurrency(breakdown.positiveCorrections + amt);
        } else {
          breakdown.negativeCorrections = roundCurrency(
            breakdown.negativeCorrections + Math.abs(amt)
          );
        }
        break;
      default:
        break;
    }
  }

  const oldestBalanceBefore =
    txs.length > 0
      ? roundCurrency(txs[txs.length - 1].balanceBefore)
      : roundCurrency(wallet.availableBalance);
  const expectedAvailableBalance =
    txs.length > 0
      ? roundCurrency(oldestBalanceBefore + ledgerSum)
      : roundCurrency(wallet.availableBalance);

  const latestBalanceMismatch =
    txs.length > 0
      ? Math.abs(roundCurrency(txs[0].balanceAfter) - roundCurrency(wallet.availableBalance))
      : 0;
  const sumMismatch =
    txs.length > 0 ? Math.abs(expectedAvailableBalance - roundCurrency(wallet.availableBalance)) : 0;

  const totalDiscrepancy = roundCurrency(chainDiscrepancy + Math.max(latestBalanceMismatch, sumMismatch));

  return {
    userId: user.id,
    booyahId: user.booyahId,
    walletId: wallet.walletId,
    availableBalance: roundCurrency(wallet.availableBalance),
    reservedEntryBalance: roundCurrency(wallet.reservedEntryBalance),
    pendingWithdrawalBalance: roundCurrency(wallet.pendingWithdrawalBalance),
    securityHoldAmount: roundCurrency(wallet.securityHoldAmount),
    expectedAvailableBalance,
    ledgerSum,
    discrepancyAmount: totalDiscrepancy,
    healthy: totalDiscrepancy <= 0.01,
    transactionCount: txs.length,
    breakdown,
  };
}

export function reserveEntryFeeFromWallet(
  db: BooyahDatabase,
  params: {
    userId: string;
    tournamentId: string;
    tournamentTitle: string;
    registrationId: string;
    paymentId: string;
    amount: number;
    actor: string;
  }
): { ok: true; walletTransaction: WalletTransaction; wallet: WalletAccount } | { ok: false; error: string; status: number } {
  const user = db.users.find((u) => u.id === params.userId);
  if (!user) return { ok: false, error: 'Player account not found.', status: 404 };
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);

  if (user.status === 'suspended' || wallet.securityStatus !== 'ACTIVE') {
    return {
      ok: false,
      status: 403,
      error: `Wallet cannot be used for entry payments because security status is ${wallet.securityStatus}${wallet.securityReason ? ` (${wallet.securityReason})` : ''}.`,
    };
  }

  const fee = roundCurrency(params.amount);
  if (fee <= 0) {
    return { ok: false, error: 'Entry fee must be greater than ₹0.', status: 400 };
  }
  if (roundCurrency(wallet.availableBalance) < fee) {
    return {
      ok: false,
      status: 400,
      error: `Insufficient wallet balance (Available: ₹${wallet.availableBalance}, Required: ₹${fee}).`,
    };
  }

  const walletTransaction = applyWalletTransaction(db, {
    userId: user.id,
    type: 'ENTRY_FEE_DEBIT',
    amount: -fee,
    grossAmount: fee,
    status: 'Reserved',
    source: 'wallet_tournament_registration',
    tournamentId: params.tournamentId,
    verificationStatus: 'Pending Admin Verification',
    referenceId: params.paymentId,
    referenceType: 'wallet_entry_reservation',
    description: `Reserved ₹${fee} entry fee from wallet for ${params.tournamentTitle} (Reg ${params.registrationId})`,
    actor: params.actor,
  });

  wallet.reservedEntryBalance = roundCurrency(wallet.reservedEntryBalance + fee);
  wallet.updatedAt = new Date().toISOString();

  return { ok: true, walletTransaction, wallet };
}

export function captureReservedEntryFee(
  db: BooyahDatabase,
  params: {
    userId: string;
    tournamentId: string;
    tournamentTitle: string;
    registrationId: string;
    paymentId: string;
    amount: number;
    actor: string;
  }
): { captured: boolean; walletTransaction: WalletTransaction | null } {
  const user = db.users.find((u) => u.id === params.userId);
  if (!user) return { captured: false, walletTransaction: null };
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);
  const fee = roundCurrency(params.amount);
  if (fee <= 0) return { captured: false, walletTransaction: null };

  const alreadyCaptured = (db.wallet_transactions || []).some(
    (tx) =>
      tx.referenceId === params.paymentId &&
      tx.referenceType === 'wallet_entry_capture' &&
      tx.status === 'Completed'
  );
  if (alreadyCaptured) {
    return { captured: false, walletTransaction: null };
  }

  const releaseFromReserved = Math.min(roundCurrency(wallet.reservedEntryBalance), fee);
  wallet.reservedEntryBalance = roundCurrency(wallet.reservedEntryBalance - releaseFromReserved);
  wallet.totalEntryFees = roundCurrency(wallet.totalEntryFees + fee);
  wallet.updatedAt = new Date().toISOString();

  const tx = applyWalletTransaction(db, {
    userId: user.id,
    type: 'ENTRY_FEE_DEBIT',
    amount: 0,
    grossAmount: fee,
    allowZeroAvailableDelta: true,
    status: 'Completed',
    source: 'wallet_entry_fee_capture',
    tournamentId: params.tournamentId,
    adminId: params.actor,
    verificationStatus: 'Verified',
    referenceId: params.paymentId,
    referenceType: 'wallet_entry_capture',
    description: `Captured reserved ₹${fee} entry fee for ${params.tournamentTitle} (Reg ${params.registrationId})`,
    actor: params.actor,
  });

  return { captured: true, walletTransaction: tx };
}

export function releaseReservedEntryFee(
  db: BooyahDatabase,
  params: {
    userId: string;
    tournamentId: string;
    tournamentTitle: string;
    registrationId: string;
    paymentId: string;
    amount: number;
    actor: string;
    reason: string;
  }
): { released: boolean; walletTransaction: WalletTransaction | null } {
  const user = db.users.find((u) => u.id === params.userId);
  if (!user) return { released: false, walletTransaction: null };
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);
  const fee = roundCurrency(params.amount);
  if (fee <= 0) return { released: false, walletTransaction: null };

  const alreadyReleasedOrRefunded = (db.wallet_transactions || []).some(
    (tx) =>
      tx.referenceId === params.paymentId &&
      (tx.referenceType === 'wallet_entry_release' || tx.referenceType === 'payment_refund')
  );
  if (alreadyReleasedOrRefunded) {
    return { released: false, walletTransaction: null };
  }

  const reservedHit = Math.min(roundCurrency(wallet.reservedEntryBalance), fee);
  if (reservedHit > 0) {
    wallet.reservedEntryBalance = roundCurrency(wallet.reservedEntryBalance - reservedHit);
  }
  wallet.totalRefunds = roundCurrency(wallet.totalRefunds + fee);
  wallet.updatedAt = new Date().toISOString();

  const tx = applyWalletTransaction(db, {
    userId: user.id,
    type: 'ENTRY_FEE_REFUND',
    amount: fee,
    grossAmount: fee,
    status: 'Completed',
    source: 'wallet_entry_reservation_release',
    tournamentId: params.tournamentId,
    adminId: params.actor,
    verificationStatus: 'Verified',
    referenceId: params.paymentId,
    referenceType: 'wallet_entry_release',
    description: `Released ₹${fee} reserved entry fee (${params.reason}) for ${params.tournamentTitle}`,
    actor: params.actor,
  });

  return { released: true, walletTransaction: tx };
}

export function fundPlayerWallet(
  db: BooyahDatabase,
  params: {
    userId: string;
    adminId: string;
    adminEmail: string;
    amount: number;
    category: AdminFundingCategory;
    reason: string;
    referenceId?: string;
    idempotencyKey?: string | null;
  }
):
  | {
      ok: true;
      fundingRecord: AdminFundingRecord;
      walletTransaction: WalletTransaction;
      wallet: WalletAccount;
      totalFundingCountForPlayer: number;
      fundingCountByThisAdmin: number;
    }
  | { ok: false; error: string; status: number } {
  const user = db.users.find((u) => u.id === params.userId && u.role === 'player');
  if (!user) return { ok: false, error: 'Verified player account not found.', status: 404 };
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);

  const amount = roundCurrency(params.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) {
    return {
      ok: false,
      status: 400,
      error: 'Funding amount must be between ₹1 and ₹1,00,000.',
    };
  }
  const cleanReason = String(params.reason || '').trim();
  if (cleanReason.length < 4) {
    return {
      ok: false,
      status: 400,
      error: 'A clear funding reason (minimum 4 characters) is required.',
    };
  }
  if (!Array.isArray(db.admin_fundings)) db.admin_fundings = [];

  const cleanRef =
    String(params.referenceId || '').trim() ||
    `AFND-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  if (params.idempotencyKey) {
    const dupIdem = db.admin_fundings.find(
      (f) => f.idempotencyKey === params.idempotencyKey && f.userId === user.id
    );
    if (dupIdem) {
      return {
        ok: false,
        status: 409,
        error: `Duplicate funding blocked (idempotency match ${dupIdem.id}).`,
      };
    }
  }
  if (
    params.referenceId?.trim() &&
    db.admin_fundings.some(
      (f) => f.referenceId.toLowerCase() === cleanRef.toLowerCase()
    )
  ) {
    return {
      ok: false,
      status: 409,
      error: `Duplicate funding blocked: Reference ID "${cleanRef}" was already used.`,
    };
  }
  const tenSecAgo = Date.now() - 10_000;
  const rapidDup = db.admin_fundings.find(
    (f) =>
      f.userId === user.id &&
      f.adminId === params.adminId &&
      f.amount === amount &&
      f.reason === cleanReason &&
      new Date(f.createdAt).getTime() >= tenSecAgo
  );
  if (rapidDup) {
    return {
      ok: false,
      status: 409,
      error: 'Duplicate accidental submission prevented (identical funding executed seconds ago).',
    };
  }

  const fundingId = generateId('afnd');
  const walletTransaction = applyWalletTransaction(db, {
    userId: user.id,
    type: 'ADMIN_CREDIT',
    amount,
    grossAmount: amount,
    status: 'Completed',
    source: `admin_funding:${params.category}`,
    adminId: params.adminId,
    verificationStatus: 'Verified',
    referenceId: cleanRef,
    referenceType: 'admin_funding',
    description: `Admin funding (${params.category}): ${cleanReason} [Ref: ${cleanRef}]`,
    actor: params.adminEmail,
  });

  wallet.totalAdminFunding = roundCurrency(wallet.totalAdminFunding + amount);
  wallet.adminFundingCount = (wallet.adminFundingCount || 0) + 1;
  wallet.updatedAt = new Date().toISOString();

  const fundingRecord: AdminFundingRecord = {
    id: fundingId,
    userId: user.id,
    booyahId: user.booyahId,
    walletId: wallet.walletId,
    playerIgn: user.ign,
    adminId: params.adminId,
    adminEmail: params.adminEmail,
    amount,
    category: params.category,
    reason: cleanReason.slice(0, 280),
    referenceId: cleanRef,
    idempotencyKey: params.idempotencyKey || null,
    walletTransactionId: walletTransaction.id,
    createdAt: walletTransaction.createdAt,
  };
  db.admin_fundings.unshift(fundingRecord);

  db.notifications.unshift({
    id: generateId('not'),
    userId: user.id,
    title: `Wallet Credited — ₹${amount}`,
    message: `Admin credited ₹${amount} to your BOOYAH Wallet (${wallet.walletId}) · Category: ${params.category} · Ref: ${cleanRef}.`,
    type: 'payment',
    readBy: [],
    createdAt: walletTransaction.createdAt,
  });

  const playerFundings = db.admin_fundings.filter((f) => f.userId === user.id);
  const byThisAdmin = playerFundings.filter((f) => f.adminId === params.adminId);

  return {
    ok: true,
    fundingRecord,
    walletTransaction,
    wallet,
    totalFundingCountForPlayer: playerFundings.length,
    fundingCountByThisAdmin: byThisAdmin.length,
  };
}

export function updateWalletSecurityStatus(
  db: BooyahDatabase,
  params: {
    userId: string;
    status: WalletSecurityStatus;
    reason: string;
    holdAmount?: number | 'ALL';
    actor: string;
    adminId: string;
  }
): { ok: true; wallet: WalletAccount; walletTransaction: WalletTransaction | null } | { ok: false; error: string } {
  const user = db.users.find((u) => u.id === params.userId && u.role === 'player');
  if (!user) return { ok: false, error: 'Player account not found.' };
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);
  const cleanReason = String(params.reason || '').trim();
  if (cleanReason.length < 4) {
    return { ok: false, error: 'Security action reason (minimum 4 characters) is required.' };
  }

  const nowIso = new Date().toISOString();
  let tx: WalletTransaction | null = null;

  if (params.status === 'HOLD' && params.holdAmount !== undefined) {
    const requestedHold =
      params.holdAmount === 'ALL'
        ? roundCurrency(wallet.availableBalance)
        : roundCurrency(Number(params.holdAmount));
    if (requestedHold > 0) {
      if (requestedHold > roundCurrency(wallet.availableBalance)) {
        return {
          ok: false,
          error: `Hold amount ₹${requestedHold} exceeds available balance ₹${wallet.availableBalance}.`,
        };
      }
      wallet.securityHoldAmount = roundCurrency(wallet.securityHoldAmount + requestedHold);
      tx = applyWalletTransaction(db, {
        userId: user.id,
        type: 'SECURITY_HOLD',
        amount: -requestedHold,
        grossAmount: requestedHold,
        status: 'Completed',
        source: 'admin_security_hold',
        adminId: params.adminId,
        verificationStatus: 'Security Hold',
        referenceId: `HOLD-${Date.now().toString(36).toUpperCase()}`,
        referenceType: 'wallet_security_hold',
        description: `Security Hold placed on ₹${requestedHold}: ${cleanReason}`,
        actor: params.actor,
      });
    }
  } else if (params.status === 'ACTIVE' && wallet.securityHoldAmount > 0) {
    const releaseAmt = roundCurrency(wallet.securityHoldAmount);
    wallet.securityHoldAmount = 0;
    tx = applyWalletTransaction(db, {
      userId: user.id,
      type: 'SECURITY_RELEASE',
      amount: releaseAmt,
      grossAmount: releaseAmt,
      status: 'Completed',
      source: 'admin_security_release',
      adminId: params.adminId,
      verificationStatus: 'Verified',
      referenceId: `REL-${Date.now().toString(36).toUpperCase()}`,
      referenceType: 'wallet_security_release',
      description: `Security Hold of ₹${releaseAmt} released back to Available Balance: ${cleanReason}`,
      actor: params.actor,
    });
  }

  wallet.securityStatus = params.status;
  wallet.securityReason = cleanReason;
  wallet.securityUpdatedBy = params.actor;
  wallet.securityUpdatedAt = nowIso;
  wallet.updatedAt = nowIso;

  db.notifications.unshift({
    id: generateId('not'),
    userId: user.id,
    title: `Wallet Security Status: ${params.status}`,
    message:
      params.status === 'ACTIVE'
        ? `Your BOOYAH Wallet (${wallet.walletId}) is active and clear for tournaments & withdrawals.`
        : `Your wallet status is ${params.status}: ${cleanReason}. Withdrawals are paused until cleared.`,
    type: params.status === 'ACTIVE' ? 'info' : 'warning',
    readBy: [],
    createdAt: nowIso,
  });

  return { ok: true, wallet, walletTransaction: tx };
}

export function applyOwnerWalletCorrection(
  db: BooyahDatabase,
  params: {
    userId: string;
    type: 'PAYMENT_CORRECTION' | 'OWNER_ADJUSTMENT' | 'REVERSAL';
    amountDelta: number;
    reason: string;
    referenceId: string;
    adminId: string;
    actor: string;
  }
): { ok: true; walletTransaction: WalletTransaction; wallet: WalletAccount } | { ok: false; error: string } {
  const user = db.users.find((u) => u.id === params.userId && u.role === 'player');
  if (!user) return { ok: false, error: 'Player account not found.' };
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);
  const delta = roundCurrency(params.amountDelta);
  if (!Number.isFinite(delta) || delta === 0) {
    return { ok: false, error: 'Correction amountDelta must be non-zero.' };
  }
  const cleanReason = String(params.reason || '').trim();
  if (cleanReason.length < 5) {
    return { ok: false, error: 'Correction reason (min 5 characters) is required.' };
  }
  if (roundCurrency(wallet.availableBalance + delta) < 0) {
    return {
      ok: false,
      error: `Cannot debit ₹${Math.abs(delta)} — available balance is only ₹${wallet.availableBalance}.`,
    };
  }

  const walletTransaction = applyWalletTransaction(db, {
    userId: user.id,
    type: params.type,
    amount: delta,
    grossAmount: Math.abs(delta),
    status: 'Completed',
    source: 'owner_audited_adjustment',
    adminId: params.adminId,
    verificationStatus: 'Owner Audited',
    referenceId: params.referenceId || `ADJ-${Date.now().toString(36).toUpperCase()}`,
    referenceType: params.type.toLowerCase(),
    description: `${params.type}: ${cleanReason}`,
    actor: params.actor,
  });

  db.notifications.unshift({
    id: generateId('not'),
    userId: user.id,
    title: `Wallet Ledger Adjustment — ${delta >= 0 ? `+₹${delta}` : `-₹${Math.abs(delta)}`}`,
    message: `Audited ledger adjustment (${params.type}): ${cleanReason}`,
    type: 'payment',
    readBy: [],
    createdAt: walletTransaction.createdAt,
  });

  return { ok: true, walletTransaction, wallet };
}

export function transitionMatchLifecycle(
  db: BooyahDatabase,
  params: {
    matchId: string;
    toStatus: MatchStatus;
    actor: string;
    note?: string;
  }
): { ok: true; match: TournamentMatch } | { ok: false; error: string; status: number } {
  const match = db.tournament_matches.find((m) => m.id === params.matchId);
  if (!match) return { ok: false, error: 'Match not found.', status: 404 };

  const prevStatus = match.status;
  if (prevStatus === 'Cancelled' && params.toStatus !== 'Cancelled') {
    return { ok: false, error: 'Cancelled match cannot transition directly back to active play.', status: 400 };
  }
  if (prevStatus === 'Completed' && params.toStatus === 'Running') {
    return { ok: false, error: 'Completed match cannot be re-started.', status: 400 };
  }

  const nowIso = new Date().toISOString();
  if (!Array.isArray(match.lifecycleHistory)) match.lifecycleHistory = [];
  match.lifecycleHistory.unshift({
    timestamp: nowIso,
    fromStatus: prevStatus,
    toStatus: params.toStatus,
    actor: params.actor,
    note: params.note?.trim() || null,
  });
  match.status = params.toStatus;
  if (params.toStatus === 'Running' || params.toStatus === 'Live' || params.toStatus === 'In Progress') {
    if (!match.startedAt) match.startedAt = nowIso;
  }
  if (
    params.toStatus === 'Result Pending' ||
    params.toStatus === 'Completed' ||
    params.toStatus === 'Draw' ||
    params.toStatus === 'Cancelled'
  ) {
    if (!match.endedAt) match.endedAt = nowIso;
  }
  match.updatedAt = nowIso;

  return { ok: true, match };
}

export function announceMatchWinnersAndCredit(
  db: BooyahDatabase,
  params: {
    matchId: string;
    registrationId?: string;
    winnerTeamName?: string;
    winnerPlayerUid?: string;
    winnerUserId?: string;
    placementLabel?: string;
    winningAmount: number;
    beneficiaryMode: WinningBeneficiaryMode;
    customSplits?: Array<{ userId: string; amount: number }>;
    isDraw?: boolean;
    drawReason?: string;
    notes?: string;
    adminId: string;
    actor: string;
  }
):
  | {
      ok: true;
      match: TournamentMatch;
      announcement: MatchWinnerAnnouncement;
      allocations: MatchWinningAllocation[];
      walletTransactions: WalletTransaction[];
    }
  | { ok: false; error: string; status: number } {
  const match = db.tournament_matches.find((m) => m.id === params.matchId);
  if (!match) return { ok: false, error: 'Match not found.', status: 404 };
  const tournament = db.tournaments.find((t) => t.id === match.tournamentId);
  if (!tournament) return { ok: false, error: 'Parent tournament not found.', status: 404 };

  const matchCode = match.matchCode || match.id;
  const nowIso = new Date().toISOString();

  if (params.isDraw) {
    const cleanDrawReason = String(params.drawReason || params.notes || '').trim() || 'Match declared Draw by Admin';
    transitionMatchLifecycle(db, {
      matchId: match.id,
      toStatus: 'Draw',
      actor: params.actor,
      note: cleanDrawReason,
    });
    const announcement: MatchWinnerAnnouncement = {
      tournamentName: tournament.title,
      matchId: match.id,
      matchCode,
      mode: tournament.mode,
      status: 'Draw',
      winnerName: 'Match Draw — No Winner',
      winnerPlayerUid: '-',
      winnerUserId: '',
      teamName: 'Draw',
      captainUid: '-',
      winningAmount: 0,
      beneficiaryMode: 'CAPTAIN_FULL',
      confirmedAt: nowIso,
      confirmedBy: params.actor,
      winningCreditStatus: 'Result Confirmed',
      allocationIds: [],
      drawReason: cleanDrawReason,
      notes: params.notes?.trim() || null,
    };
    match.winnerAnnouncement = announcement;
    match.updatedAt = nowIso;
    return { ok: true, match, announcement, allocations: [], walletTransactions: [] };
  }

  const totalPrize = roundCurrency(params.winningAmount);
  if (!Number.isFinite(totalPrize) || totalPrize <= 0) {
    return {
      ok: false,
      status: 400,
      error: 'Winning amount must be greater than ₹0 unless marking the match as Draw.',
    };
  }

  const placementLabel = String(params.placementLabel || '1st Place Winner').trim();
  const allocationKey = `${match.id}::${placementLabel.toLowerCase()}`;

  if (!Array.isArray(db.match_winning_allocations)) {
    db.match_winning_allocations = [];
  }
  const existingAlloc = db.match_winning_allocations.find(
    (a) => a.allocationKey === allocationKey && a.creditStatus !== 'Disputed'
  );
  if (existingAlloc) {
    return {
      ok: false,
      status: 409,
      error: `Duplicate winning credit prevented: ${placementLabel} for ${matchCode} was already awarded & credited (${existingAlloc.id}).`,
    };
  }

  // Resolve registration & winner users
  const reg = params.registrationId
    ? db.registrations.find((r) => r.id === params.registrationId && r.tournamentId === tournament.id)
    : db.registrations.find(
        (r) =>
          r.tournamentId === tournament.id &&
          r.status !== 'Cancelled' &&
          ((params.winnerUserId && r.userId === params.winnerUserId) ||
            (params.winnerTeamName &&
              r.teamName.toLowerCase() === params.winnerTeamName.trim().toLowerCase()))
      );

  let captainUser: User | undefined = params.winnerUserId
    ? db.users.find((u) => u.id === params.winnerUserId && u.role === 'player')
    : undefined;

  if (!captainUser && params.winnerPlayerUid) {
    const cleanUid = params.winnerPlayerUid.trim().toUpperCase();
    captainUser = db.users.find(
      (u) =>
        u.role === 'player' &&
        (u.booyahId.toUpperCase() === cleanUid || u.ffUid === params.winnerPlayerUid?.trim())
    );
  }
  if (!captainUser && reg) {
    captainUser = db.users.find((u) => u.id === reg.userId && u.role === 'player');
  }

  if (!captainUser) {
    return {
      ok: false,
      status: 404,
      error: 'Winner player account could not be resolved. Provide a valid Registration ID, Winner User ID, or Booyah Player UID.',
    };
  }

  const beneficiaryMode: WinningBeneficiaryMode =
    tournament.mode === 'Solo' ? 'CAPTAIN_FULL' : params.beneficiaryMode || 'CAPTAIN_FULL';

  const beneficiaries: Array<{ user: User; shareAmount: number }> = [];

  if (beneficiaryMode === 'CAPTAIN_FULL' || tournament.mode === 'Solo') {
    beneficiaries.push({ user: captainUser, shareAmount: totalPrize });
  } else if (beneficiaryMode === 'CUSTOM_SPLIT') {
    const customList = Array.isArray(params.customSplits) ? params.customSplits : [];
    if (customList.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'CUSTOM_SPLIT mode requires specifying per-player userId and amount shares.',
      };
    }
    let sumShares = 0;
    for (const item of customList) {
      const targetUser = db.users.find((u) => u.id === item.userId && u.role === 'player');
      const amt = roundCurrency(item.amount);
      if (!targetUser || amt <= 0) {
        return {
          ok: false,
          status: 400,
          error: `Invalid custom split entry for userId "${item.userId}".`,
        };
      }
      sumShares = roundCurrency(sumShares + amt);
      beneficiaries.push({ user: targetUser, shareAmount: amt });
    }
    if (Math.abs(sumShares - totalPrize) > 0.01) {
      return {
        ok: false,
        status: 400,
        error: `Custom split shares total ₹${sumShares}, which must match total winning amount ₹${totalPrize}.`,
      };
    }
  } else {
    // EQUAL_SPLIT across registered linked roster users
    const linkedUsers: User[] = [captainUser];
    if (reg) {
      for (const m of reg.roster) {
        const matched =
          (m.userId && db.users.find((u) => u.id === m.userId && u.role === 'player')) ||
          db.users.find((u) => u.role === 'player' && u.ffUid === m.ffUid);
        if (matched && !linkedUsers.some((u) => u.id === matched.id)) {
          linkedUsers.push(matched);
        }
      }
    }
    const count = linkedUsers.length;
    const baseShare = Math.floor((totalPrize * 100) / count) / 100;
    let allocatedSoFar = 0;
    linkedUsers.forEach((u, idx) => {
      const share =
        idx === count - 1 ? roundCurrency(totalPrize - allocatedSoFar) : roundCurrency(baseShare);
      allocatedSoFar = roundCurrency(allocatedSoFar + share);
      beneficiaries.push({ user: u, shareAmount: share });
    });
  }

  const createdAllocations: MatchWinningAllocation[] = [];
  const createdTxs: WalletTransaction[] = [];

  for (const b of beneficiaries) {
    const { wallet } = ensurePlayerIdentityAndWallet(db, b.user);
    const allocId = generateId('win');
    const tx = applyWalletTransaction(db, {
      userId: b.user.id,
      type: 'MATCH_WINNING_CREDIT',
      amount: b.shareAmount,
      grossAmount: b.shareAmount,
      status: 'Completed',
      source: 'match_winner_announcement',
      matchId: match.id,
      matchCode,
      tournamentId: tournament.id,
      adminId: params.adminId,
      verificationStatus: 'Verified',
      referenceId: allocId,
      referenceType: 'match_winning_allocation',
      description: `${tournament.title} · ${matchCode} (${placementLabel}): Credited ₹${b.shareAmount} winning prize`,
      actor: params.actor,
    });

    wallet.totalVerifiedWinning = roundCurrency(wallet.totalVerifiedWinning + b.shareAmount);
    wallet.updatedAt = nowIso;

    const allocation: MatchWinningAllocation = {
      id: allocId,
      allocationKey,
      matchId: match.id,
      matchCode,
      matchTitle: match.title,
      tournamentId: tournament.id,
      tournamentTitle: tournament.title,
      mode: tournament.mode,
      placementLabel,
      beneficiaryMode,
      teamName: reg?.teamName || params.winnerTeamName?.trim() || b.user.ign,
      captainUid: captainUser.booyahId,
      userId: b.user.id,
      booyahId: b.user.booyahId,
      walletId: wallet.walletId,
      playerIgn: b.user.ign,
      awardedAmount: b.shareAmount,
      walletCreditedAmount: b.shareAmount,
      allocatedToWithdrawalAmount: 0,
      externallyPaidAmount: 0,
      remainingUnwithdrawnAmount: b.shareAmount,
      creditStatus: 'Credited to Wallet',
      walletTransactionId: tx.id,
      linkedWithdrawals: [],
      confirmedBy: params.actor,
      confirmedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.match_winning_allocations.unshift(allocation);
    createdAllocations.push(allocation);
    createdTxs.push(tx);

    db.notifications.unshift({
      id: generateId('not'),
      userId: b.user.id,
      title: `Match Winning Credited — ₹${b.shareAmount} (${matchCode})`,
      message: `Congratulations! ₹${b.shareAmount} from ${tournament.title} (${matchCode} · ${placementLabel}) has been credited to your BOOYAH Wallet (${wallet.walletId}).`,
      type: 'payment',
      readBy: [],
      createdAt: nowIso,
    });
  }

  transitionMatchLifecycle(db, {
    matchId: match.id,
    toStatus: 'Completed',
    actor: params.actor,
    note: `Winner announced: ${reg?.teamName || captainUser.ign} (₹${totalPrize})`,
  });

  const announcement: MatchWinnerAnnouncement = {
    tournamentName: tournament.title,
    matchId: match.id,
    matchCode,
    mode: tournament.mode,
    status: 'Completed',
    winnerName: captainUser.ign,
    winnerPlayerUid: captainUser.booyahId,
    winnerUserId: captainUser.id,
    teamName: reg?.teamName || params.winnerTeamName?.trim() || captainUser.ign,
    captainUid: captainUser.booyahId,
    winningAmount: totalPrize,
    beneficiaryMode,
    confirmedAt: nowIso,
    confirmedBy: params.actor,
    winningCreditStatus: 'Credited to Wallet',
    allocationIds: createdAllocations.map((a) => a.id),
    notes: params.notes?.trim() || null,
  };

  if (placementLabel.toLowerCase().includes('1st') || !match.winnerAnnouncement) {
    match.winnerAnnouncement = announcement;
  }
  match.updatedAt = nowIso;

  return {
    ok: true,
    match,
    announcement,
    allocations: createdAllocations,
    walletTransactions: createdTxs,
  };
}

export function reverseMatchWinningAllocations(
  db: BooyahDatabase,
  params: {
    matchId: string;
    reason: string;
    adminId: string;
    actor: string;
  }
):
  | {
      ok: true;
      match: TournamentMatch;
      reversedAllocations: MatchWinningAllocation[];
      walletTransactions: WalletTransaction[];
    }
  | { ok: false; error: string; status: number } {
  const match = db.tournament_matches.find((m) => m.id === params.matchId);
  if (!match) return { ok: false, error: 'Match not found.', status: 404 };
  const cleanReason = String(params.reason || '').trim();
  if (cleanReason.length < 5) {
    return { ok: false, error: 'Reversal reason (minimum 5 characters) is required.', status: 400 };
  }

  const activeAllocs = (db.match_winning_allocations || []).filter(
    (a) => a.matchId === match.id && a.creditStatus !== 'Disputed'
  );
  if (activeAllocs.length === 0) {
    return { ok: false, error: 'No active credited winning allocations found for this match.', status: 404 };
  }

  // Block automated reversal if portion already externally paid out
  for (const alloc of activeAllocs) {
    if (alloc.allocatedToWithdrawalAmount > 0 || alloc.externallyPaidAmount > 0) {
      return {
        ok: false,
        status: 409,
        error: `Cannot reverse allocation ${alloc.id} (${alloc.booyahId}) because ₹${alloc.allocatedToWithdrawalAmount + alloc.externallyPaidAmount} is already allocated or paid in a withdrawal. Reject pending withdrawal or apply manual Owner adjustment first.`,
      };
    }
    const user = db.users.find((u) => u.id === alloc.userId);
    const { wallet } = user ? ensurePlayerIdentityAndWallet(db, user) : { wallet: null };
    if (!wallet || roundCurrency(wallet.availableBalance) < roundCurrency(alloc.walletCreditedAmount)) {
      return {
        ok: false,
        status: 409,
        error: `Player ${alloc.booyahId} available balance is lower than ₹${alloc.walletCreditedAmount}; apply manual Owner adjustment or Security Hold instead.`,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const txs: WalletTransaction[] = [];

  for (const alloc of activeAllocs) {
    const user = db.users.find((u) => u.id === alloc.userId)!;
    const { wallet } = ensurePlayerIdentityAndWallet(db, user);
    const revAmt = roundCurrency(alloc.walletCreditedAmount);
    const tx = applyWalletTransaction(db, {
      userId: user.id,
      type: 'REVERSAL',
      amount: -revAmt,
      grossAmount: revAmt,
      status: 'Completed',
      source: 'match_winner_reversal',
      matchId: match.id,
      matchCode: alloc.matchCode,
      tournamentId: alloc.tournamentId,
      adminId: params.adminId,
      verificationStatus: 'Owner Reversed',
      referenceId: alloc.id,
      referenceType: 'match_winning_reversal',
      description: `Reversed winning credit for ${alloc.matchCode} (${alloc.placementLabel}): ${cleanReason}`,
      actor: params.actor,
    });
    wallet.totalVerifiedWinning = Math.max(0, roundCurrency(wallet.totalVerifiedWinning - revAmt));
    wallet.updatedAt = nowIso;

    alloc.creditStatus = 'Disputed';
    alloc.remainingUnwithdrawnAmount = 0;
    alloc.updatedAt = nowIso;
    txs.push(tx);

    db.notifications.unshift({
      id: generateId('not'),
      userId: user.id,
      title: `Match Winning Reversed — ${alloc.matchCode}`,
      message: `₹${revAmt} winning credit for ${alloc.matchCode} (${alloc.placementLabel}) was reversed by Project Owner: ${cleanReason}`,
      type: 'warning',
      readBy: [],
      createdAt: nowIso,
    });
  }

  transitionMatchLifecycle(db, {
    matchId: match.id,
    toStatus: 'Disputed',
    actor: params.actor,
    note: `Winning credit reversed: ${cleanReason}`,
  });
  match.winnerAnnouncement = null;
  match.updatedAt = nowIso;

  return {
    ok: true,
    match,
    reversedAllocations: activeAllocs,
    walletTransactions: txs,
  };
}

export function createRefundRequest(
  db: BooyahDatabase,
  params: {
    userId: string;
    userIgn: string;
    registrationId: string;
    tournamentId: string;
    tournamentTitle: string;
    paymentId: string | null;
    amount: number;
    reason: string;
  }
): RefundRequest {
  if (!Array.isArray(db.refund_requests)) {
    db.refund_requests = [];
  }
  const existing = db.refund_requests.find(
    (r) => r.registrationId === params.registrationId && r.status !== 'Rejected'
  );
  if (existing) {
    return existing;
  }

  const nowIso = new Date().toISOString();
  const refund: RefundRequest = {
    id: generateId('rfd'),
    userId: params.userId,
    userIgn: params.userIgn,
    registrationId: params.registrationId,
    tournamentId: params.tournamentId,
    tournamentTitle: params.tournamentTitle,
    paymentId: params.paymentId,
    amount: Math.max(0, roundCurrency(params.amount)),
    reason: params.reason.trim().slice(0, 280),
    status: 'Pending',
    adminNote: null,
    reviewedBy: null,
    reviewedAt: null,
    walletTransactionId: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.refund_requests.unshift(refund);
  return refund;
}

export function approveRefundRequest(
  db: BooyahDatabase,
  refundId: string,
  adminActor: string,
  adminNote?: string
): { ok: true; refund: RefundRequest; walletTransaction: WalletTransaction | null } | { ok: false; error: string } {
  if (!Array.isArray(db.refund_requests)) db.refund_requests = [];
  const refund = db.refund_requests.find((r) => r.id === refundId);
  if (!refund) return { ok: false, error: 'Refund request not found.' };
  if (refund.status !== 'Pending') {
    return { ok: false, error: `Refund request is already ${refund.status}.` };
  }

  const nowIso = new Date().toISOString();
  let walletTx: WalletTransaction | null = null;
  if (refund.amount > 0) {
    const user = db.users.find((u) => u.id === refund.userId);
    if (user) {
      const { wallet } = ensurePlayerIdentityAndWallet(db, user);
      wallet.totalRefunds = roundCurrency(wallet.totalRefunds + refund.amount);
    }
    walletTx = applyWalletTransaction(db, {
      userId: refund.userId,
      type: 'ENTRY_FEE_REFUND',
      amount: refund.amount,
      grossAmount: refund.amount,
      status: 'Completed',
      source: 'admin_refund_approval',
      tournamentId: refund.tournamentId,
      adminId: adminActor,
      verificationStatus: 'Verified',
      referenceId: refund.id,
      referenceType: 'refund_request',
      description: `Admin-approved refund for ${refund.tournamentTitle} (Registration ${refund.registrationId})`,
      actor: adminActor,
    });
  }

  if (refund.paymentId) {
    const payment = db.payments.find((p) => p.id === refund.paymentId);
    if (payment) {
      payment.status = 'Refunded';
      payment.adminNote = adminNote?.trim() || `Refund approved (${refund.id}) by ${adminActor}`;
      payment.updatedAt = nowIso;
      if (!Array.isArray(payment.verificationHistory)) payment.verificationHistory = [];
      payment.verificationHistory.unshift({
        timestamp: nowIso,
        status: 'Refunded',
        actor: adminActor,
        note: payment.adminNote,
      });
    }
  }

  const reg = db.registrations.find((r) => r.id === refund.registrationId);
  if (reg && reg.paymentStatus !== 'Free') {
    reg.paymentStatus = 'Refunded';
  }

  refund.status = 'Approved';
  refund.adminNote = adminNote?.trim() || 'Refund approved and credited to player wallet.';
  refund.reviewedBy = adminActor;
  refund.reviewedAt = nowIso;
  refund.walletTransactionId = walletTx?.id || null;
  refund.updatedAt = nowIso;

  db.notifications.unshift({
    id: generateId('not'),
    userId: refund.userId,
    title: `Refund Approved — ₹${refund.amount}`,
    message: `Your refund request for "${refund.tournamentTitle}" (₹${refund.amount}) was approved by Admin and credited to your BOOYAH Wallet.`,
    type: 'payment',
    readBy: [],
    createdAt: nowIso,
  });

  return { ok: true, refund, walletTransaction: walletTx };
}

export function rejectRefundRequest(
  db: BooyahDatabase,
  refundId: string,
  adminActor: string,
  adminNote: string
): { ok: true; refund: RefundRequest } | { ok: false; error: string } {
  if (!Array.isArray(db.refund_requests)) db.refund_requests = [];
  const refund = db.refund_requests.find((r) => r.id === refundId);
  if (!refund) return { ok: false, error: 'Refund request not found.' };
  if (refund.status !== 'Pending') {
    return { ok: false, error: `Refund request is already ${refund.status}.` };
  }

  const nowIso = new Date().toISOString();
  refund.status = 'Rejected';
  refund.adminNote = adminNote.trim().slice(0, 280);
  refund.reviewedBy = adminActor;
  refund.reviewedAt = nowIso;
  refund.updatedAt = nowIso;

  db.notifications.unshift({
    id: generateId('not'),
    userId: refund.userId,
    title: `Refund Request Update — ${refund.tournamentTitle}`,
    message: `Your refund request (₹${refund.amount}) was declined: ${refund.adminNote}`,
    type: 'warning',
    readBy: [],
    createdAt: nowIso,
  });

  return { ok: true, refund };
}

export function requestWithdrawal(
  db: BooyahDatabase,
  params: {
    userId: string;
    amount: number;
    method?: WithdrawalMethod;
    upiId?: string;
    bankDetails?: WithdrawalBankDetails | null;
    linkedAllocationIds?: string[];
  }
): { ok: true; withdrawal: WithdrawalRequest; walletTransaction: WalletTransaction } | { ok: false; error: string; status?: number } {
  const user = db.users.find((u) => u.id === params.userId);
  if (!user) return { ok: false, error: 'Player account not found.', status: 404 };
  const { wallet } = ensurePlayerIdentityAndWallet(db, user);

  if (user.status === 'suspended' || wallet.securityStatus !== 'ACTIVE') {
    return {
      ok: false,
      status: 403,
      error: `Withdrawals are blocked: wallet security status is ${wallet.securityStatus}${wallet.securityReason ? ` (${wallet.securityReason})` : ''}.`,
    };
  }

  const recon = computeUserWalletReconciliation(db, user.id);
  if (recon && !recon.healthy) {
    return {
      ok: false,
      status: 403,
      error: 'Wallet ledger reconciliation check flagged an inconsistency. Contact Support for review.',
    };
  }

  const amount = roundCurrency(params.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 50000) {
    return {
      ok: false,
      status: 400,
      error: 'Withdrawal amount must be greater than ₹0 and up to ₹50,000.',
    };
  }

  const method: WithdrawalMethod =
    params.method || (params.bankDetails ? 'Bank' : 'UPI');
  let cleanUpi = '';
  let cleanBank: WithdrawalBankDetails | null = null;

  if (method === 'UPI') {
    cleanUpi = String(params.upiId || '').trim();
    if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(cleanUpi)) {
      return {
        ok: false,
        status: 400,
        error: 'Valid UPI ID (e.g. player@upi) is required.',
      };
    }
  } else {
    const bd = params.bankDetails;
    if (!bd) {
      return { ok: false, status: 400, error: 'Bank account details are required for Bank withdrawal.' };
    }
    const holder = String(bd.accountHolderName || '').trim();
    const acct = String(bd.accountNumber || '').replace(/\s+/g, '');
    const ifsc = String(bd.ifscCode || '').trim().toUpperCase();
    const bankName = String(bd.bankName || '').trim();

    if (holder.length < 2 || holder.length > 80) {
      return { ok: false, status: 400, error: 'Valid account holder name is required.' };
    }
    if (!/^\d{9,18}$/.test(acct)) {
      return { ok: false, status: 400, error: 'Bank account number must be 9 to 18 numeric digits.' };
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      return { ok: false, status: 400, error: 'Valid 11-character IFSC code (e.g. SBIN0001234) is required.' };
    }
    if (bankName.length < 2 || bankName.length > 80) {
      return { ok: false, status: 400, error: 'Bank name is required.' };
    }
    cleanBank = {
      accountHolderName: holder,
      accountNumber: acct,
      ifscCode: ifsc,
      bankName,
    };
  }

  if (roundCurrency(wallet.availableBalance) < amount) {
    return {
      ok: false,
      status: 400,
      error: `Insufficient wallet balance (available ₹${wallet.availableBalance}).`,
    };
  }

  if (!Array.isArray(db.withdrawal_requests)) {
    db.withdrawal_requests = [];
  }

  // Block duplicate rapid identical withdrawal while an active pending one exists
  const maskedDest = formatMaskedWithdrawalDestination(method, cleanUpi, cleanBank);
  const dupActive = db.withdrawal_requests.find(
    (w) =>
      w.userId === user.id &&
      (w.status === 'Pending' || w.status === 'Approved' || w.status === 'Under Review') &&
      w.amount === amount &&
      (w.maskedDestination === maskedDest || (cleanUpi && w.upiId === cleanUpi)) &&
      Date.now() - new Date(w.createdAt).getTime() < 60_000
  );
  if (dupActive) {
    return {
      ok: false,
      status: 409,
      error: `Duplicate withdrawal blocked: an identical request (${dupActive.withdrawalCode || dupActive.id}) was just submitted.`,
    };
  }

  const withdrawalId = generateId('wd');
  const withdrawalCode = `WD-${String((db.withdrawal_requests.length || 0) + 1001).padStart(5, '0')}`;
  const nowIso = new Date().toISOString();

  // Allocate against unwithdrawn MatchWinningAllocation records (explicit order or FIFO oldest first)
  if (!Array.isArray(db.match_winning_allocations)) {
    db.match_winning_allocations = [];
  }
  const unwithdrawnCandidates = db.match_winning_allocations
    .filter((a) => a.userId === user.id && roundCurrency(a.remainingUnwithdrawnAmount) > 0)
    .sort((a, b) => {
      if (params.linkedAllocationIds?.length) {
        const aIdx = params.linkedAllocationIds.indexOf(a.id);
        const bIdx = params.linkedAllocationIds.indexOf(b.id);
        if (aIdx !== -1 || bIdx !== -1) {
          return (aIdx === -1 ? 9999 : aIdx) - (bIdx === -1 ? 9999 : bIdx);
        }
      }
      return new Date(a.confirmedAt).getTime() - new Date(b.confirmedAt).getTime();
    });

  let remainingToAllocate = amount;
  const linkedMatchAllocations: NonNullable<WithdrawalRequest['linkedMatchAllocations']> = [];
  for (const alloc of unwithdrawnCandidates) {
    if (remainingToAllocate <= 0.009) break;
    const take = Math.min(roundCurrency(alloc.remainingUnwithdrawnAmount), remainingToAllocate);
    if (take <= 0) continue;
    alloc.allocatedToWithdrawalAmount = roundCurrency(alloc.allocatedToWithdrawalAmount + take);
    alloc.remainingUnwithdrawnAmount = roundCurrency(alloc.remainingUnwithdrawnAmount - take);
    alloc.creditStatus = 'Partially Allocated to Withdrawal';
    alloc.linkedWithdrawals.push({
      withdrawalId,
      withdrawalCode,
      amount: take,
      stage: 'Reserved',
      allocatedAt: nowIso,
    });
    alloc.updatedAt = nowIso;

    linkedMatchAllocations.push({
      allocationId: alloc.id,
      matchId: alloc.matchId,
      matchCode: alloc.matchCode,
      tournamentTitle: alloc.tournamentTitle,
      allocatedAmount: take,
    });
    remainingToAllocate = roundCurrency(remainingToAllocate - take);
  }

  const walletTransaction = applyWalletTransaction(db, {
    userId: user.id,
    type: 'WITHDRAWAL_RESERVATION',
    amount: -amount,
    grossAmount: amount,
    status: 'Reserved',
    source: `withdrawal_request:${method}`,
    verificationStatus: 'Pending Admin Payout',
    referenceId: withdrawalId,
    referenceType: 'withdrawal_request',
    description: `Reserved ₹${amount} for ${method} withdrawal (${maskedDest}) [${withdrawalCode}]`,
    actor: user.ign,
  });

  wallet.pendingWithdrawalBalance = roundCurrency(wallet.pendingWithdrawalBalance + amount);
  wallet.updatedAt = nowIso;

  const withdrawal: WithdrawalRequest = {
    id: withdrawalId,
    withdrawalCode,
    userId: user.id,
    booyahId: user.booyahId,
    walletId: wallet.walletId,
    userIgn: user.ign,
    amount,
    method,
    upiId: cleanUpi,
    bankDetails: cleanBank,
    maskedDestination: maskedDest,
    status: 'Pending',
    stage: 'Reserved',
    stageHistory: [
      {
        timestamp: nowIso,
        stage: 'Requested',
        actor: user.ign,
        note: `Submitted ${method} withdrawal request for ₹${amount}`,
      },
      {
        timestamp: nowIso,
        stage: 'Reserved',
        actor: 'wallet_engine',
        note: `₹${amount} moved from Available Balance to Pending Withdrawal Balance`,
      },
    ],
    linkedMatchAllocations,
    transactionRef: null,
    payoutProofData: null,
    payoutProofNote: null,
    adminNote: null,
    reviewedBy: null,
    reviewedAt: null,
    paidBy: null,
    paidAt: null,
    walletTransactionId: walletTransaction.id,
    settlementTransactionId: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.withdrawal_requests.unshift(withdrawal);
  return { ok: true, withdrawal, walletTransaction };
}

export function processWithdrawalRequest(
  db: BooyahDatabase,
  withdrawalId: string,
  decision: 'Under Review' | 'Approved' | 'Payout Processing' | 'Paid' | 'Rejected',
  adminActor: string,
  options?: {
    transactionRef?: string;
    adminNote?: string;
    payoutProofData?: string | null;
    payoutProofNote?: string | null;
  }
): { ok: true; withdrawal: WithdrawalRequest; walletTransaction?: WalletTransaction } | { ok: false; error: string } {
  if (!Array.isArray(db.withdrawal_requests)) db.withdrawal_requests = [];
  const wr = db.withdrawal_requests.find((w) => w.id === withdrawalId);
  if (!wr) return { ok: false, error: 'Withdrawal request not found.' };
  if (wr.status === 'Paid' || wr.status === 'Rejected') {
    return { ok: false, error: `Withdrawal request is already finalized (${wr.status}).` };
  }

  const user = db.users.find((u) => u.id === wr.userId);
  const wallet = user ? ensurePlayerIdentityAndWallet(db, user).wallet : null;
  const nowIso = new Date().toISOString();
  let resultTx: WalletTransaction | undefined;

  if (decision === 'Paid') {
    const cleanRef = String(options?.transactionRef || wr.transactionRef || '').trim();
    const cleanProofNote = String(
      options?.payoutProofNote || options?.adminNote || wr.payoutProofNote || ''
    ).trim();
    const hasProofImg = Boolean(options?.payoutProofData || wr.payoutProofData);
    if (cleanRef.length < 4) {
      return {
        ok: false,
        error: 'External payout Transaction / UTR / Bank Reference (min 4 characters) is required before marking Paid.',
      };
    }
    if (!hasProofImg && cleanProofNote.length < 4) {
      return {
        ok: false,
        error: 'External payout proof (receipt screenshot or verification note min 4 characters) is required before marking Paid.',
      };
    }

    if (wallet) {
      const releasePending = Math.min(roundCurrency(wallet.pendingWithdrawalBalance), wr.amount);
      wallet.pendingWithdrawalBalance = roundCurrency(wallet.pendingWithdrawalBalance - releasePending);
      wallet.totalCompletedWithdrawals = roundCurrency(wallet.totalCompletedWithdrawals + wr.amount);
      wallet.updatedAt = nowIso;
    }

    resultTx = applyWalletTransaction(db, {
      userId: wr.userId,
      type: 'WITHDRAWAL_PAID',
      amount: 0,
      grossAmount: wr.amount,
      allowZeroAvailableDelta: true,
      status: 'Completed',
      source: 'admin_external_payout',
      adminId: adminActor,
      verificationStatus: 'Paid',
      referenceId: wr.id,
      referenceType: 'withdrawal_payout',
      description: `External payout ₹${wr.amount} settled via ${wr.method || 'UPI'} (${wr.maskedDestination || maskUpiId(wr.upiId)}) [Ref: ${cleanRef}]`,
      actor: adminActor,
    });

    // Finalize linked match allocations
    for (const link of wr.linkedMatchAllocations || []) {
      const alloc = (db.match_winning_allocations || []).find((a) => a.id === link.allocationId);
      if (alloc) {
        alloc.externallyPaidAmount = roundCurrency(alloc.externallyPaidAmount + link.allocatedAmount);
        alloc.creditStatus =
          roundCurrency(alloc.remainingUnwithdrawnAmount) <= 0.01 &&
          roundCurrency(alloc.externallyPaidAmount) >= roundCurrency(alloc.walletCreditedAmount) - 0.01
            ? 'Fully Withdrawn'
            : 'Partially Allocated to Withdrawal';
        const lw = alloc.linkedWithdrawals.find((x) => x.withdrawalId === wr.id);
        if (lw) lw.stage = 'Paid';
        alloc.updatedAt = nowIso;
      }
    }

    wr.status = 'Paid';
    wr.stage = 'Paid';
    wr.transactionRef = cleanRef;
    if (options?.payoutProofData !== undefined) wr.payoutProofData = options.payoutProofData;
    wr.payoutProofNote = cleanProofNote || wr.payoutProofNote || null;
    wr.paidBy = adminActor;
    wr.paidAt = nowIso;
    wr.settlementTransactionId = resultTx.id;
  } else if (decision === 'Rejected') {
    const cleanReason =
      String(options?.adminNote || '').trim() || 'Withdrawal rejected by Admin';

    if (wallet) {
      const releasePending = Math.min(roundCurrency(wallet.pendingWithdrawalBalance), wr.amount);
      wallet.pendingWithdrawalBalance = roundCurrency(wallet.pendingWithdrawalBalance - releasePending);
      wallet.updatedAt = nowIso;
    }

    resultTx = applyWalletTransaction(db, {
      userId: wr.userId,
      type: 'WITHDRAWAL_REFUND',
      amount: wr.amount,
      grossAmount: wr.amount,
      status: 'Completed',
      source: 'withdrawal_rejected_return',
      adminId: adminActor,
      verificationStatus: 'Returned',
      referenceId: wr.id,
      referenceType: 'withdrawal_rejected',
      description: `Withdrawal ${wr.withdrawalCode || wr.id} rejected (${cleanReason}); ₹${wr.amount} returned to Available Balance`,
      actor: adminActor,
    });

    // Release allocated match winning portions back to unwithdrawn pool
    for (const link of wr.linkedMatchAllocations || []) {
      const alloc = (db.match_winning_allocations || []).find((a) => a.id === link.allocationId);
      if (alloc) {
        alloc.allocatedToWithdrawalAmount = roundCurrency(
          Math.max(0, alloc.allocatedToWithdrawalAmount - link.allocatedAmount)
        );
        alloc.remainingUnwithdrawnAmount = roundCurrency(
          Math.min(alloc.walletCreditedAmount, alloc.remainingUnwithdrawnAmount + link.allocatedAmount)
        );
        alloc.creditStatus =
          alloc.allocatedToWithdrawalAmount > 0.01
            ? 'Partially Allocated to Withdrawal'
            : 'Credited to Wallet';
        const lw = alloc.linkedWithdrawals.find((x) => x.withdrawalId === wr.id);
        if (lw) lw.stage = 'Returned';
        alloc.updatedAt = nowIso;
      }
    }

    wr.status = 'Rejected';
    wr.stage = 'Rejected';
  } else if (decision === 'Under Review') {
    wr.status = 'Under Review';
    wr.stage = 'Under Review';
  } else if (decision === 'Approved') {
    wr.status = 'Approved';
    wr.stage = 'Approved';
  } else if (decision === 'Payout Processing') {
    wr.status = 'Approved';
    wr.stage = 'Payout Processing';
  }

  if (options?.transactionRef?.trim()) wr.transactionRef = options.transactionRef.trim();
  wr.adminNote = options?.adminNote?.trim() || `Marked ${decision} by ${adminActor}`;
  wr.reviewedBy = adminActor;
  wr.reviewedAt = nowIso;
  wr.updatedAt = nowIso;

  if (!Array.isArray(wr.stageHistory)) wr.stageHistory = [];
  const nextStage: WithdrawalStage = wr.stage || (decision as WithdrawalStage);
  wr.stageHistory.push({
    timestamp: nowIso,
    stage: nextStage,
    actor: adminActor,
    note: wr.adminNote,
  });
  if (decision === 'Rejected') {
    wr.stageHistory.push({
      timestamp: nowIso,
      stage: 'Returned',
      actor: 'wallet_engine',
      note: `₹${wr.amount} credited back to player Available Balance`,
    });
  }

  db.notifications.unshift({
    id: generateId('not'),
    userId: wr.userId,
    title:
      decision === 'Paid'
        ? `Withdrawal Paid — ₹${wr.amount}`
        : decision === 'Rejected'
          ? `Withdrawal Rejected — ₹${wr.amount} Returned`
          : `Withdrawal ${decision} — ₹${wr.amount}`,
    message:
      decision === 'Paid'
        ? `₹${wr.amount} payout (${wr.maskedDestination || wr.upiId}) completed.${wr.transactionRef ? ` Ref: ${wr.transactionRef}` : ''}`
        : decision === 'Rejected'
          ? `Your withdrawal request was declined (${wr.adminNote}). ₹${wr.amount} has been returned to your Available Balance.`
          : `Your withdrawal request (${wr.withdrawalCode || wr.id}) for ₹${wr.amount} is now ${nextStage}.`,
    type: decision === 'Rejected' ? 'warning' : 'payment',
    readBy: [],
    createdAt: nowIso,
  });

  return { ok: true, withdrawal: wr, walletTransaction: resultTx };
}

export function computeMatchUnpaidWinningReport(db: BooyahDatabase): {
  totalMatchesWithWinnings: number;
  totalAwarded: number;
  totalCreditedToWallets: number;
  totalAllocatedToWithdrawals: number;
  totalExternallyPaid: number;
  totalRemainingUnwithdrawn: number;
  matches: Array<{
    matchId: string;
    matchCode: string;
    matchTitle: string;
    tournamentId: string;
    tournamentTitle: string;
    awardedAmount: number;
    walletCreditedAmount: number;
    allocatedToWithdrawalAmount: number;
    externallyPaidAmount: number;
    remainingUnwithdrawnAmount: number;
    statusLabel: string;
    players: Array<{
      allocationId: string;
      userId: string;
      booyahId: string;
      playerIgn: string;
      awardedAmount: number;
      remainingUnwithdrawnAmount: number;
      creditStatus: WinningAllocationStatus;
    }>;
  }>;
} {
  const allocations = db.match_winning_allocations || [];
  const byMatch = new Map<
    string,
    {
      matchId: string;
      matchCode: string;
      matchTitle: string;
      tournamentId: string;
      tournamentTitle: string;
      awardedAmount: number;
      walletCreditedAmount: number;
      allocatedToWithdrawalAmount: number;
      externallyPaidAmount: number;
      remainingUnwithdrawnAmount: number;
      players: Array<{
        allocationId: string;
        userId: string;
        booyahId: string;
        playerIgn: string;
        awardedAmount: number;
        remainingUnwithdrawnAmount: number;
        creditStatus: WinningAllocationStatus;
      }>;
    }
  >();

  for (const a of allocations) {
    let bucket = byMatch.get(a.matchId);
    if (!bucket) {
      bucket = {
        matchId: a.matchId,
        matchCode: a.matchCode,
        matchTitle: a.matchTitle,
        tournamentId: a.tournamentId,
        tournamentTitle: a.tournamentTitle,
        awardedAmount: 0,
        walletCreditedAmount: 0,
        allocatedToWithdrawalAmount: 0,
        externallyPaidAmount: 0,
        remainingUnwithdrawnAmount: 0,
        players: [],
      };
      byMatch.set(a.matchId, bucket);
    }
    bucket.awardedAmount = roundCurrency(bucket.awardedAmount + a.awardedAmount);
    bucket.walletCreditedAmount = roundCurrency(bucket.walletCreditedAmount + a.walletCreditedAmount);
    bucket.allocatedToWithdrawalAmount = roundCurrency(
      bucket.allocatedToWithdrawalAmount + a.allocatedToWithdrawalAmount
    );
    bucket.externallyPaidAmount = roundCurrency(bucket.externallyPaidAmount + a.externallyPaidAmount);
    bucket.remainingUnwithdrawnAmount = roundCurrency(
      bucket.remainingUnwithdrawnAmount + a.remainingUnwithdrawnAmount
    );
    bucket.players.push({
      allocationId: a.id,
      userId: a.userId,
      booyahId: a.booyahId,
      playerIgn: a.playerIgn,
      awardedAmount: a.awardedAmount,
      remainingUnwithdrawnAmount: a.remainingUnwithdrawnAmount,
      creditStatus: a.creditStatus,
    });
  }

  const matches = Array.from(byMatch.values()).map((m) => ({
    ...m,
    statusLabel:
      m.remainingUnwithdrawnAmount <= 0.01 && m.externallyPaidAmount >= m.walletCreditedAmount - 0.01
        ? 'Fully Withdrawn Externally'
        : m.remainingUnwithdrawnAmount <= 0.01
          ? 'Withdrawal Pending Settlement'
          : m.externallyPaidAmount > 0 || m.allocatedToWithdrawalAmount > 0
            ? 'Partially Unwithdrawn'
            : 'Unwithdrawn in Player Wallet',
  }));

  return {
    totalMatchesWithWinnings: matches.length,
    totalAwarded: roundCurrency(matches.reduce((s, m) => s + m.awardedAmount, 0)),
    totalCreditedToWallets: roundCurrency(matches.reduce((s, m) => s + m.walletCreditedAmount, 0)),
    totalAllocatedToWithdrawals: roundCurrency(
      matches.reduce((s, m) => s + m.allocatedToWithdrawalAmount, 0)
    ),
    totalExternallyPaid: roundCurrency(matches.reduce((s, m) => s + m.externallyPaidAmount, 0)),
    totalRemainingUnwithdrawn: roundCurrency(
      matches.reduce((s, m) => s + m.remainingUnwithdrawnAmount, 0)
    ),
    matches,
  };
}

export function detectDuplicateUtrReferences(db: BooyahDatabase): {
  duplicatePaymentIds: Set<string>;
  groups: Array<{ utr: string; paymentIds: string[]; count: number }>;
} {
  const byUtr = new Map<string, string[]>();
  for (const p of db.payments) {
    if (p.type === 'Refund' || p.type === 'Prize Payout') continue;
    const utr = String(p.transactionRef || '').trim().toUpperCase();
    if (!utr || utr.startsWith('FREE_') || utr.startsWith('MANUAL_') || utr.startsWith('WALPAY-')) continue;
    const list = byUtr.get(utr) || [];
    list.push(p.id);
    byUtr.set(utr, list);
  }
  const duplicatePaymentIds = new Set<string>();
  const groups: Array<{ utr: string; paymentIds: string[]; count: number }> = [];
  for (const [utr, paymentIds] of byUtr.entries()) {
    if (paymentIds.length > 1) {
      groups.push({ utr, paymentIds, count: paymentIds.length });
      for (const id of paymentIds) duplicatePaymentIds.add(id);
    }
  }
  return { duplicatePaymentIds, groups };
}

export function computeFinancialReconciliation(db: BooyahDatabase): FinancialReconciliationSummary {
  const nowMs = Date.now();
  const h12 = 12 * 3600_000;
  const h24 = 24 * 3600_000;

  let totalEntryFeesVerified = 0;
  let pendingPaymentsCount = 0;
  let pendingPaymentsAmount = 0;
  let pendingOver12hCount = 0;
  let pendingOver24hCount = 0;
  let totalWalletTopupsVerified = 0;

  for (const p of db.payments) {
    if (p.type === 'Entry Fee' && p.status === 'Verified') {
      totalEntryFeesVerified += Number(p.amount || 0);
    }
    if (p.type === 'Wallet Top-up' && p.status === 'Verified') {
      totalWalletTopupsVerified += Number(p.amount || 0);
    }
    if (p.status === 'Pending') {
      pendingPaymentsCount++;
      pendingPaymentsAmount += Number(p.amount || 0);
      const ageMs = nowMs - new Date(p.createdAt || 0).getTime();
      if (Number.isFinite(ageMs)) {
        if (ageMs >= h24) pendingOver24hCount++;
        else if (ageMs >= h12) pendingOver12hCount++;
      }
    }
  }

  const dupInfo = detectDuplicateUtrReferences(db);
  const refunds = db.refund_requests || [];
  let pendingRefundsCount = 0;
  let pendingRefundsAmount = 0;
  let totalRefundsApprovedAmount = 0;
  for (const r of refunds) {
    if (r.status === 'Pending') {
      pendingRefundsCount++;
      pendingRefundsAmount += Number(r.amount || 0);
    } else if (r.status === 'Approved') {
      totalRefundsApprovedAmount += Number(r.amount || 0);
    }
  }

  const totalPrizesDistributed = (db.prize_distributions || [])
    .filter((d) => d.status === 'Distributed')
    .reduce((acc, d) => acc + Number(d.amount || 0), 0);

  const withdrawals = db.withdrawal_requests || [];
  let totalWithdrawalsPaid = 0;
  let pendingWithdrawalsCount = 0;
  let pendingWithdrawalsAmount = 0;
  for (const w of withdrawals) {
    if (w.status === 'Paid') totalWithdrawalsPaid += Number(w.amount || 0);
    if (w.status === 'Pending' || w.status === 'Approved' || w.status === 'Under Review') {
      pendingWithdrawalsCount++;
      pendingWithdrawalsAmount += Number(w.amount || 0);
    }
  }

  const totalPlayerWalletLiability = roundCurrency(
    db.users.reduce((acc, u) => acc + Number(u.walletBalance || 0), 0)
  );

  const txs = db.wallet_transactions || [];
  const ledgerNetWalletBalance = roundCurrency(
    txs.reduce((acc, t) => acc + Number(t.amount || 0), 0)
  );

  let walletDiscrepancyAmount = 0;
  const userTxGroups = new Map<string, WalletTransaction[]>();
  for (const t of txs) {
    const arr = userTxGroups.get(t.userId) || [];
    arr.push(t);
    userTxGroups.set(t.userId, arr);
    if (Math.abs(roundCurrency(t.balanceBefore + t.amount) - roundCurrency(t.balanceAfter)) > 0.01) {
      walletDiscrepancyAmount += Math.abs(t.balanceBefore + t.amount - t.balanceAfter);
    }
  }
  for (const [uid, arr] of userTxGroups.entries()) {
    const usr = db.users.find((u) => u.id === uid);
    if (!usr) continue;
    const latest = arr[0];
    if (latest && Math.abs(roundCurrency(latest.balanceAfter) - roundCurrency(usr.walletBalance || 0)) > 0.01) {
      walletDiscrepancyAmount += Math.abs(latest.balanceAfter - Number(usr.walletBalance || 0));
    }
  }
  walletDiscrepancyAmount = roundCurrency(walletDiscrepancyAmount);

  const totalAdminFundingAmount = roundCurrency(
    (db.admin_fundings || []).reduce((acc, f) => acc + Number(f.amount || 0), 0)
  );
  const matchAllocations = db.match_winning_allocations || [];
  const totalMatchWinningCredited = roundCurrency(
    matchAllocations.reduce((acc, a) => acc + Number(a.walletCreditedAmount || 0), 0)
  );
  const totalUnwithdrawnWinningLiability = roundCurrency(
    matchAllocations.reduce((acc, a) => acc + Number(a.remainingUnwithdrawnAmount || 0), 0)
  );
  const walletsList = db.wallets || [];
  const totalReservedEntryBalance = roundCurrency(
    walletsList.reduce((acc, w) => acc + Number(w.reservedEntryBalance || 0), 0)
  );
  const totalPendingWithdrawalBalance = roundCurrency(
    walletsList.reduce((acc, w) => acc + Number(w.pendingWithdrawalBalance || 0), 0)
  );
  const totalSecurityHoldBalance = roundCurrency(
    walletsList.reduce((acc, w) => acc + Number(w.securityHoldAmount || 0), 0)
  );

  return {
    checkedAt: new Date().toISOString(),
    totalEntryFeesVerified: roundCurrency(totalEntryFeesVerified),
    pendingPaymentsCount,
    pendingPaymentsAmount: roundCurrency(pendingPaymentsAmount),
    pendingOver12hCount,
    pendingOver24hCount,
    duplicateUtrCount: dupInfo.groups.length,
    totalRefundsRequested: refunds.length,
    pendingRefundsCount,
    pendingRefundsAmount: roundCurrency(pendingRefundsAmount),
    totalRefundsApprovedAmount: roundCurrency(totalRefundsApprovedAmount),
    totalPrizesDistributed: roundCurrency(totalPrizesDistributed),
    totalWalletTopupsVerified: roundCurrency(totalWalletTopupsVerified),
    totalAdminFundingAmount,
    totalMatchWinningCredited,
    totalUnwithdrawnWinningLiability,
    totalReservedEntryBalance,
    totalPendingWithdrawalBalance,
    totalSecurityHoldBalance,
    totalWithdrawalsPaid: roundCurrency(totalWithdrawalsPaid),
    pendingWithdrawalsCount,
    pendingWithdrawalsAmount: roundCurrency(pendingWithdrawalsAmount),
    totalPlayerWalletLiability,
    ledgerNetWalletBalance,
    walletDiscrepancyAmount,
    reconciliationHealthy: walletDiscrepancyAmount === 0,
  };
}
