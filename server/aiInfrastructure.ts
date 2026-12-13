import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { generateId } from './db.ts';
import { sanitizeLogText } from './aiTelemetry.ts';
import {
  ALL_DEPARTMENT_IDS,
  computeDepartmentStatus,
  evaluateAiExecutionGate,
  getAiControlState,
  normalizeDepartmentId,
  registerControlDisableHook,
  saveAiControlState,
} from './aiControl.ts';
import type {
  AiAutomationKey,
  AiDepartmentId,
  AiDepartmentMemory,
  AiInfrastructureState,
  AiMasterMission,
  AiMemoryBackupManifest,
  AiMemoryEntry,
  AiMemoryLayerName,
  AiMemoryLayerSnapshot,
  AiModelEngineState,
  AiPermissionLevel,
  AiRelayMessage,
  AiTaskPriority,
  AiTaskQueueItem,
} from './types.ts';

const INFRA_FILE_PATH = path.resolve(process.cwd(), 'data', 'ai_infrastructure_state.json');
const MEMORY_DIR_PATH = path.resolve(process.cwd(), 'data', 'ai_memory');
const AI_BACKUPS_DIR_PATH = path.resolve(process.cwd(), 'data', 'ai_backups');

const PRIORITY_RANK: Record<AiTaskPriority, number> = {
  critical: 0,
  high: 1,
  normal: 2,
  low: 3,
};

export const ALL_MEMORY_LAYERS: AiMemoryLayerName[] = [
  'working',
  'episodic',
  'knowledge',
  'procedural',
  'feedback',
];

const LAYER_MAX_ENTRIES: Record<AiMemoryLayerName, number> = {
  working: 25,
  episodic: 60,
  knowledge: 80,
  procedural: 45,
  feedback: 50,
};

function computeSha256(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function createEmptyLayerSnapshot(layer: AiMemoryLayerName, nowIso: string): AiMemoryLayerSnapshot {
  const entries: AiMemoryEntry[] = [];
  const raw = JSON.stringify(entries);
  return {
    layer,
    entryCount: 0,
    maxEntries: LAYER_MAX_ENTRIES[layer],
    sizeBytes: Buffer.byteLength(raw, 'utf8'),
    integrityHash: computeSha256(raw),
    updatedAt: nowIso,
    entries,
  };
}

function rebuildCombinedMemoryMeta(mem: AiDepartmentMemory): AiDepartmentMemory {
  const nowIso = new Date().toISOString();
  const layers = mem.layers || {
    working: createEmptyLayerSnapshot('working', nowIso),
    episodic: createEmptyLayerSnapshot('episodic', nowIso),
    knowledge: createEmptyLayerSnapshot('knowledge', nowIso),
    procedural: createEmptyLayerSnapshot('procedural', nowIso),
    feedback: createEmptyLayerSnapshot('feedback', nowIso),
  };

  const combined: AiMemoryEntry[] = [];
  for (const layerName of ALL_MEMORY_LAYERS) {
    const snap = layers[layerName] || createEmptyLayerSnapshot(layerName, nowIso);
    const trimmed = snap.entries.slice(0, LAYER_MAX_ENTRIES[layerName]).map((e) => ({
      ...e,
      layer: layerName,
      version: typeof e.version === 'number' ? e.version : 1,
    }));
    const rawLayer = JSON.stringify(trimmed);
    layers[layerName] = {
      layer: layerName,
      entryCount: trimmed.length,
      maxEntries: LAYER_MAX_ENTRIES[layerName],
      sizeBytes: Buffer.byteLength(rawLayer, 'utf8'),
      integrityHash: computeSha256(rawLayer),
      updatedAt: snap.updatedAt || nowIso,
      entries: trimmed,
    };
    combined.push(...trimmed);
  }

  combined.sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
  const combinedSlice = combined.slice(0, 120);
  const rawCombined = JSON.stringify(combinedSlice);

  return {
    departmentId: mem.departmentId,
    schemaVersion: 2,
    updatedAt: nowIso,
    entryCount: combinedSlice.length,
    sizeBytes: Buffer.byteLength(rawCombined, 'utf8'),
    integrityHash: computeSha256(rawCombined),
    entries: combinedSlice,
    layers,
  };
}

function createEmptyMemory(departmentId: AiDepartmentId): AiDepartmentMemory {
  const nowIso = new Date().toISOString();
  return rebuildCombinedMemoryMeta({
    departmentId,
    schemaVersion: 2,
    updatedAt: nowIso,
    entryCount: 0,
    sizeBytes: 2,
    integrityHash: computeSha256('[]'),
    entries: [],
    layers: {
      working: createEmptyLayerSnapshot('working', nowIso),
      episodic: createEmptyLayerSnapshot('episodic', nowIso),
      knowledge: createEmptyLayerSnapshot('knowledge', nowIso),
      procedural: createEmptyLayerSnapshot('procedural', nowIso),
      feedback: createEmptyLayerSnapshot('feedback', nowIso),
    },
  });
}

const MODEL_SECRET_FILE_PATH = path.resolve(process.cwd(), 'data', 'ai_model_secret.json');

function loadExternalModelApiKey(): string {
  const envKey = typeof process.env.BOOYAH_AI_MODEL_API_KEY === 'string' ? process.env.BOOYAH_AI_MODEL_API_KEY.trim() : '';
  if (envKey) return envKey;
  try {
    if (fs.existsSync(MODEL_SECRET_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MODEL_SECRET_FILE_PATH, 'utf8')) as { apiKey?: string };
      return typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
    }
  } catch {
    // ignore malformed secret store
  }
  return '';
}

function saveExternalModelApiKey(rawKey: string): void {
  const dir = path.dirname(MODEL_SECRET_FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${MODEL_SECRET_FILE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify({ apiKey: rawKey.trim(), updatedAt: new Date().toISOString() }, null, 2), 'utf8');
  fs.renameSync(tmpPath, MODEL_SECRET_FILE_PATH);
}

function clearExternalModelApiKey(): void {
  try {
    if (fs.existsSync(MODEL_SECRET_FILE_PATH)) {
      fs.unlinkSync(MODEL_SECRET_FILE_PATH);
    }
  } catch {
    // ignore
  }
}

function maskApiKeyPreview(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return 'Configured (••••)';
  return `Configured (••••${trimmed.slice(-4)})`;
}

export function validateExternalModelEndpoint(rawUrl: string): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, error: 'External HTTPS endpoint URL is required.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid external endpoint URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'External AI endpoint must use https://.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded URL credentials are not permitted.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host)
  ) {
    return { ok: false, error: 'Private, loopback, or internal network endpoints are blocked for security.' };
  }
  return { ok: true, normalizedUrl: parsed.toString() };
}

function buildDefaultModelEngine(): AiModelEngineState {
  const key = loadExternalModelApiKey();
  return {
    activeEngine: 'local-deterministic',
    externalProviderName: '',
    externalEndpointUrl: '',
    externalModelName: '',
    externalConfigured: false,
    hasCredentials: Boolean(key),
    apiKeyPreview: maskApiKeyPreview(key),
    connectionVerified: false,
    externalStatus: 'Unconfigured',
    rateLimitPerMinute: 20,
    callsLastMinute: 0,
    totalCalls: 0,
    totalTokensEstimated: 0,
    estimatedCostUsd: 0,
    totalFailures: 0,
    lastCallAt: null,
    lastTestedAt: null,
    lastTestResult: null,
    lastError: null,
  };
}

function buildDefaultInfraState(): AiInfrastructureState {
  const memories = {} as Record<AiDepartmentId, AiDepartmentMemory>;
  for (const id of ALL_DEPARTMENT_IDS) {
    memories[id] = loadIsolatedDepartmentMemory(id);
  }
  return {
    taskQueue: [],
    schedulerRunning: false,
    schedulerIntervalSeconds: 60,
    lastSchedulerTickAt: null,
    lastSchedulerOutcome: null,
    departmentMemories: memories,
    relayMessages: [],
    missions: [],
    modelEngine: buildDefaultModelEngine(),
    memoryBackups: listAiMemoryBackups(),
  };
}

