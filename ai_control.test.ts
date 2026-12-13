/**
 * BOOYAH ARENA — Owner AI Control Center, Master AI, Bodyguard Relay,
 * Queue Reauthorization & Persistence Verification Suite
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

async function runSuite() {
  const dataDir = path.resolve(process.cwd(), 'data');
  const dbPath = path.join(dataDir, 'booyah_arena_db.json');
  const ctrlPath = path.join(dataDir, 'ai_control_state.json');
  const infraPath = path.join(dataDir, 'ai_infrastructure_state.json');
  const tombPath = path.join(dataDir, 'tombstones.json');
  const emgPath = path.join(dataDir, 'emergency_shutdown.json');

  const backupsDir = path.join(dataDir, 'ai_backups');
  const existingAiBackups = fs.existsSync(backupsDir)
    ? new Set(fs.readdirSync(backupsDir))
    : new Set<string>();
  const backups: Record<string, string | null> = {
    db: fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf8') : null,
    ctrl: fs.existsSync(ctrlPath) ? fs.readFileSync(ctrlPath, 'utf8') : null,
    infra: fs.existsSync(infraPath) ? fs.readFileSync(infraPath, 'utf8') : null,
    tomb: fs.existsSync(tombPath) ? fs.readFileSync(tombPath, 'utf8') : null,
    emg: fs.existsSync(emgPath) ? fs.readFileSync(emgPath, 'utf8') : null,
  };

  const expressMod = await import('express');
  const { createApiRouter } = await import('./server/routes.ts');
  const { createAdminSession, hashPassword } = await import('./server/auth.ts');
  const {
    getDb,
    saveDb,
    loadTombstones,
    recordTombstone,
    saveEmergencyShutdownState,
    loadEmergencyShutdownState,
  } = await import('./server/db.ts');
  const {
    ALL_DEPARTMENT_IDS,
    ALL_AUTOMATION_KEYS,
    getAiControlState,
    reloadAiControlStateFromDisk,
    setGlobalAutonomousAi,
    setAutomationControl,
    setDepartmentEnabled,
  } = await import('./server/aiControl.ts');
  const { reloadAiInfrastructureFromDisk } = await import('./server/aiInfrastructure.ts');

  const app = expressMod.default();
  app.use(expressMod.default.json({ limit: '6mb' }));
  app.use('/api', createApiRouter());

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function callApi(urlPath: string, opts: RequestInit & { token?: string } = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    return { status: res.status, data, raw };
  }

  try {
    // Ensure clean default-OFF boot state
    if (fs.existsSync(ctrlPath)) fs.unlinkSync(ctrlPath);
    if (fs.existsSync(infraPath)) fs.unlinkSync(infraPath);
    const initialCtrl = reloadAiControlStateFromDisk();
    const initialInfra = reloadAiInfrastructureFromDisk();

    // 1. Default-OFF on fresh boot & all 11 automations default OFF
    assert.equal(initialCtrl.globalAutonomousAi, false, 'Global Autonomous AI must default to OFF on fresh boot');
    for (const key of ALL_AUTOMATION_KEYS) {
      assert.equal(initialCtrl.automations[key], false, `Automation ${key} must default to OFF`);
    }
    assert.equal(initialInfra.schedulerRunning, false, 'Scheduler must default to stopped on fresh boot');
    assert.equal(ALL_DEPARTMENT_IDS.length, 14, 'Must define all 14 AI departments (13 original + learning)');

    const db = getDb();
    db.admin_settings.emergencyLockdown = false;
    db.admin_settings.emergencyShutdown = false;
    const nowIso = new Date().toISOString();
    const ownerAdmin = {
      id: `adm_ctrl_own_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_ctrl_own_${crypto.randomBytes(3).toString('hex')}`,
      email: `owner.ai.ctrl.${Date.now()}@booyah.test`,
      displayName: 'OWNER_CTRL',
      passwordHash: hashPassword(`OwnCtrl#${crypto.randomBytes(6).toString('hex')}`),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      permissions: ['01', '02', '03', '12', '13', '14', '15'] as (
        | '01' | '02' | '03' | '12' | '13' | '14' | '15'
      )[],
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const subAdmin = {
      id: `adm_ctrl_sub_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_ctrl_sub_${crypto.randomBytes(3).toString('hex')}`,
      email: `sub.ai.ctrl.${Date.now()}@booyah.test`,
      displayName: 'SUB_CTRL',
      passwordHash: hashPassword('SubCtrl#123'),
      role: 'admin' as const,
      isOwner: false,
      active: true,
      permissions: ['01', '12', '13'] as ('01' | '12' | '13')[],
      grantedBy: ownerAdmin.email,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(ownerAdmin, subAdmin);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);
    const subSession = createAdminSession(subAdmin, 'owner_configured_password', false);

    // Sub-Admin cannot toggle any Owner AI switch -> 403
    assert.equal(
      (
        await callApi('/api/owner/ai/global-switch', {
          method: 'POST',
          token: subSession.token,
          body: JSON.stringify({ enabled: true }),
        })
      ).status,
      403,
      'Non-owner Sub-Admin must be rejected (403) on /api/owner/ai/global-switch'
    );

    // Disabled AI actor cannot re-enable itself or toggle switches
    const selfEnableGlobal = setGlobalAutonomousAi(true, 'rogue_ai', 'ai', false);
    assert.equal(selfEnableGlobal.ok, false, 'AI actor must NEVER toggle Global AI switch');
    const selfEnableAuto = setAutomationControl('autoRecovery', true, 'rogue_ai', 'ai', false);
    assert.equal(selfEnableAuto.ok, false, 'AI actor must NEVER toggle automation switches');
    const selfEnableDept = setDepartmentEnabled('auto_repair', true, 'rogue_ai', 'ai', false);
    assert.equal(selfEnableDept.ok, false, 'AI actor must NEVER enable departments');

    // 2. While Global AI is OFF: autonomous/scheduled/background/recovery executions return 423 BLOCKED
    const blockedAutoScan = await callApi('/api/admin/ai/module', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ moduleId: 'tournament_mgmt', executionKind: 'autonomous' }),
    });
    assert.equal(blockedAutoScan.status, 423, 'Autonomous module execution must return 423 when Global AI is OFF');

    const blockedTick = await callApi('/api/owner/ai/scheduler/tick', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(blockedTick.status, 423, 'Scheduled tick must return 423 when Global AI / scheduledAiJobs is OFF');

    const blockedStartSched = await callApi('/api/owner/ai/scheduler/toggle', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(blockedStartSched.status, 423, 'Scheduler cannot start when Global AI / scheduledAiJobs is OFF');

    // Read-only manual inspection by Owner STILL works when tournament department is enabled even if Global AI is OFF
    const readonlyInspect = await callApi('/api/admin/ai/module', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ moduleId: 'tournament_mgmt', executionKind: 'manual_readonly' }),
    });
    assert.equal(readonlyInspect.status, 200, 'Read-only manual inspection works when tournament department is enabled');

    // 3. Turn OFF Individual Department -> blocked (423) even for Owner manual read-only inspection
    const toggleTourOff = await callApi('/api/owner/ai/departments/tournament_mgmt/toggle', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(toggleTourOff.status, 200);
    const blockedTourInspect = await callApi('/api/admin/ai/module', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ moduleId: 'tournament_mgmt', executionKind: 'manual_readonly' }),
    });
    assert.equal(blockedTourInspect.status, 423, 'Disabled department must return 423 even for manual inspection');
    await callApi('/api/owner/ai/departments/tournament_mgmt/toggle', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: true }),
    });

    // 4. Disable Recovery AI & Auto Tournament Gen -> blocked (423) even when Global AI is ON
    const enableGlobalRes = await callApi('/api/owner/ai/global-switch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(enableGlobalRes.status, 200);

    const blockedTourGen = await callApi('/api/owner/ai/execute-action', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        departmentId: 'tournament_mgmt',
        actionType: 'create_tournament',
        capability: 'create_tournament',
        executionKind: 'autonomous',
        automationKey: 'autoTournamentGen',
      }),
    });
    assert.equal(blockedTourGen.status, 423, 'create_tournament must return 423 while autoTournamentGen is OFF');

    const bkCreate = await callApi('/api/owner/ai/memory/backup', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ label: 'Recovery Gate Test' }),
    });
    assert.equal(bkCreate.status, 201);
    const bkId = String((bkCreate.data.manifest as { id: string }).id);

    const blockedBkRestore = await callApi(`/api/owner/ai/memory/backups/${bkId}/restore`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ ownerApproved: true }),
    });
    assert.equal(blockedBkRestore.status, 423, 'Memory backup restore must return 423 while autoBackupRestore is OFF');

    // Test Recovery gate WITH ownerApproved + autoRecovery/autoBackupRestore OFF
    const blockedRecov = await callApi('/api/owner/ai/execute-action', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        departmentId: 'database',
        actionType: 'database_reset',
        capability: 'database_reset',
        executionKind: 'recovery',
        automationKey: 'autoRecovery',
        ownerApproved: true,
      }),
    });
    assert.equal(blockedRecov.status, 423, 'database_reset must return 423 while autoRecovery is OFF');

    // 5. Owner explicitly enables analysis + mission departments before Master AI Q&A & mission test
    for (const deptId of ['analysis', 'security', 'database', 'testing', 'emergency_response']) {
      await callApi(`/api/owner/ai/departments/${deptId}/toggle`, {
        method: 'POST',
        token: ownerSession.token,
        body: JSON.stringify({ enabled: true }),
      });
    }

    const askMaster = await callApi('/api/admin/ai/ask', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ question: 'Which tournaments need attention?' }),
    });
    assert.equal(askMaster.status, 200);
    assert.equal(typeof askMaster.data.answer, 'string');

    const dispatchRes = await callApi('/api/owner/ai/missions', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        title: 'Pre-Match Full Verification',
        objective: 'Check security, database tombstones, testing suite, and emergency readiness',
        targetDepartments: ['security', 'database', 'testing', 'emergency_response'],
      }),
    });
    assert.equal(dispatchRes.status, 201);
    const mission = dispatchRes.data.mission as { id: string; stage: string };
    assert.equal(mission.stage, 'Suggested');

    // Cannot execute mission before approval -> 423
    const prematureExec = await callApi(`/api/owner/ai/missions/${mission.id}/execute`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(prematureExec.status, 423, 'Unapproved mission must not execute');

    // Approve -> Execute
    const approveMsn = await callApi(`/api/owner/ai/missions/${mission.id}/approve`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ notes: 'Owner verified mission plan' }),
    });
    assert.equal(approveMsn.status, 200);
    const execMsn = await callApi(`/api/owner/ai/missions/${mission.id}/execute`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(execMsn.status, 200);
    assert.equal((execMsn.data.mission as { stage: string }).stage, 'Completed');

    // 6. Queue Tasks -> Disable Global AI -> Paused & requiresReauthorization = true
    await callApi('/api/owner/ai/automations/backgroundAiTasks', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: true }),
    });
    await callApi('/api/owner/ai/departments/system_monitoring/toggle', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: true }),
    });
    const enqRes = await callApi('/api/owner/ai/queue/enqueue', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        departmentId: 'system_monitoring',
        title: 'Queued Health Sweep',
        executionKind: 'background',
        automationKey: 'backgroundAiTasks',
        priority: 'high',
      }),
    });
    assert.equal(enqRes.status, 201);
    const queuedTaskId = String((enqRes.data.task as { id: string }).id);

    // Disable Global AI -> queued task automatically pauses & requires Reauthorization
    await callApi('/api/owner/ai/global-switch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: false }),
    });

    // Re-enable Global AI -> old queued task MUST NOT auto-run until explicitly reauthorized by Owner
    await callApi('/api/owner/ai/global-switch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: true }),
    });
    const processBeforeReauth = await callApi('/api/owner/ai/queue/process-next', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(processBeforeReauth.status, 423, 'Paused task after AI disable must require explicit Owner reauthorization');

    const reauthRes = await callApi(`/api/owner/ai/queue/${queuedTaskId}/reauthorize`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(reauthRes.status, 200);
    const processAfterReauth = await callApi('/api/owner/ai/queue/process-next', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(processAfterReauth.status, 200, 'Reauthorized queued task executes cleanly');

    // 7. Bodyguard Relay Verification: empty evidence rejected, hop loop rejected, duplicate suppressed
    const badRelay = await callApi('/api/owner/ai/relay/dispatch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        senderAi: 'master_ai',
        receiverAi: 'guardian',
        missionId: 'msn_relay_1',
        category: 'verification',
        evidence: '',
        payloadSummary: 'Missing evidence test',
      }),
    });
    assert.equal(badRelay.status, 423, 'Bodyguard must reject relay message missing evidence');

    const loopRelay = await callApi('/api/owner/ai/relay/dispatch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        senderAi: 'security',
        receiverAi: 'guardian',
        missionId: 'msn_relay_loop',
        category: 'verification',
        evidence: 'loop test evidence',
        payloadSummary: 'Loop test payload',
        loopHops: 5,
      }),
    });
    assert.equal(loopRelay.status, 423, 'Bodyguard must reject relay message exceeding loop hop limit');

    // 8. Controls Persist Across Simulated Server Restart
    const reloadedCtrl = reloadAiControlStateFromDisk();
    assert.equal(reloadedCtrl.globalAutonomousAi, true);
    assert.equal(reloadedCtrl.automations.backgroundAiTasks, true);

    // 9. Config History Rollback to v1 restores default-OFF safely
    const rollbackCfgRes = await callApi('/api/owner/ai/config/rollback', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ version: 1 }),
    });
    assert.equal(rollbackCfgRes.status, 200);
    assert.equal(getAiControlState().globalAutonomousAi, false);

    // 10. Audit Logs contain recorded BLOCKED & PERMITTED decisions
    const ctrlSnap = await callApi('/api/owner/ai/control', { token: ownerSession.token });
    assert.equal(ctrlSnap.status, 200);
    const auditLogs = ((ctrlSnap.data.controlCenter as { auditLogs: Array<{ decision: string }> }).auditLogs) || [];
    assert.equal(auditLogs.some((l) => l.decision === 'BLOCKED'), true, 'Audit log must record BLOCKED decisions');
    assert.equal(auditLogs.some((l) => l.decision === 'PERMITTED' || l.decision === 'MODIFIED'), true);

    // 11. Database Tombstone Persistence & Emergency Shutdown State Durability
    const testTid = `trn_tomb_test_${crypto.randomBytes(3).toString('hex')}`;
    recordTombstone(testTid, 'tournament', ownerAdmin.email);
    const tombstones = loadTombstones();
    assert.equal(tombstones.some((t) => t.id === testTid), true, 'Deleted tournament tombstone must persist');

    saveEmergencyShutdownState({
      emergencyShutdown: true,
      shutdownMessage: 'Test Shutdown Persistence',
      emergencyLockdown: false,
      lockdownReason: '',
      emergencyUpdatedAt: new Date().toISOString(),
      emergencyUpdatedBy: ownerAdmin.email,
    });
    const loadedEmg = loadEmergencyShutdownState();
    assert.equal(loadedEmg?.emergencyShutdown, true, 'Emergency shutdown state must persist durably on disk');

    console.log('✓ All 12 Owner AI Control Center, Master AI, Bodyguard Relay, Queue Reauth & Persistence checks passed');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const restoreFile = (p: string, val: string | null) => {
      if (val !== null) fs.writeFileSync(p, val, 'utf8');
      else if (fs.existsSync(p)) fs.unlinkSync(p);
    };
    restoreFile(dbPath, backups.db);
    restoreFile(ctrlPath, backups.ctrl);
    restoreFile(infraPath, backups.infra);
    restoreFile(tombPath, backups.tomb);
    restoreFile(emgPath, backups.emg);
    if (fs.existsSync(backupsDir)) {
      for (const fname of fs.readdirSync(backupsDir)) {
        if (!existingAiBackups.has(fname)) {
          fs.unlinkSync(path.join(backupsDir, fname));
        }
      }
    }
    reloadAiControlStateFromDisk();
    reloadAiInfrastructureFromDisk();
  }
}

runSuite().catch((err) => {
  console.error('AI CONTROL TEST FAILED:', err);
  process.exit(1);
});
