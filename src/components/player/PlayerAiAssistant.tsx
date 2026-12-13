import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, formatDateTime } from '../../lib/api';
import { auth } from '../../lib/firebase';
import {
  fetchPlayerAiChatsFromFirestore,
  savePlayerAiExchangeToFirestore,
  type PlayerAiChatMessageRecord,
} from '../../lib/firestoreStore';
import type { Tournament } from '../../types';

interface PlayerAiAssistantProps {
  tournaments?: Tournament[];
  compact?: boolean;
}

interface PlayerChatApiResponse {
  ok: boolean;
  reply: string;
  groundingSources: Array<{ title: string; url: string }>;
  learning: {
    topic: string;
    languageDetected: string;
    playerIntent: string;
    communicationPattern: string;
    learnedStrategy: string;
    summaryForMasterAi: string;
  };
}

const QUICK_PROMPTS = [
  'Tournament slot aur entry fee kaise book kare?',
  'Google Pay / PhonePe QR payment ke baad UTR kaise submit kare?',
  'Room ID aur Password kab aur kahan milta hai?',
  'Free Fire Rush & Clash Squad Pro Tips batao',
];

export function PlayerAiAssistant({ tournaments = [], compact = false }: PlayerAiAssistantProps) {
  const { user, openAuthModal } = useAuth();
  const [messages, setMessages] = useState<PlayerAiChatMessageRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = async (uid: string) => {
    setLoadingHistory(true);
    try {
      const rows = await fetchPlayerAiChatsFromFirestore(uid, 50);
      setMessages(rows);
    } catch {
      // ignore initial load error
    } finally {
      setLoadingHistory(false);
    }
  };

  const playerUid = user?.uid || user?.id || '';

  useEffect(() => {
    if (playerUid) {
      void loadHistory(playerUid);
    } else {
      setMessages([]);
    }
  }, [playerUid]);

  useEffect(() => {
    scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, sending]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;
    if (!user || !auth.currentUser || !playerUid) {
      openAuthModal('login');
      return;
    }

    setErrorMsg(null);
    setStatusNotice(null);
    setSending(true);

    const optimisticUserMsg: PlayerAiChatMessageRecord = {
      id: `temp_u_${Date.now()}`,
      userId: playerUid,
      playerIgn: user.ign,
      role: 'player',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setInput('');

    try {
      const historyPayload = messages.slice(-10).map((m) => ({
        role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
        text: m.text,
      }));

      const tournamentsSummary = tournaments
        .filter((t) => t.status !== 'Cancelled')
        .slice(0, 6)
        .map(
          (t) =>
            `${t.title} (${t.mode}, ${t.status}, Fee ₹${t.entryFee}, Prize ₹${t.prizePool}, Map ${t.map})`
        )
        .join('; ');

      const aiRes = await apiFetch<PlayerChatApiResponse>('/api/ai/player-chat', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          playerIgn: user.ign,
          history: historyPayload,
          tournamentsSummary,
        }),
      });

      const saved = await savePlayerAiExchangeToFirestore({
        userId: playerUid,
        playerIgn: user.ign || 'Player',
        playerEmail: user.email || '',
        playerMessage: trimmed,
        aiReply: aiRes.reply,
        languageDetected: aiRes.learning?.languageDetected || 'Hinglish',
        topic: aiRes.learning?.topic || trimmed.slice(0, 60),
        sources: aiRes.groundingSources || [],
        learning: {
          playerIntent: aiRes.learning?.playerIntent || 'Tournament query',
          communicationPattern: aiRes.learning?.communicationPattern || '',
          learnedStrategy: aiRes.learning?.learnedStrategy || '',
          summaryForMasterAi: aiRes.learning?.summaryForMasterAi || aiRes.reply.slice(0, 300),
        },
      });

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUserMsg.id),
        saved.playerMsg,
        saved.assistantMsg,
      ]);
      setStatusNotice('Chat saved to Firebase & shared with Master AI Learning Vault.');
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setInput(trimmed);
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach BOOYAH AI right now. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-[#00D4FF]/30 bg-[#0D1017] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-[#00D4FF]/15 border border-[#00D4FF]/35 flex items-center justify-center text-[#00D4FF] shrink-0">
            <Bot className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-white">
              BOOYAH ARENA Player AI Guide (Hindi · Hinglish · English)
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Sign in with your verified player account to chat with our AI guide about tournament slots, UPI/QR &amp; UTR verification, Room ID timings, and Free Fire pro strategies.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-4 py-2.5 rounded-lg text-xs font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] transition-colors"
        >
          Sign In to Start AI Chat
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#00D4FF]/25 bg-[#0D1017] overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#00D4FF]/25 to-[#A855F7]/25 border border-[#00D4FF]/40 flex items-center justify-center text-[#00D4FF] shrink-0">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                BOOYAH Player AI Assistant
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 font-mono text-[10px] font-bold text-emerald-300">
                <Globe className="h-3 w-3" />
                Live Web Learning
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              Ask in Hindi, Hinglish or English · Chats synced to Firebase
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loadingHistory}
          onClick={() => void loadHistory(playerUid)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#06070B] text-[11px] text-slate-300 hover:border-[#00D4FF] hover:text-white shrink-0"
        >
          <RefreshCw className={`h-3 w-3 ${loadingHistory ? 'animate-spin' : ''}`} />
          <span>Sync Chats</span>
        </button>
      </div>

      {/* Messages Window */}
      <div
        className={`p-4 space-y-3 overflow-y-auto bg-[#06070B]/75 ${
          compact ? 'max-h-[340px]' : 'min-h-[320px] max-h-[460px]'
        }`}
      >
        {messages.length === 0 && !loadingHistory && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#00D4FF]">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Namaste {user.ign}! Main aapki Tournament &amp; Free Fire Help ke liye ready hoon.</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Aap mujhse Hindi, Hinglish ya English mein kuch bhi pooch sakte ho — tournament registration, GPay/PhonePe QR payment &amp; UTR, Room ID timing, rules, ya Free Fire game strategies.
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isPlayer = msg.role === 'player';
          return (
            <div
              key={msg.id}
              className={`flex gap-2.5 ${isPlayer ? 'justify-end' : 'justify-start'}`}
            >
              {!isPlayer && (
                <div className="h-7 w-7 rounded-lg bg-[#00D4FF]/15 border border-[#00D4FF]/35 flex items-center justify-center text-[#00D4FF] shrink-0 mt-0.5">
                  <Bot className="h-3.5 w-3.5" />
                </div>
              )}
              <div
                className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs space-y-2 border ${
                  isPlayer
                    ? 'bg-[#00D4FF]/15 border-[#00D4FF]/35 text-white'
                    : 'bg-[#0D1017] border-white/[0.08] text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3 text-[10px] font-mono text-slate-400">
                  <span>{isPlayer ? msg.playerIgn || 'You' : 'BOOYAH AI'}</span>
                  <span>{formatDateTime(msg.createdAt)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</p>
                {!isPlayer && msg.sources && msg.sources.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.08] space-y-1">
                    <p className="font-mono text-[10px] uppercase text-[#00D4FF] flex items-center gap-1">
                      <Globe className="h-3 w-3" />
                      <span>Web Sources Learned</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.sources.map((src, idx) => (
                        <a
                          key={`${msg.id}_src_${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#06070B] border border-white/10 text-[10px] text-slate-300 hover:border-[#00D4FF] hover:text-[#00D4FF] max-w-full truncate"
                        >
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">{src.title || src.url}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {isPlayer && (
                <div className="h-7 w-7 rounded-lg bg-[#A855F7]/20 border border-[#A855F7]/40 flex items-center justify-center text-[#E9D5FF] shrink-0 mt-0.5">
                  <UserIcon className="h-3.5 w-3.5" />
                </div>
              )}
            </div>
          );
        })}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-slate-400 px-2 py-1">
            <Bot className="h-4 w-4 text-[#00D4FF] animate-pulse" />
            <span>Searching &amp; preparing reply in your language...</span>
          </div>
        )}
        <div ref={scrollBottomRef} />
      </div>

      {/* Quick Prompts */}
      <div className="px-4 py-2.5 border-t border-white/[0.06] bg-[#090B10] flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            onClick={() => void sendMessage(q)}
            className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#0D1017] text-[11px] text-slate-300 hover:border-[#00D4FF]/60 hover:text-white transition-colors disabled:opacity-50 text-left"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Feedback / Error Strip */}
      {errorMsg && (
        <div className="px-4 py-2 bg-red-500/15 border-t border-red-500/35 text-xs text-red-200">
          {errorMsg}
        </div>
      )}
      {statusNotice && !errorMsg && (
        <div className="px-4 py-1.5 bg-emerald-500/10 border-t border-emerald-500/25 text-[11px] text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 sm:p-4 border-t border-white/[0.08] bg-[#0D1017] flex flex-col sm:flex-row gap-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          maxLength={1500}
          placeholder="Apna sawal Hindi, Hinglish ya English mein likhein..."
          className="flex-1 rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="w-auto self-start sm:self-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] text-xs font-bold transition-colors disabled:opacity-50 shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{sending ? 'Sending...' : 'Ask AI'}</span>
        </button>
      </form>

      <div className="px-4 py-2 border-t border-white/[0.05] bg-[#06070B] flex items-center gap-1.5 text-[10px] text-slate-500">
        <ShieldCheck className="h-3 w-3 text-[#00D4FF] shrink-0" />
        <span>
          Never share passwords or sensitive personal info. Match Room ID &amp; Password only unlock inside My Tournaments once confirmed.
        </span>
      </div>
    </div>
  );
}
