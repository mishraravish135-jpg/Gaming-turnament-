import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Brain,
  Bug,
  CheckCircle2,
  Code2,
  Cpu,
  FileWarning,
  Globe,
  HardDrive,
  Info,
  Lock,
  MessageSquare,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { AdminApiError, adminApiFetch } from '../../lib/api';
import type { AdminAccountInfo } from '../../types';
import { AiControlCenterTab } from './AiControlCenterTab';
import { AiDepartmentsTab } from './AiDepartmentsTab';
import { AiInfrastructureTab } from './AiInfrastructureTab';
import { AiLiveActivityAnalyticsTab } from './AiLiveActivityAnalyticsTab';
import { AiMasterChatTab } from './AiMasterChatTab';
import { AiMemoryTab } from './AiMemoryTab';
import { AiProblemCenterTab } from './AiProblemCenterTab';
import { AiRelayAuditTab } from './AiRelayAuditTab';
import { AiResearchTab } from './AiResearchTab';
import { normalizeAiDashboardSnapshot } from './aiNormalizers';
import type {
  AiAskResponse,
  AiAutomationKey,
  AiCapturedError,
  AiCrossReadPermissionResult,
  AiDashboardSnapshot,
  AiDepartmentId,
  AiDepartmentMemoryEntry,
  AiErrorFeature,
  AiIntelligenceHubOverview,
  AiMasterChatAttachment,
  AiMemoryLayerName,
  AiModuleAnalysisResult,
  AiProblemTicket,
  AiRepairProposal,
  AiResearchReport,
  AiSelfImprovementCycle,
  AiTaskPriority,
} from './aiTypes';

interface SectionAiProps {
  currentAdmin: AdminAccountInfo;
  onOpenReauth: () => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

type Section21Tab =
  | 'control'
  | 'live_activity'
  | 'problem_center'
  | 'master_chat'
  | 'departments'
  | 'research'
  | 'memory'
  | 'repairs'
  | 'relay_audit'
  | 'infrastructure';

export function SectionAiIntelligence({
  currentAdmin,
  onOpenReauth,
  onNotify,
  onError,
}: SectionAiProps) {
  const [activeTab, setActiveTab] = useState<Section21Tab>('control');
  const [dashboard, setDashboard] = useState<AiDashboardSnapshot | null>(null);
  const [overview, setOverview] = useState<AiIntelligenceHubOverview | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [windowMinutes, setWindowMinutes] = useState<10 | 15>(15);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);
  const [blockedNotice, setBlockedNotice] = useState<string | null>(null);

  // Repair Proposal Draft Form
  const [draftFeature, setDraftFeature] = useState<AiErrorFeature>('ui');
  const [draftIssue, setDraftIssue] = useState('');
  const [draftTargetFile, setDraftTargetFile] = useState('');
  const [draftFindText, setDraftFindText] = useState('');
  const [draftReplaceText, setDraftReplaceText] = useState('');
  const [showCustomPatchFields, setShowCustomPatchFields] = useState(false);

  // Sandbox Self-Improvement Form
  const [improveDept, setImproveDept] = useState<AiDepartmentId>('development');
  const [improveTarget, setImproveTarget] = useState('');

  const loadOverview = useCallback(async (mins: 10 | 15 = windowMinutes) => {
    setLoadingOverview(true);
    try {
      const res = await adminApiFetch<{ overview: AiIntelligenceHubOverview }>(
        `/api/owner/ai/intelligence/overview?windowMinutes=${mins}`
      );
      setOverview(res.overview);
    } catch {
      // Do not shadow primary dashboard errors; leave overview null if unauthorized
    } finally {
      setLoadingOverview(false);
    }
  }, [windowMinutes]);

  const loadDashboard = useCallback(async () => {
    try {
      const snap = await adminApiFetch<AiDashboardSnapshot>('/api/owner/ai/control');
      setDashboard(normalizeAiDashboardSnapshot(snap));
    } catch (e) {
      onError(e, 'Failed to load Owner AI Control Center & Ecosystem dashboard.');
    } finally {
      setLoadingDash(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadDashboard();
    void loadOverview(windowMinutes);
  }, [loadDashboard, loadOverview, windowMinutes]);

  const handleControlError = (err: unknown, fallback: string) => {
    if (err instanceof AdminApiError && err.status === 423) {
      setBlockedNotice(err.message);
      return;
    }
    onError(err, fallback);
  };

  // ---------------- CONTROL CENTER HANDLERS ----------------
  const handleToggleGlobal = async (enabled: boolean) => {
    setActionBusy('global_switch');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/global-switch', {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(
        enabled
          ? 'Global Autonomous AI Switch enabled by Owner.'
          : 'Global Autonomous AI Switch turned OFF — all autonomous, background & recovery AI operations paused.'
      );
    } catch (e) {
      handleControlError(e, 'Failed to update Global AI Master Switch.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleAutomation = async (key: AiAutomationKey | string, enabled: boolean) => {
    setActionBusy(`auto:${key}`);
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/automations/${encodeURIComponent(key)}`,
        {
          method: 'POST',
          body: JSON.stringify({ enabled }),
        }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Automation control "${key}" turned ${enabled ? 'ON' : 'OFF'}.`);
    } catch (e) {
      handleControlError(e, `Failed to update automation "${key}".`);
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleDepartment = async (deptId: AiDepartmentId, enabled: boolean) => {
    setActionBusy(`dept:${deptId}`);
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/departments/${encodeURIComponent(deptId)}/toggle`,
        {
          method: 'POST',
          body: JSON.stringify({ enabled }),
        }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Department "${deptId}" turned ${enabled ? 'ON' : 'OFF'}.`);
    } catch (e) {
      handleControlError(e, `Failed to toggle department "${deptId}".`);
    } finally {
      setActionBusy(null);
    }
  };