function loadIsolatedDepartmentMemory(deptId: AiDepartmentId): AiDepartmentMemory {
  try {
    if (!fs.existsSync(MEMORY_DIR_PATH)) fs.mkdirSync(MEMORY_DIR_PATH, { recursive: true });
    const filePath = path.join(MEMORY_DIR_PATH, `${deptId}.json`);
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as AiDepartmentMemory;
      if (parsed && parsed.departmentId === deptId) {
        if (parsed.layers && parsed.layers.episodic && parsed.layers.working) {
          return rebuildCombinedMemoryMeta(parsed);
        }
        // Seamless lossless migration of legacy flat memory into episodic layer
        const empty = createEmptyMemory(deptId);
        const legacyEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
        for (const entry of legacyEntries) {
          const targetLayer: AiMemoryLayerName =
            entry.layer && ALL_MEMORY_LAYERS.includes(entry.layer) ? entry.layer : 'episodic';
          empty.layers![targetLayer].entries.push({
            ...entry,
            layer: targetLayer,
            version: typeof entry.version === 'number' ? entry.version : 1,
            sourceRef: entry.sourceRef || 'legacy_migration',
          });
        }
        return rebuildCombinedMemoryMeta(empty);
      }
    }
  } catch {
    // fallback cleanly
  }
  return createEmptyMemory(deptId);
}

