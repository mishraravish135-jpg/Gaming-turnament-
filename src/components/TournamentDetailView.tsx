import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Lock,
  ScrollText,
  Share2,
  ShieldAlert,
  Shuffle,
  Swords,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  apiFetch,
  fileToCompressedBase64,
  formatDateTime,
  formatINR,
} from '../lib/api';
import { computeEffectiveRoomStatus } from '../lib/roomSecurity';
import type {
  BracketMatch,
  LeaderboardEntry,
  MatchPairing,
  PaymentSettings,
  PublicMatch,
  Registration,
  RuleAcknowledgementRecord,
  Team,
  Tournament,
} from '../types';
import { Countdown } from './Countdown';
import { CertificateModal } from './CertificateModal';
import { SquadRegistrationModal } from './SquadRegistrationModal';
import { TournamentBracket } from './TournamentBracket';
import { TournamentRulesRenderer } from './TournamentRulesRenderer';
import { VerificationCountdown } from './VerificationCountdown';

interface TournamentDetailViewProps {
  tournamentId: string;
  initialSlot?: number | null;
  initialTab?: 'matches' | 'pairings' | 'leaderboard' | 'slots' | 'rules';
  onBack: () => void;
  onRefreshGlobal: () => void;
}

interface DetailResponse {
  tournament: Tournament;
  registrations: Registration[];
  matches: PublicMatch[];
  leaderboard: {
    entries: LeaderboardEntry[];
    mvp: { ign: string; teamName: string; kills: number; points: number; userId: string } | null;
    topThree: LeaderboardEntry[];
  };
  myRegistration: Registration | null;
  matchPairings?: MatchPairing[];
  bracketMatches?: BracketMatch[];
  myRuleAcknowledgement?: RuleAcknowledgementRecord | null;
  paymentSettings?: PaymentSettings;
}

