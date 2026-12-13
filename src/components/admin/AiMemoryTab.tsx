import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  CopyCheck,
  Database,
  GitBranch,
  Layers,
  Lock,
  PlusCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AdminAccountInfo } from '../../types';
import { AiPlayerLearningVaultPanel } from './AiPlayerLearningVaultPanel';
import type {
  AiCrossReadPermissionResult,
  AiDashboardSnapshot,
  AiDepartmentId,
  AiDepartmentMemoryEntry,
  AiIntelligenceHubOverview,
  AiMemoryLayerName,
} from './aiTypes';

interface AiMemoryTabProps {
  dashboard: AiDashboardSnapshot;
  overview?: AiIntelligenceHubOverview | null;
  currentAdmin: AdminAccountInfo;
  actionBusy: string | null;
  onRunLearningCuration: () => Promise<void>;
  onAddMemoryLayerEntry: (
    deptId: AiDepartmentId,
    input: {
      layer: AiMemoryLayerName;
      key: string;
      summary: string;
      accuracyTag: 'verified' | 'advisory' | 'anomaly';
      sourceRef?: string;
    }
  ) => Promise<void>;
  onClearMemoryLayer: (deptId: AiDepartmentId, layer: AiMemoryLayerName) => Promise<void>;
  onClearAllDepartmentMemory: (deptId: AiDepartmentId) => Promise<void>;
  onAddOwnerInstruction?: (input: {
    title: string;
    instruction: string;
    targetScope: string;
  }) => Promise<void>;
  onTestCrossAiRead?: (input: {
    requesterAi: AiDepartmentId | 'master_ai';
    targetAi: AiDepartmentId;
    layer?: AiMemoryLayerName;
    search?: string;
    ownerOverride?: boolean;
  }) => Promise<{
    allowed: boolean;
    reason: string;
    entriesCount: number;
    entries?: AiDepartmentMemoryEntry[];
    audit?: AiCrossReadPermissionResult;
  } | null>;
}

const MEMORY_LAYERS: { id: AiMemoryLayerName; label: string; purpose: string }[] = [
  { id: 'working', label: 'Working', purpose: 'Active task context and transient cycle telemetry' },
  { id: 'episodic', label: 'Episodic', purpose: 'Execution history and historical outcome records' },
  { id: 'knowledge', label: 'Knowledge', purpose: 'Verified domain facts and research evidence' },
  { id: 'procedural', label: 'Procedural', purpose: 'Distilled playbooks, diagnostics & optimization steps' },
  { id: 'feedback', label: 'Feedback', purpose: 'Failures, blocks, anomalies & corrective lessons' },
];

type KnowledgeSubView = 'learning_vault' | 'layers' | 'shared_instructions' | 'decisions_history' | 'duplicates_permissions';

