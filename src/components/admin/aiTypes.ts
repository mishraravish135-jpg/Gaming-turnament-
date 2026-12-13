export type AiDepartmentId =
  | 'guardian'
  | 'security'
  | 'bug_detection'
  | 'auto_repair'
  | 'system_monitoring'
  | 'database'
  | 'research'
  | 'analysis'
  | 'development'
  | 'testing'
  | 'tournament_mgmt'
  | 'player_reg'
  | 'emergency_response'
  | 'learning';

export type AiModuleId =
  | AiDepartmentId
  | 'master_ai'
  | 'assistant'
  | 'tournament_ai'
  | 'registration_ai'
  | 'match_ai'
  | 'security_ai'
  | 'bug_ai'
  | 'firebase_ai'
  | 'performance_ai'
  | 'improvement_ai'
  | 'repair_engineer'
  | 'system_guardian';

export type AiAutomationKey =
  | 'autoRecovery'
  | 'autoBackupRestore'
  | 'autoRepair'
  | 'autoConfigRestore'
  | 'autoTournamentGen'
  | 'autoTournamentRefresh'
  | 'backgroundAiTasks'
  | 'scheduledAiExecution'
  | 'autoDbSync'
  | 'autoMaintenance'
  | 'aiTriggeredRestart';

export type AiPermissionLevel =
  | 'READ_ONLY'
  | 'RECOMMENDATION'
  | 'OWNER_APPROVED_ACTION'
  | 'RESTRICTED_OPERATION';

export type AiDepartmentStatus =
  | 'ACTIVE'
  | 'DISABLED'
  | 'PAUSED'
  | 'BLOCKED'
  | 'ERROR'
  | 'WAITING FOR APPROVAL';

export type AiErrorFeature =
  | 'admin_login'
  | 'registration_popup'
  | 'firebase_owner'
  | 'navigation'
  | 'payments'
  | 'database'
  | 'api'
  | 'ui'
  | 'other';

export type AiTaskPriority = 'critical' | 'high' | 'normal' | 'low';

export interface AiAutomationMetaItem {
  key: AiAutomationKey | (string & {});
  label: string;
  description: string;
  risk: 'low' | 'medium' | 'high' | 'critical';
  category: 'recovery' | 'operations';
  riskLevel?: 'normal' | 'high' | 'restricted';
}

export interface AiDepartmentPerformanceMetrics {
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  successRatePct: number;
  avgDurationMs: number;
  verifiedFindingsTotal: number;
  testsPassedCount: number;
  testsFailedCount: number;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  measuredAt: string | null;
}

export interface AiDepartmentState {
  id: AiDepartmentId;
  name: string;
  role: string;
  systemInstructions?: string;
  taskPlannerTemplate?: string[];
  allowedTools?: string[];
  specializationFocus?: string;
  enabled: boolean;
  permissionLevel: AiPermissionLevel;
  executionMode:
    | 'Read-Only'
    | 'Recommendation'
    | 'Owner-Approved'
    | 'Restricted'
    | 'manual'
    | 'autonomous'
    | 'scheduled'
    | 'approval_required';
  status: AiDepartmentStatus;
  healthStatus: 'healthy' | 'degraded' | 'offline' | 'warning' | 'error';
  lastExecutionAt: string | null;
  lastResult: string | null;
  lastDurationMs?: number | null;
  currentTaskId?: string | null;
  pendingTaskCount?: number;
  pendingTasks: number;
  errorCount?: number;
  errorsCount: number;
  executionsCount: number;
  performanceMetrics?: AiDepartmentPerformanceMetrics;
  capabilities: string[];
  autonomousCapabilities?: string[];
  restrictedOperations?: string[];
  dependencies: AiDepartmentId[];
}

export interface AiControlAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: 'owner' | 'admin' | 'ai' | 'system';
  moduleId?: string;
  module?: AiDepartmentId | 'master_ai' | 'control_center' | AiAutomationKey | string;
  action: string;
  taskId?: string | null;
  approvalStatus?: 'approved' | 'rejected' | 'not_required' | 'waiting_approval';
  decision: 'PERMITTED' | 'BLOCKED' | 'WAITING_APPROVAL' | 'CONFIG_UPDATED' | 'MODIFIED';
  previousState: string;
  newState: string;
  executionResult?: string;
  failureReason?: string | null;
  reason?: string;
}

