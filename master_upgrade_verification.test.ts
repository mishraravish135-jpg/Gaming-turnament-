import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BooyahDatabase } from './server/types';
import {
  clearVaultKeyCacheForTesting,
  createVerifiedBackup,
  inspectVaultHealth,
  readVerifiedBackup,
  sandboxTestBackup,
} from './server/security';
import {
  approveRefundRequest,
  computeFinancialReconciliation,
  processWithdrawalRequest,
  requestWithdrawal,
} from './server/finance';
import { runVerificationExpirySweep } from './server/db';
import { redactOutboundAiSensitiveData } from './server/aiInfrastructure';
import {
  approveAiConfigVersion,
  rollbackAiConfigVersion,
  evaluateAiExecutionGate,
  recordManualOwnerConfigChange,
  getAiControlState,
} from './server/aiControl';

function makeTestDb(): BooyahDatabase {
  const now = new Date().toISOString();
  return {
    users: [
      {
        id: 'u_1',
        email: 'mishraravish135@gmail.com',
        booyahId: 'BYH-001',
        ffUid: '123456789',
        ign: 'ApexStriker',
        avatarUrl: '/avatar.jpg',
        role: 'player',
        walletBalance: 1500,
        pointsBalance: 500,
        badges: ['Elite'],
        rankLevel: 'Heroic',
        stats: { matchesPlayed: 10, wins: 3, kills: 25, totalPoints: 120, mvpCount: 0 },
        referralCode: 'APEX123',
        passwordHash: '',
        status: 'active',
        referredBy: null,
        lastDailyClaimAt: null,
        createdAt: now,
      },
    ],
    admin_accounts: [
      {
        id: 'adm_owner',
        uid: 'uid_owner',
        email: 'mishraravish135@gmail.com',
        displayName: 'PROJECT OWNER',
        passwordHash: '',
        role: 'admin',
        isOwner: true,
        active: true,
        permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'],
        grantedBy: 'system',
        createdAt: now,
        updatedAt: now,
      },
    ],
    admin_settings: {
      sessionTimeoutMinutes: 30,
      reauthWindowMinutes: 10,
      requireVerifiedEmail: true,
      maintenanceMode: false,
      autoCloseFullTournaments: true,
      emergencyLockdown: false,
      emergencyShutdown: false,
      shutdownMessage: '',
      lockdownReason: '',
      emergencyUpdatedBy: undefined,
      emergencyUpdatedAt: undefined,
      customExtensions: [],
      updatedAt: now,
      updatedBy: 'adm_owner',
    },
    admin_sessions: [],
    teams: [],
    tournaments: [
      {
        id: 'tour_1',
        title: 'Free Fire Grand Championship',
        description: 'Elite Solo/Squad showdown',
        mode: 'Squad',
        gameMode: 'Battle Royale',
        map: 'Bermuda',
        bannerUrl: '/banner.jpg',
        entryType: 'Paid',
        entryFee: 100,
        prizePool: 5000,
        prizeDistribution: { first: 3000, second: 1500, third: 500, mvp: 200 },
        maxSlots: 12,
        status: 'Upcoming',
        startTime: new Date(Date.now() + 86400000).toISOString(),
        registrationDeadline: new Date(Date.now() + 43200000).toISOString(),
        rules: ['Fair play enforced'],
        roomRevealMinutesBefore: 15,
        killPointValue: 1,
        positionPoints: { '1': 12, '2': 9 },
        tieBreakers: [],
        featured: true,
        createdBy: 'adm_owner',
        createdAt: now,
        updatedAt: now,
      },
    ],
    tournament_matches: [],
    registrations: [
      {
        id: 'reg_1',
        registrationCode: 'BYH-REG-001',
        tournamentId: 'tour_1',
        userId: 'u_1',
        teamId: null,
        teamName: 'ApexSquad',
        roster: [{ ign: 'ApexStriker', ffUid: '123456789', verificationStatus: 'PENDING' as const }],
        slotNumber: 1,
        status: 'Pending Payment',
        paymentStatus: 'Pending',
        playerVerificationStatus: 'PENDING',
        verificationStartedAt: new Date(Date.now() - 25 * 3600_000).toISOString(),
        verificationDeadlineAt: new Date(Date.now() - 1 * 3600_000).toISOString(),
        verificationTimerStatus: 'ACTIVE',
        paymentId: 'pay_1',
        transactionRef: 'UTR123456789',
        entryFee: 100,
        createdAt: new Date(Date.now() - 25 * 3600_000).toISOString(),
      },
      {
        id: 'reg_2',
        registrationCode: 'BYH-REG-002',
        tournamentId: 'tour_1',
        userId: 'u_1',
        teamId: null,
        teamName: 'PaidSquad',
        roster: [{ ign: 'PaidCaptain', ffUid: '987654321', verificationStatus: 'VERIFIED' as const }],
        slotNumber: 2,
        status: 'Confirmed',
        paymentStatus: 'Verified',
        playerVerificationStatus: 'VERIFIED',
        paymentId: 'pay_2',
        transactionRef: 'UTR999999999',
        entryFee: 100,
        teamApproved: true,
        createdAt: now,
      },
    ],
    results: [],
    payments: [
      {
        id: 'pay_1',
        userId: 'u_1',
        userIgn: 'ApexStriker',
        squadName: 'ApexSquad',
        type: 'Entry Fee',
        amount: 100,
        tournamentId: 'tour_1',
        tournamentTitle: 'Free Fire Grand Championship',
        transactionRef: 'UTR123456789',
        gatewayMethod: 'UPI',
        status: 'Pending',
        adminNote: null,
        createdAt: new Date(Date.now() - 25 * 3600_000).toISOString(),
        updatedAt: new Date(Date.now() - 25 * 3600_000).toISOString(),
      },
      {
        id: 'pay_2',
        userId: 'u_1',
        userIgn: 'ApexStriker',
        squadName: 'PaidSquad',
        type: 'Entry Fee',
        amount: 100,
        tournamentId: 'tour_1',
        tournamentTitle: 'Free Fire Grand Championship',
        transactionRef: 'UTR999999999',
        gatewayMethod: 'UPI',
        status: 'Verified',
        adminNote: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    disputes: [],
    announcements: [],
    notifications: [],
    support_tickets: [
      {
        id: 'tkt_1',
        userId: 'u_1',
        userIgn: 'ApexStriker',
        subject: 'Room ID inquiry',
        category: 'Tournament',
        priority: 'urgent',
        assignedAdmin: 'mishraravish135@gmail.com',
        resolvedAt: null,
        message: 'When will room ID be published?',
        status: 'Open',
        adminReply: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    audit_logs: [],
    match_pairings: [],
    security_incidents: [],
    security_blocks: [],
    wallet_transactions: [
      {
        id: 'tx_1',
        userId: 'u_1',
        userIgn: 'ApexStriker',
        type: 'topup',
        amount: 1500,
        balanceBefore: 0,
        balanceAfter: 1500,
        referenceId: 'TOPUP123',
        referenceType: 'payment',
        description: 'Initial wallet topup',
        actor: 'mishraravish135@gmail.com',
        createdAt: now,
      },
    ],
    refund_requests: [],
    withdrawal_requests: [],
  };
}

async function runMasterVerificationTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'booyah-master-test-'));
  const db = makeTestDb();

  console.log('--- Starting Booyah Arena Master Verification Test Suite ---');

  // 1. Vault Key & Security Resilience
  clearVaultKeyCacheForTesting(tmpDir);
  const vaultHealth = inspectVaultHealth(tmpDir);
  assert.ok(vaultHealth.status === 'initialized' || vaultHealth.status === 'healthy');
  assert.equal(vaultHealth.silentRegenerationBlocked, true);
  console.log('✓ Vault key persistence and protection verified');

  // 2. 24h Verification Timer Sweep (Preserving Payment Proofs)
  const sweepSummary = runVerificationExpirySweep(db);
  assert.ok(sweepSummary.expiredCount >= 1);
  const expiredReg = db.registrations.find((r) => r.id === 'reg_1');
  assert.equal(expiredReg?.verificationTimerStatus, 'EXPIRED');
  assert.equal(expiredReg?.paymentStatus, 'Pending'); // Proof preserved intact
  assert.ok(expiredReg?.transactionRef);
  console.log('✓ 24-hour verification timer sweep preserves payment proofs intact');

  // 3. Paid Registration Cancellation & Refund Queue
  const paidReg = db.registrations.find((r) => r.id === 'reg_2')!;
  paidReg.status = 'Cancelled';
  paidReg.slotNumber = null;
  const refundReq = {
    id: 'rf_1',
    userId: paidReg.userId!,
    userIgn: 'ApexStriker',
    registrationId: paidReg.id,
    tournamentId: paidReg.tournamentId,
    tournamentTitle: 'Free Fire Grand Championship',
    paymentId: 'pay_2',
    amount: 100,
    reason: 'Player withdrew verified Paid registration',
    status: 'Pending' as const,
    adminNote: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (!db.refund_requests) db.refund_requests = [];
  db.refund_requests.push(refundReq);

  const approveResult = approveRefundRequest(db, refundReq.id, 'mishraravish135@gmail.com', 'Approved refund');
  assert.equal(approveResult.ok, true);
  assert.equal(db.users.find((u) => u.id === 'u_1')?.walletBalance, 1600);
  console.log('✓ Verified Paid cancellation queues refund and admin approval credits wallet correctly');

  // 4. Withdrawal Request & Financial Reconciliation
  const withdrawRes = requestWithdrawal(db, {
    userId: 'u_1',
    amount: 200,
    upiId: 'apex@okicici',
  });
  assert.equal(withdrawRes.ok, true);
  assert.equal(db.users.find((u) => u.id === 'u_1')?.walletBalance, 1400);

  const processWd = processWithdrawalRequest(db, withdrawRes.withdrawal.id, 'Paid', 'mishraravish135@gmail.com', {
    transactionRef: 'UTR_PAYOUT_123',
    adminNote: 'Paid via IMPS',
  });
  assert.equal(processWd.ok, true);

  const recon = computeFinancialReconciliation(db);
  assert.equal(recon.reconciliationHealthy, true);
  assert.equal(recon.walletDiscrepancyAmount, 0);
  console.log('✓ Financial reconciliation balanced and withdrawal payout workflow verified');

  // 5. Encrypted Backup & Sandbox Restore Dry-Run
  inspectVaultHealth(tmpDir);
  const backupManifest = createVerifiedBackup(db, 'mishraravish135@gmail.com', 'Master Test Snapshot', tmpDir);
  assert.equal(backupManifest.encrypted, true);
  assert.equal(backupManifest.format, 'aes-256-gcm-v1');

  const readCheck = readVerifiedBackup(backupManifest.id, tmpDir);
  assert.equal(readCheck.ok, true);

  const sandboxRes = sandboxTestBackup(backupManifest.id, 'mishraravish135@gmail.com', tmpDir);
  assert.equal(sandboxRes.passed, true);
  console.log('✓ AES-256-GCM signed backup creation, read verification, and sandbox restore passed');

  // 6. Sensitive Data Redaction
  const rawText = 'Player email is mishraravish135@gmail.com, phone +919876543210, UTR UTR999999999, token Bearer sk-secret12345';
  const redacted = redactOutboundAiSensitiveData(rawText).redacted;
  assert.equal(redacted.includes('mishraravish135@gmail.com'), false);
  assert.equal(redacted.includes('+919876543210'), false);
  assert.equal(redacted.includes('UTR999999999'), false);
  assert.equal(redacted.includes('sk-secret12345'), false);
  console.log('✓ AI outbound sensitive data redaction filter verified');

  // 7. AI Immutable Approval Lock and Owner Manual Override
  // A. Human Owner manual editing creates a new pending version
  const manualChangeRes = recordManualOwnerConfigChange(
    'mishraravish135@gmail.com',
    'Owner manual code update via Google AI Studio',
    ['server/routes.ts', 'src/App.tsx']
  );
  assert.equal(manualChangeRes.ok, true);
  assert.equal(manualChangeRes.snapshot.isManualHumanEdit, true);
  const pendingVersion = manualChangeRes.snapshot.version;
  assert.equal(Boolean(manualChangeRes.snapshot.isOwnerApprovedLocked), false);

  // B. Non-owner actor approval should fail
  const nonOwnerApprove = approveAiConfigVersion(pendingVersion, 'hacker@example.com', false);
  assert.equal(nonOwnerApprove.ok, false);

  // C. Project Owner approves the pending configuration version -> permanently locks it
  const ownerApprove = approveAiConfigVersion(pendingVersion, 'mishraravish135@gmail.com', true);
  assert.equal(ownerApprove.ok, true);
  assert.equal(ownerApprove.snapshot?.isOwnerApprovedLocked, true);
  assert.equal(ownerApprove.snapshot?.approvedBy, 'mishraravish135@gmail.com');
  assert.ok(ownerApprove.snapshot?.configHash);

  // D. Re-approving an already locked configuration should fail
  const duplicateApprove = approveAiConfigVersion(pendingVersion, 'mishraravish135@gmail.com', true);
  assert.equal(duplicateApprove.ok, false);

  // E. Rollback on locked version must be blocked
  const blockedRollback = rollbackAiConfigVersion(pendingVersion, 'mishraravish135@gmail.com', true);
  assert.equal(blockedRollback.ok, false);
  assert.ok(blockedRollback.error?.includes('OWNER_APPROVED_LOCKED'));

  // F. AI execution gate blocks AI from modifying, restoring or repairing locked config
  const aiAttemptGate = evaluateAiExecutionGate({
    actor: 'system:guardian_ai',
    actorRole: 'ai',
    departmentId: 'guardian',
    actionType: 'config_restore',
    capability: 'config_management',
    executionKind: 'autonomous',
  });
  assert.equal(aiAttemptGate.allowed, false);
  assert.ok(aiAttemptGate.reason.includes('OWNER_APPROVED_LOCKED'));

  // G. Subsequent manual human developer change creates another version while leaving the locked version intact
  const nextManualChange = recordManualOwnerConfigChange(
    'mishraravish135@gmail.com',
    'Subsequent Owner patch',
    ['server/security.ts']
  );
  assert.equal(nextManualChange.ok, true);
  assert.equal(nextManualChange.snapshot.version > pendingVersion, true);

  // Verify previous approved version remains permanently locked and unchanged
  const postState = getAiControlState();
  const preservedLockedSnap = postState.configHistory.find((s) => s.version === pendingVersion);
  assert.equal(preservedLockedSnap?.isOwnerApprovedLocked, true);
  console.log('✓ AI Immutable Approval Lock and Owner Manual Override verified');

  console.log('--- All Master Verification Tests Completed Successfully ---');
}

runMasterVerificationTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