function saveIsolatedDepartmentMemory(memory: AiDepartmentMemory): AiDepartmentMemory {
  if (!fs.existsSync(MEMORY_DIR_PATH)) fs.mkdirSync(MEMORY_DIR_PATH, { recursive: true });
  const rebuilt = rebuildCombinedMemoryMeta(memory);
  const filePath = path.join(MEMORY_DIR_PATH, `${rebuilt.departmentId}.json`);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(rebuilt, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
  return rebuilt;
}

export function listAiMemoryBackups(): AiMemoryBackupManifest[] {
  try {
    if (!fs.existsSync(AI_BACKUPS_DIR_PATH)) return [];
    const files = fs
      .readdirSync(AI_BACKUPS_DIR_PATH)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse();
    const out: AiMemoryBackupManifest[] = [];
    for (const f of files.slice(0, 30)) {
      const fullPath = path.join(AI_BACKUPS_DIR_PATH, f);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const parsed = JSON.parse(raw) as { manifest?: AiMemoryBackupManifest };
      if (parsed?.manifest) {
        out.push(parsed.manifest);
      }
    }
    return out;
  } catch {
    return [];
  }
}

let cachedInfra: AiInfrastructureState | null = null;
let callTimestampsLastMinute: number[] = [];

export function getAiInfrastructureState(): AiInfrastructureState {
  if (cachedInfra) return cachedInfra;
  try {
    const dir = path.dirname(INFRA_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(INFRA_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(INFRA_FILE_PATH, 'utf8')) as Partial<AiInfrastructureState>;
      const memories = {} as Record<AiDepartmentId, AiDepartmentMemory>;
      for (const id of ALL_DEPARTMENT_IDS) {
        memories[id] = loadIsolatedDepartmentMemory(id);
      }
      cachedInfra = {
        taskQueue: Array.isArray(parsed.taskQueue) ? parsed.taskQueue.slice(0, 200) : [],
        schedulerRunning: Boolean(parsed.schedulerRunning),
        schedulerIntervalSeconds:
          typeof parsed.schedulerIntervalSeconds === 'number' && parsed.schedulerIntervalSeconds >= 15
            ? parsed.schedulerIntervalSeconds
            : 60,
        lastSchedulerTickAt: typeof parsed.lastSchedulerTickAt === 'string' ? parsed.lastSchedulerTickAt : null,
        lastSchedulerOutcome: typeof parsed.lastSchedulerOutcome === 'string' ? parsed.lastSchedulerOutcome : null,
        departmentMemories: memories,
        relayMessages: Array.isArray(parsed.relayMessages) ? parsed.relayMessages.slice(0, 300) : [],
        missions: Array.isArray(parsed.missions) ? parsed.missions.slice(0, 120) : [],
        modelEngine: (() => {
          const merged = {
            ...buildDefaultModelEngine(),
            ...(parsed.modelEngine && typeof parsed.modelEngine === 'object' ? parsed.modelEngine : {}),
          };
          const liveKey = loadExternalModelApiKey();
          merged.hasCredentials = Boolean(liveKey);
          merged.apiKeyPreview = maskApiKeyPreview(liveKey);
          if (!merged.externalConfigured || !merged.hasCredentials || !merged.connectionVerified) {
            merged.activeEngine = 'local-deterministic';
            if (merged.externalConfigured && !merged.hasCredentials) {
              merged.externalStatus = 'Credentials Required';
            } else if (!merged.externalConfigured) {
              merged.externalStatus = 'Unconfigured';
              merged.connectionVerified = false;
            }
          }
          return merged;
        })(),
        memoryBackups: listAiMemoryBackups(),
      };
      return cachedInfra;
    }
  } catch (err) {
    console.warn('[AiInfra] Failed loading ai_infrastructure_state.json, initializing fresh store:', err);
  }
  cachedInfra = buildDefaultInfraState();
  saveAiInfrastructureState(cachedInfra);
  return cachedInfra;
}

export function reloadAiInfrastructureFromDisk(): AiInfrastructureState {
  cachedInfra = null;
  return getAiInfrastructureState();
}

export function saveAiInfrastructureState(infra: AiInfrastructureState = getAiInfrastructureState()): void {
  cachedInfra = infra;
  const dir = path.dirname(INFRA_FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${INFRA_FILE_PATH}.tmp`;
  // Store lightweight summary references (memories are persisted in isolated files)
  const serializable: AiInfrastructureState = {
    ...infra,
    departmentMemories: infra.departmentMemories,
  };
  fs.writeFileSync(tmpPath, JSON.stringify(serializable, null, 2), 'utf8');
  fs.renameSync(tmpPath, INFRA_FILE_PATH);
}

// Register disable hook so turning off Global AI, a Department, or an Automation
// immediately pauses queued tasks and flags them requiresReauthorization = true!
registerControlDisableHook((scope, targetKey, actor) => {
  const infra = getAiInfrastructureState();
  let changed = false;
  for (const task of infra.taskQueue) {
    if (task.status !== 'queued' && task.status !== 'running' && task.status !== 'waiting_approval') {
      continue;
    }
    const matches =
      scope === 'global' ||
      (scope === 'department' && task.departmentId === targetKey) ||
      (scope === 'automation' && task.automationKey === targetKey);
    if (matches) {
      task.status = 'paused';
      task.requiresReauthorization = true;
      task.decisionReason = `Paused when ${scope} (${targetKey}) was disabled by ${actor}. Explicit Owner reauthorization required.`;
      changed = true;
    }
  }
  if (scope === 'global' || (scope === 'automation' && targetKey === 'scheduledAiExecution')) {
    if (infra.schedulerRunning) {
      infra.schedulerRunning = false;
      infra.lastSchedulerOutcome = `Scheduler halted automatically when ${scope} was disabled by ${actor}.`;
      changed = true;
    }
  }
  if (changed) {
    saveAiInfrastructureState(infra);
  }
});

// -------------------- 5-LAYER ISOLATED DEPARTMENT MEMORY --------------------

export function writeDepartmentMemoryLayer(
  deptId: AiDepartmentId,
  entry: {
    layer: AiMemoryLayerName;
    key: string;
    summary: string;
    data?: Record<string, unknown>;
    accuracyTag?: 'verified' | 'advisory' | 'anomaly';
    sourceRef?: string;
    confidence?: number;
    writtenBy?: string;
    allowWhenDisabled?: boolean;
  }
): AiDepartmentMemory {
  const infra = getAiInfrastructureState();
  const control = getAiControlState();
  const deptState = control.departments[deptId];
  const layer = ALL_MEMORY_LAYERS.includes(entry.layer) ? entry.layer : 'episodic';

  if (deptState && !deptState.enabled && !entry.allowWhenDisabled) {
    throw new Error(`Memory write denied: AI department "${deptId}" is currently DISABLED.`);
  }

  const mem = infra.departmentMemories[deptId]
    ? loadIsolatedDepartmentMemory(deptId)
    : createEmptyMemory(deptId);
  const nowIso = new Date().toISOString();
  const cleanKey = sanitizeLogText(entry.key, 80);
  const targetSnap = mem.layers![layer];
  const prevMatch = targetSnap.entries.find((e) => e.key === cleanKey);
  const nextVersion = prevMatch ? (prevMatch.version || 1) + 1 : 1;

  const item: AiMemoryEntry = {
    id: generateId('mem'),
    key: cleanKey,
    summary: sanitizeLogText(entry.summary, 320),
    data: entry.data || {},
    recordedAt: nowIso,
    accuracyTag: entry.accuracyTag || 'verified',
    layer,
    sourceRef: sanitizeLogText(entry.sourceRef || `${deptId}:${layer}`, 160),
    version: nextVersion,
    confidence:
      typeof entry.confidence === 'number'
        ? Math.max(0, Math.min(100, Math.round(entry.confidence)))
        : undefined,
    writtenBy: sanitizeLogText(entry.writtenBy || deptId, 120),
  };

  targetSnap.entries.unshift(item);
  if (targetSnap.entries.length > LAYER_MAX_ENTRIES[layer]) {
    targetSnap.entries = targetSnap.entries.slice(0, LAYER_MAX_ENTRIES[layer]);
  }
  targetSnap.updatedAt = nowIso;

  const saved = saveIsolatedDepartmentMemory(mem);
  infra.departmentMemories[deptId] = saved;
  saveAiInfrastructureState(infra);
  return saved;
}

export function queryDepartmentMemoryLayers(
  deptId: AiDepartmentId,
  options?: { layer?: AiMemoryLayerName; search?: string; limit?: number }
): {
  memory: AiDepartmentMemory;
  matchedEntries: AiMemoryEntry[];
} {
  const infra = getAiInfrastructureState();
  const mem = infra.departmentMemories[deptId] || loadIsolatedDepartmentMemory(deptId);
  const pool =
    options?.layer && mem.layers?.[options.layer]
      ? mem.layers[options.layer].entries
      : mem.entries;
  const q = options?.search?.trim().toLowerCase() || '';
  const filtered = q
    ? pool.filter(
        (e) =>
          e.key.toLowerCase().includes(q) ||
          e.summary.toLowerCase().includes(q) ||
          (e.sourceRef || '').toLowerCase().includes(q)
      )
    : pool;
  const limit = Math.max(1, Math.min(120, options?.limit || 50));
  return { memory: mem, matchedEntries: filtered.slice(0, limit) };
}

export function canAiReadDepartmentMemory(
  requesterAi: AiDepartmentId | 'master_ai',
  targetAi: AiDepartmentId,
  options?: { ownerOverride?: boolean }
): { allowed: boolean; reason: string } {
  const control = getAiControlState();
  const targetState = control.departments[targetAi];
  if (!targetState) {
    return { allowed: false, reason: `Unknown target AI department "${targetAi}".` };
  }
  if (options?.ownerOverride) {
    return { allowed: true, reason: 'Permitted by explicit verified Project Owner override.' };
  }
  if (requesterAi === targetAi) {
    return { allowed: true, reason: `Self-read permitted for department "${targetAi}".` };
  }
  if (requesterAi === 'master_ai' || requesterAi === 'guardian') {
    return { allowed: true, reason: `${requesterAi} has cross-department governance read oversight over "${targetAi}".` };
  }

  const reqState = control.departments[requesterAi];
  if (!reqState) {
    return { allowed: false, reason: `Unknown requester AI "${requesterAi}".` };
  }
  if (!reqState.enabled) {
    return { allowed: false, reason: `Denied: requester AI "${requesterAi}" is disabled.` };
  }

  // Strictly protect security & database private memory layers from unrelated operational AIs
  if (targetAi === 'security' || targetAi === 'database') {
    const trustedSecurityReaders: AiDepartmentId[] = ['security', 'database', 'guardian', 'testing', 'analysis'];
    if (!trustedSecurityReaders.includes(requesterAi)) {
      return {
        allowed: false,
        reason: `Denied: "${requesterAi}" lacks security clearance to read "${targetAi}" isolated memory.`,
      };
    }
  }

  if (reqState.dependencies.includes(targetAi) || targetAi === 'research' || requesterAi === 'learning') {
    return {
      allowed: true,
      reason: `Permitted via declared dependency/learning policy (${requesterAi} -> ${targetAi}).`,
    };
  }

  return {
    allowed: false,
    reason: `Denied: "${requesterAi}" does not declare read permission/dependency on "${targetAi}" memory.`,
  };
}

export function readCrossDepartmentMemoryWithPermission(input: {
  requesterAi: AiDepartmentId | 'master_ai';
  targetAi: AiDepartmentId;
  layer?: AiMemoryLayerName;
  search?: string;
  limit?: number;
  ownerOverride?: boolean;
}): {
  allowed: boolean;
  requesterAi: string;
  targetAi: string;
  reason: string;
  timestamp: string;
  entriesCount: number;
  entries: AiMemoryEntry[];
} {
  const timestamp = new Date().toISOString();
  const perm = canAiReadDepartmentMemory(input.requesterAi, input.targetAi, {
    ownerOverride: input.ownerOverride,
  });
  if (!perm.allowed) {
    return {
      allowed: false,
      requesterAi: input.requesterAi,
      targetAi: input.targetAi,
      reason: perm.reason,
      timestamp,
      entriesCount: 0,
      entries: [],
    };
  }
  const out = queryDepartmentMemoryLayers(input.targetAi, {
    layer: input.layer,
    search: input.search,
    limit: input.limit || 25,
  });
  return {
    allowed: true,
    requesterAi: input.requesterAi,
    targetAi: input.targetAi,
    reason: perm.reason,
    timestamp,
    entriesCount: out.matchedEntries.length,
    entries: out.matchedEntries,
  };
}

export function clearDepartmentMemoryLayer(
  deptId: AiDepartmentId,
  layer: AiMemoryLayerName
): AiDepartmentMemory {
  const infra = getAiInfrastructureState();
  const mem = infra.departmentMemories[deptId]
    ? loadIsolatedDepartmentMemory(deptId)
    : createEmptyMemory(deptId);
  const nowIso = new Date().toISOString();
  mem.layers![layer] = createEmptyLayerSnapshot(layer, nowIso);
  const saved = saveIsolatedDepartmentMemory(mem);
  infra.departmentMemories[deptId] = saved;
  saveAiInfrastructureState(infra);
  return saved;
}

export function recordDepartmentMemory(
  deptId: AiDepartmentId,
  entry: {
    key: string;
    summary: string;
    data?: Record<string, unknown>;
    accuracyTag?: 'verified' | 'advisory' | 'anomaly';
    layer?: AiMemoryLayerName;
    sourceRef?: string;
    confidence?: number;
    writtenBy?: string;
  }
): AiDepartmentMemory {
  return writeDepartmentMemoryLayer(deptId, {
    layer: entry.layer || 'episodic',
    key: entry.key,
    summary: entry.summary,
    data: entry.data,
    accuracyTag: entry.accuracyTag,
    sourceRef: entry.sourceRef,
    confidence: entry.confidence,
    writtenBy: entry.writtenBy,
    allowWhenDisabled: true,
  });
}

export function clearDepartmentMemory(deptId: AiDepartmentId): AiDepartmentMemory {
  const infra = getAiInfrastructureState();
  const clean = saveIsolatedDepartmentMemory(createEmptyMemory(deptId));
  infra.departmentMemories[deptId] = clean;
  saveAiInfrastructureState(infra);
  return clean;
}

export function createAiMemoryBackup(actor: string, label?: string): AiMemoryBackupManifest {
  const infra = getAiInfrastructureState();
  if (!fs.existsSync(AI_BACKUPS_DIR_PATH)) fs.mkdirSync(AI_BACKUPS_DIR_PATH, { recursive: true });
  const id = `aimem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const payload = {
    departmentMemories: infra.departmentMemories,
    missions: infra.missions,
  };
  const payloadStr = JSON.stringify(payload);
  const manifest: AiMemoryBackupManifest = {
    id,
    createdAt,
    createdBy: sanitizeLogText(actor, 120),
    label: sanitizeLogText(label || 'Manual AI Memory & Mission Snapshot', 120),
    sizeBytes: Buffer.byteLength(payloadStr, 'utf8'),
    sha256: computeSha256(payloadStr),
  };
  fs.writeFileSync(
    path.join(AI_BACKUPS_DIR_PATH, `${id}.json`),
    JSON.stringify({ manifest, payload }, null, 2),
    'utf8'
  );
  infra.memoryBackups = listAiMemoryBackups();
  saveAiInfrastructureState(infra);
  return manifest;
}

export function restoreAiMemoryBackup(
  backupId: string,
  actor: string,
  isOwnerActor: boolean,
  explicitOwnerApproved: boolean
): { ok: boolean; error?: string; manifest?: AiMemoryBackupManifest } {
  const gate = evaluateAiExecutionGate({
    departmentId: 'database',
    actionType: 'backup_restore',
    capability: 'backup_restore',
    executionKind: explicitOwnerApproved ? 'owner_approved' : 'recovery',
    automationKey: 'autoBackupRestore',
    permissionLevel: 'RESTRICTED_OPERATION',
    actor,
    actorRole: isOwnerActor ? 'owner' : 'admin',
    isOwnerActor,
    ownerApproved: explicitOwnerApproved,
  });
  if (!gate.allowed) {
    return { ok: false, error: gate.reason };
  }

  const cleanId = backupId.replace(/[^a-zA-Z0-9_-]/g, '');
  const fullPath = path.join(AI_BACKUPS_DIR_PATH, `${cleanId}.json`);
  if (!fs.existsSync(fullPath)) {
    return { ok: false, error: 'AI memory backup snapshot not found.' };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as {
      manifest: AiMemoryBackupManifest;
      payload: {
        departmentMemories: Record<AiDepartmentId, AiDepartmentMemory>;
        missions?: AiMasterMission[];
      };
    };
    const expectedHash = computeSha256(JSON.stringify(raw.payload));
    if (expectedHash !== raw.manifest.sha256) {
      return { ok: false, error: 'AI memory backup SHA-256 verification failed.' };
    }
    const infra = getAiInfrastructureState();
    for (const deptId of ALL_DEPARTMENT_IDS) {
      const mem = raw.payload.departmentMemories?.[deptId] || createEmptyMemory(deptId);
      saveIsolatedDepartmentMemory(mem);
      infra.departmentMemories[deptId] = mem;
    }
    if (Array.isArray(raw.payload.missions)) {
      infra.missions = raw.payload.missions.slice(0, 120);
    }
    saveAiInfrastructureState(infra);
    return { ok: true, manifest: raw.manifest };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Restore failed.' };
  }
}

// -------------------- BODYGUARD & SECURE RELAY NETWORK v2 --------------------

export function dispatchRelayMessage(input: {
  senderAi: AiDepartmentId | 'master_ai';
  receiverAi: AiDepartmentId | 'master_ai';
  missionId: string;
  taskId?: string;
  priority?: AiTaskPriority;
  category: AiRelayMessage['category'];
  messageType?: string;
  evidence: string;
  evidenceRefs?: string[];
  payloadSummary: string;
  resultSummary?: string | null;
  expectResponse?: boolean;
  ttlMs?: number;
  maxRetries?: number;
  actor: string;
  actorRole?: 'owner' | 'admin' | 'system' | 'ai';
  isOwnerActor?: boolean;
  loopHops?: number;
}): AiRelayMessage {
  const infra = getAiInfrastructureState();
  const control = getAiControlState();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const senderDept = input.senderAi === 'master_ai' ? 'analysis' : normalizeDepartmentId(input.senderAi);
  const receiverDept = input.receiverAi === 'master_ai' ? 'guardian' : normalizeDepartmentId(input.receiverAi);
  const loopHops = Number(input.loopHops || 1);
  const taskId = sanitizeLogText(input.taskId || input.missionId, 80);

  let verificationStatus: AiRelayMessage['verificationStatus'] = 'Verified';
  let permissionStatus: AiRelayMessage['permissionStatus'] = 'Permitted';
  let deliveryStatus: AiRelayMessage['deliveryStatus'] = 'Delivered';
  let responseStatus: AiRelayMessage['responseStatus'] = input.expectResponse ? 'Pending' : 'Responded';
  let executionStatus: AiRelayMessage['executionStatus'] = input.expectResponse ? 'Pending' : 'Completed';
  let loopDetected = false;
  let duplicateBlocked = false;
  let conflictDetected = false;
  let reason = 'Verified by Bodyguard Relay Gate';
  let failureReason: string | null = null;

  // 1. Check Global / Sender / Receiver enablement
  if (!control.departments[senderDept]?.enabled || !control.departments[receiverDept]?.enabled) {
    permissionStatus = 'Blocked';
    verificationStatus = 'Rejected';
    deliveryStatus = 'Dropped';
    responseStatus = 'Rejected';
    executionStatus = 'Blocked';
    reason = `Relay rejected: department disabled (sender=${senderDept}:${control.departments[senderDept]?.enabled}, receiver=${receiverDept}:${control.departments[receiverDept]?.enabled}).`;
    failureReason = reason;
  } else if (
    !control.globalAutonomousAi &&
    input.actorRole === 'ai'
  ) {
    permissionStatus = 'Blocked';
    deliveryStatus = 'Paused';
    responseStatus = 'Rejected';
    executionStatus = 'Blocked';
    reason = 'Global Autonomous AI is OFF — autonomous inter-department relay paused.';
    failureReason = reason;
  }

  // 2. Loop Protection (max hops or bounce cycle in last 60s)
  if (permissionStatus === 'Permitted') {
    const recentSameMission = infra.relayMessages.filter(
      (m) => m.missionId === input.missionId && nowMs - new Date(m.timestamp).getTime() < 60_000
    );
    const reverseBounces = recentSameMission.filter(
      (m) => m.senderAi === input.receiverAi && m.receiverAi === input.senderAi
    ).length;
    if (loopHops > 4 || reverseBounces >= 2) {
      loopDetected = true;
      verificationStatus = 'Rejected';
      deliveryStatus = 'Dropped';
      responseStatus = 'Rejected';
      executionStatus = 'Blocked';
      reason = `Bodyguard Loop Guard triggered (hops=${loopHops}, reverseBounces=${reverseBounces}).`;
      failureReason = reason;
    }
  }

  // 3. Duplicate Suppression (identical payload within 30s)
  const cleanSummary = sanitizeLogText(input.payloadSummary, 240);
  if (permissionStatus === 'Permitted' && !loopDetected) {
    const dup = infra.relayMessages.find(
      (m) =>
        m.missionId === input.missionId &&
        m.senderAi === input.senderAi &&
        m.receiverAi === input.receiverAi &&
        m.payloadSummary === cleanSummary &&
        nowMs - new Date(m.timestamp).getTime() < 30_000
    );
    if (dup) {
      duplicateBlocked = true;
      verificationStatus = 'Rejected';
      deliveryStatus = 'Dropped';
      responseStatus = 'Rejected';
      executionStatus = 'Blocked';
      reason = 'Duplicate relay message suppressed within 30s deduplication window.';
      failureReason = reason;
    }
  }

  // 4. Conflict Detection
  if (permissionStatus === 'Permitted' && !loopDetected && !duplicateBlocked) {
    const hasConflictKeyword =
      /conflict|contradict|rejected|mismatch/i.test(cleanSummary) ||
      infra.relayMessages.some(
        (m) =>
          m.missionId === input.missionId &&
          m.receiverAi === input.receiverAi &&
          m.verificationStatus === 'Rejected'
      );
    if (hasConflictKeyword) {
      conflictDetected = true;
    }
  }

  // 5. Evidence integrity check
  if (permissionStatus === 'Permitted' && !input.evidence?.trim()) {
    verificationStatus = 'Rejected';
    deliveryStatus = 'Dropped';
    responseStatus = 'Rejected';
    executionStatus = 'Failed';
    reason = 'Bodyguard requires non-empty evidence attribution on every relay message.';
    failureReason = reason;
  }

  const timeoutAt =
    input.expectResponse && verificationStatus === 'Verified' && permissionStatus === 'Permitted'
      ? new Date(nowMs + Math.max(100, input.ttlMs || 30_000)).toISOString()
      : null;

  const msg: AiRelayMessage = {
    messageId: generateId('relay'),
    taskId,
    senderAi: input.senderAi,
    receiverAi: input.receiverAi,
    timestamp: nowIso,
    missionId: sanitizeLogText(input.missionId, 80),
    priority: input.priority || 'normal',
    category: input.category,
    messageType: sanitizeLogText(input.messageType || `${input.category}_envelope`, 60),
    evidence: sanitizeLogText(input.evidence, 240),
    evidenceRefs: Array.isArray(input.evidenceRefs)
      ? input.evidenceRefs.map((r) => sanitizeLogText(r, 140)).slice(0, 10)
      : [],
    payloadSummary: cleanSummary,
    verificationStatus,
    permissionStatus,
    deliveryStatus,
    responseStatus,
    executionStatus,
    resultSummary: input.resultSummary
      ? sanitizeLogText(input.resultSummary, 240)
      : deliveryStatus === 'Delivered' && responseStatus === 'Responded'
        ? cleanSummary
        : null,
    failureReason,
    retryCount: 0,
    maxRetries: typeof input.maxRetries === 'number' ? Math.max(0, Math.min(5, input.maxRetries)) : 2,
    timeoutAt,
    timedOut: false,
    loopHops,
    loopDetected,
    duplicateBlocked,
    conflictDetected,
    reason,
  };

  infra.relayMessages.unshift(msg);
  if (infra.relayMessages.length > 300) {
    infra.relayMessages = infra.relayMessages.slice(0, 300);
  }

  if (
    (msg.verificationStatus === 'Rejected' || msg.conflictDetected || msg.loopDetected || msg.duplicateBlocked) &&
    senderDept !== 'analysis'
  ) {
    writeDepartmentMemoryLayer('analysis', {
      layer: 'feedback',
      key: `relay_alert_${msg.messageId}`,
      summary: `Bodyguard Relay [${msg.verificationStatus}] ${msg.senderAi} -> ${msg.receiverAi}: ${msg.reason}`,
      data: {
        messageId: msg.messageId,
        missionId: msg.missionId,
        taskId: msg.taskId,
        loopDetected: msg.loopDetected,
        duplicateBlocked: msg.duplicateBlocked,
        conflictDetected: msg.conflictDetected,
      },
      accuracyTag: 'anomaly',
      sourceRef: `relay:${msg.messageId}`,
      writtenBy: 'guardian',
      allowWhenDisabled: true,
    });
  }

  saveAiInfrastructureState(infra);
  return msg;
}

export function sweepExpiredRelayTimeouts(nowMs: number = Date.now()): {
  sweptCount: number;
  timedOutIds: string[];
} {
  const infra = getAiInfrastructureState();
  const timedOutIds: string[] = [];
  for (const msg of infra.relayMessages) {
    if (
      msg.responseStatus === 'Pending' &&
      msg.timeoutAt &&
      !msg.timedOut &&
      new Date(msg.timeoutAt).getTime() <= nowMs
    ) {
      msg.timedOut = true;
      msg.deliveryStatus = 'Timed Out';
      msg.responseStatus = 'Timed Out';
      msg.executionStatus = 'Timed Out';
      msg.failureReason = `Timeout expired at ${msg.timeoutAt} with no receiver acknowledgement.`;
      msg.reason = msg.failureReason;
      timedOutIds.push(msg.messageId);
    }
  }
  if (timedOutIds.length > 0) {
    saveAiInfrastructureState(infra);
  }
  return { sweptCount: timedOutIds.length, timedOutIds };
}

export function retryRelayMessage(
  messageId: string,
  actor: string,
  isOwnerActor: boolean
): { ok: boolean; error?: string; message?: AiRelayMessage } {
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may retry Bodyguard Relay deliveries.' };
  }
  const infra = getAiInfrastructureState();
  const control = getAiControlState();
  const msg = infra.relayMessages.find((m) => m.messageId === messageId);
  if (!msg) return { ok: false, error: 'Relay message not found.' };

  const currentRetry = msg.retryCount || 0;
  const maxRetries = msg.maxRetries ?? 2;
  if (currentRetry >= maxRetries) {
    return { ok: false, error: `Relay message has reached maxRetries (${maxRetries}).` };
  }
  const senderDept = msg.senderAi === 'master_ai' ? 'analysis' : normalizeDepartmentId(msg.senderAi);
  const receiverDept = msg.receiverAi === 'master_ai' ? 'guardian' : normalizeDepartmentId(msg.receiverAi);
  if (!control.departments[senderDept]?.enabled || !control.departments[receiverDept]?.enabled) {
    return { ok: false, error: 'Cannot retry relay delivery while sender or receiver department is DISABLED.' };
  }
  if (!msg.evidence?.trim()) {
    return { ok: false, error: 'Cannot retry relay envelope that failed Bodyguard evidence validation.' };
  }

  msg.retryCount = currentRetry + 1;
  msg.timedOut = false;
  msg.timeoutAt = null;
  msg.verificationStatus = 'Verified';
  msg.permissionStatus = 'Permitted';
  msg.deliveryStatus = 'Delivered';
  msg.responseStatus = 'Responded';
  msg.executionStatus = 'Completed';
  msg.failureReason = null;
  msg.resultSummary = `Retried and delivered cleanly by ${actor} (attempt #${msg.retryCount}).`;
  msg.reason = msg.resultSummary;
  msg.timestamp = new Date().toISOString();

  saveAiInfrastructureState(infra);
  return { ok: true, message: msg };
}

// -------------------- CENTRAL PRIORITY TASK QUEUE --------------------

export function enqueueAiTask(input: {
  departmentId: AiDepartmentId;
  title: string;
  actionType: string;
  executionKind: AiTaskQueueItem['executionKind'];
  automationKey?: AiAutomationKey | null;
  permissionLevel?: AiPermissionLevel;
  priority?: AiTaskPriority;
  missionId?: string | null;
  createdBy: string;
  payload?: Record<string, unknown>;
  ownerApproved?: boolean;
}): AiTaskQueueItem {
  const infra = getAiInfrastructureState();
  const control = getAiControlState();
  const dept = control.departments[input.departmentId];

  const task: AiTaskQueueItem = {
    id: generateId('aitask'),
    missionId: input.missionId || null,
    departmentId: input.departmentId,
    title: sanitizeLogText(input.title, 160),
    actionType: sanitizeLogText(input.actionType, 80),
    executionKind: input.executionKind,
    automationKey: input.automationKey || null,
    permissionLevel: input.permissionLevel || dept.permissionLevel,
    priority: input.priority || 'normal',
    status: 'queued',
    requiresReauthorization: false,
    ownerApproved: Boolean(input.ownerApproved),
    approvedBy: input.ownerApproved ? input.createdBy : null,
    createdAt: new Date().toISOString(),
    createdBy: sanitizeLogText(input.createdBy, 120),
    scheduledFor: null,
    startedAt: null,
    completedAt: null,
    retryCount: 0,
    maxRetries: 2,
    payload: input.payload || {},
    resultSummary: null,
    decisionReason: null,
    approvalStatus: input.ownerApproved ? 'approved' : 'not_required',
  };

  infra.taskQueue.unshift(task);
  if (infra.taskQueue.length > 200) {
    infra.taskQueue = infra.taskQueue.slice(0, 200);
  }
  refreshDepartmentQueueCounters();
  saveAiInfrastructureState(infra);
  return task;
}

export function reauthorizeQueuedTask(
  taskId: string,
  ownerEmail: string,
  isOwnerActor: boolean
): { ok: boolean; error?: string; task?: AiTaskQueueItem } {
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may reauthorize paused AI tasks.' };
  }
  const infra = getAiInfrastructureState();
  const task = infra.taskQueue.find((t) => t.id === taskId);
  if (!task) return { ok: false, error: 'Queued task not found.' };
  task.requiresReauthorization = false;
  task.ownerApproved = true;
  task.approvedBy = ownerEmail;
  task.approvalStatus = 'approved';
  task.status = 'queued';
  task.decisionReason = `Explicitly reauthorized by Owner (${ownerEmail}) at ${new Date().toISOString()}.`;
  refreshDepartmentQueueCounters();
  saveAiInfrastructureState(infra);
  return { ok: true, task };
}