export interface AiConfigSnapshot {
  version: number;
  createdAt: string;
  actor?: string;
  createdBy?: string;
  reason?: string;
  summary?: string;
  globalAutonomousAi: boolean;
  automations: Record<string, boolean>;
  departmentEnabledMap: Record<AiDepartmentId, boolean>;
  modelEngineProvider?: 'local-deterministic' | 'external-adapter';
  isOwnerApprovedLocked?: boolean;
  approvedBy?: string | null;
  approvedAt?: string | null;
  configHash?: string;
  rejectedModificationsCount?: number;
  isManualHumanEdit?: boolean;
}

export interface AiTaskQueueItem {
  id: string;
  missionId: string | null;
  departmentId: AiDepartmentId;
  title: string;
  actionType: string;
  executionKind: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' | 'recovery' | 'owner_approved';
  automationKey: AiAutomationKey | null;
  permissionLevel: AiPermissionLevel;
  priority: AiTaskPriority;
  status: 'queued' | 'paused' | 'running' | 'blocked' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';
  requiresReauthorization: boolean;
  ownerApproved: boolean;
  approvedBy: string | null;
  createdAt: string;
  createdBy: string;
  scheduledFor: string | null;
  startedAt: string | null;
  completedAt: string | null;
  retryCount: number;
  maxRetries: number;
  resultSummary: string | null;
  decisionReason: string | null;
  approvalStatus: 'not_required' | 'waiting_approval' | 'approved' | 'rejected';
}

export type AiMemoryLayerName =
  | 'working'
  | 'episodic'
  | 'knowledge'
  | 'procedural'
  | 'feedback';

export interface AiDepartmentMemoryEntry {
  id: string;
  timestamp: string;
  recordedAt?: string;
  key: string;
  summary: string;
  accuracyTag: 'verified' | 'advisory' | 'anomaly';
  layer?: AiMemoryLayerName;
  sourceRef?: string;
  version?: number;
  confidence?: number;
  writtenBy?: string;
}

export interface AiMemoryLayerSnapshot {
  layer: AiMemoryLayerName;
  entryCount: number;
  maxEntries: number;
  sizeBytes: number;
  integrityHash: string;
  updatedAt: string;
  entries: AiDepartmentMemoryEntry[];
}

export interface AiDepartmentMemorySummary {
  departmentId: AiDepartmentId;
  schemaVersion?: number;
  updatedAt: string;
  entryCount: number;
  sizeBytes: number;
  integrityHash: string;
  entries: AiDepartmentMemoryEntry[];
  layers?: Record<AiMemoryLayerName, AiMemoryLayerSnapshot>;
}

export interface AiRelayMessage {
  messageId: string;
  taskId?: string;
  timestamp: string;
  senderAi: AiDepartmentId | 'master_ai';
  receiverAi: AiDepartmentId | 'master_ai';
  missionId: string;
  priority: AiTaskPriority;
  category:
    | 'diagnostic'
    | 'verification'
    | 'alert'
    | 'coordination'
    | 'repair'
    | 'recovery'
    | 'research'
    | 'learning';
  messageType?: string;
  evidence: string;
  evidenceRefs?: string[];
  payloadSummary: string;
  verificationStatus: 'Verified' | 'Rejected';
  permissionStatus: 'Permitted' | 'Blocked';
  deliveryStatus: 'Delivered' | 'Dropped' | 'Paused' | 'Timed Out' | 'Failed';
  responseStatus: 'Responded' | 'Pending' | 'Rejected' | 'Timed Out';
  executionStatus?: 'Completed' | 'Failed' | 'Blocked' | 'Timed Out' | 'Pending';
  resultSummary?: string | null;
  failureReason?: string | null;
  retryCount?: number;
  maxRetries?: number;
  timeoutAt?: string | null;
  timedOut?: boolean;
  loopHops: number;
  loopDetected: boolean;
  duplicateBlocked: boolean;
  conflictDetected: boolean;
  reason: string;
}

