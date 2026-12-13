import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BooyahDatabase } from './server/types';
import {
  attachAuditChain,
  clearVaultKeyCacheForTesting,
  confirmOwnerAliasPolicy,
  createVerifiedBackup,
  dismissDuplicateDriftIncidents,
  dismissDuplicateIncident,
  exportSecurityIncidents,
  getIntegrityBaselineHistoryCount,
  getOwnerAliasPolicy,
  inspectSystemIntegrity,
  inspectVaultHealth,
  isRuntimeAuthorizedOwnerEmail,
  MONITORED_SYSTEM_FILES,
  readVerifiedBackup,
  recordSecurityIncident,
  recoverOrRotateVaultKeys,
  refreshIntegrityBaseline,
  sandboxTestBackup,
  verifyAuditChain,
} from './server/security';
import { isAuthorizedOwnerEmail } from './server/auth';
import { buildGuardianSecurityBriefing, runMasterAiSecurityGuardian } from './server/aiEcosystem';
import { normalizeAiDashboardSnapshot, normalizeAutomationMeta } from './src/components/admin/aiNormalizers';

function makeMinimalDb(): BooyahDatabase {
  const now = new Date().toISOString();
  return {
    users: [],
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
    admin_sessions: [
      {
        sessionId: 'sess_live_secret_token_do_not_export',
        adminId: 'adm_owner',
        uid: 'uid_owner',
        email: 'mishraravish135@gmail.com',
        displayName: 'PROJECT OWNER',
        isOwner: true,
        authMethod: 'firebase_owner_google',
        customClaimsVerified: true,
        createdAt: Date.now(),
        expiresAt: Date.now() + 3600_000,
        reauthenticatedAt: Date.now(),
        revoked: false,
      },
    ],
    teams: [],
    tournaments: [],
    tournament_matches: [],
    registrations: [],
    results: [],
    payments: [],
    disputes: [],
    announcements: [],
    notifications: [],
    support_tickets: [],
    audit_logs: [],
    match_pairings: [],
    security_incidents: [],
    security_blocks: [],
  };
}

