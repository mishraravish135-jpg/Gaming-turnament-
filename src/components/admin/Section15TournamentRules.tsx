import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  Eye,
  EyeOff,
  History,
  List,
  ListOrdered,
  Plus,
  RotateCcw,
  Save,
  ScrollText,
  Trash2,
  Type,
} from 'lucide-react';
import { adminApiFetch, formatDateTime } from '../../lib/api';
import type {
  Tournament,
  TournamentRuleBlock,
  TournamentRuleBlockKind,
  TournamentRuleVersionEntry,
} from '../../types';
import {
  TournamentRulesRenderer,
  parseRichTextLinesToBlocks,
} from '../TournamentRulesRenderer';
import type { AdminOverviewData } from './adminTypes';

interface Section15Props {
  data: AdminOverviewData;
  selectedTourId: string;
  onSelectTourId: (id: string) => void;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

function blocksToRichText(blocks: TournamentRuleBlock[]): string {
  let num = 1;
  return blocks
    .map((b) => {
      const txt = b.text.trim();
      if (!txt) return '';
      if (b.kind === 'heading') {
        num = 1;
        return `# ${txt}`;
      }
      if (b.kind === 'bullet') return `- ${txt}`;
      if (b.kind === 'notice') return `! ${txt}`;
      const out = `${num}. ${txt}`;
      num += 1;
      return out;
    })
    .filter(Boolean)
    .join('\n');
}

export function Section15TournamentRules({
  data,
  selectedTourId,
  onSelectTourId,
  onNotify,
  onError,
}: Section15Props) {
  const activeTour =
    data.tournaments.find((t) => t.id === selectedTourId) || data.tournaments[0] || null;
  const activeTourId = activeTour?.id || '';

  const [loadingTourRules, setLoadingTourRules] = useState(false);
  const [saving, setSaving] = useState(false);

  const [ruleBlocks, setRuleBlocks] = useState<TournamentRuleBlock[]>([]);
  const [richText, setRichText] = useState('');
  const [rulesPublished, setRulesPublished] = useState(true);
  const [rulesRequireAck, setRulesRequireAck] = useState(false);
  const [rulesVersion, setRulesVersion] = useState(1);
  const [rulesUpdatedAt, setRulesUpdatedAt] = useState('');
  const [rulesUpdatedBy, setRulesUpdatedBy] = useState('');
  const [rulesHistory, setRulesHistory] = useState<TournamentRuleVersionEntry[]>([]);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [deletedTracker, setDeletedTracker] = useState<string[]>([]);

  // Add new rule state
  const [newKind, setNewKind] = useState<TournamentRuleBlockKind>('numbered');
  const [newText, setNewText] = useState('');

  // Inline edit rule state
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<TournamentRuleBlockKind>('numbered');
  const [editText, setEditText] = useState('');

  // Preview & history UI state
  const [showPreview, setShowPreview] = useState(true);
  const [showHistory, setShowHistory] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const applyTournamentRulesState = useCallback((t: Tournament) => {
    const blocks =
      Array.isArray(t.ruleBlocks) && t.ruleBlocks.length > 0
        ? t.ruleBlocks
        : (t.rules || []).map((r, idx) => ({
            id: `rb_${idx + 1}`,
            kind: 'numbered' as TournamentRuleBlockKind,
            text: r,
          }));
    const rich =
      typeof t.rulesRichText === 'string' && t.rulesRichText.trim().length > 0
        ? t.rulesRichText
        : blocksToRichText(blocks);

    setRuleBlocks(blocks);
    setRichText(rich);
    setRulesPublished(t.rulesPublished !== false);
    setRulesRequireAck(Boolean(t.rulesRequireAck));
    setRulesVersion(typeof t.rulesVersion === 'number' ? t.rulesVersion : 1);
    setRulesUpdatedAt(t.rulesUpdatedAt || t.updatedAt || '');
    setRulesUpdatedBy(t.rulesUpdatedBy || 'Admin');
    setRulesHistory(Array.isArray(t.rulesHistory) ? t.rulesHistory : []);
    setHasUnsavedChanges(false);
    setDeletedTracker([]);
    setEditingBlockId(null);
  }, []);

  const loadRulesForTournament = useCallback(
    async (tourId: string) => {
      if (!tourId) return;
      setLoadingTourRules(true);
      try {
        const res = await adminApiFetch<{ tournament: Tournament }>(
          `/api/admin/tournaments/${tourId}/rules`
        );
        applyTournamentRulesState(res.tournament);
      } catch (e) {
        if (activeTour) {
          applyTournamentRulesState(activeTour);
        }
        onError(e, 'Failed to load tournament rules.');
      } finally {
        setLoadingTourRules(false);
      }
    },
    [activeTour, applyTournamentRulesState, onError]
  );

  useEffect(() => {
    if (activeTourId) {
      void loadRulesForTournament(activeTourId);
    }
  }, [activeTourId, loadRulesForTournament]);

  const persistRules = async (opts: {
    blocks: TournamentRuleBlock[];
    text: string;
    published: boolean;
    requireAck: boolean;
    action: TournamentRuleVersionEntry['action'];
    deletedRuleText?: string;
    toastMessage: string;
  }) => {
    if (!activeTourId) return;
    setSaving(true);
    try {
      const res = await adminApiFetch<{ tournament: Tournament }>(
        `/api/admin/tournaments/${activeTourId}/rules`,
        {
          method: 'PUT',
          body: JSON.stringify({
            ruleBlocks: opts.blocks,
            rulesRichText: opts.text,
            rulesPublished: opts.published,
            rulesRequireAck: opts.requireAck,
            action: opts.action,
            deletedRuleText: opts.deletedRuleText,
          }),
        }
      );

      applyTournamentRulesState(res.tournament);
      onNotify(opts.toastMessage);
    } catch (e) {
      onError(e, 'Failed to save tournament rules.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newText.trim();
    if (!cleaned) return;
    const nextBlock: TournamentRuleBlock = {
      id: `rb_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
      kind: newKind,
      text: cleaned.slice(0, 600),
      updatedAt: new Date().toISOString(),
    };
    const nextBlocks = [...ruleBlocks, nextBlock];
    const nextRich = blocksToRichText(nextBlocks);
    setRuleBlocks(nextBlocks);
    setRichText(nextRich);
    setNewText('');
    setHasUnsavedChanges(true);
  };

  const startEditBlock = (block: TournamentRuleBlock) => {
    setEditingBlockId(block.id);
    setEditKind(block.kind);
    setEditText(block.text);
  };

  const handleApplyEditBlock = (blockId: string) => {
    const cleaned = editText.trim();
    if (!cleaned) return;
    const nextBlocks = ruleBlocks.map((b) =>
      b.id === blockId
        ? { ...b, kind: editKind, text: cleaned.slice(0, 600), updatedAt: new Date().toISOString() }
        : b
    );
    setRuleBlocks(nextBlocks);
    setRichText(blocksToRichText(nextBlocks));
    setEditingBlockId(null);
    setHasUnsavedChanges(true);
  };

  const handleDeleteBlock = (block: TournamentRuleBlock) => {
    const nextBlocks = ruleBlocks.filter((b) => b.id !== block.id);
    setRuleBlocks(nextBlocks);
    setRichText(blocksToRichText(nextBlocks));
    setDeletedTracker((prev) => [...prev, block.text]);
    setHasUnsavedChanges(true);
  };

  const handleRichEditorChange = (val: string) => {
    setRichText(val);
    setRuleBlocks(parseRichTextLinesToBlocks(val));
    setHasUnsavedChanges(true);
  };

  const insertFormatSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      const updated = richText ? `${richText.trimEnd()}\n${snippet}` : snippet;
      handleRichEditorChange(updated);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const before = richText.slice(0, start);
    const after = richText.slice(end);
    const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const nextVal = `${before}${prefix}${snippet}${after}`;
    handleRichEditorChange(nextVal);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorPos = before.length + prefix.length + snippet.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleSaveChanges = async () => {
    const hasDeletes = deletedTracker.length > 0;
    await persistRules({
      blocks: ruleBlocks,
      text: richText,
      published: rulesPublished,
      requireAck: rulesRequireAck,
      action: hasDeletes ? 'deleted_rule' : 'edited',
      deletedRuleText: hasDeletes ? deletedTracker.join(' | ').slice(0, 600) : undefined,
      toastMessage: `Saved rules v${rulesVersion + 1} for ${activeTour?.title || 'tournament'}.`,
    });
  };

  const handleTogglePublish = async () => {
    const nextPub = !rulesPublished;
    await persistRules({
      blocks: ruleBlocks,
      text: richText,
      published: nextPub,
      requireAck: rulesRequireAck,
      action: nextPub ? 'published' : 'unpublished',
      deletedRuleText:
        deletedTracker.length > 0 ? deletedTracker.join(' | ').slice(0, 600) : undefined,
      toastMessage: nextPub
        ? `Rules published live to players for ${activeTour?.title || 'tournament'}.`
        : `Rules hidden (unpublished) from players for ${activeTour?.title || 'tournament'}.`,
    });
  };

  const handleRestoreVersion = (entry: TournamentRuleVersionEntry) => {
    const blocks =
      entry.ruleBlocksSnapshot && entry.ruleBlocksSnapshot.length > 0
        ? entry.ruleBlocksSnapshot.map((b) => ({ ...b }))
        : parseRichTextLinesToBlocks(entry.richTextSnapshot);
    const text = entry.richTextSnapshot || blocksToRichText(blocks);
    setRuleBlocks(blocks);
    setRichText(text);
    setHasUnsavedChanges(true);
  };

  if (!activeTour) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-6 text-center text-xs text-slate-400">
        Create a tournament in Section 03 first to configure tournament-wise rules.
      </div>
    );
  }

  return (
    <div className="space-y-5 text-xs">
      {/* Top Bar: Tournament Selector + Status + Publish/Save Actions */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          <div className="min-w-0 flex-1 max-w-md w-full">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
              Tournament-Wise Rules Target
            </label>
            <select
              value={activeTourId}
              onChange={(e) => onSelectTourId(e.target.value)}
              className="w-full max-w-full truncate rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-xs font-semibold text-white focus:border-[#00D4FF] focus:outline-none"
            >
              {data.tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.mode} · {t.status})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 sm:pt-4 font-mono tabular-nums">
            <div>
              <p className="text-[10px] text-slate-500 uppercase">Rule Version</p>
              <p className="text-sm font-bold text-[#00D4FF]">v{rulesVersion}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500 uppercase">Player Visibility</p>
              <p
                className={`text-sm font-bold ${
                  rulesPublished ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {rulesPublished ? 'PUBLISHED LIVE' : 'UNPUBLISHED (HIDDEN)'}
              </p>
            </div>
            {rulesUpdatedAt && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase">Last Saved</p>
                <p className="text-[11px] text-slate-300">{formatDateTime(rulesUpdatedAt)}</p>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded border font-semibold whitespace-nowrap ${
              showPreview
                ? 'border-[#00D4FF]/50 bg-[#00D4FF]/15 text-[#00D4FF]'
                : 'border-white/15 text-slate-300 hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{showPreview ? 'Hide Preview' : 'Preview'}</span>
          </button>

          <button
            type="button"
            disabled={saving || loadingTourRules}
            onClick={() => void handleTogglePublish()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded border font-bold whitespace-nowrap disabled:opacity-60 ${
              rulesPublished
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            }`}
          >
            {rulesPublished ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Unpublish Rules</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>Publish Rules</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={saving || loadingTourRules}
            onClick={() => void handleSaveChanges()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* Policy Options + Unsaved Warning */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={rulesRequireAck}
            onChange={(e) => {
              setRulesRequireAck(e.target.checked);
              setHasUnsavedChanges(true);
            }}
            className="accent-[#00D4FF]"
          />
          <span>
            Require players to click <strong className="text-white">"I Agree to Updated Rules"</strong> in Tournament Details
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          {hasUnsavedChanges && (
            <span className="font-mono text-[11px] text-amber-300">
              Unsaved edits ready — click Save Changes to sync to Firebase
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowHistory((h) => !h)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/15 text-slate-300 hover:border-[#A855F7] hover:text-white whitespace-nowrap"
          >
            <History className="h-3.5 w-3.5 text-[#A855F7]" />
            <span>Version & Deleted Rules History ({rulesHistory.length})</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Add/Edit/Delete + Large Rules Editor vs Live Preview */}
      <div className={`grid grid-cols-1 ${showPreview ? 'xl:grid-cols-12' : ''} gap-5`}>
        {/* Left: Add New Rule + Rule List + Large Rules Editor */}
        <div className={`${showPreview ? 'xl:col-span-7' : ''} min-w-0 space-y-5`}>
          {/* 1. ADD NEW RULE */}
          <form
            onSubmit={handleAddRule}
            className="rounded-xl border border-[#00D4FF]/30 bg-[#06070B] p-4 sm:p-5 space-y-3"
          >
            <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#00D4FF]" />
              <span>Add New Rule</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as TournamentRuleBlockKind)}
                className="sm:col-span-4 rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              >
                <option value="numbered">Numbered Rule (1, 2, 3...)</option>
                <option value="heading">Section Heading (#)</option>
                <option value="bullet">Bullet Point (•)</option>
                <option value="notice">Important Info / Notice (!)</option>
              </select>
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Write a clear tournament rule, heading, or important notice..."
                maxLength={600}
                className="sm:col-span-6 rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Rule</span>
              </button>
            </div>
          </form>

          {/* 2. LARGE RICH RULES EDITOR */}
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <h4 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <ScrollText className="h-4 w-4 text-[#A855F7]" />
                <span>Rules Editor (Headings, Numbering, Bullets & Notices)</span>
              </h4>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {richText.length}/15000 chars · {ruleBlocks.length} items
              </span>
            </div>

            {/* Formatting Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => insertFormatSnippet('# SECTION HEADING')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
              >
                <Type className="h-3.5 w-3.5 text-[#00D4FF]" />
                <span>+ Heading (#)</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatSnippet('1. Rule requirement here')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
              >
                <ListOrdered className="h-3.5 w-3.5 text-[#00D4FF]" />
                <span>+ Numbered (1.)</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatSnippet('- Bullet guideline here')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#A855F7] whitespace-nowrap"
              >
                <List className="h-3.5 w-3.5 text-[#A855F7]" />
                <span>+ Bullet (-)</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatSnippet('! Important Fair-Play Warning here')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 whitespace-nowrap"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                <span>+ Important Info (!)</span>
              </button>
            </div>

            <textarea
              ref={textareaRef}
              rows={12}
              value={richText}
              onChange={(e) => handleRichEditorChange(e.target.value)}
              placeholder={`# MATCH & DEVICE RULES\n1. Mobile devices only — emulators and triggers are strictly prohibited.\n2. Squad captains must join the room 10 minutes before match start.\n- Screen recording may be requested for MVP verification.\n! Any hacking or teaming results in immediate disqualification without refund.`}
              className="w-full rounded-lg border border-white/15 bg-[#0D1017] p-3.5 font-mono text-xs leading-relaxed text-white focus:border-[#00D4FF] focus:outline-none"
            />
            <p className="text-[11px] text-slate-500">
              Syntax: start lines with <code className="text-[#00D4FF]"># </code> for Heading,{' '}
              <code className="text-[#00D4FF]">1. </code> for Numbering,{' '}
              <code className="text-[#A855F7]">- </code> for Bullet Points, or{' '}
              <code className="text-amber-300">! </code> for Important Info.
            </p>
          </div>

          {/* 3. STRUCTURED RULES LIST (EDIT / DELETE INDIVIDUAL RULES) */}
          <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <h4 className="font-semibold text-white">
                Structured Rules List — Edit or Delete Individual Rules ({ruleBlocks.length})
              </h4>
            </div>

            {ruleBlocks.length === 0 ? (
              <p className="text-slate-500 py-4 text-center">
                No active rule items. Use "Add New Rule" or the Rules Editor above.
              </p>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {ruleBlocks.map((block, index) => {
                  const isEditing = editingBlockId === block.id;
                  return (
                    <div
                      key={block.id}
                      className="rounded-lg border border-white/[0.07] bg-[#0D1017] p-3"
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <select
                              value={editKind}
                              onChange={(e) =>
                                setEditKind(e.target.value as TournamentRuleBlockKind)
                              }
                              className="sm:col-span-4 rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
                            >
                              <option value="numbered">Numbered</option>
                              <option value="heading">Heading</option>
                              <option value="bullet">Bullet</option>
                              <option value="notice">Important Info</option>
                            </select>
                            <input
                              type="text"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              className="sm:col-span-8 rounded border border-white/15 bg-[#06070B] px-2.5 py-1.5 text-white"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingBlockId(null)}
                              className="px-3 py-1 rounded border border-white/15 text-slate-300"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplyEditBlock(block.id)}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded font-bold text-[#06070B] bg-[#00D4FF]"
                            >
                              <Check className="h-3 w-3" />
                              <span>Apply Edit</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-[10px] font-mono uppercase mb-0.5">
                              <span className="text-slate-500">#{index + 1}</span>
                              <span
                                className={
                                  block.kind === 'heading'
                                    ? 'text-[#00D4FF] font-bold'
                                    : block.kind === 'notice'
                                    ? 'text-amber-400 font-bold'
                                    : block.kind === 'bullet'
                                    ? 'text-[#A855F7]'
                                    : 'text-emerald-400'
                                }
                              >
                                {block.kind}
                              </span>
                            </div>
                            <p className="text-slate-200 break-words">{block.text}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditBlock(block)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF]"
                            >
                              <Edit3 className="h-3 w-3 text-[#00D4FF]" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBlock(block)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-500/30 text-red-300 hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: LIVE PLAYER PREVIEW */}
        {showPreview && (
          <div className="xl:col-span-5">
            <div className="rounded-xl border border-[#00D4FF]/35 bg-[#06070B] p-5 space-y-4 sticky top-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#00D4FF]">
                    Player View Preview
                  </p>
                  <h4 className="font-display text-xl font-bold text-white">
                    {activeTour.title} — Official Rules
                  </h4>
                </div>
                <span className="font-mono text-[11px] text-slate-400">v{rulesVersion}</span>
              </div>

              {!rulesPublished && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-amber-200 text-xs">
                  Status is currently <strong>Unpublished</strong>. Players will not see these rules until you click <strong>Publish Rules</strong>.
                </div>
              )}

              <div className="rounded-lg border border-white/[0.06] bg-[#0D1017] p-4 max-h-[520px] overflow-y-auto">
                <TournamentRulesRenderer
                  ruleBlocks={ruleBlocks}
                  rulesRichText={richText}
                  fallbackRules={activeTour.rules}
                />
              </div>

              {rulesRequireAck && (
                <div className="rounded-lg border border-[#A855F7]/35 bg-[#120F1D] p-3 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-300">
                    Updated rules confirmation enabled for players
                  </span>
                  <span className="px-2.5 py-1 rounded bg-[#00D4FF]/20 text-[#00D4FF] font-semibold text-[11px] whitespace-nowrap">
                    I Agree to Updated Rules
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Preserved Historical & Deleted Rules Archive */}
      {showHistory && (
        <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
            <h4 className="font-semibold text-white flex items-center gap-2">
              <History className="h-4 w-4 text-[#A855F7]" />
              <span>Preserved Rule Revisions & Deleted Rules Archive ({rulesHistory.length})</span>
            </h4>
            <span className="text-[11px] text-slate-500">
              Admin-only immutable history · Deleted rules remain safely archived here
            </span>
          </div>

          {rulesHistory.length === 0 ? (
            <p className="text-slate-500 py-2">
              No previous edits recorded yet for {activeTour.title}. Updates and deleted rules are archived automatically on save.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {rulesHistory.map((entry, idx) => (
                <div
                  key={`${entry.version}_${entry.updatedAt}_${idx}`}
                  className="rounded-lg border border-white/[0.07] bg-[#0D1017] p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="font-bold text-[#00D4FF]">v{entry.version}</span>
                      <span className="text-slate-600">·</span>
                      <span className="text-[#A855F7] uppercase">{entry.action}</span>
                      <span className="text-slate-600">·</span>
                      <span className={entry.published ? 'text-emerald-400' : 'text-amber-300'}>
                        {entry.published ? 'Published' : 'Unpublished'}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-400">by {entry.updatedBy}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(entry.updatedAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF]"
                      >
                        <RotateCcw className="h-3 w-3 text-[#00D4FF]" />
                        <span>Restore to Editor</span>
                      </button>
                    </div>
                  </div>
                  {entry.deletedRuleText && (
                    <p className="text-red-300 bg-red-500/10 border border-red-500/20 rounded px-2.5 py-1.5 text-[11px]">
                      <strong>Preserved Deleted Rule:</strong> {entry.deletedRuleText}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400 font-mono truncate">
                    Snapshot: {entry.ruleBlocksSnapshot?.length || 0} rule blocks saved
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
