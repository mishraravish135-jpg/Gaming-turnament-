import { ensurePlayerIdentityAndWallet, generateId } from './db.ts';
import { computeUserWalletReconciliation, detectDuplicateUtrReferences } from './finance.ts';
import type {
  BooyahDatabase,
  WalletFraudAlert,
  WalletFraudAlertSeverity,
} from './types.ts';

interface CandidateAlert {
  dedupeKey: string;
  userId: string;
  booyahId: string;
  walletId: string;
  playerIgn: string;
  severity: WalletFraudAlertSeverity;
  category: WalletFraudAlert['category'];
  title: string;
  detail: string;
  recommendedAction: WalletFraudAlert['recommendedAction'];
}

/**
 * Strictly READ-ONLY AI Fraud Detection & Anomaly Monitor.
 * Never alters wallet balances, never writes ledger entries, and never approves payouts.
 * Produces advisory WalletFraudAlert records for Admin Wallet & Withdrawal Management review.
 */
export function runWalletFraudScan(db: BooyahDatabase): {
  scannedAt: string;
  playersScanned: number;
  withdrawalsScanned: number;
  newAlertsCount: number;
  openAlertsCount: number;
  alerts: WalletFraudAlert[];
} {
  if (!Array.isArray(db.wallet_fraud_alerts)) {
    db.wallet_fraud_alerts = [];
  }

  const nowIso = new Date().toISOString();
  const candidates: CandidateAlert[] = [];
  const players = (db.users || []).filter((u) => u.role === 'player');

  // 1. Check per-player ledger integrity, rapid no-play withdrawal, and repeated admin funding
  for (const p of players) {
    const { wallet } = ensurePlayerIdentityAndWallet(db, p);
    const recon = computeUserWalletReconciliation(db, p.id);

    if (recon && !recon.healthy) {
      candidates.push({
        dedupeKey: `ledger_discrepancy_${p.id}`,
        userId: p.id,
        booyahId: p.booyahId,
        walletId: wallet.walletId,
        playerIgn: p.ign,
        severity: 'critical',
        category: 'LEDGER_DISCREPANCY',
        title: `Ledger Discrepancy Detected (${p.booyahId})`,
        detail: `Wallet ${wallet.walletId} (${p.ign}) shows ₹${recon.discrepancyAmount} discrepancy vs expected ₹${recon.expectedAvailableBalance}. Freeze payouts pending audit.`,
        recommendedAction: 'AUDIT_LEDGER',
      });
    }

    const playerWithdrawals = (db.withdrawal_requests || []).filter((w) => w.userId === p.id);
    const hasActiveOrRecentWd = playerWithdrawals.some(
      (w) => w.status === 'Pending' || w.status === 'Approved' || w.status === 'Under Review'
    );
    if (
      hasActiveOrRecentWd &&
      p.stats.matchesPlayed === 0 &&
      wallet.totalVerifiedWinning <= 0 &&
      wallet.totalAdminFunding > 0
    ) {
      candidates.push({
        dedupeKey: `rapid_withdraw_no_play_${p.id}`,
        userId: p.id,
        booyahId: p.booyahId,
        walletId: wallet.walletId,
        playerIgn: p.ign,
        severity: 'high',
        category: 'RAPID_WITHDRAW_NO_PLAY',
        title: `Withdrawal Attempt With Zero Verified Match Play (${p.booyahId})`,
        detail: `${p.ign} (${wallet.walletId}) requested withdrawal with ₹0 verified winnings and 0 matches played after receiving ₹${wallet.totalAdminFunding} admin/top-up balance.`,
        recommendedAction: 'HOLD_WALLET',
      });
    }

    const dayAgoMs = Date.now() - 24 * 3600_000;
    const recent24hWds = playerWithdrawals.filter(
      (w) => new Date(w.createdAt).getTime() >= dayAgoMs
    );
    if (recent24hWds.length >= 3) {
      candidates.push({
        dedupeKey: `high_velocity_wd_${p.id}_${new Date().toISOString().slice(0, 10)}`,
        userId: p.id,
        booyahId: p.booyahId,
        walletId: wallet.walletId,
        playerIgn: p.ign,
        severity: 'medium',
        category: 'HIGH_VELOCITY_WITHDRAWALS',
        title: `High Withdrawal Frequency (${recent24hWds.length} in 24h) — ${p.booyahId}`,
        detail: `${p.ign} submitted ${recent24hWds.length} withdrawal requests within 24 hours (${recent24hWds.map((w) => w.withdrawalCode || w.id).join(', ')}).`,
        recommendedAction: 'REVIEW_WITHDRAWAL',
      });
    }

    const adminFundings = (db.admin_fundings || []).filter((f) => f.userId === p.id);
    if (adminFundings.length >= 5 || wallet.totalAdminFunding >= 10000) {
      candidates.push({
        dedupeKey: `repeated_admin_funding_${p.id}_${adminFundings.length}`,
        userId: p.id,
        booyahId: p.booyahId,
        walletId: wallet.walletId,
        playerIgn: p.ign,
        severity: 'medium',
        category: 'REPEATED_ADMIN_FUNDING',
        title: `Elevated Admin Wallet Funding (${adminFundings.length}x / ₹${wallet.totalAdminFunding})`,
        detail: `${p.ign} (${p.booyahId}) received ${adminFundings.length} manual Admin credits totaling ₹${wallet.totalAdminFunding}. Verify references.`,
        recommendedAction: 'AUDIT_LEDGER',
      });
    }
  }

  // 2. Shared payout destinations (same UPI or Bank Account across multiple distinct userIds)
  const destMap = new Map<string, Set<string>>();
  for (const wr of db.withdrawal_requests || []) {
    const key =
      wr.method === 'Bank' && wr.bankDetails?.accountNumber
        ? `BANK:${wr.bankDetails.accountNumber}`
        : wr.upiId
          ? `UPI:${wr.upiId.trim().toLowerCase()}`
          : '';
    if (!key) continue;
    const set = destMap.get(key) || new Set<string>();
    set.add(wr.userId);
    destMap.set(key, set);
  }
  for (const [destKey, userSet] of destMap.entries()) {
    if (userSet.size > 1) {
      for (const uid of userSet) {
        const p = players.find((x) => x.id === uid);
        if (!p) continue;
        const { wallet } = ensurePlayerIdentityAndWallet(db, p);
        candidates.push({
          dedupeKey: `shared_dest_${destKey}_${uid}`,
          userId: p.id,
          booyahId: p.booyahId,
          walletId: wallet.walletId,
          playerIgn: p.ign,
          severity: 'high',
          category: 'SHARED_PAYOUT_DESTINATION',
          title: `Shared Payout Account Across ${userSet.size} Players (${p.booyahId})`,
          detail: `Payout destination ${destKey.startsWith('BANK:') ? `Bank ••••${destKey.slice(-4)}` : destKey} appears on ${userSet.size} distinct player accounts.`,
          recommendedAction: 'REVIEW_WITHDRAWAL',
        });
      }
    }
  }

  // 3. Duplicate UTR risk links
  const dupInfo = detectDuplicateUtrReferences(db);
  for (const grp of dupInfo.groups) {
    const affectedPayments = db.payments.filter((pay) => grp.paymentIds.includes(pay.id));
    for (const pay of affectedPayments) {
      const p = players.find((x) => x.id === pay.userId);
      if (!p) continue;
      const { wallet } = ensurePlayerIdentityAndWallet(db, p);
      candidates.push({
        dedupeKey: `dup_utr_${grp.utr}_${p.id}`,
        userId: p.id,
        booyahId: p.booyahId,
        walletId: wallet.walletId,
        playerIgn: p.ign,
        severity: 'high',
        category: 'DUPLICATE_UTR_RISK',
        title: `Duplicate UPI UTR Reference (${grp.utr})`,
        detail: `${p.ign} (${p.booyahId}) submitted UTR ${grp.utr} which appears ${grp.count} times across platform payments.`,
        recommendedAction: 'VERIFY_UTR',
      });
    }
  }

  let newAlertsCount = 0;
  for (const cand of candidates) {
    const existing = db.wallet_fraud_alerts.find(
      (a) => a.dedupeKey === cand.dedupeKey && a.status !== 'Resolved' && a.status !== 'Dismissed'
    );
    if (!existing) {
      db.wallet_fraud_alerts.unshift({
        id: generateId('frd'),
        ...cand,
        status: 'Open',
        reviewedBy: null,
        reviewedAt: null,
        createdAt: nowIso,
      });
      newAlertsCount++;
    }
  }

  if (db.wallet_fraud_alerts.length > 200) {
    db.wallet_fraud_alerts = db.wallet_fraud_alerts.slice(0, 200);
  }

  const openAlerts = db.wallet_fraud_alerts.filter(
    (a) => a.status === 'Open' || a.status === 'Acknowledged'
  );

  return {
    scannedAt: nowIso,
    playersScanned: players.length,
    withdrawalsScanned: (db.withdrawal_requests || []).length,
    newAlertsCount,
    openAlertsCount: openAlerts.length,
    alerts: db.wallet_fraud_alerts,
  };
}
