import { generateId, saveDb } from './db.ts';
import { buildDeterministicHealthReport } from './gemini.ts';
import { appendAiLog, sanitizeLogText } from './aiTelemetry.ts';
import {
  ALL_DEPARTMENT_IDS,
  evaluateAiExecutionGate,
  getAiControlState,
  recordDepartmentExecutionOutcome,
} from './aiControl.ts';
import {
  dispatchRelayMessage,
  getAiInfrastructureState,
  invokeConfiguredExternalModel,
  processNextQueuedTask,
  saveAiInfrastructureState,
  sweepExpiredRelayTimeouts,
  trackModelEngineUsage,
  writeDepartmentMemoryLayer,
} from './aiInfrastructure.ts';
import { buildDeterministicModuleReport, runAiModuleAnalysis } from './aiEcosystem.ts';
import { listResearchReports, listTopicKnowledge } from './aiResearch.ts';
import type {
  AiDepartmentId,
  AiMasterMission,
  AiMasterPlanStep,
  AiMasterSelfEvaluation,
  AiTaskPriority,
  AiTaskQueueItem,
  BooyahDatabase,
} from './types.ts';

function inferStepPriority(deptId: AiDepartmentId): AiTaskPriority {
  if (deptId === 'security' || deptId === 'emergency_response') return 'critical';
  if (deptId === 'database' || deptId === 'guardian' || deptId === 'research') return 'high';
  return 'normal';
}