export interface AiMasterPlanStep {
  stepNumber: number;
  title: string;
  departmentId: AiDepartmentId;
  priority: AiTaskPriority;
  dependsOnSteps: number[];
  purpose: string;
  status: 'planned' | 'running' | 'completed' | 'failed' | 'blocked' | 'skipped';
  outputSummary: string | null;
  durationMs: number | null;
  relayMessageId?: string | null;
}

export interface AiMasterSelfEvaluation {
  evaluatedAt: string;
  missionId: string;
  departmentsTargeted: number;
  departmentsSucceeded: number;
  departmentsFailed: number;
  departmentsDisabled: number;
  conflictsDetected: number;
  relayVerifiedCount: number;
  relayBlockedOrFailedCount: number;
  confidencePct: number;
  errorAnalysis: string[];
  nextRecommendedAction: string;
}

export interface AiMasterMission {
  id: string;
  title: string;
  objective: string;
  requestedBy: string;
  createdAt: string;
  updatedAt: string;
  stage: 'Suggested' | 'Approved' | 'Executing' | 'Completed' | 'Failed' | 'Blocked';
  targetDepartments: AiDepartmentId[];
  planSteps?: AiMasterPlanStep[];
  selfEvaluation?: AiMasterSelfEvaluation | null;
  suggestions: string[];
  approvedActions: string[];
  executedActions: string[];
  conflictFindings: string[];
  departmentReports: {
    departmentId: AiDepartmentId;
    summary: string;
    findingsCount: number;
    criticalCount: number;
    status: string;
  }[];
  decisionNotes: string;
}

export interface AiResearchPlan {
  objective: string;
  normalizedTopic: string;
  subQuestions: string[];
  missingInformation: string[];
  searchQueries: string[];
  sourceTypes: string[];
}

export interface AiResearchSource {
  id: string;
  title: string;
  url: string;
  host: string;
  provider:
    | 'duckduckgo'
    | 'wikipedia'
    | 'liquipedia'
    | 'bing_news'
    | 'wikidata'
    | 'stackexchange'
    | 'openalex'
    | 'direct_fetch'
    | 'custom_api';
  publicationDate: string | null;
  retrievedAt: string;
  fetchOk: boolean;
  httpStatus: number | null;
  excerpt: string;
  extractedFacts: string[];
  errorMessage: string | null;
}

export interface AiResearchFinding {
  claim: string;
  verificationStatus: 'Confirmed Multi-Source' | 'Single Source' | 'Conflicting' | 'Assumption / Unverified';
  confidencePct: number;
  supportingSourceIds: string[];
  evidenceSummary: string;
}

export interface AiResearchRecommendedSolution {
  id: string;
  title: string;
  summary: string;
  benefits: string[];
  risks: string[];
  requiredChanges: string[];
  requiresOwnerApproval: boolean;
}

export interface AiResearchCollectedItem {
  sourceId: string;
  title: string;
  url: string;
  host: string;
  retrievedAt: string;
  summary: string;
  factCount: number;
}

export interface AiResearchUnverifiedItem {
  claim: string;
  reason: string;
  sourceIds: string[];
}

export interface AiResearchReport {
  id: string;
  topic: string;
  topicCategory?: string;
  requestedBy: string;
  createdAt: string;
  startedAt?: string;
  completedAt: string;
  durationMs: number;
  status: 'Completed' | 'Failed' | 'Blocked' | 'Partial';
  providerUsed: string;
  plan: AiResearchPlan;
  sources: AiResearchSource[];
  collectedDataItems?: AiResearchCollectedItem[];
  findings: AiResearchFinding[];
  verifiedFindings?: string[];
  unverifiedOrDuplicateFindings?: AiResearchUnverifiedItem[];
  supportingEvidence: string[];
  conflictingInformation: string[];
  confidenceLevel: 'High' | 'Medium' | 'Low' | 'Unverified';
  confidenceScorePct: number;
  unknowns: string[];
  automaticAnalysis?: string;
  importantDiscoveries?: string[];
  identifiedProblems?: string[];
  opportunities?: string[];
  recommendedSolutions?: AiResearchRecommendedSolution[];
  recommendations: string[];
  errorMessage: string | null;
  relayMessageId: string | null;
  masterRelayDelivery?: {
    relayMessageId: string | null;
    deliveredAt: string;
    status: 'Delivered' | 'Rejected' | 'Blocked' | 'Not Available';
    receiverAi: 'master_ai';
  };
  memoryRecordId: string | null;
  promptInjectionFilteredCount?: number;
}