export function cancelQueuedTask(taskId: string, actor: string): { ok: boolean; error?: string; task?: AiTaskQueueItem } {
  const infra = getAiInfrastructureState();
  const task = infra.taskQueue.find((t) => t.id === taskId);
  if (!task) return { ok: false, error: 'Queued task not found.' };
  if (task.status === 'completed' || task.status === 'cancelled') {
    return { ok: false, error: `Task is already ${task.status}.` };
  }
  task.status = 'cancelled';
  task.completedAt = new Date().toISOString();
  task.decisionReason = `Cancelled by ${actor}.`;
  refreshDepartmentQueueCounters();
  saveAiInfrastructureState(infra);
  return { ok: true, task };
}

export function refreshDepartmentQueueCounters(): void {
  const infra = getAiInfrastructureState();
  const control = getAiControlState();
  for (const id of ALL_DEPARTMENT_IDS) {
    const active = infra.taskQueue.filter(
      (t) =>
        t.departmentId === id &&
        (t.status === 'queued' || t.status === 'paused' || t.status === 'waiting_approval')
    );
    const waiting = active.filter((t) => t.status === 'waiting_approval').length;
    const running = infra.taskQueue.find((t) => t.departmentId === id && t.status === 'running');
    control.departments[id].pendingTaskCount = active.length;
    control.departments[id].pendingTasks = active.length;
    control.departments[id].currentTaskId = running?.id || null;
    control.departments[id].status = computeDepartmentStatus(control, id, waiting);
  }
  saveAiControlState(control);
}