export async function dispatchMasterMission(
  db: BooyahDatabase,
  input: {
    title: string;
    objective: string;
    targetDepartments?: AiDepartmentId[];
    requestedBy: string;
    isOwnerActor: boolean;
    executionKind?: 'manual_readonly' | 'autonomous';
  }
): Promise<AiMasterMission> {
  const infra = getAiInfrastructureState();
  const control = getAiControlState();
  const nowIso = new Date().toISOString();
  const missionId = generateId('msn');
  const defaultTargets: AiDepartmentId[] = [
    'security',
    'database',
    'tournament_mgmt',
    'player_reg',
    'system_monitoring',
    'testing',
    'emergency_response',
    'learning',
    'guardian',
  ];
  const rawTargets: string[] =
    input.targetDepartments && input.targetDepartments.length > 0
      ? input.targetDepartments
      : defaultTargets;
  const targets: AiDepartmentId[] = rawTargets.filter((d): d is AiDepartmentId =>
    ALL_DEPARTMENT_IDS.includes(d as AiDepartmentId)
  );

  // Ensure Guardian runs near the end and Learning/Analysis consolidate insights cleanly
  const orderedTargets = [...targets].sort((a, b) => {
    const rank = (d: AiDepartmentId) => (d === 'guardian' ? 3 : d === 'learning' ? 2 : d === 'analysis' ? 1 : 0);
    return rank(a) - rank(b);
  });

  const execKind = input.executionKind || 'manual_readonly';
  const masterGate = evaluateAiExecutionGate({
    departmentId: 'analysis',
    actionType: execKind === 'autonomous' ? 'background_worker' : 'inspect',
    capability: execKind === 'autonomous' ? 'full_scan' : 'inspect',
    executionKind: execKind,
    automationKey: execKind === 'autonomous' ? 'backgroundAiTasks' : null,
    actor: input.requestedBy,
    actorRole: input.isOwnerActor ? 'owner' : 'admin',
    isOwnerActor: input.isOwnerActor,
  });

  if (!masterGate.allowed) {
    const blockedMission: AiMasterMission = {
      id: missionId,
      title: sanitizeLogText(input.title, 120),
      objective: sanitizeLogText(input.objective, 320),
      requestedBy: input.requestedBy,
      createdAt: nowIso,
      updatedAt: nowIso,
      stage: 'Blocked',
      targetDepartments: orderedTargets,
      planSteps: [],
      selfEvaluation: null,
      suggestions: [],
      approvedActions: [],
      executedActions: [],
      conflictFindings: [],
      departmentReports: [],
      decisionNotes: masterGate.reason,
    };
    infra.missions.unshift(blockedMission);
    if (infra.missions.length > 120) infra.missions = infra.missions.slice(0, 120);
    saveAiInfrastructureState(infra);
    return blockedMission;
  }

  // Sweep any expired relay timeouts before coordinating
  sweepExpiredRelayTimeouts();

  const planSteps: AiMasterPlanStep[] = orderedTargets.map((deptId, idx) => {
    const dept = control.departments[deptId];
    const dependsOn: number[] = [];
    if (deptId === 'guardian' && idx > 0) {
      dependsOn.push(...Array.from({ length: idx }, (_, n) => n + 1));
    } else if ((deptId === 'learning' || deptId === 'analysis') && idx > 0) {
      dependsOn.push(idx);
    }
    return {
      stepNumber: idx + 1,
      title: `Inspect & report via ${dept.name}`,
      departmentId: deptId,
      priority: inferStepPriority(deptId),
      dependsOnSteps: dependsOn,
      purpose: dept.taskPlannerTemplate?.[0] || dept.role,
      status: 'planned',
      outputSummary: null,
      durationMs: null,
      relayMessageId: null,
    };
  });

  const departmentReports: AiMasterMission['departmentReports'] = [];
  const suggestions: string[] = [];
  const conflictFindings: string[] = [];
  const errorAnalysis: string[] = [];
  let relayVerifiedCount = 0;
  let relayBlockedOrFailedCount = 0;
  let departmentsSucceeded = 0;
  let departmentsFailed = 0;
  let departmentsDisabled = 0;

  for (const step of planSteps) {
    const deptId = step.departmentId;
    const deptState = control.departments[deptId];
    const started = Date.now();
    step.status = 'running';

    if (!deptState.enabled) {
      departmentsDisabled++;
      const relayMsg = dispatchRelayMessage({
        senderAi: 'master_ai',
        receiverAi: deptId,
        missionId,
        taskId: `${missionId}_step_${step.stepNumber}`,
        priority: step.priority,
        category: 'coordination',
        messageType: 'mission_step_dispatch',
        evidence: `Mission ${missionId} step #${step.stepNumber} requested ${deptId}`,
        payloadSummary: `Department ${deptId} skipped because switch is DISABLED.`,
        actor: input.requestedBy,
        actorRole: input.isOwnerActor ? 'owner' : 'admin',
        isOwnerActor: input.isOwnerActor,
      });
      relayBlockedOrFailedCount++;
      step.status = 'blocked';
      step.durationMs = Date.now() - started;
      step.outputSummary = 'DISABLED by Owner AI Control Center — skipped.';
      step.relayMessageId = relayMsg.messageId;
      errorAnalysis.push(`Step ${step.stepNumber} (${deptState.name}) blocked because department switch is OFF.`);
      departmentReports.push({
        departmentId: deptId,
        summary: 'DISABLED by Owner AI Control Center — skipped.',
        findingsCount: 0,
        criticalCount: 0,
        status: 'DISABLED',
      });
      continue;
    }

    try {
      const report = buildDeterministicModuleReport(db, deptId);
      const critCount = report.findings.filter((f) => f.severity === 'critical').length;
      const summary = `${report.findings.length} finding(s) (${critCount} critical)`;
      const durationMs = Date.now() - started;

      recordDepartmentExecutionOutcome(deptId, {
        ok: true,
        summary,
        durationMs,
        findingsCount: report.findings.length,
      });
      writeDepartmentMemoryLayer(deptId, {
        layer: 'working',
        key: `mission_${missionId}`,
        summary: `Mission "${input.title}": ${summary}`,
        data: report.metrics,
        accuracyTag: critCount > 0 ? 'anomaly' : 'verified',
        sourceRef: `mission:${missionId}`,
        writtenBy: 'master_ai',
        allowWhenDisabled: true,
      });
      const relayMsg = dispatchRelayMessage({
        senderAi: deptId,
        receiverAi: 'master_ai',
        missionId,
        taskId: `${missionId}_step_${step.stepNumber}`,
        priority: critCount > 0 ? 'high' : step.priority,
        category: 'coordination',
        messageType: 'mission_step_report',
        evidence: `${report.findings.length} findings verified for mission ${missionId}`,
        payloadSummary: `${deptState.name}: ${summary}`,
        resultSummary: summary,
        actor: input.requestedBy,
        actorRole: input.isOwnerActor ? 'owner' : 'admin',
        isOwnerActor: input.isOwnerActor,
      });
      if (relayMsg.verificationStatus === 'Verified' && relayMsg.permissionStatus === 'Permitted') {
        relayVerifiedCount++;
      } else {
        relayBlockedOrFailedCount++;
      }

      departmentsSucceeded++;
      step.status = 'completed';
      step.durationMs = durationMs;
      step.outputSummary = summary;
      step.relayMessageId = relayMsg.messageId;

      departmentReports.push({
        departmentId: deptId,
        summary,
        findingsCount: report.findings.length,
        criticalCount: critCount,
        status: control.departments[deptId].status,
      });
      for (const rec of report.recommendations.slice(0, 2)) {
        suggestions.push(`[${deptState.name}] ${rec}`);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unexpected step execution error';
      departmentsFailed++;
      step.status = 'failed';
      step.durationMs = Date.now() - started;
      step.outputSummary = `Failed: ${errMsg}`;
      errorAnalysis.push(`Step ${step.stepNumber} (${deptState.name}) failed: ${errMsg}`);
      recordDepartmentExecutionOutcome(deptId, {
        ok: false,
        summary: `Mission step failed: ${errMsg}`,
        durationMs: step.durationMs,
        errorMessage: errMsg,
      });
      departmentReports.push({
        departmentId: deptId,
        summary: `ERROR: ${errMsg}`,
        findingsCount: 0,
        criticalCount: 0,
        status: 'ERROR',
      });
    }
  }

  // Incorporate relevant saved Research topic knowledge if objective touches a researched topic
  const topicKnowledge = listTopicKnowledge();
  const objWords = input.objective.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
  const matchingTopics = topicKnowledge.filter((t) =>
    objWords.some((w) => t.title.toLowerCase().includes(w))
  );
  for (const mt of matchingTopics.slice(0, 2)) {
    suggestions.push(`[Research Knowledge: ${mt.title}] ${mt.summary} (${mt.confidenceScorePct}% confidence)`);
  }

  // Cross-department conflict detection
  const secRep = departmentReports.find((r) => r.departmentId === 'security');
  const emgRep = departmentReports.find((r) => r.departmentId === 'emergency_response');
  const dbRep = departmentReports.find((r) => r.departmentId === 'database');
  const testRep = departmentReports.find((r) => r.departmentId === 'testing');

  if (secRep && emgRep && secRep.criticalCount === 0 && emgRep.criticalCount > 0) {
    conflictFindings.push(
      'Conflict: Security AI reported 0 critical findings while Emergency Response AI flagged critical alerts.'
    );
  }
  if (dbRep && testRep && dbRep.criticalCount !== testRep.criticalCount) {
    conflictFindings.push(
      `Cross-check notice: Database AI (${dbRep.criticalCount} critical) vs Testing AI (${testRep.criticalCount} critical).`
    );
  }
  if (departmentsDisabled > 0) {
    conflictFindings.push(`${departmentsDisabled} targeted department(s) are DISABLED and could not contribute live telemetry.`);
  }

  const successRatio = planSteps.length > 0 ? departmentsSucceeded / planSteps.length : 0;
  const confidencePct = Math.max(
    10,
    Math.min(100, Math.round(successRatio * 100 - conflictFindings.length * 8 - departmentsFailed * 15))
  );

  const selfEvaluation: AiMasterSelfEvaluation = {
    evaluatedAt: new Date().toISOString(),
    missionId,
    departmentsTargeted: planSteps.length,
    departmentsSucceeded,
    departmentsFailed,
    departmentsDisabled,
    conflictsDetected: conflictFindings.length,
    relayVerifiedCount,
    relayBlockedOrFailedCount,
    confidencePct,
    errorAnalysis,
    nextRecommendedAction:
      departmentsFailed > 0 || departmentsDisabled > 0
        ? 'Inspect disabled/failed departments and review conflict findings before approving execution.'
        : conflictFindings.length > 0
          ? 'Review highlighted cross-department conflicts, then approve plan for Owner execution.'
          : 'All targeted departments reported cleanly; Owner may Approve & Execute when ready.',
  };

  // Persist evaluation lesson in Learning AI feedback/episodic layer
  writeDepartmentMemoryLayer('learning', {
    layer: errorAnalysis.length > 0 ? 'feedback' : 'episodic',
    key: `master_eval_${missionId}`,
    summary: `Master AI self-evaluation (${missionId}): ${departmentsSucceeded}/${planSteps.length} succeeded, confidence ${confidencePct}%.`,
    data: selfEvaluation as unknown as Record<string, unknown>,
    accuracyTag: errorAnalysis.length > 0 ? 'anomaly' : 'verified',
    sourceRef: `master:${missionId}`,
    confidence: confidencePct,
    writtenBy: 'master_ai',
    allowWhenDisabled: true,
  });

  const externalActiveReady =
    infra.modelEngine.activeEngine === 'external-adapter' && infra.modelEngine.connectionVerified;
  let missionModelUsed = 'local-deterministic';
  let coordinatorDecisionNotes =
    `Coordinator executed ${planSteps.length}-step dependency plan (confidence ${confidencePct}%). All suggested actions await explicit Owner approval before execution.`;

  if (externalActiveReady) {
    const extRes = await invokeConfiguredExternalModel({
      systemPrompt:
        'You are BOOYAH ARENA Master AI Coordinator. Summarize cross-department diagnostic risks strictly in 2 concise bullets using only the supplied metrics.',
      userPrompt: `Mission: ${input.title}\nObjective: ${input.objective}\nReports: ${departmentReports
        .map((r) => `${r.departmentId}: ${r.summary}`)
        .join(' | ')}\nConflicts: ${conflictFindings.join('; ') || 'None'}`,
      maxTokens: 220,
    });
    if (extRes.ok) {
      missionModelUsed = extRes.modelLabel;
      coordinatorDecisionNotes = `External adapter (${extRes.modelLabel}) synthesis: ${sanitizeLogText(extRes.text, 240)} — All actions await explicit Owner approval.`;
    } else {
      missionModelUsed = 'local-deterministic (fallback)';
      coordinatorDecisionNotes = `External adapter unavailable (${extRes.fallbackReason}); local deterministic Coordinator compiled ${planSteps.length}-step evidence (confidence ${confidencePct}%).`;
    }
  } else {
    trackModelEngineUsage({ tokensEstimated: Math.max(250, orderedTargets.length * 85), costUsd: 0 });
  }

  const mission: AiMasterMission = {
    id: missionId,
    title: sanitizeLogText(input.title, 120),
    objective: sanitizeLogText(input.objective, 320),
    requestedBy: input.requestedBy,
    createdAt: nowIso,
    updatedAt: nowIso,
    stage: 'Suggested',
    targetDepartments: orderedTargets,
    planSteps,
    selfEvaluation,
    suggestions: Array.from(new Set(suggestions)).slice(0, 12),
    approvedActions: [],
    executedActions: [],
    conflictFindings,
    departmentReports,
    decisionNotes: coordinatorDecisionNotes,
  };

  infra.missions.unshift(mission);
  if (infra.missions.length > 120) infra.missions = infra.missions.slice(0, 120);
  saveAiInfrastructureState(infra);

  appendAiLog(db, {
    module: 'master_ai',
    eventType: 'master_mission',
    actor: input.requestedBy,
    summary: `Master AI evaluated "${mission.title}" (${planSteps.length} steps, ${confidencePct}% confidence)`,
    details: `Succeeded: ${departmentsSucceeded}, Disabled: ${departmentsDisabled}, Failed: ${departmentsFailed}, Conflicts: ${mission.conflictFindings.length}, Model: ${missionModelUsed}`,
    modelUsed: missionModelUsed,
    status: conflictFindings.length > 0 || departmentsFailed > 0 ? 'warning' : 'ok',
  });
  saveDb(db);
  return mission;
}

export function approveMasterMission(
  missionId: string,
  ownerEmail: string,
  isOwnerActor: boolean,
  notes?: string
): { ok: boolean; error?: string; mission?: AiMasterMission } {
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may approve Master AI mission plans.' };
  }
  const infra = getAiInfrastructureState();
  const mission = infra.missions.find((m) => m.id === missionId);
  if (!mission) return { ok: false, error: 'Mission not found.' };
  if (mission.stage !== 'Suggested') {
    return { ok: false, error: `Mission is "${mission.stage}" and cannot transition to Approved.` };
  }
  mission.stage = 'Approved';
  mission.approvedActions = [...mission.suggestions];
  mission.decisionNotes = sanitizeLogText(
    notes || `Approved by Owner (${ownerEmail}) at ${new Date().toISOString()}.`,
    280
  );
  mission.updatedAt = new Date().toISOString();
  saveAiInfrastructureState(infra);
  return { ok: true, mission };
}

