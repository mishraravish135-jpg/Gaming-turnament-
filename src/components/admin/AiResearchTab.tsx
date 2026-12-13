import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { AiDashboardSnapshot, AiResearchReport } from './aiTypes';

interface AiResearchTabProps {
  dashboard: AiDashboardSnapshot;
  actionBusy: string | null;
  onRunResearch: (topic: string, executionKind: 'manual_readonly' | 'autonomous') => Promise<AiResearchReport | null>;
}

const SAMPLE_TOPICS = [
  'BOOYAH ARENA Security & OWASP API Protection',
  'Gaming Tournament Automation & Anti-Cheat Fair Play',
  'AI Ecosystem Improvement & Multi-Agent Memory Governance',
  'Database Optimization & Atomic Persistence Standards',
  'Payment Security & UPI Fraud Verification',
  'New Technology Research for High-Concurrency Node.js Apps',
];

function isSafeHttpUrl(url: string): boolean {
  return url.startsWith('https://') || url.startsWith('http://');
}

export function AiResearchTab({
  dashboard,
  actionBusy,
  onRunResearch,
}: AiResearchTabProps) {
  const researchState = dashboard.research || {
    reports: [],
    topicKnowledge: [],
    totalReports: 0,
    failedReports: 0,
    searchApiConfigured: false,
  };
  const reports = researchState.reports;
  const topicKnowledge = researchState.topicKnowledge;

  const [topic, setTopic] = useState('');
  const [execKind, setExecKind] = useState<'manual_readonly' | 'autonomous'>('manual_readonly');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(reports[0]?.id || null);

  const researchDept = dashboard.controlCenter.departments.find((d) => d.id === 'research');
  const activeReport =
    reports.find((r) => r.id === selectedReportId) ||
    reports[0] ||
    null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = topic.trim();
    if (clean.length < 3) return;
    const out = await onRunResearch(clean, execKind);
    if (out) {
      setSelectedReportId(out.id);
      if (out.status === 'Completed' || out.status === 'Partial') {
        setTopic('');
      }
    }
  };

  const statusTone = (status: AiResearchReport['status']) => {
    if (status === 'Completed') return 'text-emerald-400';
    if (status === 'Partial') return 'text-amber-300';
    return 'text-red-400';
  };

  const findingTone = (status: string) => {
    if (status === 'Confirmed Multi-Source') return 'text-emerald-400';
    if (status === 'Conflicting') return 'text-amber-300';
    if (status === 'Single Source') return 'text-[#00D4FF]';
    return 'text-slate-400';
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Live Web Research Execution Console */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <Globe className="h-3.5 w-3.5 text-[#00D4FF]" />
              <span className="text-white font-bold">Research AI Console</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className={researchDept?.enabled ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                {researchDept?.enabled ? 'DEPARTMENT: ON' : 'DEPARTMENT: OFF'}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-400">
                Provider: {researchState.searchApiConfigured ? 'Serper API + Live Public Search' : 'Wikipedia, Liquipedia, Bing News RSS, Wikidata & Direct Fetch'}
              </span>
            </div>
            <h4 className="font-display text-lg font-bold text-white">
              Multi-Step Web Search, Source Extraction &amp; Cross-Verification Engine
            </h4>
          </div>

          <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums shrink-0">
            <div>
              <span className="text-slate-500">Saved Reports: </span>
              <span className="text-white font-bold">{researchState.totalReports}</span>
            </div>
            <div>
              <span className="text-slate-500">Topics Indexed: </span>
              <span className="text-[#00D4FF] font-bold">{topicKnowledge.length}</span>
            </div>
            <div>
              <span className="text-slate-500">Failures: </span>
              <span className={researchState.failedReports > 0 ? 'text-red-400 font-bold' : 'text-emerald-400 font-bold'}>
                {researchState.failedReports}
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col md:flex-row gap-2.5">
            <input
              type="text"
              required
              minLength={3}
              maxLength={240}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Enter research topic or verification question (minimum 3 characters)..."
              className="flex-1 min-h-[42px] rounded-lg border border-white/15 bg-[#06070B] px-3.5 py-2 text-white"
            />
            <select
              value={execKind}
              onChange={(e) => setExecKind(e.target.value as 'manual_readonly' | 'autonomous')}
              className="min-h-[42px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
            >
              <option value="manual_readonly">Read-Only Web Research</option>
              <option value="autonomous">Autonomous Task Mode</option>
            </select>
            <button
              type="submit"
              disabled={actionBusy === 'research_run'}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {actionBusy === 'research_run' ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              <span>{actionBusy === 'research_run' ? 'Searching Sources...' : 'Run Real Web Research'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 mr-1">Sample prompts:</span>
            {SAMPLE_TOPICS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setTopic(sample)}
                className="min-h-[30px] rounded-md border border-white/10 bg-[#06070B] px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#00D4FF] hover:text-white text-left"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>
      </div>

      {/* Saved Reports Selector & Detailed Structured Report */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Report History Sidebar */}
        <div className="xl:col-span-4 rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between gap-2">
            <h5 className="font-semibold text-white">Executed Research Reports ({reports.length})</h5>
            <span className="font-mono text-[10px] text-slate-400">Latest first</span>
          </div>
          {reports.length === 0 ? (
            <div className="p-4 text-slate-400">
              No live research reports saved yet. Enter a topic above to run real search retrieval, source extraction, and cross-source verification.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[560px] overflow-y-auto">
              {reports.map((rep) => {
                const selected = activeReport?.id === rep.id;
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => setSelectedReportId(rep.id)}
                    className={`w-full text-left p-3.5 transition-colors space-y-1.5 ${
                      selected ? 'bg-[#00D4FF]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className={`font-bold uppercase ${statusTone(rep.status)}`}>{rep.status}</span>
                      <span className="text-slate-500 tabular-nums">
                        {rep.confidenceScorePct}% · {rep.sources.length} src
                      </span>
                    </div>
                    <p className="font-semibold text-white break-words line-clamp-2">{rep.topic}</p>
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400 tabular-nums">
                      <span className="truncate">{rep.providerUsed}</span>
                      <span>{new Date(rep.completedAt).toLocaleString()}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Structured Report Detail */}
        <div className="xl:col-span-8 space-y-4">
          {!activeReport ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-6 text-slate-400">
              Select a report on the left or run a new web search to inspect structured findings, verified citations, conflicts, and Master AI relay delivery.
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
              {/* Report Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className={`font-bold uppercase ${statusTone(activeReport.status)}`}>
                      {activeReport.status}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-300">{activeReport.id}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400 tabular-nums">{activeReport.durationMs}ms</span>
                    {activeReport.relayMessageId && (
                      <>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-[#A855F7]">Relay: {activeReport.relayMessageId}</span>
                      </>
                    )}
                  </div>
                  <h5 className="font-display text-lg font-bold text-white break-words">
                    {activeReport.topic}
                  </h5>
                  <p className="text-[11px] text-slate-400">
                    Requested by {activeReport.requestedBy} · Provider: {activeReport.providerUsed}
                  </p>
                </div>

                <div className="rounded-lg border border-white/[0.08] bg-[#06070B] px-3.5 py-2 text-right font-mono tabular-nums shrink-0">
                  <p className="text-[10px] text-slate-400 uppercase">Confidence</p>
                  <p className="text-base font-bold text-[#00D4FF]">
                    {activeReport.confidenceScorePct}% · {activeReport.confidenceLevel}
                  </p>
                </div>
              </div>

              {/* Honest Error / Failure Readout */}
              {activeReport.errorMessage && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-200 flex items-start gap-2.5">
                  <XCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-white">Exact Execution Failure / Warning</p>
                    <p className="break-words">{activeReport.errorMessage}</p>
                  </div>
                </div>
              )}

              {/* Research Plan */}
              <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3.5 space-y-2.5">
                <p className="font-mono text-[10px] font-bold uppercase text-[#00D4FF]">
                  A. Research Plan &amp; Queries
                </p>
                <p className="text-slate-200">{activeReport.plan.objective}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <p className="text-slate-400 font-semibold mb-1">Sub-Questions</p>
                    <ul className="space-y-1 text-slate-300">
                      {activeReport.plan.subQuestions.map((q, idx) => (
                        <li key={idx}>• {q}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold mb-1">Executed Search Queries</p>
                    <ul className="space-y-1 font-mono text-slate-300">
                      {activeReport.plan.searchQueries.map((q, idx) => (
                        <li key={idx}>• {q}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Investigated Sources */}
              <div className="space-y-2">
                <p className="font-mono text-[10px] font-bold uppercase text-slate-400">
                  B. Sources Investigated ({activeReport.sources.length})
                </p>
                {activeReport.sources.length === 0 ? (
                  <p className="text-slate-400 bg-[#06070B] rounded-lg border border-white/[0.06] p-3">
                    No live sources retrieved (zero fabricated links permitted).
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#06070B]">
                    {activeReport.sources.map((src) => (
                      <div key={src.id} className="p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                            <span className="text-[#00D4FF] font-bold uppercase">{src.provider}</span>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-slate-300">{src.host}</span>
                            {src.publicationDate && (
                              <>
                                <span className="text-slate-600" aria-hidden="true">·</span>
                                <span className="text-slate-400">Published: {src.publicationDate}</span>
                              </>
                            )}
                            {src.httpStatus !== null && (
                              <>
                                <span className="text-slate-600" aria-hidden="true">·</span>
                                <span className={src.fetchOk ? 'text-emerald-400' : 'text-amber-300'}>
                                  HTTP {src.httpStatus}
                                </span>
                              </>
                            )}
                          </div>
                          {isSafeHttpUrl(src.url) && (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-[10px] text-[#00D4FF] hover:underline shrink-0"
                            >
                              <span>Open Source</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <p className="font-semibold text-white break-words">{src.title}</p>
                        <p className="font-mono text-[10px] text-slate-500 break-all">{src.url}</p>
                        {src.excerpt && <p className="text-slate-300 break-words">{src.excerpt}</p>}
                        {src.extractedFacts.length > 0 && (
                          <ul className="space-y-0.5 text-[11px] text-slate-400 pt-1">
                            {src.extractedFacts.map((fact, idx) => (
                              <li key={idx}>• {fact}</li>
                            ))}
                          </ul>
                        )}
                        {src.errorMessage && (
                          <p className="text-[11px] text-amber-300">Fetch note: {src.errorMessage}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Verified Findings & Conflicting Evidence */}
              {activeReport.findings.length > 0 && (
                <div className="space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase text-slate-400">
                    C. Verified Findings ({activeReport.findings.length})
                  </p>
                  <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#06070B]">
                    {activeReport.findings.map((finding, idx) => (
                      <div key={idx} className="p-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                          <span className={`font-bold uppercase ${findingTone(finding.verificationStatus)}`}>
                            {finding.verificationStatus}
                          </span>
                          <span className="text-slate-400 tabular-nums">
                            {finding.confidencePct}% · {finding.supportingSourceIds.join(', ')}
                          </span>
                        </div>
                        <p className="font-semibold text-white break-words">{finding.claim}</p>
                        <p className="text-slate-400 break-words">{finding.evidenceSummary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Automatic Analysis, Discoveries, Problems & Opportunities */}
              {(activeReport.automaticAnalysis ||
                (activeReport.importantDiscoveries && activeReport.importantDiscoveries.length > 0) ||
                (activeReport.identifiedProblems && activeReport.identifiedProblems.length > 0)) && (
                <div className="space-y-3 rounded-lg border border-white/[0.06] bg-[#06070B] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="text-[#A855F7] font-bold uppercase">
                      D. Research Intelligence Analysis · {activeReport.topicCategory || 'Platform Research'}
                    </span>
                    <span className="text-slate-400">
                      Master Relay: {activeReport.masterRelayDelivery?.status || (activeReport.relayMessageId ? 'Delivered' : 'Not Available')}
                      {typeof activeReport.promptInjectionFilteredCount === 'number' &&
                      activeReport.promptInjectionFilteredCount > 0
                        ? ` · Sanitized ${activeReport.promptInjectionFilteredCount} untrusted segment(s)`
                        : ''}
                    </span>
                  </div>

                  {activeReport.automaticAnalysis && (
                    <p className="text-slate-200 break-words">{activeReport.automaticAnalysis}</p>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                    <div className="space-y-1">
                      <p className="text-emerald-400 font-semibold">Important Discoveries</p>
                      {(activeReport.importantDiscoveries || []).length === 0 ? (
                        <p className="text-slate-500">Not Available</p>
                      ) : (
                        activeReport.importantDiscoveries!.map((d, i) => (
                          <p key={i} className="text-slate-300 break-words">• {d}</p>
                        ))
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-amber-300 font-semibold">Identified Problems</p>
                      {(activeReport.identifiedProblems || []).length === 0 ? (
                        <p className="text-slate-500">Not Available</p>
                      ) : (
                        activeReport.identifiedProblems!.map((p, i) => (
                          <p key={i} className="text-slate-300 break-words">• {p}</p>
                        ))
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-[#00D4FF] font-semibold">Opportunities</p>
                      {(activeReport.opportunities || []).length === 0 ? (
                        <p className="text-slate-500">Not Available</p>
                      ) : (
                        activeReport.opportunities!.map((o, i) => (
                          <p key={i} className="text-slate-300 break-words">• {o}</p>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Verified vs Unverified/Duplicate Findings */}
              {((activeReport.verifiedFindings && activeReport.verifiedFindings.length > 0) ||
                (activeReport.unverifiedOrDuplicateFindings && activeReport.unverifiedOrDuplicateFindings.length > 0)) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-emerald-500/25 bg-[#06070B] p-3 space-y-1.5">
                    <p className="font-mono text-[10px] font-bold uppercase text-emerald-400">
                      Multi-Source Verified Findings ({activeReport.verifiedFindings?.length ?? 0})
                    </p>
                    {(activeReport.verifiedFindings || []).length === 0 ? (
                      <p className="text-slate-500">None corroborated across 2+ hosts yet.</p>
                    ) : (
                      activeReport.verifiedFindings!.map((vf, idx) => (
                        <p key={idx} className="text-slate-200 break-words">• {vf}</p>
                      ))
                    )}
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3 space-y-1.5">
                    <p className="font-mono text-[10px] font-bold uppercase text-amber-300">
                      Unverified / Duplicate / Single-Source Isolated ({activeReport.unverifiedOrDuplicateFindings?.length ?? 0})
                    </p>
                    {(activeReport.unverifiedOrDuplicateFindings || []).length === 0 ? (
                      <p className="text-slate-500">None isolated.</p>
                    ) : (
                      activeReport.unverifiedOrDuplicateFindings!.slice(0, 6).map((item, idx) => (
                        <p key={idx} className="text-slate-400 break-words">
                          <span className="font-mono text-[10px] text-amber-300">[{item.reason}]</span> {item.claim}
                        </p>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Recommended Solutions (Benefits, Risks, Changes) */}
              {activeReport.recommendedSolutions && activeReport.recommendedSolutions.length > 0 && (
                <div className="space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase text-[#00D4FF]">
                    E. Proposed Engineering Solutions (Approval Required)
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeReport.recommendedSolutions.map((sol) => (
                      <div key={sol.id} className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 space-y-1.5">
                        <p className="font-semibold text-white">{sol.title}</p>
                        <p className="text-slate-300">{sol.summary}</p>
                        <p className="text-[11px] text-emerald-400">
                          Benefits: <span className="text-slate-300">{sol.benefits.join('; ')}</span>
                        </p>
                        <p className="text-[11px] text-amber-300">
                          Risks: <span className="text-slate-300">{sol.risks.join('; ')}</span>
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">
                          Changes: {sol.requiredChanges.join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Conflicting Info + Unknowns + Recommendations */}
              {activeReport.conflictingInformation.length > 0 && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 space-y-1.5 text-amber-200">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Conflicting Information Detected</span>
                  </div>
                  {activeReport.conflictingInformation.map((c, idx) => (
                    <p key={idx} className="break-words">• {c}</p>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3 space-y-1.5">
                  <p className="font-mono text-[10px] font-bold uppercase text-slate-400">Remaining Unknowns</p>
                  {activeReport.unknowns.length === 0 ? (
                    <p className="text-slate-500">None flagged.</p>
                  ) : (
                    activeReport.unknowns.map((u, idx) => (
                      <p key={idx} className="text-slate-300 break-words">• {u}</p>
                    ))
                  )}
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3 space-y-1.5">
                  <p className="font-mono text-[10px] font-bold uppercase text-emerald-400">Recommendations</p>
                  {activeReport.recommendations.map((rec, idx) => (
                    <p key={idx} className="text-slate-300 break-words flex items-start gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{rec}</span>
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Topic-Organized Research Knowledge Memory */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex flex-wrap items-center justify-between gap-2">
          <h5 className="font-semibold text-white flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#00D4FF]" />
            <span>Topic-Organized Research Knowledge Base ({topicKnowledge.length})</span>
          </h5>
          <span className="font-mono text-[10px] text-slate-400">
            Updates cleanly when stronger evidence arrives
          </span>
        </div>
        {topicKnowledge.length === 0 ? (
          <div className="p-4 text-slate-400 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-slate-500" />
            <span>Completed web research topics will automatically populate verified knowledge entries here.</span>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {topicKnowledge.slice(0, 20).map((tk) => (
              <div key={tk.topicKey} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                  <span className="text-[#00D4FF] font-bold">{tk.topicKey}</span>
                  <span className="text-slate-400 tabular-nums">
                    Rev #{tk.revisionCount} · {tk.confidenceScorePct}% confidence · {tk.sourceUrls.length} source(s) ·{' '}
                    {new Date(tk.lastUpdatedAt).toLocaleString()}
                  </span>
                </div>
                <p className="font-semibold text-white">{tk.title}</p>
                <p className="text-slate-300 break-words">{tk.summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