export async function processNextQueuedTask(
  actor: string,
  isOwnerActor: boolean,
  executor: (task: AiTaskQueueItem) => Promise<{ ok: boolean; summary: string }>
): Promise<{
  processed: boolean;
  task: AiTaskQueueItem | null;
  status: string;
  reason: string;
}> {
  const infra = getAiInfrastructureState();
  const candidates = infra.taskQueue
    .filter((t) => t.status === 'queued')
    .sort((a, b) => {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

  if (candidates.length === 0) {
    const pausedReauth = infra.taskQueue.filter((t) => t.status === 'paused' && t.requiresReauthorization);
    if (pausedReauth.length > 0) {
      return {
        processed: false,
        task: pausedReauth[0],
        status: 'PAUSED_REAUTH_REQUIRED',
        reason:
          pausedReauth[0].decisionReason ||
          `${pausedReauth.length} paused task(s) from a previous AI disable event require explicit Owner reauthorization before execution.`,
      };
    }
    return { processed: false, task: null, status: 'IDLE', reason: 'No eligible queued tasks.' };
  }

  const task = candidates[0];
  if (task.requiresReauthorization) {
    task.status = 'paused';
    task.decisionReason = 'Blocked: Task was paused during AI disable event and requires explicit Owner reauthorization.';
    refreshDepartmentQueueCounters();
    saveAiInfrastructureState(infra);
    return {
      processed: false,
      task,
      status: 'PAUSED_REAUTH_REQUIRED',
      reason: task.decisionReason,
    };
  }

  const gate = evaluateAiExecutionGate({
    departmentId: task.departmentId,
    actionType: task.actionType,
    capability: task.actionType,
    executionKind: task.executionKind,
    automationKey: task.automationKey,
    permissionLevel: task.permissionLevel,
    actor,
    actorRole: isOwnerActor ? 'owner' : 'admin',
    isOwnerActor,
    ownerApproved: task.ownerApproved,
    taskId: task.id,
  });

  if (!gate.allowed) {
    task.status = gate.status === 'WAITING_APPROVAL' ? 'waiting_approval' : 'blocked';
    task.approvalStatus = gate.status === 'WAITING_APPROVAL' ? 'waiting_approval' : 'rejected';
    task.decisionReason = gate.reason;
    refreshDepartmentQueueCounters();
    saveAiInfrastructureState(infra);
    return {
      processed: false,
      task,
      status: gate.status,
      reason: gate.reason,
    };
  }

  task.status = 'running';
  task.startedAt = new Date().toISOString();
  refreshDepartmentQueueCounters();
  saveAiInfrastructureState(infra);

  try {
    const out = await executor(task);
    task.completedAt = new Date().toISOString();
    if (out.ok) {
      task.status = 'completed';
      task.resultSummary = sanitizeLogText(out.summary, 280);
      task.decisionReason = 'Executed after passing 7-step central permission gate.';
    } else {
      task.retryCount += 1;
      task.status = task.retryCount <= task.maxRetries ? 'queued' : 'failed';
      task.resultSummary = sanitizeLogText(out.summary, 280);
      task.decisionReason = out.summary;
    }
    refreshDepartmentQueueCounters();
    saveAiInfrastructureState(infra);
    return {
      processed: true,
      task,
      status: task.status.toUpperCase(),
      reason: task.resultSummary || 'Done',
    };
  } catch (err) {
    task.retryCount += 1;
    task.status = task.retryCount <= task.maxRetries ? 'queued' : 'failed';
    task.completedAt = new Date().toISOString();
    task.decisionReason = err instanceof Error ? err.message : 'Execution failed';
    refreshDepartmentQueueCounters();
    saveAiInfrastructureState(infra);
    return {
      processed: true,
      task,
      status: 'FAILED',
      reason: task.decisionReason,
    };
  }
}

// -------------------- CONTROLLED SCHEDULER --------------------

let schedulerTimerHandle: NodeJS.Timeout | null = null;

export async function runControlledSchedulerTick(
  actor: string,
  isOwnerActor: boolean,
  onPermittedTick?: () => Promise<string>
): Promise<{ executed: boolean; status: 'PERMITTED' | 'BLOCKED' | 'WAITING_APPROVAL'; reason: string }> {
  const infra = getAiInfrastructureState();
  const nowIso = new Date().toISOString();
  infra.lastSchedulerTickAt = nowIso;

  const gate = evaluateAiExecutionGate({
    departmentId: 'system_monitoring',
    actionType: 'scheduled_tick',
    capability: 'health_check',
    executionKind: 'scheduled',
    automationKey: 'scheduledAiExecution',
    actor,
    actorRole: isOwnerActor ? 'owner' : 'system',
    isOwnerActor,
  });

  if (!gate.allowed) {
    infra.lastSchedulerOutcome = `BLOCKED: ${gate.reason}`;
    saveAiInfrastructureState(infra);
    return { executed: false, status: gate.status, reason: gate.reason };
  }

  const outcomeText = onPermittedTick ? await onPermittedTick() : 'Scheduled health verification tick completed.';
  infra.lastSchedulerOutcome = sanitizeLogText(outcomeText, 240);
  saveAiInfrastructureState(infra);
  return { executed: true, status: 'PERMITTED', reason: infra.lastSchedulerOutcome };
}

export function setSchedulerRunning(
  enabled: boolean,
  actor: string,
  isOwnerActor: boolean,
  onPermittedTick?: () => Promise<string>
): { ok: boolean; error?: string; running: boolean } {
  const infra = getAiInfrastructureState();
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may toggle the AI Scheduler.', running: infra.schedulerRunning };
  }
  if (enabled) {
    const gate = evaluateAiExecutionGate({
      departmentId: 'system_monitoring',
      actionType: 'scheduled_tick',
      capability: 'health_check',
      executionKind: 'scheduled',
      automationKey: 'scheduledAiExecution',
      actor,
      actorRole: 'owner',
      isOwnerActor: true,
    });
    if (!gate.allowed) {
      return { ok: false, error: gate.reason, running: false };
    }
    infra.schedulerRunning = true;
    saveAiInfrastructureState(infra);
    if (!schedulerTimerHandle) {
      schedulerTimerHandle = setInterval(() => {
        void runControlledSchedulerTick('scheduler_worker', false, onPermittedTick);
      }, infra.schedulerIntervalSeconds * 1000);
      schedulerTimerHandle.unref();
    }
    return { ok: true, running: true };
  }

  infra.schedulerRunning = false;
  infra.lastSchedulerOutcome = `Scheduler stopped by ${actor}.`;
  saveAiInfrastructureState(infra);
  if (schedulerTimerHandle) {
    clearInterval(schedulerTimerHandle);
    schedulerTimerHandle = null;
  }
  return { ok: true, running: false };
}

// -------------------- MODEL ENGINE & TELEMETRY --------------------

function refreshModelStatusFlags(m: AiModelEngineState): void {
  const key = loadExternalModelApiKey();
  m.hasCredentials = Boolean(key);
  m.apiKeyPreview = maskApiKeyPreview(key);
  const fieldsComplete = Boolean(
    m.externalProviderName.trim() && m.externalEndpointUrl.trim() && m.externalModelName.trim()
  );
  m.externalConfigured = fieldsComplete;
  if (!fieldsComplete) {
    m.connectionVerified = false;
    m.externalStatus = 'Unconfigured';
    m.activeEngine = 'local-deterministic';
  } else if (!m.hasCredentials) {
    m.connectionVerified = false;
    m.externalStatus = 'Credentials Required';
    m.activeEngine = 'local-deterministic';
  } else if (!m.connectionVerified) {
    if (m.externalStatus !== 'Connection Failed' && m.externalStatus !== 'Failed') {
      m.externalStatus = 'Configured · Untested';
    }
    m.activeEngine = 'local-deterministic';
  } else {
    m.externalStatus = 'Verified Active';
  }
}

export function configureModelEngine(
  input: {
    activeEngine?: 'local-deterministic' | 'external-adapter';
    externalProviderName?: string;
    externalEndpointUrl?: string;
    externalModelName?: string;
    externalApiKey?: string;
    clearExternalApiKey?: boolean;
    rateLimitPerMinute?: number;
  },
  isOwnerActor: boolean
): { ok: boolean; error?: string; modelEngine: AiModelEngineState } {
  const infra = getAiInfrastructureState();
  if (!isOwnerActor) {
    return {
      ok: false,
      error: 'Only the Project Owner may configure Model Engine settings.',
      modelEngine: infra.modelEngine,
    };
  }
  const m = infra.modelEngine;

  let configMutated = false;
  if (input.externalProviderName !== undefined) {
    const clean = sanitizeLogText(input.externalProviderName, 80);
    if (clean !== m.externalProviderName) {
      m.externalProviderName = clean;
      configMutated = true;
    }
  }
  if (input.externalEndpointUrl !== undefined) {
    const rawUrl = sanitizeLogText(input.externalEndpointUrl, 240);
    if (rawUrl.trim()) {
      const check = validateExternalModelEndpoint(rawUrl);
      if (!check.ok) {
        return { ok: false, error: check.error, modelEngine: m };
      }
      if (check.normalizedUrl !== m.externalEndpointUrl) {
        m.externalEndpointUrl = check.normalizedUrl;
        configMutated = true;
      }
    } else if (m.externalEndpointUrl !== '') {
      m.externalEndpointUrl = '';
      configMutated = true;
    }
  }
  if (input.externalModelName !== undefined) {
    const clean = sanitizeLogText(input.externalModelName, 80);
    if (clean !== m.externalModelName) {
      m.externalModelName = clean;
      configMutated = true;
    }
  }
  if (input.clearExternalApiKey) {
    clearExternalModelApiKey();
    configMutated = true;
  } else if (typeof input.externalApiKey === 'string' && input.externalApiKey.trim().length > 0) {
    saveExternalModelApiKey(input.externalApiKey.trim());
    configMutated = true;
  }
  if (typeof input.rateLimitPerMinute === 'number') {
    m.rateLimitPerMinute = Math.max(1, Math.min(120, input.rateLimitPerMinute));
  }
  if (configMutated) {
    m.connectionVerified = false;
    m.lastTestResult = null;
    m.lastError = null;
    if (m.externalStatus === 'Connection Failed' || m.externalStatus === 'Failed') {
      m.externalStatus = 'Configured · Untested';
    }
  }

  refreshModelStatusFlags(m);

  if (input.activeEngine === 'external-adapter') {
    if (!m.externalConfigured) {
      m.activeEngine = 'local-deterministic';
      saveAiInfrastructureState(infra);
      return {
        ok: false,
        error: 'External adapter cannot be activated while provider, model, or HTTPS endpoint is unconfigured.',
        modelEngine: m,
      };
    }
    if (!m.hasCredentials) {
      m.activeEngine = 'local-deterministic';
      saveAiInfrastructureState(infra);
      return {
        ok: false,
        error: 'External adapter requires valid API credentials before activation. Local deterministic fallback remains active.',
        modelEngine: m,
      };
    }
    if (!m.connectionVerified) {
      m.activeEngine = 'local-deterministic';
      saveAiInfrastructureState(infra);
      return {
        ok: false,
        error: 'Run a successful live connection test before activating the External AI Model Adapter. Keeping local-deterministic engine active.',
        modelEngine: m,
      };
    }
    m.activeEngine = 'external-adapter';
  } else if (input.activeEngine === 'local-deterministic') {
    m.activeEngine = 'local-deterministic';
  }

  saveAiInfrastructureState(infra);
  return { ok: true, modelEngine: m };
}

export function redactOutboundAiSensitiveData(rawText: string): {
  redacted: string;
  maskedCount: number;
} {
  let maskedCount = 0;
  const sub = (pattern: RegExp, label: string, input: string): string =>
    input.replace(pattern, () => {
      maskedCount += 1;
      return `[REDACTED_${label}]`;
    });

  let text = String(rawText || '');
  text = sub(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, 'PRIVATE_KEY', text);
  text = sub(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'EMAIL', text);
  text = sub(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'BEARER_TOKEN', text);
  text = sub(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, 'JWT', text);
  text = sub(/\b(?:sk|pk|xoxb|ghp)[-_][A-Za-z0-9_-]{10,}\b/g, 'SECRET_KEY', text);
  text = sub(/\bAIza[0-9A-Za-z_-]{16,}\b/g, 'GOOGLE_API_KEY', text);
  text = sub(/(?:password|passwd|api[_-]?key|secret|client_secret|access_token)\s*[:=]\s*["']?[^\s"',;}]{4,}["']?/gi, 'CREDENTIAL', text);
  text = sub(/(passwordHash|auditHmacSecret|backupHmacSecret|playerTokenSecret|adminTokenSecret|ownerSetupSecret)\s*[:=]\s*["']?[^\s"',}]+["']?/gi, 'VAULT_SECRET', text);
  text = sub(/(?:UTR|utr|ref|transactionRef)[\s:=#]*([A-Za-z0-9]{8,24})/g, 'UTR', text);
  text = sub(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, 'PHONE', text);
  return { redacted: text, maskedCount };
}

async function performExternalModelHttpCall(input: {
  providerName: string;
  endpointUrl: string;
  modelName: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
}): Promise<{ ok: true; text: string; tokensEstimated: number; maskedCount: number } | { ok: false; error: string }> {
  const urlCheck = validateExternalModelEndpoint(input.endpointUrl);
  if (!urlCheck.ok) {
    return { ok: false, error: urlCheck.error };
  }
  const sysClean = redactOutboundAiSensitiveData(input.systemPrompt);
  const usrClean = redactOutboundAiSensitiveData(input.userPrompt);
  const maskedCount = sysClean.maskedCount + usrClean.maskedCount;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  try {
    const isAnthropic = /anthropic|claude/i.test(input.providerName);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    let bodyPayload: Record<string, unknown>;
    if (isAnthropic) {
      headers['x-api-key'] = input.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      bodyPayload = {
        model: input.modelName,
        max_tokens: input.maxTokens || 350,
        system: sysClean.redacted,
        messages: [{ role: 'user', content: usrClean.redacted }],
      };
    } else {
      headers.Authorization = `Bearer ${input.apiKey}`;
      bodyPayload = {
        model: input.modelName,
        max_tokens: input.maxTokens || 350,
        temperature: 0.2,
        messages: [
          { role: 'system', content: sysClean.redacted },
          { role: 'user', content: usrClean.redacted },
        ],
      };
    }

    const res = await fetch(urlCheck.normalizedUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });
    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        error: `External model HTTP ${res.status}: ${sanitizeLogText(rawText || res.statusText, 180)}`,
      };
    }
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return { ok: false, error: 'External endpoint returned non-JSON response.' };
    }

    let extractedText = '';
    const choices = parsed.choices as Array<{ message?: { content?: string }; text?: string }> | undefined;
    if (Array.isArray(choices) && choices[0]) {
      extractedText = String(choices[0].message?.content || choices[0].text || '').trim();
    } else if (Array.isArray(parsed.content)) {
      const firstBlock = (parsed.content as Array<{ text?: string }>)[0];
      extractedText = String(firstBlock?.text || '').trim();
    } else if (typeof parsed.output_text === 'string') {
      extractedText = parsed.output_text.trim();
    }

    if (!extractedText) {
      return { ok: false, error: 'External model returned valid HTTP 200 but empty completion content.' };
    }
    const usage = parsed.usage as { total_tokens?: number; input_tokens?: number; output_tokens?: number } | undefined;
    const totalTokens =
      typeof usage?.total_tokens === 'number'
        ? usage.total_tokens
        : Math.max(40, Math.round((input.userPrompt.length + extractedText.length) / 4));

    return { ok: true, text: extractedText, tokensEstimated: totalTokens, maskedCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error calling external model endpoint.';
    return { ok: false, error: sanitizeLogText(msg, 180) };
  } finally {
    clearTimeout(timeout);
  }
}