export interface AiTopicKnowledgeEntry {
  topicKey: string;
  title: string;
  summary: string;
  confirmedFacts: string[];
  sourceUrls: string[];
  confidenceScorePct: number;
  lastUpdatedAt: string;
  reportIds: string[];
  revisionCount: number;
}

export interface AiSelfImprovementCycle {
  id: string;
  createdAt: string;
  updatedAt: string;
  initiatedBy: string;
  departmentId: AiDepartmentId;
  targetArea: string;
  currentStage: 'Observe' | 'Analyze' | 'Plan' | 'Execute' | 'Test' | 'Evaluate' | 'Report';
  status:
    | 'Sandbox Passed · Awaiting Owner Approval'
    | 'Sandbox Failed'
    | 'Blocked Policy Violation'
    | 'Owner Approved';
  blockedReason: string | null;
  protectedBoundaryVerified: boolean;
  observations: string[];
  analysis: string;
  planSummary: string;
  sandboxTestPassed: boolean;
  sandboxTestOutput: string;
  beforeMetrics: Record<string, number | string>;
  afterMetrics: Record<string, number | string>;
  evaluationSummary: string;
  ownerApprovedBy: string | null;
  ownerApprovedAt: string | null;
}

export interface AiModelEngineState {
  activeEngine: 'local-deterministic' | 'external-adapter';
  externalProviderName: string;
  externalEndpointUrl: string;
  externalModelName: string;
  externalConfigured: boolean;
  hasCredentials: boolean;
  apiKeyPreview: string;
  connectionVerified: boolean;
  externalStatus:
    | 'Unconfigured'
    | 'Credentials Required'
    | 'Configured · Untested'
    | 'Configured'
    | 'Verified Active'
    | 'Connection Failed'
    | 'Rate Limited'
    | 'Failed'
    | 'Error';
  lastTestedAt: string | null;
  lastTestResult: string | null;
  rateLimitPerMinute: number;
  callsLastMinute: number;
  totalCalls: number;
  totalTokensEstimated: number;
  estimatedCostUsd: number;
  totalFailures: number;
  lastCallAt: string | null;
  lastError: string | null;
}

export interface AiMemoryBackupManifest {
  id: string;
  createdAt: string;
  createdBy: string;
  label: string;
  sizeBytes: number;
  sha256: string;
}

export interface AiModuleStatusInfo {
  id: AiModuleId;
  name: string;
  role: string;
  status: 'Operational' | 'Degraded' | 'Configuration Required';
  deterministicReady: boolean;
  aiSynthesisReady: boolean;
  lastRunAt: string | null;
  lastStatus: 'ok' | 'warning' | 'error' | null;
  lastSummary: string | null;
}

export interface AiCapturedError {
  id: string;
  timestamp: string;
  source: 'frontend' | 'backend' | 'firebase' | 'api';
  feature: AiErrorFeature;
  message: string;
  stack: string | null;
  url: string | null;
  statusCode: number | null;
  occurrences: number;
  lastSeenAt: string;
  resolved: boolean;
}

export interface AiRepairPatchHunk {
  filePath: string;
  findText: string;
  replaceText: string;
  rationale: string;
}

export interface AiIsolationTestResult {
  ranAt: string;
  passed: boolean;
  checkType: string;
  checks: { name: string; passed: boolean; output: string }[];
  summary: string;
}

