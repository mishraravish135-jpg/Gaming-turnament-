import type {
  AiAutomationMetaItem,
  AiConfigSnapshot,
  AiControlAuditEntry,
  AiDashboardSnapshot,
  AiDepartmentId,
  AiDepartmentMemoryEntry,
  AiDepartmentMemorySummary,
  AiDepartmentState,
  AiMemoryLayerName,
  AiMemoryLayerSnapshot,
  AiResearchReport,
  AiSelfImprovementCycle,
  AiTopicKnowledgeEntry,
} from './aiTypes';

const RECOVERY_KEYS = new Set<string>([
  'autoRecovery',
  'autoBackupRestore',
  'autoConfigRestore',
  'autoDbSync',
  'aiTriggeredRestart',
]);

function inferRisk(
  key: string,
  rawRisk: unknown,
  rawRiskLevel: unknown
): 'low' | 'medium' | 'high' | 'critical' {
  if (rawRisk === 'low' || rawRisk === 'medium' || rawRisk === 'high' || rawRisk === 'critical') {
    return rawRisk;
  }
  if (rawRiskLevel === 'restricted') return 'critical';
  if (rawRiskLevel === 'high') return 'high';
  if (rawRiskLevel === 'normal') {
    return key === 'autoTournamentRefresh' ? 'medium' : 'low';
  }
  if (RECOVERY_KEYS.has(key) && key !== 'autoDbSync') return 'critical';
  if (key === 'autoDbSync' || key === 'autoRepair' || key === 'autoTournamentGen') return 'high';
  return 'low';
}

function inferCategory(key: string, rawCategory: unknown): 'recovery' | 'operations' {
  if (rawCategory === 'recovery' || rawCategory === 'operations') {
    return rawCategory;
  }
  return RECOVERY_KEYS.has(key) ? 'recovery' : 'operations';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeMetaRecord(
  obj: Record<string, unknown>,
  fallbackKey?: string
): AiAutomationMetaItem | null {
  const keyRaw = typeof obj.key === 'string' && obj.key.trim() ? obj.key.trim() : fallbackKey || '';
  if (!keyRaw) return null;

  const labelRaw = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : keyRaw;
  const descriptionRaw = typeof obj.description === 'string' ? obj.description : '';
  const riskLevel =
    obj.riskLevel === 'normal' || obj.riskLevel === 'high' || obj.riskLevel === 'restricted'
      ? obj.riskLevel
      : undefined;

  return {
    key: keyRaw,
    label: labelRaw,
    description: descriptionRaw,
    risk: inferRisk(keyRaw, obj.risk, riskLevel),
    category: inferCategory(keyRaw, obj.category),
    ...(riskLevel ? { riskLevel } : {}),
  };
}

/**
 * Safely normalizes `automationMeta` at any data boundary (API response, local storage,
 * Firestore doc, legacy Record<key, meta>, JSON string, null/undefined, or partial entries)
 * into a guaranteed `AiAutomationMetaItem[]` without dropping valid data.
 */
export function normalizeAutomationMeta(raw: unknown): AiAutomationMetaItem[] {
  if (raw === null || raw === undefined) {
    return [];
  }

  let input: unknown = raw;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    try {
      input = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }

  if (Array.isArray(input)) {
    const result: AiAutomationMetaItem[] = [];
    for (const item of input) {
      if (!isPlainRecord(item)) continue;
      const normalized = normalizeMetaRecord(item);
      if (normalized) result.push(normalized);
    }
    return result;
  }

  if (isPlainRecord(input)) {
    // Handle single meta item accidentally unwrapped OR legacy key -> meta dictionary
    if (typeof input.key === 'string' && typeof input.label === 'string') {
      const single = normalizeMetaRecord(input);
      return single ? [single] : [];
    }

    const result: AiAutomationMetaItem[] = [];
    for (const [key, entry] of Object.entries(input)) {
      if (!isPlainRecord(entry)) continue;
      const normalized = normalizeMetaRecord(entry, key);
      if (normalized) result.push(normalized);
    }
    return result;
  }

  return [];
}

function safeArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  if (isPlainRecord(raw)) {
    return Object.values(raw) as T[];
  }
  return [];
}