export async function testExternalModelConnection(
  isOwnerActor: boolean
): Promise<{ ok: boolean; error?: string; modelEngine: AiModelEngineState }> {
  const infra = getAiInfrastructureState();
  const m = infra.modelEngine;
  if (!isOwnerActor) {
    return {
      ok: false,
      error: 'Only the Project Owner may run an external AI connection test.',
      modelEngine: m,
    };
  }
  refreshModelStatusFlags(m);
  const testedAt = new Date().toISOString();
  m.lastTestedAt = testedAt;

  if (!m.externalConfigured) {
    m.connectionVerified = false;
    m.externalStatus = 'Unconfigured';
    m.lastTestResult = 'Skipped: Provider, model name, and HTTPS endpoint must be configured first.';
    saveAiInfrastructureState(infra);
    return { ok: false, error: m.lastTestResult, modelEngine: m };
  }
  const apiKey = loadExternalModelApiKey();
  if (!apiKey) {
    m.connectionVerified = false;
    m.externalStatus = 'Credentials Required';
    m.lastTestResult = 'Failed: No API credentials configured on server.';
    saveAiInfrastructureState(infra);
    return { ok: false, error: m.lastTestResult, modelEngine: m };
  }

  const probe = await performExternalModelHttpCall({
    providerName: m.externalProviderName,
    endpointUrl: m.externalEndpointUrl,
    modelName: m.externalModelName,
    apiKey,
    systemPrompt: 'You are verifying connectivity for BOOYAH ARENA Master AI.',
    userPrompt: 'Respond concisely with: CONNECTION_OK',
    maxTokens: 32,
  });

  if (!probe.ok) {
    m.connectionVerified = false;
    m.externalStatus = 'Connection Failed';
    m.activeEngine = 'local-deterministic';
    m.lastTestResult = `Connection Failed: ${probe.error}`;
    trackModelEngineUsage({ tokensEstimated: 0, failed: true, error: probe.error });
    return { ok: false, error: probe.error, modelEngine: m };
  }

  m.connectionVerified = true;
  m.externalStatus = 'Verified Active';
  m.lastError = null;
  m.lastTestResult = `Verified (${probe.tokensEstimated} tokens) at ${testedAt}`;
  trackModelEngineUsage({ tokensEstimated: probe.tokensEstimated, costUsd: 0 });
  return { ok: true, modelEngine: m };
}

