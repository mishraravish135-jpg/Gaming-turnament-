import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  Play,
  Power,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AdminAccountInfo } from '../../types';
import type {
  AiAskResponse,
  AiDashboardSnapshot,
  AiDepartmentId,
  AiDepartmentStatus,
  AiModuleAnalysisResult,
} from './aiTypes';

interface AiDepartmentsTabProps {
  dashboard: AiDashboardSnapshot;
  currentAdmin: AdminAccountInfo;
  actionBusy: string | null;
  onToggleDepartment: (deptId: AiDepartmentId, enabled: boolean) => Promise<void>;
  onRunDepartment: (deptId: AiDepartmentId, focusTopic?: string) => Promise<AiModuleAnalysisResult | null>;
  onDispatchMission: (input: {
    title: string;
    objective: string;
    targetDepartments: AiDepartmentId[];
    executionKind: 'manual_readonly' | 'autonomous';
  }) => Promise<void>;
  onApproveMission: (missionId: string) => Promise<void>;
  onExecuteMission: (missionId: string) => Promise<void>;
  onAskMasterAi: (question: string) => Promise<AiAskResponse | null>;
  onClearMemory: (deptId: AiDepartmentId) => Promise<void>;
}

const QUICK_PROMPTS = [
  'Which tournaments need admin attention before start time?',
  'Summarize duplicate Free Fire UIDs or registration anomalies.',
  'Check Firebase sync status, tombstones, and security warnings.',
  'Are there any unresolved runtime bugs or test discrepancies?',
];