export interface AiGuardianReview {
  reviewedAt: string;
  verdict: 'Approved' | 'Rejected' | 'Review Required';
  modelUsed: string | null;
  aiVerified: boolean;
  securityRisks: string[];
  sideEffects: string[];
  testEvaluation: string;
  conflictingFindings: string[];
  explanation: string;
  independentAnalysis: string;
}

export interface AiRepairProposal {
  id: string;
  createdAt: string;
  updatedAt: string;
  createdByAdminEmail: string;
  title: string;
  affectedFeature: AiErrorFeature;
  errorId?: string | null;
  sourceFiles: string[];
  rootCause: string;
  explanation: string;
  testingPlan: string;
  codePatch: AiRepairPatchHunk[];
  checkpointId: string;
  isolationTestResult: AiIsolationTestResult;
  guardianReview: AiGuardianReview | null;
  approvalStatus:
    | 'Awaiting Guardian'
    | 'Awaiting Admin Approval'
    | 'Guardian Rejected'
    | 'Approved & Applied'
    | 'Admin Rejected'
    | 'Rolled Back'
    | 'Apply Failed & Rolled Back';
  adminDecisionBy?: string;
  adminDecisionAt?: string;
  adminDecisionNote?: string;
  manualReviewedBy?: string;
  manualReviewedAt?: string;
  appliedAt?: string;
  rolledBackAt?: string;
  finalTestResult?: { ranAt: string; passed: boolean; output: string };
  failureCount: number;
}

export interface AiAlertItem {
  id: string;
  dedupeKey: string;
  severity: 'critical' | 'warning' | 'info';
  category: string;
  title: string;
  message: string;
  createdAt: string;
  acknowledged: boolean;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string | null;
}

export interface AiSystemLogEntry {
  id: string;
  timestamp: string;
  module: AiModuleId;
  eventType: string;
  actor: string;
  summary: string;
  details: string;
  modelUsed?: string;
  durationMs?: number;
  status: 'ok' | 'warning' | 'error';
}

export interface AiDashboardSnapshot {
  generatedAt: string;
  apiStatus: {
    configured: boolean;
    model: string;
    statusText: string;
  };
  controlCenter: {
    version: number;
    updatedAt: string;
    updatedBy: string;
    globalAutonomousAi: boolean;
    automations: Record<string, boolean>;
    automationMeta: AiAutomationMetaItem[];
    departments: AiDepartmentState[];
    configHistory: AiConfigSnapshot[];
    auditLogs: AiControlAuditEntry[];
  };
  masterAi: {
    missions: AiMasterMission[];
    relayMessages: AiRelayMessage[];
  };
  research?: {
    reports: AiResearchReport[];
    topicKnowledge: AiTopicKnowledgeEntry[];
    totalReports: number;
    failedReports: number;
    searchApiConfigured: boolean;
  };
  selfImprovementCycles?: AiSelfImprovementCycle[];
  infrastructure: {
    taskQueue: AiTaskQueueItem[];
    schedulerRunning: boolean;
    schedulerIntervalSeconds: number;
    lastSchedulerTickAt: string | null;
    lastSchedulerOutcome: string | null;
    modelEngine: AiModelEngineState;
    departmentMemories: AiDepartmentMemorySummary[];
    memoryBackups: AiMemoryBackupManifest[];
  };
  guardianMonitoring: {
    guardianActive: boolean;
    modulesOperational: number;
    totalModules: number;
    recentApiErrors: number;
    unresolvedRuntimeErrors: number;
    pendingProposalsCount: number;
    failedRepairAttempts: number;
    unacknowledgedAlerts: number;
  };
  lastDetectedError: AiCapturedError | null;
  modules: AiModuleStatusInfo[];
  capturedErrors: AiCapturedError[];
  repairProposals: AiRepairProposal[];
  alerts: AiAlertItem[];
  logs: AiSystemLogEntry[];
  guardianSecurityBriefing?: {
    checkedAt: string;
    overallPosture: 'Healthy' | 'Attention Required' | 'Critical Alert';
    autonomousMutationsAllowed: false;
    vaultStatus: 'healthy' | 'initialized' | 'corrupted' | 'replaced' | 'missing';
    auditChainStatus: 'VERIFIED' | 'ACTIVE_VERIFIED_LEGACY_UNVERIFIABLE' | 'TAMPER_DETECTED';
    integrityDriftCount: number;
    untrackedIntegrityFiles: number;
    duplicateAlertsCount: number;
    ownerAuthAnomaly: boolean;
    ownerAuthSummary: string;
    departmentSignals: {
      departmentId: string;
      status: string;
      severity: 'info' | 'warning' | 'critical';
      summary: string;
    }[];
    escalationsToOwner: string[];
  };
}

