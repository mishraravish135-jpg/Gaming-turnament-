import fs from 'node:fs';
import path from 'node:path';
import { generateId, saveDb } from './db.ts';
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
  readCrossDepartmentMemoryWithPermission,
  redactOutboundAiSensitiveData,
  writeDepartmentMemoryLayer,
} from './aiInfrastructure.ts';
import { buildDeterministicModuleReport } from './aiEcosystem.ts';
import { listResearchReports, listTopicKnowledge, runRealResearchTask } from './aiResearch.ts';
import { listSelfImprovementCycles } from './aiSelfImprove.ts';
import { attachAuditChain } from './security.ts';
import type {
  AiAgentFullActivityReport,
  AiAgentWindowMetrics,
  AiCodeChangeLedgerItem,
  AiCollectedDataRecord,
  AiCrossReadPermissionResult,
  AiDepartmentId,
  AiIntelligenceHubOverview,
  AiKnowledgeCenterSnapshot,
  AiMasterChatAttachment,
  AiMasterChatMessage,
  AiMasterDecisionRecord,
  AiMemoryLayerName,
  AiOperationalLiveStatus,
  AiOwnerInstructionRecord,
  AiPerformanceAnalyticsEntry,
  AiProblemSolutionOption,
  AiProblemTicket,
  BooyahDatabase,
} from './types.ts';

const HUB_FILE_PATH = path.resolve(process.cwd(), 'data', 'ai_intelligence_hub.json');
const SERVER_BOOT_TIME_ISO = new Date().toISOString();

interface AiIntelligenceHubStore {
  serverBootTime: string;
  updatedAt: string;
  collectedDataRecords: AiCollectedDataRecord[];
  problemTickets: AiProblemTicket[];
  masterDecisions: AiMasterDecisionRecord[];
  ownerInstructions: AiOwnerInstructionRecord[];
  chatHistory: AiMasterChatMessage[];
  crossReadAudit: AiCrossReadPermissionResult[];
}

let cachedHub: AiIntelligenceHubStore | null = null;

function createDefaultHubStore(): AiIntelligenceHubStore {
  const nowIso = new Date().toISOString();
  return {
    serverBootTime: SERVER_BOOT_TIME_ISO,
    updatedAt: nowIso,
    collectedDataRecords: [],
    problemTickets: [],
    masterDecisions: [],
    ownerInstructions: [],
    chatHistory: [],
    crossReadAudit: [],
  };
}

export function loadIntelligenceHubState(): AiIntelligenceHubStore {
  if (cachedHub) return cachedHub;
  try {
    const dir = path.dirname(HUB_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(HUB_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(HUB_FILE_PATH, 'utf8')) as Partial<AiIntelligenceHubStore>;
      cachedHub = {
        serverBootTime: typeof parsed.serverBootTime === 'string' ? parsed.serverBootTime : SERVER_BOOT_TIME_ISO,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        collectedDataRecords: Array.isArray(parsed.collectedDataRecords)
          ? parsed.collectedDataRecords.slice(0, 300)
          : [],
        problemTickets: Array.isArray(parsed.problemTickets) ? parsed.problemTickets.slice(0, 120) : [],
        masterDecisions: Array.isArray(parsed.masterDecisions) ? parsed.masterDecisions.slice(0, 160) : [],
        ownerInstructions: Array.isArray(parsed.ownerInstructions) ? parsed.ownerInstructions.slice(0, 80) : [],
        chatHistory: Array.isArray(parsed.chatHistory) ? parsed.chatHistory.slice(-120) : [],
        crossReadAudit: Array.isArray(parsed.crossReadAudit) ? parsed.crossReadAudit.slice(0, 120) : [],
      };
      return cachedHub;
    }
  } catch (err) {
    console.warn('[AiIntelligenceHub] Failed loading ai_intelligence_hub.json, initializing fresh store:', err);
  }
  cachedHub = createDefaultHubStore();
  saveIntelligenceHubState(cachedHub);
  return cachedHub;
}

