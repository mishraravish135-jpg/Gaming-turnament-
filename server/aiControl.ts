import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { generateId } from './db.ts';
import { sanitizeLogText } from './aiTelemetry.ts';
import type {
  AiAutomationKey,
  AiAutomationMetaItem,
  AiConfigSnapshot,
  AiControlAuditEntry,
  AiControlState,
  AiDepartmentId,
  AiDepartmentPerformanceMetrics,
  AiDepartmentState,
  AiDepartmentStatus,
  AiExecutionGateRequest,
  AiExecutionGateResult,
  AiLegacyModuleId,
  AiModuleId,
  AiPermissionLevel,
} from './types.ts';

const CONTROL_FILE_PATH = path.resolve(process.cwd(), 'data', 'ai_control_state.json');

export const ALL_AUTOMATION_KEYS: AiAutomationKey[] = [
  'autoRecovery',
  'autoBackupRestore',
  'autoRepair',
  'autoConfigRestore',
  'autoTournamentGen',
  'autoTournamentRefresh',
  'backgroundAiTasks',
  'scheduledAiExecution',
  'autoDbSync',
  'autoMaintenance',
  'aiTriggeredRestart',
];

export const AUTOMATION_META_LIST: AiAutomationMetaItem[] = [
  {
    key: 'autoRecovery',
    label: 'Auto-Recovery Systems',
    description: 'Controls whether Recovery AI can trigger automated recovery workflows beyond read-only diagnosis.',
    risk: 'critical',
    category: 'recovery',
    riskLevel: 'restricted',
  },
  {
    key: 'autoBackupRestore',
    label: 'Auto-Backup Restore',
    description: 'Controls whether AI can initiate snapshot or backup restoration operations.',
    risk: 'critical',
    category: 'recovery',
    riskLevel: 'restricted',
  },
  {
    key: 'autoConfigRestore',
    label: 'Auto-Configuration Restore',
    description: 'Controls whether AI can revert or restore configuration states.',
    risk: 'critical',
    category: 'recovery',
    riskLevel: 'restricted',
  },
  {
    key: 'autoDbSync',
    label: 'Auto-Database Synchronization (AI)',
    description: 'Controls AI-initiated database consistency sync actions (core platform Firestore sync remains independent).',
    risk: 'high',
    category: 'recovery',
    riskLevel: 'high',
  },
  {
    key: 'aiTriggeredRestart',
    label: 'AI-Triggered System Restart',
    description: 'Controls whether AI can request a controlled service restart (Owner-approved only).',
    risk: 'critical',
    category: 'recovery',
    riskLevel: 'restricted',
  },
  {
    key: 'autoRepair',
    label: 'Auto-Repair Execution',
    description: 'Controls whether Auto Repair AI can apply verified patches (still requires Guardian + Owner approval).',
    risk: 'high',
    category: 'operations',
    riskLevel: 'high',
  },
  {
    key: 'autoTournamentGen',
    label: 'Auto-Tournament Generation',
    description: 'Controls whether AI can generate or regenerate tournaments (deleted tombstones always remain protected).',
    risk: 'high',
    category: 'operations',
    riskLevel: 'high',
  },
  {
    key: 'autoTournamentRefresh',
    label: 'Auto-Tournament Refresh',
    description: 'Controls whether AI can trigger automated tournament schedule/slot refreshes.',
    risk: 'medium',
    category: 'operations',
    riskLevel: 'normal',
  },
  {
    key: 'backgroundAiTasks',
    label: 'Background AI Tasks',
    description: 'Controls whether background queue workers may process queued AI tasks.',
    risk: 'low',
    category: 'operations',
    riskLevel: 'normal',
  },
  {
    key: 'scheduledAiExecution',
    label: 'Scheduled AI Execution',
    description: 'Controls whether timed scheduler health ticks execute automatically.',
    risk: 'low',
    category: 'operations',
    riskLevel: 'normal',
  },
  {
    key: 'autoMaintenance',
    label: 'Automatic Maintenance Scripts',
    description: 'Controls whether AI can run automated cleanup or telemetry compaction scripts.',
    risk: 'low',
    category: 'operations',
    riskLevel: 'normal',
  },
];

export const AUTOMATION_META = AUTOMATION_META_LIST.reduce(
  (acc, item) => {
    acc[item.key] = {
      label: item.label,
      description: item.description,
      riskLevel: item.riskLevel,
      risk: item.risk,
      category: item.category,
    };
    return acc;
  },
  {} as Record<
    AiAutomationKey,
    {
      label: string;
      description: string;
      riskLevel: 'normal' | 'high' | 'restricted';
      risk: 'low' | 'medium' | 'high' | 'critical';
      category: 'recovery' | 'operations';
    }
  >
);

export function getAutomationMetaList(): AiAutomationMetaItem[] {
  return AUTOMATION_META_LIST.map((item) => ({ ...item }));
}

export const ALL_DEPARTMENT_IDS: AiDepartmentId[] = [
  'guardian',
  'security',
  'bug_detection',
  'auto_repair',
  'system_monitoring',
  'database',
  'research',
  'analysis',
  'development',
  'testing',
  'tournament_mgmt',
  'player_reg',
  'emergency_response',
  'learning',
];

const LEGACY_TO_DEPARTMENT: Record<AiLegacyModuleId, AiDepartmentId> = {
  system_guardian: 'guardian',
  security_ai: 'security',
  bug_ai: 'bug_detection',
  repair_engineer: 'auto_repair',
  performance_ai: 'system_monitoring',
  firebase_ai: 'database',
  assistant: 'analysis',
  improvement_ai: 'development',
  tournament_ai: 'tournament_mgmt',
  match_ai: 'tournament_mgmt',
  registration_ai: 'player_reg',
};

export function normalizeDepartmentId(id: AiDepartmentId | AiModuleId | string): AiDepartmentId {
  if ((ALL_DEPARTMENT_IDS as string[]).includes(id)) {
    return id as AiDepartmentId;
  }
  if (id in LEGACY_TO_DEPARTMENT) {
    return LEGACY_TO_DEPARTMENT[id as AiLegacyModuleId];
  }
  if (id === 'master_ai') return 'analysis';
  return 'analysis';
}

function defaultAutomations(): Record<AiAutomationKey, boolean> {
  return {
    autoRecovery: false,
    autoBackupRestore: false,
    autoRepair: false,
    autoConfigRestore: false,
    autoTournamentGen: false,
    autoTournamentRefresh: false,
    backgroundAiTasks: false,
    scheduledAiExecution: false,
    autoDbSync: false,
    autoMaintenance: false,
    aiTriggeredRestart: false,
  };
}