export function TournamentDetailView({
  tournamentId,
  initialSlot = null,
  initialTab = 'matches',
  onBack,
  onRefreshGlobal,
}: TournamentDetailViewProps) {
  const { user, authModalOpen, openAuthModal, refreshUser } = useAuth();
  const [data, setData] = useState<DetailResponse | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'matches' | 'pairings' | 'leaderboard' | 'slots' | 'rules'>(initialTab);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  const copyCredField = async (text: string, field: 'id' | 'pass') => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      if (field === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 2000);
      } else {
        setCopiedPass(true);
        setTimeout(() => setCopiedPass(false), 2000);
      }
    } catch {
      // ignore
    }
  };

  // Share copy
  const [linkCopied, setLinkCopied] = useState(false);

  // Registration popup (Solo / Duo / Squad)
  const [squadModalOpen, setSquadModalOpen] = useState(false);
  const [preferredSlot, setPreferredSlot] = useState<number | ''>(initialSlot || '');
  const [pendingRegSlot, setPendingRegSlot] = useState<number | null | undefined>(undefined);
  const [pairingNotice, setPairingNotice] = useState<string | null>(null);
  const [withdrawNotice, setWithdrawNotice] = useState<string | null>(null);

  // Match & direct tournament room reveal & result submission
  const [revealedRooms, setRevealedRooms] = useState<
    Record<string, { roomId: string; roomPassword: string; slotNumber: number | null }>
  >({});
  const [roomErrors, setRoomErrors] = useState<Record<string, string>>({});
  const [revealedTourRoom, setRevealedTourRoom] = useState<{
    roomId: string;
    roomPassword: string;
    slotNumber: number | null;
  } | null>(null);
  const [tourRoomError, setTourRoomError] = useState<string | null>(null);
  const [submitMatchId, setSubmitMatchId] = useState<string | null>(null);
  const [placement, setPlacement] = useState('1');
  const [kills, setKills] = useState('5');
  const [screenshotData, setScreenshotData] = useState<string | null>(null);
  const [submitMsg, setSubmitMsg] = useState<string | null>(null);

  // Dispute / fair-play form
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeMatchId, setDisputeMatchId] = useState('');
  const [disputeType, setDisputeType] = useState<'Score Dispute' | 'Fair Play / Cheat Report' | 'Room Issue'>('Score Dispute');
  const [disputeTargetIgn, setDisputeTargetIgn] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeStatusMsg, setDisputeStatusMsg] = useState<string | null>(null);

  // Expanded leaderboard row
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [showPrizeModal, setShowPrizeModal] = useState(false);
  const [certData, setCertData] = useState<{
    winnerName: string;
    captainIgn: string;
    rankLabel: string;
    totalPoints: number;
    totalKills: number;
    prizeAmount: number;
  } | null>(null);
  const [ackSubmitting, setAckSubmitting] = useState(false);
  const [ackFeedback, setAckFeedback] = useState<string | null>(null);
  const rulesSectionRef = React.useRef<HTMLDivElement | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DetailResponse>(`/api/tournaments/${tournamentId}`);
      setData(res);
      if (res.matches.length > 0) {
        setDisputeMatchId((prev) => prev || res.matches[0].id);
      }
      if (user) {
        const teamsRes = await apiFetch<{ teams: Team[] }>('/api/teams').catch(() => ({
          teams: [],
        }));
        setTeams(teamsRes.teams || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tournament');
    } finally {
      setLoading(false);
    }
  }, [tournamentId, user]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setRevealedTourRoom(null);
    setTourRoomError(null);
    void loadDetail();
  }, [loadDetail, tournamentId]);

  useEffect(() => {
    if (initialSlot && data && !data.myRegistration && data.tournament.status === 'Upcoming') {
      setPreferredSlot(initialSlot);
      if (user) {
        setSquadModalOpen(true);
      }
    }
  }, [initialSlot, data, user]);

  useEffect(() => {
    if (!authModalOpen && !user && pendingRegSlot !== undefined) {
      setPendingRegSlot(undefined);
    }
  }, [authModalOpen, user, pendingRegSlot]);

  useEffect(() => {
    if (!user || !data || pendingRegSlot === undefined) return;
    const slotToOpen = pendingRegSlot;
    setPendingRegSlot(undefined);
    if (data.myRegistration || data.tournament.status !== 'Upcoming') return;
    if (slotToOpen !== null) {
      setPreferredSlot(slotToOpen);
    }
    setSquadModalOpen(true);
  }, [user, data, pendingRegSlot]);

  useEffect(() => {
    if (!data) return;
    const { tournament, matches, myRegistration } = data;
    if (matches.length > 0 && !selectedMatchId) {
      const activeMatchCandidate =
        matches.find(
          (m) =>
            m.status === 'Room Details Published' ||
            m.status === 'Room Open' ||
            m.status === 'Live' ||
            m.status === 'In Progress'
        ) ||
        matches.find((m) => m.status === 'Scheduled' || m.status === 'Upcoming') ||
        matches[0];
      if (activeMatchCandidate) {
        setSelectedMatchId(activeMatchCandidate.id);
      }
    }

    if (!user || myRegistration?.status !== 'Confirmed') return;
    const isApprovedBooking =
      myRegistration.teamApproved !== false &&
      myRegistration.playerVerificationStatus !== 'PENDING' &&
      myRegistration.playerVerificationStatus !== 'REJECTED' &&
      (tournament.entryType === 'Free'
        ? myRegistration.paymentStatus === 'Free' || myRegistration.paymentStatus === 'Verified'
        : myRegistration.paymentStatus === 'Verified');
    if (!isApprovedBooking) return;

    const tourCredsSet = Boolean(tournament.hasCredentialsSet);
    const effectiveTourRoomStatus = computeEffectiveRoomStatus(
      tournament.roomStatus,
      tournament.roomPublishAt,
      tourCredsSet
    );
    if (effectiveTourRoomStatus === 'Published' && !revealedTourRoom) {
      void handleRevealTournamentRoom(tournament.id);
    }

    const publishedMatch = matches.find(
      (m) =>
        m.status === 'Room Details Published' ||
        m.status === 'Room Open' ||
        m.status === 'Live' ||
        m.status === 'In Progress'
    );
    if (publishedMatch && !revealedRooms[publishedMatch.id]) {
      void handleRevealRoom(publishedMatch.id);
    }
  }, [user, data, selectedMatchId, revealedRooms, revealedTourRoom]);

  const openRegPanel = (slotNum?: number) => {
    if (!user) {
      setPendingRegSlot(slotNum ?? null);
      openAuthModal('login');
      return;
    }
    if (!data) return;
    setPreferredSlot(slotNum ?? '');
    setSquadModalOpen(true);
  };

  const handleTriggerBlindDraw = async () => {
    if (!data) return;
    setPairingNotice(null);
    try {
      const res = await apiFetch<{ digest: string | null }>(
        `/api/tournaments/${data.tournament.id}/auto-pairings`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setPairingNotice(
        `New cryptographic blind draw executed (${res.digest || 'auto-rng'}).`
      );
      await loadDetail();
      onRefreshGlobal();
    } catch (err) {
      setPairingNotice(err instanceof Error ? err.message : 'Could not run blind draw.');
    }
  };

  const handleWithdraw = async () => {
    if (!data?.myRegistration) return;
    setWithdrawNotice(null);
    try {
      const res = await apiFetch<{ message?: string }>(`/api/registrations/${data.myRegistration.id}/cancel`, {
        method: 'POST',
      });
      setWithdrawNotice(
        res.message || 'Registration cancelled and waitlist updated.'
      );
      await Promise.all([loadDetail(), refreshUser()]);
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel registration.');
    }
  };

  const handleRevealRoom = async (matchId: string) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setRoomErrors((prev) => ({ ...prev, [matchId]: '' }));
    try {
      const creds = await apiFetch<{
        roomId: string;
        roomPassword: string;
        slotNumber: number | null;
      }>(`/api/matches/${matchId}/credentials`);
      setRevealedRooms((prev) => ({ ...prev, [matchId]: creds }));
    } catch (err) {
      setRoomErrors((prev) => ({
        ...prev,
        [matchId]: err instanceof Error ? err.message : 'Credentials locked',
      }));
    }
  };

  const handleRevealTournamentRoom = async (tId: string) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setTourRoomError(null);
    try {
      const creds = await apiFetch<{
        roomId: string;
        roomPassword: string;
        slotNumber: number | null;
      }>(`/api/tournaments/${tId}/credentials`);
      setRevealedTourRoom(creds);
    } catch (err) {
      setTourRoomError(err instanceof Error ? err.message : 'Credentials locked');
    }
  };

  const handleScreenshotPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const b64 = await fileToCompressedBase64(file);
    setScreenshotData(b64);
  };

  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitMatchId) return;
    setSubmitMsg(null);
    try {
      await apiFetch(`/api/matches/${submitMatchId}/results`, {
        method: 'POST',
        body: JSON.stringify({
          placement: Number(placement),
          kills: Number(kills),
          screenshotData,
        }),
      });
      setSubmitMsg('Result & screenshot submitted to Admin verification queue.');
      setSubmitMatchId(null);
      setScreenshotData(null);
      await loadDetail();
    } catch (err) {
      setSubmitMsg(err instanceof Error ? err.message : 'Submission failed.');
    }
  };

  const handleDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setDisputeStatusMsg(null);
    try {
      await apiFetch('/api/disputes', {
        method: 'POST',
        body: JSON.stringify({
          tournamentId: data.tournament.id,
          matchId: disputeMatchId,
          type: disputeType,
          reportedPlayerIgn: disputeTargetIgn,
          reason: disputeReason,
        }),
      });
      setDisputeStatusMsg('Dispute / Fair-Play report logged for Admin review.');
      setDisputeReason('');
      setDisputeTargetIgn('');
    } catch (err) {
      setDisputeStatusMsg(err instanceof Error ? err.message : 'Could not submit report.');
    }
  };

  const copyShareUrl = async () => {
    const url = `${window.location.origin}/?t=${tournamentId}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const openRulesSection = () => {
    setActiveTab('rules');
    window.requestAnimationFrame(() => {
      rulesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleAcknowledgeRules = async () => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    if (!data) return;
    setAckSubmitting(true);
    setAckFeedback(null);
    try {
      const res = await apiFetch<{ acknowledgement: RuleAcknowledgementRecord }>(
        `/api/tournaments/${data.tournament.id}/rules/acknowledge`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setData((prev) => (prev ? { ...prev, myRuleAcknowledgement: res.acknowledgement } : prev));
      setAckFeedback(`Agreed to Rules v${res.acknowledgement.version}.`);
    } catch (err) {
      setAckFeedback(err instanceof Error ? err.message : 'Could not confirm rules.');
    } finally {
      setAckSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="h-56 rounded-xl bg-[#0D1017] border border-white/[0.08] animate-pulse" />
        <div className="h-72 rounded-xl bg-[#0D1017] border border-white/[0.08] animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-8 sm:py-12">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Tournaments</span>
        </button>
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 sm:p-6 text-sm text-red-200">
          {error || 'Tournament not found.'}
        </div>
      </div>
    );
  }

  const { tournament, registrations, matches, leaderboard, myRegistration } = data;
  const confirmedRegs = registrations.filter((r) => r.status === 'Confirmed');
  const heldRegs = registrations.filter(
    (r) => r.status !== 'Cancelled' && r.status !== 'Waitlisted' && r.slotNumber !== null
  );
  const waitlistRegs = registrations.filter((r) => r.status === 'Waitlisted');
  const isFull = heldRegs.length >= tournament.maxSlots;
  const isBeforeRegOpen = tournament.registrationOpenAt
    ? Date.now() < new Date(tournament.registrationOpenAt).getTime()
    : false;
  const isAfterRegClose = Date.now() > new Date(tournament.registrationDeadline).getTime();
  const isRegClosed =
    tournament.status !== 'Upcoming' ||
    Boolean(tournament.registrationClosed) ||
    isBeforeRegOpen ||
    isAfterRegClose;

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>All Tournaments</span>
        </button>
      </div>

      {/* COMPACT TOURNAMENT DETAILS BANNER WITH INTEGRATED ROOM CREDENTIALS */}
      {(() => {
        const activeMatch = matches.find((m) => m.id === selectedMatchId) || (
          matches.find(
            (m) =>
              m.status === 'Room Details Published' ||
              m.status === 'Room Open' ||
              m.status === 'Live' ||
              m.status === 'In Progress'
          ) ||
          matches.find((m) => m.status === 'Scheduled' || m.status === 'Upcoming') ||
          matches[0] ||
          null
        );

        const activeCreds =
          revealedTourRoom || (activeMatch ? revealedRooms[activeMatch.id] : undefined);
        const activeRoomError =
          tourRoomError || (activeMatch ? roomErrors[activeMatch.id] : undefined);

        const isApprovedBooking =
          myRegistration?.status === 'Confirmed' &&
          myRegistration.teamApproved !== false &&
          myRegistration.playerVerificationStatus !== 'PENDING' &&
          myRegistration.playerVerificationStatus !== 'REJECTED' &&
          (tournament.entryType === 'Free'
            ? myRegistration.paymentStatus === 'Free' || myRegistration.paymentStatus === 'Verified'
            : myRegistration.paymentStatus === 'Verified');

        const tourCredsSet = Boolean(tournament.hasCredentialsSet);
        const effectiveTourStatus = computeEffectiveRoomStatus(
          tournament.roomStatus,
          tournament.roomPublishAt,
          tourCredsSet
        );
        const isTourRoomPublished = tourCredsSet && effectiveTourStatus === 'Published';

        const isMatchRoomPublished = Boolean(
          activeMatch &&
            (activeMatch.status === 'Room Details Published' ||
              activeMatch.status === 'Room Open' ||
              activeMatch.status === 'Live' ||
              activeMatch.status === 'In Progress')
        );
        const isRoomPublished = isTourRoomPublished || isMatchRoomPublished;

        const unlockTimeIso =
          (tourCredsSet ? tournament.roomPublishAt : null) ||
          activeMatch?.roomPublishAt ||
          tournament.roomPublishAt;
        const isBeforeUnlockTime =
          effectiveTourStatus === 'Scheduled' ||
          (!isRoomPublished && unlockTimeIso
            ? Date.now() < new Date(unlockTimeIso).getTime()
            : false);

        return (
          <section className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0A0D14] p-4 sm:p-5 shadow-2xl">
            {/* Subtle background cover */}
            <div className="absolute inset-0 h-full w-full pointer-events-none">
              <img
                src={tournament.bannerUrl}
                alt={tournament.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover opacity-15"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#06070B] via-[#06070B]/95 to-[#06070B]/85" />
            </div>

            <div className="relative space-y-4">
              {/* Header Row: Status, Map, Mode & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                      tournament.status === 'Live'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/35'
                        : tournament.status === 'Upcoming'
                        ? 'bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/35'
                        : tournament.status === 'Cancelled'
                        ? 'bg-red-500/15 text-red-400 border border-red-500/35'
                        : 'bg-white/10 text-slate-300 border border-white/10'
                    }`}
                  >
                    {tournament.status}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-semibold text-slate-300">{tournament.mode}</span>
                  {tournament.gameMode && (
                    <>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-400">{tournament.gameMode}</span>
                    </>
                  )}
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">Map: {tournament.map}</span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono text-slate-300">{formatDateTime(tournament.startTime)}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPrizeModal(true)}
                    className="px-2.5 py-1 text-xs font-bold text-[#00D4FF] border border-[#00D4FF]/35 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 rounded transition-colors inline-flex items-center gap-1.5"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>Price List</span>
                  </button>
                  <button
                    type="button"
                    onClick={openRulesSection}
                    className="px-2.5 py-1 text-xs font-bold text-slate-300 border border-white/15 bg-white/5 hover:bg-white/10 rounded transition-colors inline-flex items-center gap-1.5"
                  >
                    <ScrollText className="h-3.5 w-3.5 text-[#00D4FF]" />
                    <span>Rules</span>
                  </button>
                  <button
                    type="button"
                    onClick={copyShareUrl}
                    className="px-2.5 py-1 text-xs font-semibold text-slate-300 border border-white/15 bg-white/5 hover:bg-white/10 rounded transition-colors inline-flex items-center gap-1.5"
                    title="Share Tournament"
                  >
                    {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                    <span className="hidden sm:inline">{linkCopied ? 'Copied' : 'Share'}</span>
                  </button>
                </div>
              </div>

              {/* Tournament Title & Brief Description */}
              <div>
                <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight break-words">
                  {tournament.title}
                </h1>
                {tournament.description && (
                  <p className="text-xs sm:text-sm text-slate-400 line-clamp-2 max-w-3xl mt-1 leading-relaxed">
                    {tournament.description}
                  </p>
                )}
              </div>

              {/* Compact Key Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
                <div className="rounded-lg border border-white/[0.08] bg-[#06070B]/80 px-3 py-2">
                  <p className="text-[11px] text-slate-400">Prize Pool</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-emerald-400 tabular-nums">
                    {formatINR(tournament.prizePool)}
                  </p>
                </div>

                <div className="rounded-lg border border-white/[0.08] bg-[#06070B]/80 px-3 py-2">
                  <p className="text-[11px] text-slate-400">Entry Fee</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-[#00D4FF] tabular-nums">
                    {tournament.entryType === 'Free' ? 'Free' : formatINR(tournament.entryFee)}
                  </p>
                </div>

                {Boolean(tournament.rewardPerKill && tournament.rewardPerKill > 0) && (
                  <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2">
                    <p className="text-[11px] text-amber-300">Per Kill</p>
                    <p className="font-mono text-base sm:text-lg font-bold text-amber-400 tabular-nums">
                      {formatINR(tournament.rewardPerKill || 0)}
                    </p>
                  </div>
                )}

                <div className="rounded-lg border border-white/[0.08] bg-[#06070B]/80 px-3 py-2">
                  <p className="text-[11px] text-slate-400">Confirmed Slots</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
                    {confirmedRegs.length} / {tournament.maxSlots}
                  </p>
                </div>

                <div className="col-span-2 sm:col-span-1 rounded-lg border border-white/[0.08] bg-[#06070B]/80 px-3 py-2 flex flex-col justify-center">
                  <p className="text-[11px] text-slate-400">Your Registration</p>
                  {myRegistration ? (
                    <div className="flex items-center justify-between gap-1 mt-0.5">
                      <span
                        className={`text-xs font-bold truncate ${
                          myRegistration.status === 'Confirmed' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {myRegistration.status}
                        {myRegistration.slotNumber ? ` (#${myRegistration.slotNumber})` : ''}
                      </span>
                      {tournament.status === 'Upcoming' && (
                        <button
                          type="button"
                          onClick={handleWithdraw}
                          className="text-[10px] text-red-400 hover:text-red-300 underline shrink-0"
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  ) : isRegClosed ? (
                    <span className="text-xs font-semibold text-slate-400 mt-0.5">Closed</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openRegPanel()}
                      className="mt-0.5 w-full py-1 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded transition-colors"
                    >
                      Register Now
                    </button>
                  )}
                </div>
              </div>

              {/* INTEGRATED MATCH ROOM CREDENTIALS COMPACT SECTION */}
              <div className="rounded-lg border border-[#00D4FF]/30 bg-[#06070B]/95 p-3 sm:p-4 space-y-3">
                {/* Header with Match Selector and Credential Unlock Status */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <KeyRound className="h-4 w-4 text-[#00D4FF] shrink-0" />
                    <span className="font-display text-sm font-bold tracking-wide text-white uppercase truncate">
                      Match Room Credentials
                    </span>
                    {activeMatch && (
                      <span className="text-xs text-slate-400 truncate hidden sm:inline">
                        ({activeMatch.title || `Match #${activeMatch.matchNumber}`})
                      </span>
                    )}
                  </div>

                  {/* Multiple Match Tabs if tournament has >1 matches */}
                  {matches.length > 1 && (
                    <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                      {matches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedMatchId(m.id)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                            activeMatch?.id === m.id
                              ? 'bg-[#00D4FF] text-[#06070B]'
                              : 'bg-white/5 text-slate-400 hover:text-white'
                          }`}
                        >
                          Match #{m.matchNumber}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Unlock Status Badge */}
                  <div>
                    {activeCreds ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-xs font-bold">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                        <span>Room Credentials Unlocked</span>
                      </span>
                    ) : !user ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-800 border border-white/10 text-slate-300 text-xs font-medium">
                        <Lock className="h-3 w-3 text-slate-400 shrink-0" />
                        <span>Sign In Required</span>
                      </span>
                    ) : !myRegistration ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-medium">
                        <Lock className="h-3 w-3 text-amber-400 shrink-0" />
                        <span>Confirmed Slot Required</span>
                      </span>
                    ) : !isApprovedBooking ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-medium">
                        <Lock className="h-3 w-3 text-amber-400 shrink-0" />
                        <span>Verification / Payment Pending</span>
                      </span>
                    ) : isBeforeUnlockTime ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#00D4FF]/10 border border-[#00D4FF]/30 text-[#00D4FF] text-xs font-medium">
                        <Lock className="h-3 w-3 text-[#00D4FF] shrink-0" />
                        <span>Unlocks at {new Date(unlockTimeIso!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </span>
                    ) : !isRoomPublished ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#00D4FF]/10 border border-[#00D4FF]/30 text-[#00D4FF] text-xs font-medium">
                        <Lock className="h-3 w-3 text-[#00D4FF] shrink-0" />
                        <span>Releasing 10–15 Mins Before Start</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                        <span>Ready to Reveal</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Body: Revealed Credentials OR Locked Guidance State */}
                {activeCreds ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {/* Room ID Box */}
                      <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090C13] p-2.5">
                        <div className="min-w-0 mr-2">
                          <p className="text-[11px] text-slate-400">Custom Room ID</p>
                          <p className="font-mono text-sm sm:text-base font-bold text-white tracking-wider truncate">
                            {activeCreds.roomId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyCredField(activeCreds.roomId, 'id')}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all flex items-center gap-1 shrink-0 ${
                            copiedId
                              ? 'bg-emerald-500 text-[#06070B]'
                              : 'bg-[#00D4FF]/15 text-[#00D4FF] hover:bg-[#00D4FF] hover:text-[#06070B] border border-[#00D4FF]/30'
                          }`}
                        >
                          {copiedId ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                        </button>
                      </div>

                      {/* Room Password Box */}
                      <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090C13] p-2.5">
                        <div className="min-w-0 mr-2">
                          <p className="text-[11px] text-slate-400">Room Password</p>
                          <p className="font-mono text-sm sm:text-base font-bold text-[#00D4FF] tracking-wider truncate">
                            {activeCreds.roomPassword}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyCredField(activeCreds.roomPassword, 'pass')}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all flex items-center gap-1 shrink-0 ${
                            copiedPass
                              ? 'bg-emerald-500 text-[#06070B]'
                              : 'bg-[#00D4FF]/15 text-[#00D4FF] hover:bg-[#00D4FF] hover:text-[#06070B] border border-[#00D4FF]/30'
                          }`}
                        >
                          {copiedPass ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedPass ? 'Copied' : 'Copy Pass'}</span>
                        </button>
                      </div>

                      {/* Assigned Slot Box */}
                      <div className="flex items-center justify-between rounded-lg border border-emerald-500/25 bg-[#090C13] p-2.5">
                        <div>
                          <p className="text-[11px] text-slate-400">Assigned Lobby Slot</p>
                          <p className="font-mono text-sm sm:text-base font-bold text-emerald-400">
                            {activeCreds.slotNumber ? `Slot #${activeCreds.slotNumber}` : 'Admin Observer'}
                          </p>
                        </div>
                        <span className="text-[10px] uppercase font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                          Confirmed
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-400 leading-normal">
                      <span className="text-[#00D4FF] font-semibold">Match Entry: </span>
                      Open Free Fire &gt; Custom Room &gt; Enter Room ID &amp; Password &gt; Sit in{' '}
                      <strong className="text-white">Slot #{activeCreds.slotNumber || myRegistration?.slotNumber}</strong> strictly.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#090C13] rounded-lg border border-white/[0.06] p-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-medium text-slate-300">
                        {!user
                          ? 'Please sign in with your registered Free Fire account to view Room Details.'
                          : !myRegistration
                          ? 'Room ID & Password are strictly reserved for players with a confirmed slot in this tournament.'
                          : !isApprovedBooking
                          ? `Your registration is ${myRegistration.status} (${myRegistration.paymentStatus}). Room details unlock after Admin verification.`
                          : isBeforeUnlockTime
                          ? `Room credentials unlock at ${new Date(unlockTimeIso!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                          : !isRoomPublished
                          ? 'Admin has not released room credentials yet. Room ID & Password will be published 10–15 minutes before match start.'
                          : 'Admin has published room details. Click below to view your Room ID & Password.'}
                      </p>
                      {activeRoomError && <p className="text-amber-400 font-semibold">{activeRoomError}</p>}
                    </div>

                    <div className="shrink-0">
                      {!user ? (
                        <button
                          type="button"
                          onClick={() => openAuthModal('login')}
                          className="px-3 py-1.5 rounded text-xs font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] transition-colors"
                        >
                          Sign In to View
                        </button>
                      ) : !myRegistration && !isRegClosed ? (
                        <button
                          type="button"
                          onClick={() => openRegPanel()}
                          className="px-3 py-1.5 rounded text-xs font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] transition-colors"
                        >
                          Book Slot
                        </button>
                      ) : isApprovedBooking && isRoomPublished && !isBeforeUnlockTime ? (
                        <button
                          type="button"
                          onClick={() =>
                            isTourRoomPublished
                              ? void handleRevealTournamentRoom(tournament.id)
                              : activeMatch && void handleRevealRoom(activeMatch.id)
                          }
                          className="px-3.5 py-1.5 min-h-[40px] rounded text-xs font-bold bg-[#00D4FF] text-[#06070B] hover:bg-[#38BDF8] transition-colors inline-flex items-center gap-1.5"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>View Room ID &amp; Password</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {withdrawNotice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {withdrawNotice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="w-full lg:w-auto max-w-full overflow-x-auto flex items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08]">
          {[
            { id: 'matches', label: `Live Match Hub (${matches.length})` },
            { id: 'pairings', label: `Fight Schedule (${data.matchPairings?.length || 0})` },
            { id: 'leaderboard', label: 'Leaderboard & MVP' },
            { id: 'slots', label: `Slots (${confirmedRegs.length}/${tournament.maxSlots})` },
            { id: 'rules', label: 'RULES & Scoring' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id ? 'bg-[#00D4FF] text-[#06070B]' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (!user) {
              openAuthModal('login');
              return;
            }
            setDisputeOpen((prev) => !prev);
          }}
          className="w-auto self-start lg:self-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-300 border border-amber-500/30 rounded-md hover:bg-amber-500/10 shrink-0"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>Dispute / Report Fair-Play</span>
        </button>
      </div>

      {/* Dispute / Fair Play Panel */}
      {disputeOpen && (
        <section className="rounded-xl border border-amber-500/30 bg-[#0D1017] p-4 sm:p-6">
          <h3 className="font-display text-xl font-bold text-white">
            Raise Match Dispute or Report Player
          </h3>
          <form onSubmit={handleDisputeSubmit} className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={disputeType}
              onChange={(e) => setDisputeType(e.target.value as typeof disputeType)}
              className="rounded-md border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
            >
              <option value="Score Dispute">Score Dispute</option>
              <option value="Fair Play / Cheat Report">Fair Play / Cheat Report</option>
              <option value="Room Issue">Room Issue</option>
            </select>
            <select
              value={disputeMatchId}
              onChange={(e) => setDisputeMatchId(e.target.value)}
              className="rounded-md border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={disputeTargetIgn}
              onChange={(e) => setDisputeTargetIgn(e.target.value)}
              placeholder="Reported Player IGN (optional)"
              className="rounded-md border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
            />
            <textarea
              required
              rows={2}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe exact timestamp, kill discrepancy, or fair-play violation..."
              className="md:col-span-3 rounded-md border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
            />
            <div className="md:col-span-3 flex items-center justify-between">
              <span className="text-xs text-emerald-400">{disputeStatusMsg}</span>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-amber-400 hover:bg-amber-300 rounded-md"
              >
                Submit to Admin Review
              </button>
            </div>
          </form>
        </section>
      )}

      {/* TAB 1: LIVE MATCH HUB */}
      {activeTab === 'matches' && (
        <div className="space-y-4">
          {submitMsg && (
            <div className="rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 p-3.5 text-xs text-[#00D4FF]">
              {submitMsg}
            </div>
          )}

          {matches.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-10 text-center text-sm text-slate-400">
              Admin has not scheduled matches yet.
            </div>
          ) : (
            matches.map((m) => {
              const creds = revealedRooms[m.id];
              const roomErr = roomErrors[m.id];
              const isMatchActive =
                m.status === 'Room Details Published' ||
                m.status === 'Room Open' ||
                m.status === 'Live' ||
                m.status === 'In Progress';
              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            isMatchActive
                              ? 'text-emerald-400'
                              : m.status === 'Cancelled'
                              ? 'text-red-400'
                              : m.status === 'Completed'
                              ? 'text-slate-400'
                              : 'text-[#00D4FF]'
                          }`}
                        >
                          {m.status}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400">{m.map}</span>
                        {m.matchType && (
                          <>
                            <span className="text-slate-600">·</span>
                            <span className="text-slate-400">{m.matchType}</span>
                          </>
                        )}
                        <span className="text-slate-600">·</span>
                        <span className="font-mono text-slate-300">{formatDateTime(m.scheduledAt)}</span>
                      </div>
                      <h3 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white break-words">
                        Match #{m.matchNumber}: {m.title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <Countdown targetIso={m.scheduledAt} label="T-" />
                      {creds ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded-md">
                          <Check className="h-3.5 w-3.5" />
                          <span>Credentials in Banner Above</span>
                        </span>
                      ) : null}

                      {myRegistration?.status === 'Confirmed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSubmitMatchId(submitMatchId === m.id ? null : m.id);
                            setSubmitMsg(null);
                          }}
                          className="w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Submit Result Screenshot</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {m.matchCategory === 'HEAD_TO_HEAD' && m.sideA && m.sideB && (
                    <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-[#00D4FF] font-bold uppercase">
                          Head-to-Head · {String(m.h2hFormat || '1v1').toUpperCase()}
                        </span>
                        {m.winnerDeclared && m.winningSide ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                            🏆 Winner:{' '}
                            {m.winningSide === 'A'
                              ? m.sideA.teamName
                              : m.sideB.teamName}
                          </span>
                        ) : (
                          <span className="text-slate-400">Matchup Ready</span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {([
                          { key: 'A' as const, data: m.sideA },
                          { key: 'B' as const, data: m.sideB },
                        ]).map((sideItem) => {
                          const isSideWinner = m.winnerDeclared && m.winningSide === sideItem.key;
                          return (
                            <div
                              key={sideItem.key}
                              className={`rounded-md border p-3 ${
                                isSideWinner
                                  ? 'border-emerald-500/50 bg-emerald-500/10'
                                  : 'border-white/[0.08] bg-[#0D1017]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] text-slate-400 uppercase">
                                  Side {sideItem.key}
                                </span>
                                {isSideWinner && (
                                  <span className="text-[10px] font-mono font-bold text-emerald-300">
                                    WINNER
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 font-bold text-white truncate">
                                {sideItem.data.teamName}
                              </p>
                              <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-400">
                                {(sideItem.data.players || []).map((pl, pIdx) => (
                                  <p key={`${sideItem.key}_${pIdx}`} className="truncate font-mono">
                                    • {pl.ign} {pl.ffUid ? `(UID ${pl.ffUid})` : ''}
                                  </p>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {m.announcement && (
                    <div className="rounded-lg border border-white/[0.06] bg-[#06070B] px-4 py-3 text-xs text-slate-300">
                      <span className="font-semibold text-[#A855F7] mr-2">Match Announcement:</span>
                      {m.announcement}
                    </div>
                  )}

                  {roomErr && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                      <Lock className="h-4 w-4 shrink-0" />
                      <span>{roomErr}</span>
                    </div>
                  )}

                  {submitMatchId === m.id && (
                    <form
                      onSubmit={handleSubmitResult}
                      className="rounded-lg border border-[#00D4FF]/30 bg-[#06070B] p-4 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end"
                    >
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Final Placement (#1–50)</label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          required
                          value={placement}
                          onChange={(e) => setPlacement(e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-sm font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Total Squad/Solo Kills</label>
                        <input
                          type="number"
                          min={0}
                          max={48}
                          required
                          value={kills}
                          onChange={(e) => setKills(e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-sm font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Scoreboard Screenshot</label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleScreenshotPick}
                          className="w-full text-xs text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-[#171C28] file:text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="py-2 px-4 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded"
                      >
                        Upload for Verification
                      </button>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 1B: FIGHT SCHEDULE & KNOCKOUT BRACKET (BLIND MATCHMAKING) */}
      {activeTab === 'pairings' && (() => {
        const pairings = data.matchPairings || [];
        const rounds = Array.from(new Set(pairings.map((p) => p.roundName)));
        const canReshuffle =
          confirmedRegs.length >= 2 &&
          (user?.role === 'admin' || myRegistration?.status === 'Confirmed') &&
          !pairings.some((p) => p.status === 'Completed');

        return (
          <div className="space-y-6">
            <TournamentBracket
              bracketMatches={data.bracketMatches || []}
              championTeam={tournament.championTeam}
            />

            <div className="rounded-xl border border-[#A855F7]/30 bg-[#0D1017] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <Shuffle className="h-5 w-5 text-[#A855F7] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-bold text-white">
                    Automated Blind Matchmaking & Knockout Bracket
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Every team-vs-team fight is paired automatically by the server using cryptographic randomness (<span className="font-mono text-[#00D4FF]">crypto.randomInt</span>). Neither Admin nor players can hand-pick or swap opponents.
                  </p>
                </div>
              </div>
              {canReshuffle && (
                <button
                  type="button"
                  onClick={handleTriggerBlindDraw}
                  className="w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md transition-colors shrink-0"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Run Fresh Blind Draw</span>
                </button>
              )}
            </div>

            {pairingNotice && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
                {pairingNotice}
              </div>
            )}

            {pairings.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-8 sm:p-10 text-center text-sm text-slate-400">
                Blind matchmaking activates automatically as soon as at least 2 confirmed teams book slots.
              </div>
            ) : (
              <div className="space-y-6">
                {rounds.map((roundName) => {
                  const roundItems = pairings
                    .filter((p) => p.roundName === roundName)
                    .sort((a, b) => a.matchNumber - b.matchNumber);
                  return (
                    <div
                      key={roundName}
                      className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden"
                    >
                      <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Trophy className="h-4 w-4 text-[#00D4FF] shrink-0" />
                          <h4 className="font-display text-lg font-bold text-white truncate">{roundName}</h4>
                        </div>
                        <span className="text-xs font-mono text-slate-400 shrink-0">
                          {roundItems.length} {roundItems.length === 1 ? 'Fight' : 'Fights'}
                        </span>
                      </div>

                      <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                        {roundItems.map((p) => (
                          <div
                            key={p.id}
                            className="rounded-lg border border-white/[0.08] bg-[#06070B] p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono font-bold text-[#A855F7]">
                                Fight #{p.matchNumber}
                              </span>
                              <span className="font-mono text-slate-400">
                                {formatDateTime(p.scheduledTime)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 py-2 border-y border-white/[0.06]">
                              <div className="min-w-0 flex-1">
                                <p className="font-display text-lg font-bold text-white truncate">
                                  {p.teamAName}
                                </p>
                                <p className="text-[11px] font-mono text-slate-400">
                                  Slot #{p.teamASlot ?? '-'}
                                </p>
                              </div>
                              <div className="px-2.5 py-1 rounded bg-[#121622] border border-white/10 text-[11px] font-mono font-bold text-[#00D4FF] flex items-center gap-1 shrink-0">
                                <Swords className="h-3 w-3" />
                                <span>VS</span>
                              </div>
                              <div className="min-w-0 flex-1 text-right">
                                <p className="font-display text-lg font-bold text-white truncate">
                                  {p.teamBName}
                                </p>
                                <p className="text-[11px] font-mono text-slate-400">
                                  {p.teamBSlot ? `Slot #${p.teamBSlot}` : 'Auto Bye'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-mono text-slate-500">
                                Digest: {p.shuffleDigest}
                              </span>
                              <span
                                className={`font-semibold ${
                                  p.status === 'Completed' ? 'text-emerald-400' : 'text-[#00D4FF]'
                                }`}
                              >
                                {p.winnerTeamName ? `Winner: ${p.winnerTeamName}` : 'Scheduled'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 2: LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <div className="space-y-6">
          {tournament.declaredWinners && (
            <div className="rounded-xl border border-[#00D4FF]/35 bg-[#0D1017] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#00D4FF]">
                  Official Admin Declared Winners
                </p>
                <span className="text-xs font-mono text-slate-400">
                  {formatDateTime(tournament.declaredWinners.declaredAt)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                  <p className="text-[11px] text-[#00D4FF] font-semibold">1st Place</p>
                  <p className="mt-0.5 font-display text-lg font-bold text-white">
                    {tournament.declaredWinners.firstTeam}
                  </p>
                </div>
                {tournament.declaredWinners.secondTeam && (
                  <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                    <p className="text-[11px] text-slate-300 font-semibold">2nd Place</p>
                    <p className="mt-0.5 font-display text-lg font-bold text-white">
                      {tournament.declaredWinners.secondTeam}
                    </p>
                  </div>
                )}
                {tournament.declaredWinners.thirdTeam && (
                  <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                    <p className="text-[11px] text-amber-400 font-semibold">3rd Place</p>
                    <p className="mt-0.5 font-display text-lg font-bold text-white">
                      {tournament.declaredWinners.thirdTeam}
                    </p>
                  </div>
                )}
                {tournament.declaredWinners.mvpIgn && (
                  <div className="rounded-lg border border-[#A855F7]/30 bg-[#06070B] p-3">
                    <p className="text-[11px] text-[#A855F7] font-semibold">Tournament MVP</p>
                    <p className="mt-0.5 font-display text-lg font-bold text-white">
                      {tournament.declaredWinners.mvpIgn}
                    </p>
                  </div>
                )}
              </div>
              {Array.isArray(tournament.declaredWinners.placements) &&
                tournament.declaredWinners.placements.filter((p) => p.rank >= 4).length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    {tournament.declaredWinners.placements
                      .filter((p) => p.rank >= 4)
                      .sort((a, b) => a.rank - b.rank)
                      .map((p) => (
                        <div
                          key={`${p.rank}_${p.registrationId}`}
                          className="rounded-lg border border-white/[0.06] bg-[#06070B] px-3 py-2"
                        >
                          <p className="text-[10px] font-mono text-slate-400">
                            {p.rank}th Place {p.slotNumber ? `· Slot #${p.slotNumber}` : ''}
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-white truncate">
                            {p.teamName}
                          </p>
                          {p.captainUid && (
                            <p className="text-[10px] font-mono text-slate-500 truncate">
                              UID {p.captainUid}
                            </p>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              {tournament.declaredWinners.notes && (
                <p className="text-xs text-slate-400">{tournament.declaredWinners.notes}</p>
              )}
            </div>
          )}

          {tournament.leaderboardPublished === false ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-10 text-center text-sm text-slate-400">
              Official leaderboard has not been published by Admin yet.
            </div>
          ) : (
            <>
              {/* Top 3 & MVP Cards */}
              {leaderboard.topThree.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  {leaderboard.topThree.map((entry, idx) => {
                    const labels = ['1st Place', '2nd Place', '3rd Place'];
                    const prizes = [
                      tournament.prizeDistribution.first,
                      tournament.prizeDistribution.second,
                      tournament.prizeDistribution.third,
                    ];
                return (
                  <div
                    key={entry.registrationId}
                    className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 flex flex-col justify-between"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#00D4FF]">{labels[idx]}</p>
                      <h4 className="mt-1 font-display text-2xl font-bold text-white">
                        {entry.teamName}
                      </h4>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {entry.totalPoints} pts · {entry.totalKills} kills · {entry.wins} Booyah
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-emerald-400">
                        {formatINR(prizes[idx])}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCertData({
                            winnerName: entry.teamName,
                            captainIgn: entry.ign,
                            rankLabel: `${labels[idx]} Winner`,
                            totalPoints: entry.totalPoints,
                            totalKills: entry.totalKills,
                            prizeAmount: prizes[idx],
                          })
                        }
                        className="text-xs text-[#00D4FF] hover:underline"
                      >
                        Certificate
                      </button>
                    </div>
                  </div>
                );
              })}

              {(tournament.winnerPrize || tournament.prizeDistribution?.winnerPrize) ? (
                <div className="rounded-xl border border-[#00D4FF]/30 bg-[#0D1017] p-5 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#00D4FF]">WINNER PRIZE</p>
                    <h4 className="mt-1 font-display text-2xl font-bold text-white">
                      {leaderboard.mvp?.ign || leaderboard.topThree?.[0]?.ign || 'Declared Winner'}
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {leaderboard.mvp?.teamName || leaderboard.topThree?.[0]?.teamName || 'Tournament Winner'}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-emerald-400">
                      {formatINR(tournament.winnerPrize ?? tournament.prizeDistribution?.winnerPrize ?? 0)}
                    </span>
                    <Trophy className="h-4 w-4 text-[#00D4FF]" />
                  </div>
                </div>
              ) : leaderboard.mvp ? (
                <div className="rounded-xl border border-[#A855F7]/30 bg-[#0D1017] p-5 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#A855F7]">TOURNAMENT MVP</p>
                    <h4 className="mt-1 font-display text-2xl font-bold text-white">
                      {leaderboard.mvp.ign}
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {leaderboard.mvp.teamName} · {leaderboard.mvp.kills} Kills
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-[#A855F7]">
                      {formatINR(tournament.prizeDistribution.mvp)}
                    </span>
                    <Award className="h-4 w-4 text-[#A855F7]" />
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {Array.isArray(tournament.prizeDistribution.extra) &&
            tournament.prizeDistribution.extra.length > 0 && (
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 flex flex-wrap items-center gap-4 text-xs">
                <span className="font-semibold text-slate-400">Additional Rewards:</span>
                {tournament.prizeDistribution.extra.map((ex, idx) => (
                  <span key={idx} className="font-mono text-white">
                    {ex.label}:{' '}
                    <span className="text-emerald-400 font-bold">{formatINR(ex.amount)}</span>
                  </span>
                ))}
              </div>
            )}

          {/* Standings Table */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                {tournament.winningType === 'KILL_BASED'
                  ? `Kill-Based Standings · Kills Ranked First (${tournament.killPointValue} pt/kill)`
                  : `Verified Standings · ${tournament.killPointValue} pt/kill`}
              </span>
              <span>Tie-Breakers: {tournament.tieBreakers.join(' → ')}</span>
            </div>

            {leaderboard.entries.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                No verified match results yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                      <th className="py-3 px-4 font-medium">Rank</th>
                      <th className="py-3 px-4 font-medium">Team / Player</th>
                      <th className="py-3 px-4 font-medium text-right">Matches</th>
                      <th className="py-3 px-4 font-medium text-right">Booyahs</th>
                      <th className="py-3 px-4 font-medium text-right">Kills</th>
                      <th className="py-3 px-4 font-medium text-right">Kill Pts</th>
                      <th className="py-3 px-4 font-medium text-right">Pos Pts</th>
                      <th className="py-3 px-4 font-medium text-right">Total Pts</th>
                      <th className="py-3 px-4 font-medium text-right">Breakdown</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {leaderboard.entries.map((e, i) => {
                      const isExpanded = expandedRow === e.registrationId;
                      return (
                        <React.Fragment key={e.registrationId}>
                          <tr className="hover:bg-white/[0.02]">
                            <td className="py-3.5 px-4 font-mono font-bold text-white tabular-nums">
                              #{i + 1}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-white">{e.teamName}</p>
                              <p className="text-xs text-slate-400">
                                {e.ign} · Slot #{e.slotNumber ?? '-'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                              {e.matchesPlayed}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-right text-emerald-400 font-semibold tabular-nums">
                              {e.wins}
                            </td>
                            <td
                              className={`py-3.5 px-4 font-mono text-right tabular-nums ${
                                tournament.winningType === 'KILL_BASED'
                                  ? 'font-bold text-[#00D4FF]'
                                  : 'text-slate-200'
                              }`}
                            >
                              {e.totalKills}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                              {e.killPoints}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                              {e.positionPoints}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-right font-bold text-[#00D4FF] tabular-nums">
                              {e.totalPoints}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setExpandedRow(isExpanded ? null : e.registrationId)}
                                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                              >
                                <span>Matches</span>
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-[#080A0F]">
                              <td colSpan={9} className="px-6 py-4">
                                {e.matchBreakdown.length === 0 ? (
                                  <p className="text-xs text-slate-500">No match scores recorded.</p>
                                ) : (
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    {e.matchBreakdown.map((mb) => (
                                      <div
                                        key={mb.matchId}
                                        className="rounded border border-white/[0.06] bg-[#0D1017] p-3 text-xs flex items-center justify-between"
                                      >
                                        <div>
                                          <p className="font-semibold text-white">Game {mb.matchNumber}</p>
                                          <p className="text-slate-400">
                                            Rank #{mb.placement} · {mb.kills} Kills
                                          </p>
                                        </div>
                                        <span className="font-mono font-bold text-[#00D4FF]">
                                          {mb.totalPoints} pts
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: SLOTS & WAITLIST */}
      {activeTab === 'slots' && (
        <div className="space-y-6">
          {/* Interactive Visual Slot Booking Grid */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Interactive Slot Grid ({heldRegs.length}/{tournament.maxSlots} Held / Booked)
                </h3>
                <p className="text-xs text-slate-400">
                  Available slots: {Math.max(0, tournament.maxSlots - heldRegs.length)}. Click an available slot to reserve it during registration.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">
              {Array.from({ length: tournament.maxSlots }, (_, idx) => {
                const slotNum = idx + 1;
                const reg = heldRegs.find((r) => r.slotNumber === slotNum);
                const canBook = !reg && !isRegClosed && !myRegistration;
                const isConfirmedSlot = reg?.status === 'Confirmed';
                return (
                  <button
                    key={slotNum}
                    type="button"
                    disabled={!canBook}
                    onClick={() => openRegPanel(slotNum)}
                    className={`rounded-lg border p-3 text-center transition-colors min-w-0 ${
                      reg
                        ? isConfirmedSlot
                          ? 'border-[#A855F7]/35 bg-[#120F1D]'
                          : 'border-amber-500/35 bg-amber-500/5'
                        : canBook
                        ? 'border-white/15 bg-[#06070B] hover:border-[#00D4FF] cursor-pointer'
                        : 'border-white/[0.06] bg-[#06070B]/60 opacity-60'
                    }`}
                  >
                    <p className="text-[10px] font-mono text-slate-400">Slot #{slotNum}</p>
                    <p className="mt-1 font-display text-sm font-bold text-white truncate">
                      {reg ? reg.teamName : 'Available'}
                    </p>
                    {!reg && (
                      <p className="mt-0.5 text-[11px] text-[#00D4FF]">
                        {canBook ? 'Select Slot' : 'Open'}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
            <div className="lg:col-span-8 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10]">
                <h3 className="text-sm font-semibold text-white">
                  Confirmed Lobby Slots ({confirmedRegs.length}/{tournament.maxSlots})
                </h3>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {confirmedRegs.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">No teams confirmed yet.</div>
                ) : (
                  confirmedRegs
                    .sort((a, b) => (a.slotNumber || 999) - (b.slotNumber || 999))
                    .map((r) => (
                      <div key={r.id} className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3 sm:gap-4 min-w-0 flex-1">
                          <span className="font-mono text-sm font-bold text-[#00D4FF] shrink-0">
                            Slot #{r.slotNumber}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white break-words">{r.teamName}</p>
                            <p className="text-xs text-slate-400 break-words">
                              {(r.roster || []).map((p) => `${p.ign} (${p.ffUid})`).join(' · ')}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-mono text-slate-400 shrink-0">{r.paymentStatus}</span>
                      </div>
                    ))
                )}
              </div>
            </div>

          <div className="lg:col-span-4 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-[#090B10]">
              <h3 className="text-sm font-semibold text-white">
                Priority Waitlist ({waitlistRegs.length})
              </h3>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {waitlistRegs.length === 0 ? (
                <div className="p-5 sm:p-6 text-xs text-slate-400">
                  Waitlist is empty. Teams joining after slots fill are queued here automatically.
                </div>
              ) : (
                waitlistRegs.map((r, idx) => (
                  <div key={r.id} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{r.teamName}</p>
                      <p className="text-xs text-slate-400 truncate">{r.roster[0]?.ign}</p>
                    </div>
                    <span className="font-mono text-xs text-[#A855F7] shrink-0">Queue #{idx + 1}</span>
                  </div>
                ))
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* TAB 4: RULES & SCORING */}
      {activeTab === 'rules' && (
        <div ref={rulesSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          <div className="lg:col-span-7 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                  <ScrollText className="h-5 w-5 text-[#00D4FF]" />
                  <span>Tournament Rules</span>
                </h3>
                {tournament.rulesUpdatedAt && (
                  <p className="text-xs text-slate-400 font-mono mt-0.5 tabular-nums">
                    Rules v{tournament.rulesVersion || 1} · Updated {formatDateTime(tournament.rulesUpdatedAt)}
                  </p>
                )}
              </div>
              <span
                className={`font-mono text-xs font-bold ${
                  tournament.rulesPublished === false ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {tournament.rulesPublished === false ? 'Unpublished' : 'Official Rules'}
              </span>
            </div>

            {tournament.rulesPublished === false ? (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-5 text-sm text-amber-200">
                Tournament rules are currently unpublished or being updated by the Admin. Please check back shortly.
              </div>
            ) : (
              <>
                <TournamentRulesRenderer
                  ruleBlocks={tournament.ruleBlocks}
                  rulesRichText={tournament.rulesRichText}
                  fallbackRules={tournament.rules}
                />

                {(tournament.rulesRequireAck || (tournament.rulesVersion || 1) > 1) && (
                  <div className="rounded-lg border border-[#00D4FF]/30 bg-[#06070B] p-4 flex flex-wrap items-center justify-between gap-3">
                    {data.myRuleAcknowledgement &&
                    data.myRuleAcknowledgement.version === (tournament.rulesVersion || 1) ? (
                      <div className="flex items-center gap-2 text-xs text-emerald-400 font-semibold">
                        <Check className="h-4 w-4 shrink-0" />
                        <span>
                          You agreed to Rules v{data.myRuleAcknowledgement.version} on{' '}
                          {formatDateTime(data.myRuleAcknowledgement.acceptedAt)}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="text-xs text-slate-300">
                          <p className="font-semibold text-white">
                            Updated Rules Confirmation (v{tournament.rulesVersion || 1})
                          </p>
                          <p className="text-slate-400 mt-0.5">
                            Confirm that your squad has read and agrees to the latest tournament rules.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={ackSubmitting}
                          onClick={() => void handleAcknowledgeRules()}
                          className="w-auto px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md disabled:opacity-60 text-center"
                        >
                          {ackSubmitting ? 'Saving...' : 'I Agree to Updated Rules'}
                        </button>
                      </>
                    )}
                    {ackFeedback && (
                      <p className="w-full text-[11px] text-[#00D4FF]">{ackFeedback}</p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="lg:col-span-5 min-w-0 rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-white">Points Matrix</h3>
            <p className="text-xs text-slate-400">
              Elimination Value: <span className="text-[#00D4FF] font-semibold">{tournament.killPointValue} pt per kill</span>
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {Object.entries(tournament.positionPoints).map(([pos, pts]) => (
                <div
                  key={pos}
                  className="flex items-center justify-between rounded border border-white/[0.06] bg-[#06070B] px-3 py-2"
                >
                  <span className="text-slate-400">Rank #{pos}</span>
                  <span className="font-mono font-bold text-white">{pts} pts</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Prize Breakdown & Price List Modal */}
      {showPrizeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-[#00D4FF]/40 bg-[#0D1017] p-5 sm:p-6 space-y-4 shadow-2xl relative max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-[#00D4FF]" />
                <h3 className="font-display text-lg font-bold text-white">Prize Breakdown &amp; Price List</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrizeModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex flex-col justify-between">
                  <span className="text-slate-400">Total Prize Pool</span>
                  <span className="mt-1 font-mono text-lg font-extrabold text-emerald-400">
                    {formatINR(tournament.prizePool)}
                  </span>
                </div>
                <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex flex-col justify-between">
                  <span className="text-slate-400">Entry Fee</span>
                  <span className="mt-1 font-mono text-lg font-bold text-[#00D4FF]">
                    {tournament.entryType === 'Free' ? 'Free' : formatINR(tournament.entryFee)}
                  </span>
                </div>
              </div>

              {tournament.winningType && (
                <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3 flex items-center justify-between">
                  <span className="text-slate-400">Win Type Format</span>
                  <span className="font-mono font-bold text-purple-400">{tournament.winningType}</span>
                </div>
              )}

              {Boolean(tournament.rewardPerKill && tournament.rewardPerKill > 0) && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 flex items-center justify-between">
                  <span className="text-amber-200">Per Kill Reward</span>
                  <span className="font-mono text-base font-bold text-amber-300">
                    {formatINR(tournament.rewardPerKill || 0)} / kill
                  </span>
                </div>
              )}

              <div className="space-y-2 pt-2">
                <p className="font-semibold text-slate-300">Prize Distribution List:</p>
                <div className="space-y-1.5 font-mono">
                  {(tournament.prizeDistribution?.first || tournament.firstPrize) ? (
                    <div className="flex justify-between p-2.5 rounded bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-slate-300 font-sans">1st Place Prize</span>
                      <span className="text-emerald-400 font-bold">
                        {formatINR(tournament.prizeDistribution?.first ?? tournament.firstPrize ?? 0)}
                      </span>
                    </div>
                  ) : null}
                  {(tournament.prizeDistribution?.second || tournament.secondPrize) ? (
                    <div className="flex justify-between p-2.5 rounded bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-slate-300 font-sans">2nd Place Prize</span>
                      <span className="text-slate-200 font-bold">
                        {formatINR(tournament.prizeDistribution?.second ?? tournament.secondPrize ?? 0)}
                      </span>
                    </div>
                  ) : null}
                  {tournament.prizeDistribution?.third ? (
                    <div className="flex justify-between p-2.5 rounded bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-slate-300 font-sans">3rd Place Prize</span>
                      <span className="text-amber-400 font-bold">
                        {formatINR(tournament.prizeDistribution.third)}
                      </span>
                    </div>
                  ) : null}
                  {Array.isArray(tournament.prizeDistribution?.extra) &&
                    tournament.prizeDistribution.extra.map((ex, idx) => (
                      <div key={idx} className="flex justify-between p-2.5 rounded bg-white/[0.02] border border-white/[0.06]">
                        <span className="text-slate-300 font-sans">{ex.label}</span>
                        <span className="text-emerald-400 font-bold">{formatINR(ex.amount)}</span>
                      </div>
                    ))}
                  {(tournament.winnerPrize || tournament.prizeDistribution?.winnerPrize) ? (
                    <div className="flex justify-between p-2.5 rounded bg-emerald-500/10 border border-emerald-500/25">
                      <span className="text-emerald-300 font-sans">Winner Prize (Tournament / H2H)</span>
                      <span className="text-emerald-400 font-bold">
                        {formatINR(tournament.winnerPrize ?? tournament.prizeDistribution?.winnerPrize ?? 0)}
                      </span>
                    </div>
                  ) : null}
                  {tournament.prizeDistribution?.mvp ? (
                    <div className="flex justify-between p-2.5 rounded bg-[#A855F7]/10 border border-[#A855F7]/25">
                      <span className="text-purple-300 font-sans">MVP Bonus Reward</span>
                      <span className="text-purple-400 font-bold">
                        {formatINR(tournament.prizeDistribution.mvp)}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPrizeModal(false)}
              className="w-full py-2 px-3.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {certData && (
        <CertificateModal
          open={true}
          onClose={() => setCertData(null)}
          tournamentTitle={tournament.title}
          tournamentId={tournament.id}
          {...certData}
        />
      )}

      <SquadRegistrationModal
        open={squadModalOpen}
        tournament={tournament}
        paymentSettings={data.paymentSettings}
        availableSlots={Array.from({ length: tournament.maxSlots }, (_, i) => i + 1).filter(
          (s) => !heldRegs.some((r) => r.slotNumber === s)
        )}
        initialPreferredSlot={preferredSlot ? Number(preferredSlot) : null}
        savedTeams={teams}
        onClose={() => setSquadModalOpen(false)}
        onRegistered={() => {
          void Promise.all([loadDetail(), refreshUser()]);
          onRefreshGlobal();
        }}
      />
    </div>
  );
}