export function saveIntelligenceHubState(store: AiIntelligenceHubStore = loadIntelligenceHubState()): void {
  store.updatedAt = new Date().toISOString();
  cachedHub = store;
  const dir = path.dirname(HUB_FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${HUB_FILE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, HUB_FILE_PATH);
}

export function reloadIntelligenceHubFromDisk(): AiIntelligenceHubStore {
  cachedHub = null;
  return loadIntelligenceHubState();
}

export function redactTextStrictly(raw: string): { text: string; redactedCount: number } {
  const out = redactOutboundAiSensitiveData(raw);
  return { text: out.redacted, redactedCount: out.maskedCount };
}

export function recordAiDataCollection(input: {
  aiId: AiDepartmentId | 'master_ai';
  source: string;
  sourceType: AiCollectedDataRecord['sourceType'];
  summary: string;
  recordedAt?: string;
}): AiCollectedDataRecord {
  const hub = loadIntelligenceHubState();
  const safeSummary = redactTextStrictly(sanitizeLogText(input.summary, 280)).text;
  const item: AiCollectedDataRecord = {
    id: generateId('dc'),
    aiId: input.aiId,
    source: sanitizeLogText(input.source, 200),
    sourceType: input.sourceType,
    summary: safeSummary,
    recordedAt: input.recordedAt || new Date().toISOString(),
  };
  hub.collectedDataRecords.unshift(item);
  if (hub.collectedDataRecords.length > 300) {
    hub.collectedDataRecords = hub.collectedDataRecords.slice(0, 300);
  }
  saveIntelligenceHubState(hub);
  return item;
}

function isWithinCutoff(iso: string | null | undefined, cutoffMs: number | null): boolean {
  if (cutoffMs === null) return true;
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  return !Number.isNaN(ts) && ts >= cutoffMs;
}

function normalizeAiKeyForMatch(rawModule: string): AiDepartmentId | 'master_ai' {
  const clean = String(rawModule || '').toLowerCase();
  if (clean === 'master_ai' || clean === 'master' || clean === 'analysis') return clean === 'master_ai' ? 'master_ai' : 'analysis';
  if (ALL_DEPARTMENT_IDS.includes(clean as AiDepartmentId)) return clean as AiDepartmentId;
  if (clean.includes('repair')) return 'auto_repair';
  if (clean.includes('bug')) return 'bug_detection';
  if (clean.includes('monitor')) return 'system_monitoring';
  if (clean.includes('tournament')) return 'tournament_mgmt';
  if (clean.includes('player') || clean.includes('reg')) return 'player_reg';
  if (clean.includes('emerg')) return 'emergency_response';
  if (clean.includes('sec')) return 'security';
  if (clean.includes('db') || clean.includes('data')) return 'database';
  if (clean.includes('dev')) return 'development';
  if (clean.includes('test')) return 'testing';
  if (clean.includes('learn')) return 'learning';
  if (clean.includes('research')) return 'research';
  if (clean.includes('guard')) return 'guardian';
  return 'master_ai';
}

function deriveAgentLiveStatus(
  aiId: AiDepartmentId | 'master_ai',
  enabled: boolean,
  hasRunningTask: boolean,
  hasWaitingApproval: boolean,
  lastStatus: string | null | undefined,
  lastActiveTime: string | null
): AiOperationalLiveStatus {
  if (!enabled) return 'Offline';
  if (hasRunningTask) {
    if (aiId === 'research') return 'Researching';
    if (aiId === 'analysis' || aiId === 'master_ai') return 'Analyzing';
    return 'Working';
  }
  if (hasWaitingApproval) return 'Waiting for Approval';
  if (lastStatus === 'error' || lastStatus === 'failed') return 'Failed';
  if (lastActiveTime) {
    const ageMs = Date.now() - new Date(lastActiveTime).getTime();
    if (!Number.isNaN(ageMs) && ageMs < 15 * 60_000) return 'Completed';
  }
  return 'Idle';
}

export function buildAiCodeChangeHistory(db: BooyahDatabase): AiCodeChangeLedgerItem[] {
  const control = getAiControlState();
  const proposals = db.ai_repair_proposals || [];
  const improveCycles = listSelfImprovementCycles();
  const items: AiCodeChangeLedgerItem[] = [];

  for (const p of proposals) {
    const beforePreview =
      p.codePatch.length > 0
        ? p.codePatch.map((h) => `[${h.filePath}] - ${h.findText.slice(0, 140)}`).join('\n')
        : 'No code diff hunk recorded (diagnostic proposal only).';
    const afterPreview =
      p.codePatch.length > 0
        ? p.codePatch.map((h) => `[${h.filePath}] + ${h.replaceText.slice(0, 140)}`).join('\n')
        : p.explanation;
    items.push({
      id: p.id,
      timestamp: p.updatedAt || p.createdAt,
      aiId: 'auto_repair',
      actor: p.createdByAdminEmail,
      changeType: 'repair_patch',
      title: p.title,
      modifiedFiles: p.sourceFiles,
      beforeSnapshot: redactTextStrictly(beforePreview).text,
      afterSnapshot: redactTextStrictly(afterPreview).text,
      approvalStatus: p.approvalStatus,
      lockedImmutable: false,
    });
  }

  for (const snap of control.configHistory) {
    const enabledCount = Object.values(snap.departmentEnabledMap || {}).filter(Boolean).length;
    const autoOn = Object.entries(snap.automations || {})
      .filter(([, v]) => v)
      .map(([k]) => k);
    items.push({
      id: `cfg_v${snap.version}`,
      timestamp: snap.createdAt,
      aiId: snap.isManualHumanEdit ? 'owner_manual' : 'control_center',
      actor: snap.actor,
      changeType: snap.isManualHumanEdit ? 'manual_human_edit' : 'config_version',
      title: `Config v${snap.version}: ${snap.reason}`,
      modifiedFiles: snap.isManualHumanEdit ? ['AI Configuration / Manual Source Version'] : ['data/ai_control_state.json'],
      beforeSnapshot: `GlobalAI=${snap.globalAutonomousAi ? 'ON' : 'OFF'} · EnabledDepts=${enabledCount}/${ALL_DEPARTMENT_IDS.length}`,
      afterSnapshot: `Automations=[${autoOn.length > 0 ? autoOn.join(', ') : 'NONE'}] · ${snap.isOwnerApprovedLocked ? 'OWNER_APPROVED_LOCKED' : 'Unlocked Version'}`,
      approvalStatus: snap.isOwnerApprovedLocked ? 'OWNER_APPROVED_LOCKED' : 'Recorded Version',
      lockedImmutable: Boolean(snap.isOwnerApprovedLocked),
    });
  }

  for (const c of improveCycles) {
    items.push({
      id: c.id,
      timestamp: c.updatedAt || c.createdAt,
      aiId: c.departmentId,
      actor: c.initiatedBy,
      changeType: 'self_improve_cycle',
      title: `Sandbox Optimization: ${c.targetArea}`,
      modifiedFiles: [],
      beforeSnapshot: JSON.stringify(c.beforeMetrics),
      afterSnapshot: `${c.evaluationSummary} | Status: ${c.status}`,
      approvalStatus: c.status,
      lockedImmutable: c.status === 'Owner Approved',
    });
  }

  return items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export function buildCompleteAiActivityReport(
  db: BooyahDatabase,
  windowMinutes = 15
): {
  activityReports: AiAgentFullActivityReport[];
  collectedDataRecords: AiCollectedDataRecord[];
  performanceAnalytics: AiPerformanceAnalyticsEntry[];
} {
  const safeWindowMin = windowMinutes === 10 ? 10 : 15;
  const cutoffMs = Date.now() - safeWindowMin * 60_000;
  const control = getAiControlState();
  const infra = getAiInfrastructureState();
  const hub = loadIntelligenceHubState();
  const researchReports = listResearchReports();
  const codeChanges = buildAiCodeChangeHistory(db);

  const logs = db.ai_system_logs || [];
  const errorEvents = db.ai_error_events || [];

  // Build synthetic collected-data entries derived from existing logs/research/relay if hub ledger hasn't recorded them explicitly yet
  const derivedCollected: AiCollectedDataRecord[] = [...hub.collectedDataRecords];
  for (const r of researchReports) {
    for (const src of r.sources) {
      if (src.fetchOk) {
        derivedCollected.push({
          id: `dc_rsh_${r.id}_${src.id}`,
          aiId: 'research',
          source: src.url,
          sourceType: 'web_url',
          summary: `[Research: ${r.topic}] ${src.title}`,
          recordedAt: src.retrievedAt || r.completedAt,
        });
      }
    }
  }
  for (const log of logs.slice(0, 80)) {
    const aiId = normalizeAiKeyForMatch(log.module);
    derivedCollected.push({
      id: `dc_log_${log.id}`,
      aiId,
      source: `booyah_arena_db.ai_system_logs (${log.eventType})`,
      sourceType: 'system_log',
      summary: redactTextStrictly(log.summary).text,
      recordedAt: log.timestamp,
    });
  }

  const computeWindowForAi = (
    aiId: AiDepartmentId | 'master_ai',
    windowCut: number | null,
    label: string
  ): AiAgentWindowMetrics => {
    const matchingTasks = infra.taskQueue.filter((t) => {
      const ownerMatch = aiId === 'master_ai' ? t.createdBy === 'master_ai' || t.departmentId === 'analysis' : t.departmentId === aiId;
      return ownerMatch && isWithinCutoff(t.completedAt || t.startedAt || t.createdAt, windowCut);
    });

    const matchingLogs = logs.filter((l) => {
      const mId = normalizeAiKeyForMatch(l.module);
      const match = aiId === 'master_ai' ? l.module === 'master_ai' : mId === aiId;
      return match && isWithinCutoff(l.timestamp, windowCut);
    });

    const matchingAudit = control.auditLogs.filter((a) => {
      const match =
        aiId === 'master_ai'
          ? a.actor === 'master_ai' || a.moduleId === 'master_ai' || a.moduleId === 'control_center'
          : a.moduleId === aiId || a.actor.includes(aiId);
      return match && isWithinCutoff(a.timestamp, windowCut);
    });

    const matchingResearch =
      aiId === 'research'
        ? researchReports.filter((r) => isWithinCutoff(r.completedAt || r.createdAt, windowCut))
        : [];

    const matchingMissions =
      aiId === 'master_ai'
        ? infra.missions.filter((m) => isWithinCutoff(m.updatedAt || m.createdAt, windowCut))
        : [];

    const matchingCodeChanges = codeChanges.filter((c) => {
      const match =
        aiId === 'master_ai'
          ? c.aiId === 'master_ai' || c.aiId === 'control_center'
          : c.aiId === aiId;
      return match && isWithinCutoff(c.timestamp, windowCut);
    });

    const matchingCollected = derivedCollected.filter(
      (d) => d.aiId === aiId && isWithinCutoff(d.recordedAt, windowCut)
    );

    const memEntries =
      aiId === 'master_ai'
        ? []
        : (infra.departmentMemories[aiId]?.entries || []).filter((e) =>
            isWithinCutoff(e.recordedAt, windowCut)
          );

    const reportsSentToOthers = infra.relayMessages.filter(
      (m) =>
        m.senderAi === aiId &&
        m.receiverAi !== 'master_ai' &&
        isWithinCutoff(m.timestamp, windowCut)
    );
    const reportsSentToMaster = infra.relayMessages.filter(
      (m) =>
        m.senderAi === aiId &&
        m.receiverAi === 'master_ai' &&
        isWithinCutoff(m.timestamp, windowCut)
    );

    const matchingDecisions = hub.masterDecisions.filter((dec) => {
      const match = aiId === 'master_ai' || dec.actor === aiId || dec.summary.toLowerCase().includes(aiId);
      return match && isWithinCutoff(dec.timestamp, windowCut);
    });

    const matchingProblems = [
      ...hub.problemTickets.filter(
        (p) =>
          (aiId === 'master_ai' || p.detectedByAi === aiId) &&
          isWithinCutoff(p.detectedAt, windowCut)
      ),
      ...errorEvents.filter(
        (e) =>
          (aiId === 'bug_detection' || aiId === 'master_ai') &&
          isWithinCutoff(e.lastSeenAt || e.timestamp, windowCut)
      ),
    ];

    const completedTasks =
      matchingTasks.filter((t) => t.status === 'completed').length +
      matchingLogs.filter((l) => l.status === 'ok').length +
      matchingResearch.filter((r) => r.status === 'Completed' || r.status === 'Partial').length +
      matchingMissions.filter((m) => m.stage === 'Completed' || m.stage === 'Approved' || m.stage === 'Suggested').length;

    const pendingTasks =
      matchingTasks.filter((t) => t.status === 'queued' || t.status === 'running' || t.status === 'waiting_approval' || t.status === 'paused').length +
      (aiId === 'research'
        ? hub.problemTickets.filter(
            (p) => (p.status === 'Queued' || p.status === 'Researching') && isWithinCutoff(p.updatedAt, windowCut)
          ).length
        : 0);

    const failedTasks =
      matchingTasks.filter((t) => t.status === 'failed' || t.status === 'blocked').length +
      matchingLogs.filter((l) => l.status === 'error').length +
      matchingResearch.filter((r) => r.status === 'Failed' || r.status === 'Blocked').length;

    const taskSummaries = Array.from(
      new Set([
        ...matchingTasks.map((t) => `${t.title} [${t.status}]`),
        ...matchingLogs.map((l) => l.summary),
        ...matchingResearch.map((r) => `Research: ${r.topic} [${r.status}]`),
        ...matchingMissions.map((m) => `Mission: ${m.title} [${m.stage}]`),
        ...matchingAudit.slice(0, 10).map((a) => `${a.action} [${a.decision}]`),
      ])
    ).slice(0, 15);

    const modifiedFiles = Array.from(
      new Set(matchingCodeChanges.flatMap((c) => c.modifiedFiles))
    ).slice(0, 20);

    const collectedDataSources = Array.from(
      new Set(matchingCollected.map((d) => d.source))
    ).slice(0, 15);

    const collectedDataSummaries = Array.from(
      new Set(matchingCollected.map((d) => d.summary))
    ).slice(0, 10);

    const configChangesCount = matchingCodeChanges.filter(
      (c) => c.changeType === 'config_version' || c.changeType === 'manual_human_edit'
    ).length;

    const tasksTotal = Math.max(taskSummaries.length, completedTasks + pendingTasks + failedTasks);

    return {
      windowLabel: label,
      tasksTotal,
      completedTasks,
      pendingTasks,
      failedTasks,
      taskSummaries,
      codeChangesCount: matchingCodeChanges.length,
      modifiedFiles,
      configChangesCount,
      collectedDataCount: matchingCollected.length,
      collectedDataSources,
      collectedDataSummaries,
      researchRecordsCount: matchingResearch.length,
      memoryRecordsSaved: memEntries.length,
      decisionsMadeCount: matchingDecisions.length + matchingAudit.length + matchingMissions.length,
      problemsFoundCount: matchingProblems.length + matchingLogs.filter((l) => l.status === 'warning' || l.status === 'error').length,
      reportsToOtherAisCount: reportsSentToOthers.length,
      reportsToMasterAiCount: reportsSentToMaster.length,
    };
  };

  const agentSpecs: Array<{
    aiId: AiDepartmentId | 'master_ai';
    aiName: string;
    department: string;
    enabled: boolean;
    lastExecutionAt: string | null;
    lastStatus: string | null;
    bootOnTime: string | null;
    totalRunsMetric: number;
    successfulRunsMetric: number;
    failedRunsMetric: number;
    avgDurationMs: number;
  }> = [
    {
      aiId: 'master_ai',
      aiName: 'Master AI Coordinator',
      department: 'Central Command & Owner Liaison',
      enabled: true,
      lastExecutionAt:
        infra.missions[0]?.updatedAt ||
        hub.chatHistory[hub.chatHistory.length - 1]?.timestamp ||
        logs.find((l) => l.module === 'master_ai')?.timestamp ||
        null,
      lastStatus: infra.missions[0]?.stage === 'Failed' ? 'error' : infra.missions.length > 0 || hub.chatHistory.length > 0 ? 'ok' : null,
      bootOnTime: hub.serverBootTime,
      totalRunsMetric: infra.missions.length + Math.floor(hub.chatHistory.filter((c) => c.role === 'master_ai').length),
      successfulRunsMetric: infra.missions.filter((m) => m.stage !== 'Failed' && m.stage !== 'Blocked').length + hub.chatHistory.filter((c) => c.role === 'master_ai').length,
      failedRunsMetric: infra.missions.filter((m) => m.stage === 'Failed').length,
      avgDurationMs: 12,
    },
    ...ALL_DEPARTMENT_IDS.map((deptId) => {
      const dept = control.departments[deptId];
      const deptLogs = logs.filter((l) => normalizeAiKeyForMatch(l.module) === deptId);
      const lastLog = deptLogs[0] || null;
      const pm = dept.performanceMetrics;
      const totalRuns = Math.max(dept.executionsCount || 0, pm?.totalRuns || 0);
      const failedRuns = Math.max(dept.errorsCount || 0, pm?.failedRuns || 0);
      const successfulRuns = Math.max(0, pm?.successfulRuns ?? Math.max(0, totalRuns - failedRuns));
      return {
        aiId: deptId,
        aiName: dept.name,
        department: dept.specializationFocus || dept.role,
        enabled: Boolean(dept.enabled),
        lastExecutionAt: dept.lastExecutionAt || lastLog?.timestamp || null,
        lastStatus: dept.healthStatus === 'error' ? 'error' : lastLog?.status || (dept.lastExecutionAt ? 'ok' : null),
        bootOnTime: dept.enabled ? hub.serverBootTime : null,
        totalRunsMetric: totalRuns,
        successfulRunsMetric: successfulRuns,
        failedRunsMetric: failedRuns,
        avgDurationMs: pm?.avgDurationMs || dept.lastDurationMs || 0,
      };
    }),
  ];

  const activityReports: AiAgentFullActivityReport[] = [];
  const performanceAnalytics: AiPerformanceAnalyticsEntry[] = [];

  for (const spec of agentSpecs) {
    const recentWindow = computeWindowForAi(spec.aiId, cutoffMs, `Last ${safeWindowMin} Minutes`);
    const historical = computeWindowForAi(spec.aiId, null, 'Full Historical Record');

    const hasRunning = infra.taskQueue.some(
      (t) =>
        (spec.aiId === 'master_ai' ? t.createdBy === 'master_ai' : t.departmentId === spec.aiId) &&
        t.status === 'running'
    ) || (spec.aiId === 'research' && hub.problemTickets.some((p) => p.status === 'Researching'));

    const hasWaitingApproval =
      infra.taskQueue.some(
        (t) =>
          (spec.aiId === 'master_ai' ? t.createdBy === 'master_ai' : t.departmentId === spec.aiId) &&
          t.status === 'waiting_approval'
      ) ||
      (spec.aiId === 'master_ai' &&
        hub.problemTickets.some((p) => p.status === 'Waiting for Approval' || p.status === 'Solution Relayed'));

    const liveStatus = deriveAgentLiveStatus(
      spec.aiId,
      spec.enabled,
      hasRunning,
      hasWaitingApproval,
      spec.lastStatus,
      spec.lastExecutionAt
    );

    const memEntries =
      spec.aiId === 'master_ai'
        ? hub.masterDecisions.slice(0, 5).map((d) => `${d.decisionType}: ${d.summary}`)
        : (infra.departmentMemories[spec.aiId]?.entries || [])
            .slice(0, 6)
            .map((e) => `[${e.layer || 'episodic'}] ${e.key}: ${e.summary}`);

    const decisionsPreview =
      spec.aiId === 'master_ai'
        ? hub.masterDecisions.slice(0, 5).map((d) => `[${d.status}] ${d.summary}`)
        : control.auditLogs
            .filter((a) => a.moduleId === spec.aiId)
            .slice(0, 5)
            .map((a) => `${a.action} -> ${a.decision}`);

    const problemsFoundPreview = [
      ...hub.problemTickets
        .filter((p) => spec.aiId === 'master_ai' || p.detectedByAi === spec.aiId)
        .slice(0, 4)
        .map((p) => `[${p.severity.toUpperCase()}] ${p.title} (${p.status})`),
      ...logs
        .filter((l) => normalizeAiKeyForMatch(l.module) === spec.aiId && (l.status === 'error' || l.status === 'warning'))
        .slice(0, 4)
        .map((l) => l.summary),
    ].slice(0, 6);

    // Ensure historical metrics honor department runs count honestly
    if (historical.tasksTotal < spec.totalRunsMetric) {
      historical.tasksTotal = spec.totalRunsMetric;
      historical.completedTasks = Math.max(historical.completedTasks, spec.successfulRunsMetric);
      historical.failedTasks = Math.max(historical.failedTasks, spec.failedRunsMetric);
    }

    activityReports.push({
      aiId: spec.aiId,
      aiName: spec.aiName,
      department: spec.department,
      enabled: spec.enabled,
      liveStatus,
      bootOnTime: spec.bootOnTime,
      lastActiveTime: spec.lastExecutionAt,
      recentWindow,
      historical,
      memoryItemsPreview: memEntries,
      decisionsPreview,
      problemsFoundPreview,
    });

    const successRatePct =
      spec.totalRunsMetric > 0
        ? Math.round((spec.successfulRunsMetric / spec.totalRunsMetric) * 100)
        : 0;
    const reliabilityStatus: AiPerformanceAnalyticsEntry['reliabilityStatus'] = !spec.enabled
      ? 'Offline'
      : spec.totalRunsMetric === 0
        ? 'Not Available'
        : successRatePct >= 80 && spec.failedRunsMetric === 0
          ? 'Healthy'
          : 'Degraded';

    performanceAnalytics.push({
      aiId: spec.aiId,
      aiName: spec.aiName,
      enabled: spec.enabled,
      liveStatus,
      totalRuns: spec.totalRunsMetric,
      successfulRuns: spec.successfulRunsMetric,
      failedRuns: spec.failedRunsMetric,
      successRatePct,
      avgDurationMs: spec.avgDurationMs,
      reliabilityStatus,
      lastActiveTime: spec.lastExecutionAt,
    });
  }

  return {
    activityReports,
    collectedDataRecords: derivedCollected.slice(0, 120),
    performanceAnalytics,
  };
}

// -------------------- MASTER AI <-> RESEARCH AI AUTOMATIC PROBLEM SOLVING --------------------

export async function investigateQueuedProblem(
  db: BooyahDatabase,
  problemId: string,
  actor: string,
  isOwnerActor: boolean
): Promise<{ ok: boolean; error?: string; ticket: AiProblemTicket | null }> {
  const hub = loadIntelligenceHubState();
  const ticket = hub.problemTickets.find((p) => p.id === problemId);
  if (!ticket) {
    return { ok: false, error: 'Problem ticket not found.', ticket: null };
  }

  // Respect Permission Gate for Research AI & Master AI
  const gate = evaluateAiExecutionGate({
    departmentId: 'research',
    actionType: 'problem_investigation',
    capability: 'web_research',
    executionKind: 'manual_readonly',
    actor,
    actorRole: isOwnerActor ? 'owner' : 'admin',
    isOwnerActor,
    taskId: ticket.internalQueueTaskId,
  });

  if (!gate.allowed) {
    ticket.status = 'Failed';
    ticket.failureReason = gate.reason;
    ticket.updatedAt = new Date().toISOString();
    saveIntelligenceHubState(hub);
    return { ok: false, error: gate.reason, ticket };
  }

  ticket.status = 'Researching';
  ticket.failureReason = null;
  ticket.updatedAt = new Date().toISOString();
  saveIntelligenceHubState(hub);

  const startedAt = Date.now();
  const control = getAiControlState();
  const lockedConfigPresent = control.configHistory.some((c) => c.isOwnerApprovedLocked);

  // Step 1: Collect read-only internal evidence across affected modules
  const internalDiagnostics: string[] = [];
  for (const mod of ticket.affectedModules.slice(0, 3)) {
    const depId = normalizeAiKeyForMatch(mod);
    if (depId !== 'master_ai' && control.departments[depId]?.enabled) {
      const diag = buildDeterministicModuleReport(db, depId);
      internalDiagnostics.push(`${diag.moduleName}: ${diag.findings.length} findings`);
      recordAiDataCollection({
        aiId: 'research',
        source: `internal_module:${depId}`,
        sourceType: 'database',
        summary: `Problem "${ticket.title.slice(0, 60)}" diagnostic scan: ${diag.findings.length} finding(s).`,
      });
    }
  }

  // Step 2: Run real Research AI external inquiry when reachable (honest fallback if unreachable)
  let linkedResearchReportId: string | null = null;
  let webResearchSummary = 'No external web source reachable or required for internal module trace.';
  try {
    const researchTopic = `${ticket.title} root cause mitigation ${ticket.affectedModules.join(' ')}`.trim();
    const researchReport = await runRealResearchTask(db, {
      topic: researchTopic.slice(0, 200),
      actor,
      isOwnerActor,
      executionKind: 'manual_readonly',
      missionId: ticket.id,
    });
    linkedResearchReportId = researchReport.id;
    if (researchReport.status === 'Completed' || researchReport.status === 'Partial') {
      webResearchSummary =
        researchReport.automaticAnalysis ||
        `Verified ${researchReport.sources.length} external reference source(s) (${researchReport.confidenceScorePct}% confidence).`;
    } else {
      webResearchSummary = `External web lookup returned ${researchReport.status}: ${researchReport.errorMessage || 'Offline/No sources'}. Completed internal technical root-cause analysis honestly without fabricated web claims.`;
    }
  } catch (err) {
    webResearchSummary = `External web search skipped cleanly (${err instanceof Error ? err.message : 'unavailable'}).`;
  }

  const sanitizedDesc = redactTextStrictly(ticket.description).text;
  const protectedAreaTouched =
    /firestore\.rules|auth\.ts|security\.ts|payment|wallet|finance|owner|locked/i.test(
      `${ticket.title} ${ticket.description} ${ticket.affectedModules.join(' ')}`
    );

  const rootCauseAnalysis =
    `Root Cause Trace for "${ticket.title}": ${sanitizedDesc}. ` +
    `Internal diagnostics: ${internalDiagnostics.join('; ') || 'Direct event inspection'}. ` +
    `External verification: ${webResearchSummary}`;

  const solutions: AiProblemSolutionOption[] = [
    {
      id: generateId('sol'),
      title: 'Targeted Fix with Sandbox Verification & Owner Approval',
      approachSummary:
        'Draft an isolated, reversible diagnostic fix for the specific failing condition without altering protected database, wallet, or Firestore rules.',
      rootCause: rootCauseAnalysis,
      benefits: [
        'Addresses root cause directly while preserving BOOYAH ARENA data and financial integrity',
        'Strictly honors OWNER_APPROVED_LOCKED immutable configurations',
      ],
      risks: [
        protectedAreaTouched
          ? 'Touches sensitive auth/security/financial boundary — requires strict Project Owner manual review'
          : 'Requires sandbox regression check before live deployment',
      ],
      requiredChanges: [
        `Inspect affected module(s): ${ticket.affectedModules.join(', ') || 'system core'}`,
        'Create reversible repair proposal or manual Owner-approved patch',
        'Run automated regression verification suite after Owner sign-off',
      ],
      protectedAreaTouched,
      requiresOwnerApproval: true,
    },
    {
      id: generateId('sol'),
      title: 'Defensive Circuit-Breaker & Enhanced Monitoring Mitigation',
      approachSummary:
        'Add non-invasive guardrails, explicit failure telemetry, and alert thresholds while deferring invasive code edits.',
      rootCause: rootCauseAnalysis,
      benefits: [
        'Zero risk of regression to existing tournaments, registrations, or wallet balances',
        'Zero modification of protected security or locked AI configurations',
      ],
      risks: ['Mitigates symptom impact without removing underlying code defect until manual fix'],
      requiredChanges: [
        'Acknowledge error telemetry and monitor recurrence rate over next 15-minute window',
      ],
      protectedAreaTouched: false,
      requiresOwnerApproval: true,
    },
  ];

  // Step 3: Relay Solution Report from Research AI -> Master AI via Bodyguard Relay
  const relayBack = dispatchRelayMessage({
    senderAi: 'research',
    receiverAi: 'master_ai',
    missionId: ticket.id,
    taskId: ticket.internalQueueTaskId,
    priority: ticket.severity === 'critical' ? 'critical' : 'high',
    category: 'research',
    messageType: 'problem_solution_report',
    evidence: `${solutions.length} solution(s) drafted; linkedResearch=${linkedResearchReportId || 'internal_only'}`,
    payloadSummary: `Research AI completed investigation for "${ticket.title.slice(0, 70)}": ${solutions.length} solution option(s) relayed for Master AI evaluation.`,
    resultSummary: rootCauseAnalysis.slice(0, 240),
    actor,
    actorRole: isOwnerActor ? 'owner' : 'admin',
    isOwnerActor,
  });

  // Step 4: Master AI evaluates and creates formal decision awaiting Owner Approval
  const recommendationText =
    `Master AI recommends Option 1 ("${solutions[0].title}") after reviewing Research AI evidence. ` +
    `${lockedConfigPresent ? 'Note: Active OWNER_APPROVED_LOCKED configuration detected — AI will NOT overwrite or roll back locked configs. ' : ''}` +
    `Action requires explicit Project Owner approval before any code/configuration changes.`;

  const decisionRecord: AiMasterDecisionRecord = {
    id: generateId('dec'),
    timestamp: new Date().toISOString(),
    summary: `Problem Solution Recommendation (${ticket.id}): ${ticket.title}`,
    decisionType: 'problem_recommendation',
    status: 'Waiting for Approval',
    relatedProblemId: ticket.id,
    relatedResearchId: linkedResearchReportId,
    rationale: recommendationText,
    actor: 'master_ai',
  };

  hub.masterDecisions.unshift(decisionRecord);
  if (hub.masterDecisions.length > 160) hub.masterDecisions = hub.masterDecisions.slice(0, 160);

  ticket.status = 'Waiting for Approval';
  ticket.approvalStatus = 'Waiting for Approval';
  ticket.relayToMasterMessageId = relayBack.messageId;
  ticket.linkedResearchReportId = linkedResearchReportId;
  ticket.rootCauseAnalysis = rootCauseAnalysis;
  ticket.solutions = solutions;
  ticket.masterRecommendation = recommendationText;
  ticket.masterDecisionId = decisionRecord.id;
  ticket.updatedAt = new Date().toISOString();
  saveIntelligenceHubState(hub);

  writeDepartmentMemoryLayer('research', {
    layer: 'procedural',
    key: `problem_${ticket.id}`,
    summary: `Investigated "${ticket.title}" and relayed ${solutions.length} solution(s) to Master AI.`,
    data: { problemId: ticket.id, linkedResearchReportId, solutionsCount: solutions.length },
    accuracyTag: 'verified',
    sourceRef: `problem:${ticket.id}`,
    writtenBy: 'research',
    allowWhenDisabled: true,
  });

  recordDepartmentExecutionOutcome('research', {
    ok: true,
    summary: `Completed problem research "${ticket.title.slice(0, 60)}" -> relayed ${solutions.length} solution(s)`,
    durationMs: Date.now() - startedAt,
    findingsCount: solutions.length,
  });

  appendAiLog(db, {
    module: 'master_ai',
    eventType: 'relay_dispatch',
    actor,
    summary: `Research AI -> Master AI solution ready for "${ticket.title.slice(0, 70)}"`,
    details: `${solutions.length} solutions awaiting Project Owner approval (ID: ${ticket.id})`,
    status: 'warning',
  });
  saveDb(db);

  return { ok: true, ticket };
}

export async function triggerProblemInvestigation(
  db: BooyahDatabase,
  input: {
    title: string;
    description: string;
    severity?: AiProblemTicket['severity'];
    sourceCategory?: AiProblemTicket['sourceCategory'];
    sourceEventId?: string | null;
    detectedByAi?: AiProblemTicket['detectedByAi'];
    affectedModules?: string[];
    actor: string;
    isOwnerActor: boolean;
    runImmediately?: boolean;
  }
): Promise<{ created: boolean; ticket: AiProblemTicket }> {
  const hub = loadIntelligenceHubState();
  const cleanTitle = redactTextStrictly(sanitizeLogText(input.title, 160)).text;
  const cleanDesc = redactTextStrictly(sanitizeLogText(input.description, 600)).text;
  const sig = `${input.sourceCategory || 'manual_trigger'}:${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 64)}`;

  const existing = hub.problemTickets.find(
    (p) => p.problemSignature === sig && p.status !== 'Rejected' && p.status !== 'Failed'
  );
  if (existing) {
    if (input.runImmediately && existing.status === 'Queued') {
      const inv = await investigateQueuedProblem(db, existing.id, input.actor, input.isOwnerActor);
      return { created: false, ticket: inv.ticket || existing };
    }
    return { created: false, ticket: existing };
  }

  const nowIso = new Date().toISOString();
  const problemId = generateId('prb');
  const queueTaskId = generateId('irq');

  const relayToResearch = dispatchRelayMessage({
    senderAi: 'master_ai',
    receiverAi: 'research',
    missionId: problemId,
    taskId: queueTaskId,
    priority: input.severity === 'critical' ? 'critical' : 'high',
    category: 'research',
    messageType: 'problem_brief_dispatch',
    evidence: `Problem detected by ${input.detectedByAi || 'master_ai'}: ${cleanTitle}`,
    payloadSummary: `Master AI auto-queued problem "${cleanTitle.slice(0, 90)}" for Research AI root-cause & solution investigation.`,
    actor: input.actor,
    actorRole: input.isOwnerActor ? 'owner' : 'admin',
    isOwnerActor: input.isOwnerActor,
  });

  const ticket: AiProblemTicket = {
    id: problemId,
    problemSignature: sig,
    sourceEventId: input.sourceEventId || null,
    detectedByAi: input.detectedByAi || 'master_ai',
    sourceCategory: input.sourceCategory || 'manual_trigger',
    severity: input.severity || 'high',
    title: cleanTitle,
    description: cleanDesc,
    affectedModules: input.affectedModules?.length ? input.affectedModules : ['analysis'],
    status: 'Queued',
    detectedAt: nowIso,
    updatedAt: nowIso,
    internalQueueTaskId: queueTaskId,
    relayToResearchMessageId: relayToResearch.messageId,
    relayToMasterMessageId: null,
    linkedResearchReportId: null,
    rootCauseAnalysis: null,
    solutions: [],
    masterRecommendation: null,
    masterDecisionId: null,
    approvalStatus: 'Pending',
    ownerDecisionBy: null,
    ownerDecisionAt: null,
    ownerDecisionNote: null,
    failureReason: null,
  };

  hub.problemTickets.unshift(ticket);
  if (hub.problemTickets.length > 120) hub.problemTickets = hub.problemTickets.slice(0, 120);
  saveIntelligenceHubState(hub);

  recordAiDataCollection({
    aiId: 'master_ai',
    source: `problem_detector:${ticket.sourceCategory}`,
    sourceType: 'system_log',
    summary: `Enqueued problem "${cleanTitle}" -> Research AI Internal Queue (${queueTaskId})`,
  });

  if (input.runImmediately !== false) {
    const res = await investigateQueuedProblem(db, ticket.id, input.actor, input.isOwnerActor);
    return { created: true, ticket: res.ticket || ticket };
  }

  return { created: true, ticket };
}

export async function scanAndEnqueueDetectedProblems(
  db: BooyahDatabase,
  options: { actor: string; isOwnerActor: boolean; autoInvestigate?: boolean }
): Promise<{ enqueuedCount: number; processedCount: number; tickets: AiProblemTicket[] }> {
  const unresolvedErrors = (db.ai_error_events || []).filter((e) => !e.resolved).slice(0, 5);
  const openCriticalIncidents = (db.security_incidents || [])
    .filter((inc) => !inc.resolved && (inc.severity === 'critical' || inc.severity === 'high'))
    .slice(0, 4);

  let enqueuedCount = 0;
  let processedCount = 0;
  const touched: AiProblemTicket[] = [];

  for (const errEv of unresolvedErrors) {
    const isSecurityCriticalFeature =
      errEv.feature === 'payments' || errEv.feature === 'admin_login' || errEv.feature === 'firebase_owner';
    const out = await triggerProblemInvestigation(db, {
      title: `Runtime Error (${errEv.feature}): ${errEv.message.slice(0, 95)}`,
      description: `Source: ${errEv.source} · Status: ${errEv.statusCode ?? 'N/A'} · Occurrences: ${errEv.occurrences} · Detail: ${errEv.message}`,
      severity: (errEv.statusCode || 0) >= 500 || isSecurityCriticalFeature ? 'critical' : 'high',
      sourceCategory: 'runtime_error',
      sourceEventId: errEv.id,
      detectedByAi: 'bug_detection',
      affectedModules: [isSecurityCriticalFeature ? 'security' : 'system_monitoring'],
      actor: options.actor,
      isOwnerActor: options.isOwnerActor,
      runImmediately: options.autoInvestigate !== false,
    });
    if (out.created) enqueuedCount += 1;
    if (out.ticket.status === 'Waiting for Approval') processedCount += 1;
    touched.push(out.ticket);
  }

  for (const inc of openCriticalIncidents) {
    const out = await triggerProblemInvestigation(db, {
      title: `Security Alert (${inc.type}): ${inc.route}`,
      description: `${inc.detail} (IP: redacted, Severity: ${inc.severity})`,
      severity: inc.severity === 'critical' ? 'critical' : 'high',
      sourceCategory: 'security_incident',
      sourceEventId: inc.id,
      detectedByAi: 'security',
      affectedModules: ['security', 'guardian'],
      actor: options.actor,
      isOwnerActor: options.isOwnerActor,
      runImmediately: options.autoInvestigate !== false,
    });
    if (out.created) enqueuedCount += 1;
    if (out.ticket.status === 'Waiting for Approval') processedCount += 1;
    touched.push(out.ticket);
  }

  return {
    enqueuedCount,
    processedCount,
    tickets: touched,
  };
}

export function decideOnProblemTicket(
  db: BooyahDatabase,
  input: {
    problemId: string;
    decision: 'approve' | 'reject' | 'resolve';
    note?: string;
    ownerEmail: string;
    isOwnerActor: boolean;
  }
): { ok: boolean; error?: string; ticket?: AiProblemTicket } {
  if (!input.isOwnerActor) {
    return {
      ok: false,
      error: 'Only the verified Project Owner may approve, reject, or resolve Master AI problem solutions.',
    };
  }
  const hub = loadIntelligenceHubState();
  const ticket = hub.problemTickets.find((p) => p.id === input.problemId);
  if (!ticket) {
    return { ok: false, error: 'Problem ticket not found.' };
  }

  const nowIso = new Date().toISOString();
  const cleanNote = sanitizeLogText(input.note || `Owner marked ${input.decision}`, 240);
  if (input.decision === 'approve') {
    ticket.status = 'Approved';
    ticket.approvalStatus = 'Approved';
  } else if (input.decision === 'reject') {
    ticket.status = 'Rejected';
    ticket.approvalStatus = 'Rejected';
  } else {
    ticket.status = 'Resolved';
    ticket.approvalStatus = 'Approved';
    if (ticket.sourceEventId) {
      const errMatch = (db.ai_error_events || []).find((e) => e.id === ticket.sourceEventId);
      if (errMatch) errMatch.resolved = true;
    }
  }

  ticket.ownerDecisionBy = input.ownerEmail;
  ticket.ownerDecisionAt = nowIso;
  ticket.ownerDecisionNote = cleanNote;
  ticket.updatedAt = nowIso;

  if (ticket.masterDecisionId) {
    const dec = hub.masterDecisions.find((d) => d.id === ticket.masterDecisionId);
    if (dec) {
      dec.status = input.decision === 'reject' ? 'Rejected' : 'Approved';
      dec.actor = input.ownerEmail;
    }
  }
  saveIntelligenceHubState(hub);

  const auditEntry = attachAuditChain(db, {
    id: generateId('aud'),
    adminId: input.ownerEmail,
    adminIgn: 'PROJECT OWNER',
    action: `MASTER_PROBLEM_${input.decision.toUpperCase()}`,
    targetType: 'system',
    targetId: ticket.id,
    oldValue: 'Waiting for Approval',
    newValue: ticket.status,
    details: `Owner decision on problem "${ticket.title}": ${cleanNote}`,
    createdAt: nowIso,
  });
  db.audit_logs.unshift(auditEntry);
  saveDb(db);

  return { ok: true, ticket };
}

// -------------------- KNOWLEDGE & MEMORY CENTER + OWNER INSTRUCTIONS --------------------

export function addOwnerInstruction(input: {
  author: string;
  isOwnerActor: boolean;
  title: string;
  instruction: string;
  targetScope?: string;
}): { ok: boolean; error?: string; record?: AiOwnerInstructionRecord } {
  if (!input.isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may add Master AI standing instructions.' };
  }
  const hub = loadIntelligenceHubState();
  const record: AiOwnerInstructionRecord = {
    id: generateId('ins'),
    createdAt: new Date().toISOString(),
    author: input.author,
    title: redactTextStrictly(sanitizeLogText(input.title, 120)).text,
    instruction: redactTextStrictly(sanitizeLogText(input.instruction, 480)).text,
    targetScope: sanitizeLogText(input.targetScope || 'all_departments', 60),
    active: true,
  };
  hub.ownerInstructions.unshift(record);
  if (hub.ownerInstructions.length > 80) hub.ownerInstructions = hub.ownerInstructions.slice(0, 80);
  saveIntelligenceHubState(hub);

  writeDepartmentMemoryLayer('learning', {
    layer: 'knowledge',
    key: `owner_instruction_${record.id}`,
    summary: `Owner Instruction (${record.title}): ${record.instruction}`,
    data: { instructionId: record.id, targetScope: record.targetScope },
    accuracyTag: 'verified',
    sourceRef: `owner_instruction:${record.id}`,
    confidence: 100,
    writtenBy: input.author,
    allowWhenDisabled: true,
  });

  return { ok: true, record };
}

export function checkAndLogCrossAiMemoryRead(input: {
  requesterAi: AiDepartmentId | 'master_ai';
  targetAi: AiDepartmentId;
  layer?: AiMemoryLayerName;
  search?: string;
  ownerOverride?: boolean;
}) {
  const result = readCrossDepartmentMemoryWithPermission(input);
  const hub = loadIntelligenceHubState();
  const auditRec: AiCrossReadPermissionResult = {
    allowed: result.allowed,
    requesterAi: result.requesterAi,
    targetAi: result.targetAi,
    reason: result.reason,
    timestamp: result.timestamp,
    entriesCount: result.entriesCount,
  };
  hub.crossReadAudit.unshift(auditRec);
  if (hub.crossReadAudit.length > 120) hub.crossReadAudit = hub.crossReadAudit.slice(0, 120);
  saveIntelligenceHubState(hub);
  return result;
}

export function buildKnowledgeCenterSnapshot(): AiKnowledgeCenterSnapshot {
  const infra = getAiInfrastructureState();
  const hub = loadIntelligenceHubState();
  const researchReports = listResearchReports();
  const topicKnowledge = listTopicKnowledge();

  const sharedKnowledge: AiKnowledgeCenterSnapshot['sharedKnowledge'] = [
    ...topicKnowledge.map((t) => ({
      id: `tk_${t.topicKey}`,
      key: t.topicKey,
      title: t.title,
      summary: redactTextStrictly(t.summary).text,
      source: t.sourceUrls[0] || 'research_topic_knowledge',
      aiId: 'research',
      timestamp: t.lastUpdatedAt,
      confidencePct: t.confidenceScorePct,
    })),
    ...ALL_DEPARTMENT_IDS.flatMap((deptId) => {
      const mem = infra.departmentMemories[deptId];
      const kEntries = mem?.layers?.knowledge?.entries || [];
      return kEntries.map((e) => ({
        id: e.id,
        key: e.key,
        title: `${deptId}: ${e.key}`,
        summary: redactTextStrictly(e.summary).text,
        source: e.sourceRef || `${deptId}:knowledge`,
        aiId: e.writtenBy || deptId,
        timestamp: e.recordedAt,
        confidencePct: e.confidence,
      }));
    }),
  ]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 120);

  // Duplicate detection without data loss
  const bucketMap = new Map<string, { aiIds: Set<string>; count: number; sampleSummary: string }>();
  for (const deptId of ALL_DEPARTMENT_IDS) {
    const entries = infra.departmentMemories[deptId]?.entries || [];
    for (const e of entries) {
      const normKey = e.key.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 50);
      if (!normKey) continue;
      const existing = bucketMap.get(normKey);
      if (existing) {
        existing.count += 1;
        existing.aiIds.add(deptId);
      } else {
        bucketMap.set(normKey, {
          aiIds: new Set([deptId]),
          count: 1,
          sampleSummary: redactTextStrictly(e.summary).text,
        });
      }
    }
  }
  const duplicateGroups = Array.from(bucketMap.entries())
    .filter(([, v]) => v.count > 1)
    .map(([normalizedKey, v]) => ({
      normalizedKey,
      count: v.count,
      aiIds: Array.from(v.aiIds),
      sampleSummary: v.sampleSummary,
    }))
    .slice(0, 30);

  const solutionHistory = hub.problemTickets.flatMap((p) =>
    p.solutions.map((s) => ({
      ...s,
      problemId: p.id,
      problemTitle: p.title,
      createdAt: p.updatedAt,
    }))
  );

  return {
    sharedKnowledge,
    researchHistory: researchReports,
    problemHistory: hub.problemTickets,
    solutionHistory,
    masterDecisions: hub.masterDecisions,
    ownerInstructions: hub.ownerInstructions,
    communicationHistory: infra.relayMessages.slice(0, 100),
    duplicateGroups,
    crossReadAudit: hub.crossReadAudit,
  };
}