function createDefaultPerformanceMetrics(): AiDepartmentPerformanceMetrics {
  return {
    totalRuns: 0,
    successfulRuns: 0,
    failedRuns: 0,
    successRatePct: 0,
    avgDurationMs: 0,
    verifiedFindingsTotal: 0,
    testsPassedCount: 0,
    testsFailedCount: 0,
    lastErrorAt: null,
    lastErrorMessage: null,
    measuredAt: null,
  };
}

function buildDefaultDepartments(): Record<AiDepartmentId, AiDepartmentState> {
  const modeFor = (p: AiPermissionLevel): AiDepartmentState['executionMode'] => {
    if (p === 'READ_ONLY') return 'Read-Only';
    if (p === 'RECOMMENDATION') return 'Recommendation';
    if (p === 'OWNER_APPROVED_ACTION') return 'Owner-Approved';
    return 'Restricted';
  };

  const defs: Array<
    Omit<
      AiDepartmentState,
      'enabled' | 'executionMode' | 'status' | 'healthStatus' | 'lastExecutionAt' | 'lastResult' | 'lastDurationMs' | 'currentTaskId' | 'pendingTaskCount' | 'pendingTasks' | 'errorCount' | 'errorsCount' | 'executionsCount' | 'performanceMetrics'
    >
  > = [
    {
      id: 'guardian',
      name: 'Guardian AI',
      role: 'Independent safety verifier, relay gatekeeper & ecosystem watchdog',
      specializationFocus: 'Policy Compliance & Independent Verification',
      systemInstructions:
        'Independently audit every code proposal, relay envelope, vault check, and audit chain status. Never bypass Owner approvals or alter production rules.',
      taskPlannerTemplate: ['Inspect vault & integrity drift', 'Validate pending proposals', 'Verify relay envelope compliance', 'Escalate blockers to Owner'],
      allowedTools: ['integrity_scan', 'vault_health', 'audit_chain_verify', 'proposal_guard', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['security', 'system_monitoring'],
      capabilities: ['inspect', 'verify_patch', 'verify_relay', 'health_audit'],
      autonomousCapabilities: ['health_audit', 'verify_relay'],
      restrictedOperations: ['mutate_rules', 'delete_db', 'override_owner'],
      legacyModuleIds: ['system_guardian'],
    },
    {
      id: 'security',
      name: 'Security AI',
      role: 'Auth, RBAC, audit hash chain, vault key & intrusion risk inspection',
      specializationFocus: 'Threat Detection & Cryptographic Audit Integrity',
      systemInstructions:
        'Audit Owner alias policy, failed logins, probe floods, RBAC permissions, HMAC audit chains, and file integrity drift without closing unresolved auth alerts automatically.',
      taskPlannerTemplate: ['Inspect audit chain HMAC continuity', 'Audit Owner & Admin RBAC boundaries', 'Correlate brute-force & probe blocks', 'Report actionable mitigations'],
      allowedTools: ['security_incidents_read', 'audit_chain_verify', 'rbac_inspector', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['guardian'],
      capabilities: ['inspect', 'audit_chain', 'rbac_scan', 'incident_review'],
      autonomousCapabilities: ['audit_chain', 'rbac_scan'],
      restrictedOperations: ['revoke_owner', 'edit_firestore_rules', 'disable_auth'],
      legacyModuleIds: ['security_ai'],
    },
    {
      id: 'bug_detection',
      name: 'Bug Detection AI',
      role: 'Runtime UI/API/Firebase error capture, deduplication & root cause triage',
      specializationFocus: 'Runtime Exception Capture & Fault Localization',
      systemInstructions:
        'Group recurring frontend, API, and Firestore exceptions by normalized error signature, trace root modules, and forward prioritized triage specs to Auto Repair.',
      taskPlannerTemplate: ['Aggregate unresolved errors by occurrence', 'Map feature to impacted source module', 'Tag regression patterns in episodic memory', 'Dispatch triage summary'],
      allowedTools: ['error_event_reader', 'stack_clusterer', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['system_monitoring'],
      capabilities: ['inspect', 'error_triage', 'bug_scan'],
      autonomousCapabilities: ['bug_scan'],
      restrictedOperations: ['apply_code_patch'],
      legacyModuleIds: ['bug_ai'],
    },
    {
      id: 'auto_repair',
      name: 'Auto Repair AI',
      role: 'Isolated patch drafting, TypeScript sandbox verification & rollback management',
      specializationFocus: 'Sandboxed Remediation & Checkpoint Safety',
      systemInstructions:
        'Draft minimal scoped TypeScript patches outside forbidden security/auth/core paths, execute sandbox tsc verification, and hold patches for Guardian & Owner approval.',
      taskPlannerTemplate: ['Validate target allowlist boundary', 'Synthesize minimal diff hunk', 'Execute isolated sandbox tsc check', 'Submit to Guardian & Owner gate'],
      allowedTools: ['safe_file_read', 'checkpoint_manager', 'sandbox_tsc_runner', 'master_relay'],
      permissionLevel: 'OWNER_APPROVED_ACTION',
      dependencies: ['bug_detection', 'guardian', 'testing'],
      capabilities: ['inspect', 'propose_patch', 'sandbox_test', 'apply_patch', 'rollback_patch'],
      autonomousCapabilities: ['propose_patch', 'sandbox_test'],
      restrictedOperations: ['apply_patch_without_owner', 'modify_security_core'],
      legacyModuleIds: ['repair_engineer'],
    },
    {
      id: 'system_monitoring',
      name: 'System Monitoring AI',
      role: 'Process memory, uptime, endpoint latency & HTTP error telemetry',
      specializationFocus: 'Runtime Performance & Resource Telemetry',
      systemInstructions:
        'Measure Node heap RSS, process uptime, queue backlog depth, and recent error velocity without fabricating synthetic latency ticks.',
      taskPlannerTemplate: ['Collect OS & process heap snapshot', 'Evaluate AI queue & scheduler cadence', 'Flag high-frequency API failures', 'Log metrics to episodic memory'],
      allowedTools: ['runtime_telemetry_read', 'queue_inspector', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: [],
      capabilities: ['inspect', 'telemetry_scan', 'health_check'],
      autonomousCapabilities: ['telemetry_scan', 'health_check'],
      restrictedOperations: ['system_restart'],
      legacyModuleIds: ['performance_ai'],
    },
    {
      id: 'database',
      name: 'Database AI',
      role: 'Firestore config, tombstone integrity, orphan records & persistence audits',
      specializationFocus: 'Data Integrity, Tombstones & Referential Consistency',
      systemInstructions:
        'Verify referential integrity between tournaments, registrations, results, payments, and tombstones while blocking unauthorized resets or deleted-record resurrections.',
      taskPlannerTemplate: ['Check tournament-registration foreign links', 'Audit tombstone protection count', 'Verify Firestore rule & backup posture', 'Report integrity discrepancies'],
      allowedTools: ['db_readonly_inspector', 'tombstone_audit', 'backup_manifest_reader', 'master_relay'],
      permissionLevel: 'OWNER_APPROVED_ACTION',
      dependencies: ['guardian'],
      capabilities: ['inspect', 'db_audit', 'tombstone_audit', 'db_sync_audit', 'backup_restore'],
      autonomousCapabilities: ['db_audit', 'tombstone_audit'],
      restrictedOperations: ['db_reset', 'backup_restore', 'delete_tournaments', 'restore_deleted_records'],
      legacyModuleIds: ['firebase_ai'],
    },
    {
      id: 'research',
      name: 'Research AI',
      role: 'Multi-step web research planner, live source search/extraction, cross-source verifier & topic memory',
      specializationFocus: 'Real Web Grounding & Source Verification',
      systemInstructions:
        'Decompose topics into structured sub-questions, search live external sources safely, extract citations & dates, cross-verify conflicting claims, and never fabricate links.',
      taskPlannerTemplate: ['Decompose topic into sub-questions & queries', 'Run public/API web search', 'Fetch & extract source facts safely', 'Cross-verify & persist report to Research Memory'],
      allowedTools: ['web_search', 'safe_url_fetch', 'citation_extractor', 'research_memory', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['analysis', 'learning'],
      capabilities: ['inspect', 'web_research', 'source_verification', 'architecture_scan', 'fact_verification'],
      autonomousCapabilities: ['architecture_scan', 'web_research'],
      restrictedOperations: ['mutate_db', 'fabricate_citations'],
      legacyModuleIds: [],
    },
    {
      id: 'analysis',
      name: 'Analysis & Analytics AI',
      role: 'KPI trends, payment/registration analytics, cross-report synthesis & Master AI Q&A',
      specializationFocus: 'Platform Analytics & Multi-Report Correlation',
      systemInstructions:
        'Synthesize tournament fill rates, verification queues, financial totals, relay anomalies, and research reports into factual evidence-backed operational intelligence.',
      taskPlannerTemplate: ['Compute live registration & revenue aggregates', 'Correlate open relay conflicts & anomalies', 'Merge persisted Research & Learning insights', 'Generate Owner briefing'],
      allowedTools: ['analytics_aggregator', 'memory_query', 'research_reader', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['tournament_mgmt', 'player_reg', 'security', 'learning'],
      capabilities: ['inspect', 'full_scan', 'ask_query', 'conflict_detection', 'analytics_trends'],
      autonomousCapabilities: ['full_scan', 'conflict_detection', 'analytics_trends'],
      restrictedOperations: ['mutate_db'],
      legacyModuleIds: ['assistant'],
    },
    {
      id: 'development',
      name: 'Development AI',
      role: 'Architecture bottlenecks, UX/reliability improvement planning & sandbox optimization',
      specializationFocus: 'Engineering Improvements & Safe Sandbox Proposals',
      systemInstructions:
        'Analyze technical debt, failed test clusters, and workflow latency to produce structured improvement plans tested in isolated sandboxes; never mutate live security core.',
      taskPlannerTemplate: ['Inspect codebase stability & error hotspots', 'Draft scoped architectural improvement plan', 'Verify feasibility in isolated sandbox', 'Submit evaluation for Owner approval'],
      allowedTools: ['architecture_audit', 'sandbox_runner', 'procedural_memory', 'master_relay'],
      permissionLevel: 'RECOMMENDATION',
      dependencies: ['analysis', 'research', 'testing'],
      capabilities: ['inspect', 'recommend_improvements', 'draft_plan', 'sandbox_self_improve'],
      autonomousCapabilities: ['recommend_improvements'],
      restrictedOperations: ['direct_code_edit', 'modify_security_core'],
      legacyModuleIds: ['improvement_ai'],
    },
    {
      id: 'testing',
      name: 'Testing AI',
      role: 'TypeScript checks, Firestore rules verification, integration & regression suite readiness',
      specializationFocus: 'Automated Test Verification & Regression Coverage',
      systemInstructions:
        'Inspect verification suites, check TypeScript/rules artifacts, verify live endpoint and data invariants, and report measured pass/fail counts honestly.',
      taskPlannerTemplate: ['Check verification & ESLint config presence', 'Verify referential & ledger invariants', 'Audit repair sandbox pass/fail counts', 'Report coverage gaps'],
      allowedTools: ['suite_inventory', 'tsc_check_readonly', 'rules_verifier', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['auto_repair', 'database'],
      capabilities: ['inspect', 'run_diagnostics', 'verify_rules_static', 'regression_audit'],
      autonomousCapabilities: ['verify_rules_static'],
      restrictedOperations: ['overwrite_tests'],
      legacyModuleIds: [],
    },
    {
      id: 'tournament_mgmt',
      name: 'Tournament Management AI',
      role: 'Tournament slot capacity, deadlines, match lobbies, brackets & room readiness audits',
      specializationFocus: 'Esports Operations, Lobby Timing & Bracket Integrity',
      systemInstructions:
        'Audit active Free Fire tournaments, slot fill ratios, upcoming match deadlines, unpublished room credentials, and pairing consistency without creating or deleting deleted events.',
      taskPlannerTemplate: ['Audit active & upcoming tournament schedules', 'Check slot capacities & room publish windows', 'Verify match pairings & result backlog', 'Emit Owner action alerts'],
      allowedTools: ['tournament_reader', 'match_lobby_auditor', 'tombstone_guard', 'master_relay'],
      permissionLevel: 'OWNER_APPROVED_ACTION',
      dependencies: ['player_reg'],
      capabilities: ['inspect', 'tournament_audit', 'match_audit', 'create_tournament', 'refresh_tournament'],
      autonomousCapabilities: ['tournament_audit', 'match_audit'],
      restrictedOperations: ['create_tournament', 'regenerate_deleted_tournament', 'delete_tournament'],
      legacyModuleIds: ['tournament_ai', 'match_ai'],
    },
    {
      id: 'player_reg',
      name: 'Player & Registration AI',
      role: 'Duplicate Free Fire UID detection, UTR reuse scanning & roster verification backlog',
      specializationFocus: 'Squad Anti-Smurf & Payment Reference Integrity',
      systemInstructions:
        'Scan registrations for duplicate Free Fire UIDs across active squads, highlight reused payment UTRs, and measure pending player verification wait times.',
      taskPlannerTemplate: ['Scan normalized FF UIDs per tournament', 'Cross-check payment transactionRef reuse', 'Rank pending roster verifications by age', 'Report anomalies to Tournament & Security AI'],
      allowedTools: ['registration_scanner', 'utr_collision_checker', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['tournament_mgmt'],
      capabilities: ['inspect', 'registration_audit', 'duplicate_uid_scan'],
      autonomousCapabilities: ['registration_audit', 'duplicate_uid_scan'],
      restrictedOperations: ['suspend_player', 'modify_wallet'],
      legacyModuleIds: ['registration_ai'],
    },
    {
      id: 'emergency_response',
      name: 'Emergency Response AI',
      role: 'Critical incident detection, emergency posture diagnostics & recovery planning',
      specializationFocus: 'Incident Triage & Fail-Safe Recovery Readiness',
      systemInstructions:
        'Monitor emergency shutdown/lockdown flags, unresolved critical incidents, vault integrity failures, and verified backup readiness; never trigger restores autonomously.',
      taskPlannerTemplate: ['Check durable emergency shutdown/lockdown flags', 'Count unresolved critical security incidents', 'Verify recent signed backup availability', 'Hold recovery plans for Owner sign-off'],
      allowedTools: ['emergency_state_reader', 'backup_verifier', 'master_relay'],
      permissionLevel: 'RESTRICTED_OPERATION',
      dependencies: ['guardian', 'security', 'database'],
      capabilities: ['inspect', 'emergency_diagnose', 'recovery_plan', 'backup_restore', 'system_restart', 'shutdown_change'],
      autonomousCapabilities: ['emergency_diagnose', 'recovery_plan'],
      restrictedOperations: ['backup_restore', 'db_reset', 'shutdown_change', 'config_restore', 'system_restart'],
      legacyModuleIds: [],
    },
    {
      id: 'learning',
      name: 'Learning AI',
      role: 'Cross-department 5-layer memory curation, feedback analysis & procedural playbook optimization',
      specializationFocus: 'Knowledge Organization & Feedback-Driven Improvement',
      systemInstructions:
        'Curate 5-layer memory across departments, promote verified Research & execution insights into structured Knowledge/Procedural playbooks, and analyze failure feedback strictly within read/memory boundaries.',
      taskPlannerTemplate: ['Audit 5-layer memory completeness across departments', 'Consolidate execution errors into Feedback lessons', 'Distill recurring solutions into Procedural playbooks', 'Sync verified topic insights with Master AI'],
      allowedTools: ['layered_memory_reader', 'knowledge_curator', 'feedback_analyzer', 'procedural_writer', 'master_relay'],
      permissionLevel: 'READ_ONLY',
      dependencies: ['research', 'analysis', 'testing'],
      capabilities: ['inspect', 'knowledge_curation', 'feedback_analysis', 'procedural_distillation', 'memory_audit'],
      autonomousCapabilities: ['knowledge_curation', 'feedback_analysis', 'memory_audit'],
      restrictedOperations: ['mutate_db', 'edit_firestore_rules', 'modify_owner_policy', 'delete_audit_history'],
      legacyModuleIds: [],
    },
  ];

  const TOURNAMENT_ONLY_DEFAULT_DEPARTMENTS = new Set<AiDepartmentId>([
    'tournament_mgmt',
    'player_reg',
    'learning',
  ]);

  const out = {} as Record<AiDepartmentId, AiDepartmentState>;
  for (const d of defs) {
    const isEnabledByDefault = TOURNAMENT_ONLY_DEFAULT_DEPARTMENTS.has(d.id);
    out[d.id] = {
      ...d,
      enabled: isEnabledByDefault,
      executionMode: modeFor(d.permissionLevel),
      status: isEnabledByDefault ? 'PAUSED' : 'DISABLED',
      healthStatus: isEnabledByDefault ? 'healthy' : 'offline',
      lastExecutionAt: null,
      lastResult: null,
      lastDurationMs: null,
      currentTaskId: null,
      pendingTaskCount: 0,
      pendingTasks: 0,
      errorCount: 0,
      errorsCount: 0,
      executionsCount: 0,
      performanceMetrics: createDefaultPerformanceMetrics(),
    };
  }
  return out;
}

function buildDefaultControlState(): AiControlState {
  const nowIso = new Date().toISOString();
  const automations = defaultAutomations();
  const departments = buildDefaultDepartments();
  const deptEnabled = {} as Record<AiDepartmentId, boolean>;
  for (const id of ALL_DEPARTMENT_IDS) {
    deptEnabled[id] = departments[id].enabled;
  }
  return {
    version: 1,
    updatedAt: nowIso,
    updatedBy: 'system_default',
    globalAutonomousAi: false,
    automations,
    departments,
    configHistory: [
      {
        version: 1,
        createdAt: nowIso,
        actor: 'system_default',
        reason: 'Safe fail-closed boot defaults (Global AI OFF, all automations OFF)',
        globalAutonomousAi: false,
        automations: { ...automations },
        departmentEnabledMap: deptEnabled,
        modelEngineProvider: 'local-deterministic',
      },
    ],
    auditLogs: [],
  };
}

let cachedControlState: AiControlState | null = null;
let onDisableHook: ((scope: 'global' | 'department' | 'automation', targetKey: string, actor: string) => void) | null = null;

export function registerControlDisableHook(
  hook: (scope: 'global' | 'department' | 'automation', targetKey: string, actor: string) => void
): void {
  onDisableHook = hook;
}

function normalizeLoadedControlState(raw: Partial<AiControlState> | null): AiControlState {
  const base = buildDefaultControlState();
  if (!raw || typeof raw !== 'object') return base;

  const automations = defaultAutomations();
  if (raw.automations && typeof raw.automations === 'object') {
    for (const k of ALL_AUTOMATION_KEYS) {
      automations[k] = raw.automations[k] === true;
    }
  }

  const departments = buildDefaultDepartments();
  if (raw.departments && typeof raw.departments === 'object') {
    for (const id of ALL_DEPARTMENT_IDS) {
      const saved = raw.departments[id];
      if (saved && typeof saved === 'object') {
        const execCount = typeof saved.executionsCount === 'number' ? saved.executionsCount : 0;
        const errCount = typeof saved.errorsCount === 'number'
          ? saved.errorsCount
          : typeof saved.errorCount === 'number'
            ? saved.errorCount
            : 0;
        const savedPerf = saved.performanceMetrics && typeof saved.performanceMetrics === 'object'
          ? saved.performanceMetrics
          : null;
        const totalRuns = typeof savedPerf?.totalRuns === 'number' ? savedPerf.totalRuns : execCount;
        const failedRuns = typeof savedPerf?.failedRuns === 'number' ? savedPerf.failedRuns : errCount;
        const successfulRuns =
          typeof savedPerf?.successfulRuns === 'number'
            ? savedPerf.successfulRuns
            : Math.max(0, totalRuns - failedRuns);
        const successRatePct =
          totalRuns > 0 ? Math.round((successfulRuns / totalRuns) * 100) : 0;

        departments[id] = {
          ...departments[id],
          enabled: typeof saved.enabled === 'boolean' ? saved.enabled : true,
          lastExecutionAt: typeof saved.lastExecutionAt === 'string' ? saved.lastExecutionAt : null,
          lastResult: typeof saved.lastResult === 'string' ? saved.lastResult : null,
          lastDurationMs: typeof saved.lastDurationMs === 'number' ? saved.lastDurationMs : null,
          currentTaskId: typeof saved.currentTaskId === 'string' ? saved.currentTaskId : null,
          pendingTaskCount: typeof saved.pendingTaskCount === 'number' ? saved.pendingTaskCount : 0,
          pendingTasks: typeof saved.pendingTasks === 'number' ? saved.pendingTasks : typeof saved.pendingTaskCount === 'number' ? saved.pendingTaskCount : 0,
          errorCount: errCount,
          errorsCount: errCount,
          executionsCount: execCount,
          healthStatus: saved.healthStatus || 'offline',
          status: saved.status || 'PAUSED',
          performanceMetrics: {
            ...createDefaultPerformanceMetrics(),
            ...(savedPerf || {}),
            totalRuns,
            successfulRuns,
            failedRuns,
            successRatePct,
          },
        };
      }
    }
  }

  return {
    version: typeof raw.version === 'number' && raw.version >= 1 ? raw.version : 1,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : base.updatedBy,
    globalAutonomousAi: raw.globalAutonomousAi === true,
    automations,
    departments,
    configHistory: Array.isArray(raw.configHistory) && raw.configHistory.length > 0 ? raw.configHistory.slice(0, 60) : base.configHistory,
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs.slice(0, 400) : [],
  };
}

export function getAiControlState(): AiControlState {
  if (cachedControlState) return cachedControlState;
  try {
    const dir = path.dirname(CONTROL_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(CONTROL_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONTROL_FILE_PATH, 'utf8')) as Partial<AiControlState>;
      cachedControlState = normalizeLoadedControlState(parsed);
      return cachedControlState;
    }
  } catch (err) {
    console.warn('[AiControl] Failed loading ai_control_state.json, initializing safe OFF defaults:', err);
  }
  cachedControlState = buildDefaultControlState();
  saveAiControlState(cachedControlState);
  return cachedControlState;
}

export function reloadAiControlStateFromDisk(): AiControlState {
  cachedControlState = null;
  return getAiControlState();
}

export function saveAiControlState(state: AiControlState = getAiControlState()): void {
  cachedControlState = state;
  const dir = path.dirname(CONTROL_FILE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${CONTROL_FILE_PATH}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, CONTROL_FILE_PATH);
}

export function appendControlAuditLog(
  state: AiControlState,
  entry: Omit<AiControlAuditEntry, 'id' | 'timestamp'>
): AiControlAuditEntry {
  const rec: AiControlAuditEntry = {
    id: generateId('aictrl'),
    timestamp: new Date().toISOString(),
    actor: sanitizeLogText(entry.actor, 120) || 'system',
    actorRole: entry.actorRole,
    moduleId: sanitizeLogText(entry.moduleId, 60),
    previousState: sanitizeLogText(entry.previousState, 160),
    newState: sanitizeLogText(entry.newState, 160),
    action: sanitizeLogText(entry.action, 100),
    taskId: entry.taskId || null,
    approvalStatus: entry.approvalStatus,
    decision: entry.decision,
    executionResult: sanitizeLogText(entry.executionResult, 240),
    failureReason: entry.failureReason ? sanitizeLogText(entry.failureReason, 240) : null,
  };
  state.auditLogs.unshift(rec);
  if (state.auditLogs.length > 400) {
    state.auditLogs = state.auditLogs.slice(0, 400);
  }
  saveAiControlState(state);
  return rec;
}

const ACTION_REQUIRED_AUTOMATION: Record<string, AiAutomationKey> = {
  backup_restore: 'autoBackupRestore',
  db_reset: 'autoRecovery',
  restore_deleted_records: 'autoBackupRestore',
  recovery_execute: 'autoRecovery',
  config_restore: 'autoConfigRestore',
  apply_repair: 'autoRepair',
  create_tournament: 'autoTournamentGen',
  regenerate_tournament: 'autoTournamentGen',
  refresh_tournament: 'autoTournamentRefresh',
  db_sync: 'autoDbSync',
  maintenance_script: 'autoMaintenance',
  system_restart: 'aiTriggeredRestart',
  scheduled_tick: 'scheduledAiExecution',
  background_worker: 'backgroundAiTasks',
};

const STRICT_OWNER_ONLY_ACTIONS = new Set([
  'backup_restore',
  'db_reset',
  'restore_deleted_records',
  'config_restore',
  'create_tournament',
  'regenerate_tournament',
  'apply_repair',
  'shutdown_change',
  'edit_firestore_rules',
  'system_restart',
]);

/**
 * 7-Step Central Backend AI Execution Permission Gate.
 * Every manual, scheduled, queued, repair, recovery, or relay action must pass through here.
 */
export function evaluateAiExecutionGate(req: AiExecutionGateRequest): AiExecutionGateResult {
  const state = getAiControlState();
  const deptId = normalizeDepartmentId(req.departmentId);
  const dept = state.departments[deptId];
  const prevSummary = `global=${state.globalAutonomousAi ? 'ON' : 'OFF'},dept=${dept.enabled ? 'ON' : 'OFF'}`;

  const block = (
    reason: string,
    status: 'BLOCKED' | 'WAITING_APPROVAL' = 'BLOCKED'
  ): AiExecutionGateResult => {
    const auditEntry = appendControlAuditLog(state, {
      actor: req.actor,
      actorRole: req.actorRole,
      moduleId: deptId,
      previousState: prevSummary,
      newState: status,
      action: `${req.actionType} (${req.executionKind})`,
      taskId: req.taskId || null,
      approvalStatus: status === 'WAITING_APPROVAL' ? 'waiting_approval' : 'rejected',
      decision: status,
      executionResult: status,
      failureReason: reason,
    });
    return {
      allowed: false,
      status,
      departmentId: deptId,
      reason,
      auditEntry,
    };
  };

  // Step 0: AI Immutable Approval Lock Protection (Highest Priority for AI/Automation)
  // Master AI, all 14 AI departments, background workers, and automated repairs are strictly blocked
  // from modifying, repairing, rolling back, or restoring an OWNER_APPROVED_LOCKED configuration.
  const isAiActor =
    req.actorRole === 'ai' ||
    req.executionKind === 'autonomous' ||
    req.executionKind === 'scheduled' ||
    req.executionKind === 'background' ||
    req.executionKind === 'recovery';
  if (
    isAiActor &&
    (req.actionType === 'config_restore' ||
      req.actionType === 'apply_repair' ||
      req.actionType === 'rollback_config' ||
      req.actionType === 'modify_config')
  ) {
    const lockedSnap = state.configHistory.find((s) => s.isOwnerApprovedLocked);
    if (lockedSnap) {
      lockedSnap.rejectedModificationsCount = (lockedSnap.rejectedModificationsCount || 0) + 1;
      saveAiControlState(state);
      return block(
        `AI modification blocked: Configuration v${lockedSnap.version} is OWNER_APPROVED_LOCKED. Master AI and all 14 departments are permanently prohibited from modifying, repairing, or rolling back approved configurations.`
      );
    }
  }

  // Step 1: Check Global AI Switch
  if (!state.globalAutonomousAi) {
    if (req.executionKind !== 'manual_readonly') {
      return block('Global Autonomous AI Switch is OFF — all autonomous, scheduled, background, and recovery operations are blocked.');
    }
    if (!req.isOwnerActor) {
      return block('Global Autonomous AI Switch is OFF — only explicit Project Owner manual read-only diagnostics are permitted.');
    }
  }

  // Step 2: Check Individual AI Department Switch
  if (!dept.enabled) {
    return block(`AI Department "${dept.name}" (${dept.id}) is DISABLED.`);
  }

  // Step 3: Check Specific Automation Control
  const inferredAutoKey = req.automationKey || ACTION_REQUIRED_AUTOMATION[req.actionType] || null;
  if (inferredAutoKey && !state.automations[inferredAutoKey]) {
    return block(
      `Automation control "${AUTOMATION_META[inferredAutoKey].label}" (${inferredAutoKey}) is OFF.`
    );
  }
  if (req.executionKind === 'scheduled' && !state.automations.scheduledAiExecution) {
    return block('Automation control "Scheduled AI Execution" (scheduledAiExecution) is OFF.');
  }
  if (req.executionKind === 'background' && !state.automations.backgroundAiTasks) {
    return block('Automation control "Background AI Tasks" (backgroundAiTasks) is OFF.');
  }
  if (req.executionKind === 'recovery' && !state.automations.autoRecovery) {
    return block('Automation control "Auto-Recovery Systems" (autoRecovery) is OFF — only read-only diagnosis allowed.');
  }
  if (
    (req.actionType === 'backup_restore' || req.actionType === 'restore_deleted_records') &&
    !state.automations.autoRecovery
  ) {
    return block('Auto-Recovery Systems (autoRecovery) is OFF — backup/database restore operations are blocked.');
  }

  // Step 4: Check Task Authorization (AI cannot self-enable, modify rules, or bypass Owner)
  if (req.actorRole === 'ai' && (req.actionType === 'toggle_control' || req.actionType === 'self_restart')) {
    return block('Disabled or active AI modules are strictly forbidden from modifying controls or restarting themselves.');
  }

  // Step 5: Check Capability Scope
  if (
    req.executionKind !== 'owner_approved' &&
    dept.restrictedOperations.includes(req.actionType)
  ) {
    return block(`Operation "${req.actionType}" is restricted for autonomous execution by ${dept.name}.`);
  }
  if (req.capability && !dept.capabilities.includes(req.capability) && req.capability !== 'inspect') {
    return block(`Capability "${req.capability}" is outside ${dept.name} permitted scope.`);
  }

  // Step 6: Check 4-Tier Permission Level & Owner Approval
  const effectiveTier = req.permissionLevel || dept.permissionLevel;
  if (
    (effectiveTier === 'RESTRICTED_OPERATION' || STRICT_OWNER_ONLY_ACTIONS.has(req.actionType)) &&
    req.executionKind !== 'manual_readonly'
  ) {
    if (!req.isOwnerActor || !req.ownerApproved) {
      return block(
        `Restricted operation "${req.actionType}" cannot run autonomously and requires explicit Project Owner approval & re-authentication.`,
        req.executionKind === 'owner_approved' ? 'WAITING_APPROVAL' : 'BLOCKED'
      );
    }
  } else if (effectiveTier === 'OWNER_APPROVED_ACTION' && req.executionKind !== 'manual_readonly') {
    if (!req.ownerApproved) {
      return block(
        `Action "${req.actionType}" requires explicit Owner approval before execution.`,
        'WAITING_APPROVAL'
      );
    }
  }

  // Step 7: Record permitted decision
  const auditEntry = appendControlAuditLog(state, {
    actor: req.actor,
    actorRole: req.actorRole,
    moduleId: deptId,
    previousState: prevSummary,
    newState: 'PERMITTED',
    action: `${req.actionType} (${req.executionKind})`,
    taskId: req.taskId || null,
    approvalStatus: req.ownerApproved ? 'approved' : 'not_required',
    decision: 'PERMITTED',
    executionResult: 'PERMITTED',
    failureReason: null,
  });

  return {
    allowed: true,
    status: 'PERMITTED',
    departmentId: deptId,
    reason: 'All 7 central execution permission checks passed.',
    auditEntry,
  };
}

function recordConfigSnapshot(
  state: AiControlState,
  actor: string,
  reason: string,
  isManualHumanEdit = false
): void {
  state.version += 1;
  state.updatedAt = new Date().toISOString();
  state.updatedBy = actor;
  const deptEnabled = {} as Record<AiDepartmentId, boolean>;
  for (const id of ALL_DEPARTMENT_IDS) {
    deptEnabled[id] = state.departments[id].enabled;
  }
  const snap: AiConfigSnapshot = {
    version: state.version,
    createdAt: state.updatedAt,
    actor,
    reason: sanitizeLogText(reason, 200),
    globalAutonomousAi: state.globalAutonomousAi,
    automations: { ...state.automations },
    departmentEnabledMap: deptEnabled,
    modelEngineProvider: 'local-deterministic',
    isOwnerApprovedLocked: false,
    approvedBy: null,
    approvedAt: null,
    configHash: '',
    rejectedModificationsCount: 0,
    isManualHumanEdit,
  };
  state.configHistory.unshift(snap);
  if (state.configHistory.length > 60) {
    state.configHistory = state.configHistory.slice(0, 60);
  }
}

export function setGlobalAutonomousAi(
  enabled: boolean,
  actor: string,
  actorRole: 'owner' | 'admin' | 'ai' = 'owner',
  isOwnerActor = true
): { ok: boolean; error?: string; state: AiControlState } {
  const state = getAiControlState();
  if (!isOwnerActor || actorRole !== 'owner') {
    appendControlAuditLog(state, {
      actor,
      actorRole,
      moduleId: 'global_ai',
      previousState: `global=${state.globalAutonomousAi}`,
      newState: 'BLOCKED',
      action: `setGlobalAutonomousAi(${enabled})`,
      taskId: null,
      approvalStatus: 'rejected',
      decision: 'BLOCKED',
      executionResult: 'BLOCKED',
      failureReason: 'Only the verified Project Owner may toggle the Global AI Master Switch.',
    });
    return { ok: false, error: 'Only the verified Project Owner may control the Global AI Master Switch.', state };
  }

  const prev = state.globalAutonomousAi;
  state.globalAutonomousAi = Boolean(enabled);
  recordConfigSnapshot(state, actor, `Global AI Switch set to ${enabled ? 'ON' : 'OFF'}`);
  appendControlAuditLog(state, {
    actor,
    actorRole: 'owner',
    moduleId: 'global_ai',
    previousState: prev ? 'ON' : 'OFF',
    newState: enabled ? 'ON' : 'OFF',
    action: 'GLOBAL_AI_SWITCH',
    taskId: null,
    approvalStatus: 'approved',
    decision: 'CONFIG_UPDATED',
    executionResult: `Global Autonomous AI is now ${enabled ? 'ON' : 'OFF'}`,
    failureReason: null,
  });

  if (!enabled) {
    onDisableHook?.('global', 'global', actor);
  }
  saveAiControlState(state);
  return { ok: true, state };
}

export function setAutomationControl(
  key: AiAutomationKey,
  enabled: boolean,
  actor: string,
  actorRole: 'owner' | 'admin' | 'ai' = 'owner',
  isOwnerActor = true
): { ok: boolean; error?: string; state: AiControlState } {
  const state = getAiControlState();
  if (!ALL_AUTOMATION_KEYS.includes(key)) {
    return { ok: false, error: 'Invalid automation control key.', state };
  }
  if (!isOwnerActor || actorRole !== 'owner') {
    appendControlAuditLog(state, {
      actor,
      actorRole,
      moduleId: key,
      previousState: `auto=${state.automations[key]}`,
      newState: 'BLOCKED',
      action: `setAutomationControl(${key}, ${enabled})`,
      taskId: null,
      approvalStatus: 'rejected',
      decision: 'BLOCKED',
      executionResult: 'BLOCKED',
      failureReason: 'Only the verified Project Owner may toggle automation controls.',
    });
    return { ok: false, error: 'Only the verified Project Owner may toggle automation controls.', state };
  }

  const prev = state.automations[key];
  state.automations[key] = Boolean(enabled);
  recordConfigSnapshot(state, actor, `Automation "${key}" set to ${enabled ? 'ON' : 'OFF'}`);
  appendControlAuditLog(state, {
    actor,
    actorRole: 'owner',
    moduleId: key,
    previousState: prev ? 'ON' : 'OFF',
    newState: enabled ? 'ON' : 'OFF',
    action: `AUTOMATION_${key.toUpperCase()}`,
    taskId: null,
    approvalStatus: 'approved',
    decision: 'CONFIG_UPDATED',
    executionResult: `${AUTOMATION_META[key].label} is now ${enabled ? 'ON' : 'OFF'}`,
    failureReason: null,
  });

  if (!enabled) {
    onDisableHook?.('automation', key, actor);
  }
  saveAiControlState(state);
  return { ok: true, state };
}

export function setDepartmentEnabled(
  rawId: AiDepartmentId | AiModuleId | string,
  enabled: boolean,
  actor: string,
  actorRole: 'owner' | 'admin' | 'ai' = 'owner',
  isOwnerActor = true
): { ok: boolean; error?: string; state: AiControlState; departmentId: AiDepartmentId } {
  const state = getAiControlState();
  const deptId = normalizeDepartmentId(rawId);
  const dept = state.departments[deptId];

  if (!isOwnerActor || actorRole !== 'owner') {
    appendControlAuditLog(state, {
      actor,
      actorRole,
      moduleId: deptId,
      previousState: dept.enabled ? 'ON' : 'OFF',
      newState: 'BLOCKED',
      action: `setDepartmentEnabled(${deptId}, ${enabled})`,
      taskId: null,
      approvalStatus: 'rejected',
      decision: 'BLOCKED',
      executionResult: 'BLOCKED',
      failureReason: 'Disabled AI modules or unauthorized actors cannot change module ON/OFF state.',
    });
    return {
      ok: false,
      error: 'Only the verified Project Owner may enable or disable AI departments.',
      state,
      departmentId: deptId,
    };
  }

  const prev = dept.enabled;
  dept.enabled = Boolean(enabled);
  dept.status = computeDepartmentStatus(state, deptId);
  if (!enabled) {
    dept.currentTaskId = null;
  }
  recordConfigSnapshot(state, actor, `Department "${dept.name}" set to ${enabled ? 'ON' : 'OFF'}`);
  appendControlAuditLog(state, {
    actor,
    actorRole: 'owner',
    moduleId: deptId,
    previousState: prev ? 'ON' : 'OFF',
    newState: enabled ? 'ON' : 'OFF',
    action: 'DEPARTMENT_TOGGLE',
    taskId: null,
    approvalStatus: 'approved',
    decision: 'CONFIG_UPDATED',
    executionResult: `${dept.name} is now ${enabled ? 'ON' : 'OFF'}`,
    failureReason: null,
  });

  if (!enabled) {
    onDisableHook?.('department', deptId, actor);
  }
  saveAiControlState(state);
  return { ok: true, state, departmentId: deptId };
}

export function approveAiConfigVersion(
  targetVersion: number,
  actor: string,
  isOwnerActor = true
): { ok: boolean; error?: string; state: AiControlState; snapshot?: AiConfigSnapshot } {
  const state = getAiControlState();
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may approve and permanently lock AI configuration versions.', state };
  }
  const snap = state.configHistory.find((h) => h.version === targetVersion);
  if (!snap) {
    return { ok: false, error: `Configuration version v${targetVersion} not found.`, state };
  }
  if (snap.isOwnerApprovedLocked) {
    return { ok: false, error: `Configuration version v${targetVersion} is already OWNER_APPROVED_LOCKED and permanently immutable.`, state };
  }

  snap.isOwnerApprovedLocked = true;
  snap.approvedBy = actor;
  snap.approvedAt = new Date().toISOString();
  snap.configHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        version: snap.version,
        createdAt: snap.createdAt,
        actor: snap.actor,
        globalAutonomousAi: snap.globalAutonomousAi,
        automations: snap.automations,
        departmentEnabledMap: snap.departmentEnabledMap,
      })
    )
    .digest('hex');
  snap.rejectedModificationsCount = snap.rejectedModificationsCount || 0;

  appendControlAuditLog(state, {
    actor,
    actorRole: 'owner',
    moduleId: 'config_history',
    previousState: `v${targetVersion} (Unlocked/Pending)`,
    newState: `v${targetVersion} (OWNER_APPROVED_LOCKED)`,
    action: 'CONFIG_OWNER_APPROVE_LOCK',
    taskId: null,
    approvalStatus: 'approved',
    decision: 'CONFIG_UPDATED',
    executionResult: `Configuration snapshot v${targetVersion} permanently locked with Owner approval. AI repair, automatic restore, rollback, and manual overwrite on this version are BLOCKED.`,
    failureReason: null,
  });

  saveAiControlState(state);
  return { ok: true, state, snapshot: snap };
}

export function rollbackAiConfigVersion(
  targetVersion: number,
  actor: string,
  isOwnerActor = true
): { ok: boolean; error?: string; state: AiControlState } {
  const state = getAiControlState();
  if (!isOwnerActor) {
    return { ok: false, error: 'Only the verified Project Owner may rollback AI configuration versions.', state };
  }
  const snap = state.configHistory.find((h) => h.version === targetVersion);
  if (!snap) {
    return { ok: false, error: `Configuration version v${targetVersion} not found.`, state };
  }
  if (snap.isOwnerApprovedLocked) {
    snap.rejectedModificationsCount = (snap.rejectedModificationsCount || 0) + 1;
    appendControlAuditLog(state, {
      actor,
      actorRole: 'owner',
      moduleId: 'config_history',
      previousState: `v${targetVersion} (Locked)`,
      newState: `v${targetVersion} (Rejected Rollback Attempt)`,
      action: 'CONFIG_ROLLBACK_BLOCKED',
      taskId: null,
      approvalStatus: 'rejected',
      decision: 'BLOCKED',
      executionResult: `Rollback attempt on OWNER_APPROVED_LOCKED configuration v${targetVersion} was blocked and rejected successfully.`,
      failureReason: 'Configuration is OWNER_APPROVED_LOCKED and permanently immutable.',
    });
    saveAiControlState(state);
    return {
      ok: false,
      error: `Configuration version v${targetVersion} is OWNER_APPROVED_LOCKED and permanently immutable. Rollback, AI repair, and manual overwrite on this version are blocked.`,
      state,
    };
  }

  state.globalAutonomousAi = snap.globalAutonomousAi;
  for (const k of ALL_AUTOMATION_KEYS) {
    state.automations[k] = Boolean(snap.automations[k]);
  }
  for (const id of ALL_DEPARTMENT_IDS) {
    const enabled = snap.departmentEnabledMap[id];
    state.departments[id].enabled = typeof enabled === 'boolean' ? enabled : true;
    state.departments[id].status = computeDepartmentStatus(state, id);
  }

  recordConfigSnapshot(state, actor, `Rolled back AI configuration to v${targetVersion}`);
  appendControlAuditLog(state, {
    actor,
    actorRole: 'owner',
    moduleId: 'config_history',
    previousState: `v${state.version - 1}`,
    newState: `v${state.version} (restored v${targetVersion})`,
    action: 'CONFIG_ROLLBACK',
    taskId: null,
    approvalStatus: 'approved',
    decision: 'CONFIG_UPDATED',
    executionResult: `Restored AI configuration snapshot v${targetVersion}`,
    failureReason: null,
  });

  if (!state.globalAutonomousAi) {
    onDisableHook?.('global', 'global', actor);
  }
  saveAiControlState(state);
  return { ok: true, state };
}

export function recordManualOwnerConfigChange(
  actor: string,
  reason: string,
  changedFiles?: string[]
): { ok: boolean; state: AiControlState; snapshot: AiConfigSnapshot } {
  const state = getAiControlState();
  recordConfigSnapshot(state, actor, reason, true);
  const newSnap = state.configHistory[0];
  appendControlAuditLog(state, {
    actor,
    actorRole: 'owner',
    moduleId: 'config_history',
    previousState: `v${state.version - 1}`,
    newState: `v${state.version} (Manual Dev Edit)`,
    action: 'MANUAL_OWNER_CONFIG_CHANGE',
    taskId: null,
    approvalStatus: 'waiting_approval',
    decision: 'CONFIG_UPDATED',
    executionResult: `Manual Owner/developer change registered: ${reason}. Files: ${changedFiles?.join(', ') || 'N/A'}. New version created; prior approved versions remain preserved & locked.`,
    failureReason: null,
  });
  saveAiControlState(state);
  return { ok: true, state, snapshot: newSnap };
}

export function computeDepartmentStatus(
  state: AiControlState,
  deptId: AiDepartmentId,
  waitingApprovalsCount = 0
): AiDepartmentStatus {
  const dept = state.departments[deptId];
  if (!dept.enabled) return 'DISABLED';
  if (!state.globalAutonomousAi) return 'PAUSED';
  if (dept.healthStatus === 'error') return 'ERROR';
  if (waitingApprovalsCount > 0) return 'WAITING FOR APPROVAL';
  return 'ACTIVE';
}

export function recordDepartmentExecutionOutcome(
  deptId: AiDepartmentId,
  outcome: {
    ok: boolean;
    summary: string;
    durationMs: number;
    findingsCount?: number;
    testsPassed?: number;
    testsFailed?: number;
    errorMessage?: string | null;
  }
): void {
  const state = getAiControlState();
  const dept = state.departments[deptId];
  if (!dept) return;
  const nowIso = new Date().toISOString();
  dept.lastExecutionAt = nowIso;
  dept.lastResult = sanitizeLogText(outcome.summary, 240);
  dept.lastDurationMs = outcome.durationMs;
  dept.executionsCount = (dept.executionsCount || 0) + 1;

  const pm = dept.performanceMetrics || createDefaultPerformanceMetrics();
  const prevTotal = pm.totalRuns;
  pm.totalRuns += 1;
  if (outcome.ok) {
    pm.successfulRuns += 1;
    dept.healthStatus = 'healthy';
  } else {
    pm.failedRuns += 1;
    dept.errorCount += 1;
    dept.errorsCount = dept.errorCount;
    dept.healthStatus = 'error';
    pm.lastErrorAt = nowIso;
    pm.lastErrorMessage = sanitizeLogText(outcome.errorMessage || outcome.summary, 220);
  }
  pm.avgDurationMs =
    prevTotal === 0
      ? Math.max(0, Math.round(outcome.durationMs))
      : Math.round((pm.avgDurationMs * prevTotal + Math.max(0, outcome.durationMs)) / pm.totalRuns);
  pm.successRatePct = Math.round((pm.successfulRuns / pm.totalRuns) * 100);
  if (typeof outcome.findingsCount === 'number' && outcome.findingsCount > 0) {
    pm.verifiedFindingsTotal += outcome.findingsCount;
  }
  if (typeof outcome.testsPassed === 'number') {
    pm.testsPassedCount += Math.max(0, outcome.testsPassed);
  }
  if (typeof outcome.testsFailed === 'number') {
    pm.testsFailedCount += Math.max(0, outcome.testsFailed);
  }
  pm.measuredAt = nowIso;
  dept.performanceMetrics = pm;

  dept.status = computeDepartmentStatus(state, deptId);
  saveAiControlState(state);
}