function safeBooleanRecord(raw: unknown): Record<string, boolean> {
  if (!isPlainRecord(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k] = Boolean(v);
  }
  return out;
}

export function normalizeAiDashboardSnapshot(raw: unknown): AiDashboardSnapshot {
  const src = isPlainRecord(raw) ? raw : {};
  const ccRaw = isPlainRecord(src.controlCenter) ? src.controlCenter : {};
  const masterRaw = isPlainRecord(src.masterAi) ? src.masterAi : {};
  const infraRaw = isPlainRecord(src.infrastructure) ? src.infrastructure : {};
  const guardRaw = isPlainRecord(src.guardianMonitoring) ? src.guardianMonitoring : {};
  const apiRaw = isPlainRecord(src.apiStatus) ? src.apiStatus : {};
  const engineRaw = isPlainRecord(infraRaw.modelEngine) ? infraRaw.modelEngine : {};

  const departments = safeArray<AiDepartmentState>(ccRaw.departments).map((d) => ({
    ...d,
    capabilities: safeArray<string>((d as unknown as Record<string, unknown>).capabilities),
    dependencies: safeArray<AiDepartmentId>((d as unknown as Record<string, unknown>).dependencies),
    taskPlannerTemplate: safeArray<string>((d as unknown as Record<string, unknown>).taskPlannerTemplate),
    allowedTools: safeArray<string>((d as unknown as Record<string, unknown>).allowedTools),
    pendingTasks:
      typeof d.pendingTasks === 'number'
        ? d.pendingTasks
        : typeof d.pendingTaskCount === 'number'
          ? d.pendingTaskCount
          : 0,
    errorsCount:
      typeof d.errorsCount === 'number'
        ? d.errorsCount
        : typeof d.errorCount === 'number'
          ? d.errorCount
          : 0,
  }));

  const rawResearch = isPlainRecord(src.research) ? src.research : {};
  const researchReports = safeArray<AiResearchReport>(rawResearch.reports);
  const topicKnowledge = safeArray<AiTopicKnowledgeEntry>(rawResearch.topicKnowledge);

  const layerNames: AiMemoryLayerName[] = ['working', 'episodic', 'knowledge', 'procedural', 'feedback'];
  const departmentMemories: AiDepartmentMemorySummary[] = safeArray<AiDepartmentMemorySummary>(
    infraRaw.departmentMemories
  ).map((m) => {
    const rawEntries = safeArray<AiDepartmentMemoryEntry>(m.entries).map((e) => ({
      ...e,
      timestamp: e.timestamp || e.recordedAt || m.updatedAt || new Date().toISOString(),
    }));
    const rawLayers = isPlainRecord(m.layers) ? m.layers : null;
    let normalizedLayers: Record<AiMemoryLayerName, AiMemoryLayerSnapshot> | undefined;
    if (rawLayers) {
      normalizedLayers = {} as Record<AiMemoryLayerName, AiMemoryLayerSnapshot>;
      for (const layerName of layerNames) {
        const rawLayer = rawLayers[layerName];
        const lObj: Record<string, unknown> = isPlainRecord(rawLayer) ? rawLayer : {};
        normalizedLayers[layerName] = {
          layer: layerName,
          entryCount: typeof lObj.entryCount === 'number' ? lObj.entryCount : 0,
          maxEntries: typeof lObj.maxEntries === 'number' ? lObj.maxEntries : 60,
          sizeBytes: typeof lObj.sizeBytes === 'number' ? lObj.sizeBytes : 0,
          integrityHash: typeof lObj.integrityHash === 'string' ? lObj.integrityHash : '',
          updatedAt: typeof lObj.updatedAt === 'string' ? lObj.updatedAt : m.updatedAt || new Date().toISOString(),
          entries: safeArray<AiDepartmentMemoryEntry>(lObj.entries).map((e) => ({
            ...e,
            timestamp: e.timestamp || e.recordedAt || m.updatedAt || new Date().toISOString(),
          })),
        };
      }
    }
    return {
      ...m,
      entries: rawEntries,
      ...(normalizedLayers ? { layers: normalizedLayers } : {}),
    };
  });

  const configHistory = safeArray<AiConfigSnapshot>(ccRaw.configHistory).map((snap) => ({
    ...snap,
    actor: snap.actor || snap.createdBy || 'system',
    createdBy: snap.createdBy || snap.actor || 'system',
    reason: snap.reason || snap.summary || 'Configuration update',
    summary: snap.summary || snap.reason || 'Configuration update',
    automations: safeBooleanRecord(snap.automations),
    isOwnerApprovedLocked: Boolean(snap.isOwnerApprovedLocked),
    approvedBy: snap.approvedBy || null,
    approvedAt: snap.approvedAt || null,
    configHash: snap.configHash || '',
    rejectedModificationsCount: typeof snap.rejectedModificationsCount === 'number' ? snap.rejectedModificationsCount : 0,
    isManualHumanEdit: Boolean(snap.isManualHumanEdit),
  }));

  const auditLogs = safeArray<AiControlAuditEntry>(ccRaw.auditLogs).map((entry) => ({
    ...entry,
    moduleId: entry.moduleId || entry.module || 'control_center',
    module: entry.module || entry.moduleId || 'control_center',
    reason: entry.reason || entry.failureReason || entry.executionResult || entry.action || '',
  }));

  return {
    generatedAt: typeof src.generatedAt === 'string' ? src.generatedAt : new Date().toISOString(),
    apiStatus: {
      configured: Boolean(apiRaw.configured ?? true),
      model: typeof apiRaw.model === 'string' ? apiRaw.model : 'local-deterministic',
      statusText:
        typeof apiRaw.statusText === 'string'
          ? apiRaw.statusText
          : 'Global AI PAUSED (OFF) · Core Platform Protected',
    },
    controlCenter: {
      version: typeof ccRaw.version === 'number' ? ccRaw.version : 1,
      updatedAt: typeof ccRaw.updatedAt === 'string' ? ccRaw.updatedAt : new Date().toISOString(),
      updatedBy: typeof ccRaw.updatedBy === 'string' ? ccRaw.updatedBy : 'system',
      globalAutonomousAi: Boolean(ccRaw.globalAutonomousAi),
      automations: safeBooleanRecord(ccRaw.automations),
      automationMeta: normalizeAutomationMeta(ccRaw.automationMeta),
      departments,
      configHistory,
      auditLogs,
    },
    masterAi: {
      missions: safeArray(masterRaw.missions),
      relayMessages: safeArray(masterRaw.relayMessages),
    },
    research: {
      reports: researchReports,
      topicKnowledge,
      totalReports:
        typeof rawResearch.totalReports === 'number' ? rawResearch.totalReports : researchReports.length,
      failedReports:
        typeof rawResearch.failedReports === 'number'
          ? rawResearch.failedReports
          : researchReports.filter((r) => r.status === 'Failed').length,
      searchApiConfigured: Boolean(rawResearch.searchApiConfigured),
    },
    selfImprovementCycles: safeArray<AiSelfImprovementCycle>(src.selfImprovementCycles),
    infrastructure: {
      taskQueue: safeArray(infraRaw.taskQueue),
      schedulerRunning: Boolean(infraRaw.schedulerRunning),
      schedulerIntervalSeconds:
        typeof infraRaw.schedulerIntervalSeconds === 'number' ? infraRaw.schedulerIntervalSeconds : 300,
      lastSchedulerTickAt:
        typeof infraRaw.lastSchedulerTickAt === 'string' ? infraRaw.lastSchedulerTickAt : null,
      lastSchedulerOutcome:
        typeof infraRaw.lastSchedulerOutcome === 'string' ? infraRaw.lastSchedulerOutcome : null,
      modelEngine: {
        activeEngine: engineRaw.activeEngine === 'external-adapter' ? 'external-adapter' : 'local-deterministic',
        externalProviderName:
          typeof engineRaw.externalProviderName === 'string' ? engineRaw.externalProviderName : '',
        externalEndpointUrl:
          typeof engineRaw.externalEndpointUrl === 'string' ? engineRaw.externalEndpointUrl : '',
        externalModelName:
          typeof engineRaw.externalModelName === 'string' ? engineRaw.externalModelName : '',
        externalConfigured: Boolean(engineRaw.externalConfigured),
        hasCredentials: Boolean(engineRaw.hasCredentials),
        apiKeyPreview: typeof engineRaw.apiKeyPreview === 'string' ? engineRaw.apiKeyPreview : '',
        connectionVerified: Boolean(engineRaw.connectionVerified),
        externalStatus:
          (engineRaw.externalStatus as AiDashboardSnapshot['infrastructure']['modelEngine']['externalStatus']) ||
          'Unconfigured',
        lastTestedAt: typeof engineRaw.lastTestedAt === 'string' ? engineRaw.lastTestedAt : null,
        lastTestResult: typeof engineRaw.lastTestResult === 'string' ? engineRaw.lastTestResult : null,
        rateLimitPerMinute: typeof engineRaw.rateLimitPerMinute === 'number' ? engineRaw.rateLimitPerMinute : 20,
        callsLastMinute: typeof engineRaw.callsLastMinute === 'number' ? engineRaw.callsLastMinute : 0,
        totalCalls: typeof engineRaw.totalCalls === 'number' ? engineRaw.totalCalls : 0,
        totalTokensEstimated:
          typeof engineRaw.totalTokensEstimated === 'number' ? engineRaw.totalTokensEstimated : 0,
        estimatedCostUsd: typeof engineRaw.estimatedCostUsd === 'number' ? engineRaw.estimatedCostUsd : 0,
        totalFailures: typeof engineRaw.totalFailures === 'number' ? engineRaw.totalFailures : 0,
        lastCallAt: typeof engineRaw.lastCallAt === 'string' ? engineRaw.lastCallAt : null,
        lastError: typeof engineRaw.lastError === 'string' ? engineRaw.lastError : null,
      },
      departmentMemories,
      memoryBackups: safeArray(infraRaw.memoryBackups),
    },
    guardianMonitoring: {
      guardianActive: Boolean(guardRaw.guardianActive),
      modulesOperational: typeof guardRaw.modulesOperational === 'number' ? guardRaw.modulesOperational : 0,
      totalModules: typeof guardRaw.totalModules === 'number' ? guardRaw.totalModules : departments.length,
      recentApiErrors: typeof guardRaw.recentApiErrors === 'number' ? guardRaw.recentApiErrors : 0,
      unresolvedRuntimeErrors:
        typeof guardRaw.unresolvedRuntimeErrors === 'number' ? guardRaw.unresolvedRuntimeErrors : 0,
      pendingProposalsCount:
        typeof guardRaw.pendingProposalsCount === 'number' ? guardRaw.pendingProposalsCount : 0,
      failedRepairAttempts:
        typeof guardRaw.failedRepairAttempts === 'number' ? guardRaw.failedRepairAttempts : 0,
      unacknowledgedAlerts:
        typeof guardRaw.unacknowledgedAlerts === 'number' ? guardRaw.unacknowledgedAlerts : 0,
    },
    lastDetectedError: (src.lastDetectedError as AiDashboardSnapshot['lastDetectedError']) ?? null,
    modules: safeArray(src.modules),
    capturedErrors: safeArray(src.capturedErrors),
    repairProposals: safeArray(src.repairProposals),
    alerts: safeArray(src.alerts),
    logs: safeArray(src.logs),
    guardianSecurityBriefing: isPlainRecord(src.guardianSecurityBriefing)
      ? (src.guardianSecurityBriefing as unknown as AiDashboardSnapshot['guardianSecurityBriefing'])
      : undefined,
  };
}