export async function executeApprovedMasterMission(
  db: BooyahDatabase,
  missionId: string,
  ownerEmail: string,
  isOwnerActor: boolean
): Promise<{ ok: boolean; error?: string; mission?: AiMasterMission }> {
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may execute approved Master AI missions.' };
  }
  const infra = getAiInfrastructureState();
  const mission = infra.missions.find((m) => m.id === missionId);
  if (!mission) return { ok: false, error: 'Mission not found.' };
  if (mission.stage !== 'Approved') {
    return { ok: false, error: `Mission stage must be "Approved" before execution (current: "${mission.stage}").` };
  }

  const gate = evaluateAiExecutionGate({
    departmentId: 'analysis',
    actionType: 'full_scan',
    capability: 'full_scan',
    executionKind: 'owner_approved',
    actor: ownerEmail,
    actorRole: 'owner',
    isOwnerActor: true,
    ownerApproved: true,
    taskId: mission.id,
  });

  if (!gate.allowed) {
    mission.stage = 'Blocked';
    mission.decisionNotes = gate.reason;
    mission.updatedAt = new Date().toISOString();
    saveAiInfrastructureState(infra);
    return { ok: false, error: gate.reason, mission };
  }

  mission.stage = 'Executing';
  mission.updatedAt = new Date().toISOString();
  saveAiInfrastructureState(infra);

  const executed: string[] = [];
  for (const deptId of mission.targetDepartments) {
    const res = await runAiModuleAnalysis(db, deptId, ownerEmail, mission.title, {
      isOwnerActor: true,
      executionKind: 'manual_readonly',
    });
    executed.push(
      res.blocked
        ? `${deptId}: BLOCKED (${res.gateReason})`
        : `${deptId}: Verified (${res.findings.length} finding(s))`
    );
  }

  mission.executedActions = executed;
  mission.stage = 'Completed';
  mission.updatedAt = new Date().toISOString();
  mission.decisionNotes = `Executed ${executed.length} Owner-approved diagnostic sweep(s) cleanly without silent database mutations.`;
  saveAiInfrastructureState(infra);
  return { ok: true, mission };
}

