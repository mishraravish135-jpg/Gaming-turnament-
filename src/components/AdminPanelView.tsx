import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { useAdminAuth } from '../admin-portal/AdminAuthContext';
import { useViewportMode } from '../hooks/useViewportMode';
import { AdminApiError, adminApiFetch, fileToCompressedBase64 } from '../lib/api';
import { isInsideIframe } from '../lib/firebase';
import { uploadAdminMedia } from '../lib/firebaseStorage';
import { subscribeAdminWorkspace } from '../lib/firestoreStore';
import type {
  AdminMatch,
  AdminSectionId,
  ExtraRewardSplit,
  Tournament,
  TournamentMode,
} from '../types';
import { AccordionSection } from './admin/AccordionSection';
import {
  ADMIN_ACCORDION_ITEMS,
  canAccessSection,
  toDatetimeLocalValue,
  type AdminAccordionItemMeta,
  type AdminOverviewData,
} from './admin/adminTypes';
import {
  Section01SecurityControl,
  Section02AuthorizedAdmins,
} from './admin/SectionsSecurityAdmins';
import {
  Section03TournamentManagement,
  Section04SlotBookingRegistration,
  Section05RoomSecurity,
  Section06PrizePoolPricing,
  normalizeBannerUrl,
} from './admin/SectionsTournamentsSlotsPricing';
import {
  Section07MatchManagement,
  Section08ResultsLeaderboard,
  Section09PaymentsTransactions,
} from './admin/SectionsMatchesResultsPayments';
import {
  Section10PlayerManagement,
  Section11NotificationsAnnouncements,
  Section12ReportsAnalytics,
  Section13AdminAuditLog,
  Section14OtherControls,
} from './admin/SectionsPlayersCommsReportsAuditOther';
import { Section15TournamentRules } from './admin/Section15TournamentRules';
import {
  SectionConfirmedTeams,
  SectionContactSupportSettings,
  SectionPaymentsQueue,
  SectionPlayerVerification,
  SectionQrCodeManagement,
  SectionSlotManagement,
  SectionUpiPaymentSettings,
} from './admin/SectionsVerificationSupportUpi';
import { SectionBracketManagement } from './admin/SectionBracketManagement';
import { SectionSponsorMatches } from './admin/SectionSponsorMatches';
import { SectionAiIntelligence } from './admin/SectionAiIntelligence';
import { SectionWalletWithdrawalManagement } from './admin/SectionWalletWithdrawalManagement';
import { SectionAdSenseManagement } from './admin/SectionAdSenseManagement';
import { SectionMatchHistoryArchive } from './admin/SectionMatchHistoryArchive';
import { SectionHeadToHeadMatches } from './admin/SectionHeadToHeadMatches';
import { SectionPlayerTournamentRequests } from './admin/SectionPlayerTournamentRequests';
import { MatchCompletionModal } from './admin/MatchCompletionModal';

interface AdminPanelViewProps {
  onRefreshGlobal: () => void;
  onRequireAdminLogin: () => void;
}