export async function invokeConfiguredExternalModel(input: {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
}): Promise<{ ok: true; text: string; modelLabel: string } | { ok: false; fallbackReason: string }> {
  const infra = getAiInfrastructureState();
  const m = infra.modelEngine;
  refreshModelStatusFlags(m);

  if (m.activeEngine !== 'external-adapter' || !m.connectionVerified) {
    return { ok: false, fallbackReason: 'External adapter not verified active; using local deterministic engine.' };
  }

  const apiKey = loadExternalModelApiKey();
  if (!apiKey) {
    m.connectionVerified = false;
    m.externalStatus = 'Credentials Required';
    m.activeEngine = 'local-deterministic';
    saveAiInfrastructureState(infra);
    return { ok: false, fallbackReason: 'Missing API credentials; fell back to local deterministic engine.' };
  }

  const now = Date.now();
  const recentCalls = callTimestampsLastMinute.filter((t) => now - t < 60_000);
  if (recentCalls.length >= m.rateLimitPerMinute) {
    m.externalStatus = 'Rate Limited';
    saveAiInfrastructureState(infra);
    return { ok: false, fallbackReason: 'External adapter rate limit reached; fell back to local deterministic engine.' };
  }

  const res = await performExternalModelHttpCall({
    providerName: m.externalProviderName,
    endpointUrl: m.externalEndpointUrl,
    modelName: m.externalModelName,
    apiKey,
    systemPrompt: input.systemPrompt,
    userPrompt: input.userPrompt,
    maxTokens: input.maxTokens,
  });

  if (!res.ok) {
    trackModelEngineUsage({ tokensEstimated: 0, failed: true, error: res.error });
    m.externalStatus = 'Failed';
    saveAiInfrastructureState(infra);
    return { ok: false, fallbackReason: `${res.error} (fell back cleanly to local deterministic engine)` };
  }

  trackModelEngineUsage({ tokensEstimated: res.tokensEstimated, costUsd: 0 });
  return {
    ok: true,
    text: res.text,
    modelLabel: `external:${m.externalProviderName}/${m.externalModelName}`,
  };
}

export function trackModelEngineUsage(stats: {
  tokensEstimated: number;
  costUsd?: number;
  failed?: boolean;
  error?: string;
}): void {
  const infra = getAiInfrastructureState();
  const m = infra.modelEngine;
  const now = Date.now();
  callTimestampsLastMinute = callTimestampsLastMinute.filter((t) => now - t < 60_000);
  callTimestampsLastMinute.push(now);

  m.callsLastMinute = callTimestampsLastMinute.length;
  m.totalCalls += 1;
  m.totalTokensEstimated += Math.max(0, stats.tokensEstimated);
  m.estimatedCostUsd = Number((m.estimatedCostUsd + (stats.costUsd || 0)).toFixed(6));
  m.lastCallAt = new Date(now).toISOString();
  if (stats.failed) {
    m.totalFailures += 1;
    m.lastError = stats.error ? sanitizeLogText(stats.error, 200) : 'Model adapter failure';
  }
  saveAiInfrastructureState(infra);
}