export async function queryMasterAiCore(
  db: BooyahDatabase,
  question: string,
  actorEmail: string,
  isOwnerActor: boolean
): Promise<{
  advisoryOnly: true;
  blocked?: boolean;
  aiAvailable: boolean;
  aiStatusMessage: string;
  answer: string | null;
  deterministicHighlights: string[];
  modelUsed: string | null;
}> {
  const cleanQ = question.trim().slice(0, 600);
  const gate = evaluateAiExecutionGate({
    departmentId: 'analysis',
    actionType: 'ask_query',
    capability: 'ask_query',
    executionKind: 'manual_readonly',
    actor: actorEmail,
    actorRole: isOwnerActor ? 'owner' : 'admin',
    isOwnerActor,
  });

  if (!gate.allowed) {
    return {
      advisoryOnly: true,
      blocked: true,
      aiAvailable: false,
      aiStatusMessage: gate.reason,
      answer: null,
      deterministicHighlights: [gate.reason],
      modelUsed: null,
    };
  }

  const report = buildDeterministicHealthReport(db);
  const control = getAiControlState();
  const infra = getAiInfrastructureState();
  const researchReports = listResearchReports();
  const topicKnowledge = listTopicKnowledge();
  const highlights = report.findings.map((f) => `[${f.severity.toUpperCase()}] ${f.title}: ${f.detail}`);
  const enabledDepts = Object.values(control.departments).filter((d) => d.enabled).length;
  const pausedTasks = infra.taskQueue.filter((t) => t.requiresReauthorization).length;

  const qLower = cleanQ.toLowerCase();
  let answer: string;

  if (qLower.includes('research') || qLower.includes('source') || qLower.includes('memory') || qLower.includes('learning')) {
    const totalMemEntries = Object.values(infra.departmentMemories).reduce((sum, m) => sum + (m.entryCount || 0), 0);
    answer =
      `BOOYAH ARENA Research & 5-Layer Learning Memory Summary:\n` +
      `• Saved Web Research Reports: **${researchReports.length}** (${researchReports.filter((r) => r.status === 'Completed').length} Completed, ${researchReports.filter((r) => r.status === 'Failed').length} Failed)\n` +
      `• Indexed Verified Topics: **${topicKnowledge.length}**${topicKnowledge[0] ? ` (latest: "${topicKnowledge[0].title}" at ${topicKnowledge[0].confidenceScorePct}% confidence)` : ''}\n` +
      `• 5-Layer Memory Across ${ALL_DEPARTMENT_IDS.length} Minds: **${totalMemEntries}** persistent entries (working, episodic, knowledge, procedural, feedback).`;
  } else if (qLower.includes('control') || qLower.includes('kill') || qLower.includes('automation') || qLower.includes('switch')) {
    const activeAuto = Object.entries(control.automations)
      .filter(([, v]) => v)
      .map(([k]) => k);
    answer =
      `BOOYAH ARENA Master AI Control Posture:\n` +
      `• Global Autonomous AI Switch: **${control.globalAutonomousAi ? 'ON' : 'OFF (Default Fail-Closed)'}**\n` +
      `• Enabled Departments: **${enabledDepts}/${ALL_DEPARTMENT_IDS.length}**\n` +
      `• Active Automation Controls: **${activeAuto.length > 0 ? activeAuto.join(', ') : 'NONE (all 11 automations OFF)'}**\n` +
      `• Paused Queue Tasks Requiring Reauthorization: **${pausedTasks}**`;
  } else if (qLower.includes('confirmed') || qLower.includes('squad') || qLower.includes('team')) {
    answer = `Currently **${report.metrics.confirmedSquads}** confirmed squads across **${report.metrics.activeTournaments}** active tournaments, with **${report.metrics.availableSlots}** open slots remaining. Pending payments: **${report.metrics.pendingPayments}**; Pending player verifications: **${report.metrics.pendingPlayerVerifications}**.`;
  } else if (qLower.includes('tournament') || qLower.includes('active') || qLower.includes('slot')) {
    const tourSummaries = report.registrationTrends.slice(0, 6).map(
      (t) => `• **${t.title}** (${t.status}): ${t.confirmedSquads}/${t.maxSlots} squads (${t.fillPercent}% full, ${t.availableSlots} available)`
    );
    answer = `Live Tournaments Summary (${report.metrics.activeTournaments} active):\n${tourSummaries.join('\n') || 'No tournaments found.'}`;
  } else if (qLower.includes('payment') || qLower.includes('utr') || qLower.includes('fee')) {
    const payFindings = report.findings.filter((f) => f.category === 'Suspicious UTR / Payment');
    answer = `Payment Review Queue: **${report.metrics.pendingPayments}** pending UPI payment(s). ${payFindings.length > 0 ? `Flagged: ${payFindings.map((p) => p.title).join('; ')}` : 'Zero duplicate UTR collisions detected.'}`;
  } else if (qLower.includes('emergency') || qLower.includes('shutdown') || qLower.includes('recovery')) {
    answer =
      `Emergency & Recovery Posture:\n` +
      `• Emergency Shutdown: **${db.admin_settings?.emergencyShutdown ? 'ACTIVE' : 'Inactive'}**\n` +
      `• Emergency Lockdown: **${db.admin_settings?.emergencyLockdown ? 'ACTIVE' : 'Inactive'}**\n` +
      `• Auto-Recovery Switch: **${control.automations.autoRecovery ? 'ON' : 'OFF (Read-only diagnosis only)'}**\n` +
      `• Auto-Backup Restore Switch: **${control.automations.autoBackupRestore ? 'ON' : 'OFF'}**`;
  } else {
    answer =
      `Master AI Coordinator Briefing for "${cleanQ}":\n` +
      `• Platform: **${report.metrics.activeTournaments}** active tournaments, **${report.metrics.confirmedSquads}** confirmed squads, **${report.metrics.pendingPayments}** pending payments, **${report.findings.length}** operational findings.\n` +
      `• AI Ecosystem: Global Switch is **${control.globalAutonomousAi ? 'ON' : 'OFF'}**, **${enabledDepts}/${ALL_DEPARTMENT_IDS.length}** departments enabled, Research Topics: **${topicKnowledge.length}**, Engine: **${infra.modelEngine.activeEngine}**.`;
  }

  let finalAnswer = answer;
  let modelUsedLabel = 'local-deterministic';
  let statusMsg = 'Master AI Coordinator resolved query using local deterministic engine & live platform state.';

  if (infra.modelEngine.activeEngine === 'external-adapter' && infra.modelEngine.connectionVerified) {
    const ext = await invokeConfiguredExternalModel({
      systemPrompt:
        'You are BOOYAH ARENA Master AI Coordinator. Answer concisely and factually based ONLY on the provided live platform metrics.',
      userPrompt: `Question: ${cleanQ}\nLive Summary:\n${answer}\nHighlights:\n${highlights.slice(0, 6).join('\n')}`,
      maxTokens: 280,
    });
    if (ext.ok) {
      finalAnswer = ext.text;
      modelUsedLabel = ext.modelLabel;
      statusMsg = `Master AI resolved query via verified external model (${ext.modelLabel}).`;
    } else {
      modelUsedLabel = 'local-deterministic (fallback)';
      statusMsg = `External adapter unavailable (${ext.fallbackReason}); resolved cleanly via local deterministic engine.`;
      finalAnswer = `${answer}\n\n[Fallback Note: ${ext.fallbackReason}]`;
    }
  } else {
    if (infra.modelEngine.externalConfigured && !infra.modelEngine.connectionVerified) {
      statusMsg =
        'External adapter is unverified or lacks credentials; Master AI resolved query using local deterministic fallback.';
    }
    trackModelEngineUsage({ tokensEstimated: Math.max(80, Math.round(answer.length / 4)), costUsd: 0 });
  }

  writeDepartmentMemoryLayer('analysis', {
    layer: 'episodic',
    key: `query_${Date.now()}`,
    summary: `Master AI answered "${cleanQ.slice(0, 90)}" (${modelUsedLabel})`,
    data: { actor: actorEmail, modelUsed: modelUsedLabel },
    accuracyTag: 'verified',
    sourceRef: 'master_ai:query',
    writtenBy: actorEmail,
    allowWhenDisabled: true,
  });
  recordDepartmentExecutionOutcome('analysis', {
    ok: true,
    summary: `Resolved Master AI query (${cleanQ.slice(0, 60)})`,
    durationMs: 4,
    findingsCount: highlights.length,
  });

  return {
    advisoryOnly: true,
    aiAvailable: true,
    aiStatusMessage: statusMsg,
    answer: finalAnswer,
    deterministicHighlights: highlights,
    modelUsed: modelUsedLabel,
  };
}

export async function runQueuedAiWorkerStep(
  db: BooyahDatabase,
  actorEmail: string,
  isOwnerActor: boolean
) {
  return processNextQueuedTask(actorEmail, isOwnerActor, async (task: AiTaskQueueItem) => {
    // Only allow safe inspection/diagnostic actions cleanly through worker;
    // destructive actions are blocked at the permission gate or explicitly handled by Owner endpoints.
    const analysis = await runAiModuleAnalysis(db, task.departmentId, actorEmail, task.title, {
      isOwnerActor,
      executionKind: task.executionKind === 'owner_approved' ? 'manual_readonly' : 'autonomous',
    });
    if (analysis.blocked) {
      return { ok: false, summary: analysis.gateReason || 'Blocked by gate' };
    }
    return {
      ok: true,
      summary: `${analysis.moduleName}: ${analysis.findings.length} finding(s) processed.`,
    };
  });
}
