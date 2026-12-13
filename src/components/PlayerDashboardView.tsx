import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Gift,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import { useViewportMode } from '../hooks/useViewportMode';
import { apiFetch, extractReadableErrorMessage, formatDateTime, formatINR } from '../lib/api';
import { auth } from '../lib/firebase';
import { subscribePlayerWorkspace } from '../lib/firestoreStore';
import type {
  Dispute,
  FinancialDispute,
  MatchHistoryEntry,
  MatchResult,
  MatchWinningAllocation,
  NotificationItem,
  Payment,
  PaymentSettings,
  PlayerCreatedTournament,
  PlayerTournamentInvitation,
  PlayerTournamentPayment,
  PlayerTournamentRegistration,
  PlayerTournamentRequest,
  PlayerTournamentResult,
  RefundRequest,
  Registration,
  SupportSettings,
  SupportTicket,
  Team,
  User,
  WalletAccount,
  WalletTransaction,
  WithdrawalRequest,
  SquadPlayerInput,
} from '../types';
import { PlayerWalletCenter, type UserWalletReconciliationView } from './player/PlayerWalletCenter';
import { PlayerAiAssistant } from './player/PlayerAiAssistant';
import { PlayerMatchHistoryTab } from './player/PlayerMatchHistoryTab';
import { SocialAccountLinkingPanel } from './player/SocialAccountLinkingPanel';
import { PlayerAlarmCenter } from './player/PlayerAlarmCenter';
import { PlayerTournamentCreatorHub } from './player/PlayerTournamentCreatorHub';
import { UpiQrMatrix } from './SquadRegistrationModal';
import { VerificationCountdown } from './VerificationCountdown';

interface DashboardData {
  user: User;
  walletAccount?: WalletAccount;
  walletReconciliation?: UserWalletReconciliationView;
  winningAllocations?: MatchWinningAllocation[];
  financialDisputes?: FinancialDispute[];
  registrations: Registration[];
  results: MatchResult[];
  matchHistory?: MatchHistoryEntry[];
  teams: Team[];
  notifications: NotificationItem[];
  payments: Payment[];
  tickets: SupportTicket[];
  disputes: Dispute[];
  walletTransactions?: WalletTransaction[];
  refundRequests?: RefundRequest[];
  withdrawalRequests?: WithdrawalRequest[];
  playerTournamentRequests?: PlayerTournamentRequest[];
  playerCreatedTournaments?: PlayerCreatedTournament[];
  playerTournamentRegistrations?: PlayerTournamentRegistration[];
  playerTournamentInvitations?: PlayerTournamentInvitation[];
  playerTournamentPayments?: PlayerTournamentPayment[];
  playerTournamentResults?: PlayerTournamentResult[];
  supportSettings?: SupportSettings;
  paymentSettings?: PaymentSettings;
}

interface PlayerDashboardViewProps {
  onSelectTournament: (id: string) => void;
}

const AVATAR_PRESETS = [
  '/src/assets/images/avatar_pro_striker_1795014633950.jpg',
  '/src/assets/images/avatar_squad_captain_1795014634369.jpg',
];

