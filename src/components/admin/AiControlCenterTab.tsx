import {
  AlertTriangle,
  CheckCircle2,
  History,
  Lock,
  Power,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAdminAuth } from '../../admin-portal/AdminAuthContext';
import type { AdminAccountInfo } from '../../types';
import { normalizeAutomationMeta } from './aiNormalizers';
import type { AiAutomationKey, AiDashboardSnapshot } from './aiTypes';

interface AiControlCenterTabProps {
  dashboard: AiDashboardSnapshot;
  currentAdmin: AdminAccountInfo;
  actionBusy: string | null;
  onToggleGlobal: (enabled: boolean) => Promise<void>;
  onToggleAutomation: (key: AiAutomationKey | string, enabled: boolean) => Promise<void>;
  onRollbackConfig: (version: number) => Promise<void>;
  onApproveConfig: (version: number) => Promise<void>;
  onOpenReauth: () => void;
  onJumpToTab: (tab: 'departments' | 'repairs' | 'infrastructure') => void;
}

export function AiControlCenterTab({
  dashboard,
  currentAdmin,
  actionBusy,
  onToggleGlobal,
  onToggleAutomation,
  onRollbackConfig,
  onApproveConfig,
  onOpenReauth,
  onJumpToTab,
}: AiControlCenterTabProps) {
  const { adminSession } = useAdminAuth();
  const cc = dashboard.controlCenter;
  const globalOn = cc.globalAutonomousAi;
  const safeAutomationMeta = normalizeAutomationMeta(cc.automationMeta);
  const recoveryMeta = safeAutomationMeta.filter((m) => m.category === 'recovery');
  const opsMeta = safeAutomationMeta.filter((m) => m.category === 'operations');
  const safeAutomations = cc.automations || {};
  const safeConfigHistory = Array.isArray(cc.configHistory) ? cc.configHistory : [];

  const reauthAgeMinutes = adminSession?.reauthenticatedAt
    ? Math.max(0, Math.floor((Date.now() - adminSession.reauthenticatedAt) / 60000))
    : null;
  const reauthActive = reauthAgeMinutes !== null && reauthAgeMinutes < 15;

  const pendingMissions = dashboard.masterAi.missions.filter(
    (m) => m.stage === 'Suggested' || m.stage === 'Approved'
  ).length;
  const pausedReauthTasks = dashboard.infrastructure.taskQueue.filter(
    (t) => t.requiresReauthorization && t.status === 'paused'
  ).length;
  const pendingRepairs = dashboard.guardianMonitoring.pendingProposalsCount;
  const totalPendingApprovals = pendingMissions + pausedReauthTasks + pendingRepairs;

  const riskTextTone = (risk: 'low' | 'medium' | 'high' | 'critical') => {
    if (risk === 'critical') return 'text-red-400';
    if (risk === 'high') return 'text-amber-300';
    if (risk === 'medium') return 'text-[#00D4FF]';
    return 'text-slate-400';
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Global Autonomous AI Master Switch */}
      <div
        className={`rounded-xl border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          globalOn
            ? 'border-emerald-500/35 bg-[#0D1017]'
            : 'border-red-500/35 bg-[#0D1017]'
        }`}
      >
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className={globalOn ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
              {globalOn ? 'GLOBAL AI ACTIVE' : 'GLOBAL AI PAUSED — ALL AUTONOMOUS OPERATIONS BLOCKED'}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-400 tabular-nums">Config v{cc.version}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-400 truncate">Updated by {cc.updatedBy}</span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-white">
            Global Autonomous AI Master Switch
          </h3>
          <p className="text-slate-300 leading-relaxed max-w-3xl">
            {globalOn
              ? 'Autonomous, scheduled, and background AI tasks are permitted only where individual department and automation switches are also ON. Restricted actions still require explicit Owner approval.'
              : 'All autonomous AI tasks, scheduled jobs, background workers, auto-repairs, and automated tournament or database operations are strictly halted at the backend execution gate. Core Admin login, RBAC, and manual DB operations remain unaffected.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!currentAdmin.isOwner ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-amber-500/35 bg-[#06070B] text-amber-300 font-medium">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">Owner Reauthentication Required</span>
            </div>
          ) : (
            <>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-mono text-[11px] ${
                  reauthActive
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {reauthActive
                    ? `Owner Verified (${Math.max(1, 15 - (reauthAgeMinutes || 0))}m left)`
                    : 'Reauth Needed'}
                </span>
              </span>
              <button
                type="button"
                onClick={onOpenReauth}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] font-medium whitespace-nowrap shrink-0"
              >
                Reauthenticate Owner
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void onToggleGlobal(!globalOn)}
                className={`min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                  globalOn
                    ? 'bg-red-500 text-white hover:bg-red-400'
                    : 'bg-emerald-500 text-[#06070B] hover:bg-emerald-400'
                }`}
              >
                <Power className="h-4 w-4" />
                <span>
                  {actionBusy === 'global_switch'
                    ? 'Updating...'
                    : globalOn
                      ? 'Disable Global AI'
                      : 'Enable Global AI'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Pending Owner Approvals Bar */}
      {totalPendingApprovals > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-[#0D1017] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-white">
                Waiting for Owner Approval (<span className="font-mono tabular-nums">{totalPendingApprovals}</span> pending item{totalPendingApprovals === 1 ? '' : 's'})
              </p>
              <p className="text-slate-400 font-mono tabular-nums text-[11px]">
                Master Missions: {pendingMissions} · Paused Queue Reauth: {pausedReauthTasks} · Repair Proposals: {pendingRepairs}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {pendingMissions > 0 && (
              <button
                type="button"
                onClick={() => onJumpToTab('departments')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
              >
                Review Missions
              </button>
            )}
            {pausedReauthTasks > 0 && (
              <button
                type="button"
                onClick={() => onJumpToTab('infrastructure')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
              >
                Reauthorize Tasks
              </button>
            )}
            {pendingRepairs > 0 && (
              <button
                type="button"
                onClick={() => onJumpToTab('repairs')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
              >
                Inspect Repairs
              </button>
            )}
          </div>
        </div>
      )}

      {/* 11 Granular Automation Switches */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-display text-base font-bold text-white">
              Granular Automation & Recovery Controls (11 Persistent Switches)
            </h4>
            <p className="text-slate-400">
              All 11 controls default to OFF on boot and persist across restarts. Recovery switches protect against unwanted resets, overwrites, or tournament regeneration.
            </p>
          </div>
          {!currentAdmin.isOwner && (
            <span className="text-[11px] font-mono text-amber-300">Read-Only (Owner permission needed to toggle)</span>
          )}
        </div>

        {/* Recovery & Safety Switches */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#06070B]/60">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-300" />
              <span className="font-semibold text-white">Recovery, Database & Configuration Restrictions</span>
            </div>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {recoveryMeta.filter((m) => Boolean(safeAutomations[m.key])).length}/{recoveryMeta.length} Enabled
            </span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {recoveryMeta.map((item) => {
              const isOn = Boolean(safeAutomations[item.key]);
              return (
                <div
                  key={item.key}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">{item.label}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className={`font-mono text-[11px] uppercase ${riskTextTone(item.risk)}`}>
                        {item.risk} risk
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-slate-500">{item.key}</span>
                    </div>
                    <p className="text-slate-400 leading-relaxed">{item.description}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`font-mono text-[11px] font-bold ${isOn ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {isOn ? 'ON' : 'OFF'}
                    </span>
                    <button
                      type="button"
                      disabled={!currentAdmin.isOwner || Boolean(actionBusy)}
                      onClick={() => void onToggleAutomation(item.key, !isOn)}
                      className={`min-h-[40px] min-w-[96px] px-3.5 py-2 rounded-lg font-semibold border transition-colors whitespace-nowrap disabled:opacity-45 ${
                        isOn
                          ? 'border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                      }`}
                    >
                      {actionBusy === `auto:${item.key}` ? 'Saving...' : isOn ? 'Turn OFF' : 'Turn ON'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Operations & Analysis Switches */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#06070B]/60">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#00D4FF]" />
              <span className="font-semibold text-white">Autonomous Operations, Scheduling & Diagnostics</span>
            </div>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {opsMeta.filter((m) => Boolean(safeAutomations[m.key])).length}/{opsMeta.length} Enabled
            </span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {opsMeta.map((item) => {
              const isOn = Boolean(safeAutomations[item.key]);
              return (
                <div
                  key={item.key}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">{item.label}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className={`font-mono text-[11px] uppercase ${riskTextTone(item.risk)}`}>
                        {item.risk} risk
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-slate-500">{item.key}</span>
                    </div>
                    <p className="text-slate-400 leading-relaxed">{item.description}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`font-mono text-[11px] font-bold ${isOn ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {isOn ? 'ON' : 'OFF'}
                    </span>
                    <button
                      type="button"
                      disabled={!currentAdmin.isOwner || Boolean(actionBusy)}
                      onClick={() => void onToggleAutomation(item.key, !isOn)}
                      className={`min-h-[40px] min-w-[96px] px-3.5 py-2 rounded-lg font-semibold border transition-colors whitespace-nowrap disabled:opacity-45 ${
                        isOn
                          ? 'border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                      }`}
                    >
                      {actionBusy === `auto:${item.key}` ? 'Saving...' : isOn ? 'Turn OFF' : 'Turn ON'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Configuration Version History & Rollback */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#06070B]/60">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#A855F7]" />
            <span className="font-semibold text-white">AI Control Configuration History & Rollback</span>
          </div>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            Current: v{cc.version} · {safeConfigHistory.length} saved snapshot(s)
          </span>
        </div>
        {safeConfigHistory.length === 0 ? (
          <div className="p-4 text-slate-400">No historical configuration snapshots recorded yet.</div>
        ) : (
          <div className="divide-y divide-white/[0.06] max-h-[420px] overflow-y-auto">
            {safeConfigHistory.map((snap) => (
              <div
                key={snap.version}
                className="px-4 py-3 flex flex-col md:flex-row md:items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="font-bold text-white tabular-nums">v{snap.version}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className={snap.globalAutonomousAi ? 'text-emerald-400' : 'text-red-400'}>
                      Global AI: {snap.globalAutonomousAi ? 'ON' : 'OFF'}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400 tabular-nums">
                      {new Date(snap.createdAt).toLocaleString()}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400 truncate">{snap.actor || snap.createdBy || 'system'}</span>
                    {snap.isManualHumanEdit && (
                      <>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-[#00D4FF] bg-[#00D4FF]/10 px-1.5 py-0.5 rounded text-[10px] font-semibold">
                          Manual Human Edit
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-slate-200 text-xs break-words">{snap.reason || snap.summary || 'Configuration update'}</p>

                  {/* Owner Approved Configuration Permanent Lock Banner */}
                  {snap.isOwnerApprovedLocked && (
                    <div className="mt-2 p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 font-mono text-[11px] space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                        <Lock className="h-3.5 w-3.5" />
                        <span>OWNER APPROVED CONFIGURATION</span>
                      </div>
                      <div className="text-emerald-300 font-semibold">STATUS: PERMANENTLY LOCKED</div>
                      <div className="text-slate-300">AI REPAIR: BLOCKED</div>
                      <div className="text-slate-300">AUTOMATIC RESTORE: BLOCKED</div>
                      <div className="text-slate-300">ROLLBACK ON THIS VERSION: BLOCKED</div>
                      <div className="text-slate-300">MANUAL OVERWRITE: BLOCKED</div>
                      {snap.approvedBy && (
                        <div className="text-[10px] text-slate-400 pt-1 border-t border-emerald-500/20">
                          Approved by {snap.approvedBy} on {snap.approvedAt ? new Date(snap.approvedAt).toLocaleString() : 'N/A'}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="shrink-0 flex flex-wrap items-center gap-2 self-start md:self-auto">
                  {snap.version === cc.version && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400 mr-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Active</span>
                    </span>
                  )}

                  {snap.isOwnerApprovedLocked ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 font-mono text-[11px]">
                      <Lock className="h-3.5 w-3.5" />
                      <span>Locked (Owner Approved)</span>
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!currentAdmin.isOwner || Boolean(actionBusy)}
                        onClick={() => void onApproveConfig(snap.version)}
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-45 text-xs font-medium whitespace-nowrap transition-colors"
                        title={currentAdmin.isOwner ? "Approve and permanently lock this configuration" : "Owner only"}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Approve & Lock</span>
                      </button>

                      {snap.version !== cc.version && (
                        <button
                          type="button"
                          disabled={!currentAdmin.isOwner || Boolean(actionBusy)}
                          onClick={() => void onRollbackConfig(snap.version)}
                          className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] disabled:opacity-45 text-xs whitespace-nowrap transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Rollback to v{snap.version}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
