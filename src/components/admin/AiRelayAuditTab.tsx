import React, { useState } from 'react';
import {
  Clock,
  Database,
  Network,
  RotateCcw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type { AdminAccountInfo } from '../../types';
import type {
  AiDashboardSnapshot,
  AiDepartmentId,
  AiModuleId,
  AiTaskPriority,
} from './aiTypes';

interface AiRelayAuditTabProps {
  dashboard: AiDashboardSnapshot;
  currentAdmin: AdminAccountInfo;
  actionBusy: string | null;
  onDispatchRelay: (input: {
    senderAi: AiDepartmentId | 'master_ai';
    receiverAi: AiDepartmentId | 'master_ai';
    missionId: string;
    priority: AiTaskPriority;
    category: 'diagnostic' | 'verification' | 'alert' | 'coordination' | 'repair' | 'recovery' | 'research' | 'learning';
    evidence: string;
    payloadSummary: string;
  }) => Promise<void>;
  onRetryRelay: (messageId: string) => Promise<void>;
  onSweepRelayTimeouts: () => Promise<void>;
}

export function AiRelayAuditTab({
  dashboard,
  currentAdmin,
  actionBusy,
  onDispatchRelay,
  onRetryRelay,
  onSweepRelayTimeouts,
}: AiRelayAuditTabProps) {
  const depts = dashboard.controlCenter.departments;
  const [relayFilter, setRelayFilter] = useState<'ALL' | 'DELIVERED' | 'FAILED_BLOCKED' | 'TIMED_OUT'>('ALL');
  const [auditDecisionFilter, setAuditDecisionFilter] = useState<
    'ALL' | 'PERMITTED' | 'BLOCKED' | 'WAITING_APPROVAL' | 'CONFIG_UPDATED' | 'MODIFIED'
  >('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | 'ok' | 'warning' | 'error'>('all');
  const [logModuleFilter, setLogModuleFilter] = useState<'all' | AiModuleId>('all');

  // Relay Test Form
  const [senderAi, setSenderAi] = useState<AiDepartmentId | 'master_ai'>('master_ai');
  const [receiverAi, setReceiverAi] = useState<AiDepartmentId | 'master_ai'>('guardian');
  const [missionId, setMissionId] = useState('msn_manual_relay_check');
  const [priority, setPriority] = useState<AiTaskPriority>('normal');
  const [category, setCategory] = useState<
    'diagnostic' | 'verification' | 'alert' | 'coordination' | 'repair' | 'recovery' | 'research' | 'learning'
  >('verification');
  const [evidence, setEvidence] = useState('Manual Admin relay envelope check');
  const [payloadSummary, setPayloadSummary] = useState('Verify Bodyguard relay policy and department readiness.');

  const filteredRelayMessages = dashboard.masterAi.relayMessages.filter((msg) => {
    if (relayFilter === 'DELIVERED') {
      return msg.deliveryStatus === 'Delivered' && msg.permissionStatus === 'Permitted';
    }
    if (relayFilter === 'TIMED_OUT') {
      return Boolean(msg.timedOut) || msg.deliveryStatus === 'Timed Out';
    }
    if (relayFilter === 'FAILED_BLOCKED') {
      return (
        msg.verificationStatus === 'Rejected' ||
        msg.permissionStatus === 'Blocked' ||
        msg.executionStatus === 'Failed' ||
        msg.deliveryStatus === 'Failed'
      );
    }
    return true;
  });

  const filteredAuditLogs = dashboard.controlCenter.auditLogs.filter((entry) =>
    auditDecisionFilter === 'ALL' ? true : entry.decision === auditDecisionFilter
  );

  const filteredSystemLogs = dashboard.logs.filter((log) => {
    if (logStatusFilter !== 'all' && log.status !== logStatusFilter) return false;
    if (logModuleFilter !== 'all' && log.module !== logModuleFilter) return false;
    return true;
  });

  const handleSubmitRelay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!missionId.trim() || !payloadSummary.trim()) return;
    await onDispatchRelay({
      senderAi,
      receiverAi,
      missionId: missionId.trim(),
      priority,
      category,
      evidence: evidence.trim(),
      payloadSummary: payloadSummary.trim(),
    });
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Bodyguard & Secure Relay Network */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Network className="h-4 w-4 text-[#00D4FF]" />
              <span>Bodyguard & Secure AI Relay Network ({dashboard.masterAi.relayMessages.length})</span>
            </h4>
            <p className="text-slate-400">
              All inter-AI communication passes through envelope verification, hop-loop limits, 30s duplicate suppression, and Owner permission gates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={relayFilter}
              onChange={(e) => setRelayFilter(e.target.value as 'ALL' | 'DELIVERED' | 'FAILED_BLOCKED' | 'TIMED_OUT')}
              className="min-h-[36px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1 text-white"
            >
              <option value="ALL">All Envelopes ({dashboard.masterAi.relayMessages.length})</option>
              <option value="DELIVERED">Delivered</option>
              <option value="FAILED_BLOCKED">Rejected / Blocked / Failed</option>
              <option value="TIMED_OUT">Timed Out</option>
            </select>
            <button
              type="button"
              disabled={Boolean(actionBusy)}
              onClick={() => void onSweepRelayTimeouts()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap disabled:opacity-45"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{actionBusy === 'relay_sweep' ? 'Sweeping...' : 'Sweep Timeouts'}</span>
            </button>
          </div>
        </div>

        {/* Interactive Test Relay Envelope Form */}
        <form
          onSubmit={handleSubmitRelay}
          className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5 space-y-3"
        >
          <p className="font-semibold text-white">Send Verified Relay Envelope</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <select
              value={senderAi}
              onChange={(e) => setSenderAi(e.target.value as AiDepartmentId | 'master_ai')}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
            >
              <option value="master_ai">From: master_ai</option>
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  From: {d.id}
                </option>
              ))}
            </select>
            <select
              value={receiverAi}
              onChange={(e) => setReceiverAi(e.target.value as AiDepartmentId | 'master_ai')}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
            >
              <option value="master_ai">To: master_ai</option>
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  To: {d.id}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) =>
                setCategory(
                  e.target.value as
                    | 'diagnostic'
                    | 'verification'
                    | 'alert'
                    | 'coordination'
                    | 'repair'
                    | 'recovery'
                    | 'research'
                    | 'learning'
                )
              }
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
            >
              <option value="verification">verification</option>
              <option value="diagnostic">diagnostic</option>
              <option value="coordination">coordination</option>
              <option value="research">research</option>
              <option value="learning">learning</option>
              <option value="alert">alert</option>
              <option value="repair">repair</option>
              <option value="recovery">recovery</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as AiTaskPriority)}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
            >
              <option value="normal">normal</option>
              <option value="high">high</option>
              <option value="critical">critical</option>
              <option value="low">low</option>
            </select>
            <input
              type="text"
              value={missionId}
              onChange={(e) => setMissionId(e.target.value)}
              placeholder="Mission ID"
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 font-mono text-white"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input
              type="text"
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              placeholder="Evidence (leave empty to test Bodyguard rejection)"
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
            />
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={payloadSummary}
                onChange={(e) => setPayloadSummary(e.target.value)}
                placeholder="Payload summary..."
                className="flex-1 min-h-[38px] rounded-lg border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-white"
              />
              <button
                type="submit"
                disabled={Boolean(actionBusy)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Dispatch</span>
              </button>
            </div>
          </div>
        </form>

        {/* Relay Traffic List */}
        {filteredRelayMessages.length === 0 ? (
          <p className="text-slate-400 py-2">No inter-AI relay messages match this filter.</p>
        ) : (
          <div className="divide-y divide-white/[0.06] max-h-[360px] overflow-y-auto border border-white/[0.06] rounded-lg bg-[#06070B]">
            {filteredRelayMessages.slice(0, 40).map((msg) => {
              const canRetry =
                currentAdmin.isOwner &&
                Boolean(msg.evidence?.trim()) &&
                (msg.timedOut ||
                  msg.deliveryStatus === 'Timed Out' ||
                  msg.deliveryStatus === 'Failed' ||
                  msg.permissionStatus === 'Blocked') &&
                (msg.retryCount || 0) < (msg.maxRetries ?? 2);
              return (
                <div key={msg.messageId} className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="text-white font-semibold">
                        {msg.senderAi} &rarr; {msg.receiverAi}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span
                        className={
                          msg.verificationStatus === 'Verified' ? 'text-emerald-400' : 'text-red-400'
                        }
                      >
                        {msg.verificationStatus}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span
                        className={
                          msg.permissionStatus === 'Permitted' ? 'text-[#00D4FF]' : 'text-red-400'
                        }
                      >
                        {msg.permissionStatus}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-400">{msg.messageType || msg.category}</span>
                      {msg.executionStatus && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span
                            className={
                              msg.executionStatus === 'Completed'
                                ? 'text-emerald-400'
                                : msg.executionStatus === 'Timed Out'
                                  ? 'text-amber-300'
                                  : msg.executionStatus === 'Failed' || msg.executionStatus === 'Blocked'
                                    ? 'text-red-400'
                                    : 'text-slate-400'
                            }
                          >
                            {msg.executionStatus}
                          </span>
                        </>
                      )}
                      {typeof msg.retryCount === 'number' && msg.retryCount > 0 && (
                        <span className="text-slate-400 tabular-nums">
                          · Retry {msg.retryCount}/{msg.maxRetries ?? 2}
                        </span>
                      )}
                      {msg.duplicateBlocked && <span className="text-amber-300">· Duplicate Blocked</span>}
                      {msg.loopDetected && <span className="text-red-400">· Loop Guard</span>}
                      {msg.conflictDetected && <span className="text-red-400">· Conflict</span>}
                    </div>
                    <p className="text-slate-200 break-words">{msg.payloadSummary}</p>
                    {msg.taskId && (
                      <p className="font-mono text-[10px] text-slate-500">
                        Task: {msg.taskId} · Envelope: {msg.messageId}
                      </p>
                    )}
                    {(msg.failureReason ||
                      (msg.reason && (msg.verificationStatus === 'Rejected' || msg.permissionStatus === 'Blocked'))) && (
                      <p className="text-red-300 text-[11px] break-words">
                        Reason: {msg.failureReason || msg.reason}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {new Date(msg.timestamp).toLocaleString()}
                    </span>
                    {canRetry && (
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() => void onRetryRelay(msg.messageId)}
                        className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00D4FF]/40 bg-[#00D4FF]/10 text-[#00D4FF] hover:bg-[#00D4FF]/20 font-mono text-[10px] disabled:opacity-45"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Immutable AI Control Audit Log */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Immutable AI Control Audit Log ({filteredAuditLogs.length})</span>
          </h4>
          <select
            value={auditDecisionFilter}
            onChange={(e) =>
              setAuditDecisionFilter(
                e.target.value as
                  | 'ALL'
                  | 'PERMITTED'
                  | 'BLOCKED'
                  | 'WAITING_APPROVAL'
                  | 'CONFIG_UPDATED'
                  | 'MODIFIED'
              )
            }
            className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
          >
            <option value="ALL">All Decisions</option>
            <option value="BLOCKED">BLOCKED</option>
            <option value="WAITING_APPROVAL">WAITING_APPROVAL</option>
            <option value="PERMITTED">PERMITTED</option>
            <option value="CONFIG_UPDATED">CONFIG_UPDATED</option>
            <option value="MODIFIED">MODIFIED</option>
          </select>
        </div>

        {filteredAuditLogs.length === 0 ? (
          <p className="text-slate-400 py-2">No control audit entries match this filter.</p>
        ) : (
          <div className="divide-y divide-white/[0.06] max-h-[380px] overflow-y-auto border border-white/[0.06] rounded-lg bg-[#06070B]">
            {filteredAuditLogs.slice(0, 60).map((entry) => (
              <div key={entry.id} className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span
                      className={`font-bold ${
                        entry.decision === 'BLOCKED'
                          ? 'text-red-400'
                          : entry.decision === 'CONFIG_UPDATED' || entry.decision === 'MODIFIED'
                            ? 'text-[#00D4FF]'
                            : entry.decision === 'WAITING_APPROVAL'
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                      }`}
                    >
                      {entry.decision}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-white">{entry.moduleId || entry.module || 'control_center'}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">{entry.action}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">
                      {entry.actor} ({entry.actorRole})
                    </span>
                  </div>
                  <p className="text-slate-300 break-words">
                    {entry.failureReason || entry.executionResult || entry.reason}
                  </p>
                  <p className="font-mono text-[10px] text-slate-500">
                    {entry.previousState} &rarr; {entry.newState}
                  </p>
                </div>
                <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sanitized AI System Logs (Preserved) */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-white flex items-center gap-2">
            <Database className="h-4 w-4 text-[#00D4FF]" />
            <span>AI System Logs (Sanitized · {filteredSystemLogs.length})</span>
          </h4>
          <div className="flex flex-wrap gap-2">
            <select
              value={logModuleFilter}
              onChange={(e) => setLogModuleFilter(e.target.value as 'all' | AiModuleId)}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
            >
              <option value="all">All Modules</option>
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value="master_ai">Master AI Core</option>
            </select>
            <select
              value={logStatusFilter}
              onChange={(e) => setLogStatusFilter(e.target.value as 'all' | 'ok' | 'warning' | 'error')}
              className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
            >
              <option value="all">All Statuses</option>
              <option value="ok">OK</option>
              <option value="warning">Warning</option>
              <option value="error">Error</option>
            </select>
          </div>
        </div>

        {filteredSystemLogs.length === 0 ? (
          <p className="text-slate-400 py-2">No matching AI system log entries.</p>
        ) : (
          <div className="divide-y divide-white/[0.06] max-h-[380px] overflow-y-auto border border-white/[0.06] rounded-lg bg-[#06070B]">
            {filteredSystemLogs.map((log) => (
              <div key={log.id} className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <span
                      className={`uppercase font-bold ${
                        log.status === 'error'
                          ? 'text-red-400'
                          : log.status === 'warning'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                      }`}
                    >
                      {log.status}
                    </span>
                    <span className="text-[#00D4FF]">{log.module}</span>
                    <span className="text-slate-400">{log.eventType}</span>
                    <span className="text-slate-500">by {log.actor}</span>
                  </div>
                  <p className="font-semibold text-white break-words">{log.summary}</p>
                  {log.details && <p className="text-slate-400 break-words">{log.details}</p>}
                </div>
                <div className="text-right font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                  <p>{new Date(log.timestamp).toLocaleString()}</p>
                  {typeof log.durationMs === 'number' && <p>{log.durationMs}ms</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
