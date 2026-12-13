import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Code2,
  Database,
  FileText,
  Lock,
  RefreshCw,
} from 'lucide-react';
import type {
  AiAgentFullActivityReport,
  AiAgentWindowMetrics,
  AiIntelligenceHubOverview,
  AiOperationalLiveStatus,
} from './aiTypes';

interface AiLiveActivityAnalyticsTabProps {
  overview: AiIntelligenceHubOverview | null;
  loadingOverview: boolean;
  windowMinutes: 10 | 15;
  onChangeWindowMinutes: (mins: 10 | 15) => void;
  onRefreshOverview: () => Promise<void>;
}

type ActivitySubView = 'activity' | 'data_collection' | 'code_changes' | 'performance';

export function AiLiveActivityAnalyticsTab({
  overview,
  loadingOverview,
  windowMinutes,
  onChangeWindowMinutes,
  onRefreshOverview,
}: AiLiveActivityAnalyticsTabProps) {
  const [subView, setSubView] = useState<ActivitySubView>('activity');
  const [timeScope, setTimeScope] = useState<'recent' | 'historical'>('recent');
  const [selectedAiId, setSelectedAiId] = useState<string>('all');

  const reports = overview?.activityReports || [];
  const filteredReports = useMemo(() => {
    if (selectedAiId === 'all') return reports;
    return reports.filter((r) => r.aiId === selectedAiId);
  }, [reports, selectedAiId]);

  const dataRecords = useMemo(() => {
    const all = overview?.collectedDataRecords || [];
    if (selectedAiId === 'all') return all;
    return all.filter((d) => d.aiId === selectedAiId);
  }, [overview?.collectedDataRecords, selectedAiId]);

  const codeChanges = overview?.codeChangeHistory || [];
  const performance = overview?.performanceAnalytics || [];

  const statusTone = (status: AiOperationalLiveStatus) => {
    switch (status) {
      case 'Working':
      case 'Researching':
      case 'Analyzing':
        return 'text-[#00D4FF]';
      case 'Completed':
        return 'text-emerald-400';
      case 'Waiting for Approval':
        return 'text-amber-300';
      case 'Failed':
        return 'text-red-400';
      case 'Offline':
        return 'text-slate-500';
      default:
        return 'text-slate-300';
    }
  };

  const formatDateOrNa = (iso: string | null | undefined): string => {
    if (!iso) return 'Not Available';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? 'Not Available' : d.toLocaleString();
  };

  const getMetrics = (rep: AiAgentFullActivityReport): AiAgentWindowMetrics =>
    timeScope === 'recent' ? rep.recentWindow : rep.historical;

  if (loadingOverview && !overview) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-6 text-xs text-slate-400">
        Loading complete AI activity, data collection, code change history &amp; performance telemetry...
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Top Toolbar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'activity' as const, label: 'All AI Live Activity', icon: Activity },
            { id: 'data_collection' as const, label: `Data Collection (${overview?.collectedDataRecords.length ?? 0})`, icon: Database },
            { id: 'code_changes' as const, label: `Code & Config History (${codeChanges.length})`, icon: Code2 },
            { id: 'performance' as const, label: 'Performance Analytics', icon: BarChart3 },
          ].map((item) => {
            const Icon = item.icon;
            const active = subView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubView(item.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium border transition-colors ${
                  active
                    ? 'bg-[#00D4FF]/15 border-[#00D4FF]/50 text-[#00D4FF]'
                    : 'bg-[#06070B] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <select
            value={selectedAiId}
            onChange={(e) => setSelectedAiId(e.target.value)}
            className="min-h-[36px] rounded-lg border border-white/15 bg-[#06070B] px-2.5 py-1 text-white"
          >
            <option value="all">All AI Minds (Master + 14)</option>
            {reports.map((r) => (
              <option key={r.aiId} value={r.aiId}>
                {r.aiName} ({r.liveStatus})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void onRefreshOverview()}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: ALL AI LIVE ACTIVITY & HISTORICAL REPORT */}
      {subView === 'activity' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <Clock className="h-3.5 w-3.5 text-[#00D4FF]" />
                <span className="text-white font-bold">Timeframe Selector</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-400 tabular-nums">
                  Server Boot: {formatDateOrNa(overview?.serverBootTime)}
                </span>
              </div>
              <p className="text-slate-400">
                Inspect authentic live execution logs across the last 10–15 minutes or full historical records since ON. Absent records display <span className="font-mono text-slate-200">Not Available</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setTimeScope('recent');
                  onChangeWindowMinutes(10);
                }}
                className={`min-h-[34px] px-3 py-1 rounded-lg border ${
                  timeScope === 'recent' && windowMinutes === 10
                    ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF] font-bold'
                    : 'border-white/10 bg-[#06070B] text-slate-400 hover:text-white'
                }`}
              >
                Last 10 Min
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimeScope('recent');
                  onChangeWindowMinutes(15);
                }}
                className={`min-h-[34px] px-3 py-1 rounded-lg border ${
                  timeScope === 'recent' && windowMinutes === 15
                    ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF] font-bold'
                    : 'border-white/10 bg-[#06070B] text-slate-400 hover:text-white'
                }`}
              >
                Last 15 Min
              </button>
              <button
                type="button"
                onClick={() => setTimeScope('historical')}
                className={`min-h-[34px] px-3 py-1 rounded-lg border ${
                  timeScope === 'historical'
                    ? 'border-[#A855F7] bg-[#A855F7]/15 text-[#A855F7] font-bold'
                    : 'border-white/10 bg-[#06070B] text-slate-400 hover:text-white'
                }`}
              >
                Full Historical
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {filteredReports.map((rep) => {
              const m = getMetrics(rep);
              return (
                <div
                  key={rep.aiId}
                  className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] pb-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className={`font-bold uppercase ${statusTone(rep.liveStatus)}`}>
                          {rep.liveStatus}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-white font-bold">{rep.aiName}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className={rep.enabled ? 'text-emerald-400' : 'text-red-400'}>
                          {rep.enabled ? 'ON' : 'OFF'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">{rep.department}</p>
                    </div>

                    <div className="text-right font-mono text-[10px] text-slate-400 tabular-nums space-y-0.5 shrink-0">
                      <div>Boot ON: <span className="text-slate-200">{formatDateOrNa(rep.bootOnTime)}</span></div>
                      <div>Last Active: <span className="text-slate-200">{formatDateOrNa(rep.lastActiveTime)}</span></div>
                    </div>
                  </div>

                  {/* Single-Row Tabular Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 font-mono tabular-nums">
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Tasks (Done/Pend/Fail)</p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {m.tasksTotal > 0 ? `${m.completedTasks}/${m.pendingTasks}/${m.failedTasks}` : 'Not Available'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Code / Config</p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {m.codeChangesCount > 0 || m.configChangesCount > 0 ? `${m.codeChangesCount} / ${m.configChangesCount}` : 'Not Available'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Data Collected</p>
                      <p className="text-sm font-bold text-[#00D4FF] mt-0.5">
                        {m.collectedDataCount > 0 ? `${m.collectedDataCount} rec` : 'Not Available'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Research Records</p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {m.researchRecordsCount > 0 ? m.researchRecordsCount : 'Not Available'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Memory Saved</p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {m.memoryRecordsSaved > 0 ? m.memoryRecordsSaved : 'Not Available'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Decisions</p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {m.decisionsMadeCount > 0 ? m.decisionsMadeCount : 'Not Available'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Problems Found</p>
                      <p className={`text-sm font-bold mt-0.5 ${m.problemsFoundCount > 0 ? 'text-amber-300' : 'text-slate-300'}`}>
                        {m.problemsFoundCount > 0 ? m.problemsFoundCount : 'Not Available'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] text-slate-500">Relay (Peer / Master)</p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {m.reportsToOtherAisCount > 0 || m.reportsToMasterAiCount > 0
                          ? `${m.reportsToOtherAisCount} / ${m.reportsToMasterAiCount}`
                          : 'Not Available'}
                      </p>
                    </div>
                  </div>

                  {/* Detailed Evidence Strips */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5 space-y-1">
                      <p className="font-mono text-[10px] uppercase text-slate-500">Tasks ({m.windowLabel})</p>
                      {m.taskSummaries.length === 0 ? (
                        <p className="text-slate-500">Not Available</p>
                      ) : (
                        m.taskSummaries.slice(0, 4).map((t, idx) => (
                          <p key={idx} className="text-slate-300 truncate">• {t}</p>
                        ))
                      )}
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5 space-y-1">
                      <p className="font-mono text-[10px] uppercase text-slate-500">Sources &amp; Collected Data</p>
                      {m.collectedDataSources.length === 0 ? (
                        <p className="text-slate-500">Not Available</p>
                      ) : (
                        m.collectedDataSources.slice(0, 4).map((src, idx) => (
                          <p key={idx} className="text-slate-300 font-mono text-[10px] truncate">• {src}</p>
                        ))
                      )}
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5 space-y-1">
                      <p className="font-mono text-[10px] uppercase text-slate-500">Files Changed &amp; Memory Preview</p>
                      {m.modifiedFiles.length > 0 ? (
                        m.modifiedFiles.slice(0, 3).map((f, idx) => (
                          <p key={idx} className="text-[#00D4FF] font-mono text-[10px] truncate">• {f}</p>
                        ))
                      ) : rep.memoryItemsPreview.length > 0 ? (
                        rep.memoryItemsPreview.slice(0, 3).map((mem, idx) => (
                          <p key={idx} className="text-slate-300 truncate">• {mem}</p>
                        ))
                      ) : (
                        <p className="text-slate-500">Not Available</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 2: DATA COLLECTION REPORT */}
      {subView === 'data_collection' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between">
            <h5 className="font-semibold text-white flex items-center gap-2">
              <Database className="h-4 w-4 text-[#00D4FF]" />
              <span>AI Data Collection Ledger &amp; Exact Sources ({dataRecords.length})</span>
            </h5>
            <span className="font-mono text-[10px] text-slate-400">Verified sources only</span>
          </div>
          {dataRecords.length === 0 ? (
            <div className="p-4 text-slate-400">Not Available — zero data collection events recorded for this filter.</div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[540px] overflow-y-auto">
              {dataRecords.map((rec) => (
                <div key={rec.id} className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                      <span className="text-[#00D4FF] font-bold uppercase">{rec.aiId}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-400 uppercase">{rec.sourceType}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-300 break-all">{rec.source}</span>
                    </div>
                    <p className="text-slate-200 break-words">{rec.summary}</p>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                    {new Date(rec.recordedAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: CODE & CONFIG CHANGE HISTORY */}
      {subView === 'code_changes' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between">
            <h5 className="font-semibold text-white flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#A855F7]" />
              <span>AI Code, Repair Patch &amp; Config Version History ({codeChanges.length})</span>
            </h5>
            <span className="font-mono text-[10px] text-slate-400">Before / After Preserved</span>
          </div>
          {codeChanges.length === 0 ? (
            <div className="p-4 text-slate-400">Not Available — zero code or configuration changes recorded.</div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[560px] overflow-y-auto">
              {codeChanges.map((item) => (
                <div key={item.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                      <span className="text-[#00D4FF] font-bold uppercase">{item.changeType}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-300">By {item.actor}</span>
                      {item.lockedImmutable && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                            <Lock className="h-3 w-3" /> OWNER_APPROVED_LOCKED
                          </span>
                        </>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {new Date(item.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="font-semibold text-white">{item.title}</p>
                  <p className="font-mono text-[10px] text-slate-400">
                    Files: {item.modifiedFiles.length > 0 ? item.modifiedFiles.join(', ') : 'Not Available'} · Status: {item.approvalStatus}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[10px]">
                    <div className="rounded border border-white/[0.06] bg-[#06070B] p-2.5 text-slate-400 whitespace-pre-wrap break-all">
                      <span className="block text-slate-500 uppercase mb-1">Before</span>
                      {item.beforeSnapshot}
                    </div>
                    <div className="rounded border border-white/[0.06] bg-[#06070B] p-2.5 text-emerald-300 whitespace-pre-wrap break-all">
                      <span className="block text-slate-500 uppercase mb-1">After</span>
                      {item.afterSnapshot}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: PERFORMANCE ANALYTICS */}
      {subView === 'performance' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between">
            <h5 className="font-semibold text-white flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              <span>AI Performance &amp; Reliability Analytics ({performance.length} Units)</span>
            </h5>
            <span className="font-mono text-[10px] text-slate-400">Measured Execution Metrics</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#06070B]/70 font-mono text-[10px] text-slate-400 uppercase">
                  <th className="py-2.5 px-4">AI Unit</th>
                  <th className="py-2.5 px-3">Live Status</th>
                  <th className="py-2.5 px-3 text-right">Total Runs</th>
                  <th className="py-2.5 px-3 text-right">Success / Failed</th>
                  <th className="py-2.5 px-3 text-right">Success Rate</th>
                  <th className="py-2.5 px-3 text-right">Avg Latency</th>
                  <th className="py-2.5 px-4 text-right">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono text-[11px] tabular-nums">
                {performance.map((p) => (
                  <tr key={p.aiId} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4 font-sans font-semibold text-white">{p.aiName}</td>
                    <td className={`py-2.5 px-3 font-bold uppercase ${statusTone(p.liveStatus)}`}>{p.liveStatus}</td>
                    <td className="py-2.5 px-3 text-right text-white">{p.totalRuns}</td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="text-emerald-400">{p.successfulRuns}</span> /{' '}
                      <span className={p.failedRuns > 0 ? 'text-red-400 font-bold' : 'text-slate-400'}>{p.failedRuns}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#00D4FF]">
                      {p.totalRuns > 0 ? `${p.successRatePct}%` : 'Not Available'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300">
                      {p.avgDurationMs > 0 ? `${p.avgDurationMs}ms` : 'Not Available'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-400">
                      {formatDateOrNa(p.lastActiveTime)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