// -------------------- MASTER AI <-> OWNER PERSISTENT CHAT --------------------

export function getOwnerChatHistory(): AiMasterChatMessage[] {
  return loadIntelligenceHubState().chatHistory;
}

export function clearOwnerChatHistory(
  db: BooyahDatabase,
  ownerEmail: string,
  isOwnerActor: boolean
): { ok: boolean; error?: string; clearedCount: number } {
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may clear Master AI conversation history.', clearedCount: 0 };
  }
  const hub = loadIntelligenceHubState();
  const clearedCount = hub.chatHistory.length;
  hub.chatHistory = [];
  saveIntelligenceHubState(hub);

  const nowIso = new Date().toISOString();
  db.audit_logs.unshift(
    attachAuditChain(db, {
      id: generateId('aud'),
      adminId: ownerEmail,
      adminIgn: 'PROJECT OWNER',
      action: 'MASTER_AI_CHAT_CLEARED',
      targetType: 'system',
      targetId: 'master_ai_chat',
      oldValue: `${clearedCount} message(s)`,
      newValue: '0 messages',
      details: `Owner cleared persistent Master AI conversation history (${clearedCount} entries).`,
      createdAt: nowIso,
    })
  );
  saveDb(db);
  return { ok: true, clearedCount };
}

export async function postOwnerChatMessage(
  db: BooyahDatabase,
  input: {
    message: string;
    actorEmail: string;
    isOwnerActor: boolean;
  }
): Promise<{
  ok: boolean;
  error?: string;
  userMessage?: AiMasterChatMessage;
  assistantMessage?: AiMasterChatMessage;
  chatHistory: AiMasterChatMessage[];
}> {
  if (!input.isOwnerActor) {
    return {
      ok: false,
      error: 'Only the verified Project Owner may converse with Master AI Owner Chat.',
      chatHistory: getOwnerChatHistory(),
    };
  }
  const cleanRaw = input.message.trim().slice(0, 1000);
  if (!cleanRaw) {
    return {
      ok: false,
      error: 'Message cannot be empty.',
      chatHistory: getOwnerChatHistory(),
    };
  }

  const gate = evaluateAiExecutionGate({
    departmentId: 'analysis',
    actionType: 'ask_query',
    capability: 'ask_query',
    executionKind: 'manual_readonly',
    actor: input.actorEmail,
    actorRole: 'owner',
    isOwnerActor: true,
  });

  const hub = loadIntelligenceHubState();
  const infra = getAiInfrastructureState();
  const control = getAiControlState();
  const externalConnected =
    infra.modelEngine.activeEngine === 'external-adapter' && infra.modelEngine.connectionVerified;
  const externalStatusLabel: 'Connected' | 'Not Connected' = externalConnected ? 'Connected' : 'Not Connected';

  const sanitizedUser = redactTextStrictly(cleanRaw);
  const nowIso = new Date().toISOString();
  const userMsg: AiMasterChatMessage = {
    id: generateId('chat'),
    role: 'owner',
    actor: input.actorEmail,
    message: sanitizedUser.text,
    timestamp: nowIso,
    modelUsed: 'owner_input',
    externalModelStatus: externalStatusLabel,
    attachments: [],
    redactedSecretsCount: sanitizedUser.redactedCount,
  };
  hub.chatHistory.push(userMsg);

  if (!gate.allowed) {
    const blockedReply: AiMasterChatMessage = {
      id: generateId('chat'),
      role: 'master_ai',
      actor: 'master_ai',
      message: `Master AI execution blocked cleanly by Owner Control Center: ${gate.reason}`,
      timestamp: new Date().toISOString(),
      modelUsed: 'control_gate',
      externalModelStatus: externalStatusLabel,
      attachments: [],
      redactedSecretsCount: 0,
    };
    hub.chatHistory.push(blockedReply);
    if (hub.chatHistory.length > 120) hub.chatHistory = hub.chatHistory.slice(-120);
    saveIntelligenceHubState(hub);
    return { ok: true, userMessage: userMsg, assistantMessage: blockedReply, chatHistory: hub.chatHistory };
  }

  const qLower = sanitizedUser.text.toLowerCase();
  const attachments: AiMasterChatAttachment[] = [];
  let actionDispatched: string | null = null;
  let requiresOwnerApproval = false;
  let draftReply = '';

  const activitySnapshot = buildCompleteAiActivityReport(db, 15);
  const reports = activitySnapshot.activityReports;
  const researchReports = listResearchReports();

  // Intent 1: Trigger Research AI directly from Owner Chat
  const researchMatch = sanitizedUser.text.match(/^(?:research|search|investigate\s+topic|run\s+research)\s*[:\-]?\s+(.{3,})$/i);
  if (researchMatch) {
    const topic = researchMatch[1].trim();
    const rshReport = await runRealResearchTask(db, {
      topic,
      actor: input.actorEmail,
      isOwnerActor: true,
      executionKind: 'manual_readonly',
    });
    actionDispatched = `dispatched_research:${rshReport.id}`;
    attachments.push({
      type: 'research_report',
      id: rshReport.id,
      title: rshReport.topic,
      subtitle: `${rshReport.status} · ${rshReport.confidenceScorePct}% · ${rshReport.sources.length} source(s)`,
      status: rshReport.status,
    });
    if (rshReport.status === 'Completed' || rshReport.status === 'Partial') {
      draftReply =
        `Research AI completed "${rshReport.topic}" (${rshReport.status} · ${rshReport.confidenceScorePct}% confidence across ${rshReport.sources.length} source(s)).\n` +
        `• Analysis: ${rshReport.automaticAnalysis || 'See attached Research Report.'}\n` +
        `• Top Discovery: ${rshReport.importantDiscoveries?.[0] || rshReport.findings[0]?.claim || 'Not Available'}\n` +
        `• Recommended Action: ${rshReport.recommendedSolutions?.[0]?.title || rshReport.recommendations[0] || 'Review full report'}\n` +
        `• Master Relay ID: ${rshReport.relayMessageId || 'Not Available'}`;
    } else {
      draftReply =
        `Research AI attempted "${rshReport.topic}" and reported honestly: ${rshReport.status} — ${rshReport.errorMessage || 'Zero accessible public sources returned.'}`;
    }
  } else if (
    qLower.startsWith('investigate problem') ||
    qLower.startsWith('solve problem') ||
    qLower.includes('scan problems')
  ) {
    // Intent 2: Trigger Automatic Problem Scan & Investigation
    const scanOut = await scanAndEnqueueDetectedProblems(db, {
      actor: input.actorEmail,
      isOwnerActor: true,
      autoInvestigate: true,
    });
    if (scanOut.tickets.length === 0 && qLower.startsWith('investigate problem')) {
      const detail = sanitizedUser.text.replace(/^investigate\s+problem\s*[:\-]?\s*/i, '').trim();
      const customProb = await triggerProblemInvestigation(db, {
        title: detail || 'Owner Requested System Diagnostic',
        description: detail || 'Triggered from Master AI Owner Chat console.',
        severity: 'high',
        sourceCategory: 'manual_trigger',
        detectedByAi: 'owner',
        affectedModules: ['security', 'system_monitoring'],
        actor: input.actorEmail,
        isOwnerActor: true,
        runImmediately: true,
      });
      actionDispatched = `dispatched_problem:${customProb.ticket.id}`;
      requiresOwnerApproval = true;
      attachments.push({
        type: 'problem_ticket',
        id: customProb.ticket.id,
        title: customProb.ticket.title,
        subtitle: `${customProb.ticket.solutions.length} solution(s) · ${customProb.ticket.status}`,
        status: customProb.ticket.status,
      });
      draftReply =
        `Dispatched Problem "${customProb.ticket.title}" via Master -> Research Internal Queue.\n` +
        `• Status: ${customProb.ticket.status}\n` +
        `• Root Cause: ${customProb.ticket.rootCauseAnalysis || 'See Problem Center'}\n` +
        `• Solutions Prepared: ${customProb.ticket.solutions.length} (Waiting for Owner Approval before any change).`;
    } else {
      actionDispatched = 'scanned_problems';
      for (const t of scanOut.tickets.slice(0, 3)) {
        attachments.push({
          type: 'problem_ticket',
          id: t.id,
          title: t.title,
          subtitle: `${t.severity.toUpperCase()} · ${t.solutions.length} solution(s)`,
          status: t.status,
        });
      }
      requiresOwnerApproval = scanOut.tickets.some((t) => t.status === 'Waiting for Approval');
      draftReply =
        scanOut.tickets.length > 0
          ? `Problem Scanner inspected DB/Security events: enqueued ${scanOut.enqueuedCount} new, ${scanOut.processedCount} solutions relayed and Waiting for Approval.\n` +
            scanOut.tickets
              .slice(0, 3)
              .map((t) => `• [${t.severity.toUpperCase()}] ${t.title} -> ${t.status} (${t.solutions.length} solution options)`)
              .join('\n')
          : 'Problem Scanner checked unresolved runtime errors & security incidents: 0 open problems currently queued.';
    }
  } else if (
    qLower.includes('tournament') ||
    qLower.includes('payment') ||
    qLower.includes('wallet') ||
    qLower.includes('registration') ||
    qLower.includes('database') ||
    qLower.includes('platform')
  ) {
    // Intent 3: Live Platform Operations Grounding (Tournaments, Registrations, Ledger)
    const activeTours = (db.tournaments || []).filter((t) => t.status === 'Upcoming' || t.status === 'Live');
    const pendingPay = (db.payments || []).filter((p) => p.status === 'Pending');
    const confirmedRegs = (db.registrations || []).filter((r) => r.status === 'Confirmed');
    const lockedCount = control.configHistory.filter((c) => c.isOwnerApprovedLocked).length;
    draftReply =
      `BOOYAH ARENA Live Database Summary:\n` +
      `• Tournaments: ${(db.tournaments || []).length} total (${activeTours.length} active Upcoming/Live)\n` +
      `• Registrations: ${(db.registrations || []).length} total (${confirmedRegs.length} Confirmed)\n` +
      `• Payments Pending Review: ${pendingPay.length} (${(db.refund_requests || []).filter((r) => r.status === 'Pending').length} pending refunds)\n` +
      `• Users Registered: ${(db.users || []).length} · Locked Config Versions: ${lockedCount}`;
  } else if (
    qLower.includes('10 min') ||
    qLower.includes('15 min') ||
    qLower.includes('activity') ||
    qLower.includes('kya kiya') ||
    qLower.includes('kya kar rahi') ||
    qLower.includes('status') ||
    qLower.includes('recent')
  ) {
    // Intent 4: Last 10-15 Min Activity & Specific AI Status
    const matchedDept = reports.find(
      (r) =>
        r.aiId !== 'master_ai' &&
        (qLower.includes(r.aiId.replace('_', ' ')) || qLower.includes(r.aiId) || qLower.includes(r.aiName.toLowerCase()))
    );
    if (matchedDept) {
      attachments.push({
        type: 'department_report',
        id: matchedDept.aiId,
        title: matchedDept.aiName,
        subtitle: `${matchedDept.liveStatus} · Last Active: ${matchedDept.lastActiveTime || 'Not Available'}`,
        status: matchedDept.liveStatus,
      });
      draftReply =
        `${matchedDept.aiName} (${matchedDept.department}) Report:\n` +
        `• Live Status: ${matchedDept.liveStatus} (Enabled: ${matchedDept.enabled ? 'ON' : 'OFF'})\n` +
        `• Boot ON Time: ${matchedDept.bootOnTime || 'Not Available'}\n` +
        `• Last Active: ${matchedDept.lastActiveTime || 'Not Available'}\n` +
        `• Last 15 Minutes: ${matchedDept.recentWindow.tasksTotal} tasks (${matchedDept.recentWindow.completedTasks} done, ${matchedDept.recentWindow.failedTasks} failed), ${matchedDept.recentWindow.collectedDataCount} data collected\n` +
        `• Full History: ${matchedDept.historical.tasksTotal} tasks, ${matchedDept.historical.codeChangesCount} code/config changes, ${matchedDept.historical.memoryRecordsSaved} memory records, ${matchedDept.historical.reportsToMasterAiCount} reports to Master AI\n` +
        `• Recent Tasks: ${matchedDept.historical.taskSummaries.slice(0, 3).join(' | ') || 'Not Available'}`;
    } else {
      const active15m = reports.filter((r) => r.recentWindow.tasksTotal > 0 || r.recentWindow.collectedDataCount > 0);
      attachments.push({
        type: 'activity_window',
        id: 'window_15m',
        title: 'Last 15 Minutes Activity Summary',
        subtitle: `${active15m.length}/${reports.length} AI minds active in last 15m`,
        status: 'Verified',
      });
      draftReply =
        `Live AI Ecosystem Activity Report (Master AI + ${ALL_DEPARTMENT_IDS.length} Departments):\n` +
        `• Active in Last 10–15 Minutes: ${active15m.length} AI unit(s): ${active15m.map((r) => `${r.aiName} (${r.recentWindow.tasksTotal} tasks)`).join(', ') || 'None (Idle — Not Available)'}\n` +
        `• Global Autonomous Switch: ${control.globalAutonomousAi ? 'ON' : 'OFF (Protected Mode)'} · Departments ON: ${reports.filter((r) => r.enabled).length}/${reports.length}\n` +
        `• Open Problems Awaiting Owner Approval: ${hub.problemTickets.filter((p) => p.status === 'Waiting for Approval').length}\n` +
        `• Locked Immutable Configurations: ${control.configHistory.filter((c) => c.isOwnerApprovedLocked).length}`;
    }
  } else if (
    qLower.includes('problem') ||
    qLower.includes('solution') ||
    qLower.includes('approval') ||
    qLower.includes('fix') ||
    qLower.includes('bug')
  ) {
    // Intent 5: Problem Center & Pending Owner Approvals
    const pendingProblems = hub.problemTickets.filter((p) => p.status === 'Waiting for Approval');
    const unresolvedErrors = (db.ai_error_events || []).filter((e) => !e.resolved);
    const pendingRepairs = (db.ai_repair_proposals || []).filter((r) => r.approvalStatus.includes('Awaiting'));
    requiresOwnerApproval = pendingProblems.length > 0 || pendingRepairs.length > 0;
    for (const p of hub.problemTickets.slice(0, 3)) {
      attachments.push({
        type: 'problem_ticket',
        id: p.id,
        title: p.title,
        subtitle: `${p.severity} · ${p.solutions.length} solution(s)`,
        status: p.status,
      });
    }
    draftReply =
      `BOOYAH ARENA Problem & Solution Center Summary:\n` +
      `• Queued / Investigated Problems: ${hub.problemTickets.length} (${pendingProblems.length} Waiting for Owner Approval)\n` +
      `• Unresolved Runtime Errors: ${unresolvedErrors.length} · Pending Repair Proposals: ${pendingRepairs.length}\n` +
      (pendingProblems[0]
        ? `• Latest Solution Ready: "${pendingProblems[0].title}" -> Recommended: "${pendingProblems[0].solutions[0]?.title || 'Review options'}"\n`
        : '') +
      `• Safety Rule: No code, Firestore rules, or OWNER_APPROVED_LOCKED configurations can be altered without explicit Project Owner approval.`;
  } else if (qLower.includes('research') || qLower.includes('memory') || qLower.includes('knowledge')) {
    const kc = buildKnowledgeCenterSnapshot();
    if (researchReports[0]) {
      attachments.push({
        type: 'research_report',
        id: researchReports[0].id,
        title: researchReports[0].topic,
        subtitle: `${researchReports[0].status} · ${researchReports[0].confidenceScorePct}%`,
        status: researchReports[0].status,
      });
    }
    draftReply =
      `Research & Shared Knowledge Center Brief:\n` +
      `• Research Reports Stored: ${researchReports.length} (${researchReports.filter((r) => r.status === 'Completed').length} Completed, ${researchReports.filter((r) => r.status === 'Failed').length} Failed)\n` +
      `• Shared Knowledge Records: ${kc.sharedKnowledge.length} · Owner Instructions: ${kc.ownerInstructions.length}\n` +
      `• Duplicate Key Groups Flagged: ${kc.duplicateGroups.length}\n` +
      `• Tip: Send "research <your topic>" right here in Chat to run a live Research AI investigation immediately.`;
  } else {
    // Default Grounded Coordinator Summary
    const pendingAppr = hub.problemTickets.filter((p) => p.status === 'Waiting for Approval').length;
    requiresOwnerApproval = pendingAppr > 0;
    draftReply =
      `Master AI Coordinator Briefing (External AI Engine: ${externalStatusLabel}):\n` +
      `• Live Status: ${reports.filter((r) => r.enabled).length}/${reports.length} AI minds enabled · Global Autonomous Switch: ${control.globalAutonomousAi ? 'ON' : 'OFF'}\n` +
      `• Platform Metrics: ${(db.tournaments || []).length} tournaments, ${(db.registrations || []).length} registrations, ${(db.payments || []).length} payment records\n` +
      `• Problem Center: ${hub.problemTickets.length} problem ticket(s) (${pendingAppr} Waiting for Approval)\n` +
      `• Commands you can run directly in Chat: "research <topic>", "scan problems", "last 15 min activity", or ask about any department (e.g., "security ai status").`;
  }

  let modelUsed = 'local-deterministic-coordinator';
  let finalReply = draftReply;

  if (externalConnected) {
    const ext = await invokeConfiguredExternalModel({
      systemPrompt:
        'You are BOOYAH ARENA Master AI speaking directly to the verified Project Owner. Reply clearly using ONLY the verified live facts supplied below. Never fabricate metrics or URLs.',
      userPrompt: `Owner Question: ${sanitizedUser.text}\nVerified Live State:\n${draftReply}`,
      maxTokens: 320,
    });
    if (ext.ok) {
      finalReply = ext.text;
      modelUsed = ext.modelLabel;
    } else {
      modelUsed = 'local-deterministic-coordinator (external_fallback)';
    }
  }

  const redactedOut = redactTextStrictly(finalReply);
  const assistantMsg: AiMasterChatMessage = {
    id: generateId('chat'),
    role: 'master_ai',
    actor: 'master_ai',
    message: redactedOut.text,
    timestamp: new Date().toISOString(),
    modelUsed,
    externalModelStatus: externalStatusLabel,
    attachments,
    actionDispatched,
    requiresOwnerApproval,
    redactedSecretsCount: redactedOut.redactedCount + sanitizedUser.redactedCount,
  };

  hub.chatHistory.push(assistantMsg);
  if (hub.chatHistory.length > 120) {
    hub.chatHistory = hub.chatHistory.slice(-120);
  }
  saveIntelligenceHubState(hub);

  recordAiDataCollection({
    aiId: 'master_ai',
    source: 'owner_chat',
    sourceType: 'user_input',
    summary: `Owner Chat handled "${sanitizedUser.text.slice(0, 75)}" (${modelUsed})`,
  });

  writeDepartmentMemoryLayer('analysis', {
    layer: 'episodic',
    key: `owner_chat_${assistantMsg.id}`,
    summary: `Owner Chat: "${sanitizedUser.text.slice(0, 80)}" -> responded (${modelUsed})`,
    data: { attachmentsCount: attachments.length, actionDispatched },
    accuracyTag: 'verified',
    sourceRef: `master_chat:${assistantMsg.id}`,
    writtenBy: 'master_ai',
    allowWhenDisabled: true,
  });

  return {
    ok: true,
    userMessage: userMsg,
    assistantMessage: assistantMsg,
    chatHistory: hub.chatHistory,
  };
}

