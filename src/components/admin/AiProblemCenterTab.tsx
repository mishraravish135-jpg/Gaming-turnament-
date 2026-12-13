import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { AdminAccountInfo } from '../../types';
import type { AiIntelligenceHubOverview, AiProblemTicket } from './aiTypes';

interface AiProblemCenterTabProps {
  overview: AiIntelligenceHubOverview | null;
  currentAdmin: AdminAccountInfo;
  actionBusy: string | null;
  onScanProblems: () => Promise<void>;
  onTriggerProblem: (input: {
    title: string;
    description: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
  }) => Promise<void>;
  onInvestigateProblem: (problemId: string) => Promise<void>;
  onDecideProblem: (
    problemId: string,
    decision: 'approve' | 'reject' | 'resolve',
    note?: string
  ) => Promise<void>;
  onOpenReauth: () => void;
}

export function AiProblemCenterTab({
  overview,
  currentAdmin,
  actionBusy,
  onScanProblems,
  onTriggerProblem,
  onInvestigateProblem,
  onDecideProblem,
  onOpenReauth,
}: AiProblemCenterTabProps) {
  const tickets = overview?.problemTickets || [];
  const internalQueue = overview?.internalResearchQueue || [];

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<'critical' | 'high' | 'medium' | 'low'>('high');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    await onTriggerProblem({ title: title.trim(), description: description.trim(), severity });
    setTitle('');
    setDescription('');
  };

  const statusTone = (status: AiProblemTicket['status']) => {
    if (status === 'Approved' || status === 'Resolved') return 'text-emerald-400';
    if (status === 'Waiting for Approval' || status === 'Solution Relayed') return 'text-amber-300';
    if (status === 'Researching' || status === 'Queued') return 'text-[#00D4FF]';
    return 'text-red-400';
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Header & Auto-Scanner Controls */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <Wrench className="h-3.5 w-3.5 text-[#00D4FF]" />
              <span className="text-white font-bold">Master AI &harr; Research AI Automatic Problem-Solving Relay</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-amber-300 font-bold">
                Internal Queue: {internalQueue.length} item(s)
              </span>
            </div>
            <h4 className="font-display text-lg font-bold text-white">
              Automated Problem Detection, Root-Cause Investigation &amp; Owner Solution Approval
            </h4>
            <p className="text-slate-400">
              Problems detected by Master AI / Bug Detection / Security AI automatically queue into Research AI&apos;s internal queue via Bodyguard Relay. Research AI cannot edit code directly; solutions await Owner approval.
            </p>
          </div>

          <button
            type="button"
            disabled={Boolean(actionBusy)}
            onClick={() => void onScanProblems()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {actionBusy === 'scan_problems' ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            <span>{actionBusy === 'scan_problems' ? 'Scanning & Dispatching...' : 'Auto-Scan & Investigate Problems'}</span>
          </button>
        </div>

        {/* Submit Problem Investigation Brief */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-white/[0.06]">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Problem or security concern title..."
            className="md:col-span-4 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
          />
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Observed symptom, error details, or affected module..."
            className="md:col-span-5 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
          />
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value as 'critical' | 'high' | 'medium' | 'low')}
            className="md:col-span-1 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-2 py-2 text-white"
          >
            <option value="critical">CRIT</option>
            <option value="high">HIGH</option>
            <option value="medium">MED</option>
            <option value="low">LOW</option>
          </select>
          <button
            type="submit"
            disabled={Boolean(actionBusy)}
            className="md:col-span-2 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-bold border border-[#A855F7]/50 bg-[#A855F7]/20 text-white hover:bg-[#A855F7]/30 disabled:opacity-50 whitespace-nowrap"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Send to Research</span>
          </button>
        </form>
      </div>

      {/* Problem Tickets List */}
      {tickets.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-6 text-slate-400">
          No automated problem investigations queued yet. Click <span className="text-white font-semibold">Auto-Scan &amp; Investigate Problems</span> above or submit a technical problem brief.
        </div>
      ) : (
        <div className="space-y-4">
          {tickets.map((ticket) => (
            <div
              key={ticket.id}
              className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-4"
            >
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] pb-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <span className={`font-bold uppercase ${statusTone(ticket.status)}`}>{ticket.status}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className={ticket.severity === 'critical' ? 'text-red-400 font-bold uppercase' : 'text-amber-300 uppercase'}>
                      {ticket.severity}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">{ticket.id}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">Queue: {ticket.internalQueueTaskId}</span>
                  </div>
                  <h5 className="font-display text-base font-bold text-white break-words">{ticket.title}</h5>
                  <p className="text-slate-300 break-words">{ticket.description}</p>
                </div>

                <div className="font-mono text-[10px] text-slate-400 text-right tabular-nums shrink-0 space-y-0.5">
                  <div>Detected by <span className="text-[#00D4FF]">{ticket.detectedByAi}</span></div>
                  <div>{new Date(ticket.detectedAt).toLocaleString()}</div>
                </div>
              </div>

              {/* Communication Trail */}
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] bg-[#06070B] border border-white/[0.06] rounded-lg px-3 py-2 text-slate-300">
                <span className="text-[#00D4FF]">Master AI</span>
                <ArrowRight className="h-3 w-3 text-slate-500" />
                <span>Relay To Research: <strong className="text-white">{ticket.relayToResearchMessageId || 'Not Available'}</strong></span>
                <ArrowRight className="h-3 w-3 text-slate-500" />
                <span className="text-[#A855F7]">Research AI</span>
                <ArrowRight className="h-3 w-3 text-slate-500" />
                <span>Relay To Master: <strong className="text-white">{ticket.relayToMasterMessageId || 'Pending'}</strong></span>
                {ticket.linkedResearchReportId && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-emerald-400">Report: {ticket.linkedResearchReportId}</span>
                  </>
                )}
              </div>

              {ticket.failureReason && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-200 flex items-start gap-2">
                  <XCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-white">Investigation Failure / Blocked</p>
                    <p className="break-words">{ticket.failureReason}</p>
                  </div>
                </div>
              )}

              {ticket.rootCauseAnalysis && (
                <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3 space-y-1">
                  <p className="font-mono text-[10px] uppercase text-[#00D4FF] font-bold">
                    Root Cause Diagnosis
                  </p>
                  <p className="text-slate-200 break-words">{ticket.rootCauseAnalysis}</p>
                </div>
              )}

              {/* Solutions Grid */}
              {ticket.solutions.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {ticket.solutions.map((sol, idx) => (
                    <div key={sol.id} className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                        <span className="text-[#A855F7] font-bold uppercase">Option #{idx + 1}</span>
                        {sol.protectedAreaTouched && (
                          <span className="inline-flex items-center gap-1 text-red-300 font-bold">
                            <ShieldAlert className="h-3 w-3" /> Protected Boundary
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-white">{sol.title}</p>
                      <p className="text-slate-300">{sol.approachSummary}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                        <div>
                          <p className="text-emerald-400 font-semibold">Benefits</p>
                          {sol.benefits.map((b, i) => (
                            <p key={i} className="text-slate-300">• {b}</p>
                          ))}
                        </div>
                        <div>
                          <p className="text-amber-300 font-semibold">Risks</p>
                          {sol.risks.map((r, i) => (
                            <p key={i} className="text-slate-300">• {r}</p>
                          ))}
                        </div>
                      </div>
                      <div className="pt-1 text-[11px]">
                        <p className="text-slate-400 font-semibold">Required Changes (No Auto-Edit):</p>
                        {sol.requiredChanges.map((c, i) => (
                          <p key={i} className="text-slate-300 font-mono text-[10px]">• {c}</p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {ticket.masterRecommendation && (
                <div className="rounded-lg border border-[#00D4FF]/25 bg-[#00D4FF]/5 p-3 flex items-start gap-2">
                  <Cpu className="h-4 w-4 text-[#00D4FF] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-mono text-[10px] uppercase text-[#00D4FF] font-bold">
                      Master AI Evaluation Recommendation
                    </p>
                    <p className="text-slate-200">{ticket.masterRecommendation}</p>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                <div className="text-[11px] text-slate-400">
                  {ticket.ownerDecisionBy
                    ? `Owner Decision (${ticket.approvalStatus}) by ${ticket.ownerDecisionBy}: ${ticket.ownerDecisionNote || ''}`
                    : 'Zero automated code or config changes permitted without Project Owner approval.'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(ticket.status === 'Queued' || ticket.status === 'Failed') && (
                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => void onInvestigateProblem(ticket.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#00D4FF]/50 text-[#00D4FF] hover:bg-[#00D4FF]/10"
                    >
                      Run Research Investigation
                    </button>
                  )}

                  {currentAdmin.isOwner &&
                    (ticket.status === 'Waiting for Approval' || ticket.status === 'Solution Relayed') && (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void onDecideProblem(ticket.id, 'approve', 'Owner approved Master AI recommendation')}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-bold bg-emerald-500 text-[#06070B] hover:bg-emerald-400 disabled:opacity-45"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve Solution</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void onDecideProblem(ticket.id, 'resolve', 'Marked resolved after Owner review')}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-white/15 text-slate-200 hover:border-white/30"
                        >
                          Mark Resolved
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void onDecideProblem(ticket.id, 'reject', 'Owner rejected proposed solution')}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/10"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={onOpenReauth}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white"
                        >
                          Reauth
                        </button>
                      </>
                    )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