export interface AiModuleAnalysisResult {
  advisoryOnly: true;
  moduleId: AiModuleId;
  moduleName: string;
  generatedAt: string;
  durationMs: number;
  metrics: Record<string, string | number | boolean>;
  findings: { id: string; severity: 'critical' | 'warning' | 'info'; title: string; detail: string }[];
  recommendations: string[];
  aiAvailable: boolean;
  aiStatusMessage: string;
  aiSummary: string | null;
  modelUsed: string | null;
  blocked?: boolean;
  gateReason?: string;
}

export interface AiAskResponse {
  advisoryOnly: true;
  aiAvailable: boolean;
  aiStatusMessage: string;
  answer: string | null;
  deterministicHighlights: string[];
  modelUsed: string | null;
  blocked?: boolean;
}

export type AiOperationalLiveStatus =
  | 'Working'
  | 'Idle'
  | 'Researching'
  | 'Analyzing'
  | 'Waiting for Approval'
  | 'Completed'
  | 'Failed'
  | 'Offline';

export interface AiCollectedDataRecord {
  id: string;
  aiId: AiDepartmentId | 'master_ai';
  source: string;
  sourceType: 'database' | 'web_url' | 'api_endpoint' | 'system_log' | 'relay_message' | 'memory' | 'user_input';
  summary: string;
  recordedAt: string;
}

export interface AiCodeChangeLedgerItem {
  id: string;
  timestamp: string;
  aiId: string;
  actor: string;
  changeType: 'repair_patch' | 'config_version' | 'manual_human_edit' | 'self_improve_cycle';
  title: string;
  modifiedFiles: string[];
  beforeSnapshot: string;
  afterSnapshot: string;
  approvalStatus: string;
  lockedImmutable: boolean;
}

export interface AiAgentWindowMetrics {
  windowLabel: string;
  tasksTotal: number;
  completedTasks: number;
  pendingTasks: number;
  failedTasks: number;
  taskSummaries: string[];
  codeChangesCount: number;
  modifiedFiles: string[];
  configChangesCount: number;
  collectedDataCount: number;
  collectedDataSources: string[];
  collectedDataSummaries: string[];
  researchRecordsCount: number;
  memoryRecordsSaved: number;
  decisionsMadeCount: number;
  problemsFoundCount: number;
  reportsToOtherAisCount: number;
  reportsToMasterAiCount: number;
}

export interface AiAgentFullActivityReport {
  aiId: AiDepartmentId | 'master_ai';
  aiName: string;
  department: string;
  enabled: boolean;
  liveStatus: AiOperationalLiveStatus;
  bootOnTime: string | null;
  lastActiveTime: string | null;
  recentWindow: AiAgentWindowMetrics;
  historical: AiAgentWindowMetrics;
  memoryItemsPreview: string[];
  decisionsPreview: string[];
  problemsFoundPreview: string[];
}

export interface AiProblemSolutionOption {
  id: string;
  title: string;
  approachSummary: string;
  rootCause: string;
  benefits: string[];
  risks: string[];
  requiredChanges: string[];
  protectedAreaTouched: boolean;
  requiresOwnerApproval: true;
}

