import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ExternalLink,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { AdminAccountInfo } from '../../types';
import type { AiIntelligenceHubOverview, AiMasterChatAttachment } from './aiTypes';

interface AiMasterChatTabProps {
  overview: AiIntelligenceHubOverview | null;
  currentAdmin: AdminAccountInfo;
  actionBusy: string | null;
  onSendMessage: (message: string) => Promise<void>;
  onClearChat: () => Promise<void>;
  onNavigateAttachment: (att: AiMasterChatAttachment) => void;
}

const QUICK_OWNER_PROMPTS = [
  'Give me a complete Last 15 Minutes AI Activity report',
  'Scan problems and summarize Research AI solutions awaiting approval',
  'Give me live BOOYAH ARENA database & tournament status',
  'research OWASP API security best practices for gaming platforms',
  'What is Security AI and Testing AI doing right now?',
];

export function AiMasterChatTab({
  overview,
  currentAdmin,
  actionBusy,
  onSendMessage,
  onClearChat,
  onNavigateAttachment,
}: AiMasterChatTabProps) {
  const messages = overview?.chatHistory || [];
  const externalStatus = overview?.externalAiStatus || 'Not Connected';
  const [inputText, setInputText] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputText.trim();
    if (!clean) return;
    setInputText('');
    await onSendMessage(clean);
  };

  if (!currentAdmin.isOwner) {
    return (
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-5 text-xs text-amber-200">
        Master AI Direct Owner Chat is restricted exclusively to the verified Project Owner account.
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Header Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <MessageSquare className="h-3.5 w-3.5 text-[#00D4FF]" />
            <span className="text-white font-bold">Master AI — Project Owner Direct Liaison</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className={externalStatus === 'Connected' ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
              External AI Model: {externalStatus} (Local Coordinator Grounded)
            </span>
          </div>
          <p className="text-slate-400">
            Persistent conversation across server restarts. Ask live platform metrics, check any AI&apos;s last 10–15 min activity, or dispatch Research AI tasks &amp; problem scans directly.
          </p>
        </div>

        <button
          type="button"
          disabled={Boolean(actionBusy) || messages.length === 0}
          onClick={() => void onClearChat()}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20 disabled:opacity-45 shrink-0"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Clear Conversation ({messages.length})</span>
        </button>
      </div>

      {/* Conversation Timeline */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] flex flex-col">
        <div className="p-4 space-y-3 max-h-[480px] min-h-[280px] overflow-y-auto">
          {messages.length === 0 ? (
            <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-5 text-slate-400 space-y-2">
              <div className="flex items-center gap-2 text-white font-semibold">
                <Sparkles className="h-4 w-4 text-[#00D4FF]" />
                <span>Master AI Ready for Project Owner Instructions</span>
              </div>
              <p>
                Zero messages in persistent chat history yet. Use a quick prompt below or type your question/command in English or Hindi. Secrets, API keys, passwords, and tokens are automatically redacted.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isOwner = msg.role === 'owner';
              return (
                <div
                  key={msg.id}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    isOwner
                      ? 'border-[#00D4FF]/25 bg-[#00D4FF]/5 ml-0 sm:ml-10'
                      : 'border-white/[0.08] bg-[#06070B] mr-0 sm:mr-10'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                    <div className="flex items-center gap-1.5">
                      {isOwner ? (
                        <UserCheck className="h-3.5 w-3.5 text-[#00D4FF]" />
                      ) : (
                        <Bot className="h-3.5 w-3.5 text-[#A855F7]" />
                      )}
                      <span className={`font-bold uppercase ${isOwner ? 'text-[#00D4FF]' : 'text-[#A855F7]'}`}>
                        {isOwner ? 'Project Owner' : 'Master AI Coordinator'}
                      </span>
                      {!isOwner && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="text-slate-400">{msg.modelUsed}</span>
                        </>
                      )}
                      {msg.redactedSecretsCount > 0 && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <ShieldCheck className="h-3 w-3" /> {msg.redactedSecretsCount} secret(s) scrubbed
                          </span>
                        </>
                      )}
                    </div>
                    <span className="text-slate-500 tabular-nums">
                      {new Date(msg.timestamp).toLocaleString()}
                    </span>
                  </div>

                  <p className="text-slate-200 whitespace-pre-line break-words leading-relaxed">
                    {msg.message}
                  </p>

                  {msg.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {msg.attachments.map((att, idx) => (
                        <button
                          key={`${att.id}_${idx}`}
                          type="button"
                          onClick={() => onNavigateAttachment(att)}
                          className="rounded-lg border border-white/15 bg-[#0D1017] px-3 py-1.5 text-left hover:border-[#00D4FF] transition-colors inline-flex items-center gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-[10px] text-[#00D4FF] uppercase">
                              {att.type.replace('_', ' ')} · {att.status}
                            </p>
                            <p className="text-[11px] font-semibold text-white truncate max-w-[260px]">
                              {att.title}
                            </p>
                          </div>
                          <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Input & Quick Prompts Footer */}
        <div className="border-t border-white/[0.08] bg-[#06070B]/70 p-3.5 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_OWNER_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => setInputText(qp)}
                className="min-h-[28px] rounded-md border border-white/10 bg-[#0D1017] px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#00D4FF] hover:text-white"
              >
                {qp}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={actionBusy === 'owner_chat_send'}
              placeholder='Ask Master AI anything or run commands like "research <topic>" / "scan problems"...'
              className="flex-1 min-h-[42px] rounded-lg border border-white/15 bg-[#0D1017] px-3.5 py-2 text-white"
            />
            <button
              type="submit"
              disabled={actionBusy === 'owner_chat_send' || !inputText.trim()}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{actionBusy === 'owner_chat_send' ? 'Processing...' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