export function PlayerDashboardView({ onSelectTournament }: PlayerDashboardViewProps) {
  const { user, setUserDirect, openAuthModal, refreshUser } = useAuth();
  const { isMobile } = useViewportMode();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'create_tournament' | 'match_history' | 'teams' | 'wallet' | 'notifications' | 'account' | 'ai_assistant' | 'support' | 'alarms'>('overview');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [emailVerifyBusy, setEmailVerifyBusy] = useState(false);

  const activeRegistrations = (data?.registrations || []).filter(
    (r) =>
      !r.archived &&
      !r.tournament?.isArchived &&
      !r.tournament?.resultsPublished &&
      r.tournament?.status !== 'Completed'
  );

  // Edit profile
  const [editingProfile, setEditingProfile] = useState(false);
  const [editIgn, setEditIgn] = useState('');
  const [editUid, setEditUid] = useState('');
  const [editBgmiUid, setEditBgmiUid] = useState('');
  const [editCodmUid, setEditCodmUid] = useState('');
  const [editAvatar, setEditAvatar] = useState('');

  // Team creation / invite
  const [teamName, setTeamName] = useState('');
  const [teamTag, setTeamTag] = useState('');
  const [teamMode, setTeamMode] = useState<'Solo' | 'Duo' | 'Squad'>('Squad');
  const [newTeamPlayers, setNewTeamPlayers] = useState<Array<{ ign: string; ffUid: string; role: string }>>([
    { ign: '', ffUid: '', role: 'Captain' },
    { ign: '', ffUid: '', role: 'Player' },
    { ign: '', ffUid: '', role: 'Player' },
    { ign: '', ffUid: '', role: 'Player' },
  ]);
  const [memberInput, setMemberInput] = useState<Record<string, string>>({});
  const [confirmDeleteTeam, setConfirmDeleteTeam] = useState<Team | null>(null);
  const [deletingTeamId, setDeletingTeamId] = useState<string | null>(null);
  const [hideCreateTeamCard, setHideCreateTeamCard] = useState(false);

  // Support ticket
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCat, setTicketCat] = useState<'Account' | 'Tournament' | 'Payment' | 'Bug Report'>('Tournament');
  const [ticketPriority, setTicketPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [ticketMessage, setTicketMessage] = useState('');
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedCred, setCopiedCred] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [resubmitBusyId, setResubmitBusyId] = useState<string | null>(null);
  const [expandedPrizeRegIds, setExpandedPrizeRegIds] = useState<Record<string, boolean>>({});
  const [editingRosterRegId, setEditingRosterRegId] = useState<string | null>(null);
  const [editRosterPlayers, setEditRosterPlayers] = useState<SquadPlayerInput[]>([]);
  const [rosterBusy, setRosterBusy] = useState(false);
  const [rosterNotice, setRosterNotice] = useState<string | null>(null);

  const handleSaveRoster = async (regId: string) => {
    setRosterBusy(true);
    setRosterNotice(null);
    try {
      const res = await apiFetch<{ registration: Registration }>(`/api/registrations/${regId}/roster`, {
        method: 'PATCH',
        body: JSON.stringify({ roster: editRosterPlayers }),
      });
      setRosterNotice('Squad roster updated successfully.');
      if (data) {
        setData({
          ...data,
          registrations: data.registrations.map((r) => (r.id === regId ? res.registration : r)),
        });
      }
      setTimeout(() => {
        setEditingRosterRegId(null);
        setRosterNotice(null);
      }, 1200);
    } catch (e) {
      setRosterNotice(extractReadableErrorMessage(e, 'Could not update squad roster.'));
    } finally {
      setRosterBusy(false);
    }
  };

  const profileHydratedUidRef = useRef<string | null>(null);

  const noopRefreshDashboard = useCallback(async () => {}, []);

  useEffect(() => {
    const playerUid = user?.uid || user?.firebaseUid || user?.id;
    if (!playerUid) {
      profileHydratedUidRef.current = null;
      setLoading(false);
      return;
    }
    const unsubPlayer = subscribePlayerWorkspace(
      playerUid,
      (live) => {
        if (profileHydratedUidRef.current !== playerUid) {
          profileHydratedUidRef.current = playerUid;
          setUserDirect(live.user);
          setEditIgn(live.user.ign);
          setEditUid(live.user.ffUid);
          setEditBgmiUid(live.user.bgmiUid || '');
          setEditCodmUid(live.user.codmUid || '');
          setEditAvatar(live.user.avatarUrl);
        }
        setData({
          user: live.user,
          walletAccount: live.walletAccount,
          walletReconciliation: live.walletReconciliation,
          winningAllocations: live.winningAllocations || [],
          financialDisputes: live.financialDisputes || [],
          registrations: live.registrations || [],
          results: live.results || [],
          matchHistory: live.matchHistory || [],
          teams: live.teams || [],
          notifications: live.notifications || [],
          payments: live.payments || [],
          tickets: live.tickets || [],
          disputes: live.disputes || [],
          walletTransactions: live.walletTransactions || [],
          refundRequests: live.refundRequests || [],
          withdrawalRequests: live.withdrawalRequests || [],
          playerTournamentRequests: live.playerTournamentRequests || [],
          playerCreatedTournaments: live.playerCreatedTournaments || [],
          playerTournamentRegistrations: live.playerTournamentRegistrations || [],
          playerTournamentInvitations: live.playerTournamentInvitations || [],
          playerTournamentPayments: live.playerTournamentPayments || [],
          playerTournamentResults: live.playerTournamentResults || [],
          supportSettings: live.supportSettings,
          paymentSettings: live.paymentSettings,
        });
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setErrMsg(extractReadableErrorMessage(err, 'Real-time dashboard sync failed.'));
      }
    );
    return () => {
      unsubPlayer();
    };
  }, [user?.uid || user?.firebaseUid || user?.id, setUserDirect]);

  useEffect(() => {
    if (!confirmDeleteTeam) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingTeamId) {
        setConfirmDeleteTeam(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteTeam, deletingTeamId]);

  if (!user) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-16 text-center">
        <h1 className="font-display text-3xl font-bold text-white">Player Command Center</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in to view your Booyah ID, squad rosters, match history, and wallet.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="mt-5 px-4 py-2 text-xs sm:text-sm font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
        >
          Sign In
        </button>
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="h-44 rounded-xl bg-[#0D1017] border border-white/[0.08] animate-pulse" />
        <div className="h-72 rounded-xl bg-[#0D1017] border border-white/[0.08] animate-pulse" />
      </div>
    );
  }

  const p = data.user;
  const stats = p?.stats || { matchesPlayed: 0, wins: 0, kills: 0, totalPoints: 0, mvpCount: 0 };
  const notificationsList = data.notifications || [];
  const unreadCount = notificationsList.filter((n) => !(n.readBy || []).includes(p?.id || '')).length;
  const winRate = stats.matchesPlayed > 0 ? Math.round((stats.wins / stats.matchesPlayed) * 100) : 0;

  const handleDailyClaim = async () => {
    setFeedback(null);
    setErrMsg(null);
    try {
      const res = await apiFetch<{ message: string; user: User }>('/api/rewards/daily-claim', {
        method: 'POST',
      });
      setFeedback(res.message);
      setUserDirect(res.user);
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Claim failed.'));
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          ign: editIgn,
          ffUid: editUid,
          bgmiUid: editBgmiUid.trim(),
          codmUid: editCodmUid.trim(),
          avatarUrl: editAvatar,
        }),
      });
      setUserDirect(res.user);
      setEditingProfile(false);
      setFeedback('Player profile updated.');
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Update failed.'));
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setFeedback(null);
    const cleanName = teamName.trim();
    const cleanTag = teamTag.trim().toUpperCase();
    if (cleanName.length < 2) {
      setErrMsg('Squad / Team Name must be at least 2 characters.');
      return;
    }
    if (cleanTag.length < 1) {
      setErrMsg('Clan Tag must be at least 1 character.');
      return;
    }
    try {
      const requiredCount = teamMode === 'Solo' ? 1 : teamMode === 'Duo' ? 2 : 4;
      for (let i = 0; i < requiredCount; i++) {
        const rawUid = (newTeamPlayers[i]?.ffUid || '').trim();
        if (rawUid && !/^\d{8,12}$/.test(rawUid)) {
          setErrMsg(`Player ${i + 1} Free Fire UID must be 8–12 digits (or leave blank for placeholder).`);
          return;
        }
      }
      const membersToSubmit = newTeamPlayers.slice(0, requiredCount).map((m, i) => ({
        ign: (m.ign || (i === 0 ? user?.ign || 'Captain' : `Player ${i + 1}`)).trim(),
        ffUid: (m.ffUid || (i === 0 ? user?.ffUid || '10000000' : '10000000')).trim(),
        role: i === 0 ? 'Captain' : m.role || 'Player',
      }));

      await apiFetch('/api/teams', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          tag: cleanTag,
          mode: teamMode,
          members: membersToSubmit,
        }),
      });
      setTeamName('');
      setTeamTag('');
      setFeedback('Squad roster created successfully.');
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Could not create squad.'));
    }
  };

  const handleAddMember = async (teamId: string) => {
    const idf = memberInput[teamId];
    if (!idf?.trim()) return;
    setErrMsg(null);
    try {
      await apiFetch(`/api/teams/${teamId}/members`, {
        method: 'POST',
        body: JSON.stringify({ identifier: idf }),
      });
      setMemberInput((prev) => ({ ...prev, [teamId]: '' }));
      setFeedback('Player added to squad roster.');
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Failed to add member.'));
    }
  };

  const handleRemoveMember = async (teamId: string, memberUserId: string) => {
    try {
      await apiFetch(`/api/teams/${teamId}/members/${memberUserId}`, { method: 'DELETE' });
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Could not remove member.'));
    }
  };

  const handleDeleteTeam = async () => {
    if (!confirmDeleteTeam || deletingTeamId) return;
    const target = confirmDeleteTeam;
    setErrMsg(null);
    setFeedback(null);
    setDeletingTeamId(target.id);
    try {
      await apiFetch<{ deleted: boolean; deletedTeamId: string }>(`/api/teams/${target.id}`, {
        method: 'DELETE',
      });
      setConfirmDeleteTeam(null);
      setMemberInput((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setFeedback(`Squad "[${target.tag}] ${target.name}" has been permanently deleted.`);
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Could not delete squad.'));
      setConfirmDeleteTeam(null);
    } finally {
      setDeletingTeamId(null);
    }
  };

  const handleMarkRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      await apiFetch('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject: ticketSubject,
          category: ticketCat,
          priority: ticketPriority,
          message: ticketMessage,
        }),
      });
      setTicketSubject('');
      setTicketMessage('');
      setTicketPriority('normal');
      setFeedback('Support ticket submitted to operations team.');
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Failed to open ticket.'));
    }
  };

  const copyReferral = async () => {
    try {
      await navigator.clipboard.writeText(p.referralCode);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // ignore
    }
  };

  const copyRoomText = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedCred(key);
      setTimeout(() => setCopiedCred(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleResubmitUtr = async (regId: string) => {
    const raw = (utrInputs[regId] || '').trim();
    setErrMsg(null);
    setFeedback(null);
    if (raw.length < 6 || raw.length > 40) {
      setErrMsg('Please enter a valid 6–40 character UPI UTR / Transaction Reference ID.');
      return;
    }
    setResubmitBusyId(regId);
    try {
      const res = await apiFetch<{ registration: Registration; payment: Payment }>(
        `/api/registrations/${regId}/resubmit-payment`,
        {
          method: 'POST',
          body: JSON.stringify({ manualUtr: raw }),
        }
      );
      setUtrInputs((prev) => ({ ...prev, [regId]: '' }));
      setFeedback(
        `New UTR ${res.payment.transactionRef} submitted for Admin verification. Your slot remains held.`
      );
    } catch (err) {
      setErrMsg(extractReadableErrorMessage(err, 'Failed to resubmit payment UTR.'));
    } finally {
      setResubmitBusyId(null);
    }
  };

  const handleCopyUpi = async (upiId: string) => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] px-3 sm:px-6 py-5 sm:py-10 space-y-5 sm:space-y-8 pb-20 lg:pb-16">
      {feedback && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
          {feedback}
        </div>
      )}
      {errMsg && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {errMsg}
        </div>
      )}

      {auth.currentUser &&
        !auth.currentUser.emailVerified &&
        auth.currentUser.providerData.length > 0 &&
        auth.currentUser.providerData.every((pr) => pr.providerId === 'password') && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
          <div className="flex items-start gap-2.5 min-w-0">
            <Mail className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Verify your email ({auth.currentUser.email || p.email}) via the link sent to your inbox to unlock Squad Creation, Tournament Registration, and Wallet Withdrawals.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={emailVerifyBusy}
              onClick={async () => {
                if (!auth.currentUser) return;
                setEmailVerifyBusy(true);
                setErrMsg(null);
                try {
                  await sendEmailVerification(auth.currentUser);
                  setFeedback(`Verification link sent to ${auth.currentUser.email || p.email}. Check your inbox/spam.`);
                } catch (err) {
                  setErrMsg(extractReadableErrorMessage(err, 'Could not resend verification email right now.'));
                } finally {
                  setEmailVerifyBusy(false);
                }
              }}
              className="px-3 py-1.5 rounded-md border border-amber-400/40 bg-amber-500/20 text-amber-100 font-semibold hover:bg-amber-500/30 disabled:opacity-50"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              disabled={emailVerifyBusy}
              onClick={async () => {
                if (!auth.currentUser) return;
                setEmailVerifyBusy(true);
                setErrMsg(null);
                try {
                  await auth.currentUser.reload();
                  await auth.currentUser.getIdToken(true);
                  await refreshUser();
                  if (auth.currentUser.emailVerified) {
                    setFeedback('Email verified! All Arena actions are now unlocked.');
                  } else {
                    setErrMsg('Email still shows unverified. Please click the verification link in your inbox first.');
                  }
                } catch (err) {
                  setErrMsg(extractReadableErrorMessage(err, 'Could not refresh verification status.'));
                } finally {
                  setEmailVerifyBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-400 text-[#06070B] font-bold hover:bg-amber-300 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh Verification Status</span>
            </button>
          </div>
        </div>
      )}

      {!/^\d{8,12}$/.test((p.ffUid || '').trim()) && (
        <div className="rounded-xl border border-[#00D4FF]/35 bg-[#00D4FF]/10 px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
          <span>
            Your permanent BOOYAH ARENA account is ready! Add your 8–12 digit Free Fire UID to join matches.
          </span>
          <button
            type="button"
            onClick={() => setEditingProfile(true)}
            className="px-3 py-1.5 rounded-md bg-[#00D4FF] text-[#06070B] font-bold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
          >
            Add Free Fire UID
          </button>
        </div>
      )}

      {/* Player Identity Header — Adaptive Mobile / PC Layout */}
      <section className={`rounded-xl border border-white/[0.08] bg-[#0D1017] ${isMobile ? 'p-3.5' : 'p-4 sm:p-6 lg:p-8'}`}>
        <div className="flex flex-wrap items-start justify-between gap-4 sm:gap-5">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <img
              src={p.avatarUrl}
              alt={p.ign}
              referrerPolicy="no-referrer"
              className="h-14 w-14 sm:h-20 sm:w-20 rounded-lg object-cover border border-white/15 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                <span className="font-mono text-[#00D4FF] font-semibold">{p.booyahId}</span>
                <span>·</span>
                <span className="font-mono text-emerald-400 font-semibold">
                  Wallet: {data.walletAccount?.walletId || p.walletId || 'Synced'}
                </span>
                <span>·</span>
                <span className="text-[#A855F7] font-semibold">{p.rankLevel} Tier</span>
                <span>·</span>
                <span>FF UID: <span className="font-mono text-white">{p.ffUid || 'Pending'}</span></span>
                {p.bgmiUid && (
                  <>
                    <span>·</span>
                    <span>BGMI: <span className="font-mono text-white">{p.bgmiUid}</span></span>
                  </>
                )}
                {p.codmUid && (
                  <>
                    <span>·</span>
                    <span>CODM: <span className="font-mono text-white">{p.codmUid}</span></span>
                  </>
                )}
              </div>
              <h1 className="mt-1 font-display text-2xl sm:text-4xl font-extrabold text-white break-words">
                {p.ign}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-300">
                {p.badges.map((b) => (
                  <span key={b} className="inline-flex items-center gap-1 text-slate-300">
                    <Award className="h-3.5 w-3.5 text-[#00D4FF]" />
                    <span>{b}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDailyClaim}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap"
            >
              <Gift className="h-3.5 w-3.5" />
              <span>Daily Claim (+50 Pts)</span>
            </button>
            <button
              type="button"
              onClick={copyReferral}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white border border-white/15 rounded-md hover:border-[#A855F7] whitespace-nowrap"
            >
              {copiedRef ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>Invite Code: {p.referralCode}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingProfile((prev) => !prev)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-300 border border-white/15 rounded-md hover:text-white whitespace-nowrap"
            >
              {editingProfile ? 'Close Edit' : 'Edit Profile'}
            </button>
            <button
              type="button"
              onClick={() => setTab('account')}
              className="px-3 py-1.5 text-xs font-semibold text-[#00D4FF] border border-[#00D4FF]/35 bg-[#00D4FF]/10 rounded-md hover:bg-[#00D4FF]/20 whitespace-nowrap"
            >
              Connected Accounts &amp; Linking
            </button>
          </div>
        </div>

        {editingProfile && (
          <form onSubmit={handleSaveProfile} className="mt-6 pt-6 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
            <div>
              <label className="block text-xs text-slate-400 mb-1">BOOYAH ARENA Player Name</label>
              <input
                type="text"
                required
                value={editIgn}
                onChange={(e) => setEditIgn(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Free Fire UID</label>
              <input
                type="text"
                required
                value={editUid}
                onChange={(e) => setEditUid(e.target.value)}
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">BGMI UID (Optional)</label>
              <input
                type="text"
                value={editBgmiUid}
                onChange={(e) => setEditBgmiUid(e.target.value)}
                placeholder="9-12 digits"
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">CODM UID (Optional)</label>
              <input
                type="text"
                value={editCodmUid}
                onChange={(e) => setEditCodmUid(e.target.value)}
                placeholder="10-22 digits"
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Select Avatar</label>
              <div className="flex items-center gap-2">
                {AVATAR_PRESETS.map((av, idx) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setEditAvatar(av)}
                    className={`p-0.5 rounded border ${
                      editAvatar === av ? 'border-[#00D4FF]' : 'border-white/10'
                    }`}
                  >
                    <img src={av} alt={`Preset ${idx + 1}`} className="h-9 w-9 rounded object-cover" />
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              className="py-2.5 px-4 text-xs font-bold text-[#06070B] bg-[#00D4FF] rounded-md"
            >
              Save Changes
            </button>
          </form>
        )}

        {/* Career Stats Strip */}
        <div className="mt-6 pt-6 border-t border-white/[0.08] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-5">
          <div>
            <p className="text-xs text-slate-400">Matches</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-white tabular-nums">{stats.matchesPlayed}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Booyah Wins</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-emerald-400 tabular-nums">{stats.wins}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Total Kills</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-white tabular-nums">{stats.kills}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Career Points</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-[#00D4FF] tabular-nums">{stats.totalPoints}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Win Rate</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-[#A855F7] tabular-nums">{winRate}%</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Non-Cash Points</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-amber-300 tabular-nums">{p?.pointsBalance || 0}</p>
          </div>
        </div>
      </section>

      {/* Prominent Wallet & Financial Center Quick Card */}
      <div className="rounded-xl border border-[#00D4FF]/30 bg-gradient-to-r from-[#0D1017] via-[#090B10] to-[#0D1017] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-lg shadow-[#00D4FF]/5">
        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-xl bg-[#00D4FF]/10 border border-[#00D4FF]/30 flex items-center justify-center text-[#00D4FF] shrink-0">
            <Wallet className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-[#00D4FF]">Player Financial Wallet</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Active &amp; Secured
              </span>
            </div>
            <p className="mt-0.5 font-mono text-2xl font-extrabold text-white tabular-nums">
              {formatINR(p.walletBalance)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('create_tournament')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-red-600 to-amber-500 hover:brightness-110 rounded-md transition-all shadow-md whitespace-nowrap"
          >
            <Trophy className="h-3.5 w-3.5" />
            <span>🏆 Create Your Own Tournament</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('wallet')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#00bfe6] rounded-md transition-colors shadow-md whitespace-nowrap"
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Open Wallet &amp; Payouts Center</span>
          </button>
        </div>
      </div>

      {/* Dashboard Navigation Tabs */}
      <div className="w-full max-w-full overflow-x-auto flex items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08] lg:w-fit">
        {[
          { id: 'overview', label: 'My Tournaments & Matches' },
          { id: 'create_tournament', label: '🏆 Create Your Own Tournament' },
          { id: 'match_history', label: `Match History (${(data.matchHistory || []).length})` },
          { id: 'teams', label: `Squads (${data.teams.length})` },
          { id: 'wallet', label: `Wallet (${formatINR(p.walletBalance)})` },
          { id: 'account', label: 'Account & Linking' },
          { id: 'alarms', label: 'Alarms & Reminders' },
          { id: 'notifications', label: `Notifications${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
          { id: 'ai_assistant', label: 'AI Chat Guide' },
          { id: 'support', label: 'Support & Disputes' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? t.id === 'create_tournament'
                  ? 'bg-gradient-to-r from-red-600 to-amber-500 text-white'
                  : 'bg-[#00D4FF] text-[#06070B]'
                : t.id === 'create_tournament'
                ? 'text-amber-300 hover:text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: 🏆 CREATE YOUR OWN TOURNAMENT */}
      {tab === 'create_tournament' && (
        <PlayerTournamentCreatorHub
          user={p}
          teams={data.teams || []}
          requests={data.playerTournamentRequests || []}
          tournaments={data.playerCreatedTournaments || []}
          registrations={data.playerTournamentRegistrations || []}
          invitations={data.playerTournamentInvitations || []}
          payments={data.playerTournamentPayments || []}
          results={data.playerTournamentResults || []}
          paymentSettings={data.paymentSettings}
          supportSettings={data.supportSettings}
          onNotice={(msg) => {
            setErrMsg(null);
            setFeedback(msg);
          }}
          onError={(msg) => {
            setFeedback(null);
            setErrMsg(msg);
          }}
        />
      )}

      {/* TAB: ALARMS & REMINDERS */}
      {tab === 'alarms' && (
        <PlayerAlarmCenter registrations={data.registrations || []} />
      )}

      {/* TAB: PERMANENT MATCH HISTORY & FILTERS */}
      {tab === 'match_history' && (
        <PlayerMatchHistoryTab
          matchHistory={data.matchHistory || []}
          userId={p.id}
          userFfUid={p.ffUid}
          onSelectTournament={onSelectTournament}
        />
      )}

      {/* TAB: ACCOUNT SETTINGS & GOOGLE AUTHENTICATION */}
      {tab === 'account' && (
        <div className="space-y-6">
          <SocialAccountLinkingPanel
            user={p}
            onSuccess={(msg) => {
              setErrMsg(null);
              setFeedback(msg);
            }}
            onError={(msg) => {
              setFeedback(null);
              setErrMsg(msg);
            }}
            onRefreshUser={refreshUser}
          />
        </div>
      )}

      {/* TAB 1: MY TOURNAMENTS & MATCH HISTORY */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Verified Match Room Credentials Panel */}
          <section className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#00D4FF]" />
                <h2 className="text-sm font-semibold text-white">
                  Match Room ID &amp; Password Access
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Strictly Verified for Confirmed &amp; Approved Bookings Only</span>
              </span>
            </div>

            {activeRegistrations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                Book a tournament slot to unlock Match Room ID &amp; Password access once released by Admin.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {activeRegistrations.map((reg) => {
                  const roomMatches = reg.roomMatches || [];
                  const tourRoom = reg.tournamentRoom;
                  return (
                    <div key={`rooms_${reg.id}`} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-white">
                            {reg.tournament?.title || 'Tournament'} —{' '}
                            <span className="text-[#00D4FF]">{reg.teamName}</span>
                          </p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Booking: <span className="text-slate-200 font-semibold">{reg.status}</span>
                            {reg.slotNumber ? ` · Slot #${reg.slotNumber}` : ''} · Payment:{' '}
                            <span className="text-slate-200 font-semibold">{reg.paymentStatus}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => reg.tournament && onSelectTournament(reg.tournament.id)}
                          className="text-xs font-semibold text-[#00D4FF] hover:underline"
                        >
                          Open Tournament Hub
                        </button>
                      </div>

                      {!reg.roomAccessEligible ? (
                        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                          <Lock className="h-4 w-4 shrink-0 text-amber-300" />
                          <span>
                            {reg.roomAccessReason ||
                              'Room ID & Password are locked until your booking is Confirmed and Approved.'}
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {tourRoom?.roomUnlocked && tourRoom.roomId && tourRoom.roomPassword ? (
                            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-white">
                                  Tournament Lobby Room Details
                                </span>
                                <span className="font-semibold text-emerald-400">
                                  Room Details Published
                                </span>
                              </div>
                              {tourRoom.roomPublishAt && (
                                <p className="text-[11px] font-mono text-slate-400">
                                  Released: {formatDateTime(tourRoom.roomPublishAt)}
                                </p>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.08]">
                                <div>
                                  <p className="text-[11px] text-slate-400">Custom Room ID</p>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    <span className="font-mono text-sm font-bold text-white">
                                      {tourRoom.roomId}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyRoomText(`tour_${reg.id}_id`, tourRoom.roomId!)
                                      }
                                      className="text-slate-400 hover:text-[#00D4FF] p-1"
                                      aria-label="Copy Room ID"
                                    >
                                      {copiedCred === `tour_${reg.id}_id` ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                                <div>
                                  <p className="text-[11px] text-slate-400">Room Password</p>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    <span className="font-mono text-sm font-bold text-[#00D4FF]">
                                      {tourRoom.roomPassword}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyRoomText(`tour_${reg.id}_pw`, tourRoom.roomPassword!)
                                      }
                                      className="text-slate-400 hover:text-[#00D4FF] p-1"
                                      aria-label="Copy Room Password"
                                    >
                                      {copiedCred === `tour_${reg.id}_pw` ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ) : roomMatches.length === 0 ? (
                            <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#06070B] px-4 py-3 text-xs text-slate-400">
                              <Lock className="h-4 w-4 shrink-0 text-amber-300" />
                              <span>
                                {tourRoom?.lockReason ||
                                  'Room ID & Password have not been released by Admin yet.'}
                              </span>
                            </div>
                          ) : null}

                          {roomMatches.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {roomMatches.map((rm) => (
                                <div
                                  key={rm.matchId}
                                  className={`rounded-lg border p-4 space-y-2.5 ${
                                    rm.roomUnlocked
                                      ? 'border-emerald-500/30 bg-emerald-500/5'
                                      : 'border-white/[0.08] bg-[#06070B]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-semibold text-white">
                                      Match #{rm.matchNumber}: {rm.title}
                                    </span>
                                    <span
                                      className={`font-semibold ${
                                        rm.roomUnlocked ? 'text-emerald-400' : 'text-slate-400'
                                      }`}
                                    >
                                      {rm.status}
                                    </span>
                                  </div>
                                  <p className="text-[11px] font-mono text-slate-400">
                                    {rm.map} · {formatDateTime(rm.scheduledAt)}
                                  </p>

                                  {rm.roomUnlocked && rm.roomId && rm.roomPassword ? (
                                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.08]">
                                      <div>
                                        <p className="text-[11px] text-slate-400">Room ID</p>
                                        <div className="flex items-center gap-2 mt-0.5">
                                          <span className="font-mono text-sm font-bold text-white">
                                            {rm.roomId}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => copyRoomText(`${rm.matchId}_id`, rm.roomId!)}
                                            className="text-slate-400 hover:text-[#00D4FF]"
                                            aria-label="Copy Room ID"
                                          >
                                            {copiedCred === `${rm.matchId}_id` ? (
                                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                                            ) : (
                                              <Copy className="h-3.5 w-3.5" />
                                            )}
                                          </button>
                                        </div>
                                      </div>
                                      <div>
                                        <p className="text-[11px] text-slate-400">Room Password</p>
                                        <div className="flex items-center gap-2 mt-0.5">
                                          <span className="font-mono text-sm font-bold text-[#00D4FF]">
                                            {rm.roomPassword}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              copyRoomText(`${rm.matchId}_pw`, rm.roomPassword!)
                                            }
                                            className="text-slate-400 hover:text-[#00D4FF]"
                                            aria-label="Copy Room Password"
                                          >
                                            {copiedCred === `${rm.matchId}_pw` ? (
                                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                                            ) : (
                                              <Copy className="h-3.5 w-3.5" />
                                            )}
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06] text-xs text-slate-400">
                                      <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                                      <span>
                                        {rm.lockReason ||
                                          'Locked until Admin releases Room Details.'}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          <div className="lg:col-span-7 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">My Registrations &amp; Verification Status</h2>
              <span className="font-mono text-[11px] text-[#00D4FF]">
                {activeRegistrations.length} Record(s)
              </span>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {activeRegistrations.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No active tournament registrations right now. Past completed matches with published results appear in Match History.
                </div>
              ) : (
                activeRegistrations.map((reg) => {
                  const isPaid = (reg.entryFee ?? reg.tournament?.entryFee ?? 0) > 0;
                  const payDone = !isPaid || reg.paymentStatus === 'Verified' || reg.paymentStatus === 'Free';
                  const playerVerif = reg.playerVerificationStatus || 'PENDING';
                  const playersDone = playerVerif === 'VERIFIED';
                  const fullyConfirmed = reg.status === 'Confirmed' && reg.teamApproved !== false;
                  const overallLabel = fullyConfirmed ? 'CONFIRMED' : reg.status.toUpperCase();
                  const paySettings = data.paymentSettings;
                  const upiId = paySettings?.upiId || '';
                  const upiUri = upiId
                    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
                        'BOOYAH ARENA'
                      )}&am=${encodeURIComponent(String(reg.entryFee ?? reg.tournament?.entryFee ?? 0))}&cu=INR`
                    : '';

                  return (
                    <div key={reg.id} className="p-4 sm:p-5 space-y-4">
                      {/* Header Summary */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            <span className="text-[#00D4FF] font-bold">
                              {reg.registrationCode || reg.id}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="text-slate-300">
                              {reg.slotNumber ? `Slot #${reg.slotNumber}` : 'Waitlist / No Slot'}
                            </span>
                            {reg.transactionRef && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="text-slate-400 break-all">
                                  UTR: {reg.transactionRef}
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 text-base font-bold text-white break-words">
                            {reg.tournament?.title || 'Tournament'} —{' '}
                            <span className="text-[#00D4FF]">{reg.teamName}</span>
                          </h3>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {reg.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRosterRegId(reg.id);
                                setEditRosterPlayers(JSON.parse(JSON.stringify(reg.roster || [])));
                                setRosterNotice(null);
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-[#A855F7] border border-[#A855F7]/35 rounded hover:bg-[#A855F7]/10"
                            >
                              Edit Squad
                            </button>
                          )}
                          {reg.tournament && (
                            <button
                              type="button"
                              onClick={() => reg.tournament && onSelectTournament(reg.tournament.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#00D4FF] border border-[#00D4FF]/35 rounded hover:bg-[#00D4FF]/10"
                            >
                              Open Hub
                            </button>
                          )}
                        </div>
                      </div>

                      {editingRosterRegId === reg.id && (
                        <div className="rounded-xl border border-[#A855F7]/35 bg-[#06070B] p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <h4 className="font-semibold text-white text-xs flex items-center gap-1.5">
                              <Users className="h-4 w-4 text-[#A855F7]" />
                              <span>Edit Squad Roster ({reg.teamName} — Team Name Locked)</span>
                            </h4>
                            <button
                              type="button"
                              onClick={() => setEditingRosterRegId(null)}
                              className="text-slate-400 hover:text-white text-xs"
                            >
                              Close
                            </button>
                          </div>
                          <p className="text-[11px] text-slate-400">
                            Captain (Player #1) details are locked to your account. You can update teammate names and UIDs below.
                          </p>
                          <div className="space-y-2 max-h-60 overflow-y-auto">
                            {editRosterPlayers.map((p, pIdx) => {
                              const isCaptain = pIdx === 0;
                              return (
                                <div key={`edit_p_${pIdx}`} className="rounded border border-white/[0.08] bg-[#0D1017] p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                  <div>
                                    <label className="block text-[10px] text-slate-400 mb-0.5">
                                      {isCaptain ? 'Captain Name (Locked)' : `Player #${pIdx + 1} Name`}
                                    </label>
                                    <input
                                      type="text"
                                      disabled={isCaptain}
                                      value={p.ign || p.playerName || ''}
                                      onChange={(e) => {
                                        if (isCaptain) return;
                                        const next = [...editRosterPlayers];
                                        next[pIdx] = { ...p, ign: e.target.value, playerName: e.target.value };
                                        setEditRosterPlayers(next);
                                      }}
                                      className={`w-full rounded border px-2.5 py-1 text-white text-xs ${isCaptain ? 'bg-white/5 border-white/10 text-slate-400 cursor-not-allowed font-semibold' : 'border-white/15 bg-[#06070B]'}`}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] text-slate-400 mb-0.5">
                                      {isCaptain ? 'Captain Free Fire UID (Locked)' : `Player #${pIdx + 1} Free Fire UID`}
                                    </label>
                                    <input
                                      type="text"
                                      disabled={isCaptain}
                                      value={p.ffUid || ''}
                                      onChange={(e) => {
                                        if (isCaptain) return;
                                        const next = [...editRosterPlayers];
                                        next[pIdx] = { ...p, ffUid: e.target.value.replace(/[^\d]/g, '') };
                                        setEditRosterPlayers(next);
                                      }}
                                      placeholder="Free Fire UID"
                                      className={`w-full rounded border px-2.5 py-1 font-mono text-xs ${isCaptain ? 'bg-white/5 border-white/10 text-slate-400 cursor-not-allowed font-semibold' : 'border-white/15 bg-[#06070B] text-white'}`}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {rosterNotice && (
                            <p className="text-xs text-emerald-400">{rosterNotice}</p>
                          )}
                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              disabled={rosterBusy}
                              onClick={() => void handleSaveRoster(reg.id)}
                              className="px-3.5 py-1.5 font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded text-xs disabled:opacity-50"
                            >
                              {rosterBusy ? 'Saving...' : 'Save Squad Roster'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Expandable Prize Pool / Price List Option */}
                      {reg.tournament && (
                        <div className="rounded-lg border border-white/[0.08] bg-[#06070B] overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPrizeRegIds((prev) => ({
                                ...prev,
                                [reg.id]: !prev[reg.id],
                              }))
                            }
                            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/[0.02] transition-colors"
                          >
                            <span className="inline-flex items-center gap-2 text-[#00D4FF]">
                              <Trophy className="h-4 w-4" />
                              <span>View Prize Pool &amp; Price List (1st, 2nd, 3rd Prize)</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-mono">
                              <span className="text-emerald-400 font-bold">
                                {formatINR(reg.tournament.prizePool)}
                              </span>
                              {expandedPrizeRegIds[reg.id] ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </span>
                          </button>

                          {expandedPrizeRegIds[reg.id] && (
                            <div className="border-t border-white/[0.06] bg-[#090B11] p-3.5 space-y-2.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pb-2 border-b border-white/[0.05]">
                                <span className="text-slate-400">
                                  Win Type / Format:{' '}
                                  <span className="text-purple-300 font-bold">
                                    {reg.tournament.winningType || 'BOOYAH_BASED'}
                                  </span>
                                </span>
                                {Boolean(reg.tournament.rewardPerKill && reg.tournament.rewardPerKill > 0) && (
                                  <span className="font-mono text-amber-300 font-bold">
                                    {formatINR(reg.tournament.rewardPerKill || 0)} per kill
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono">
                                {(reg.tournament.prizeDistribution?.first || reg.tournament.firstPrize) ? (
                                  <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2">
                                    <p className="text-[10px] text-slate-400 font-sans">1st Place Prize</p>
                                    <p className="font-bold text-emerald-400 mt-0.5">
                                      {formatINR(reg.tournament.prizeDistribution?.first ?? reg.tournament.firstPrize ?? 0)}
                                    </p>
                                  </div>
                                ) : null}

                                {(reg.tournament.prizeDistribution?.second || reg.tournament.secondPrize) ? (
                                  <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2">
                                    <p className="text-[10px] text-slate-400 font-sans">2nd Place Prize</p>
                                    <p className="font-bold text-slate-200 mt-0.5">
                                      {formatINR(reg.tournament.prizeDistribution?.second ?? reg.tournament.secondPrize ?? 0)}
                                    </p>
                                  </div>
                                ) : null}

                                {reg.tournament.prizeDistribution?.third ? (
                                  <div className="rounded border border-white/[0.06] bg-[#0D1017] p-2">
                                    <p className="text-[10px] text-slate-400 font-sans">3rd Place Prize</p>
                                    <p className="font-bold text-amber-400 mt-0.5">
                                      {formatINR(reg.tournament.prizeDistribution.third)}
                                    </p>
                                  </div>
                                ) : null}

                                {reg.tournament.winnerPrize || reg.tournament.prizeDistribution?.winnerPrize ? (
                                  <div className="rounded border border-[#00D4FF]/30 bg-[#0D1017] p-2">
                                    <p className="text-[10px] text-[#00D4FF] font-sans">Winner Prize</p>
                                    <p className="font-bold text-emerald-400 mt-0.5">
                                      {formatINR(reg.tournament.winnerPrize ?? reg.tournament.prizeDistribution?.winnerPrize ?? 0)}
                                    </p>
                                  </div>
                                ) : null}

                                {reg.tournament.prizeDistribution?.mvp ? (
                                  <div className="rounded border border-[#A855F7]/30 bg-[#0D1017] p-2">
                                    <p className="text-[10px] text-[#A855F7] font-sans">MVP Bonus</p>
                                    <p className="font-bold text-purple-400 mt-0.5">
                                      {formatINR(reg.tournament.prizeDistribution.mvp)}
                                    </p>
                                  </div>
                                ) : null}
                              </div>

                              {Array.isArray(reg.tournament.prizeDistribution?.extra) &&
                                reg.tournament.prizeDistribution.extra.length > 0 && (
                                  <div className="pt-1.5 flex flex-wrap gap-2 text-[11px] font-mono">
                                    {reg.tournament.prizeDistribution.extra.map((ex, idx) => (
                                      <span
                                        key={idx}
                                        className="rounded border border-white/[0.06] bg-[#0D1017] px-2.5 py-1 text-slate-300"
                                      >
                                        {ex.label}:{' '}
                                        <span className="text-emerald-400 font-bold">{formatINR(ex.amount)}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 3 Status Pills Row (Clean Inline Badges) */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div className="rounded-lg border border-white/[0.06] bg-[#06070B] px-3 py-2">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Player Verification
                          </p>
                          <p
                            className={`mt-0.5 font-mono font-bold ${
                              playerVerif === 'VERIFIED'
                                ? 'text-emerald-400'
                                : playerVerif === 'REJECTED'
                                ? 'text-red-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {playerVerif}
                          </p>
                        </div>

                        <div className="rounded-lg border border-white/[0.06] bg-[#06070B] px-3 py-2">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Payment Status
                          </p>
                          <p
                            className={`mt-0.5 font-mono font-bold ${
                              reg.paymentStatus === 'Verified' || reg.paymentStatus === 'Free'
                                ? 'text-emerald-400'
                                : reg.paymentStatus === 'Rejected'
                                ? 'text-red-400'
                                : 'text-amber-300'
                            }`}
                          >
                            {reg.paymentStatus}
                          </p>
                        </div>

                        <div className="rounded-lg border border-white/[0.06] bg-[#06070B] px-3 py-2">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Overall Status
                          </p>
                          <p
                            className={`mt-0.5 font-mono font-bold ${
                              fullyConfirmed
                                ? 'text-emerald-400'
                                : reg.status === 'Cancelled'
                                ? 'text-red-400'
                                : 'text-[#00D4FF]'
                            }`}
                          >
                            {overallLabel}
                          </p>
                        </div>
                      </div>

                      <VerificationCountdown
                        verificationStartedAt={reg.verificationStartedAt}
                        verificationDeadlineAt={reg.verificationDeadlineAt}
                        verificationExpiredAt={reg.verificationExpiredAt}
                        verificationTimerStatus={reg.verificationTimerStatus}
                        variant="detailed"
                      />

                      {/* 4-Step Verification Progress Indicator */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        {[
                          { label: '1. Submitted', done: true },
                          { label: '2. UPI Verified', done: payDone },
                          { label: '3. Players Verified', done: playersDone },
                          { label: '4. Slot Confirmed', done: fullyConfirmed },
                        ].map((stepItem) => (
                          <div
                            key={stepItem.label}
                            className={`rounded border px-2.5 py-1.5 flex items-center gap-1.5 font-medium ${
                              stepItem.done
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                : 'border-white/10 bg-[#06070B] text-slate-400'
                            }`}
                          >
                            {stepItem.done ? (
                              <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0 text-amber-300" />
                            )}
                            <span className="truncate">{stepItem.label}</span>
                          </div>
                        ))}
                      </div>

                      {/* 4-Player Roster Verification Breakdown */}
                      {reg.roster && reg.roster.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {reg.roster.map((member, idx) => {
                            const mStatus = member.verificationStatus || 'PENDING';
                            return (
                              <div
                                key={`${reg.id}_p_${idx}`}
                                className="rounded-lg border border-white/[0.06] bg-[#06070B] p-2.5 text-xs space-y-1 min-w-0"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-white truncate">
                                    #{idx + 1} {member.ign}
                                  </span>
                                  <span
                                    className={`font-mono text-[10px] font-bold shrink-0 ${
                                      mStatus === 'VERIFIED'
                                        ? 'text-emerald-400'
                                        : mStatus === 'REJECTED'
                                        ? 'text-red-400'
                                        : 'text-amber-300'
                                    }`}
                                  >
                                    {mStatus}
                                  </span>
                                </div>
                                <p className="text-[11px] font-mono text-slate-400 truncate">
                                  {member.playerName ? `${member.playerName} · ` : ''}UID {member.ffUid}
                                </p>
                                {(member.currentRank || member.playerLevel) && (
                                  <p className="text-[11px] text-slate-400">
                                    {member.currentRank ? `Rank: ${member.currentRank}` : ''}
                                    {member.currentRank && member.playerLevel ? ' · ' : ''}
                                    {member.playerLevel ? `Lv.${member.playerLevel}` : ''}
                                  </p>
                                )}
                                {member.verificationNote && (
                                  <p className="text-[11px] text-red-300 break-words">
                                    Note: {member.verificationNote}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {reg.rejectionReason && (
                        <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 flex items-start gap-2 text-xs text-red-200">
                          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                          <span className="break-words">
                            Admin Note: {reg.rejectionReason}
                          </span>
                        </div>
                      )}

                      {/* Inline Payment Re-submission Card when Admin enabled resubmissionAllowed */}
                      {reg.resubmissionAllowed && (
                        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
                          <div className="flex items-start gap-2.5">
                            <RefreshCw className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-bold text-amber-200">
                                Action Required: Resubmit UPI Payment UTR
                              </p>
                              <p className="text-[11px] text-amber-100/80 mt-0.5">
                                Admin enabled UTR re-submission for your held Slot #{reg.slotNumber ?? '-'}. Pay {formatINR(reg.entryFee ?? reg.tournament?.entryFee ?? 0)} to the official UPI below and enter the corrected UTR reference.
                              </p>
                            </div>
                          </div>

                          {paySettings && (
                            <div className="rounded-lg border border-white/10 bg-[#06070B] p-3 flex flex-col sm:flex-row items-center gap-3">
                              {paySettings.qrCodeUrl ? (
                                <img
                                  src={paySettings.qrCodeUrl}
                                  alt="Admin UPI QR"
                                  className="h-28 w-28 rounded-lg object-contain bg-white p-1.5 shrink-0"
                                />
                              ) : upiUri ? (
                                <div className="shrink-0">
                                  <UpiQrMatrix value={upiUri} />
                                </div>
                              ) : (
                                <div className="h-24 w-24 rounded-lg border border-white/10 flex items-center justify-center text-slate-500 shrink-0">
                                  <QrCode className="h-7 w-7" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-1.5 text-xs w-full">
                                {upiId && (
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono text-[#00D4FF] font-bold break-all">
                                      {upiId}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyUpi(upiId)}
                                      className="px-2.5 py-1 text-[11px] font-semibold text-white border border-white/15 rounded hover:border-[#00D4FF]"
                                    >
                                      {copiedUpi ? 'Copied' : 'Copy UPI ID'}
                                    </button>
                                  </div>
                                )}
                                {paySettings.paymentInstructions && (
                                  <p className="text-[11px] text-slate-300 break-words">
                                    {paySettings.paymentInstructions}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={utrInputs[reg.id] || ''}
                              onChange={(e) =>
                                setUtrInputs((prev) => ({ ...prev, [reg.id]: e.target.value }))
                              }
                              placeholder="Enter corrected 12-digit UPI UTR / Reference ID"
                              className="flex-1 min-w-0 rounded border border-white/20 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
                            />
                            <button
                              type="button"
                              disabled={resubmitBusyId === reg.id}
                              onClick={() => void handleResubmitUtr(reg.id)}
                              className="px-4 py-2 text-xs font-bold text-[#06070B] bg-amber-300 hover:bg-amber-200 rounded disabled:opacity-60 whitespace-nowrap"
                            >
                              {resubmitBusyId === reg.id ? 'Submitting...' : 'Resubmit Payment UTR'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-5 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden h-fit">
            <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Verified &amp; Submitted Match History</h2>
              {(data.matchHistory || []).length > 0 && (
                <button
                  type="button"
                  onClick={() => setTab('match_history')}
                  className="text-[11px] font-semibold text-[#00D4FF] hover:underline whitespace-nowrap"
                >
                  Open Full History →
                </button>
              )}
            </div>
            <div className="divide-y divide-white/[0.05]">
              {(() => {
                const h2hHistory = (data.matchHistory || []).filter(
                  (h) =>
                    h.matchCategory === 'HEAD_TO_HEAD' &&
                    !data.results.some((r) => r.matchId === h.matchId)
                );
                if (data.results.length === 0 && h2hHistory.length === 0) {
                  return (
                    <div className="p-8 text-center text-sm text-slate-400">
                      No match results submitted yet.
                    </div>
                  );
                }
                return (
                  <>
                    {h2hHistory.map((h) => {
                      const winnerLabel =
                        h.winnerName ||
                        (h.winningSide === 'A'
                          ? h.sideATeamName
                          : h.winningSide === 'B'
                          ? h.sideBTeamName
                          : h.championTeam) ||
                        'Declared';
                      const myRow = (h.players || []).find(
                        (pl) =>
                          pl.userId === p.id ||
                          (p.ffUid && pl.playerUid === p.ffUid) ||
                          (Array.isArray(pl.roster) && pl.roster.some((rp) => rp.userId === p.id))
                      );
                      const playerWon = Boolean(
                        myRow &&
                          (myRow.placement === 1 ||
                            myRow.winningRewardAmount > 0 ||
                            (winnerLabel && myRow.teamName?.toLowerCase() === winnerLabel.toLowerCase()))
                      );
                      return (
                        <div key={h.id} className="p-4 flex items-center justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-white">
                                {h.tournamentName} — {h.matchName}
                              </p>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  playerWon
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                }`}
                              >
                                {playerWon ? `🏆 WON · ${winnerLabel}` : `🏆 Winner: ${winnerLabel}`}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1">
                              {h.sideATeamName || 'Side A'} vs {h.sideBTeamName || 'Side B'} ({String(h.matchFormat || '1v1').toUpperCase()}) ·{' '}
                              <span className="text-emerald-400">Completed</span>
                              {(h.completedAt || h.publishedAt) && (
                                <span className="text-slate-500 font-mono">
                                  {' '}
                                  · {formatDateTime(h.completedAt || h.publishedAt)}
                                </span>
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setTab('match_history')}
                            className="font-mono text-xs font-bold text-[#00D4FF] hover:underline shrink-0"
                          >
                            Details
                          </button>
                        </div>
                      );
                    })}
                    {data.results.map((r) => (
                      <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-white">
                              {r.tournamentTitle} — {r.matchTitle}
                            </p>
                            {r.placement === 1 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                🏆 BOOYAH WINNER
                              </span>
                            )}
                            {r.placement > 1 && r.placement <= 3 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#00D4FF]/20 text-[#00D4FF] border border-[#00D4FF]/40">
                                🎖️ Top 3 Podium
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 mt-1">
                            Rank #{r.placement} · {r.kills} Kills ·{' '}
                            <span
                              className={
                                r.status === 'Verified'
                                  ? 'text-emerald-400'
                                  : r.status === 'Rejected'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                              }
                            >
                              {r.status}
                            </span>
                            {r.submittedAt && (
                              <span className="text-slate-500 font-mono"> · {formatDateTime(r.submittedAt)}</span>
                            )}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-bold text-[#00D4FF] tabular-nums shrink-0">
                          {r.totalPoints} pts
                        </span>
                      </div>
                    ))}
                  </>
                );
              })()}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* TAB 2: TEAMS & SQUAD MANAGEMENT */}
      {tab === 'teams' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-xl border border-white/[0.08] bg-[#0D1017] p-6 h-fit space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Users className="h-5 w-5 text-[#00D4FF]" />
                <span>Create Squad</span>
              </h2>
              <button
                type="button"
                onClick={() => setHideCreateTeamCard((prev) => !prev)}
                className="text-xs font-semibold text-slate-400 hover:text-white px-2 py-1 rounded bg-white/[0.05] border border-white/10 transition"
              >
                {hideCreateTeamCard ? 'Expand (+)' : 'Hide (−)'}
              </button>
            </div>
            {!hideCreateTeamCard && (
              <form onSubmit={handleCreateTeam} className="space-y-3.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Squad / Team Name *</label>
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="APEX VANGUARD"
                  className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Clan Tag *</label>
                  <input
                    type="text"
                    required
                    maxLength={5}
                    value={teamTag}
                    onChange={(e) => setTeamTag(e.target.value)}
                    placeholder="APX"
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Format *</label>
                  <select
                    value={teamMode}
                    onChange={(e) => setTeamMode(e.target.value as 'Solo' | 'Duo' | 'Squad')}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
                  >
                    <option value="Solo">Solo (1 Player)</option>
                    <option value="Duo">Duo (2 Players)</option>
                    <option value="Squad">Squad (4 Players)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 pt-1 border-t border-white/[0.08]">
                <label className="block text-xs font-semibold text-slate-300">
                  Roster Lineup ({teamMode === 'Solo' ? 1 : teamMode === 'Duo' ? 2 : 4} {teamMode === 'Solo' ? 'Player' : 'Players'})
                </label>
                {Array.from({ length: teamMode === 'Solo' ? 1 : teamMode === 'Duo' ? 2 : 4 }, (_, idx) => (
                  <div key={idx} className="rounded border border-white/10 bg-[#06070B] p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#00D4FF]">
                      <span>{idx === 0 ? 'Player 1 (Captain)' : `Player ${idx + 1}`}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder={idx === 0 ? 'Captain IGN' : `Player ${idx + 1} IGN`}
                        value={newTeamPlayers[idx]?.ign || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewTeamPlayers((prev) => {
                            const next = [...prev];
                            next[idx] = { ...(next[idx] || { ign: '', ffUid: '', role: 'Player' }), ign: val };
                            return next;
                          });
                        }}
                        className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        placeholder="FF UID (8-12 digits)"
                        value={newTeamPlayers[idx]?.ffUid || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewTeamPlayers((prev) => {
                            const next = [...prev];
                            next[idx] = { ...(next[idx] || { ign: '', ffUid: '', role: 'Player' }), ffUid: val };
                            return next;
                          });
                        }}
                        className="rounded border border-white/15 bg-[#0D1017] px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] rounded-md hover:bg-[#38BDF8] transition"
              >
                Create Saved Roster
              </button>
            </form>
            )}
          </div>

          <div className="lg:col-span-8 min-w-0 space-y-4">
            {data.teams.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-8 sm:p-10 text-center text-sm text-slate-400">
                You haven&apos;t created or joined any squads yet.
              </div>
            ) : (
              data.teams.map((tm) => (
                <div
                  key={tm.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
                    <div>
                      <span className="font-mono text-xs text-[#A855F7]">[{tm.tag}] · {tm.mode}</span>
                      <h3 className="font-display text-2xl font-bold text-white">{tm.name}</h3>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-400 font-mono">
                        {tm.members.length} Roster Players
                      </span>
                      {tm.captainId === p.id && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTeam(tm)}
                          disabled={deletingTeamId === tm.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-300 border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 hover:border-red-400 rounded-md transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Squad</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {tm.members.map((m) => (
                      <div
                        key={m.userId}
                        className="rounded-lg border border-white/[0.06] bg-[#06070B] p-3 flex items-center justify-between gap-2 min-w-0"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">
                            {m.ign}{' '}
                            <span className="text-xs font-normal text-[#00D4FF]">({m.role})</span>
                          </p>
                          <p className="text-xs font-mono text-slate-400 truncate">
                            {m.booyahId} · UID {m.ffUid}
                          </p>
                        </div>
                        {tm.captainId === p.id && m.userId !== p.id && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(tm.id, m.userId)}
                            className="p-1.5 text-slate-500 hover:text-red-400 shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {tm.captainId === p.id && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2">
                      <input
                        type="text"
                        value={memberInput[tm.id] || ''}
                        onChange={(e) =>
                          setMemberInput((prev) => ({ ...prev, [tm.id]: e.target.value }))
                        }
                        placeholder="Add player by Booyah ID (BYH-...) or FF UID"
                        className="flex-1 min-w-0 rounded border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddMember(tm.id)}
                        className="w-auto self-start sm:self-auto inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#06070B] bg-[#00D4FF] rounded shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Member</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: WALLET & PAYMENTS */}
      {tab === 'wallet' && (
        <PlayerWalletCenter
          user={p}
          walletAccount={data.walletAccount}
          walletReconciliation={data.walletReconciliation}
          winningAllocations={data.winningAllocations || []}
          walletTransactions={data.walletTransactions || []}
          refundRequests={data.refundRequests || []}
          withdrawalRequests={data.withdrawalRequests || []}
          financialDisputes={data.financialDisputes || []}
          payments={data.payments || []}
          onUserUpdated={setUserDirect}
          onRefreshDashboard={noopRefreshDashboard}
          onFeedback={(m) => {
            setErrMsg(null);
            setFeedback(m);
          }}
          onError={(m) => {
            setFeedback(null);
            setErrMsg(m);
          }}
        />
      )}

      {/* TAB 4: NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] divide-y divide-white/[0.05]">
          {notificationsList.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No notifications yet.</div>
          ) : (
            notificationsList.map((n) => {
              const isRead = (n.readBy || []).includes(p?.id || '');
              return (
                <div key={n.id} className="p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <Bell className={`h-4 w-4 mt-1 shrink-0 ${isRead ? 'text-slate-600' : 'text-[#00D4FF]'}`} />
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold ${isRead ? 'text-slate-300' : 'text-white'}`}>
                        {n.title}
                      </p>
                      <p className="text-xs text-slate-400 mt-1 break-words">{n.message}</p>
                      <p className="text-[11px] font-mono text-slate-500 mt-1.5">
                        {formatDateTime(n.createdAt)}
                      </p>
                    </div>
                  </div>
                  {!isRead && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="px-3 py-1 text-xs font-semibold text-[#00D4FF] border border-[#00D4FF]/30 rounded hover:bg-[#00D4FF]/10 shrink-0"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 5: SUPPORT TICKETS & DISPUTES */}
      {tab === 'support' && (
        <div className="space-y-6">
          {/* Live Admin-Controlled Official Support Channels */}
          {data.supportSettings && (
            <section className="rounded-xl border border-[#00D4FF]/25 bg-[#0D1017] p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                  Official Arena Support Channels
                </h2>
                <span className="font-mono text-[11px] text-emerald-400">
                  Live Admin Support Desk
                </span>
              </div>
              {data.supportSettings.supportMessage && (
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed break-words">
                  {data.supportSettings.supportMessage}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {data.supportSettings.supportPhone && (
                  <a
                    href={`tel:${data.supportSettings.supportPhone.replace(/[^+\d]/g, '')}`}
                    className="rounded-lg border border-white/10 bg-[#06070B] p-3.5 hover:border-[#00D4FF]/50 transition-colors flex items-center gap-3 min-w-0"
                  >
                    <Phone className="h-4 w-4 text-[#00D4FF] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-400">Helpline Phone</p>
                      <p className="font-mono font-bold text-white truncate">
                        {data.supportSettings.supportPhone}
                      </p>
                    </div>
                  </a>
                )}
                {data.supportSettings.whatsappEnabled && data.supportSettings.whatsappNumber && (
                  <a
                    href={`https://wa.me/${data.supportSettings.whatsappNumber.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 hover:border-emerald-400 transition-colors flex items-center gap-3 min-w-0"
                  >
                    <MessageCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-emerald-200/80">WhatsApp Desk</p>
                      <p className="font-mono font-bold text-white truncate">
                        {data.supportSettings.whatsappNumber}
                      </p>
                    </div>
                  </a>
                )}
                {data.supportSettings.supportEmail && (
                  <a
                    href={`mailto:${data.supportSettings.supportEmail}`}
                    className="rounded-lg border border-white/10 bg-[#06070B] p-3.5 hover:border-[#A855F7]/50 transition-colors flex items-center gap-3 min-w-0"
                  >
                    <Mail className="h-4 w-4 text-[#A855F7] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-400">Support Email</p>
                      <p className="font-mono font-bold text-white truncate">
                        {data.supportSettings.supportEmail}
                      </p>
                    </div>
                  </a>
                )}
              </div>
              {!data.supportSettings.supportPhone &&
                !(data.supportSettings.whatsappEnabled && data.supportSettings.whatsappNumber) &&
                !data.supportSettings.supportEmail && (
                  <p className="text-xs text-slate-400">
                    Direct phone/WhatsApp/email channels are currently paused. Please submit a support ticket below.
                  </p>
                )}
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          <div className="lg:col-span-5 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 h-fit">
            <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[#00D4FF]" />
              <span>Open Support Ticket</span>
            </h2>
            <form onSubmit={handleCreateTicket} className="mt-4 space-y-3">
              <select
                value={ticketCat}
                onChange={(e) => setTicketCat(e.target.value as typeof ticketCat)}
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
              >
                <option value="Tournament">Tournament Inquiry</option>
                <option value="Payment">Payment / Refund</option>
                <option value="Account">Account / UID Binding</option>
                <option value="Bug Report">Bug Report</option>
              </select>
              <select
                value={ticketPriority}
                onChange={(e) => setTicketPriority(e.target.value as typeof ticketPriority)}
                aria-label="Ticket Priority"
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
              >
                <option value="low">Priority: Low</option>
                <option value="normal">Priority: Normal</option>
                <option value="high">Priority: High</option>
                <option value="urgent">Priority: Urgent</option>
              </select>
              <input
                type="text"
                required
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Subject"
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
              />
              <textarea
                required
                rows={3}
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder="Describe your issue..."
                className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
              />
              <button
                type="submit"
                className="w-full py-2 px-3.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
              >
                Submit Support Ticket
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 min-w-0 space-y-4">
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10]">
                <h3 className="text-sm font-semibold text-white">Your Support Tickets</h3>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {data.tickets.length === 0 ? (
                  <div className="p-6 text-xs text-slate-400">No support tickets opened.</div>
                ) : (
                  data.tickets.map((t) => (
                    <div key={t.id} className="p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-semibold text-white">{t.subject}</span>
                          {t.priority && (
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                                t.priority === 'urgent'
                                  ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                  : t.priority === 'high'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-white/5 text-slate-300 border border-white/10'
                              }`}
                            >
                              {t.priority}
                            </span>
                          )}
                        </div>
                        <span className="text-[#00D4FF] font-semibold">{t.status}</span>
                      </div>
                      <p className="text-xs text-slate-400">{t.message}</p>
                      {(t.assignedAdmin || t.resolvedAt) && (
                        <p className="text-[11px] font-mono text-slate-500">
                          {t.assignedAdmin ? `Assigned: ${t.assignedAdmin}` : ''}
                          {t.assignedAdmin && t.resolvedAt ? ' · ' : ''}
                          {t.resolvedAt ? `Resolved: ${formatDateTime(t.resolvedAt)}` : ''}
                        </p>
                      )}
                      {t.adminReply && (
                        <p className="text-xs text-emerald-300 pt-1">
                          Admin Reply: {t.adminReply}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10]">
                <h3 className="text-sm font-semibold text-white">Your Match Disputes</h3>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {data.disputes.length === 0 ? (
                  <div className="p-6 text-xs text-slate-400">No match disputes filed.</div>
                ) : (
                  data.disputes.map((d) => (
                    <div key={d.id} className="p-4 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">{d.type}</span>
                        <span className="text-amber-300 font-semibold">{d.status}</span>
                      </div>
                      <p className="text-xs text-slate-400">{d.reason}</p>
                      {d.resolutionNote && (
                        <p className="text-xs text-emerald-300">Resolution: {d.resolutionNote}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* TAB 5: PLAYER AI COMMUNICATION GUIDE */}
      {tab === 'ai_assistant' && (
        <div className="space-y-4">
          <PlayerAiAssistant
            tournaments={activeRegistrations
              .map((r) => r.tournament)
              .filter((t): t is NonNullable<typeof t> => Boolean(t))}
          />
        </div>
      )}
      {confirmDeleteTeam && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-squad-modal-title"
          onClick={() => {
            if (!deletingTeamId) setConfirmDeleteTeam(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-red-500/30 bg-[#0D1017] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="delete-squad-modal-title" className="font-display text-xl font-bold text-white">
                    Delete Squad?
                  </h3>
                  <p className="text-xs font-mono text-slate-400">
                    [{confirmDeleteTeam.tag}] {confirmDeleteTeam.name} · {confirmDeleteTeam.mode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingTeamId)}
                onClick={() => setConfirmDeleteTeam(null)}
                aria-label="Close confirmation dialog"
                className="p-1 text-slate-400 hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-white">
                [{confirmDeleteTeam.tag}] {confirmDeleteTeam.name}
              </span>
              ? This will remove the saved squad roster ({confirmDeleteTeam.members.length}{' '}
              {confirmDeleteTeam.members.length === 1 ? 'player' : 'players'}). Existing tournament records and other players&apos; squads will not be affected.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={Boolean(deletingTeamId)}
                onClick={() => setConfirmDeleteTeam(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-300 border border-white/15 rounded-md hover:text-white hover:border-white/30 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingTeamId)}
                onClick={() => void handleDeleteTeam()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-500 rounded-md transition-colors disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deletingTeamId === confirmDeleteTeam.id ? 'Deleting...' : 'Confirm Delete Squad'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
