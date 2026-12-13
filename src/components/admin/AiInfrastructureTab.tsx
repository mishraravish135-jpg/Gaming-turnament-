import React, { useState } from 'react';
import {
  Activity,
  Archive,
  Clock,
  Cpu,
  HardDrive,
  KeyRound,
  ListChecks,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import type { AdminAccountInfo } from '../../types';
import type {
  AiAutomationKey,
  AiDashboardSnapshot,
  AiDepartmentId,
  AiTaskPriority,
} from './aiTypes';

interface AiInfrastructureTabProps {
  dashboard: AiDashboardSnapshot;
  currentAdmin: AdminAccountInfo;
  actionBusy: string | null;
  onEnqueueTask: (input: {
    departmentId: AiDepartmentId;
    title: string;
    actionType: string;
    executionKind: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' | 'recovery' | 'owner_approved';
    automationKey: AiAutomationKey | null;
    priority: AiTaskPriority;
  }) => Promise<void>;
  onProcessNextTask: () => Promise<void>;
  onReauthorizeTask: (taskId: string) => Promise<void>;
  onCancelTask: (taskId: string) => Promise<void>;
  onToggleScheduler: (enabled: boolean) => Promise<void>;
  onRunSchedulerTick: () => Promise<void>;
  onSaveModelEngine: (input: {
    activeEngine: 'local-deterministic' | 'external-adapter';
    externalProviderName: string;
    externalModelName: string;
    externalEndpointUrl: string;
    externalApiKey?: string;
    clearExternalApiKey?: boolean;
    rateLimitPerMinute: number;
  }) => Promise<void>;
  onTestModelConnection: () => Promise<void>;
  onCreateMemoryBackup: (label: string) => Promise<void>;
  onRestoreMemoryBackup: (backupId: string) => Promise<void>;
}

export function AiInfrastructureTab({
  dashboard,
  currentAdmin,
  actionBusy,
  onEnqueueTask,
  onProcessNextTask,
  onReauthorizeTask,
  onCancelTask,
  onToggleScheduler,
  onRunSchedulerTick,
  onSaveModelEngine,
  onTestModelConnection,
  onCreateMemoryBackup,
  onRestoreMemoryBackup,
}: AiInfrastructureTabProps) {
  const infra = dashboard.infrastructure;
  const depts = dashboard.controlCenter.departments;

  // Enqueue Form State
  const [taskDept, setTaskDept] = useState<AiDepartmentId>('system_monitoring');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskExecKind, setTaskExecKind] = useState<'background' | 'scheduled' | 'autonomous' | 'recovery' | 'manual_readonly'>('background');
  const [taskPriority, setTaskPriority] = useState<AiTaskPriority>('normal');
  const [taskAutomationKey, setTaskAutomationKey] = useState<AiAutomationKey | ''>('backgroundAiTasks');

  // Model Engine Form State
  const [activeEngine, setActiveEngine] = useState<'local-deterministic' | 'external-adapter'>(
    infra.modelEngine.activeEngine
  );
  const [providerName, setProviderName] = useState(infra.modelEngine.externalProviderName || '');
  const [modelName, setModelName] = useState(infra.modelEngine.externalModelName || '');
  const [endpointUrl, setEndpointUrl] = useState(infra.modelEngine.externalEndpointUrl || '');
  const [externalApiKey, setExternalApiKey] = useState('');
  const [rateLimit, setRateLimit] = useState<number>(infra.modelEngine.rateLimitPerMinute || 20);

  // Backup State
  const [backupLabel, setBackupLabel] = useState('');

  const handleEnqueue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    await onEnqueueTask({
      departmentId: taskDept,
      title: taskTitle.trim(),
      actionType: 'inspect',
      executionKind: taskExecKind,
      automationKey: taskAutomationKey || null,
      priority: taskPriority,
    });
    setTaskTitle('');
  };

  const handleEngineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveModelEngine({
      activeEngine,
      externalProviderName: providerName.trim(),
      externalModelName: modelName.trim(),
      externalEndpointUrl: endpointUrl.trim(),
      ...(externalApiKey.trim() ? { externalApiKey: externalApiKey.trim() } : {}),
      rateLimitPerMinute: Number(rateLimit) || 20,
    });
    setExternalApiKey('');
  };

  const handleClearKey = async () => {
    setActiveEngine('local-deterministic');
    setExternalApiKey('');
    await onSaveModelEngine({
      activeEngine: 'local-deterministic',
      externalProviderName: providerName.trim(),
      externalModelName: modelName.trim(),
      externalEndpointUrl: endpointUrl.trim(),
      clearExternalApiKey: true,
      rateLimitPerMinute: Number(rateLimit) || 20,
    });
  };

  const engineDisplayStatus =
    infra.modelEngine.activeEngine === 'local-deterministic'
      ? 'Active (Local Fallback Ready)'
      : infra.modelEngine.connectionVerified
        ? 'Verified Active (External)'
        : infra.modelEngine.externalStatus;

  return (
    <div className="space-y-6 text-xs">
      {/* Model Engine Telemetry & Adapter Configuration */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#00D4FF]" />
              <span>Model Engine Status & Telemetry</span>
            </h4>
            <p className="text-slate-400">
              Local deterministic engine remains active as a permanent fallback. External model intelligence is never marked active unless valid credentials and a live connection test pass.
            </p>
          </div>
          <span
            className={`font-mono text-[11px] font-bold uppercase ${
              infra.modelEngine.connectionVerified && infra.modelEngine.activeEngine === 'external-adapter'
                ? 'text-emerald-400'
                : infra.modelEngine.activeEngine === 'local-deterministic' &&
                    (infra.modelEngine.externalStatus === 'Unconfigured' ||
                      infra.modelEngine.externalStatus === 'Configured · Untested' ||
                      infra.modelEngine.externalStatus === 'Credentials Required')
                  ? 'text-amber-300'
                  : 'text-red-400'
            }`}
          >
            {engineDisplayStatus} · External: {infra.modelEngine.externalStatus}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 font-mono tabular-nums">
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[10px] text-slate-400">Active Engine</p>
            <p className="text-white font-bold mt-0.5 truncate">{infra.modelEngine.activeEngine}</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[10px] text-slate-400">Credentials</p>
            <p className={infra.modelEngine.hasCredentials ? 'text-emerald-400 font-bold mt-0.5 truncate' : 'text-amber-300 font-bold mt-0.5 truncate'}>
              {infra.modelEngine.hasCredentials ? infra.modelEngine.apiKeyPreview || 'Configured' : 'Missing'}
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[10px] text-slate-400">Live Verification</p>
            <p className={infra.modelEngine.connectionVerified ? 'text-emerald-400 font-bold mt-0.5' : 'text-slate-300 font-bold mt-0.5'}>
              {infra.modelEngine.connectionVerified ? 'Verified' : 'Unverified'}
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[10px] text-slate-400">Model Calls</p>
            <p className="text-white font-bold mt-0.5">{infra.modelEngine.totalCalls}</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[10px] text-slate-400">Est. Tokens</p>
            <p className="text-white font-bold mt-0.5">{infra.modelEngine.totalTokensEstimated}</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[10px] text-slate-400">Failed Calls</p>
            <p className={infra.modelEngine.totalFailures > 0 ? 'text-red-400 font-bold mt-0.5' : 'text-white font-bold mt-0.5'}>
              {infra.modelEngine.totalFailures}
            </p>
          </div>
        </div>

        {(infra.modelEngine.lastTestResult || infra.modelEngine.lastError) && (
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] px-3 py-2 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className={infra.modelEngine.connectionVerified ? 'text-emerald-300' : 'text-amber-200'}>
              {infra.modelEngine.lastTestResult || `Last error: ${infra.modelEngine.lastError}`}
            </span>
            {infra.modelEngine.lastTestedAt && (
              <span className="text-slate-400 tabular-nums">
                Tested: {new Date(infra.modelEngine.lastTestedAt).toLocaleString()}
              </span>
            )}
          </div>
        )}

        {currentAdmin.isOwner && (
          <form onSubmit={handleEngineSubmit} className="space-y-2.5 pt-2 border-t border-white/[0.06]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
              <select
                value={activeEngine}
                onChange={(e) => setActiveEngine(e.target.value as 'local-deterministic' | 'external-adapter')}
                className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              >
                <option value="local-deterministic">Local Deterministic</option>
                <option value="external-adapter">External Model Adapter</option>
              </select>
              <input
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="External provider (e.g. openai, anthropic)"
                className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              />
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="External model ID"
                className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              />
              <input
                type="url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="HTTPS endpoint URL..."
                className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white lg:col-span-2"
              />
              <input
                type="number"
                min={1}
                max={120}
                value={rateLimit}
                onChange={(e) => setRateLimit(Number(e.target.value))}
                placeholder="Rate/min"
                className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <KeyRound className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={externalApiKey}
                  onChange={(e) => setExternalApiKey(e.target.value)}
                  placeholder={
                    infra.modelEngine.hasCredentials
                      ? `${infra.modelEngine.apiKeyPreview} — enter to rotate key`
                      : 'Server-only API Key (never returned to UI)'
                  }
                  className="w-full min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] pl-9 pr-3 py-2 font-mono text-white"
                />
              </div>
              <button
                type="submit"
                disabled={Boolean(actionBusy)}
                className="min-h-[40px] px-4 py-2 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] whitespace-nowrap disabled:opacity-50"
              >
                {actionBusy === 'model_engine' ? 'Saving...' : 'Save Engine Config'}
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy) || !infra.modelEngine.externalConfigured}
                onClick={() => void onTestModelConnection()}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold border border-[#00D4FF]/50 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 whitespace-nowrap disabled:opacity-45"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>{actionBusy === 'model_engine_test' ? 'Testing...' : 'Test Connection'}</span>
              </button>
              {infra.modelEngine.hasCredentials && (
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void handleClearKey()}
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/15 whitespace-nowrap disabled:opacity-50"
                >
                  Clear Key
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      {/* Central Priority Task Queue & Controlled Scheduler */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Scheduler Control */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#A855F7]" />
              <span>Controlled AI Scheduler</span>
            </h4>
            <span className={`font-mono text-[11px] font-bold ${infra.schedulerRunning ? 'text-emerald-400' : 'text-slate-400'}`}>
              {infra.schedulerRunning ? 'RUNNING' : 'STOPPED'}
            </span>
          </div>
          <div className="space-y-1.5 text-slate-300 font-mono text-[11px] tabular-nums">
            <p>Interval: {infra.schedulerIntervalSeconds}s</p>
            <p>Last Tick: {infra.lastSchedulerTickAt ? new Date(infra.lastSchedulerTickAt).toLocaleString() : 'Never'}</p>
            <p className="text-slate-400 font-sans break-words">
              Last Outcome: {infra.lastSchedulerOutcome || 'No scheduler ticks executed yet.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.06]">
            {currentAdmin.isOwner && (
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void onToggleScheduler(!infra.schedulerRunning)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-bold whitespace-nowrap disabled:opacity-50 ${
                  infra.schedulerRunning
                    ? 'bg-red-500 text-white hover:bg-red-400'
                    : 'bg-emerald-500 text-[#06070B] hover:bg-emerald-400'
                }`}
              >
                {infra.schedulerRunning ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{infra.schedulerRunning ? 'Stop Scheduler' : 'Start Scheduler'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={Boolean(actionBusy)}
              onClick={() => void onRunSchedulerTick()}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] font-semibold whitespace-nowrap disabled:opacity-50"
            >
              Run Manual Tick
            </button>
          </div>
        </div>

        {/* Central Task Queue */}
        <div className="xl:col-span-2 rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-[#00D4FF]" />
              <span>Central Priority Task Queue ({infra.taskQueue.length})</span>
            </h4>
            <button
              type="button"
              disabled={Boolean(actionBusy)}
              onClick={() => void onProcessNextTask()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] whitespace-nowrap disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Process Next Task</span>
            </button>
          </div>

          <form onSubmit={handleEnqueue} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <select
              value={taskDept}
              onChange={(e) => setTaskDept(e.target.value as AiDepartmentId)}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
            >
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id}
                </option>
              ))}
            </select>
            <select
              value={taskExecKind}
              onChange={(e) =>
                setTaskExecKind(
                  e.target.value as 'background' | 'scheduled' | 'autonomous' | 'recovery' | 'manual_readonly'
                )
              }
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
            >
              <option value="background">background</option>
              <option value="scheduled">scheduled</option>
              <option value="autonomous">autonomous</option>
              <option value="recovery">recovery</option>
              <option value="manual_readonly">manual_readonly</option>
            </select>
            <select
              value={taskPriority}
              onChange={(e) => setTaskPriority(e.target.value as AiTaskPriority)}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
            >
              <option value="normal">normal</option>
              <option value="high">high</option>
              <option value="critical">critical</option>
              <option value="low">low</option>
            </select>
            <select
              value={taskAutomationKey}
              onChange={(e) => setTaskAutomationKey(e.target.value as AiAutomationKey | '')}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
            >
              <option value="backgroundAiTasks">backgroundAiTasks</option>
              <option value="scheduledAiExecution">scheduledAiExecution</option>
              <option value="autoTournamentRefresh">autoTournamentRefresh</option>
              <option value="autoMaintenance">autoMaintenance</option>
              <option value="autoDbSync">autoDbSync</option>
              <option value="autoRepair">autoRepair</option>
              <option value="autoRecovery">autoRecovery</option>
              <option value="">No specific switch</option>
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title..."
                className="flex-1 min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
              />
              <button
                type="submit"
                disabled={Boolean(actionBusy)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-white hover:border-[#00D4FF] font-semibold whitespace-nowrap shrink-0"
              >
                Enqueue
              </button>
            </div>
          </form>

          {infra.taskQueue.length === 0 ? (
            <p className="text-slate-400">Task queue is empty.</p>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[280px] overflow-y-auto border border-white/[0.06] rounded-lg bg-[#06070B]">
              {infra.taskQueue.slice(0, 30).map((task) => (
                <div key={task.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`font-bold uppercase ${
                          task.status === 'completed'
                            ? 'text-emerald-400'
                            : task.status === 'paused' || task.status === 'waiting_approval'
                              ? 'text-amber-300'
                              : task.status === 'blocked' || task.status === 'failed' || task.status === 'cancelled'
                                ? 'text-red-400'
                                : 'text-[#00D4FF]'
                        }`}
                      >
                        {task.status}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-white">{task.departmentId}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-400">{task.priority} / {task.executionKind}</span>
                      {task.requiresReauthorization && (
                        <span className="text-amber-300 font-semibold">· Reauth Required</span>
                      )}
                    </div>
                    <p className="font-semibold text-white break-words">{task.title}</p>
                    {(task.decisionReason || task.resultSummary) && (
                      <p className="text-[11px] text-slate-400 break-words">
                        {task.resultSummary || task.decisionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {currentAdmin.isOwner && task.requiresReauthorization && task.status === 'paused' && (
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() => void onReauthorizeTask(task.id)}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 text-[#06070B] font-bold hover:bg-emerald-400 whitespace-nowrap"
                      >
                        <ShieldAlert className="h-3 w-3" />
                        <span>Reauthorize</span>
                      </button>
                    )}
                    {currentAdmin.isOwner &&
                      (task.status === 'queued' || task.status === 'paused') && (
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void onCancelTask(task.id)}
                          className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/15 whitespace-nowrap"
                        >
                          <XCircle className="h-3 w-3" />
                          <span>Cancel</span>
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Isolated AI Memory Backups & Restore */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#A855F7]" />
              <span>Isolated AI Memory Backups & Recovery Snapshots ({infra.memoryBackups.length})</span>
            </h4>
            <p className="text-slate-400">
              Memory backups isolate AI state from core tournament records. Restoring a snapshot requires Owner approval AND the Backup Restore switch to be ON.
            </p>
          </div>
          {currentAdmin.isOwner && (
            <div className="flex flex-wrap gap-2 shrink-0">
              <input
                type="text"
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder="Snapshot label..."
                className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              />
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={async () => {
                  await onCreateMemoryBackup(backupLabel.trim() || 'Manual AI memory snapshot');
                  setBackupLabel('');
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-bold bg-[#A855F7] text-white hover:bg-[#9333EA] whitespace-nowrap disabled:opacity-50"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>Create Backup</span>
              </button>
            </div>
          )}
        </div>

        {infra.memoryBackups.length === 0 ? (
          <p className="text-slate-400">No AI memory snapshots created yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-lg bg-[#06070B]">
            {infra.memoryBackups.map((bk) => (
              <div key={bk.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="font-bold text-white">{bk.id}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400 tabular-nums">SHA {bk.sha256.slice(0, 12)}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400 tabular-nums">{bk.sizeBytes} B</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400 tabular-nums">{new Date(bk.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-slate-200">{bk.label} · {bk.createdBy}</p>
                </div>
                {currentAdmin.isOwner && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void onRestoreMemoryBackup(bk.id)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 font-semibold whitespace-nowrap shrink-0 disabled:opacity-45"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore Snapshot</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
