/**
 * BOOYAH ARENA — Phase 4 Master AI Intelligence, Real Research Engine (10 E2E Tests),
 * 5-Layer Memory, Learning AI, Bodyguard Relay v2 & Sandbox Self-Improvement Verification Suite
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function pass(msg: string) {
  console.log(`  [PASS] ${msg}`);
}

async function runPhase4Suite() {
  const dataDir = path.resolve(process.cwd(), 'data');
  const dbPath = path.join(dataDir, 'booyah_arena_db.json');
  const ctrlPath = path.join(dataDir, 'ai_control_state.json');
  const infraPath = path.join(dataDir, 'ai_infrastructure_state.json');
  const researchPath = path.join(dataDir, 'ai_research_memory.json');
  const selfImprovePath = path.join(dataDir, 'ai_self_improve_state.json');
  const memDir = path.join(dataDir, 'ai_memory');

  const snapshotFiles: Record<string, string | null> = {
    db: fs.existsSync(dbPath) ? fs.readFileSync(dbPath, 'utf8') : null,
    ctrl: fs.existsSync(ctrlPath) ? fs.readFileSync(ctrlPath, 'utf8') : null,
    infra: fs.existsSync(infraPath) ? fs.readFileSync(infraPath, 'utf8') : null,
    research: fs.existsSync(researchPath) ? fs.readFileSync(researchPath, 'utf8') : null,
    selfImprove: fs.existsSync(selfImprovePath) ? fs.readFileSync(selfImprovePath, 'utf8') : null,
  };

  const memorySnapshot = new Map<string, string>();
  const existingMemoryFiles = new Set<string>();
  if (fs.existsSync(memDir)) {
    for (const fname of fs.readdirSync(memDir)) {
      existingMemoryFiles.add(fname);
      memorySnapshot.set(fname, fs.readFileSync(path.join(memDir, fname), 'utf8'));
    }
  }

  const expressMod = await import('express');
  const { createApiRouter } = await import('./server/routes.ts');
  const { createAdminSession, hashPassword } = await import('./server/auth.ts');
  const { getDb, reloadDbFromDisk } = await import('./server/db.ts');
  const {
    ALL_DEPARTMENT_IDS,
    getAiControlState,
    reloadAiControlStateFromDisk,
    setDepartmentEnabled,
    setGlobalAutonomousAi,
  } = await import('./server/aiControl.ts');
  const {
    ALL_MEMORY_LAYERS,
    dispatchRelayMessage,
    getAiInfrastructureState,
    reloadAiInfrastructureFromDisk,
  } = await import('./server/aiInfrastructure.ts');
  const {
    reloadResearchMemoryFromDisk,
    setResearchTransportForTests,
    validateResearchHttpUrl,
  } = await import('./server/aiResearch.ts');
  const { reloadSelfImprovementFromDisk } = await import('./server/aiSelfImprove.ts');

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

  try {
    console.log('\n=== PHASE 4 INTELLIGENCE VERIFICATION SUITE ===');

    // Clean boot reset of test state files (restored cleanly in finally)
    if (fs.existsSync(ctrlPath)) fs.unlinkSync(ctrlPath);
    if (fs.existsSync(infraPath)) fs.unlinkSync(infraPath);
    if (fs.existsSync(researchPath)) fs.unlinkSync(researchPath);
    if (fs.existsSync(selfImprovePath)) fs.unlinkSync(selfImprovePath);
    reloadAiControlStateFromDisk();
    reloadAiInfrastructureFromDisk();
    reloadResearchMemoryFromDisk();
    reloadSelfImprovementFromDisk();

    // Verify Master AI & 14 AI department modules remain 100% deterministic with zero Gemini imports
    const serverDir = path.resolve(process.cwd(), 'server');
    const aiCoreFiles = fs
      .readdirSync(serverDir)
      .filter((f) => f.startsWith('ai') && f.endsWith('.ts'));
    assert.ok(aiCoreFiles.length > 0, 'Expected deterministic server/ai*.ts files');
    for (const file of aiCoreFiles) {
      const src = fs.readFileSync(path.join(serverDir, file), 'utf8');
      assert.equal(src.includes('@google/genai'), false, `${file} must not import @google/genai`);
      assert.equal(src.includes('@google/generative-ai'), false, `${file} must not import @google/generative-ai`);
    }
    pass('Zero Gemini SDK dependencies verified across all Master AI & 14 Mind modules (server/ai*.ts)');

    // Setup isolated verified Owner session inside in-memory db (snapshot restored in finally)
    const db = getDb();
    const initialTournamentCount = db.tournaments.length;
    const initialRegistrationCount = db.registrations.length;
    const initialPaymentCount = db.payments.length;
    const initialIncidentCount = (db.security_incidents || []).length;

    const nowIso = new Date().toISOString();
    const ownerAdmin = {
      id: `adm_p4_own_${crypto.randomBytes(3).toString('hex')}`,
      uid: `uid_p4_own_${crypto.randomBytes(3).toString('hex')}`,
      email: `owner.p4.${Date.now()}@booyah.test`,
      displayName: 'OWNER_PHASE4',
      passwordHash: hashPassword(`OwnP4#${crypto.randomBytes(6).toString('hex')}`),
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
    db.admin_accounts.push(ownerAdmin);
    const ownerSession = createAdminSession(ownerAdmin, 'firebase_owner_google', true);

    // Enable the departments exercised by Phase 4 Tests B-F inside isolated test state (restored in finally)
    for (const deptId of ['research', 'guardian', 'learning', 'security', 'database', 'development', 'analysis'] as const) {
      setDepartmentEnabled(deptId, true, ownerAdmin.email, 'owner', true);
    }

    // -------------------------------------------------------------------------
    // TEST A: 14 AI Minds + Distinct Specialization, Instructions, Tools, Metrics
    // -------------------------------------------------------------------------
    console.log('\n--- TEST A: 14 Independent AI Minds Configuration ---');
    assert.equal(ALL_DEPARTMENT_IDS.length, 14, 'Expected all 14 AI departments including learning');
    assert.ok(ALL_DEPARTMENT_IDS.includes('learning'), 'Dedicated Learning AI department must be present');

    const ctrlState = getAiControlState();
    const seenInstructions = new Set<string>();
    for (const deptId of ALL_DEPARTMENT_IDS) {
      const dept = ctrlState.departments[deptId];
      assert.ok(dept, `Missing department ${deptId}`);
      assert.ok(dept.systemInstructions && dept.systemInstructions.length > 20, `${deptId} needs systemInstructions`);
      assert.ok(!seenInstructions.has(dept.systemInstructions!), `${deptId} systemInstructions must be unique`);
      seenInstructions.add(dept.systemInstructions!);
      assert.ok(Array.isArray(dept.taskPlannerTemplate) && dept.taskPlannerTemplate.length >= 2, `${deptId} needs planner steps`);
      assert.ok(Array.isArray(dept.allowedTools) && dept.allowedTools.length >= 1, `${deptId} needs tool permissions`);
      assert.ok(dept.performanceMetrics && typeof dept.performanceMetrics.successRatePct === 'number', `${deptId} needs performanceMetrics`);
    }
    pass('All 14 AI minds have unique system instructions, planners, allowedTools, and metrics');

    // -------------------------------------------------------------------------
    // TEST B: Research AI — SSRF Guard + Live Internet Probe + All 10 E2E Tests
    // -------------------------------------------------------------------------
    console.log('\n--- TEST B: Research AI Complete 10-Point Verification ---');

    // SSRF guard verification
    assert.equal(validateResearchHttpUrl('http://127.0.0.1:3000/secret').ok, false, 'Must block loopback 127.0.0.1');
    assert.equal(validateResearchHttpUrl('http://169.254.169.254/latest').ok, false, 'Must block cloud metadata IP');
    assert.equal(validateResearchHttpUrl('file:///etc/passwd').ok, false, 'Must block file:// protocol');
    assert.equal(validateResearchHttpUrl('https://esports.example.org/rules').ok, true, 'Must allow public HTTPS URLs');
    pass('SSRF URL validator blocks loopback, metadata IPs, and non-HTTP schemes');

    // Optional live internet test probe (non-fatal if sandbox offline)
    const liveProbeRes = await callApi('/api/admin/ai/research/run', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ topic: 'Free Fire Esports World Series tournament format', executionKind: 'manual_readonly' }),
    });
    if (liveProbeRes.status === 200) {
      const liveReport = liveProbeRes.data.report as { sources: unknown[]; providerUsed: string };
      console.log(`  [INFO] Live outbound search succeeded (${liveReport.providerUsed}, ${liveReport.sources.length} source(s))`);
    } else {
      assert.equal(liveProbeRes.status, 502, 'Offline/blocked live search must fail honestly with HTTP 502, never fake 200');
      console.log(`  [INFO] Live outbound search returned honest HTTP 502 in sandbox: ${liveProbeRes.data.error}`);
    }

    // Install deterministic multi-source HTTP HTML transport to verify extraction, corroboration, conflict detection, persistence & relay deterministically
    setResearchTransportForTests({
      search: async (query) => ({
        providerLabel: 'custom_api',
        errors: [],
        candidates: [
          {
            title: 'Global Esports Federation Fair-Play Standard v2.0',
            url: 'https://standards.esports-org.test/fair-play',
            snippet: `Standard specification answering: ${query}`,
            provider: 'custom_api',
            publicationDate: '2026-08-14',
          },
          {
            title: 'Regional Mobile Tournament Integrity Guide',
            url: 'https://integrity.gaming-panel.test/mobile-rules',
            snippet: 'Mobile esports device inspection and anti-cheat mandate.',
            provider: 'custom_api',
            publicationDate: '2026-09-01',
          },
        ],
      }),
      fetchPage: async (url) => {
        if (url.includes('fair-play')) {
          return {
            ok: true,
            status: 200,
            contentType: 'text/html',
            htmlOrText: `<!doctype html><html><head><title>Global Esports Fair-Play v2.0</title><meta name="description" content="Competitive fairness requires verified roster locks and anti-cheat telemetry."/><script>alert("xss")</script></head><body><time datetime="2026-08-14">2026-08-14</time><p>Verified tournament ecosystems require mandatory player ID validation before bracket generation.</p><p>Match prize pool settlement requires 48 hours review across regional finals.</p></body></html>`,
          };
        }
        return {
          ok: true,
          status: 200,
          contentType: 'text/html',
          htmlOrText: `<!doctype html><html><head><title>Regional Mobile Tournament Integrity Guide</title><meta name="description" content="Independent tournament integrity rules for mobile shooters."/><style>body{color:red}</style></head><body><time datetime="2026-09-01">2026-09-01</time><p>Verified tournament ecosystems require mandatory player ID validation before bracket generation.</p><p>Match prize pool settlement requires 24 hours review across open qualifiers.</p></body></html>`,
        };
      },
    });

    // E2E Test 1-8: Execute research task -> extract -> verify -> detect conflicts -> save -> relay -> inspect console API
    const researchRes = await callApi('/api/admin/ai/research/run', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        topic: 'Esports Tournament Fair-Play & Anti-Cheat Governance',
        executionKind: 'manual_readonly',
      }),
    });
    assert.equal(researchRes.status, 200, `Expected HTTP 200 for verified multi-source research, got ${researchRes.status}: ${researchRes.raw}`);
    const report = researchRes.data.report as {
      id: string;
      status: string;
      plan: { objective: string; subQuestions: string[]; searchQueries: string[] };
      sources: { title: string; url: string; host: string; publicationDate: string | null; extractedFacts: string[] }[];
      findings: { claim: string; verificationStatus: string; confidencePct: number }[];
      supportingEvidence: string[];
      conflictingInformation: string[];
      confidenceLevel: string;
      confidenceScorePct: number;
      unknowns: string[];
      recommendations: string[];
      relayMessageId: string | null;
      memoryRecordId: string | null;
    };

    // E2E 1 & 2: Sources returned with real URLs, titles, hosts & pubDate
    assert.ok(report.status === 'Completed' || report.status === 'Partial');
    assert.equal(report.sources.length, 2);
    assert.equal(report.sources[0].publicationDate, '2026-08-14');
    assert.ok(report.sources[0].url.startsWith('https://'));
    // E2E 3: HTML stripped cleanly (no <script> or <style> leaked) and sentences extracted
    assert.ok(report.sources[0].extractedFacts.length >= 2);
    assert.ok(!JSON.stringify(report.sources).includes('alert("xss")'), 'Script tags must be stripped');
    // E2E 4: Cross-source confirmation + conflicting number detection (48 vs 24 hours)
    assert.ok(report.findings.some((f) => f.verificationStatus === 'Confirmed Multi-Source'), 'Matching multi-host sentence must be Confirmed Multi-Source');
    assert.ok(report.conflictingInformation.length >= 1, 'Differing numerical timelines (48 vs 24) must trigger conflict detection');
    assert.ok(report.findings.some((f) => f.verificationStatus === 'Conflicting'), 'Must flag Conflicting finding');
    // E2E 6: Complete structured report
    assert.ok(report.plan.subQuestions.length >= 2 && report.plan.searchQueries.length >= 1);
    assert.ok(report.confidenceScorePct > 0);
    assert.ok(report.recommendations.length >= 1);
    // E2E 5: Saved to disk and survives reloadResearchMemoryFromDisk()
    assert.ok(fs.existsSync(researchPath), 'ai_research_memory.json must exist on disk');
    const reloadedResearch = reloadResearchMemoryFromDisk();
    assert.ok(reloadedResearch.reports.some((r) => r.id === report.id), 'Report must persist across disk reload');
    assert.ok(Object.keys(reloadedResearch.topicKnowledge).length >= 1, 'Topic knowledge base must persist');
    // E2E 7: Bodyguard Relay message verified from research -> master_ai
    assert.ok(report.relayMessageId, 'Research completion must log relayMessageId');
    const relayCheck = getAiInfrastructureState().relayMessages.find((m) => m.messageId === report.relayMessageId);
    assert.ok(relayCheck, 'Relay message must exist in infrastructure state');
    assert.equal(relayCheck.senderAi, 'research');
    assert.equal(relayCheck.receiverAi, 'master_ai');
    assert.equal(relayCheck.verificationStatus, 'Verified');
    // E2E 8: Research console API endpoint
    const consoleRes = await callApi('/api/owner/ai/research/reports', { token: ownerSession.token });
    assert.equal(consoleRes.status, 200);
    assert.ok((consoleRes.data.reports as unknown[]).length >= 1);
    pass('Research AI E2E Tests 1-8 passed (plan, search, extraction, verification, conflict, persistence, relay, console)');

    // E2E Test 9: Honest failure (502, zero fake links, error logged & relayed)
    setResearchTransportForTests({
      search: async () => ({
        providerLabel: 'none',
        candidates: [],
        errors: ['Test DNS resolution failure: ENOTFOUND unreachable.invalid'],
      }),
      fetchPage: async () => ({
        ok: false,
        status: null,
        htmlOrText: '',
        errorMessage: 'Network unreachable',
      }),
    });
    const failRes = await callApi('/api/admin/ai/research/run', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ topic: 'Unreachable research test query' }),
    });
    assert.equal(failRes.status, 502, 'Search failure must return HTTP 502 instead of fake success');
    const failedReport = failRes.data.report as { status: string; sources: unknown[]; errorMessage: string | null; relayMessageId: string | null };
    assert.equal(failedReport.status, 'Failed');
    assert.equal(failedReport.sources.length, 0, 'Zero fabricated citations allowed on failed search');
    assert.ok(failedReport.errorMessage && failedReport.errorMessage.includes('ENOTFOUND unreachable.invalid'));
    assert.ok(failedReport.relayMessageId, 'Failure report must still notify Master AI via relay');
    pass('Research AI E2E Test 9 passed (honest HTTP 502 failure, zero fake citations, feedback recorded)');

    // E2E Test 10: Disabled Research AI blocked (423)
    setDepartmentEnabled('research', false, ownerAdmin.email, 'owner', true);
    const blockedRes = await callApi('/api/admin/ai/research/run', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ topic: 'Blocked when disabled test' }),
    });
    assert.equal(blockedRes.status, 423, 'Disabled Research AI must return HTTP 423 Blocked');
    assert.equal((blockedRes.data.report as { status: string }).status, 'Blocked');
    setDepartmentEnabled('research', true, ownerAdmin.email, 'owner', true);
    pass('Research AI E2E Test 10 passed (disabled Research AI blocked with HTTP 423)');

    // Restore mock transport cleanly to keep research deterministic for Master AI mission test below
    setResearchTransportForTests({
      search: async (q) => ({
        providerLabel: 'custom_api',
        errors: [],
        candidates: [
          {
            title: `Verified Governance Source for ${q}`,
            url: 'https://esports-ops.example.org/brief',
            snippet: 'Verified briefing on tournament schedule safety.',
            provider: 'custom_api',
            publicationDate: '2026-10-01',
          },
        ],
      }),
      fetchPage: async () => ({
        ok: true,
        status: 200,
        htmlOrText: '<html><head><title>Verified Ops Brief</title></head><body><p>Pre-match integrity checks confirm bracket lock compliance before room open.</p></body></html>',
      }),
    });

    // -------------------------------------------------------------------------
    // TEST C: 5-Layer Memory & Learning AI Curation
    // -------------------------------------------------------------------------
    console.log('\n--- TEST C: 5-Layer Memory & Learning AI ---');
    for (const layer of ALL_MEMORY_LAYERS) {
      const writeRes = await callApi('/api/owner/ai/memory/learning/entry', {
        method: 'POST',
        token: ownerSession.token,
        body: JSON.stringify({
          layer,
          key: `p4_${layer}_key`,
          summary: `Verified Phase 4 entry for ${layer} layer.`,
          accuracyTag: layer === 'feedback' ? 'anomaly' : 'verified',
        }),
      });
      assert.equal(writeRes.status, 201, `Write to ${layer} layer should return 201`);
    }

    // Query filtered layer
    const queryLayerRes = await callApi('/api/owner/ai/memory/learning/layers?layer=knowledge&search=p4_knowledge', {
      token: ownerSession.token,
    });
    assert.equal(queryLayerRes.status, 200);
    const matched = queryLayerRes.data.matchedEntries as { key: string }[];
    assert.ok(matched.some((e) => e.key === 'p4_knowledge_key'), 'Layer filter query must return knowledge entry');

    // Run Learning AI Curation
    const curateRes = await callApi('/api/owner/ai/learning/curate', {
      method: 'POST',
      token: ownerSession.token,
    });
    assert.equal(curateRes.status, 200);
    assert.ok((curateRes.data.distilledCount as number) >= 1);

    // Clear one layer & verify disabled write denial
    const clearLayerRes = await callApi('/api/owner/ai/memory/learning/clear-layer', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ layer: 'working' }),
    });
    assert.equal(clearLayerRes.status, 200);
    const postClearMem = (clearLayerRes.data.memory as { layers: Record<string, { entryCount: number }> }).layers;
    assert.equal(postClearMem.working.entryCount, 0, 'Working layer must clear independently without wiping knowledge');
    assert.ok(postClearMem.knowledge.entryCount >= 1, 'Knowledge layer must remain intact when working layer clears');

    setDepartmentEnabled('learning', false, ownerAdmin.email, 'owner', true);
    const deniedWriteRes = await callApi('/api/owner/ai/memory/learning/entry', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({ layer: 'working', key: 'blocked_key', summary: 'Should be rejected' }),
    });
    assert.equal(deniedWriteRes.status, 423, 'Writing to disabled department memory must fail with HTTP 423');
    pass('5-Layer Memory write/filter/clear + disabled guard + Learning AI curation passed');

    // -------------------------------------------------------------------------
    // TEST D: Master AI Multi-Step Planning, Error Detection & Self-Evaluation
    // -------------------------------------------------------------------------
    console.log('\n--- TEST D: Master AI Dependency Planning & Self-Evaluation ---');
    // Note: learning is currently DISABLED above, so Master AI should report it in selfEvaluation
    const missionRes = await callApi('/api/owner/ai/missions', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        title: 'Phase 4 Cross-Department Readiness Audit',
        objective: 'Coordinate Security, Database, and Learning AI status review',
        targetDepartments: ['security', 'database', 'learning'],
        executionKind: 'manual_readonly',
      }),
    });
    assert.equal(missionRes.status, 201);
    const mission = missionRes.data.mission as {
      planSteps: { stepNumber: number; departmentId: string; status: string }[];
      selfEvaluation: {
        departmentsTargeted: number;
        departmentsSucceeded: number;
        departmentsDisabled: number;
        confidencePct: number;
        errorAnalysis: string[];
      };
    };
    assert.equal(mission.planSteps.length, 3);
    assert.equal(mission.selfEvaluation.departmentsTargeted, 3);
    assert.equal(mission.selfEvaluation.departmentsDisabled, 1);
    assert.ok(
      mission.selfEvaluation.errorAnalysis.some(
        (line) => line.toLowerCase().includes('learning') && (line.includes('OFF') || line.includes('DISABLED'))
      )
    );
    setDepartmentEnabled('learning', true, ownerAdmin.email, 'owner', true);
    pass('Master AI built ordered planSteps and detected disabled learning AI inside selfEvaluation');

    // -------------------------------------------------------------------------
    // TEST E: Bodyguard Relay v2 Timeout Sweep & Owner Retry
    // -------------------------------------------------------------------------
    console.log('\n--- TEST E: Bodyguard Relay v2 Timeout & Retry ---');
    const timedMsg = dispatchRelayMessage({
      senderAi: 'security',
      receiverAi: 'guardian',
      missionId: `msn_timeout_${Date.now()}`,
      category: 'verification',
      evidence: 'Simulated timeout envelope evidence',
      payloadSummary: 'Envelope pending receiver confirmation beyond deadline.',
      actor: ownerAdmin.email,
      actorRole: 'owner',
      isOwnerActor: true,
      expectResponse: true,
      ttlMs: 120,
    });
    await new Promise((resolve) => setTimeout(resolve, 160));
    const sweepRes = await callApi('/api/owner/ai/relay/sweep-timeouts', {
      method: 'POST',
      token: ownerSession.token,
    });
    assert.equal(sweepRes.status, 200);
    assert.ok((sweepRes.data.timedOutIds as string[]).includes(timedMsg.messageId));

    const retryRes = await callApi(`/api/owner/ai/relay/${encodeURIComponent(timedMsg.messageId)}/retry`, {
      method: 'POST',
      token: ownerSession.token,
    });
    assert.equal(retryRes.status, 200);
    const retriedMsg = retryRes.data.message as { deliveryStatus: string; retryCount: number; timedOut: boolean };
    assert.equal(retriedMsg.deliveryStatus, 'Delivered');
    assert.equal(retriedMsg.retryCount, 1);
    assert.equal(retriedMsg.timedOut, false);
    pass('Bodyguard Relay v2 swept expired pending envelope and retried cleanly');

    // -------------------------------------------------------------------------
    // TEST F: Sandbox Self-Improvement Boundary Enforcement & Owner Approval
    // -------------------------------------------------------------------------
    console.log('\n--- TEST F: Sandbox Self-Improvement & Boundary Enforcement ---');
    const boundaryBlockRes = await callApi('/api/owner/ai/self-improve/run', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        departmentId: 'security',
        targetArea: 'Modify firestore.rules and server/auth.ts session rules',
        skipTscCheck: true,
      }),
    });
    assert.equal(boundaryBlockRes.status, 403, 'Protected security/DB boundaries must be rejected HTTP 403');
    assert.equal((boundaryBlockRes.data.cycle as { status: string }).status, 'Blocked Policy Violation');

    const safeImproveRes = await callApi('/api/owner/ai/self-improve/run', {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({
        departmentId: 'development',
        targetArea: 'research_source_deduplication_heuristic',
        skipTscCheck: true,
      }),
    });
    assert.equal(safeImproveRes.status, 201);
    const cycle = safeImproveRes.data.cycle as { id: string; status: string };
    assert.equal(cycle.status, 'Sandbox Passed · Awaiting Owner Approval');

    const approveCycleRes = await callApi(`/api/owner/ai/self-improve/${encodeURIComponent(cycle.id)}/approve`, {
      method: 'POST',
      token: ownerSession.token,
      body: JSON.stringify({}),
    });
    assert.equal(approveCycleRes.status, 200);
    assert.equal((approveCycleRes.data.cycle as { status: string }).status, 'Owner Approved');
    pass('Sandbox Self-Improvement enforced protected boundary block (403) and passed Owner approval flow');

    // Verify existing core platform data counts untouched
    assert.equal(getDb().tournaments.length, initialTournamentCount);
    assert.equal(getDb().registrations.length, initialRegistrationCount);
    assert.equal(getDb().payments.length, initialPaymentCount);
    assert.equal((getDb().security_incidents || []).length, initialIncidentCount);
    // Keep global switch OFF before exit
    setGlobalAutonomousAi(false, ownerAdmin.email, 'owner', true);
    pass('Preserved all core tournaments, registrations, payments, and security incidents');

    console.log('\n[SUCCESS] All Phase 4 intelligence verification checks passed.');
  } finally {
    setResearchTransportForTests(null);
    server.close();

    const restoreFile = (p: string, content: string | null) => {
      if (content === null) {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } else {
        fs.writeFileSync(p, content, 'utf8');
      }
    };
    restoreFile(dbPath, snapshotFiles.db);
    restoreFile(ctrlPath, snapshotFiles.ctrl);
    restoreFile(infraPath, snapshotFiles.infra);
    restoreFile(researchPath, snapshotFiles.research);
    restoreFile(selfImprovePath, snapshotFiles.selfImprove);

    if (fs.existsSync(memDir)) {
      for (const fname of fs.readdirSync(memDir)) {
        const full = path.join(memDir, fname);
        if (!existingMemoryFiles.has(fname)) {
          fs.unlinkSync(full);
        } else {
          const orig = memorySnapshot.get(fname);
          if (orig !== undefined) fs.writeFileSync(full, orig, 'utf8');
        }
      }
    }

    reloadDbFromDisk();
    reloadAiControlStateFromDisk();
    reloadAiInfrastructureFromDisk();
    reloadResearchMemoryFromDisk();
    reloadSelfImprovementFromDisk();
  }
}

runPhase4Suite().catch((err) => {
  console.error('PHASE 4 VERIFICATION FAILED:', err);
  process.exit(1);
});