export function AiDepartmentsTab({
  dashboard,
  currentAdmin,
  actionBusy,
  onToggleDepartment,
  onRunDepartment,
  onDispatchMission,
  onApproveMission,
  onExecuteMission,
  onAskMasterAi,
  onClearMemory,
}: AiDepartmentsTabProps) {
  const depts = dashboard.controlCenter.departments;
  const [selectedDept, setSelectedDept] = useState<AiDepartmentId>('tournament_mgmt');
  const [focusTopic, setFocusTopic] = useState('');
  const [inspectionResult, setInspectionResult] = useState<AiModuleAnalysisResult | null>(null);
  const [expandedMemoryDept, setExpandedMemoryDept] = useState<AiDepartmentId | null>(null);

  // Master AI Q&A State
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<
    {
      q: string;
      answer: string | null;
      highlights: string[];
      statusMsg: string;
      modelUsed: string | null;
      blocked?: boolean;
    }[]
  >([]);

  // Mission Dispatcher State
  const [missionTitle, setMissionTitle] = useState('');
  const [missionObjective, setMissionObjective] = useState('');
  const [missionExecKind, setMissionExecKind] = useState<'manual_readonly' | 'autonomous'>('manual_readonly');
  const [missionTargets, setMissionTargets] = useState<AiDepartmentId[]>([
    'security',
    'database',
    'tournament_mgmt',
    'player_reg',
    'testing',
    'guardian',
  ]);

  const statusTextTone = (status: AiDepartmentStatus) => {
    switch (status) {
      case 'ACTIVE':
        return 'text-emerald-400';
      case 'DISABLED':
        return 'text-slate-400';
      case 'PAUSED':
        return 'text-amber-300';
      case 'BLOCKED':
      case 'ERROR':
        return 'text-red-400';
      case 'WAITING FOR APPROVAL':
        return 'text-[#00D4FF]';
      default:
        return 'text-slate-300';
    }
  };

  const handleRunInspection = async (deptId: AiDepartmentId) => {
    setSelectedDept(deptId);
    const out = await onRunDepartment(deptId, focusTopic.trim() || undefined);
    if (out) {
      setInspectionResult(out);
    }
  };

  const handleSubmitQuestion = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setAsking(true);
    try {
      const res = await onAskMasterAi(trimmed);
      if (res) {
        setQaHistory((prev) => [
          {
            q: trimmed,
            answer: res.answer,
            highlights: Array.isArray(res.deterministicHighlights) ? res.deterministicHighlights : [],
            statusMsg: res.aiStatusMessage,
            modelUsed: res.modelUsed,
            blocked: res.blocked,
          },
          ...prev.slice(0, 6),
        ]);
        setQuestion('');
      }
    } finally {
      setAsking(false);
    }
  };

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!missionTitle.trim() || !missionObjective.trim()) return;
    await onDispatchMission({
      title: missionTitle.trim(),
      objective: missionObjective.trim(),
      targetDepartments: missionTargets,
      executionKind: missionExecKind,
    });
    setMissionTitle('');
    setMissionObjective('');
  };

  const toggleTargetDept = (id: AiDepartmentId) => {
    setMissionTargets((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6 text-xs">
      {/* MASTER AI CENTRAL COORDINATOR + Q&A */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
        {/* Left: Ask Master AI Core */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#A855F7]" />
                  <span>BOOYAH ARENA Master AI Core</span>
                </h4>
                <span className="font-mono text-[11px] text-slate-400">
                  Engine: {dashboard.infrastructure.modelEngine.activeEngine}
                </span>
              </div>
              <p className="text-slate-400">
                Internal central intelligence coordinating all {depts.length} departments against live tournament, registration, security, research, and learning records (zero external Gemini dependency).
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={asking}
                  onClick={() => void handleSubmitQuestion(prompt)}
                  className="min-h-[34px] rounded-lg border border-white/10 bg-[#06070B] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-[#00D4FF] hover:text-white text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmitQuestion(question);
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                required
                minLength={3}
                maxLength={500}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Query live tournaments, duplicate UIDs, Firebase sync, or runtime errors..."
                className="flex-1 min-h-[42px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              />
              <button
                type="submit"
                disabled={asking}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{asking ? 'Analyzing...' : 'Ask Master AI'}</span>
              </button>
            </form>
          </div>

          {qaHistory.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-white/[0.08] max-h-[320px] overflow-y-auto">
              {qaHistory.map((item, idx) => (
                <div key={idx} className="space-y-2 pb-3 border-b border-white/[0.06] last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-[#00D4FF] break-words">Q: {item.q}</p>
                    <span className="font-mono text-[10px] text-slate-400">
                      {item.statusMsg}
                      {item.modelUsed ? ` · ${item.modelUsed}` : ''}
                    </span>
                  </div>
                  {item.answer && (
                    <p className="whitespace-pre-wrap text-slate-200 leading-relaxed">{item.answer}</p>
                  )}
                  {item.highlights.length > 0 && (
                    <ul className="space-y-1 text-slate-300 bg-[#06070B] rounded-lg border border-white/[0.06] p-2.5">
                      {item.highlights.map((h, i) => (
                        <li key={i}>• {h}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Master AI Mission Dispatcher */}
        <form
          onSubmit={handleCreateMission}
          className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#00D4FF]" />
                <span>Coordinate Multi-Department Mission</span>
              </h4>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {missionTargets.length}/{depts.length} target depts
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={missionTitle}
                onChange={(e) => setMissionTitle(e.target.value)}
                placeholder="Mission title (e.g., Pre-Match Integrity Check)"
                className="sm:col-span-2 min-h-[42px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              />
              <select
                value={missionExecKind}
                onChange={(e) => setMissionExecKind(e.target.value as 'manual_readonly' | 'autonomous')}
                className="min-h-[42px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              >
                <option value="manual_readonly">Read-Only Evaluation</option>
                <option value="autonomous">Autonomous Mode</option>
              </select>
            </div>

            <textarea
              rows={2}
              required
              value={missionObjective}
              onChange={(e) => setMissionObjective(e.target.value)}
              placeholder="Objective for targeted departments to evaluate via Bodyguard Relay..."
              className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
            />

            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-400 font-medium">Target AI Departments</p>
              <div className="flex flex-wrap gap-1.5">
                {depts.map((d) => {
                  const selected = missionTargets.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => toggleTargetDept(d.id)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-md border text-[11px] font-mono transition-colors ${
                        selected
                          ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                          : 'border-white/10 bg-[#06070B] text-slate-400 hover:text-white'
                      }`}
                    >
                      {d.id}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={Boolean(actionBusy)}
            className="min-h-[42px] w-full sm:w-auto self-start inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{actionBusy === 'dispatch_mission' ? 'Evaluating Departments...' : 'Dispatch Mission Plan'}</span>
          </button>
        </form>
      </div>

      {/* Mission Board: Suggestions vs Approved vs Executed vs Blocked */}
      {dashboard.masterAi.missions.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#06070B]/60">
            <h4 className="font-semibold text-white">
              Master AI Missions & Suggestions vs Approved Actions ({dashboard.masterAi.missions.length})
            </h4>
            <span className="font-mono text-[11px] text-slate-400">
              Requires Owner Approval &rarr; Execution Gate Check
            </span>
          </div>
          <div className="divide-y divide-white/[0.06] max-h-[440px] overflow-y-auto">
            {dashboard.masterAi.missions.slice(0, 10).map((m) => (
              <div key={m.id} className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`font-bold uppercase ${
                          m.stage === 'Completed'
                            ? 'text-emerald-400'
                            : m.stage === 'Approved' || m.stage === 'Executing'
                              ? 'text-[#00D4FF]'
                              : m.stage === 'Blocked' || m.stage === 'Failed'
                                ? 'text-red-400'
                                : 'text-amber-300'
                        }`}
                      >
                        {m.stage}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-400">{m.id}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-400 tabular-nums">{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <h5 className="font-display text-base font-bold text-white break-words">{m.title}</h5>
                    <p className="text-slate-300 break-words">{m.objective}</p>
                    <p className="text-[11px] text-slate-400 break-words">{m.decisionNotes}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {m.stage === 'Suggested' && (
                      <button
                        type="button"
                        disabled={!currentAdmin.isOwner || Boolean(actionBusy)}
                        onClick={() => void onApproveMission(m.id)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-45 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Approve Plan</span>
                      </button>
                    )}
                    {m.stage === 'Approved' && (
                      <button
                        type="button"
                        disabled={!currentAdmin.isOwner || Boolean(actionBusy)}
                        onClick={() => void onExecuteMission(m.id)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-emerald-500 text-[#06070B] hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Execute Approved</span>
                      </button>
                    )}
                  </div>
                </div>

                {m.conflictFindings.length > 0 && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 space-y-1 text-amber-200">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Cross-Department Conflict Detected</span>
                    </div>
                    {m.conflictFindings.map((c, idx) => (
                      <p key={idx}>{c}</p>
                    ))}
                  </div>
                )}

                {m.suggestions.length > 0 && (
                  <div className="text-[11px] text-slate-300 space-y-1 bg-[#06070B] rounded-lg border border-white/[0.06] p-3">
                    <p className="font-mono text-[10px] uppercase text-slate-400">
                      Department Recommendations ({m.suggestions.length})
                    </p>
                    {m.suggestions.slice(0, 5).map((s, idx) => (
                      <p key={idx}>• {s}</p>
                    ))}
                  </div>
                )}

                {m.planSteps && m.planSteps.length > 0 && (
                  <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3 space-y-1.5">
                    <p className="font-mono text-[10px] uppercase text-[#00D4FF] font-bold">
                      Multi-Step Orchestration Plan ({m.planSteps.length} steps)
                    </p>
                    <div className="divide-y divide-white/[0.05]">
                      {m.planSteps.map((step) => (
                        <div key={step.stepNumber} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="min-w-0 flex-1">
                            <span className="font-mono text-[10px] text-slate-500 mr-1.5">#{step.stepNumber}</span>
                            <span className="font-semibold text-white">{step.departmentId}</span>
                            <span className="text-slate-400 ml-2">{step.purpose}</span>
                          </div>
                          <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums shrink-0">
                            <span
                              className={
                                step.status === 'completed'
                                  ? 'text-emerald-400 uppercase'
                                  : step.status === 'failed' || step.status === 'blocked'
                                    ? 'text-red-400 uppercase'
                                    : 'text-[#00D4FF] uppercase'
                              }
                            >
                              {step.status}
                            </span>
                            {typeof step.durationMs === 'number' && (
                              <span className="text-slate-500">{step.durationMs}ms</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {m.selfEvaluation && (
                  <div className="rounded-lg border border-[#A855F7]/25 bg-[#A855F7]/5 p-3 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-[#E9D5FF] font-bold uppercase">Master AI Self-Evaluation</span>
                      <span className="text-[#00D4FF] tabular-nums">
                        Confidence: {m.selfEvaluation.confidencePct}% · OK: {m.selfEvaluation.departmentsSucceeded}/{m.selfEvaluation.departmentsTargeted} · Disabled: {m.selfEvaluation.departmentsDisabled} · Failed: {m.selfEvaluation.departmentsFailed}
                      </span>
                    </div>
                    {m.selfEvaluation.errorAnalysis.length > 0 && (
                      <p className="text-amber-200 break-words">
                        Error Analysis: {m.selfEvaluation.errorAnalysis.join(' | ')}
                      </p>
                    )}
                    <p className="text-slate-300 break-words">
                      Next Action: {m.selfEvaluation.nextRecommendedAction}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selected Department Inspection Output */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="font-semibold text-white">Department Inspection Console (Read-Only Check)</h4>
            <p className="text-slate-400">
              Select any of the {depts.length} AI departments below or run a manual read-only check right here.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value as AiDepartmentId)}
              className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
            >
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.enabled ? 'ON' : 'OFF'})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={focusTopic}
              onChange={(e) => setFocusTopic(e.target.value)}
              placeholder="Optional focus topic..."
              className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
            />
            <button
              type="button"
              disabled={Boolean(actionBusy)}
              onClick={() => void handleRunInspection(selectedDept)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{actionBusy?.startsWith('module:') ? 'Inspecting...' : 'Run Inspection'}</span>
            </button>
          </div>
        </div>

        {inspectionResult && (
          <div className="pt-4 border-t border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="font-display text-base font-bold text-white">
                {inspectionResult.moduleName} · Inspection Report
              </h5>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {inspectionResult.aiStatusMessage} · {inspectionResult.durationMs}ms
              </span>
            </div>

            {inspectionResult.blocked ? (
              <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-red-200">
                Blocked by Owner AI Control Center: {inspectionResult.gateReason || inspectionResult.aiStatusMessage}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {Object.entries(inspectionResult.metrics).map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5">
                      <p className="text-[10px] font-mono text-slate-400 truncate">{k}</p>
                      <p className="font-mono font-bold text-white text-sm mt-0.5 tabular-nums">
                        {typeof v === 'boolean' ? (v ? 'YES' : 'NO') : String(v)}
                      </p>
                    </div>
                  ))}
                </div>
                {inspectionResult.findings.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {inspectionResult.findings.map((f) => (
                      <div key={f.id} className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">{f.title}</span>
                          <span
                            className={`font-mono text-[10px] uppercase font-bold ${
                              f.severity === 'critical'
                                ? 'text-red-400'
                                : f.severity === 'warning'
                                  ? 'text-amber-300'
                                  : 'text-emerald-400'
                            }`}
                          >
                            {f.severity}
                          </span>
                        </div>
                        <p className="text-slate-400 break-words">{f.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* ALL 13 SPECIALIZED AI DEPARTMENTS GRID */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-base font-bold text-white">
            All {depts.length} Specialized AI Minds
          </h4>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {depts.filter((d) => d.enabled).length}/{depts.length} Enabled ·{' '}
            {depts.filter((d) => d.status === 'ACTIVE').length} Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {depts.map((d) => {
            const mem = dashboard.infrastructure.departmentMemories.find((m) => m.departmentId === d.id);
            const memExpanded = expandedMemoryDept === d.id;
            return (
              <div
                key={d.id}
                className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-base font-bold text-white truncate">{d.name}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400">
                        <span>{d.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{d.permissionLevel}</span>
                      </div>
                    </div>
                    <span className={`font-mono text-[11px] font-bold uppercase shrink-0 ${statusTextTone(d.status)}`}>
                      {d.status}
                    </span>
                  </div>

                  <p className="text-slate-300 leading-relaxed">{d.role}</p>

                  {d.specializationFocus && (
                    <p className="text-[11px] text-[#00D4FF]/90 break-words">
                      Focus: {d.specializationFocus}
                    </p>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] font-mono text-[11px] tabular-nums">
                    <div>
                      <p className="text-slate-500">Health</p>
                      <p className={d.healthStatus === 'error' ? 'text-red-400' : d.healthStatus === 'degraded' || d.healthStatus === 'warning' ? 'text-amber-300' : d.healthStatus === 'offline' ? 'text-slate-400' : 'text-emerald-400'}>
                        {d.healthStatus}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Runs / Errs</p>
                      <p className="text-white">{d.executionsCount} / {d.errorsCount}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Success / Avg</p>
                      <p className="text-white">
                        {d.performanceMetrics ? `${d.performanceMetrics.successRatePct}% · ${d.performanceMetrics.avgDurationMs}ms` : `${d.pendingTasks} queued`}
                      </p>
                    </div>
                  </div>

                  {d.lastResult && (
                    <p className="font-mono text-[11px] text-slate-400 truncate" title={d.lastResult}>
                      Last: {d.lastResult}
                    </p>
                  )}

                  <div className="text-[11px] text-slate-400 space-y-1">
                    <p className="truncate">
                      <span className="text-slate-500">Capabilities:</span> {d.capabilities.join(', ')}
                    </p>
                    {d.allowedTools && d.allowedTools.length > 0 && (
                      <p className="truncate">
                        <span className="text-slate-500">Tools:</span> {d.allowedTools.join(', ')}
                      </p>
                    )}
                    <p className="truncate">
                      <span className="text-slate-500">Dependencies:</span>{' '}
                      {d.dependencies.length > 0 ? d.dependencies.join(', ') : 'Independent'}
                    </p>
                  </div>

                  {d.systemInstructions && (
                    <details className="rounded-lg border border-white/[0.06] bg-[#06070B] px-2.5 py-1.5 text-[11px]">
                      <summary className="cursor-pointer font-mono text-[10px] text-slate-400 hover:text-white">
                        System Instructions &amp; Planner Template
                      </summary>
                      <div className="mt-1.5 space-y-1 text-slate-300">
                        <p>{d.systemInstructions}</p>
                        {d.taskPlannerTemplate && d.taskPlannerTemplate.length > 0 && (
                          <p className="font-mono text-[10px] text-slate-400">
                            Steps: {d.taskPlannerTemplate.join(' → ')}
                          </p>
                        )}
                      </div>
                    </details>
                  )}

                  {memExpanded && mem && (
                    <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400 tabular-nums">
                        <span>Memory: {mem.entryCount} entries ({mem.sizeBytes} B)</span>
                        {currentAdmin.isOwner && mem.entryCount > 0 && (
                          <button
                            type="button"
                            disabled={Boolean(actionBusy)}
                            onClick={() => void onClearMemory(d.id)}
                            className="inline-flex items-center gap-1 text-red-400 hover:underline"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Clear</span>
                          </button>
                        )}
                      </div>
                      {mem.entries.length === 0 ? (
                        <p className="text-[11px] text-slate-500">No isolated memory records stored yet.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto">
                          {mem.entries.slice(0, 5).map((entry) => (
                            <div key={entry.id} className="text-[11px] text-slate-300 border-b border-white/[0.05] pb-1 last:border-b-0">
                              <span className="font-mono text-[10px] text-[#00D4FF]">{entry.key}: </span>
                              <span>{entry.summary}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => void handleRunInspection(d.id)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] text-[11px] font-semibold whitespace-nowrap disabled:opacity-45"
                    >
                      Run Inspection
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedMemoryDept(memExpanded ? null : d.id)}
                      className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#06070B] text-slate-300 hover:text-white text-[11px] font-mono tabular-nums whitespace-nowrap"
                    >
                      <Database className="h-3 w-3" />
                      <span>Mem ({mem?.entryCount ?? 0})</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!currentAdmin.isOwner || Boolean(actionBusy)}
                    onClick={() => void onToggleDepartment(d.id, !d.enabled)}
                    className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold whitespace-nowrap disabled:opacity-45 ${
                      d.enabled
                        ? 'border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                    }`}
                  >
                    <Power className="h-3 w-3" />
                    <span>{d.enabled ? 'Disable' : 'Enable'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