async function runPhase3Tests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'booyah-phase3-sec-'));
  try {
    // 1. Vault Keyring Persistence, Quarantine & No Silent Regeneration
    clearVaultKeyCacheForTesting(tmpDir);
    const initHealth = inspectVaultHealth(tmpDir);
    assert.ok(
      initHealth.status === 'initialized' || initHealth.status === 'healthy',
      `Expected initialized/healthy vault, got ${initHealth.status}`
    );
    assert.equal(initHealth.silentRegenerationBlocked, true);
    assert.equal(initHealth.requiresOwnerRecovery, false);
    const originalKeyId = initHealth.activeKeyId;

    // Ensure key persists across cache clear
    clearVaultKeyCacheForTesting(tmpDir);
    const persistedHealth = inspectVaultHealth(tmpDir);
    assert.equal(persistedHealth.status, 'healthy');
    assert.equal(persistedHealth.activeKeyId, originalKeyId);

    // Corrupt .vault_keys.json -> fail closed & quarantine without silent overwrite
    const vaultFile = path.join(tmpDir, '.vault_keys.json');
    fs.writeFileSync(vaultFile, '{corrupt_json_bytes', 'utf8');
    clearVaultKeyCacheForTesting(tmpDir);
    const corruptHealth = inspectVaultHealth(tmpDir);
    assert.equal(corruptHealth.status, 'corrupted');
    assert.equal(corruptHealth.requiresOwnerRecovery, true);
    assert.equal(corruptHealth.quarantineFiles.length >= 1, true, 'Corrupt vault must be quarantined');
    assert.equal(fs.existsSync(vaultFile), true, 'Corrupt vault must not be silently overwritten with fresh permanent keys');

    // Explicit Owner recovery restores health and retains retired key count
    const recovered = recoverOrRotateVaultKeys('mishraravish135@gmail.com', {
      mode: 'recover',
      reason: 'Phase 3 test corruption recovery',
      dataDir: tmpDir,
    });
    assert.equal(recovered.vaultHealth.status, 'healthy');
    assert.equal(recovered.vaultHealth.requiresOwnerRecovery, false);

    // Deleting .vault_keys.json when .vault_meta.json exists must fail closed (missing)
    fs.unlinkSync(vaultFile);
    clearVaultKeyCacheForTesting(tmpDir);
    const missingHealth = inspectVaultHealth(tmpDir);
    assert.equal(missingHealth.status, 'missing');
    assert.equal(missingHealth.requiresOwnerRecovery, true);
    assert.equal(fs.existsSync(vaultFile), false, 'Missing vault file must NEVER be silently regenerated');

    recoverOrRotateVaultKeys('mishraravish135@gmail.com', {
      mode: 'recover',
      reason: 'Restore missing vault in test',
      dataDir: tmpDir,
    });

    // Replaced .vault_keys.json must be flagged as 'replaced'
    const foreignKeys = {
      playerTokenSecret: 'a'.repeat(64),
      adminTokenSecret: 'b'.repeat(64),
      paymentIntentSecret: 'c'.repeat(64),
      auditHmacSecret: 'd'.repeat(64),
      backupHmacSecret: 'e'.repeat(64),
      ownerSetupSecret: 'f'.repeat(48),
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(vaultFile, JSON.stringify(foreignKeys, null, 2), 'utf8');
    clearVaultKeyCacheForTesting(tmpDir);
    const replacedHealth = inspectVaultHealth(tmpDir);
    assert.equal(replacedHealth.status, 'replaced');
    assert.equal(replacedHealth.requiresOwnerRecovery, true);

    recoverOrRotateVaultKeys('mishraravish135@gmail.com', {
      mode: 'accept_current',
      reason: 'Owner accepted replaced test keyring',
      dataDir: tmpDir,
    });

    // 2. Audit Hash Chain Key Versioning, Rotation & Legacy Pre-Vault Honesty
    const auditDb = makeMinimalDb();
    const a1 = attachAuditChain(
      auditDb,
      {
        id: 'aud_rot_1',
        adminId: 'adm_owner',
        adminIgn: 'OWNER',
        action: 'TEST_KEY1',
        targetType: 'system',
        targetId: 't1',
        details: 'signed under key 1',
        createdAt: new Date().toISOString(),
      },
      tmpDir
    );
    auditDb.audit_logs.unshift(a1);
    const key1Id = a1.keyId!;
    assert.ok(key1Id.startsWith('vk_'));

    const rotRes = recoverOrRotateVaultKeys('mishraravish135@gmail.com', {
      mode: 'rotate',
      reason: 'Scheduled Phase 3 key rotation test',
      dataDir: tmpDir,
    });
    assert.notEqual(rotRes.newKeyId, key1Id);

    const a2 = attachAuditChain(
      auditDb,
      {
        id: 'aud_rot_2',
        adminId: 'adm_owner',
        adminIgn: 'OWNER',
        action: 'TEST_KEY2',
        targetType: 'system',
        targetId: 't2',
        details: 'signed under key 2',
        createdAt: new Date().toISOString(),
      },
      tmpDir
    );
    auditDb.audit_logs.unshift(a2);
    assert.equal(a2.keyId, rotRes.newKeyId);

    const rotVerify = verifyAuditChain(auditDb, tmpDir);
    assert.equal(rotVerify.valid, true, 'Both retired-key and active-key entries must verify cleanly');
    assert.equal(rotVerify.activeChainValid, true);
    assert.equal(rotVerify.verifiedCount, 2);
    assert.equal(rotVerify.statusLabel, 'VERIFIED');

    // Simulate historical pre-vault unversioned logs (created before vault creation, old key absent)
    const legacyDb = makeMinimalDb();
    const pastIso = new Date(Date.now() - 86_400_000 * 3).toISOString();
    legacyDb.audit_logs = [
      {
        id: 'aud_legacy_2',
        seq: 2,
        prevHash: 'old_hmac_1',
        entryHash: 'old_hmac_2_unknown_key',
        adminId: 'adm_owner',
        adminIgn: 'OWNER',
        action: 'OLD_ACTION_2',
        targetType: 'system',
        targetId: 'x2',
        details: 'historical 2',
        createdAt: pastIso,
      },
      {
        id: 'aud_legacy_1',
        seq: 1,
        prevHash: 'GENESIS',
        entryHash: 'old_hmac_1',
        adminId: 'adm_owner',
        adminIgn: 'OWNER',
        action: 'OLD_ACTION_1',
        targetType: 'system',
        targetId: 'x1',
        details: 'historical 1',
        createdAt: pastIso,
      },
    ];
    const activeAfterLegacy = attachAuditChain(
      legacyDb,
      {
        id: 'aud_new_after_legacy',
        adminId: 'adm_owner',
        adminIgn: 'OWNER',
        action: 'NEW_POST_VAULT',
        targetType: 'system',
        targetId: 'x3',
        details: 'verified with active key',
        createdAt: new Date().toISOString(),
      },
      tmpDir
    );
    legacyDb.audit_logs.unshift(activeAfterLegacy);
    const legacyCheck = verifyAuditChain(legacyDb, tmpDir);
    assert.equal(legacyCheck.activeChainValid, true, 'Chain linkage + active key entry must pass');
    assert.equal(legacyCheck.valid, false, 'Pre-vault entries with missing key must NOT be marked valid');
    assert.equal(legacyCheck.unverifiableCount, 2);
    assert.equal(legacyCheck.verifiedCount, 1);
    assert.equal(legacyCheck.statusLabel, 'ACTIVE_VERIFIED_LEGACY_UNVERIFIABLE');
    assert.equal(legacyDb.audit_logs.length, 3, 'Historical entries must never be deleted or rewritten');

    // Live production database check (strictly read-only inspection)
    const liveDbPath = path.join(process.cwd(), 'data', 'booyah_arena_db.json');
    if (fs.existsSync(liveDbPath)) {
      const liveDb = JSON.parse(fs.readFileSync(liveDbPath, 'utf8')) as BooyahDatabase;
      const liveCheck = verifyAuditChain(liveDb);
      assert.equal(liveCheck.sequenceBroken, false, 'Live production audit sequence linkage must never be broken');
      if (fs.existsSync(path.join(process.cwd(), 'data', '.vault_keys.json'))) {
        assert.equal(liveCheck.activeChainValid, true, 'Live production audit chain continuity must be intact');
        assert.equal(liveCheck.brokenLogIds.length, 0);
      }
      assert.equal((liveDb.audit_logs || []).length >= 14, true, 'All 14 live historical audit entries must remain preserved');
      assert.equal((liveDb.security_incidents || []).length >= 130, true, 'All 130 historical security incidents must remain preserved');
    }

    // 3. Owner Email Alias Verification & Safety Guards
    const defaultPolicy = getOwnerAliasPolicy(tmpDir);
    assert.equal(defaultPolicy.aliases.length >= 2, true);
    assert.equal(isAuthorizedOwnerEmail('mishraravish135@gmail.com'), true);
    assert.equal(isAuthorizedOwnerEmail('mishraravih135@gmail.com'), true);
    assert.equal(isRuntimeAuthorizedOwnerEmail('mishraravish135@gmail.com', tmpDir), true);
    assert.equal(isRuntimeAuthorizedOwnerEmail('mishraravih135@gmail.com', tmpDir), true);

    assert.throws(() => {
      confirmOwnerAliasPolicy(
        auditDb,
        'mishraravish135@gmail.com',
        [
          { email: 'mishraravish135@gmail.com', active: false },
          { email: 'mishraravih135@gmail.com', active: false },
        ],
        tmpDir
      );
    }, /At least one/i);

    assert.throws(() => {
      confirmOwnerAliasPolicy(
        auditDb,
        'mishraravish135@gmail.com',
        [
          { email: 'mishraravish135@gmail.com', active: false },
          { email: 'mishraravih135@gmail.com', active: true },
        ],
        tmpDir
      );
    }, /currently signed-in/i);

    const confirmedPolicy = confirmOwnerAliasPolicy(
      auditDb,
      'mishraravish135@gmail.com',
      [
        { email: 'mishraravish135@gmail.com', active: true },
        { email: 'mishraravih135@gmail.com', active: true },
      ],
      tmpDir
    );
    assert.equal(confirmedPolicy.requiresOwnerConfirmation, false);
    assert.equal(isRuntimeAuthorizedOwnerEmail('mishraravish135@gmail.com', tmpDir), true);
    assert.equal(isRuntimeAuthorizedOwnerEmail('mishraravih135@gmail.com', tmpDir), true);

    // 4. Expanded Integrity Monitor (including server/finance.ts) & Baseline History Archival
    assert.equal(MONITORED_SYSTEM_FILES.includes('server/aiControl.ts'), true);
    assert.equal(MONITORED_SYSTEM_FILES.includes('server/aiInfrastructure.ts'), true);
    assert.equal(MONITORED_SYSTEM_FILES.includes('server/firestoreSync.ts'), true);
    assert.equal(MONITORED_SYSTEM_FILES.includes('server/finance.ts'), true);
    assert.equal(MONITORED_SYSTEM_FILES.length >= 18, true);

    refreshIntegrityBaseline('mishraravish135@gmail.com', tmpDir);
    refreshIntegrityBaseline('mishraravish135@gmail.com', tmpDir);
    assert.equal(getIntegrityBaselineHistoryCount(tmpDir) >= 1, true, 'Prior integrity baselines must be archived');
    const integrityCheck = inspectSystemIntegrity(auditDb, { autoInitBaseline: false, dataDir: tmpDir });
    assert.equal(integrityCheck.driftCount, 0);
    assert.equal(integrityCheck.fileIntegrity.every((f) => f.status === 'verified'), true);

    // 5. Signed Backup & Non-Destructive Sandbox Restore Verification
    const backupManifest = createVerifiedBackup(
      auditDb,
      'mishraravish135@gmail.com',
      'Phase 3 Isolated Snapshot',
      tmpDir
    );
    assert.equal(backupManifest.securityConfigIncluded, true);
    assert.equal(backupManifest.excludedSecrets?.includes('.vault_keys.json'), true);

    const bkpRead = readVerifiedBackup(backupManifest.id, tmpDir);
    assert.equal(bkpRead.ok, true);
    if (bkpRead.ok) {
      assert.equal(bkpRead.rawPayload.includes('sess_live_secret_token_do_not_export'), false);
    }

    const sandboxRes = sandboxTestBackup(backupManifest.id, 'mishraravish135@gmail.com', tmpDir);
    assert.equal(sandboxRes.passed, true, `Sandbox restore test must pass cleanly: ${sandboxRes.summary}`);
    assert.equal(sandboxRes.checks.length >= 6, true);
    assert.equal(auditDb.admin_sessions.length, 1, 'Sandbox test must never touch live production session state');

    // Tamper backup JSON and verify fail-closed sandbox test
    const bkpJson = path.join(tmpDir, 'backups', `${backupManifest.id}.json`);
    const origBkpPayload = fs.readFileSync(bkpJson, 'utf8');
    fs.writeFileSync(bkpJson, `${origBkpPayload}\n`, 'utf8');
    const failedSandbox = sandboxTestBackup(backupManifest.id, 'mishraravish135@gmail.com', tmpDir);
    assert.equal(failedSandbox.passed, false);

    // 6. Security Incidents Immutable Triage, Duplicate Dismissal Guard & Export
    const incDb = makeMinimalDb();
    const probeInc = recordSecurityIncident(incDb, {
      type: 'UNAUTHORIZED_ACCESS_PROBE',
      severity: 'high',
      ip: '203.0.113.10',
      route: '/api/owner/security/overview',
      detail: 'Sub-admin attempted owner endpoint',
    });
    const failedAuthInc = recordSecurityIncident(incDb, {
      type: 'FAILED_AUTH_ATTEMPT',
      severity: 'medium',
      ip: '203.0.113.11',
      route: '/api/admin/auth/login',
      detail: 'Bad admin password',
    });
    recordSecurityIncident(incDb, {
      type: 'CODE_OR_CONFIG_DRIFT',
      severity: 'critical',
      ip: 'localhost',
      route: 'system/integrity-monitor',
      detail: 'File integrity drift: server/routes.ts(modified)',
    });
    recordSecurityIncident(incDb, {
      type: 'CODE_OR_CONFIG_DRIFT',
      severity: 'critical',
      ip: 'localhost',
      route: 'system/integrity-monitor',
      detail: 'File integrity drift: server/routes.ts(modified)',
    });
    const countBeforeDismiss = incDb.security_incidents!.length;

    assert.throws(
      () => dismissDuplicateIncident(incDb, probeInc.id, 'mishraravish135@gmail.com'),
      /Security policy prevents dismissing/i
    );
    assert.throws(
      () => dismissDuplicateIncident(incDb, failedAuthInc.id, 'mishraravish135@gmail.com'),
      /Security policy prevents dismissing/i
    );

    const batchDupRes = dismissDuplicateDriftIncidents(incDb, 'mishraravish135@gmail.com');
    assert.equal(batchDupRes.dismissedCount, 1);
    assert.equal(batchDupRes.preservedSecurityCount, 2);
    assert.equal(incDb.security_incidents!.length, countBeforeDismiss, 'Dismissing duplicates must NEVER delete records');
    assert.equal(probeInc.resolved, false, 'UNAUTHORIZED_ACCESS_PROBE must remain open');
    assert.equal(failedAuthInc.resolved, false, 'FAILED_AUTH_ATTEMPT must remain open');

    const csvExport = exportSecurityIncidents(incDb, 'csv', { status: 'open' });
    assert.equal(csvExport.count, 3);
    assert.equal(csvExport.content.includes('UNAUTHORIZED_ACCESS_PROBE'), true);
    const dismissedCsvExport = exportSecurityIncidents(incDb, 'csv', { status: 'dismissed_duplicate' });
    assert.equal(dismissedCsvExport.count, 1);
    assert.equal(dismissedCsvExport.content.includes('dismissed_duplicate'), true);

    // 7. Master AI Security Guardian & Read-Only Bodyguard Relay Enforcement
    const guardianBriefing = buildGuardianSecurityBriefing(incDb);
    assert.equal(guardianBriefing.autonomousMutationsAllowed, false);
    const guardianScan = runMasterAiSecurityGuardian(incDb, 'mishraravish135@gmail.com', true, {
      dispatchRelay: false,
    });
    assert.equal(guardianScan.autonomousMutationsAllowed, false);
    assert.equal(guardianScan.departmentSignals.length >= 4, true);

    // 8. Automation Meta Normalization Regression Protection
    assert.equal(Array.isArray(normalizeAutomationMeta(null)), true);
    assert.equal(Array.isArray(normalizeAutomationMeta(undefined)), true);
    assert.equal(Array.isArray(normalizeAutomationMeta('{not_valid_json')), true);
    assert.equal(
      normalizeAutomationMeta({
        autoAiMonitoring: { label: 'Live Monitoring', description: 'Monitor', riskLevel: 'normal' },
      }).filter((i) => i.key === 'autoAiMonitoring').length,
      1
    );
    const normSnap = normalizeAiDashboardSnapshot({
      controlCenter: { automationMeta: null },
      guardianSecurityBriefing: guardianScan,
    });
    assert.equal(Array.isArray(normSnap.controlCenter.automationMeta), true);
    assert.equal(normSnap.controlCenter.automationMeta.filter(() => true).length, 0);
    assert.equal(normSnap.guardianSecurityBriefing?.autonomousMutationsAllowed, false);

    console.log('ALL PHASE 3 SECURITY STABILIZATION & GUARDIAN REGRESSION TESTS PASSED');
  } finally {
    clearVaultKeyCacheForTesting(tmpDir);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runPhase3Tests().catch((err) => {
  console.error('Phase 3 verification failed:', err);
  process.exit(1);
});