export interface AiProblemTicket {
  id: string;
  problemSignature: string;
  sourceEventId: string | null;
  detectedByAi: AiDepartmentId | 'master_ai' | 'guardian' | 'owner';
  sourceCategory: 'runtime_error' | 'security_incident' | 'critical_finding' | 'manual_trigger';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  affectedModules: string[];
  status:
    | 'Queued'
    | 'Researching'
    | 'Solution Relayed'
    | 'Waiting for Approval'
    | 'Approved'
    | 'Rejected'
    | 'Resolved'
    | 'Failed';
  detectedAt: string;
  updatedAt: string;
  internalQueueTaskId: string;
  relayToResearchMessageId: string | null;
  relayToMasterMessageId: string | null;
  linkedResearchReportId: string | null;
  rootCauseAnalysis: string | null;
  solutions: AiProblemSolutionOption[];
  masterRecommendation: string | null;
  masterDecisionId: string | null;
  approvalStatus: 'Pending' | 'Waiting for Approval' | 'Approved' | 'Rejected';
  ownerDecisionBy: string | null;
  ownerDecisionAt: string | null;
  ownerDecisionNote: string | null;
  failureReason: string | null;
}

export interface AiMasterDecisionRecord {
  id: string;
  timestamp: string;
  summary: string;
  decisionType: string;
  status: 'Waiting for Approval' | 'Approved' | 'Rejected' | 'Advisory';
  relatedProblemId?: string | null;
  relatedResearchId?: string | null;
  rationale: string;
  actor: string;
}

export interface AiOwnerInstructionRecord {
  id: string;
  createdAt: string;
  author: string;
  title: string;
  instruction: string;
  targetScope: string;
  active: boolean;
}

export interface AiMasterChatAttachment {
  type: 'research_report' | 'problem_ticket' | 'solution' | 'department_report' | 'activity_window';
  id: string;
  title: string;
  subtitle: string;
  status: string;
}

export interface AiMasterChatMessage {
  id: string;
  role: 'owner' | 'master_ai';
  actor: string;
  message: string;
  timestamp: string;
  modelUsed: string;
  externalModelStatus: 'Connected' | 'Not Connected';
  attachments: AiMasterChatAttachment[];
  actionDispatched?: string | null;
  requiresOwnerApproval?: boolean;
  redactedSecretsCount: number;
}

export interface AiCrossReadPermissionResult {
  allowed: boolean;
  requesterAi: string;
  targetAi: string;
  reason: string;
  timestamp: string;
  entriesCount: number;
}

export interface AiKnowledgeCenterSnapshot {
  sharedKnowledge: {
    id: string;
    key: string;
    title: string;
    summary: string;
    source: string;
    aiId: string;
    timestamp: string;
    confidencePct?: number;
  }[];
  researchHistory: AiResearchReport[];
  problemHistory: AiProblemTicket[];
  solutionHistory: (AiProblemSolutionOption & { problemId: string; problemTitle: string; createdAt: string })[];
  masterDecisions: AiMasterDecisionRecord[];
  ownerInstructions: AiOwnerInstructionRecord[];
  communicationHistory: AiRelayMessage[];
  duplicateGroups: { normalizedKey: string; count: number; aiIds: string[]; sampleSummary: string }[];
  crossReadAudit: AiCrossReadPermissionResult[];
}

export interface AiPerformanceAnalyticsEntry {
  aiId: AiDepartmentId | 'master_ai';
  aiName: string;
  enabled: boolean;
  liveStatus: AiOperationalLiveStatus;
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  successRatePct: number;
  avgDurationMs: number;
  reliabilityStatus: 'Healthy' | 'Degraded' | 'Offline' | 'Not Available';
  lastActiveTime: string | null;
}

export interface AiIntelligenceHubOverview {
  generatedAt: string;
  serverBootTime: string;
  windowMinutes: number;
  cutoffTimestamp: string;
  externalAiStatus: 'Connected' | 'Not Connected';
  searchApiStatus: 'Configured' | 'Not Connected (Public Search Fallback)';
  activityReports: AiAgentFullActivityReport[];
  collectedDataRecords: AiCollectedDataRecord[];
  codeChangeHistory: AiCodeChangeLedgerItem[];
  problemTickets: AiProblemTicket[];
  internalResearchQueue: AiProblemTicket[];
  knowledgeCenter: AiKnowledgeCenterSnapshot;
  performanceAnalytics: AiPerformanceAnalyticsEntry[];
  chatHistory: AiMasterChatMessage[];
}

