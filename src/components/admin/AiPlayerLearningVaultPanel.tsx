import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { formatDateTime } from '../../lib/api';
import {
  fetchAiLearningFeedFromFirestore,
  fetchAllPlayerAiChatsForAdminFromFirestore,
  updateAiLearningEntryStatusInFirestore,
  type AiLearningFeedEntry,
  type PlayerAiChatMessageRecord,
} from '../../lib/firestoreStore';
import type { AdminAccountInfo } from '../../types';

interface AiPlayerLearningVaultPanelProps {
  currentAdmin: AdminAccountInfo;
}

export function AiPlayerLearningVaultPanel({ currentAdmin }: AiPlayerLearningVaultPanelProps) {
  const [learningFeed, setLearningFeed] = useState<AiLearningFeedEntry[]>([]);
  const [playerChats, setPlayerChats] = useState<PlayerAiChatMessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'learning' | 'transcripts'>('learning');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [feed, chats] = await Promise.all([
        fetchAiLearningFeedFromFirestore(60),
        fetchAllPlayerAiChatsForAdminFromFirestore(60),
      ]);
      setLearningFeed(feed);
      setPlayerChats(chats);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleMarkSynced = async (entryId: string, status: 'Synced to Master AI' | 'Archived') => {
    if (!currentAdmin.isOwner) return;
    setBusyId(entryId);
    setFeedback(null);
    try {
      await updateAiLearningEntryStatusInFirestore(entryId, status, currentAdmin.email);
      setLearningFeed((prev) =>
        prev.map((item) =>
          item.id === entryId
            ? {
                ...item,
                status,
                reviewedBy: currentAdmin.email,
                reviewedAt: new Date().toISOString(),
              }
            : item
        )
      );
      setFeedback(`Learning entry marked "${status}".`);
    } finally {
      setBusyId(null);
    }
  };

  const queuedCount = learningFeed.filter((l) => l.status === 'Learned · Queued for Master AI').length;
  const syncedCount = learningFeed.filter((l) => l.status === 'Synced to Master AI').length;

  return (
    <div className="space-y-4 text-xs">
      {/* Learning-Only Policy Banner */}
      <div className="rounded-xl border border-[#A855F7]/35 bg-[#0D1017] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <Sparkles className="h-3.5 w-3.5 text-[#A855F7]" />
              <span className="font-bold text-[#E9D5FF]">MASTER AI PASSIVE TRAINING VAULT (FIREBASE)</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-emerald-400 font-bold">AUTO-REPAIR OFF · TOURNAMENT AI ON</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              Every player conversation and web-grounded tip from Player AI is saved in Firestore (<code className="text-[#00D4FF]">ai_player_chats</code> &amp; <code className="text-[#00D4FF]">ai_learning_feed</code>) so Master AI continuously learns communication patterns without executing any autonomous actions.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-slate-200 hover:border-[#00D4FF] shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Vault</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/[0.08] font-mono tabular-nums">
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[11px] font-sans text-slate-400">Queued Learnings</p>
            <p className="mt-0.5 text-base font-bold text-[#A855F7]">{queuedCount}</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[11px] font-sans text-slate-400">Synced to Master AI</p>
            <p className="mt-0.5 text-base font-bold text-emerald-400">{syncedCount}</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[11px] font-sans text-slate-400">Player Chat Logs</p>
            <p className="mt-0.5 text-base font-bold text-[#00D4FF]">{playerChats.length}</p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3">
            <p className="text-[11px] font-sans text-slate-400">Master AI Mode</p>
            <p className="mt-0.5 text-base font-bold text-amber-300">LEARN ONLY</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => setSubTab('learning')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold ${
              subTab === 'learning'
                ? 'border-[#A855F7] bg-[#A855F7]/20 text-[#E9D5FF]'
                : 'border-white/10 bg-[#06070B] text-slate-300'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Master AI Learning Feed ({learningFeed.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('transcripts')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold ${
              subTab === 'transcripts'
                ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                : 'border-white/10 bg-[#06070B] text-slate-300'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Player Communication Transcripts ({playerChats.length})</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {subTab === 'learning' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] divide-y divide-white/[0.06]">
          {learningFeed.length === 0 ? (
            <div className="p-5 text-slate-400">
              No player communication insights captured yet. As soon as players chat with the Player AI Assistant, distilled patterns &amp; web learnings will appear here for Master AI.
            </div>
          ) : (
            learningFeed.map((entry) => (
              <div key={entry.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <span className="text-[#00D4FF] font-bold">{entry.languageDetected}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-white font-semibold">{entry.topic}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">Player: {entry.playerIgn || entry.userId}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      className={
                        entry.status === 'Synced to Master AI'
                          ? 'text-emerald-400 font-bold'
                          : entry.status === 'Archived'
                            ? 'text-slate-400'
                            : 'text-[#A855F7] font-bold'
                      }
                    >
                      {entry.status}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{formatDateTime(entry.createdAt)}</span>
                </div>

                <p className="text-white font-medium break-words">{entry.summaryForMasterAi}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] bg-[#06070B] rounded-lg border border-white/[0.06] p-3">
                  <div>
                    <span className="text-slate-400">Player Intent: </span>
                    <span className="text-slate-200">{entry.playerIntent}</span>
                  </div>
                  {entry.communicationPattern && (
                    <div>
                      <span className="text-slate-400">Comm Pattern: </span>
                      <span className="text-slate-200">{entry.communicationPattern}</span>
                    </div>
                  )}
                  {entry.learnedStrategy && (
                    <div className="md:col-span-2">
                      <span className="text-slate-400">Learned Strategy: </span>
                      <span className="text-emerald-300">{entry.learnedStrategy}</span>
                    </div>
                  )}
                </div>

                {entry.groundingUrls && entry.groundingUrls.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {entry.groundingUrls.map((url, idx) => (
                      <a
                        key={`${entry.id}_u_${idx}`}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#06070B] border border-white/10 text-[10px] text-[#00D4FF] hover:underline max-w-full truncate"
                      >
                        <Globe className="h-2.5 w-2.5 shrink-0" />
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">{url}</span>
                      </a>
                    ))}
                  </div>
                )}

                {currentAdmin.isOwner && entry.status === 'Learned · Queued for Master AI' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === entry.id}
                      onClick={() => void handleMarkSynced(entry.id, 'Synced to Master AI')}
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 text-[#06070B] font-bold hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Confirm Learned for Master AI</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === entry.id}
                      onClick={() => void handleMarkSynced(entry.id, 'Archived')}
                      className="min-h-[34px] px-3 py-1 rounded-lg border border-white/15 text-slate-300 hover:text-white disabled:opacity-50"
                    >
                      Archive
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'transcripts' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] divide-y divide-white/[0.06]">
          {playerChats.length === 0 ? (
            <div className="p-5 text-slate-400">
              No player AI chat transcripts recorded in Firestore yet.
            </div>
          ) : (
            playerChats.map((msg) => (
              <div key={msg.id} className="p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                  <div className="flex items-center gap-2">
                    <Bot className={`h-3.5 w-3.5 ${msg.role === 'assistant' ? 'text-[#00D4FF]' : 'text-[#A855F7]'}`} />
                    <span className="font-bold text-white uppercase">
                      {msg.role === 'player' ? msg.playerIgn || 'Player' : 'Player AI'}
                    </span>
                    {msg.language && <span className="text-[#00D4FF]">· {msg.language}</span>}
                    {msg.topic && <span className="text-slate-400">· {msg.topic}</span>}
                  </div>
                  <span className="text-slate-500">{formatDateTime(msg.createdAt)}</span>
                </div>
                <p className="text-slate-200 whitespace-pre-wrap break-words">{msg.text}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
