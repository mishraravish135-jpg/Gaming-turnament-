import React from 'react';
import { AlertTriangle, BookOpen, ListChecks } from 'lucide-react';
import type { TournamentRuleBlock } from '../types';

export function parseRichTextLinesToBlocks(richText: string): TournamentRuleBlock[] {
  return String(richText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 100)
    .map((line, idx) => {
      if (/^#{1,3}\s+/.test(line)) {
        return { id: `prev_${idx}`, kind: 'heading', text: line.replace(/^#{1,3}\s+/, '').trim() };
      }
      if (/^(!|IMPORTANT:|NOTICE:)\s*/i.test(line)) {
        return {
          id: `prev_${idx}`,
          kind: 'notice',
          text: line.replace(/^(!|IMPORTANT:|NOTICE:)\s*/i, '').trim(),
        };
      }
      if (/^[-*•]\s+/.test(line)) {
        return { id: `prev_${idx}`, kind: 'bullet', text: line.replace(/^[-*•]\s+/, '').trim() };
      }
      if (/^\d+[.)]\s+/.test(line)) {
        return { id: `prev_${idx}`, kind: 'numbered', text: line.replace(/^\d+[.)]\s+/, '').trim() };
      }
      return { id: `prev_${idx}`, kind: 'numbered', text: line };
    });
}

interface TournamentRulesRendererProps {
  ruleBlocks?: TournamentRuleBlock[];
  rulesRichText?: string;
  fallbackRules?: string[];
  emptyText?: string;
}

export function TournamentRulesRenderer({
  ruleBlocks,
  rulesRichText,
  fallbackRules = [],
  emptyText = 'No rules have been added for this tournament yet.',
}: TournamentRulesRendererProps) {
  const blocks: TournamentRuleBlock[] = React.useMemo(() => {
    if (Array.isArray(ruleBlocks) && ruleBlocks.length > 0) {
      return ruleBlocks;
    }
    if (typeof rulesRichText === 'string' && rulesRichText.trim().length > 0) {
      return parseRichTextLinesToBlocks(rulesRichText);
    }
    return fallbackRules
      .map((r) => r.trim())
      .filter(Boolean)
      .map((text, idx) => ({ id: `fb_${idx}`, kind: 'numbered', text }));
  }, [ruleBlocks, rulesRichText, fallbackRules]);

  if (blocks.length === 0) {
    return (
      <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-6 text-center text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  let numberedCounter = 0;

  return (
    <div className="space-y-3 text-sm text-slate-200">
      {blocks.map((block, idx) => {
        if (block.kind === 'heading') {
          numberedCounter = 0;
          return (
            <div
              key={block.id || idx}
              className="pt-3 first:pt-0 border-b border-white/[0.08] pb-2 flex items-center gap-2"
            >
              <BookOpen className="h-4 w-4 text-[#00D4FF] shrink-0" />
              <h4 className="font-display text-lg sm:text-xl font-bold tracking-wide text-white uppercase">
                {block.text}
              </h4>
            </div>
          );
        }

        if (block.kind === 'notice') {
          return (
            <div
              key={block.id || idx}
              className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-amber-100"
            >
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-0.5">
                  Important Notice
                </p>
                <p className="text-sm leading-relaxed">{block.text}</p>
              </div>
            </div>
          );
        }

        if (block.kind === 'bullet') {
          return (
            <div key={block.id || idx} className="flex items-start gap-3 pl-1 leading-relaxed">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#A855F7] shrink-0" />
              <span className="text-slate-300">{block.text}</span>
            </div>
          );
        }

        numberedCounter += 1;
        return (
          <div key={block.id || idx} className="flex items-start gap-3 leading-relaxed">
            <span className="font-mono text-xs font-bold text-[#00D4FF] tabular-nums mt-0.5 shrink-0 min-w-[1.75rem] flex items-center gap-1">
              <ListChecks className="h-3 w-3 text-[#00D4FF]/70 hidden sm:inline" />
              <span>{String(numberedCounter).padStart(2, '0')}.</span>
            </span>
            <span className="text-slate-200">{block.text}</span>
          </div>
        );
      })}
    </div>
  );
}