export function AiMemoryTab({
  dashboard,
  overview,
  currentAdmin,
  actionBusy,
  onRunLearningCuration,
  onAddMemoryLayerEntry,
  onClearMemoryLayer,
  onClearAllDepartmentMemory,
  onAddOwnerInstruction,
  onTestCrossAiRead,
}: AiMemoryTabProps) {
  const depts = dashboard.controlCenter.departments;
  const memories = dashboard.infrastructure.departmentMemories;
  const kc = overview?.knowledgeCenter;

  const [subView, setSubView] = useState<KnowledgeSubView>('learning_vault');
  const [selectedDept, setSelectedDept] = useState<AiDepartmentId>('learning');
  const [selectedLayer, setSelectedLayer] = useState<'all' | AiMemoryLayerName>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Owner manual verified memory entry form
  const [newLayer, setNewLayer] = useState<AiMemoryLayerName>('knowledge');
  const [newKey, setNewKey] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newAccuracyTag, setNewAccuracyTag] = useState<'verified' | 'advisory' | 'anomaly'>('verified');

  // Owner persistent instruction form
  const [instrTitle, setInstrTitle] = useState('');
  const [instrBody, setInstrBody] = useState('');
  const [instrScope, setInstrScope] = useState('all_ai');

  // Cross-AI Memory Read Permission Tester
  const [requesterAi, setRequesterAi] = useState<AiDepartmentId | 'master_ai'>('player_reg');
  const [targetAi, setTargetAi] = useState<AiDepartmentId>('security');
  const [ownerOverrideRead, setOwnerOverrideRead] = useState(false);
  const [crossReadResult, setCrossReadResult] = useState<{
    allowed: boolean;
    reason: string;
    entriesCount: number;
    entries?: AiDepartmentMemoryEntry[];
  } | null>(null);

  const activeMem = useMemo(
    () => memories.find((m) => m.departmentId === selectedDept) || null,
    [memories, selectedDept]
  );

  const learningDept = depts.find((d) => d.id === 'learning');

  const visibleEntries = useMemo(() => {
    if (!activeMem) return [];
    let list: AiDepartmentMemoryEntry[] = [];
    if (selectedLayer === 'all') {
      list = activeMem.entries || [];
    } else if (activeMem.layers?.[selectedLayer]) {
      list = activeMem.layers[selectedLayer].entries || [];
    } else {
      list = (activeMem.entries || []).filter((e) => (e.layer || 'episodic') === selectedLayer);
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.key.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        (e.sourceRef || '').toLowerCase().includes(q)
    );
  }, [activeMem, selectedLayer, searchQuery]);

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim() || !newSummary.trim()) return;
    await onAddMemoryLayerEntry(selectedDept, {
      layer: newLayer,
      key: newKey.trim(),
      summary: newSummary.trim(),
      accuracyTag: newAccuracyTag,
    });
    setNewKey('');
    setNewSummary('');
  };

  const handleCreateInstruction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddOwnerInstruction || !instrTitle.trim() || !instrBody.trim()) return;
    await onAddOwnerInstruction({
      title: instrTitle.trim(),
      instruction: instrBody.trim(),
      targetScope: instrScope.trim() || 'all_ai',
    });
    setInstrTitle('');
    setInstrBody('');
  };

  const handleCheckCrossRead = async () => {
    if (!onTestCrossAiRead) return;
    const out = await onTestCrossAiRead({
      requesterAi,
      targetAi,
      ownerOverride: currentAdmin.isOwner ? ownerOverrideRead : false,
    });
    setCrossReadResult(out);
  };

  const accuracyTone = (tag: string) => {
    if (tag === 'verified') return 'text-emerald-400';
    if (tag === 'anomaly') return 'text-red-400';
    return 'text-amber-300';
  };

  return (
    <div className="space-y-5 text-xs">
      {/* AI Knowledge & Memory Center Header */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <Brain className="h-3.5 w-3.5 text-[#A855F7]" />
              <span className="text-white font-bold">AI Knowledge &amp; 5-Layer Memory Center</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className={learningDept?.enabled ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                Learning AI: {learningDept?.enabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <h4 className="font-display text-lg font-bold text-white">
              Personal Department Memory, Shared Knowledge, Decisions &amp; Access Permissions
            </h4>
          </div>

          {currentAdmin.isOwner && (
            <button
              type="button"
              disabled={Boolean(actionBusy)}
              onClick={() => void onRunLearningCuration()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold bg-[#A855F7] text-white hover:bg-[#9333EA] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {actionBusy === 'learning_curate' ? 'Curating Layers...' : 'Run Learning AI Memory Curation'}
              </span>
            </button>
          )}
        </div>

        {/* Sub-view Switcher */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.08]">
          {[
            { id: 'learning_vault' as const, label: 'Player AI & Master Learning Vault', icon: Sparkles },
            { id: 'layers' as const, label: 'Personal 5-Layer Memory', icon: Layers },
            {
              id: 'shared_instructions' as const,
              label: `Shared Knowledge (${kc?.sharedKnowledge?.length ?? 0}) & Instructions (${kc?.ownerInstructions?.length ?? 0})`,
              icon: BookOpen,
            },
            {
              id: 'decisions_history' as const,
              label: `Decisions (${kc?.masterDecisions?.length ?? 0}), Problems & Relay`,
              icon: GitBranch,
            },
            {
              id: 'duplicates_permissions' as const,
              label: `Duplicates (${kc?.duplicateGroups?.length ?? 0}) & Cross-AI Permissions`,
              icon: Lock,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                    : 'border-white/10 bg-[#06070B] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* VIEW 0: PLAYER AI & MASTER AI PASSIVE LEARNING VAULT */}
      {subView === 'learning_vault' && (
        <AiPlayerLearningVaultPanel currentAdmin={currentAdmin} />
      )}

      {/* VIEW 1: PERSONAL 5-LAYER MEMORY */}
      {subView === 'layers' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-4">
            {/* Selector Row */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value as AiDepartmentId)}
                className="md:col-span-5 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
              >
                {depts.map((d) => {
                  const m = memories.find((mem) => mem.departmentId === d.id);
                  return (
                    <option key={d.id} value={d.id}>
                      {d.name} ({m?.entryCount ?? 0} entries · {d.enabled ? 'ON' : 'OFF'})
                    </option>
                  );
                })}
              </select>

              <div className="md:col-span-5 relative flex items-center">
                <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter entries by key, summary or sourceRef..."
                  className="w-full min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] pl-8 pr-3 py-2 text-white"
                />
              </div>

              {currentAdmin.isOwner && activeMem && (
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() =>
                    void (selectedLayer === 'all'
                      ? onClearAllDepartmentMemory(selectedDept)
                      : onClearMemoryLayer(selectedDept, selectedLayer))
                  }
                  className="md:col-span-2 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20 disabled:opacity-45 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{selectedLayer === 'all' ? 'Clear All' : `Clear ${selectedLayer}`}</span>
                </button>
              )}
            </div>

            {/* 5 Layer Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setSelectedLayer('all')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  selectedLayer === 'all'
                    ? 'border-[#00D4FF] bg-[#00D4FF]/10'
                    : 'border-white/[0.06] bg-[#06070B] hover:border-white/20'
                }`}
              >
                <p className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                  <Layers className="h-3 w-3 text-[#00D4FF]" />
                  <span>All Layers</span>
                </p>
                <p className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                  {activeMem?.entryCount ?? 0}
                </p>
                <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                  {activeMem?.sizeBytes ?? 0} B
                </p>
              </button>

              {MEMORY_LAYERS.map((layer) => {
                const snap = activeMem?.layers?.[layer.id];
                const active = selectedLayer === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setSelectedLayer(layer.id)}
                    title={layer.purpose}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      active
                        ? 'border-[#00D4FF] bg-[#00D4FF]/10'
                        : 'border-white/[0.06] bg-[#06070B] hover:border-white/20'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-white">{layer.label}</p>
                    <p className="mt-1 font-mono text-base font-bold text-[#00D4FF] tabular-nums">
                      {snap?.entryCount ?? 0}
                    </p>
                    <p className="font-mono text-[10px] text-slate-500 tabular-nums truncate">
                      {snap?.integrityHash ? snap.integrityHash.slice(0, 10) : 'empty'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Integrity Readout & Memory Entry Table */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#00D4FF]" />
                <span className="font-semibold text-white">
                  {selectedDept} · {selectedLayer === 'all' ? 'All 5 Layers' : `${selectedLayer} layer`} ({visibleEntries.length})
                </span>
              </div>
              {activeMem && (
                <span className="font-mono text-[10px] text-slate-400 truncate max-w-full">
                  SHA-256: {activeMem.integrityHash}
                </span>
              )}
            </div>

            {visibleEntries.length === 0 ? (
              <div className="p-4 text-slate-400">
                No isolated memory entries found in this layer or filter.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[420px] overflow-y-auto">
                {visibleEntries.map((entry) => (
                  <div key={entry.id} className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                        <span className="text-[#00D4FF] font-bold uppercase">{entry.layer || 'episodic'}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-white font-semibold">{entry.key}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className={`uppercase font-bold ${accuracyTone(entry.accuracyTag)}`}>
                          {entry.accuracyTag}
                        </span>
                        {typeof entry.version === 'number' && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-slate-400 tabular-nums">v{entry.version}</span>
                          </>
                        )}
                        {typeof entry.confidence === 'number' && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-slate-400 tabular-nums">{entry.confidence}%</span>
                          </>
                        )}
                      </div>
                      <p className="text-slate-200 break-words">{entry.summary}</p>
                      {(entry.sourceRef || entry.writtenBy) && (
                        <p className="font-mono text-[10px] text-slate-500">
                          Source: {entry.sourceRef || 'internal'} · Writer: {entry.writtenBy || selectedDept}
                        </p>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                      {new Date(entry.recordedAt || entry.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Owner-Only Record Verified Entry into Layer */}
          {currentAdmin.isOwner && (
            <form
              onSubmit={handleAddEntry}
              className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="font-semibold text-white flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-emerald-400" />
                  <span>Write Verified Knowledge / Procedural Entry ({selectedDept})</span>
                </h5>
                <span className="font-mono text-[10px] text-slate-400">
                  Disabled departments reject writes automatically (HTTP 423)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <select
                  value={newLayer}
                  onChange={(e) => setNewLayer(e.target.value as AiMemoryLayerName)}
                  className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                >
                  {MEMORY_LAYERS.map((l) => (
                    <option key={l.id} value={l.id}>
                      Layer: {l.label}
                    </option>
                  ))}
                </select>
                <select
                  value={newAccuracyTag}
                  onChange={(e) => setNewAccuracyTag(e.target.value as 'verified' | 'advisory' | 'anomaly')}
                  className="min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                >
                  <option value="verified">Tag: verified</option>
                  <option value="advisory">Tag: advisory</option>
                  <option value="anomaly">Tag: anomaly</option>
                </select>
                <input
                  type="text"
                  required
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="Entry key (e.g., tournament_policy_v2)"
                  className="sm:col-span-2 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  required
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Verified rule, operational lesson, or factual summary..."
                  className="flex-1 min-h-[40px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                />
                <button
                  type="submit"
                  disabled={Boolean(actionBusy)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>Record Memory</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* VIEW 2: SHARED KNOWLEDGE BASE & OWNER INSTRUCTIONS */}
      {subView === 'shared_instructions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between">
              <span className="font-semibold text-white">Shared Verified Knowledge Base</span>
              <span className="font-mono text-[10px] text-[#00D4FF] tabular-nums">
                {kc?.sharedKnowledge.length ?? 0} verified items
              </span>
            </div>
            {(kc?.sharedKnowledge.length ?? 0) === 0 ? (
              <p className="p-4 text-slate-400">Not Available yet — run Research AI or Learning Curation.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[460px] overflow-y-auto">
                {kc!.sharedKnowledge.map((item) => (
                  <div key={item.id} className="p-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-[#00D4FF] font-bold">{item.key}</span>
                      <span className="text-slate-400">
                        {item.aiId} · {typeof item.confidencePct === 'number' ? `${item.confidencePct}%` : 'verified'}
                      </span>
                    </div>
                    <p className="font-semibold text-white">{item.title}</p>
                    <p className="text-slate-300 break-words">{item.summary}</p>
                    <p className="font-mono text-[10px] text-slate-500">
                      Source: {item.source} · {new Date(item.timestamp).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4">
            {currentAdmin.isOwner && onAddOwnerInstruction && (
              <form
                onSubmit={handleCreateInstruction}
                className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h5 className="font-semibold text-white">Persistent Owner Instructions for AI</h5>
                  <span className="font-mono text-[10px] text-amber-300">Owner Only</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={instrTitle}
                    onChange={(e) => setInstrTitle(e.target.value)}
                    placeholder="Directive title..."
                    className="sm:col-span-2 min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                  />
                  <input
                    type="text"
                    value={instrScope}
                    onChange={(e) => setInstrScope(e.target.value)}
                    placeholder="Scope (all_ai / research)"
                    className="min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-1.5 font-mono text-white"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={instrBody}
                  onChange={(e) => setInstrBody(e.target.value)}
                  placeholder="Write persistent behavioral directive for Master AI & 14 departments..."
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                />
                <button
                  type="submit"
                  disabled={Boolean(actionBusy)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>{actionBusy === 'owner_instruction' ? 'Saving...' : 'Save Owner Instruction'}</span>
                </button>
              </form>
            )}

            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 font-semibold text-white">
                Recorded Owner Instructions ({kc?.ownerInstructions.length ?? 0})
              </div>
              {(kc?.ownerInstructions.length ?? 0) === 0 ? (
                <p className="p-4 text-slate-400">No explicit Owner directives saved yet.</p>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-[300px] overflow-y-auto">
                  {kc!.ownerInstructions.map((inst) => (
                    <div key={inst.id} className="p-3.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                        <span className="text-emerald-400 font-bold uppercase">{inst.targetScope}</span>
                        <span className="text-slate-500 tabular-nums">
                          {new Date(inst.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="font-semibold text-white">{inst.title}</p>
                      <p className="text-slate-300">{inst.instruction}</p>
                      <p className="font-mono text-[10px] text-slate-500">By {inst.author}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: DECISIONS, PROBLEMS, SOLUTIONS & RELAY COMMUNICATION HISTORY */}
      {subView === 'decisions_history' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between">
              <span className="font-semibold text-white">Master AI Decisions &amp; Approvals</span>
              <span className="font-mono text-[10px] text-[#00D4FF] tabular-nums">
                {kc?.masterDecisions.length ?? 0}
              </span>
            </div>
            {(kc?.masterDecisions.length ?? 0) === 0 ? (
              <p className="p-4 text-slate-400">Not Available — no Master AI decisions recorded yet.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[360px] overflow-y-auto">
                {kc!.masterDecisions.map((d) => (
                  <div key={d.id} className="p-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <span
                        className={`font-bold uppercase ${
                          d.status === 'Approved'
                            ? 'text-emerald-400'
                            : d.status === 'Rejected'
                              ? 'text-red-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {d.status} · {d.decisionType}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {new Date(d.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="font-semibold text-white break-words">{d.summary}</p>
                    <p className="text-slate-400 break-words">{d.rationale}</p>
                    <p className="font-mono text-[10px] text-slate-500">Actor: {d.actor}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between">
              <span className="font-semibold text-white">Relay Communication &amp; Solution History</span>
              <span className="font-mono text-[10px] text-[#00D4FF] tabular-nums">
                {kc?.communicationHistory.length ?? 0} relays · {kc?.solutionHistory.length ?? 0} solutions
              </span>
            </div>
            {(kc?.communicationHistory.length ?? 0) === 0 ? (
              <p className="p-4 text-slate-400">Not Available — no verified relay envelopes yet.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[360px] overflow-y-auto">
                {kc!.communicationHistory.slice(0, 30).map((msg) => (
                  <div key={msg.messageId} className="p-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="inline-flex items-center gap-1 text-[#00D4FF] font-bold">
                        <span>{msg.senderAi}</span>
                        <ArrowRight className="h-3 w-3" />
                        <span>{msg.receiverAi}</span>
                      </span>
                      <span
                        className={
                          msg.deliveryStatus === 'Delivered' ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'
                        }
                      >
                        {msg.deliveryStatus} · {msg.verificationStatus}
                      </span>
                    </div>
                    <p className="text-slate-200 break-words">{msg.payloadSummary}</p>
                    <p className="font-mono text-[10px] text-slate-500">
                      {msg.category} · {new Date(msg.timestamp).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 4: DUPLICATE INSPECTOR & CROSS-AI MEMORY PERMISSIONS */}
      {subView === 'duplicates_permissions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h5 className="font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#00D4FF]" />
                <span>Cross-AI Memory Permission Enforcement Test</span>
              </h5>
              <span className="font-mono text-[10px] text-slate-400">
                Security &amp; DB Isolated
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Requester AI</span>
                <select
                  value={requesterAi}
                  onChange={(e) => setRequesterAi(e.target.value as AiDepartmentId | 'master_ai')}
                  className="w-full min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                >
                  <option value="master_ai">Master AI</option>
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Target Department Memory</span>
                <select
                  value={targetAi}
                  onChange={(e) => setTargetAi(e.target.value as AiDepartmentId)}
                  className="w-full min-h-[38px] rounded-lg border border-white/15 bg-[#06070B] px-3 py-1.5 text-white"
                >
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {currentAdmin.isOwner ? (
                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ownerOverrideRead}
                    onChange={(e) => setOwnerOverrideRead(e.target.checked)}
                    className="rounded border-white/20 bg-[#06070B]"
                  />
                  <span>Owner Explicit Override</span>
                </label>
              ) : (
                <span className="text-slate-500">Standard department permission rules active</span>
              )}

              <button
                type="button"
                disabled={Boolean(actionBusy) || !onTestCrossAiRead}
                onClick={() => void handleCheckCrossRead()}
                className="min-h-[38px] px-4 py-1.5 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50"
              >
                {actionBusy === 'cross_read' ? 'Checking...' : 'Check Memory Read Permission'}
              </button>
            </div>

            {crossReadResult && (
              <div
                className={`rounded-lg border p-3 space-y-1 ${
                  crossReadResult.allowed
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/35 bg-red-500/10 text-red-200'
                }`}
              >
                <div className="flex items-center gap-2 font-mono text-[11px] font-bold">
                  {crossReadResult.allowed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-red-400" />
                  )}
                  <span>
                    {crossReadResult.allowed ? 'ALLOWED' : 'DENIED (HTTP 403)'} · {crossReadResult.entriesCount} entries
                  </span>
                </div>
                <p className="text-slate-200">{crossReadResult.reason}</p>
              </div>
            )}

            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <p className="font-mono text-[10px] uppercase text-slate-400">
                Recent Cross-AI Read Audit ({kc?.crossReadAudit.length ?? 0})
              </p>
              {(kc?.crossReadAudit.length ?? 0) === 0 ? (
                <p className="text-slate-500">No cross-AI read checks logged yet.</p>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-[200px] overflow-y-auto rounded-lg border border-white/[0.06] bg-[#06070B]">
                  {kc!.crossReadAudit.slice(0, 12).map((a, idx) => (
                    <div key={idx} className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-mono text-white">
                          {a.requesterAi} &rarr; {a.targetAi}
                        </span>
                        <p className="text-slate-400 truncate">{a.reason}</p>
                      </div>
                      <span
                        className={`font-mono text-[10px] font-bold shrink-0 ${
                          a.allowed ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {a.allowed ? 'ALLOWED' : 'DENIED'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] bg-[#06070B]/60 flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-2">
                <CopyCheck className="h-4 w-4 text-amber-300" />
                <span>Duplicate Memory Key Inspector</span>
              </span>
              <span className="font-mono text-[10px] text-amber-300 tabular-nums">
                {kc?.duplicateGroups.length ?? 0} shared/duplicate keys
              </span>
            </div>
            {(kc?.duplicateGroups.length ?? 0) === 0 ? (
              <p className="p-4 text-slate-400">No duplicate memory keys detected across isolated departments.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[420px] overflow-y-auto">
                {kc!.duplicateGroups.map((g) => (
                  <div key={g.normalizedKey} className="p-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-amber-300 font-bold">{g.normalizedKey}</span>
                      <span className="text-slate-400 tabular-nums">{g.count} entries</span>
                    </div>
                    <p className="text-slate-300 break-words">{g.sampleSummary}</p>
                    <p className="font-mono text-[10px] text-slate-500">
                      Departments: {g.aiIds.join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