export function AdminPanelView({ onRefreshGlobal, onRequireAdminLogin }: AdminPanelViewProps) {
  const {
    admin,
    adminSession,
    rejectedNonAdminEmail,
    adminReauthenticate,
    adminReauthenticateWithGoogle,
    adminReauthenticateRedirect,
    redirectFeedback,
    clearRedirectFeedback,
    adminLogout,
  } = useAdminAuth();
  const { isMobile } = useViewportMode();

  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  // All 26 accordion sections start CLOSED by default; only one may be open at a time.
  const [openSectionKey, setOpenSectionKey] = useState<string | null>(null);
  const [selectedTourId, setSelectedTourId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sessionRemaining, setSessionRemaining] = useState<string>('--:--');

  // Reauthentication modal state
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthPopupBlocked, setReauthPopupBlocked] = useState(false);
  const [reauthSubmitting, setReauthSubmitting] = useState(false);
  const [googleReauthBusy, setGoogleReauthBusy] = useState(false);

  // Screenshot inspection modal state
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // Match/Tournament Completion Result Publisher modal state
  const [completionCtx, setCompletionCtx] = useState<{
    tournament: Tournament;
    match?: AdminMatch | null;
  } | null>(null);

  // Edit Tournament Modal state
  const [editingTour, setEditingTour] = useState<Tournament | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eDescription, setEDescription] = useState('');
  const [eMode, setEMode] = useState<TournamentMode>('Squad');
  const [eGameMode, setEGameMode] = useState<'Battle Royale' | 'Clash Squad' | 'Lone Wolf'>(
    'Battle Royale'
  );
  const [eMap, setEMap] = useState<Tournament['map']>('Bermuda');
  const [eBannerUrl, setEBannerUrl] = useState('');
  const [eBannerUploading, setEBannerUploading] = useState(false);
  const [eEntryType, setEEntryType] = useState<'Free' | 'Paid'>('Free');
  const [eEntryFee, setEEntryFee] = useState('0');
  const [ePrizePool, setEPrizePool] = useState('0');
  const [eReward1, setEReward1] = useState('0');
  const [eReward2, setEReward2] = useState('0');
  const [eReward3, setEReward3] = useState('0');
  const [eRewardMvp, setERewardMvp] = useState('0');
  const [ePayInstr, setEPayInstr] = useState('');
  const [eMaxSlots, setEMaxSlots] = useState('12');
  const [eStartTime, setEStartTime] = useState('');
  const [eRegOpenAt, setERegOpenAt] = useState('');
  const [eRegCloseAt, setERegCloseAt] = useState('');
  const [eRoomPublishAt, setERoomPublishAt] = useState('');
  const [eKillPts, setEKillPts] = useState('1');
  const [eExtraSplits, setEExtraSplits] = useState<ExtraRewardSplit[]>([]);
  const [savingTour, setSavingTour] = useState(false);

  useEffect(() => {
    const anyModalOpen = Boolean(editingTour || reauthOpen || previewImg);
    if (!anyModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (previewImg) setPreviewImg(null);
        else if (reauthOpen && !reauthSubmitting) setReauthOpen(false);
        else if (editingTour && !savingTour) setEditingTour(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [editingTour, reauthOpen, previewImg, reauthSubmitting, savingTour]);

  useEffect(() => {
    if (!redirectFeedback || redirectFeedback.target !== 'admin_reauth') return;
    if (redirectFeedback.type === 'notice') {
      setErr(null);
      setReauthError(null);
      setReauthOpen(false);
      setMsg(redirectFeedback.message);
    } else {
      setErr(redirectFeedback.message);
      setReauthError(redirectFeedback.message);
      setReauthOpen(true);
    }
    clearRedirectFeedback();
  }, [redirectFeedback, clearRedirectFeedback]);

  useEffect(() => {
    if (!adminSession) return;
    const updateTimer = () => {
      const ms = Math.max(0, adminSession.expiresAt - Date.now());
      const totalSec = Math.floor(ms / 1000);
      const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const secs = String(totalSec % 60).padStart(2, '0');
      setSessionRemaining(`${mins}:${secs}`);
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [adminSession]);

  const handleAdminError = useCallback(
    (e: unknown, fallback: string) => {
      if (e instanceof AdminApiError) {
        if (e.code === 'REAUTH_REQUIRED') {
          setReauthError(null);
          setReauthOpen(true);
          setErr('Password reauthentication is required before executing that sensitive action.');
          return;
        }
        if (e.status === 423 || e.code === 'SYSTEM_LOCKDOWN') {
          setErr(e.message || 'Emergency System Lockdown is active. Only the Project Owner can access Admin controls.');
          return;
        }
        if (e.status === 401) {
          void adminLogout().then(() => onRequireAdminLogin());
          return;
        }
      }
      setErr(e instanceof Error ? e.message : fallback);
    },
    [adminLogout, onRequireAdminLogin]
  );

  useEffect(() => {
    if (!admin) {
      setLoading(false);
      return;
    }
    const unsubAdmin = subscribeAdminWorkspace(
      admin,
      (liveAdminData) => {
        setData(liveAdminData);
        setSelectedTourId((prev) => prev || liveAdminData.tournaments[0]?.id || '');
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleAdminError(err, 'Real-time admin sync failed.');
      }
    );
    return () => {
      unsubAdmin();
    };
  }, [admin, handleAdminError]);

  const unpublishedCompletedItems = useMemo(() => {
    if (!data) return [];
    const items: {
      key: string;
      tournament: Tournament;
      match: AdminMatch | null;
      title: string;
      subtitle: string;
    }[] = [];
    const coveredTourIds = new Set<string>();

    for (const t of data.tournaments) {
      if (t.status !== 'Completed' || t.isArchived || t.resultsPublished) continue;
      const tourMatches = data.matches
        .filter((m) => m.tournamentId === t.id)
        .sort((a, b) => a.matchNumber - b.matchNumber);
      const hasTourResults = data.results.some(
        (r) => r.tournamentId === t.id && r.status === 'Verified'
      );
      const hasKillPublished = tourMatches.some((m) => Boolean(m.killResultsPublished));
      const hasDeclared =
        Boolean(t.declaredWinners) ||
        tourMatches.some((m) => m.winnerAnnouncement?.status === 'Declared');

      const needsPublish =
        t.leaderboardPublished === false ||
        (t.winningType === 'KILL_BASED'
          ? !hasKillPublished && !hasTourResults
          : !hasDeclared && !hasTourResults);

      if (needsPublish) {
        coveredTourIds.add(t.id);
        items.push({
          key: `tour_${t.id}`,
          tournament: t,
          match: tourMatches[0] || null,
          title: t.title,
          subtitle:
            t.winningType === 'KILL_BASED'
              ? 'Kill-Based Tournament Completed · Enter slot kills & publish leaderboard'
              : 'Booyah / Placement Tournament Completed · Select 1st/2nd/3rd winners & publish',
        });
      }
    }

    for (const m of data.matches) {
      if ((m.status !== 'Completed' && m.status !== 'Result Pending') || m.isArchived || m.resultsPublished) continue;
      const tour = data.tournaments.find((t) => t.id === m.tournamentId);
      if (!tour || tour.isArchived || tour.resultsPublished) continue;
      const tourMatchesCount = data.matches.filter((xm) => xm.tournamentId === tour.id).length;
      if (coveredTourIds.has(tour.id) && tourMatchesCount <= 1) continue;

      const hasMatchResults = data.results.some((r) => r.matchId === m.id);
      const matchNeedsPublish =
        tour.winningType === 'KILL_BASED'
          ? !m.killResultsPublished && !hasMatchResults
          : !m.winnerAnnouncement && !tour.declaredWinners && !hasMatchResults;

      if (matchNeedsPublish) {
        items.push({
          key: `match_${m.id}`,
          tournament: tour,
          match: m,
          title: `${tour.title} · Match #${m.matchNumber}`,
          subtitle:
            tour.winningType === 'KILL_BASED'
              ? `Match #${m.matchNumber} (${m.status}) · Slot kill table pending`
              : `Match #${m.matchNumber} (${m.status}) · Winner rank selection pending`,
        });
      }
    }

    return items;
  }, [data]);

  if (rejectedNonAdminEmail) {
    return (
      <div className="mx-auto max-w-[1360px] px-6 py-20 text-center">
        <Lock className="h-10 w-10 text-red-400 mx-auto mb-3" />
        <h1 className="font-display text-3xl font-bold text-white">403 · Admin Access Only</h1>
        <p className="mt-2 text-sm text-slate-400">
          Players cannot access the Admin Control Panel. Only verified Arena Administrators are permitted here.
        </p>
      </div>
    );
  }

  if (!admin) {
    return (
      <div className="mx-auto max-w-[1360px] px-6 py-20 text-center">
        <ShieldAlert className="h-10 w-10 text-[#A855F7] mx-auto mb-3" />
        <h1 className="font-display text-3xl font-bold text-white">
          Restricted Admin Control Panel
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Verified Administrator authentication is required before accessing tournament operations or security controls.
        </p>
        <button
          type="button"
          onClick={onRequireAdminLogin}
          className="mt-5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md transition-colors"
        >
          Go to Dedicated Admin Login
        </button>
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 py-10 space-y-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="h-14 rounded-xl bg-[#0D1017] border border-white/[0.08] animate-pulse"
          />
        ))}
      </div>
    );
  }

  const notifyAction = (text: string) => {
    setErr(null);
    setMsg(text);
    onRefreshGlobal();
  };

  const handleToggleSection = (key: string) => {
    const meta = ADMIN_ACCORDION_ITEMS.find((s) => s.key === key);
    if (!meta) return;
    if (!canAccessSection(admin, meta.rbacSection)) {
      setErr(
        `Access denied: Section ${meta.displayId} (${meta.title}) requires Admin permission ${meta.rbacSection}.`
      );
      return;
    }
    setErr(null);
    setOpenSectionKey((prev) => (prev === key ? null : key));
  };

  const jumpToRbacSection = (sectionId: AdminSectionId) => {
    const firstMatch = ADMIN_ACCORDION_ITEMS.find((s) => s.rbacSection === sectionId);
    if (firstMatch && canAccessSection(admin, sectionId)) {
      setOpenSectionKey(firstMatch.key);
    }
  };

  const openEditModal = (t: Tournament) => {
    setEditingTour(t);
    setETitle(t.title);
    setEDescription(t.description || '');
    setEMode(t.mode);
    setEGameMode(t.gameMode || 'Battle Royale');
    setEMap(t.map);
    setEBannerUrl(t.bannerUrl);
    setEEntryType(t.entryType);
    setEEntryFee(String(t.entryFee));
    setEPrizePool(String(t.prizePool));
    setEReward1(String(t.prizeDistribution?.first ?? 0));
    setEReward2(String(t.prizeDistribution?.second ?? 0));
    setEReward3(String(t.prizeDistribution?.third ?? 0));
    setERewardMvp(String(t.prizeDistribution?.mvp ?? 0));
    setEExtraSplits(
      Array.isArray(t.prizeDistribution?.extra)
        ? t.prizeDistribution.extra.map((x) => ({ ...x }))
        : []
    );
    setEPayInstr(t.paymentInstructions || '');
    setEMaxSlots(String(t.maxSlots));
    setEStartTime(toDatetimeLocalValue(t.startTime));
    setERegOpenAt(toDatetimeLocalValue(t.registrationOpenAt || t.createdAt));
    setERegCloseAt(toDatetimeLocalValue(t.registrationDeadline));
    setERoomPublishAt(toDatetimeLocalValue(t.roomPublishAt));
    setEKillPts(String(t.killPointValue ?? 1));
  };

  const handleEditBannerUpload = async (file: File) => {
    setEBannerUploading(true);
    try {
      try {
        const res = await uploadAdminMedia('banners', `tour_edit_${Date.now()}`, file);
        if (res.url) {
          setEBannerUrl(res.url);
          notifyAction('Banner uploaded successfully to Cloud Storage.');
          setEBannerUploading(false);
          return;
        }
      } catch (err) {
        console.warn('Storage fallback on edit banner:', err);
      }
      const b64 = await fileToCompressedBase64(file);
      setEBannerUrl(b64);
      notifyAction('Banner processed and ready.');
    } catch (err) {
      handleAdminError(err, 'Failed to process banner file.');
    } finally {
      setEBannerUploading(false);
    }
  };

  const handleSaveEditedTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTour || savingTour) return;
    setErr(null);
    setSavingTour(true);
    try {
      const cleanedExtra = eExtraSplits
        .map((x) => ({ label: x.label.trim(), amount: Math.max(0, Number(x.amount) || 0) }))
        .filter((x) => x.label.length > 0 && x.amount > 0);
      const res = await adminApiFetch<{ tournament: Tournament }>(
        `/api/admin/tournaments/${editingTour.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: eTitle,
            description: eDescription,
            mode: eMode,
            gameMode: eGameMode,
            map: eMap,
            bannerUrl: normalizeBannerUrl(eBannerUrl),
            entryType: eEntryType,
            entryFee: eEntryType === 'Paid' ? Number(eEntryFee) : 0,
            prizePool: Number(ePrizePool || 0),
            firstPrize: Number(eReward1 || 0),
            secondPrize: Number(eReward2 || 0),
            prizeDistribution: {
              first: Number(eReward1 || 0),
              second: Number(eReward2 || 0),
              third: Number(eReward3 || 0),
              mvp: Number(eRewardMvp || 0),
              extra: cleanedExtra,
            },
            paymentInstructions: ePayInstr,
            maxSlots: Number(eMaxSlots),
            startTime: eStartTime ? new Date(eStartTime).toISOString() : undefined,
            registrationOpenAt: eRegOpenAt ? new Date(eRegOpenAt).toISOString() : undefined,
            registrationDeadline: eRegCloseAt ? new Date(eRegCloseAt).toISOString() : undefined,
            roomPublishAt: eRoomPublishAt ? new Date(eRoomPublishAt).toISOString() : null,
            killPointValue: Math.max(1, Number(eKillPts) || 1),
          }),
        }
      );
      setEditingTour(null);
      notifyAction(`Tournament "${res.tournament.title}" updated & synced.`);
    } catch (e) {
      handleAdminError(e, 'Failed to save tournament edits.');
    } finally {
      setSavingTour(false);
    }
  };

  const handleReauthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReauthError(null);
    setReauthSubmitting(true);
    try {
      await adminReauthenticate(reauthPassword);
      setReauthPassword('');
      setReauthOpen(false);
      setErr(null);
      setMsg('Password reauthenticated. Sensitive operations unlocked for the active window.');
    } catch (e) {
      setReauthError(e instanceof Error ? e.message : 'Reauthentication failed.');
    } finally {
      setReauthSubmitting(false);
    }
  };

  const handleGoogleReauth = async () => {
    setReauthError(null);
    setReauthPopupBlocked(false);
    setGoogleReauthBusy(true);
    try {
      const sess = await adminReauthenticateWithGoogle();
      if (!sess) return;
      setReauthOpen(false);
      setErr(null);
      setMsg('Owner identity reauthenticated via Firebase Google Auth.');
    } catch (e) {
      if ((e as { code?: string })?.code === 'auth/popup-blocked') {
        setReauthPopupBlocked(true);
      }
      setReauthError(e instanceof Error ? e.message : 'Google reauthentication failed.');
    } finally {
      setGoogleReauthBusy(false);
    }
  };

  const getBadgeText = (meta: AdminAccordionItemMeta): string | undefined => {
    switch (meta.key) {
      case 'player_verification': {
        const count = data.registrations.filter(
          (r) => r.status !== 'Cancelled' && (r.playerVerificationStatus || 'PENDING') === 'PENDING'
        ).length;
        return count > 0 ? `${count} pending` : undefined;
      }
      case 'pending_payments':
        return data.stats.pendingPayments > 0 ? `${data.stats.pendingPayments} pending` : undefined;
      case 'verified_payments': {
        const verifiedCount = data.payments.filter((p) => p.status === 'Verified').length;
        return verifiedCount > 0 ? `${verifiedCount}` : undefined;
      }
      case 'sponsor_matches': {
        const liveCount = data.sponsorMatches?.filter((m) => m.isLive).length || 0;
        return liveCount > 0 ? `${liveCount} LIVE` : undefined;
      }
      case 'results': {
        const pendingCount = data.stats.pendingResults + unpublishedCompletedItems.length;
        return pendingCount > 0 ? `${pendingCount} pending` : undefined;
      }
      case 'wallet_withdrawal_mgmt': {
        const pendingWd = (data.withdrawalRequests || []).filter(
          (w) => w.status === 'Pending' || w.status === 'Under Review' || w.status === 'Approved'
        ).length;
        const openAlerts = (data.walletFraudAlerts || []).filter((a) => a.status === 'Open').length;
        const parts: string[] = [];
        if (pendingWd > 0) parts.push(`${pendingWd} payout`);
        if (openAlerts > 0) parts.push(`${openAlerts} alert`);
        return parts.length > 0 ? parts.join(' · ') : undefined;
      }
      case 'adsense_multigame_health':
        return data.adsenseSettings?.sandboxMode
          ? 'Sandbox'
          : data.adsenseSettings?.enabled
          ? 'Live'
          : 'Setup';
      case 'player_tournament_requests': {
        const pendingReqs = (data.playerTournamentRequests || []).filter(
          (r) => r.status === 'Pending' || r.status === 'Changes Requested'
        ).length;
        const pendingPays = (data.playerTournamentPayments || []).filter((p) => p.status === 'Pending').length;
        const parts: string[] = [];
        if (pendingReqs > 0) parts.push(`${pendingReqs} req`);
        if (pendingPays > 0) parts.push(`${pendingPays} pay`);
        return parts.length > 0 ? parts.join(' · ') : undefined;
      }
      default:
        return undefined;
    }
  };

  const renderSectionContent = (key: string) => {
    switch (key) {
      case 'tournaments':
        return (
          <Section03TournamentManagement
            data={data}
            onEditTournament={openEditModal}
            onJumpToMatches={(tourId) => {
              setSelectedTourId(tourId);
              if (canAccessSection(admin, '07')) setOpenSectionKey('matches');
            }}
            onRequestCompleteTournament={(t) =>
              setCompletionCtx({
                tournament: t,
                match: data.matches.find((m) => m.tournamentId === t.id) || null,
              })
            }
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'registrations':
        return (
          <Section04SlotBookingRegistration
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'player_verification':
        return (
          <SectionPlayerVerification
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'pending_payments':
        return (
          <SectionPaymentsQueue
            data={data}
            mode="Pending"
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'verified_payments':
        return (
          <SectionPaymentsQueue
            data={data}
            mode="Verified"
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'slot_management':
        return (
          <SectionSlotManagement
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'contact_support':
        return (
          <SectionContactSupportSettings
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'upi_settings':
        return (
          <SectionUpiPaymentSettings
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'qr_management':
        return (
          <SectionQrCodeManagement
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'confirmed_teams':
        return (
          <SectionConfirmedTeams
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'room_security':
        return (
          <Section05RoomSecurity
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'pricing':
        return (
          <Section06PrizePoolPricing
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'matches':
        return (
          <Section07MatchManagement
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            canAccessRoomSecurity={canAccessSection(admin, '05')}
            isOwner={admin.isOwner}
            onOpenRoomSecurity={() => {
              if (canAccessSection(admin, '05')) setOpenSectionKey('room_security');
            }}
            onTriggerCompletionModal={(t, m) => setCompletionCtx({ tournament: t, match: m })}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'brackets':
        return (
          <SectionBracketManagement
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'sponsor_matches':
        return (
          <SectionSponsorMatches
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'results':
        return (
          <Section08ResultsLeaderboard
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onPreviewImage={(url) => setPreviewImg(url)}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'payments_ledger':
        return (
          <Section09PaymentsTransactions
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'players':
        return (
          <Section10PlayerManagement
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'comms':
        return (
          <Section11NotificationsAnnouncements
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'reports':
        return (
          <Section12ReportsAnalytics
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'ai_intelligence':
        return (
          <SectionAiIntelligence
            currentAdmin={admin}
            onOpenReauth={() => {
              setReauthError(null);
              setReauthOpen(true);
            }}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'rules':
        return (
          <Section15TournamentRules
            data={data}
            selectedTourId={selectedTourId}
            onSelectTourId={setSelectedTourId}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'audit':
        return <Section13AdminAuditLog data={data} />;
      case 'security':
        return (
          <Section01SecurityControl
            data={data}
            currentAdmin={admin}
            sessionRemaining={sessionRemaining}
            onOpenReauth={() => {
              setReauthError(null);
              setReauthOpen(true);
            }}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'admins':
        return (
          <Section02AuthorizedAdmins
            data={data}
            currentAdmin={admin}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'other':
        return (
          <Section14OtherControls
            data={data}
            currentAdmin={admin}
            onJumpToSection={jumpToRbacSection}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'wallet_withdrawal_mgmt':
        return (
          <SectionWalletWithdrawalManagement
            data={data}
            currentAdmin={admin}
            onJumpToMatch={(tourId) => {
              setSelectedTourId(tourId);
              if (canAccessSection(admin, '07')) setOpenSectionKey('matches');
            }}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'adsense_multigame_health':
        return (
          <SectionAdSenseManagement
            data={data}
            currentAdmin={admin}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'match_history':
        return (
          <SectionMatchHistoryArchive
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'head_to_head':
        return (
          <SectionHeadToHeadMatches
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
            onOpenTournaments={() => setOpenSectionKey('tournaments')}
          />
        );
      case 'player_tournament_requests':
        return (
          <SectionPlayerTournamentRequests
            data={data}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={`mx-auto max-w-[1280px] ${
        isMobile ? 'px-3 py-5 space-y-4' : 'px-4 sm:px-6 py-8 sm:py-10 space-y-6'
      }`}
    >
      {/* Adaptive Admin Header & Security Bar */}
      <header className="rounded-xl border border-[#A855F7]/30 bg-[#0D1017] p-3.5 sm:p-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#A855F7] flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">BOOYAH ARENA · ADMIN CONTROL CENTER</span>
          </p>
          <h1 className="mt-0.5 font-display text-xl sm:text-3xl font-bold text-white break-words">
            Operations Console — {admin.displayName}
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 font-mono break-all">
            {admin.email} · {admin.isOwner ? 'Project Owner (01–15)' : 'Scoped Sub-Admin'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="rounded border border-white/15 bg-[#06070B] px-2.5 py-1 font-mono text-slate-300 tabular-nums">
            Session: <span className="font-bold text-[#00D4FF]">{sessionRemaining}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setReauthError(null);
              setReauthOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-semibold text-white border border-white/15 hover:border-[#00D4FF] rounded whitespace-nowrap shrink-0"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#00D4FF]" />
            <span>Reauth</span>
          </button>
          <button
            type="button"
            onClick={() => void adminLogout().then(() => onRequireAdminLogin())}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-semibold text-red-300 border border-red-500/35 hover:bg-red-500/10 rounded whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Admin Logout</span>
          </button>
        </div>
      </header>

      {(data.settings?.emergencyShutdown || data.settings?.emergencyLockdown) && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
            data.settings?.emergencyShutdown
              ? 'border-red-500/60 bg-red-950/30 text-red-200'
              : 'border-amber-500/60 bg-amber-950/25 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span className="font-semibold break-words">
              {data.settings?.emergencyShutdown
                ? `EMERGENCY SYSTEM SHUTDOWN ACTIVE: ${data.settings?.shutdownMessage || 'Public player actions are paused.'}`
                : `EMERGENCY SYSTEM LOCKDOWN ACTIVE: ${data.settings?.lockdownReason || 'Sub-Admin sessions and public writes are paused.'}`}
            </span>
          </div>
          {admin.isOwner && (
            <button
              type="button"
              onClick={() => setOpenSectionKey('security')}
              className="px-3 py-1 rounded border border-white/20 bg-black/40 text-white font-semibold hover:border-[#00D4FF] shrink-0"
            >
              Manage in Section 24
            </button>
          )}
        </div>
      )}

      {/* Persistent Sticky Admin Reminder for Completed Matches/Tournaments Missing Results */}
      {unpublishedCompletedItems.length > 0 && (
        <div className="sticky top-3 z-30 rounded-xl border border-amber-500/55 bg-[#151108]/95 backdrop-blur-md p-4 shadow-[0_10px_30px_rgba(0,0,0,0.65)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <p className="text-xs font-bold uppercase tracking-wider">
                Result Publish Reminder — {unpublishedCompletedItems.length}{' '}
                {unpublishedCompletedItems.length === 1
                  ? 'Completed Match / Tournament'
                  : 'Completed Matches / Tournaments'}{' '}
                Pending
              </p>
            </div>
            <span className="text-[11px] font-mono text-amber-200/80">
              Players are waiting on Leaderboard
            </span>
          </div>
          <div className="space-y-1.5">
            {unpublishedCompletedItems.slice(0, 4).map((item) => (
              <div
                key={item.key}
                className="rounded-lg border border-amber-500/25 bg-[#06070B]/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">{item.title}</p>
                  <p className="text-[11px] text-amber-200/75 truncate">{item.subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setCompletionCtx({
                        tournament: item.tournament,
                        match: item.match,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-amber-400 hover:bg-amber-300 text-[#06070B] font-bold text-[11px]"
                  >
                    <Trophy className="h-3 w-3" />
                    <span>Publish Results Now</span>
                  </button>
                  {canAccessSection(admin, '08') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTourId(item.tournament.id);
                        setOpenSectionKey('results');
                      }}
                      className="px-2.5 py-1.5 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF] text-[11px] font-semibold"
                    >
                      Open Leaderboard
                    </button>
                  )}
                </div>
              </div>
            ))}
            {unpublishedCompletedItems.length > 4 && (
              <p className="text-[11px] font-mono text-amber-300/80">
                +{unpublishedCompletedItems.length - 4} more awaiting result publication in Results &
                Leaderboard.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Inline Feedback Banners */}
      {msg && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span className="break-words">{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="text-emerald-200 hover:text-white shrink-0">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300 flex items-center justify-between gap-2">
          <span className="break-words">{err}</span>
          <button type="button" onClick={() => setErr(null)} className="text-red-200 hover:text-white shrink-0">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Serial Number Wise Accordion (01 - 26), All Collapsed By Default, Max 1 Open */}
      <div className="space-y-3">
        {ADMIN_ACCORDION_ITEMS.map((meta) => {
          const isOpen = openSectionKey === meta.key;
          const hasAccess = canAccessSection(admin, meta.rbacSection);
          return (
            <AccordionSection
              key={meta.key}
              meta={meta}
              isOpen={isOpen}
              hasAccess={hasAccess}
              badgeText={getBadgeText(meta)}
              onToggle={handleToggleSection}
            >
              {isOpen && hasAccess ? renderSectionContent(meta.key) : null}
            </AccordionSection>
          );
        })}
      </div>

      {/* Edit Tournament Modal */}
      {editingTour &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4"
            onClick={() => (!savingTour ? setEditingTour(null) : undefined)}
          >
            <div
              className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#00D4FF]/45 bg-[#0D1017] p-4 sm:p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="font-display text-2xl font-bold text-white">
                Edit Tournament — {editingTour.title}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTour(null)}
                className="p-1.5 rounded border border-white/10 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedTournament} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="lg:col-span-2">
                  <label className="block text-slate-400 mb-1">Tournament Name</label>
                  <input
                    type="text"
                    required
                    value={eTitle}
                    onChange={(e) => setETitle(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Format</label>
                  <select
                    value={eMode}
                    onChange={(e) => setEMode(e.target.value as TournamentMode)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                  >
                    <option value="Squad">Squad</option>
                    <option value="Duo">Duo</option>
                    <option value="Solo">Solo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Game Mode</label>
                  <select
                    value={eGameMode}
                    onChange={(e) => setEGameMode(e.target.value as typeof eGameMode)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                  >
                    <option value="Battle Royale">Battle Royale</option>
                    <option value="Clash Squad">Clash Squad</option>
                    <option value="Lone Wolf">Lone Wolf</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Map</label>
                  <select
                    value={eMap}
                    onChange={(e) => setEMap(e.target.value as Tournament['map'])}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                  >
                    <option value="Bermuda">Bermuda</option>
                    <option value="Purgatory">Purgatory</option>
                    <option value="Kalahari">Kalahari</option>
                    <option value="Alpine">Alpine</option>
                    <option value="NeXTerra">NeXTerra</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Max Slots</label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={eMaxSlots}
                    onChange={(e) => setEMaxSlots(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-slate-400 mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={eDescription}
                    onChange={(e) => setEDescription(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                  />
                </div>
                <div className="lg:col-span-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-300">
                      Tournament Banner (फोटो या URL)
                    </label>
                    {eBannerUrl && (
                      <button
                        type="button"
                        onClick={() => setEBannerUrl('')}
                        className="text-[11px] text-red-400 hover:text-red-300 transition"
                      >
                        Remove banner
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-medium cursor-pointer transition">
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>{eBannerUploading ? 'Uploading...' : 'Device से फोटो अपलोड करें'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={eBannerUploading}
                        className="hidden"
                        onChange={(ev) => {
                          const f = ev.target.files?.[0];
                          if (f) void handleEditBannerUpload(f);
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="या इमेज URL (Google Drive / Direct Link)"
                      value={eBannerUrl}
                      onChange={(e) => setEBannerUrl(e.target.value)}
                      onBlur={() => setEBannerUrl((prev) => normalizeBannerUrl(prev))}
                      className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white placeholder-slate-500"
                    />
                  </div>
                  {eBannerUrl && (
                    <div className="relative rounded-lg overflow-hidden border border-white/10 bg-black/40 h-28 flex items-center justify-center">
                      <img
                        src={normalizeBannerUrl(eBannerUrl)}
                        alt="Banner Preview"
                        className="w-full h-full object-cover"
                        onError={(ev) => {
                          ev.currentTarget.style.display = 'none';
                        }}
                      />
                      <span className="absolute bottom-1 right-2 bg-black/75 text-[10px] text-slate-300 px-1.5 py-0.5 rounded font-mono">
                        Banner Preview
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Entry Type</label>
                  <select
                    value={eEntryType}
                    onChange={(e) => setEEntryType(e.target.value as 'Free' | 'Paid')}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                  >
                    <option value="Free">Free</option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Entry Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={eEntryType === 'Free'}
                    value={eEntryType === 'Free' ? '0' : eEntryFee}
                    onChange={(e) => setEEntryFee(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white disabled:opacity-40"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Prize Pool (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={ePrizePool}
                    onChange={(e) => setEPrizePool(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">1st Reward (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={eReward1}
                    onChange={(e) => setEReward1(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">2nd Reward (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={eReward2}
                    onChange={(e) => setEReward2(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">3rd Reward (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={eReward3}
                    onChange={(e) => setEReward3(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">MVP Reward (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={eRewardMvp}
                    onChange={(e) => setERewardMvp(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>

                {/* Additional Prize Slots (4th, 5th, 6th... up to 10+ Places) */}
                <div className="lg:col-span-3 rounded-lg border border-white/[0.08] bg-[#090B11] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white text-xs">
                        Additional Prize Slots (4th, 5th, 6th... up to 10+ Places)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Add more winner positions beyond 3rd place with custom prize amounts.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = 4 + eExtraSplits.length;
                          const suffix = nextIdx === 4 ? '4th' : nextIdx === 5 ? '5th' : `${nextIdx}th`;
                          setEExtraSplits((prev) => [
                            ...prev,
                            { label: `${suffix} Place Prize`, amount: 0 },
                          ]);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded transition-colors"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add Prize Slot (#{4 + eExtraSplits.length})</span>
                      </button>
                      {eExtraSplits.length < 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const cur = [...eExtraSplits];
                            if (!cur.some((x) => x.label.includes('4th'))) cur.push({ label: '4th Place Prize', amount: 0 });
                            if (!cur.some((x) => x.label.includes('5th'))) cur.push({ label: '5th Place Prize', amount: 0 });
                            setEExtraSplits(cur);
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-300 border border-white/15 rounded hover:bg-white/5"
                        >
                          + Up to 5th Place
                        </button>
                      )}
                      {eExtraSplits.length < 7 && (
                        <button
                          type="button"
                          onClick={() => {
                            const cur = [...eExtraSplits];
                            for (let i = cur.length + 4; i <= 10; i++) {
                              const s = i === 4 ? '4th' : i === 5 ? '5th' : `${i}th`;
                              cur.push({ label: `${s} Place Prize`, amount: 0 });
                            }
                            setEExtraSplits(cur);
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-300 border border-white/15 rounded hover:bg-white/5"
                        >
                          + Up to 10th Place
                        </button>
                      )}
                    </div>
                  </div>

                  {eExtraSplits.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      {eExtraSplits.map((split, sIdx) => (
                        <div
                          key={sIdx}
                          className="flex items-center gap-2 rounded border border-white/[0.06] bg-[#0D1017] p-2"
                        >
                          <input
                            type="text"
                            value={split.label}
                            onChange={(e) =>
                              setEExtraSplits((prev) =>
                                prev.map((item, i) =>
                                  i === sIdx ? { ...item, label: e.target.value } : item
                                )
                              )
                            }
                            className="flex-1 rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-xs text-white"
                            placeholder="Prize Title (e.g. 4th Place Prize)"
                          />
                          <input
                            type="number"
                            min={0}
                            value={split.amount}
                            onChange={(e) =>
                              setEExtraSplits((prev) =>
                                prev.map((item, i) =>
                                  i === sIdx ? { ...item, amount: Number(e.target.value) } : item
                                )
                              )
                            }
                            className="w-24 rounded border border-white/15 bg-[#06070B] px-2.5 py-1 font-mono text-xs text-white"
                            placeholder="Amount (₹)"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEExtraSplits((prev) => prev.filter((_, i) => i !== sIdx))
                            }
                            className="p-1 text-slate-400 hover:text-red-400 border border-white/10 rounded"
                            title="Remove Slot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Kill Point Value</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={eKillPts}
                    onChange={(e) => setEKillPts(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-slate-400 mb-1">Payment Instructions</label>
                  <input
                    type="text"
                    value={ePayInstr}
                    onChange={(e) => setEPayInstr(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Tournament Start Time</label>
                  <input
                    type="datetime-local"
                    value={eStartTime}
                    onChange={(e) => setEStartTime(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Registration Open Time</label>
                  <input
                    type="datetime-local"
                    value={eRegOpenAt}
                    onChange={(e) => setERegOpenAt(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Registration Closing Time</label>
                  <input
                    type="datetime-local"
                    value={eRegCloseAt}
                    onChange={(e) => setERegCloseAt(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Room Publish Time</label>
                  <input
                    type="datetime-local"
                    value={eRoomPublishAt}
                    onChange={(e) => setERoomPublishAt(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  disabled={savingTour}
                  onClick={() => setEditingTour(null)}
                  className="px-3.5 py-1.5 rounded border border-white/15 text-slate-300 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTour}
                  className="px-4 py-1.5 rounded font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] disabled:opacity-50"
                >
                  {savingTour ? 'Saving...' : 'Save Changes & Sync Countdown'}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* Reauthentication Modal for Sensitive Actions */}
      {reauthOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => (!reauthSubmitting && !googleReauthBusy ? setReauthOpen(false) : undefined)}
          >
            <div
              className="w-full max-w-md rounded-xl border border-[#A855F7]/45 bg-[#0D1017] p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-[#A855F7]" />
                <h3 className="font-display text-2xl font-bold text-white">
                  Reauthenticate Administrator
                </h3>
              </div>
              <p className="text-xs text-slate-400">
                Confirm your Administrator credentials to unlock sensitive actions (wallet funding, payouts, winner credits, deletions, or security settings).
              </p>
              {reauthError && (
                <div className="rounded border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300 space-y-2">
                  <p>{reauthError}</p>
                  {reauthPopupBlocked && (
                    isInsideIframe() ? (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block px-3 py-1 rounded bg-[#00D4FF] text-[#06070B] font-bold text-[11px]"
                      >
                        Open BOOYAH ARENA in Full Tab for Google Sign-In
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void adminReauthenticateRedirect()}
                        className="px-3 py-1 rounded bg-[#00D4FF] text-[#06070B] font-bold text-[11px]"
                      >
                        Reauthenticate via Google Redirect
                      </button>
                    )
                  )}
                </div>
              )}

              {admin?.isOwner && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={reauthSubmitting || googleReauthBusy}
                    onClick={() => void handleGoogleReauth()}
                    className="w-full py-2.5 px-4 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md disabled:opacity-60"
                  >
                    {googleReauthBusy
                      ? 'Verifying Owner Google Sign-In...'
                      : 'Reauthenticate via Owner Firebase Google Sign-In'}
                  </button>
                  {admin?.hasPassword === false && (
                    <p className="text-[11px] text-[#00D4FF]/90">
                      This Owner account is secured with Google Sign-In (no local password configured).
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={handleReauthSubmit} className="space-y-3 pt-2 border-t border-white/[0.08]">
                <input
                  type="password"
                  required
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder="Enter your administrator password"
                  className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReauthOpen(false)}
                    className="px-3.5 py-1.5 text-xs text-slate-300 border border-white/15 rounded-md"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reauthSubmitting || googleReauthBusy}
                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md disabled:opacity-60"
                  >
                    {reauthSubmitting ? 'Verifying...' : 'Confirm Password'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Screenshot Inspection Modal */}
      {previewImg &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-6"
            onClick={() => setPreviewImg(null)}
          >
            <img
              src={previewImg}
              alt="Submitted match proof"
              className="max-h-[85vh] max-w-full rounded-lg border border-white/20"
            />
          </div>,
          document.body
        )}

      {/* Format-Aware Match Completion Result Publisher Modal */}
      <MatchCompletionModal
        isOpen={Boolean(completionCtx)}
        tournament={completionCtx?.tournament || null}
        match={completionCtx?.match || null}
        allMatches={data.matches}
        registrations={data.registrations}
        existingResults={data.results}
        onClose={() => setCompletionCtx(null)}
        onNotify={notifyAction}
        onError={handleAdminError}
      />
    </div>
  );
}
