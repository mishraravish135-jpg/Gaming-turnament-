/**
 * BOOYAH ARENA — Phase 2 Master AI Intelligence, 13-Department Functional Verification,
 * Bodyguard Relay, Auto Repair Lifecycle, Tournament Safety & Emergency Durability Suite
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

async function runPhase2Suite() {
  const dataDir = path.resolve(process.cwd(), 'data');
  const dbPath = path.join(dataDir, 'booyah_arena_db.json');
  const ctrlPath = path.join(dataDir, 'ai_control_state.json');
  const infraPath = path.join(dataDir, 'ai_infrastructure_state.json');
  const secretPath = path.join(dataDir, 'ai_model_secret.json');
  const tombPath = path.join(dataDir, 'tombstones.json');
  const emgPath = path.join(dataDir, 'emergency_shutdown.json');
  const memDir = path.join(dataDir, 'ai_memory');
  const backupsDir = path.join(dataDir, 'ai_backups');
  const checkpointsDir = path.join(dataDir, 'ai_checkpoints');
  const countdownPath = path.resolve(process.cwd(), 'src', 'components', 'Countdown.tsx');

  const snapshotFiles: Record<string, string | null> = {
    db: fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf8') : null,
    ctrl: fs.existsSync(ctrlPath) ? fs.readFileSync(ctrlPath, 'utf8') : null,
    infra: fs.existsSync(infraPath) ? fs.readFileSync(infraPath, 'utf8') : null,
    secret: fs.existsSync(secretPath) ? fs.readFileSync(secretPath, 'utf8') : null,
    tomb: fs.existsSync(tombPath) ? fs.readFileSync(tombPath, 'utf8') : null,
    emg: fs.existsSync(emgPath) ? fs.readFileSync(emgPath, 'utf8') : null,
    countdown: fs.existsSync(countdownPath) ? fs.readFileSync(countdownPath, 'utf8') : null,
  };

  const memorySnapshot = new Map<string, string>();
  const existingMemoryFiles = new Set<string>();
  if (fs.existsSync(memDir)) {
    for (const fname of fs.readdirSync(memDir)) {
      existingMemoryFiles.add(fname);
      memorySnapshot.set(fname, fs.readFileSync(path.join(memDir, fname), 'utf8'));
    }
  }
  const existingBackupFiles = new Set(fs.existsSync(backupsDir) ? fs.readdirSync(backupsDir) : []);
  const existingCheckpointDirs = new Set(fs.existsSync(checkpointsDir) ? fs.readdirSync(checkpointsDir) : []);

  const expressMod = await import('express');
  const { createApiRouter } = await import('./server/routes.ts');
  const { createAdminSession, hashPassword } = await import('./server/auth.ts');
  const {
    getDb,
    saveDb,
    reloadDbFromDisk,
    loadEmergencyShutdownState,
    saveEmergencyShutdownState,
    loadTombstones,
  } = await import('./server/db.ts');
  const {
    ALL_DEPARTMENT_IDS,
    reloadAiControlStateFromDisk,
    setGlobalAutonomousAi,
    setAutomationControl,
    setDepartmentEnabled,
  } = await import('./server/aiControl.ts');
  const { reloadAiInfrastructureFromDisk } = await import('./server/aiInfrastructure.ts');

  const app = expressMod.default();
  app.set('trust proxy', 1);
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

  let passedChecks = 0;
  function pass(label: string) {
    passedChecks += 1;
    console.log(`  [PASS ${passedChecks}] ${label}`);
  }

  try {
    // Isolate boot state cleanly for verification
    if (fs.existsSync(ctrlPath)) fs.unlinkSync(ctrlPath);
    if (fs.existsSync(infraPath)) fs.unlinkSync(infraPath);
    if (fs.existsSync(secretPath)) fs.unlinkSync(secretPath);
    reloadAiControlStateFromDisk();
    reloadAiInfrastructureFromDisk();

    const db = getDb();
    db.admin_settings.emergencyShutdown = false;
    db.admin_settings.emergencyLockdown = false;
    saveEmergencyShutdownState({ emergencyShutdown: false, emergencyLockdown: false });

    const nowIso = new Date().toISOString();
    const ownerAdmin = {
      id: `adm_p2_own_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_p2_own_${crypto.randomBytes(3).toString('hex')}`,
      email: `owner.p2.${Date.now()}@booyah.test`,
      displayName: 'OWNER_PHASE2',
      passwordHash: hashPassword(`OwnP2#${crypto.randomBytes(6).toString('hex')}`),
      role: 'admin' as const,
      isOwner: true,
      active: true,
      permissions: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'] as (
        | '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'
      )[],
      grantedBy: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const subAdmin = {
      id: `adm_p2_sub_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_p2_sub_${crypto.randomBytes(3).toString('hex')}`,
      email: `sub.p2.${Date.now()}@booyah.test`,
      displayName: 'SUB_PHASE2',
      passwordHash: hashPassword('SubP2#123'),
      role: 'admin' as const,
      isOwner: false,
      active: true,
      permissions: ['01', '03', '12', '13'] as ('01' | '03' | '12' | '13')[],
      grantedBy: ownerAdmin.email,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.admin_accounts.push(ownerAdmin, subAdmin);
    saveDb(db);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);
    const subSession = createAdminSession(subAdmin, 'owner_configured_password', false);

    // =========================================================================
    // TEST 1: MASTER AI INTELLIGENCE & CONFIGURABLE EXTERNAL MODEL ADAPTER
    // =========================================================================
    console.log('\n--- TEST 1: Master AI Model Engine Adapter, SSRF & Honest Fallback ---');

    for (const badUrl of [
      'http://api.openai.com/v1/chat/completions',
      'https://127.0.0.1:8443/v1/chat/completions',
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/v1/models',
    ]) {
      const badRes = await callApi('/api/owner/ai/model-engine', {
        method: 'POST',
        token: ownerSession.token,
        body: JSON.stringify({
          externalProviderName: 'openai',
          externalModelName: 'gpt-4o-mini',
          externalEndpointUrl: badUrl,
        }),
      });
      assert.equal(badRes.status, 400, `Expected SSRF/insecure URL blocked (${badUrl})`);
    }
    pass('Rejected insecure/private/loopback model endpoints cleanly (SSRF guard)');

    // Configure valid public HTTPS endpoint without credentials
    const noCredRes = await callApi('/api/owner/ai/model-engine', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        activeEngine: 'external-adapter',
        externalProviderName: 'openai',
        externalModelName: 'gpt-4o-mini',
        externalEndpointUrl: 'https://invalid.booyah-arena-test.example/v1/chat/completions',
      }),
    });
    assert.equal(noCredRes.status, 400, 'Must reject external-adapter activation without credentials');

    // Save config + API key (stays local-deterministic until connection test passes)
    const testSecret = `sk-booyah-phase2-secret-${crypto.randomBytes(6).toString('hex')}`;
    const saveCredRes = await callApi('/api/owner/ai/model-engine', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        activeEngine: 'local-deterministic',
        externalProviderName: 'openai',
        externalModelName: 'gpt-4o-mini',
        externalEndpointUrl: 'https://invalid.booyah-arena-test.example/v1/chat/completions',
        externalApiKey: testSecret,
        rateLimitPerMinute: 15,
      }),
    });
    assert.equal(saveCredRes.status, 200);
    assert.ok(!saveCredRes.raw.includes(testSecret), 'Raw API key must NEVER appear in API response');
    const savedMe = saveCredRes.data.modelEngine as Record<string, unknown>;
    assert.equal(savedMe.hasCredentials, true);
    assert.equal(savedMe.connectionVerified, false);
    assert.equal(savedMe.externalStatus, 'Configured · Untested');
    assert.equal(savedMe.activeEngine, 'local-deterministic');

    // Attempt activation before running connection test -> must reject cleanly
    const untestedAct = await callApi('/api/owner/ai/model-engine', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ activeEngine: 'external-adapter' }),
    });
    assert.equal(untestedAct.status, 400, 'Cannot activate external-adapter before connection test succeeds');

    // Live connection test against non-existent external host -> fails honestly
    const testConnRes = await callApi('/api/owner/ai/model-engine/test', {
      method: 'POST',
      token: ownerSession.token,
    });
    assert.equal(testConnRes.status, 200);
    assert.equal(testConnRes.data.ok, false, 'Unreachable external model test must report ok=false');
    const failedMe = testConnRes.data.modelEngine as Record<string, unknown>;
    assert.equal(failedMe.connectionVerified, false);
    assert.equal(failedMe.externalStatus, 'Connection Failed');
    assert.equal(failedMe.activeEngine, 'local-deterministic');
    assert.ok(Number(failedMe.totalFailures) >= 1, 'Connection failure must increment totalFailures');
    pass('External adapter refuses false activation and updates Connection Failed telemetry on live test failure');

    // Query Master AI -> falls back honestly to local-deterministic
    setDepartmentEnabled('analysis', true, ownerAdmin.email, 'owner', true);
    const askRes = await callApi('/api/admin/ai/ask', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ question: 'Analyze tournament slots, database persistence and error telemetry status.' }),
    });
    assert.equal(askRes.status, 200);
    assert.equal(askRes.data.modelUsed, 'local-deterministic');
    assert.ok(String(askRes.data.answer || '').length > 40);
    assert.ok(!String(askRes.data.aiStatusMessage || '').includes('External Verified'), 'Must not claim external active');

    // Clear API key
    const clearRes = await callApi('/api/owner/ai/model-engine', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        activeEngine: 'local-deterministic',
        externalProviderName: '',
        externalModelName: '',
        externalEndpointUrl: '',
        clearExternalApiKey: true,
      }),
    });
    assert.equal(clearRes.status, 200);
    assert.equal((clearRes.data.modelEngine as Record<string, unknown>).hasCredentials, false);
    assert.equal((clearRes.data.modelEngine as Record<string, unknown>).externalStatus, 'Unconfigured');
    pass('Master AI falls back cleanly to local deterministic engine and clears credentials safely');

    // =========================================================================
    // TEST 2: INDIVIDUAL FUNCTIONAL VERIFICATION OF ALL 14 AI DEPARTMENTS
    // =========================================================================
    console.log('\n--- TEST 2: All 14 AI Departments Individual API, Memory & Gate Tests ---');
    assert.equal(ALL_DEPARTMENT_IDS.length, 14);

    const invalidDeptRes = await callApi('/api/admin/ai/departments/not_a_dept', {
      token: ownerSession.token,
    });
    assert.equal(invalidDeptRes.status, 400);

    for (const deptId of ALL_DEPARTMENT_IDS) {
      setDepartmentEnabled(deptId, true, ownerAdmin.email, 'owner', true);
      const infoRes = await callApi(`/api/admin/ai/departments/${deptId}`, {
        token: ownerSession.token,
      });
      assert.equal(infoRes.status, 200, `GET /departments/${deptId} should return 200`);
      assert.ok(infoRes.data.department, `Department state missing for ${deptId}`);
      assert.ok(infoRes.data.memory, `Memory missing for ${deptId}`);

      const runRes = await callApi(`/api/admin/ai/departments/${deptId}/run`, {
        method: 'POST',
        token: ownerSession.token,
        body: JSON.stringify({ focusTopic: `phase2 functional check (${deptId})`, executionKind: 'manual_readonly' }),
      });
      assert.equal(runRes.status, 200, `POST /departments/${deptId}/run should return 200`);
      assert.ok(
        runRes.data.metrics && typeof runRes.data.metrics === 'object',
        `${deptId} must return real computed metrics`
      );
      assert.ok(Array.isArray(runRes.data.findings), `${deptId} must return findings array`);
      assert.ok(
        Array.isArray(runRes.data.recommendations) && runRes.data.recommendations.length > 0,
        `${deptId} must return actionable recommendations`
      );

      const memFile = path.join(memDir, `${deptId}.json`);
      assert.ok(fs.existsSync(memFile), `Isolated memory file ${deptId}.json must exist on disk`);
      const parsedMem = JSON.parse(fs.readFileSync(memFile, 'utf8')) as {
        departmentId: string;
        entryCount: number;
        integrityHash: string;
      };
      assert.equal(parsedMem.departmentId, deptId);
      assert.ok(parsedMem.entryCount >= 1, `Memory entryCount must increment for ${deptId}`);
      assert.equal(parsedMem.integrityHash.length, 64, `SHA-256 hash expected for ${deptId}`);

      const postInfo = await callApi(`/api/admin/ai/departments/${deptId}`, { token: ownerSession.token });
      const deptObj = postInfo.data.department as { executionsCount: number; lastExecutionAt: string | null };
      assert.ok(deptObj.executionsCount >= 1, `${deptId} executionsCount must increment`);
      assert.ok(Boolean(deptObj.lastExecutionAt), `${deptId} lastExecutionAt must populate`);
    }
    pass(`All ${ALL_DEPARTMENT_IDS.length} departments executed individually with real metrics, isolated memory, and audit state`);

    // Verify per-department disable gate blocks execution
    setDepartmentEnabled('security', false, ownerAdmin.email, 'owner', true);
    const blockedDeptRes = await callApi('/api/admin/ai/departments/security/run', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ executionKind: 'manual_readonly' }),
    });
    assert.equal(blockedDeptRes.status, 423, 'Disabled department must return 423 LOCKED');
    setDepartmentEnabled('security', true, ownerAdmin.email, 'owner', true);
    pass('Disabled AI department strictly returns 423 and resumes cleanly when re-enabled');

    // =========================================================================
    // TEST 3: BODYGUARD RELAY NETWORK & CONFLICT MEMORY PROPAGATION
    // =========================================================================
    console.log('\n--- TEST 3: Bodyguard Relay Network Validation, Loop, Duplicate & Anomaly Log ---');
    const missionId = `msn_p2_${Date.now()}`;

    const validRelay = await callApi('/api/owner/ai/relay/dispatch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        senderAi: 'tournament_mgmt',
        receiverAi: 'guardian',
        missionId,
        priority: 'high',
        category: 'verification',
        evidence: 'Tournament slot capacity audit confirmed zero overflow across active events',
        payloadSummary: `Verified tournament slot state (${Date.now()})`,
      }),
    });
    assert.equal(validRelay.status, 201);
    assert.equal((validRelay.data.message as { verificationStatus: string }).verificationStatus, 'Verified');

    // Missing evidence -> rejected 423 + anomaly propagated to Master AI analysis memory
    const noEvidenceRelay = await callApi('/api/owner/ai/relay/dispatch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        senderAi: 'bug_detection',
        receiverAi: 'guardian',
        missionId,
        category: 'diagnostic',
        evidence: '',
        payloadSummary: 'Empty evidence anomaly check',
      }),
    });
    assert.equal(noEvidenceRelay.status, 423);
    assert.equal((noEvidenceRelay.data.message as { verificationStatus: string }).verificationStatus, 'Rejected');

    // Duplicate message suppression
    const dupPayload = `Duplicate relay test payload ${Date.now()}`;
    const firstDup = await callApi('/api/owner/ai/relay/dispatch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        senderAi: 'research',
        receiverAi: 'analysis',
        missionId,
        category: 'coordination',
        evidence: 'Verified audit context',
        payloadSummary: dupPayload,
      }),
    });
    assert.equal(firstDup.status, 201);
    const secondDup = await callApi('/api/owner/ai/relay/dispatch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        senderAi: 'research',
        receiverAi: 'analysis',
        missionId,
        category: 'coordination',
        evidence: 'Verified audit context',
        payloadSummary: dupPayload,
      }),
    });
    assert.equal(secondDup.status, 423);
    assert.equal((secondDup.data.message as { duplicateBlocked: boolean }).duplicateBlocked, true);

    // Loop Guard (hops > 4)
    const loopRelay = await callApi('/api/owner/ai/relay/dispatch', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        senderAi: 'testing',
        receiverAi: 'development',
        missionId,
        category: 'coordination',
        evidence: 'Loop guard hop verification',
        payloadSummary: `Loop hop=5 check ${Date.now()}`,
        loopHops: 5,
      }),
    });
    assert.equal(loopRelay.status, 423);
    assert.equal((loopRelay.data.message as { loopDetected: boolean }).loopDetected, true);

    // Relay summary endpoint + analysis anomaly memory propagation check
    const relayList = await callApi('/api/owner/ai/relay/messages', { token: ownerSession.token });
    assert.equal(relayList.status, 200);
    const summary = relayList.data.summary as {
      verified: number;
      rejected: number;
      duplicateBlocked: number;
      loopDetected: number;
    };
    assert.ok(summary.verified >= 1 && summary.rejected >= 1 && summary.duplicateBlocked >= 1 && summary.loopDetected >= 1);

    const analysisMem = JSON.parse(fs.readFileSync(path.join(memDir, 'analysis.json'), 'utf8')) as {
      entries: { accuracyTag: string; key: string }[];
    };
    assert.ok(
      analysisMem.entries.some((e) => e.accuracyTag === 'anomaly' && e.key.startsWith('relay_alert_')),
      'Bodyguard relay rejections must automatically report anomaly to Master AI analysis memory'
    );
    pass('Bodyguard relay verified evidence gate, duplicate suppression, loop guard, and Master AI anomaly propagation');

    // =========================================================================
    // TEST 4: AUTO REPAIR LIFECYCLE (SANDBOX -> GUARDIAN -> OWNER APPLY -> ROLLBACK)
    // =========================================================================
    console.log('\n--- TEST 4: Auto Repair Proposal, Sandbox, Guardian, Approval, Apply & Rollback ---');

    // 4a: Forbidden path rejected by Guardian
    const forbiddenProp = await callApi('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'firebase_owner',
        issueDescription: 'Attempt unauthorized rules change',
        customPatchHunk: {
          filePath: 'firestore.rules',
          findText: 'rules_version',
          replaceText: 'rules_version',
          rationale: 'Test forbidden file rejection',
        },
      }),
    });
    assert.equal(forbiddenProp.status, 201);
    const forbiddenObj = forbiddenProp.data.proposal as { approvalStatus: string };
    assert.equal(forbiddenObj.approvalStatus, 'Guardian Rejected', 'Protected files must be rejected by Guardian');

    // 4b: Broken TypeScript patch fails isolated sandbox check -> Guardian Rejected
    const brokenProp = await callApi('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'ui',
        issueDescription: 'Broken syntax test',
        customPatchHunk: {
          filePath: 'src/components/Countdown.tsx',
          findText: "import { useEffect, useState } from 'react';",
          replaceText: "import { useEffect, useState } from 'react'; const ___BROKEN_TS: number = 'oops';",
          rationale: 'Intentional TypeScript error to verify sandbox isolation',
        },
      }),
    });
    assert.equal(brokenProp.status, 201);
    const brokenObj = brokenProp.data.proposal as {
      approvalStatus: string;
      isolationTestResult: { passed: boolean };
    };
    assert.equal(brokenObj.isolationTestResult.passed, false);
    assert.equal(brokenObj.approvalStatus, 'Guardian Rejected');

    // 4c: Valid patch -> passes sandbox + Guardian -> Sub-Admin blocked -> AutoRepair OFF blocked -> Apply -> Rollback
    const validProp = await callApi('/api/admin/ai/repairs/propose', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        feature: 'ui',
        issueDescription: 'Harmless verification annotation in Countdown.tsx',
        customPatchHunk: {
          filePath: 'src/components/Countdown.tsx',
          findText: "import { useEffect, useState } from 'react';",
          replaceText: "import { useEffect, useState } from 'react'; // phase2-repair-verified",
          rationale: 'Phase 2 lifecycle verification comment',
        },
      }),
    });
    assert.equal(validProp.status, 201);
    const validObj = validProp.data.proposal as {
      id: string;
      approvalStatus: string;
      isolationTestResult: { passed: boolean };
      guardianReview: { verdict: string };
    };
    assert.equal(validObj.isolationTestResult.passed, true);
    assert.equal(validObj.guardianReview.verdict, 'Approved');
    assert.equal(validObj.approvalStatus, 'Awaiting Admin Approval');

    // Sub-Admin cannot apply
    const subApply = await callApi(`/api/admin/ai/repairs/${validObj.id}/apply`, {
      method: 'POST',
      token: subSession.token,
      body: JSON.stringify({ note: 'Unauthorized sub-admin apply' }),
    });
    assert.equal(subApply.status, 403, 'Sub-Admin must be forbidden from applying live patches');

    // Owner blocked while autoRepair switch is OFF
    const gatedApply = await callApi(`/api/admin/ai/repairs/${validObj.id}/apply`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ note: 'Attempt while autoRepair OFF' }),
    });
    assert.equal(gatedApply.status, 400, 'Owner apply must be blocked while Global AI / autoRepair are OFF');

    // Enable Global AI + autoRepair, apply patch, verify live file + tsc check, then rollback
    setGlobalAutonomousAi(true, ownerAdmin.email, 'owner', true);
    setAutomationControl('autoRepair', true, ownerAdmin.email, 'owner', true);
    const applyRes = await callApi(`/api/admin/ai/repairs/${validObj.id}/apply`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ note: 'Owner Phase 2 approved apply' }),
    });
    assert.equal(applyRes.status, 200);
    const appliedProp = applyRes.data.proposal as {
      approvalStatus: string;
      finalTestResult?: { passed: boolean };
    };
    assert.equal(appliedProp.approvalStatus, 'Approved & Applied');
    assert.equal(appliedProp.finalTestResult?.passed, true);
    assert.ok(fs.readFileSync(countdownPath, 'utf8').includes('// phase2-repair-verified'));

    const rollbackRes = await callApi(`/api/admin/ai/repairs/${validObj.id}/rollback`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ reason: 'Phase 2 verification complete — clean rollback check' }),
    });
    assert.equal(rollbackRes.status, 200);
    assert.equal((rollbackRes.data.proposal as { approvalStatus: string }).approvalStatus, 'Rolled Back');
    assert.equal(
      fs.readFileSync(countdownPath, 'utf8'),
      snapshotFiles.countdown,
      'Manual rollback must restore exact original file bytes'
    );
    pass('Auto Repair lifecycle (forbidden block, broken sandbox fail, Guardian approval, gate check, apply & byte-exact rollback) verified');

    // =========================================================================
    // TEST 5: TOURNAMENT & DATABASE SAFETY (TOMBSTONES, DATES, SLOTS, RESTART)
    // =========================================================================
    console.log('\n--- TEST 5: Tournament Tombstones, Dates, Slot Consistency & Restart Persistence ---');
    const futureReg = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
    const futureStart = new Date(Date.now() + 96 * 3600 * 1000).toISOString();
    const createTourRes = await callApi('/api/admin/tournaments', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        title: `PHASE2 SAFETY CUP ${Date.now()}`,
        mode: 'Squad',
        map: 'Bermuda',
        entryType: 'Free',
        entryFee: 0,
        prizePool: 1000,
        maxSlots: 4,
        registrationOpenAt: new Date(Date.now() - 3600 * 1000).toISOString(),
        registrationDeadline: futureReg,
        startTime: futureStart,
        description: 'Phase 2 persistence & tombstone test event',
      }),
    });
    assert.equal(createTourRes.status, 201, `Create tournament failed: ${createTourRes.raw}`);
    const createdTour = createTourRes.data.tournament as { id: string; title: string };

    // Simulate player registration on created tournament via public/player flow or direct registration verification
    const testUser = db.users.find((u) => u.role === 'player');
    assert.ok(testUser, 'Seed player user must exist for slot consistency check');
    const { signToken } = await import('./server/auth.ts');
    const playerToken = signToken(testUser.id, testUser.role);
    const regRes = await callApi(`/api/tournaments/${createdTour.id}/register-squad`, {
      method: 'POST',
      token: playerToken,
      body: JSON.stringify({
        tournamentId: createdTour.id,
        squadName: 'PHANTOM SQUAD',
        captainName: 'Test Captain',
        captainUid: '777000111',
        captainContact: '9876543210',
        players: [
          { playerName: 'Player One', ign: 'P2_CAPTAIN', ffUid: '777000111', currentRank: 'Heroic', playerLevel: 70 },
          { playerName: 'Player Two', ign: 'P2_RUSHER', ffUid: '777000222', currentRank: 'Heroic', playerLevel: 68 },
          { playerName: 'Player Three', ign: 'P2_SNIPER', ffUid: '777000333', currentRank: 'Diamond', playerLevel: 65 },
          { playerName: 'Player Four', ign: 'P2_SUPPORT', ffUid: '777000444', currentRank: 'Diamond', playerLevel: 64 },
        ],
      }),
    });
    assert.equal(regRes.status, 201, `Registration failed: ${regRes.raw}`);
    const createdReg = regRes.data.registration as { slotNumber: number; status: string };
    assert.equal(createdReg.status, 'Pending Verification');
    assert.equal(createdReg.slotNumber, 1);

    // Reload DB from disk (simulate restart) & verify tournament + slot persisted + date safety
    const reloadedAfterCreate = reloadDbFromDisk();
    const persistedTour = reloadedAfterCreate.tournaments.find((t) => t.id === createdTour.id);
    assert.ok(persistedTour, 'Created tournament must survive server restart/reload');
    assert.ok(Boolean(persistedTour.registrationOpenAt), 'registrationOpenAt must never be undefined');
    assert.ok(
      new Date(persistedTour.startTime).getTime() > new Date(persistedTour.registrationDeadline).getTime(),
      'Tournament startTime must remain after registrationDeadline'
    );

    // Test automatic date repair on Upcoming tournament with corrupted past/inverted timestamps
    persistedTour.registrationDeadline = '2020-01-01T00:00:00.000Z';
    persistedTour.startTime = '2019-12-31T00:00:00.000Z';
    persistedTour.registrationOpenAt = '';
    saveDb(reloadedAfterCreate);
    const reloadedDateFixed = reloadDbFromDisk();
    const repairedTour = reloadedDateFixed.tournaments.find((t) => t.id === createdTour.id)!;
    assert.ok(Boolean(repairedTour.registrationOpenAt), 'Missing registrationOpenAt must self-heal on load');
    assert.ok(
      new Date(repairedTour.registrationDeadline).getTime() > Date.now(),
      'Expired Upcoming registrationDeadline must normalize forward safely'
    );
    assert.ok(
      new Date(repairedTour.startTime).getTime() > new Date(repairedTour.registrationDeadline).getTime(),
      'Inverted Upcoming startTime must repair after registrationDeadline'
    );

    // Delete tournament & verify tombstone blocks regeneration across restart
    const delRes = await callApi(`/api/admin/tournaments/${createdTour.id}`, {
      method: 'DELETE',
      token: ownerSession.token,
    });
    assert.equal(delRes.status, 200);
    assert.ok(
      loadTombstones().some((t) => t.id === createdTour.id),
      'Deleted tournament ID must be recorded in tombstones.json'
    );
    const postDeleteReload = reloadDbFromDisk();
    assert.equal(
      postDeleteReload.tournaments.some((t) => t.id === createdTour.id),
      false,
      'Deleted tournament must never regenerate after server reload'
    );
    pass('Tournament creation, slot counts, date normalization, persistence across reload, and tombstone deletion verified');

    // =========================================================================
    // TEST 6: EMERGENCY SYSTEM DURABILITY & OWNER-ONLY RECOVERY
    // =========================================================================
    console.log('\n--- TEST 6: Emergency System Shutdown Persistence Across Restart & Recovery ---');
    const emgMsg = 'Phase 2 emergency verification drill';
    const enableEmg = await callApi('/api/owner/security/shutdown', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: true, message: emgMsg }),
    });
    assert.equal(enableEmg.status, 200);
    const emgState = loadEmergencyShutdownState();
    assert.ok(emgState);
    assert.equal(emgState.emergencyShutdown, true);

    // Simulate restart (reload DB from disk)
    const reloadedEmergencyDb = reloadDbFromDisk();
    assert.equal(reloadedEmergencyDb.admin_settings.emergencyShutdown, true, 'Emergency Shutdown must survive server restart');

    // Public overview reports shutdown=true; player registration blocked with 503 SYSTEM_SHUTDOWN
    const pubStatus = await callApi('/api/public/overview');
    assert.equal(pubStatus.status, 200);
    assert.equal((pubStatus.data.systemStatus as { emergencyShutdown: boolean }).emergencyShutdown, true);

    const blockedPlayer = await callApi(`/api/tournaments/${createdTour.id}/register-squad`, {
      method: 'POST',
      token: playerToken,
      body: JSON.stringify({ tournamentId: 'any' }),
    });
    assert.equal(blockedPlayer.status, 503);
    assert.equal(blockedPlayer.data.code, 'SYSTEM_SHUTDOWN');

    // Sub-Admin cannot recover Emergency Shutdown
    const subRecover = await callApi('/api/owner/security/shutdown', {
      method: 'POST',
      token: subSession.token,
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(subRecover.status, 403, 'Sub-Admin must NOT be allowed to deactivate Emergency Shutdown');

    // Verified Project Owner clears Emergency Shutdown
    const ownerRecover = await callApi('/api/owner/security/shutdown', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(ownerRecover.status, 200);
    const recoveredEmg = loadEmergencyShutdownState();
    assert.ok(recoveredEmg);
    assert.equal(recoveredEmg.emergencyShutdown, false);
    assert.equal(reloadDbFromDisk().admin_settings.emergencyShutdown, false);
    pass('Emergency Shutdown persists across simulated restart, enforces 503 block, rejects Sub-Admin, and clears only for Owner');

    console.log(`\nALL PHASE 2 VERIFICATION CHECKS PASSED (${passedChecks} test groups)!`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));

    // Restore exact original files so zero test artifacts pollute live data or code
    const restoreOrRemove = (filePath: string, originalContent: string | null) => {
      if (originalContent !== null) {
        fs.writeFileSync(filePath, originalContent, 'utf8');
      } else if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    };

    restoreOrRemove(dbPath, snapshotFiles.db);
    restoreOrRemove(ctrlPath, snapshotFiles.ctrl);
    restoreOrRemove(infraPath, snapshotFiles.infra);
    restoreOrRemove(secretPath, snapshotFiles.secret);
    restoreOrRemove(tombPath, snapshotFiles.tomb);
    restoreOrRemove(emgPath, snapshotFiles.emg);
    restoreOrRemove(countdownPath, snapshotFiles.countdown);

    if (fs.existsSync(memDir)) {
      for (const fname of fs.readdirSync(memDir)) {
        const full = path.join(memDir, fname);
        if (memorySnapshot.has(fname)) {
          fs.writeFileSync(full, memorySnapshot.get(fname)!, 'utf8');
        } else if (!existingMemoryFiles.has(fname)) {
          fs.unlinkSync(full);
        }
      }
    }
    if (fs.existsSync(backupsDir)) {
      for (const fname of fs.readdirSync(backupsDir)) {
        if (!existingBackupFiles.has(fname)) {
          fs.unlinkSync(path.join(backupsDir, fname));
        }
      }
    }
    if (fs.existsSync(checkpointsDir)) {
      for (const dname of fs.readdirSync(checkpointsDir)) {
        if (!existingCheckpointDirs.has(dname)) {
          fs.rmSync(path.join(checkpointsDir, dname), { recursive: true, force: true });
        }
      }
    }

    reloadDbFromDisk();
    reloadAiControlStateFromDisk();
    reloadAiInfrastructureFromDisk();
  }
}

runPhase2Suite().catch((err) => {
  console.error('\nPHASE 2 VERIFICATION FAILED:', err);
  process.exit(1);
});