  const handleRollbackConfig = async (version: number) => {
    setActionBusy(`rollback_cfg:${version}`);
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/config/rollback', {
        method: 'POST',
        body: JSON.stringify({ version }),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`AI Control configuration rolled back to v${version}.`);
    } catch (e) {
      handleControlError(e, 'Failed to rollback AI configuration.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleApproveConfig = async (version: number) => {
    setActionBusy(`approve_cfg:${version}`);
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/config/approve', {
        method: 'POST',
        body: JSON.stringify({ version }),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Configuration v${version} approved and permanently locked.`);
    } catch (e) {
      handleControlError(e, 'Failed to approve and lock configuration.');
    } finally {
      setActionBusy(null);
    }
  };

  // ---------------- MASTER AI & 14 DEPARTMENTS HANDLERS ----------------
  const handleRunDepartment = async (
    deptId: AiDepartmentId,
    focusTopic?: string
  ): Promise<AiModuleAnalysisResult | null> => {
    setActionBusy(`module:${deptId}`);
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<AiModuleAnalysisResult & { snapshot?: AiDashboardSnapshot }>(
        `/api/admin/ai/departments/${encodeURIComponent(deptId)}/run`,
        {
          method: 'POST',
          body: JSON.stringify({
            focusTopic: focusTopic || '',
            executionKind: 'manual_readonly',
            ...(deptId === 'research' && !focusTopic?.trim() ? { mode: 'readonly_check' } : {}),
          }),
        }
      );
      if (res.snapshot) {
        setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      } else {
        await loadDashboard();
      }
      return res;
    } catch (e) {
      handleControlError(e, 'Failed to run department inspection.');
      await loadDashboard();
      return null;
    } finally {
      setActionBusy(null);
    }
  };

  const handleDispatchMission = async (input: {
    title: string;
    objective: string;
    targetDepartments: AiDepartmentId[];
    executionKind: 'manual_readonly' | 'autonomous';
  }) => {
    setActionBusy('dispatch_mission');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/missions', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(`Master AI compiled suggestions for mission "${input.title}".`);
    } catch (e) {
      handleControlError(e, 'Failed to dispatch Master AI mission.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleApproveMission = async (missionId: string) => {
    setActionBusy(`approve_msn:${missionId}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/missions/${encodeURIComponent(missionId)}/approve`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Mission "${missionId}" approved by Owner.`);
    } catch (e) {
      handleControlError(e, 'Failed to approve Master AI mission.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleExecuteMission = async (missionId: string) => {
    setActionBusy(`exec_msn:${missionId}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/missions/${encodeURIComponent(missionId)}/execute`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Mission "${missionId}" executed cleanly.`);
    } catch (e) {
      handleControlError(e, 'Failed to execute Master AI mission.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleAskMasterAi = async (question: string): Promise<AiAskResponse | null> => {
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<AiAskResponse>('/api/admin/ai/ask', {
        method: 'POST',
        body: JSON.stringify({ question }),
      });
      await loadDashboard();
      return res;
    } catch (e) {
      handleControlError(e, 'Failed to query BOOYAH ARENA Master AI Core.');
      await loadDashboard();
      return null;
    }
  };

  const handleClearMemory = async (deptId: AiDepartmentId) => {
    setActionBusy(`clear_mem:${deptId}`);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/memory/${encodeURIComponent(deptId)}/clear`,
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(`Cleared isolated memory for "${deptId}".`);
    } catch (e) {
      handleControlError(e, 'Failed to clear department memory.');
    } finally {
      setActionBusy(null);
    }
  };

  // ---------------- RELAY & INFRASTRUCTURE HANDLERS ----------------
  const handleDispatchRelay = async (input: {
    senderAi: AiDepartmentId | 'master_ai';
    receiverAi: AiDepartmentId | 'master_ai';
    missionId: string;
    priority: AiTaskPriority;
    category: 'diagnostic' | 'verification' | 'alert' | 'coordination' | 'repair' | 'recovery' | 'research' | 'learning';
    evidence: string;
    payloadSummary: string;
  }) => {
    setActionBusy('relay_dispatch');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/relay/dispatch', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice('Relay envelope verified and logged by Bodyguard.');
    } catch (e) {
      handleControlError(e, 'Relay envelope rejected or blocked by Bodyguard.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleRetryRelay = async (messageId: string) => {
    setActionBusy(`relay_retry:${messageId}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/relay/${encodeURIComponent(messageId)}/retry`,
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Retried Bodyguard Relay envelope "${messageId}".`);
    } catch (e) {
      handleControlError(e, 'Failed to retry Bodyguard Relay envelope.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleSweepRelayTimeouts = async () => {
    setActionBusy('relay_sweep');
    try {
      const res = await adminApiFetch<{ sweptCount: number; snapshot: AiDashboardSnapshot }>(
        '/api/owner/ai/relay/sweep-timeouts',
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(`Relay timeout sweep completed (${res.sweptCount} envelope(s) marked Timed Out).`);
    } catch (e) {
      handleControlError(e, 'Failed to sweep relay timeouts.');
    } finally {
      setActionBusy(null);
    }
  };

  // ---------------- PHASE 4: RESEARCH, 5-LAYER MEMORY & SELF-IMPROVE HANDLERS ----------------
  const handleRunResearch = async (
    topic: string,
    executionKind: 'manual_readonly' | 'autonomous'
  ): Promise<AiResearchReport | null> => {
    setActionBusy('research_run');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ report: AiResearchReport; snapshot: AiDashboardSnapshot }>(
        '/api/admin/ai/research/run',
        {
          method: 'POST',
          body: JSON.stringify({ topic, executionKind }),
        }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(
        `Research AI completed "${res.report.topic}" (${res.report.confidenceScorePct}% confidence · ${res.report.sources.length} source(s)).`
      );
      return res.report;
    } catch (e) {
      handleControlError(e, 'Real web research execution failed or was blocked.');
      await loadDashboard();
      return null;
    } finally {
      setActionBusy(null);
    }
  };

  const handleRunLearningCuration = async () => {
    setActionBusy('learning_curate');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{
        reason: string;
        distilledCount: number;
        snapshot: AiDashboardSnapshot;
      }>('/api/owner/ai/learning/curate', { method: 'POST' });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`${res.reason} (${res.distilledCount} insights distilled).`);
    } catch (e) {
      handleControlError(e, 'Learning AI curation cycle failed or was blocked.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleAddMemoryLayerEntry = async (
    deptId: AiDepartmentId,
    input: {
      layer: AiMemoryLayerName;
      key: string;
      summary: string;
      accuracyTag: 'verified' | 'advisory' | 'anomaly';
      sourceRef?: string;
    }
  ) => {
    setActionBusy(`add_mem:${deptId}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/memory/${encodeURIComponent(deptId)}/entry`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Recorded "${input.key}" into ${deptId} [${input.layer}] memory layer.`);
    } catch (e) {
      handleControlError(e, 'Failed to write to department memory layer.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleClearMemoryLayer = async (deptId: AiDepartmentId, layer: AiMemoryLayerName) => {
    setActionBusy(`clear_layer:${deptId}:${layer}`);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/memory/${encodeURIComponent(deptId)}/clear-layer`,
        {
          method: 'POST',
          body: JSON.stringify({ layer }),
        }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(`Cleared [${layer}] memory layer for "${deptId}".`);
    } catch (e) {
      handleControlError(e, 'Failed to clear memory layer.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleRunSelfImprovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!improveTarget.trim()) return;
    setActionBusy('self_improve_run');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{
        cycle: AiSelfImprovementCycle;
        snapshot: AiDashboardSnapshot;
      }>('/api/owner/ai/self-improve/run', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: improveDept,
          targetArea: improveTarget.trim(),
        }),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setImproveTarget('');
      onNotify(`Self-improvement cycle ${res.cycle.id}: ${res.cycle.status}`);
    } catch (err) {
      if (err instanceof AdminApiError && (err.status === 403 || err.status === 423)) {
        setBlockedNotice(err.message);
        await loadDashboard();
      } else {
        onError(err, 'Sandbox self-improvement evaluation failed.');
      }
    } finally {
      setActionBusy(null);
    }
  };

  const handleApproveSelfImprovement = async (cycleId: string) => {
    setActionBusy(`approve_imp:${cycleId}`);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/self-improve/${encodeURIComponent(cycleId)}/approve`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Self-improvement proposal "${cycleId}" approved by Owner.`);
    } catch (err) {
      handleControlError(err, 'Failed to approve self-improvement proposal.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleEnqueueTask = async (input: {
    departmentId: AiDepartmentId;
    title: string;
    actionType: string;
    executionKind: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' | 'recovery' | 'owner_approved';
    automationKey: AiAutomationKey | null;
    priority: AiTaskPriority;
  }) => {
    setActionBusy('enqueue_task');
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/queue/enqueue', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(`Queued task "${input.title}".`);
    } catch (e) {
      handleControlError(e, 'Failed to enqueue AI task.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleProcessNextTask = async () => {
    setActionBusy('process_queue');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ status: string; reason: string; snapshot: AiDashboardSnapshot }>(
        '/api/owner/ai/queue/process-next',
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(res.reason);
    } catch (e) {
      handleControlError(e, 'Queued task worker blocked.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleReauthorizeTask = async (taskId: string) => {
    setActionBusy(`reauth_task:${taskId}`);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/queue/${encodeURIComponent(taskId)}/reauthorize`,
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Task "${taskId}" reauthorized by Owner.`);
    } catch (e) {
      handleControlError(e, 'Failed to reauthorize paused task.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleCancelTask = async (taskId: string) => {
    setActionBusy(`cancel_task:${taskId}`);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/queue/${encodeURIComponent(taskId)}/cancel`,
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(`Cancelled queued task "${taskId}".`);
    } catch (e) {
      handleControlError(e, 'Failed to cancel task.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleScheduler = async (enabled: boolean) => {
    setActionBusy('scheduler_toggle');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/scheduler/toggle', {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Controlled AI Scheduler ${enabled ? 'started' : 'stopped'}.`);
    } catch (e) {
      handleControlError(e, 'Failed to toggle scheduler.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleRunSchedulerTick = async () => {
    setActionBusy('scheduler_tick');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ outcome: string; snapshot: AiDashboardSnapshot }>(
        '/api/owner/ai/scheduler/tick',
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      setInlineNotice(`Scheduler tick completed: ${res.outcome}`);
    } catch (e) {
      handleControlError(e, 'Scheduler tick blocked by Owner AI Control Center.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleSaveModelEngine = async (input: {
    activeEngine: 'local-deterministic' | 'external-adapter';
    externalProviderName: string;
    externalModelName: string;
    externalEndpointUrl: string;
    externalApiKey?: string;
    clearExternalApiKey?: boolean;
    rateLimitPerMinute: number;
  }) => {
    setActionBusy('model_engine');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/model-engine', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify('Model Engine configuration saved cleanly.');
    } catch (e) {
      handleControlError(e, 'Failed to save Model Engine configuration.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleTestModelConnection = async () => {
    setActionBusy('model_engine_test');
    setInlineNotice(null);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ ok: boolean; error: string | null; snapshot: AiDashboardSnapshot }>(
        '/api/owner/ai/model-engine/test',
        { method: 'POST' }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      if (res.ok) {
        onNotify('External AI model connection verified successfully.');
      } else {
        setBlockedNotice(res.error || 'External AI model connection test failed. Local deterministic fallback remains active.');
      }
    } catch (e) {
      handleControlError(e, 'Failed to execute live model connection test.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleCreateMemoryBackup = async (label: string) => {
    setActionBusy('create_backup');
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>('/api/owner/ai/memory/backup', {
        method: 'POST',
        body: JSON.stringify({ label }),
      });
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Created AI memory snapshot "${label}".`);
    } catch (e) {
      handleControlError(e, 'Failed to create AI memory backup.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleRestoreMemoryBackup = async (backupId: string) => {
    setActionBusy(`restore_backup:${backupId}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        `/api/owner/ai/memory/backups/${encodeURIComponent(backupId)}/restore`,
        {
          method: 'POST',
          body: JSON.stringify({ ownerApproved: true }),
        }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Restored isolated AI memory from backup "${backupId}".`);
    } catch (e) {
      handleControlError(e, 'Backup restore blocked by Owner AI Control Center.');
    } finally {
      setActionBusy(null);
    }
  };

  // ---------------- PRESERVED REPAIR & ALERT HANDLERS ----------------
  const handleAcknowledgeAlert = async (alertId: string) => {
    setActionBusy(`alert:${alertId}`);
    try {
      await adminApiFetch(`/api/admin/ai/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
        method: 'POST',
      });
      await loadDashboard();
    } catch (e) {
      handleControlError(e, 'Failed to acknowledge alert.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleResolveError = async (errId: string) => {
    setActionBusy(`err:${errId}`);
    try {
      await adminApiFetch(`/api/admin/ai/errors/${encodeURIComponent(errId)}/resolve`, {
        method: 'POST',
      });
      setInlineNotice('Marked captured error as resolved.');
      await loadDashboard();
    } catch (e) {
      handleControlError(e, 'Failed to resolve error.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleProposeRepairFromError = async (errItem: AiCapturedError) => {
    setActionBusy(`propose_err:${errItem.id}`);
    setInlineNotice(null);
    setBlockedNotice(null);
    try {
      await adminApiFetch('/api/admin/ai/repairs/propose', {
        method: 'POST',
        body: JSON.stringify({
          errorId: errItem.id,
          feature: errItem.feature,
          issueDescription: errItem.message,
        }),
      });
      setInlineNotice(
        'Auto Repair Engineer prepared a patch, tested it in an isolated sandbox, and submitted it to System Guardian.'
      );
      await loadDashboard();
    } catch (e) {
      handleControlError(e, 'AI Auto Repair Engineer could not prepare a repair proposal.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleSubmitRepairDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftIssue.trim()) return;
    setActionBusy('propose_manual');
    setInlineNotice(null);
    setBlockedNotice(null);
    try {
      const payload: Record<string, unknown> = {
        feature: draftFeature,
        issueDescription: draftIssue.trim(),
        ...(draftTargetFile.trim() ? { targetFile: draftTargetFile.trim() } : {}),
      };
      if (showCustomPatchFields && draftTargetFile.trim() && draftFindText) {
        payload.customPatchHunk = {
          filePath: draftTargetFile.trim(),
          findText: draftFindText,
          replaceText: draftReplaceText,
          rationale: draftIssue.trim(),
        };
      }
      await adminApiFetch('/api/admin/ai/repairs/propose', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setInlineNotice('Repair proposal created, sandbox-tested, and cross-checked by AI System Guardian.');
      setDraftIssue('');
      setDraftFindText('');
      setDraftReplaceText('');
      await loadDashboard();
    } catch (err) {
      handleControlError(err, 'Failed to create repair proposal.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleGuardianRerun = async (proposalId: string) => {
    setActionBusy(`guard:${proposalId}`);
    try {
      await adminApiFetch(`/api/admin/ai/repairs/${encodeURIComponent(proposalId)}/guardian-verify`, {
        method: 'POST',
      });
      setInlineNotice('Independent AI System Guardian verification updated.');
      await loadDashboard();
    } catch (e) {
      handleControlError(e, 'Guardian verification failed.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleApplyProposal = async (proposalId: string) => {
    if (!currentAdmin.isOwner) {
      onError(new Error('Only the Project Owner can apply live code repairs.'), 'Permission denied');
      return;
    }
    setActionBusy(`apply:${proposalId}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{ proposal: AiRepairProposal }>(
        `/api/admin/ai/repairs/${encodeURIComponent(proposalId)}/apply`,
        {
          method: 'POST',
          body: JSON.stringify({ note: `Approved & applied by ${currentAdmin.email}` }),
        }
      );
      if (res.proposal.approvalStatus === 'Approved & Applied') {
        onNotify(`Repair "${res.proposal.title}" applied and verified cleanly.`);
      } else {
        setInlineNotice(
          `Post-apply verification failed and automatically rolled back (${
            res.proposal.finalTestResult?.output || 'TypeScript check error'
          }).`
        );
      }
      await loadDashboard();
    } catch (e) {
      handleControlError(e, 'Failed to apply approved repair.');
      await loadDashboard();
    } finally {
      setActionBusy(null);
    }
  };

  const handleRollbackProposal = async (proposalId: string) => {
    if (!currentAdmin.isOwner) {
      onError(new Error('Only the Project Owner can rollback live patches.'), 'Permission denied');
      return;
    }
    setActionBusy(`rollback:${proposalId}`);
    try {
      await adminApiFetch(`/api/admin/ai/repairs/${encodeURIComponent(proposalId)}/rollback`, {
        method: 'POST',
        body: JSON.stringify({ reason: `Rolled back via Admin AI Dashboard by ${currentAdmin.email}` }),
      });
      onNotify('Rolled back live code cleanly to pre-patch backup checkpoint.');
      await loadDashboard();
    } catch (e) {
      handleControlError(e, 'Failed to rollback repair checkpoint.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleRejectProposal = async (proposalId: string, manualReviewOnly = false) => {
    setActionBusy(`reject:${proposalId}`);
    try {
      await adminApiFetch(`/api/admin/ai/repairs/${encodeURIComponent(proposalId)}/reject`, {
        method: 'POST',
        body: JSON.stringify({
          manualReviewOnly,
          note: manualReviewOnly
            ? `Manually reviewed by ${currentAdmin.email} (Guardian block respected)`
            : `Rejected by Admin (${currentAdmin.email})`,
        }),
      });
      setInlineNotice(
        manualReviewOnly
          ? 'Manual Admin review recorded on Guardian-rejected proposal.'
          : 'Repair proposal rejected by Admin.'
      );
      await loadDashboard();
    } catch (e) {
      handleControlError(e, 'Failed to update repair proposal.');
    } finally {
      setActionBusy(null);
    }
  };

  const severityLabel = (severity: 'critical' | 'warning' | 'info') => {
    if (severity === 'critical') {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-red-400 shrink-0">
          <ShieldAlert className="h-3 w-3" />
          <span>Critical</span>
        </span>
      );
    }
    if (severity === 'warning') {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-amber-300 shrink-0">
          <AlertTriangle className="h-3 w-3" />
          <span>Warning</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-emerald-400 shrink-0">
        <Info className="h-3 w-3" />
        <span>Info</span>
      </span>
    );
  };

  const handleRunSecurityGuardian = async () => {
    setActionBusy('guardian_scan');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{ snapshot: AiDashboardSnapshot }>(
        '/api/owner/ai/security-guardian/scan',
        { method: 'POST', body: JSON.stringify({}) }
      );
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      void loadOverview(windowMinutes);
      onNotify('Master AI Security Guardian completed read-only cross-department scan via Bodyguard Relay.');
    } catch (e) {
      handleControlError(e, 'Failed to run Master AI Security Guardian scan.');
    } finally {
      setActionBusy(null);
    }
  };

  // ---------------- INTELLIGENCE HUB: PROBLEMS, CHAT & KNOWLEDGE PERMISSIONS ----------------
  const handleScanProblems = async () => {
    setActionBusy('scan_problems');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{
        createdCount: number;
        investigatedCount: number;
        overview: AiIntelligenceHubOverview;
        snapshot: AiDashboardSnapshot;
      }>('/api/owner/ai/problems/scan', {
        method: 'POST',
        body: JSON.stringify({ autoInvestigate: true }),
      });
      setOverview(res.overview);
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(
        `Scanned live runtime & security telemetry: ${res.createdCount} new problem(s) queued, ${res.investigatedCount} investigated.`
      );
    } catch (e) {
      handleControlError(e, 'Failed to scan runtime and security problems.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleTriggerProblem = async (input: {
    title: string;
    description: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
  }) => {
    setActionBusy('trigger_problem');
    setBlockedNotice(null);
    setInlineNotice(null);
    try {
      const res = await adminApiFetch<{
        ticket: AiProblemTicket;
        overview: AiIntelligenceHubOverview;
        snapshot: AiDashboardSnapshot;
      }>('/api/owner/ai/problems/trigger', {
        method: 'POST',
        body: JSON.stringify({ ...input, runImmediately: true }),
      });
      setOverview(res.overview);
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Problem "${res.ticket.title}" queued and relayed between Master AI and Research AI.`);
    } catch (e) {
      handleControlError(e, 'Failed to enqueue problem for Research AI investigation.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleInvestigateProblem = async (problemId: string) => {
    setActionBusy(`investigate_prob:${problemId}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{
        ticket: AiProblemTicket;
        overview: AiIntelligenceHubOverview;
        snapshot: AiDashboardSnapshot;
      }>(`/api/owner/ai/problems/${encodeURIComponent(problemId)}/investigate`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setOverview(res.overview);
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Research AI finished diagnosis and relayed solutions for "${res.ticket.title}".`);
    } catch (e) {
      handleControlError(e, 'Failed to investigate problem ticket.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleDecideProblem = async (
    problemId: string,
    decision: 'approve' | 'reject' | 'resolve',
    note?: string
  ) => {
    setActionBusy(`decide_prob:${problemId}:${decision}`);
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{
        ticket: AiProblemTicket;
        overview: AiIntelligenceHubOverview;
        snapshot: AiDashboardSnapshot;
      }>(`/api/owner/ai/problems/${encodeURIComponent(problemId)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, note }),
      });
      setOverview(res.overview);
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Owner decision "${decision}" saved on problem "${res.ticket.title}".`);
    } catch (e) {
      handleControlError(e, 'Failed to record Owner decision on problem ticket.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleSendChatMessage = async (message: string) => {
    setActionBusy('master_chat_send');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{
        overview: AiIntelligenceHubOverview;
        snapshot: AiDashboardSnapshot;
      }>('/api/owner/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      setOverview(res.overview);
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
    } catch (e) {
      handleControlError(e, 'Master AI chat failed.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleClearChat = async () => {
    setActionBusy('master_chat_clear');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{
        overview: AiIntelligenceHubOverview;
      }>('/api/owner/ai/chat/clear', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setOverview(res.overview);
      onNotify('Master AI Owner conversation history cleared cleanly and logged in audit trail.');
    } catch (e) {
      handleControlError(e, 'Failed to clear Master AI conversation history.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleAddOwnerInstruction = async (input: {
    title: string;
    instruction: string;
    targetScope: string;
  }) => {
    setActionBusy('owner_instruction');
    setBlockedNotice(null);
    try {
      const res = await adminApiFetch<{
        overview: AiIntelligenceHubOverview;
        snapshot: AiDashboardSnapshot;
      }>('/api/owner/ai/knowledge/instruction', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setOverview(res.overview);
      setDashboard(normalizeAiDashboardSnapshot(res.snapshot));
      onNotify(`Persistent Owner instruction "${input.title}" recorded.`);
    } catch (e) {
      handleControlError(e, 'Failed to save Owner instruction.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleTestCrossAiRead = async (input: {
    requesterAi: AiDepartmentId | 'master_ai';
    targetAi: AiDepartmentId;
    layer?: AiMemoryLayerName;
    search?: string;
    ownerOverride?: boolean;
  }): Promise<{
    allowed: boolean;
    reason: string;
    entriesCount: number;
    entries?: AiDepartmentMemoryEntry[];
    audit?: AiCrossReadPermissionResult;
  } | null> => {
    setActionBusy('cross_read');
    try {
      const params = new URLSearchParams({
        requesterAi: input.requesterAi,
        targetAi: input.targetAi,
      });
      if (input.layer) params.set('layer', input.layer);
      if (input.search) params.set('search', input.search);
      if (input.ownerOverride) params.set('ownerOverride', 'true');
      const res = await adminApiFetch<{
        allowed: boolean;
        reason: string;
        entriesCount: number;
        entries?: AiDepartmentMemoryEntry[];
        audit?: AiCrossReadPermissionResult;
      }>(`/api/owner/ai/memory/cross-read?${params.toString()}`);
      void loadOverview(windowMinutes);
      return res;
    } catch (e) {
      if (e instanceof AdminApiError && e.status === 403) {
        void loadOverview(windowMinutes);
        return {
          allowed: false,
          reason: e.message,
          entriesCount: 0,
        };
      }
      handleControlError(e, 'Cross-AI memory permission check failed.');
      return null;
    } finally {
      setActionBusy(null);
    }
  };

  const handleNavigateAttachment = (att: AiMasterChatAttachment) => {
    if (att.type === 'research_report') {
      setActiveTab('research');
    } else if (att.type === 'problem_ticket' || att.type === 'solution') {
      setActiveTab('problem_center');
    } else if (att.type === 'activity_window' || att.type === 'department_report') {
      setActiveTab('live_activity');
    }
  };

  const unresolvedAlerts = (dashboard?.alerts || []).filter((a) => !a.acknowledged);
  const cc = dashboard?.controlCenter;
  const globalOn = Boolean(cc?.globalAutonomousAi);
  const secBrief = dashboard?.guardianSecurityBriefing;

  return (
    <div className="space-y-5 text-xs">
      {/* Top Status Bar & Summary Telemetry */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className={globalOn ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                {globalOn ? 'GLOBAL AI: ON' : 'GLOBAL AI: OFF'}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-300">{dashboard?.apiStatus.statusText || 'Loading control state...'}</span>
            </div>
            <h3 className="font-display text-lg font-bold text-white">
              Owner AI Control Center &amp; {dashboard?.controlCenter.departments.length ?? 14}-Department Master AI Ecosystem
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {currentAdmin.isOwner && (
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void handleRunSecurityGuardian()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#A855F7]/40 bg-[#A855F7]/15 text-[#E9D5FF] hover:bg-[#A855F7]/25 font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{actionBusy === 'guardian_scan' ? 'Scanning...' : 'Run Security Guardian'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void loadDashboard();
                void loadOverview(windowMinutes);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingDash || loadingOverview ? 'animate-spin' : ''}`} />
              <span>Refresh State</span>
            </button>
          </div>
        </div>

        {dashboard && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-white/[0.08] font-mono tabular-nums">
            <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
              <p className="text-[11px] font-sans text-slate-400 truncate">Global AI Switch</p>
              <p className={`mt-1 text-base font-bold ${globalOn ? 'text-emerald-400' : 'text-red-400'}`}>
                {globalOn ? 'ON' : 'OFF'}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
              <p className="text-[11px] font-sans text-slate-400 truncate">Departments Ready</p>
              <p className="mt-1 text-base font-bold text-white">
                {dashboard.guardianMonitoring.modulesOperational}/{dashboard.guardianMonitoring.totalModules}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
              <p className="text-[11px] font-sans text-slate-400 truncate">Queue Pending</p>
              <p className="mt-1 text-base font-bold text-[#00D4FF]">
                {
                  dashboard.infrastructure.taskQueue.filter(
                    (t) => t.status === 'queued' || t.status === 'paused'
                  ).length
                }
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
              <p className="text-[11px] font-sans text-slate-400 truncate">Unresolved Bugs</p>
              <p
                className={`mt-1 text-base font-bold ${
                  dashboard.guardianMonitoring.unresolvedRuntimeErrors > 0 ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {dashboard.guardianMonitoring.unresolvedRuntimeErrors}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
              <p className="text-[11px] font-sans text-slate-400 truncate">Active Alerts</p>
              <p
                className={`mt-1 text-base font-bold ${
                  dashboard.guardianMonitoring.unacknowledgedAlerts > 0 ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                {dashboard.guardianMonitoring.unacknowledgedAlerts}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
              <p className="text-[11px] font-sans text-slate-400 truncate">Blocked Decisions</p>
              <p className="mt-1 text-base font-bold text-amber-300">
                {dashboard.controlCenter.auditLogs.filter((l) => l.decision === 'BLOCKED').length}
              </p>
            </div>
          </div>
        )}

        {secBrief && (
          <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <ShieldCheck
                  className={`h-4 w-4 ${
                    secBrief.overallPosture === 'Healthy'
                      ? 'text-emerald-400'
                      : secBrief.overallPosture === 'Critical Alert'
                        ? 'text-red-400'
                        : 'text-amber-300'
                  }`}
                />
                <span className="font-semibold text-white">Master AI Security Guardian (Read-Only Watch)</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span
                  className={
                    secBrief.overallPosture === 'Healthy'
                      ? 'text-emerald-400 font-bold'
                      : secBrief.overallPosture === 'Critical Alert'
                        ? 'text-red-400 font-bold'
                        : 'text-amber-300 font-bold'
                  }
                >
                  {secBrief.overallPosture}
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                Vault: {secBrief.vaultStatus} · Chain: {secBrief.auditChainStatus} · Drift: {secBrief.integrityDriftCount} · Duplicate Alerts: {secBrief.duplicateAlertsCount}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {secBrief.ownerAuthSummary} Autonomous edits to Owner permissions, Firestore rules, audit history, or production DB remain permanently blocked.
            </p>
          </div>
        )}
      </div>

      {/* Inline Gate Blocked Banner */}
      {blockedNotice && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-red-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Power className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-bold text-white">Action Blocked by Owner AI Control Center (HTTP 423)</p>
              <p className="break-words">{blockedNotice}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBlockedNotice(null)}
            className="text-white/80 hover:text-white whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Inline Feedback Notice */}
      {inlineNotice && (
        <div className="rounded-xl border border-[#00D4FF]/35 bg-[#00D4FF]/10 px-4 py-3 text-[#00D4FF] flex items-center justify-between gap-2">
          <span className="break-words">{inlineNotice}</span>
          <button
            type="button"
            onClick={() => setInlineNotice(null)}
            className="text-white/80 hover:text-white whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        {[
          { id: 'control' as const, label: 'Owner AI Control Center', icon: Sliders },
          {
            id: 'live_activity' as const,
            label: `Live Activity & Analytics (${overview?.activityReports?.length ?? 14})`,
            icon: BarChart3,
          },
          {
            id: 'problem_center' as const,
            label: `Problem & Solution Center (${overview?.problemTickets?.length ?? 0})`,
            icon: AlertTriangle,
          },
          {
            id: 'master_chat' as const,
            label: `Master AI Chat (${overview?.chatHistory?.length ?? 0})`,
            icon: MessageSquare,
          },
          {
            id: 'departments' as const,
            label: `Master AI & ${dashboard?.controlCenter?.departments?.length ?? 14} Minds`,
            icon: Cpu,
          },
          {
            id: 'research' as const,
            label: `Research AI Console (${dashboard?.research?.totalReports ?? 0})`,
            icon: Globe,
          },
          {
            id: 'memory' as const,
            label: 'Knowledge, Player AI & Learning Vault',
            icon: Brain,
          },
          {
            id: 'repairs' as const,
            label: `Auto Repair & Guardian (${dashboard?.guardianMonitoring?.pendingProposalsCount ?? 0})`,
            icon: Wrench,
          },
          {
            id: 'relay_audit' as const,
            label: `Relay Network & Audit (${dashboard?.controlCenter?.auditLogs?.length ?? 0})`,
            icon: Activity,
          },
          { id: 'infrastructure' as const, label: 'Infrastructure & Engine', icon: HardDrive },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                  : 'border-white/10 bg-[#0D1017] text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Loading Skeleton */}
      {loadingDash && !dashboard && (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl border border-white/[0.08] bg-[#0D1017] animate-pulse" />
          ))}
        </div>
      )}

      {/* TAB 1: OWNER AI CONTROL CENTER */}
      {dashboard && activeTab === 'control' && (
        <AiControlCenterTab
          dashboard={dashboard}
          currentAdmin={currentAdmin}
          actionBusy={actionBusy}
          onToggleGlobal={handleToggleGlobal}
          onToggleAutomation={handleToggleAutomation}
          onRollbackConfig={handleRollbackConfig}
          onApproveConfig={handleApproveConfig}
          onOpenReauth={onOpenReauth}
          onJumpToTab={(tab) => setActiveTab(tab)}
        />
      )}

      {/* TAB 1B: ALL AI LIVE ACTIVITY, DATA COLLECTION, CODE CHANGES & PERFORMANCE */}
      {dashboard && activeTab === 'live_activity' && (
        <AiLiveActivityAnalyticsTab
          overview={overview}
          loadingOverview={loadingOverview}
          windowMinutes={windowMinutes}
          onChangeWindowMinutes={(mins) => {
            setWindowMinutes(mins);
            void loadOverview(mins);
          }}
          onRefreshOverview={() => loadOverview(windowMinutes)}
        />
      )}

      {/* TAB 1C: MASTER AI <-> RESEARCH AI PROBLEM & SOLUTION CENTER */}
      {dashboard && activeTab === 'problem_center' && (
        <AiProblemCenterTab
          overview={overview}
          currentAdmin={currentAdmin}
          actionBusy={actionBusy}
          onScanProblems={handleScanProblems}
          onTriggerProblem={handleTriggerProblem}
          onInvestigateProblem={handleInvestigateProblem}
          onDecideProblem={handleDecideProblem}
          onOpenReauth={onOpenReauth}
        />
      )}

      {/* TAB 1D: MASTER AI — PROJECT OWNER PERSISTENT CHAT */}
      {dashboard && activeTab === 'master_chat' && (
        <AiMasterChatTab
          overview={overview}
          currentAdmin={currentAdmin}
          actionBusy={actionBusy}
          onSendMessage={handleSendChatMessage}
          onClearChat={handleClearChat}
          onNavigateAttachment={handleNavigateAttachment}
        />
      )}

      {/* TAB 2: MASTER AI & 14 DEPARTMENTS */}
      {dashboard && activeTab === 'departments' && (
        <AiDepartmentsTab
          dashboard={dashboard}
          currentAdmin={currentAdmin}
          actionBusy={actionBusy}
          onToggleDepartment={handleToggleDepartment}
          onRunDepartment={handleRunDepartment}
          onDispatchMission={handleDispatchMission}
          onApproveMission={handleApproveMission}
          onExecuteMission={handleExecuteMission}
          onAskMasterAi={handleAskMasterAi}
          onClearMemory={handleClearMemory}
        />
      )}

      {/* TAB 2B: REAL RESEARCH AI CONSOLE */}
      {dashboard && activeTab === 'research' && (
        <AiResearchTab
          dashboard={dashboard}
          actionBusy={actionBusy}
          onRunResearch={handleRunResearch}
        />
      )}

      {/* TAB 2C: KNOWLEDGE & 5-LAYER MEMORY CENTER */}
      {dashboard && activeTab === 'memory' && (
        <AiMemoryTab
          dashboard={dashboard}
          overview={overview}
          currentAdmin={currentAdmin}
          actionBusy={actionBusy}
          onRunLearningCuration={handleRunLearningCuration}
          onAddMemoryLayerEntry={handleAddMemoryLayerEntry}
          onClearMemoryLayer={handleClearMemoryLayer}
          onClearAllDepartmentMemory={handleClearMemory}
          onAddOwnerInstruction={handleAddOwnerInstruction}
          onTestCrossAiRead={handleTestCrossAiRead}
        />
      )}

      {/* TAB 3: AUTO REPAIR, ERRORS, ALERTS & GUARDIAN (PRESERVED) */}
      {dashboard && activeTab === 'repairs' && (
        <div className="space-y-5">
          {unresolvedAlerts.length > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-[#0D1017] p-4 space-y-3">
              <h4 className="font-semibold text-white flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-300" />
                <span>Deduplicated AI Alerts ({unresolvedAlerts.length} Active)</span>
              </h4>
              <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-lg bg-[#06070B]">
                {unresolvedAlerts.slice(0, 8).map((a) => (
                  <div key={a.id} className="p-3 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {severityLabel(a.severity)}
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-mono text-[10px] text-[#00D4FF]">{a.category}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          {new Date(a.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="font-semibold text-white break-words">{a.title}</p>
                      <p className="text-slate-400 break-words">{a.message}</p>
                    </div>
                    <button
                      type="button"
                      disabled={actionBusy === `alert:${a.id}`}
                      onClick={() => void handleAcknowledgeAlert(a.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-white/15 text-slate-300 hover:border-[#00D4FF] hover:text-white shrink-0"
                    >
                      Acknowledge
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Captured Runtime Errors */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-white flex items-center gap-2">
                <Bug className="h-4 w-4 text-red-400" />
                <span>Captured Runtime Errors &amp; Bugs ({dashboard.capturedErrors.length})</span>
              </h4>
              <span className="text-[11px] text-slate-400">
                Captures client JS, ErrorBoundary, API 5xx, server &amp; Firebase failures cleanly.
              </span>
            </div>

            {dashboard.capturedErrors.length === 0 ? (
              <p className="text-slate-400 py-2">No runtime errors captured yet.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-lg bg-[#06070B]">
                {dashboard.capturedErrors.slice(0, 12).map((errItem) => (
                  <div
                    key={errItem.id}
                    className={`p-3 flex flex-wrap items-start justify-between gap-3 ${
                      errItem.resolved ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                        <span className="text-white uppercase font-bold">{errItem.source}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-[#00D4FF]">{errItem.feature}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-400 tabular-nums">{errItem.occurrences}x</span>
                        {errItem.statusCode && <span className="text-amber-300">· HTTP {errItem.statusCode}</span>}
                        {errItem.resolved && <span className="text-emerald-400 uppercase">· Resolved</span>}
                      </div>
                      <p className="font-semibold text-white break-words">{errItem.message}</p>
                      {errItem.url && <p className="font-mono text-[10px] text-slate-400 truncate">{errItem.url}</p>}
                    </div>
                    {!errItem.resolved && (
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void handleProposeRepairFromError(errItem)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg font-semibold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50"
                        >
                          {actionBusy === `propose_err:${errItem.id}`
                            ? 'Analyzing...'
                            : 'Diagnose & Propose Repair'}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void handleResolveError(errItem.id)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-white/15 text-slate-300 hover:text-white"
                        >
                          Resolve
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Request AI Diagnosis / Draft Patch */}
          <form
            onSubmit={handleSubmitRepairDraft}
            className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-white flex items-center gap-2">
                <Wrench className="h-4 w-4 text-[#00D4FF]" />
                <span>AI Auto Repair Engineer — Safe Diagnosis &amp; Sandbox Test</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowCustomPatchFields((v) => !v)}
                className="text-[11px] text-[#A855F7] hover:underline"
              >
                {showCustomPatchFields ? 'Use AI Patch Synthesis' : 'Provide Manual Hunk for Guardian Test'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={draftFeature}
                onChange={(e) => setDraftFeature(e.target.value as AiErrorFeature)}
                className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              >
                <option value="admin_login">Admin Login</option>
                <option value="registration_popup">Registration Popup</option>
                <option value="firebase_owner">Firebase Owner Verification</option>
                <option value="navigation">Navigation / Buttons</option>
                <option value="payments">UPI Payments</option>
                <option value="api">API Routes</option>
                <option value="database">Database Consistency</option>
                <option value="ui">UI / Mobile Layout</option>
              </select>
              <input
                type="text"
                value={draftTargetFile}
                onChange={(e) => setDraftTargetFile(e.target.value)}
                placeholder="Optional safe target file (e.g., src/components/Navbar.tsx)"
                className="sm:col-span-2 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
              />
            </div>

            <textarea
              rows={2}
              required
              value={draftIssue}
              onChange={(e) => setDraftIssue(e.target.value)}
              placeholder="Describe the issue or regression for Auto Repair Engineer to diagnose..."
              className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
            />

            {showCustomPatchFields && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <textarea
                  rows={3}
                  value={draftFindText}
                  onChange={(e) => setDraftFindText(e.target.value)}
                  placeholder="Exact findText inside target file..."
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                />
                <textarea
                  rows={3}
                  value={draftReplaceText}
                  onChange={(e) => setDraftReplaceText(e.target.value)}
                  placeholder="Safe replaceText..."
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={Boolean(actionBusy)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] disabled:opacity-50"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>
                {actionBusy === 'propose_manual'
                  ? 'Testing in Sandbox & Guardian Cross-Checking...'
                  : 'Prepare Patch, Run Sandbox Tests & Send to Guardian'}
              </span>
            </button>
          </form>

          {/* Repair Proposals & AI-to-AI Cross-Checking */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>Repair Proposals &amp; Guardian Cross-Check ({dashboard.repairProposals.length})</span>
              </h4>
              {!currentAdmin.isOwner && (
                <span className="font-mono text-[10px] text-amber-300 flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  <span>Only Project Owner can Apply or Rollback live patches</span>
                </span>
              )}
            </div>

            {dashboard.repairProposals.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 text-slate-400">
                No repair proposals drafted yet.
              </div>
            ) : (
              dashboard.repairProposals.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span
                          className={`font-bold uppercase ${
                            p.approvalStatus === 'Approved & Applied'
                              ? 'text-emerald-400'
                              : p.approvalStatus === 'Awaiting Admin Approval'
                                ? 'text-[#00D4FF]'
                                : p.approvalStatus === 'Guardian Rejected' ||
                                    p.approvalStatus === 'Apply Failed & Rolled Back'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                          }`}
                        >
                          {p.approvalStatus}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-400">
                          {p.id} · Checkpoint: {p.checkpointId}
                        </span>
                      </div>
                      <h5 className="font-display text-lg font-bold text-white break-words">{p.title}</h5>
                      <p className="text-[11px] text-slate-400">
                        Feature: <span className="text-[#00D4FF]">{p.affectedFeature}</span> · Files:{' '}
                        <span className="font-mono text-slate-300">{p.sourceFiles.join(', ') || 'None'}</span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="space-y-2.5 bg-[#06070B] rounded-lg border border-white/[0.06] p-3.5">
                      <p className="font-mono text-[10px] font-bold uppercase text-[#00D4FF]">
                        1. AI Auto Repair Engineer (Author)
                      </p>
                      <div>
                        <p className="text-[11px] text-slate-400 font-semibold">Root Cause</p>
                        <p className="text-slate-200 break-words">{p.rootCause}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400 font-semibold">Fix Explanation</p>
                        <p className="text-slate-300 break-words">{p.explanation}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400 font-semibold">
                          Isolated Sandbox Checks ({p.isolationTestResult.passed ? 'PASSED' : 'FAILED'})
                        </p>
                        <div className="mt-1 space-y-1">
                          {p.isolationTestResult.checks.map((chk, i) => (
                            <div
                              key={i}
                              className="border-b border-white/[0.05] py-1.5 flex items-start gap-2 last:border-b-0"
                            >
                              {chk.passed ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-white">{chk.name}</p>
                                <p className="text-[11px] text-slate-400 break-words">{chk.output}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {p.codePatch.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] text-slate-400 font-semibold">Code Patch Preview</p>
                          {p.codePatch.map((h, idx) => (
                            <div
                              key={idx}
                              className="rounded border border-white/[0.08] bg-[#0D1017] p-2 font-mono text-[11px] overflow-x-auto space-y-1"
                            >
                              <p className="text-[#00D4FF]">{h.filePath}</p>
                              <pre className="text-red-300 whitespace-pre-wrap break-all">- {h.findText}</pre>
                              <pre className="text-emerald-300 whitespace-pre-wrap break-all">+ {h.replaceText}</pre>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 bg-[#06070B] rounded-lg border border-white/[0.06] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-mono text-[10px] font-bold uppercase text-[#A855F7]">
                          2. AI System Guardian (Independent Verifier)
                        </p>
                        {p.guardianReview && (
                          <span
                            className={`font-mono text-[10px] font-bold uppercase ${
                              p.guardianReview.verdict === 'Approved' ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {p.guardianReview.verdict}
                          </span>
                        )}
                      </div>

                      {!p.guardianReview ? (
                        <p className="text-slate-400">Pending independent Guardian inspection...</p>
                      ) : (
                        <>
                          <div>
                            <p className="text-[11px] text-slate-400 font-semibold">Guardian Verdict Explanation</p>
                            <p className="text-slate-200 break-words">{p.guardianReview.explanation}</p>
                          </div>
                          {p.guardianReview.independentAnalysis && (
                            <div>
                              <p className="text-[11px] text-slate-400 font-semibold">Independent Analysis</p>
                              <p className="text-slate-300 break-words">{p.guardianReview.independentAnalysis}</p>
                            </div>
                          )}
                          {p.guardianReview.securityRisks.length > 0 && (
                            <div className="rounded border border-red-500/30 bg-red-500/10 p-2.5 space-y-1">
                              <p className="font-mono text-[10px] uppercase text-red-300 font-bold">
                                Security Risks Flagged
                              </p>
                              {p.guardianReview.securityRisks.map((r, i) => (
                                <p key={i} className="text-red-200 break-words">
                                  • {r}
                                </p>
                              ))}
                            </div>
                          )}
                          {p.guardianReview.conflictingFindings.length > 0 && (
                            <div className="rounded border border-amber-500/30 bg-amber-500/10 p-2.5 space-y-1">
                              <p className="font-mono text-[10px] uppercase text-amber-300 font-bold">
                                Conflicting AI Findings
                              </p>
                              {p.guardianReview.conflictingFindings.map((c, i) => (
                                <p key={i} className="text-amber-200 break-words">
                                  • {c}
                                </p>
                              ))}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400">
                            Test Evaluation: <span className="text-slate-200">{p.guardianReview.testEvaluation}</span>
                          </div>
                        </>
                      )}

                      {p.finalTestResult && (
                        <div
                          className={`rounded border p-2.5 ${
                            p.finalTestResult.passed
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                              : 'border-red-500/35 bg-red-500/10 text-red-300'
                          }`}
                        >
                          <p className="font-mono text-[10px] font-bold uppercase">
                            Final Live Test: {p.finalTestResult.passed ? 'PASSED' : 'FAILED & ROLLED BACK'}
                          </p>
                          <p className="text-[11px] break-words mt-0.5">{p.finalTestResult.output}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                    <div className="text-[11px] text-slate-400">
                      {p.adminDecisionNote && <span>Decision Note: {p.adminDecisionNote}</span>}
                      {p.manualReviewedBy && (
                        <span className="ml-2 text-[#00D4FF]">
                          · Manually reviewed by {p.manualReviewedBy}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(p.approvalStatus === 'Awaiting Guardian' ||
                        p.approvalStatus === 'Guardian Rejected' ||
                        p.approvalStatus === 'Awaiting Admin Approval') && (
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void handleGuardianRerun(p.id)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/15 text-slate-200 hover:border-[#A855F7]"
                        >
                          Re-run Guardian
                        </button>
                      )}

                      {p.approvalStatus === 'Awaiting Admin Approval' &&
                        p.guardianReview?.verdict === 'Approved' && (
                          <button
                            type="button"
                            disabled={Boolean(actionBusy) || !currentAdmin.isOwner}
                            onClick={() => void handleApplyProposal(p.id)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-bold bg-emerald-500 text-[#06070B] hover:bg-emerald-400 disabled:opacity-45"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                              {actionBusy === `apply:${p.id}`
                                ? 'Applying & Running Final Tests...'
                                : 'Approve & Apply Patch'}
                            </span>
                          </button>
                        )}

                      {p.approvalStatus === 'Guardian Rejected' && !p.manualReviewedAt && (
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void handleRejectProposal(p.id, true)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                        >
                          <FileWarning className="h-3.5 w-3.5" />
                          <span>Mark Manually Reviewed</span>
                        </button>
                      )}

                      {(p.approvalStatus === 'Awaiting Admin Approval' ||
                        p.approvalStatus === 'Awaiting Guardian') && (
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void handleRejectProposal(p.id, false)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/10"
                        >
                          Reject
                        </button>
                      )}

                      {p.approvalStatus === 'Approved & Applied' && (
                        <button
                          type="button"
                          disabled={Boolean(actionBusy) || !currentAdmin.isOwner}
                          onClick={() => void handleRollbackProposal(p.id)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 disabled:opacity-45"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Rollback Checkpoint</span>
                        </button>
                      )}

                      {currentAdmin.isOwner &&
                        p.approvalStatus === 'Awaiting Admin Approval' && (
                          <button
                            type="button"
                            onClick={onOpenReauth}
                            className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white"
                          >
                            Reauth
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          {/* Sandbox Self-Improvement Lifecycle */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h4 className="font-semibold text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#A855F7]" />
                  <span>Sandbox Self-Improvement Lifecycle (7-Stage Boundary Verified)</span>
                </h4>
                <p className="text-[11px] text-slate-400">
                  Observe &rarr; Analyze &rarr; Plan &rarr; Execute &rarr; Test &rarr; Evaluate &rarr; Report. Protected security/auth/DB files &amp; rules are automatically rejected.
                </p>
              </div>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {dashboard.selfImprovementCycles?.length ?? 0} cycle(s) logged
              </span>
            </div>

            {currentAdmin.isOwner && (
              <form onSubmit={handleRunSelfImprovement} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <select
                  value={improveDept}
                  onChange={(e) => setImproveDept(e.target.value as AiDepartmentId)}
                  className="sm:col-span-3 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                >
                  {dashboard.controlCenter.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={improveTarget}
                  onChange={(e) => setImproveTarget(e.target.value)}
                  placeholder="Target optimization area (e.g., research_source_deduplication)..."
                  className="sm:col-span-6 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                />
                <button
                  type="submit"
                  disabled={Boolean(actionBusy)}
                  className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-md font-bold bg-[#A855F7] text-white hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{actionBusy === 'self_improve_run' ? 'Testing Sandbox...' : 'Run Sandbox Cycle'}</span>
                </button>
              </form>
            )}

            {(dashboard.selfImprovementCycles?.length ?? 0) > 0 && (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#06070B]">
                {dashboard.selfImprovementCycles!.slice(0, 8).map((cycle) => (
                  <div key={cycle.id} className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                        <span
                          className={`font-bold uppercase ${
                            cycle.status === 'Owner Approved' ||
                            cycle.status === 'Sandbox Passed · Awaiting Owner Approval'
                              ? 'text-emerald-400'
                              : 'text-red-400'
                          }`}
                        >
                          {cycle.status}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-[#00D4FF]">{cycle.departmentId}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-400">{cycle.id}</span>
                      </div>
                      <p className="font-semibold text-white break-words">Target: {cycle.targetArea}</p>
                      <p className="text-slate-300 break-words">{cycle.evaluationSummary}</p>
                      {cycle.blockedReason && (
                        <p className="text-red-300 break-words">Boundary Guard: {cycle.blockedReason}</p>
                      )}
                    </div>
                    {currentAdmin.isOwner &&
                      cycle.status === 'Sandbox Passed · Awaiting Owner Approval' && (
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void handleApproveSelfImprovement(cycle.id)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold bg-emerald-500 text-[#06070B] hover:bg-emerald-400 whitespace-nowrap shrink-0 disabled:opacity-45"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Owner Approve</span>
                        </button>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BODYGUARD RELAY NETWORK & AUDIT LOGS */}
      {dashboard && activeTab === 'relay_audit' && (
        <AiRelayAuditTab
          dashboard={dashboard}
          currentAdmin={currentAdmin}
          actionBusy={actionBusy}
          onDispatchRelay={handleDispatchRelay}
          onRetryRelay={handleRetryRelay}
          onSweepRelayTimeouts={handleSweepRelayTimeouts}
        />
      )}

      {/* TAB 5: INFRASTRUCTURE, QUEUE, SCHEDULER & MODEL ENGINE */}
      {dashboard && activeTab === 'infrastructure' && (
        <AiInfrastructureTab
          dashboard={dashboard}
          currentAdmin={currentAdmin}
          actionBusy={actionBusy}
          onEnqueueTask={handleEnqueueTask}
          onProcessNextTask={handleProcessNextTask}
          onReauthorizeTask={handleReauthorizeTask}
          onCancelTask={handleCancelTask}
          onToggleScheduler={handleToggleScheduler}
          onRunSchedulerTick={handleRunSchedulerTick}
          onSaveModelEngine={handleSaveModelEngine}
          onTestModelConnection={handleTestModelConnection}
          onCreateMemoryBackup={handleCreateMemoryBackup}
          onRestoreMemoryBackup={handleRestoreMemoryBackup}
        />
      )}
    </div>
  );
}