// -------------------- FULL INTELLIGENCE OVERVIEW BUILDER --------------------

export function getIntelligenceHubOverview(
  db: BooyahDatabase,
  windowMinutes = 15
): AiIntelligenceHubOverview {
  const safeWindow = windowMinutes === 10 ? 10 : 15;
  const cutoffIso = new Date(Date.now() - safeWindow * 60_000).toISOString();
  const hub = loadIntelligenceHubState();
  const infra = getAiInfrastructureState();
  const activityData = buildCompleteAiActivityReport(db, safeWindow);
  const codeChangeHistory = buildAiCodeChangeHistory(db);
  const knowledgeCenter = buildKnowledgeCenterSnapshot();

  const externalConnected =
    infra.modelEngine.activeEngine === 'external-adapter' && infra.modelEngine.connectionVerified;

  const searchKeyPresent = Boolean(
    process.env.BOOYAH_SEARCH_API_KEY?.trim() || process.env.SERPER_API_KEY?.trim()
  );

  return {
    generatedAt: new Date().toISOString(),
    serverBootTime: hub.serverBootTime,
    windowMinutes: safeWindow,
    cutoffTimestamp: cutoffIso,
    externalAiStatus: externalConnected ? 'Connected' : 'Not Connected',
    searchApiStatus: searchKeyPresent ? 'Configured' : 'Not Connected (Public Search Fallback)',
    activityReports: activityData.activityReports,
    collectedDataRecords: activityData.collectedDataRecords,
    codeChangeHistory,
    problemTickets: hub.problemTickets,
    internalResearchQueue: hub.problemTickets.filter(
      (p) => p.status === 'Queued' || p.status === 'Researching' || p.status === 'Waiting for Approval' || p.status === 'Solution Relayed'
    ),
    knowledgeCenter,
    performanceAnalytics: activityData.performanceAnalytics,
    chatHistory: hub.chatHistory,
  };
}
