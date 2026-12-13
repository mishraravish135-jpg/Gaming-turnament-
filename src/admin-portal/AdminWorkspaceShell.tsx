import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CheckCircle2,
  Coins,
  Crown,
  Database,
  FileText,
  Gamepad2,
  GitBranch,
  History,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  LogOut,
  Menu,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
  Swords,
} from 'lucide-react';
import { useAdminAuth } from './AdminAuthContext';
import { AdminPWAInstallButton } from './AdminPWAInstallButton';
import { AdminApiError, adminApiFetch, fileToCompressedBase64, formatINR } from '../lib/api';
import { isInsideIframe } from '../lib/firebase';
import { uploadAdminMedia } from '../lib/firebaseStorage';
import { subscribeAdminWorkspace } from '../lib/firestoreStore';
import type {
  AdminAccountInfo,
  AdminMatch,
  AdminSectionId,
  ExtraRewardSplit,
  Tournament,
  TournamentMode,
} from '../types';
import {
  ADMIN_ACCORDION_ITEMS,
  canAccessSection,
  toDatetimeLocalValue,
  type AdminOverviewData,
} from '../components/admin/adminTypes';
import {
  Section01SecurityControl,
  Section02AuthorizedAdmins,
} from '../components/admin/SectionsSecurityAdmins';
import {
  Section03TournamentManagement,
  Section04SlotBookingRegistration,
  Section05RoomSecurity,
  Section06PrizePoolPricing,
  normalizeBannerUrl,
} from '../components/admin/SectionsTournamentsSlotsPricing';
import {
  Section07MatchManagement,
  Section08ResultsLeaderboard,
  Section09PaymentsTransactions,
} from '../components/admin/SectionsMatchesResultsPayments';
import {
  Section10PlayerManagement,
  Section11NotificationsAnnouncements,
  Section12ReportsAnalytics,
  Section13AdminAuditLog,
  Section14OtherControls,
} from '../components/admin/SectionsPlayersCommsReportsAuditOther';
import { Section15TournamentRules } from '../components/admin/Section15TournamentRules';
import {
  SectionConfirmedTeams,
  SectionContactSupportSettings,
  SectionPaymentsQueue,
  SectionPlayerVerification,
  SectionQrCodeManagement,
  SectionSlotManagement,
  SectionUpiPaymentSettings,
} from '../components/admin/SectionsVerificationSupportUpi';
import { SectionBracketManagement } from '../components/admin/SectionBracketManagement';
import { SectionSponsorMatches } from '../components/admin/SectionSponsorMatches';
import { SectionAiIntelligence } from '../components/admin/SectionAiIntelligence';
import { SectionWalletWithdrawalManagement } from '../components/admin/SectionWalletWithdrawalManagement';
import { SectionAdSenseManagement } from '../components/admin/SectionAdSenseManagement';
import { SectionMatchHistoryArchive } from '../components/admin/SectionMatchHistoryArchive';
import { SectionHeadToHeadMatches } from '../components/admin/SectionHeadToHeadMatches';
import { SectionRegistrationRecords } from '../components/admin/SectionRegistrationRecords';
import { SectionTrashRecords } from '../components/admin/SectionTrashRecords';
import { SectionPlayerTournamentRequests } from '../components/admin/SectionPlayerTournamentRequests';
import { MatchCompletionModal } from '../components/admin/MatchCompletionModal';

type NavCategory =
  | 'Command'
  | 'Tournaments & Matches'
  | 'Registrations & Players'
  | 'Finance & Payouts'
  | 'AI, Support & Security';

interface SidebarNavItem {
  key: string;
  title: string;
  category: NavCategory;
  rbacSection?: AdminSectionId;
  ownerPreferred?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const SIDEBAR_ITEMS: SidebarNavItem[] = [
  { key: 'overview', title: 'Executive Overview', category: 'Command', icon: LayoutDashboard },
  { key: 'security', title: 'Owner Control Center', category: 'Command', rbacSection: '01', ownerPreferred: true, icon: Crown },
  { key: 'admins', title: 'Admins & Staff RBAC', category: 'Command', rbacSection: '02', ownerPreferred: true, icon: ShieldCheck },
  { key: 'adsense_multigame_health', title: 'AdSense, Games & Health', category: 'Command', rbacSection: '01', icon: Database },

  { key: 'tournaments', title: 'Tournament Management', category: 'Tournaments & Matches', rbacSection: '03', icon: Trophy },
  { key: 'player_tournament_requests', title: 'Player Created Tournament Requests', category: 'Tournaments & Matches', rbacSection: '03', icon: Sparkles },
  { key: 'matches', title: 'Match Management', category: 'Tournaments & Matches', rbacSection: '07', icon: Gamepad2 },
  { key: 'head_to_head', title: 'Head-to-Head Arena (1v1–8v8)', category: 'Tournaments & Matches', rbacSection: '07', icon: Swords },
  { key: 'brackets', title: 'Tournament Brackets', category: 'Tournaments & Matches', rbacSection: '07', icon: GitBranch },
  { key: 'sponsor_matches', title: 'Sponsor & Promo Matches', category: 'Tournaments & Matches', rbacSection: '03', icon: Sparkles },
  { key: 'room_security', title: 'Room ID & Password', category: 'Tournaments & Matches', rbacSection: '05', icon: Lock },
  { key: 'results', title: 'Results & Leaderboard', category: 'Tournaments & Matches', rbacSection: '08', icon: Award },
  { key: 'match_history', title: 'Match History Archive', category: 'Tournaments & Matches', rbacSection: '07', icon: History },
  { key: 'rules', title: 'Tournament Rules', category: 'Tournaments & Matches', rbacSection: '15', icon: BookOpen },

  { key: 'registrations', title: 'Squad Registrations', category: 'Registrations & Players', rbacSection: '04', icon: FileText },
  { key: 'registration_records', title: 'Player & Team Records', category: 'Registrations & Players', rbacSection: '04', icon: Database },
  { key: 'trash_records', title: 'Trash & Deleted Records', category: 'Registrations & Players', rbacSection: '01', icon: Trash2 },
  { key: 'player_verification', title: 'Player Verification', category: 'Registrations & Players', rbacSection: '04', icon: UserCheck },
  { key: 'slot_management', title: 'Slot Management', category: 'Registrations & Players', rbacSection: '04', icon: Ticket },
  { key: 'confirmed_teams', title: 'Confirmed Teams', category: 'Registrations & Players', rbacSection: '04', icon: Users },
  { key: 'players', title: 'Player Management', category: 'Registrations & Players', rbacSection: '10', icon: Users },

  { key: 'pending_payments', title: 'Pending Payments', category: 'Finance & Payouts', rbacSection: '09', icon: Coins },
  { key: 'verified_payments', title: 'Verified Payments', category: 'Finance & Payouts', rbacSection: '09', icon: CheckCircle2 },
  { key: 'wallet_withdrawal_mgmt', title: 'Withdrawal & Wallets', category: 'Finance & Payouts', rbacSection: '09', icon: Wallet },
  { key: 'payments_ledger', title: 'All Payments & Refunds', category: 'Finance & Payouts', rbacSection: '09', icon: Coins },
  { key: 'pricing', title: 'Prize Pool & Pricing', category: 'Finance & Payouts', rbacSection: '06', icon: SlidersHorizontal },
  { key: 'upi_settings', title: 'UPI Payment Settings', category: 'Finance & Payouts', rbacSection: '06', icon: Coins },
  { key: 'qr_management', title: 'QR Code Management', category: 'Finance & Payouts', rbacSection: '09', icon: QrCode },

  { key: 'ai_intelligence', title: 'AI Ecosystem & Guardian', category: 'AI, Support & Security', rbacSection: '12', icon: Bot },
  { key: 'comms', title: 'Notifications & Alerts', category: 'AI, Support & Security', rbacSection: '11', icon: Bell },
  { key: 'reports', title: 'Reports & Analytics', category: 'AI, Support & Security', rbacSection: '12', icon: BarChart3 },
  { key: 'contact_support', title: 'Contact Support', category: 'AI, Support & Security', rbacSection: '14', icon: LifeBuoy },
  { key: 'other', title: 'Tickets & Disputes', category: 'AI, Support & Security', rbacSection: '14', icon: LifeBuoy },
  { key: 'audit', title: 'Security & Audit Logs', category: 'AI, Support & Security', rbacSection: '13', icon: ShieldAlert },
];

const NAV_CATEGORIES: NavCategory[] = [
  'Command',
  'Tournaments & Matches',
  'Registrations & Players',
  'Finance & Payouts',
  'AI, Support & Security',
];

interface AdminSidebarProps {
  admin: AdminAccountInfo;
  activeKey: string;
  sidebarFilter: string;
  onFilterChange: (val: string) => void;
  filteredItems: SidebarNavItem[];
  getBadgeCount: (key: string) => string | undefined;
  onSelectSection: (key: string) => void;
  onCloseMobile?: () => void;
  onLogout: () => void;
}

const AdminSidebar = React.memo(function AdminSidebar({
  admin,
  activeKey,
  sidebarFilter,
  onFilterChange,
  filteredItems,
  getBadgeCount,
  onSelectSection,
  onCloseMobile,
  onLogout,
}: AdminSidebarProps) {
  return (
    <div className="flex flex-col h-full max-h-[100dvh] bg-[#090B11] text-slate-200 overflow-hidden">
      <div className="shrink-0 px-4 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-[#FF6B00]/15 border border-[#FF6B00]/45 flex items-center justify-center text-[#FF6B00] shrink-0">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-base font-extrabold tracking-tight text-white truncate">
              BOOYAH <span className="text-[#FF6B00]">ADMIN</span>
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {admin.isOwner ? 'Project Owner' : 'Authorized Staff'}
            </p>
          </div>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close Sidebar"
            className="lg:hidden p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="shrink-0 p-3 border-b border-white/[0.06]">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={sidebarFilter}
            onChange={(e) => onFilterChange(e.target.value)}
            placeholder="Filter departments..."
            className="w-full rounded-lg border border-white/10 bg-[#06070B] pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#FF6B00] focus:outline-none"
          />
        </div>
      </div>

      <nav
        aria-label="Admin Departments"
        className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-5"
      >
        {NAV_CATEGORIES.map((category) => {
          const items = filteredItems.filter((i) => i.category === category);
          if (items.length === 0) return null;
          return (
            <div key={category} className="space-y-1">
              <p className="px-2.5 text-[11px] font-semibold text-slate-500">{category}</p>
              {items.map((item) => {
                const Icon = item.icon;
                const isActive = activeKey === item.key;
                const badge = getBadgeCount(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectSection(item.key)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-lg text-xs font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-[#FF6B00] text-[#06070B] font-bold'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#06070B]' : 'text-[#FF6B00]'}`} />
                      <span className="truncate">{item.title}</span>
                    </span>
                    {badge && (
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          isActive ? 'text-[#06070B]' : 'text-[#FF6B00]'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
        {filteredItems.length === 0 && (
          <div className="px-3 py-8 text-center text-xs text-slate-500 font-mono">
            No Departments Found
          </div>
        )}
      </nav>

      <div className="shrink-0 p-3 border-t border-white/[0.08] space-y-2 text-xs bg-[#090B11]">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-white/10 bg-[#06070B] hover:border-[#FF6B00]/50 text-slate-300 hover:text-white transition-colors"
        >
          <span>Open Player Website</span>
          <ArrowUpRight className="h-3.5 w-3.5 text-[#FF6B00]" />
        </a>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-300 font-semibold transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out Admin</span>
        </button>
      </div>
    </div>
  );
});

export function AdminWorkspaceShell() {
  const {
    admin,
    adminSession,
    firebaseStatus,
    refreshFirebaseStatus,
    redirectFeedback,
    clearRedirectFeedback,
    adminReauthenticate,
    adminReauthenticateWithGoogle,
    adminReauthenticateRedirect,
    adminLogout,
  } = useAdminAuth();

  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeKey, setActiveKey] = useState<string>('overview');
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedTourId, setSelectedTourId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sessionRemaining, setSessionRemaining] = useState<string>('--:--');

  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthPopupBlocked, setReauthPopupBlocked] = useState(false);
  const [reauthSubmitting, setReauthSubmitting] = useState(false);
  const [googleReauthBusy, setGoogleReauthBusy] = useState(false);

  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [completionCtx, setCompletionCtx] = useState<{
    tournament: Tournament;
    match?: AdminMatch | null;
  } | null>(null);

  // Edit Tournament Modal State
  const [editingTour, setEditingTour] = useState<Tournament | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eDescription, setEDescription] = useState('');
  const [eMode, setEMode] = useState<TournamentMode>('Squad');
  const [eGameMode, setEGameMode] = useState<'Battle Royale' | 'Clash Squad' | 'Lone Wolf'>('Battle Royale');
  const [eMap, setEMap] = useState<Tournament['map']>('Bermuda');
  const [eBannerUrl, setEBannerUrl] = useState('');
  const [eBannerUploading, setEBannerUploading] = useState(false);
  const [eEntryType, setEEntryType] = useState<'Free' | 'Paid'>('Free');
  const [eEntryFee, setEEntryFee] = useState('0');
  const [ePrizePool, setEPrizePool] = useState('0');
  const [eReward1, setEReward1] = useState('0');
  const [eReward2, setEReward2] = useState('0');
  const [eReward3, setEReward3] = useState('0');
  const [eWinnerPrize, setEWinnerPrize] = useState('0');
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
          void adminLogout();
          return;
        }
      }
      setErr(e instanceof Error ? e.message : fallback);
    },
    [adminLogout]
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
      (loadErr) => {
        setLoading(false);
        handleAdminError(loadErr, 'Real-time admin synchronization failed.');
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
      const hasTourResults = data.results.some((r) => r.tournamentId === t.id && r.status === 'Verified');
      const hasKillPublished = tourMatches.some((m) => Boolean(m.killResultsPublished));
      const hasDeclared =
        Boolean(t.declaredWinners) || tourMatches.some((m) => m.winnerAnnouncement?.status === 'Declared');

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
              : 'Booyah / Placement Tournament Completed · Select winners & publish',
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

  if (!admin) return null;

  const notifyAction = (text: string) => {
    setErr(null);
    setMsg(text);
  };

  const selectSection = (key: string) => {
    const item = SIDEBAR_ITEMS.find((s) => s.key === key);
    if (!item) return;
    if (item.rbacSection && !canAccessSection(admin, item.rbacSection)) {
      setErr(`Access denied: "${item.title}" requires Admin permission ${item.rbacSection}.`);
      return;
    }
    setErr(null);
    setActiveKey(key);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jumpToRbacSection = (sectionId: AdminSectionId) => {
    const firstMatch = ADMIN_ACCORDION_ITEMS.find((s) => s.rbacSection === sectionId);
    if (firstMatch && canAccessSection(admin, sectionId)) {
      selectSection(firstMatch.key);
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
    setEWinnerPrize(String(t.winnerPrize ?? t.prizeDistribution?.winnerPrize ?? 0));
    setEExtraSplits(
      Array.isArray(t.prizeDistribution?.extra) ? t.prizeDistribution.extra.map((x) => ({ ...x })) : []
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
          notifyAction('Banner uploaded successfully.');
          setEBannerUploading(false);
          return;
        }
      } catch {
        // fallback to compressed base64
      }
      const b64 = await fileToCompressedBase64(file);
      setEBannerUrl(b64);
      notifyAction('Banner processed and ready.');
    } catch (uploadErr) {
      handleAdminError(uploadErr, 'Failed to process banner file.');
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
        .map((x) => ({ label: String(x.label || '').trim(), amount: Math.max(0, Number(x.amount || 0)) }))
        .filter((x) => x.label.length > 0 && x.amount > 0);
      await adminApiFetch(`/api/admin/tournaments/${editingTour.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: eTitle.trim(),
          description: eDescription.trim(),
          mode: eMode,
          gameMode: eGameMode,
          map: eMap,
          bannerUrl: normalizeBannerUrl(eBannerUrl) || editingTour.bannerUrl,
          entryType: eEntryType,
          entryFee: eEntryType === 'Free' ? 0 : Number(eEntryFee),
          prizePool: Number(ePrizePool),
          prizeDistribution: {
            first: Number(eReward1 || 0),
            second: Number(eReward2 || 0),
            third: Number(eReward3 || 0),
            winnerPrize: Number(eWinnerPrize || 0),
            mvp: Number(editingTour.prizeDistribution?.mvp || 0),
            ...(cleanedExtra.length > 0 ? { extra: cleanedExtra } : {}),
          },
          winnerPrize: Number(eWinnerPrize || 0),
          paymentInstructions: ePayInstr.trim(),
          maxSlots: Number(eMaxSlots),
          startTime: eStartTime ? new Date(eStartTime).toISOString() : editingTour.startTime,
          registrationOpenAt: eRegOpenAt ? new Date(eRegOpenAt).toISOString() : undefined,
          registrationDeadline: eRegCloseAt ? new Date(eRegCloseAt).toISOString() : undefined,
          roomPublishAt: eRoomPublishAt ? new Date(eRoomPublishAt).toISOString() : undefined,
          killPointValue: Number(eKillPts || 1),
        }),
      });
      setEditingTour(null);
      notifyAction('Tournament updated across Player Website and Admin Portal.');
    } catch (saveErr) {
      handleAdminError(saveErr, 'Failed to save tournament updates.');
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
      setMsg('Password reauthenticated. Sensitive actions unlocked.');
    } catch (reErr) {
      setReauthError(reErr instanceof Error ? reErr.message : 'Reauthentication failed.');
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
    } catch (gErr) {
      if ((gErr as { code?: string })?.code === 'auth/popup-blocked') {
        setReauthPopupBlocked(true);
      }
      setReauthError(gErr instanceof Error ? gErr.message : 'Google reauthentication failed.');
    } finally {
      setGoogleReauthBusy(false);
    }
  };

  const getBadgeCount = (key: string): string | undefined => {
    if (!data) return undefined;
    switch (key) {
      case 'player_verification': {
        const c = data.registrations.filter(
          (r) => r.status !== 'Cancelled' && (r.playerVerificationStatus || 'PENDING') === 'PENDING'
        ).length;
        return c > 0 ? String(c) : undefined;
      }
      case 'pending_payments':
        return data.stats.pendingPayments > 0 ? String(data.stats.pendingPayments) : undefined;
      case 'results': {
        const c = data.stats.pendingResults + unpublishedCompletedItems.length;
        return c > 0 ? String(c) : undefined;
      }
      case 'wallet_withdrawal_mgmt': {
        const c = (data.withdrawalRequests || []).filter(
          (w) => w.status === 'Pending' || w.status === 'Under Review' || w.status === 'Approved'
        ).length;
        return c > 0 ? String(c) : undefined;
      }
      case 'other': {
        const c = data.stats.openTickets + data.stats.openDisputes;
        return c > 0 ? String(c) : undefined;
      }
      case 'player_tournament_requests': {
        const c =
          (data.playerTournamentRequests || []).filter(
            (r) => r.status === 'Pending' || r.status === 'Changes Requested'
          ).length +
          (data.playerTournamentPayments || []).filter((p) => p.status === 'Pending').length;
        return c > 0 ? String(c) : undefined;
      }
      default:
        return undefined;
    }
  };

  const filteredSidebarItems = useMemo(() => {
    const q = sidebarFilter.trim().toLowerCase();
    return SIDEBAR_ITEMS.filter((item) => {
      if (item.rbacSection && !canAccessSection(admin, item.rbacSection)) return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    });
  }, [admin, sidebarFilter]);

  const activeMeta = SIDEBAR_ITEMS.find((i) => i.key === activeKey) || SIDEBAR_ITEMS[0];

  const renderOverview = () => {
    if (!data) return null;
    const pendingWithdrawals = (data.withdrawalRequests || []).filter(
      (w) => w.status === 'Pending' || w.status === 'Under Review'
    ).length;
    const pendingVerify = data.registrations.filter(
      (r) => r.status !== 'Cancelled' && (r.playerVerificationStatus || 'PENDING') === 'PENDING'
    ).length;

    const kpis = [
      { label: 'Total Players', value: String(data.stats.totalPlayers), hint: `${data.stats.suspendedPlayers} suspended`, target: 'players' },
      { label: 'Active Tournaments', value: String(data.stats.totalTournaments), hint: `${data.stats.liveTournaments} live · ${data.stats.upcomingTournaments} upcoming`, target: 'tournaments' },
      { label: 'Pending Payments', value: String(data.stats.pendingPayments), hint: `Verified Revenue ${formatINR(data.stats.verifiedRevenue)}`, target: 'pending_payments' },
      { label: 'Pending Withdrawals', value: String(pendingWithdrawals), hint: `${pendingVerify} player verifications queued`, target: 'wallet_withdrawal_mgmt' },
    ];

    const quickModules = [
      { key: 'tournaments', title: 'Create & Manage Tournaments', desc: 'Configure slots, map, prize splits, and publishing.' },
      { key: 'pending_payments', title: 'Verify UTR & Entry Payments', desc: 'Approve or reject player payment proofs and allocate slots.' },
      { key: 'wallet_withdrawal_mgmt', title: 'Process Player Withdrawals', desc: 'Review payout requests and reconcile wallet ledgers.' },
      { key: 'results', title: 'Publish Results & Leaderboards', desc: 'Score matches, verify screenshots, and credit winners.' },
      { key: 'ai_intelligence', title: 'AI Ecosystem & Guardian', desc: 'Inspect automated security telemetry and guardian controls.' },
      { key: 'security', title: 'Owner Control Center', desc: 'Manage emergency locks, backups, and security policies.' },
    ];

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpis.map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => selectSection(kpi.target)}
              className="text-left rounded-xl border border-white/[0.08] bg-[#0C0F16] hover:border-[#FF6B00]/50 p-4 transition-colors"
            >
              <p className="text-xs text-slate-400">{kpi.label}</p>
              <p className="mt-1 font-display text-3xl font-bold text-white tabular-nums">{kpi.value}</p>
              <p className="mt-1 text-[11px] text-slate-400 truncate">{kpi.hint}</p>
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0C0F16] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Department Shortcuts</h2>
              <p className="text-xs text-slate-400">Jump directly into high-priority esports and financial workflows.</p>
            </div>
            <span className="text-xs font-mono text-[#FF6B00]">
              {admin.isOwner ? 'Owner Full Access' : 'Role-Scoped Access'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {quickModules
              .filter((m) => {
                const s = SIDEBAR_ITEMS.find((x) => x.key === m.key);
                return !s?.rbacSection || canAccessSection(admin, s.rbacSection);
              })
              .map((mod) => (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => selectSection(mod.key)}
                  className="text-left rounded-lg border border-white/[0.07] bg-[#07090E] hover:border-[#FF6B00]/45 p-3.5 transition-colors"
                >
                  <p className="text-sm font-semibold text-white">{mod.title}</p>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{mod.desc}</p>
                </button>
              ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0C0F16] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-white">Backend &amp; Firestore Synchronization</p>
            <p className="text-xs text-slate-400">
              {firebaseStatus.status === 'connected'
                ? `Connected to ${firebaseStatus.projectId} (${firebaseStatus.databaseId}) · ${data.tournaments.length} tournaments · ${data.registrations.length} registrations · ${data.auditLogs.length} audit entries.`
                : firebaseStatus.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshFirebaseStatus()}
            className="px-3.5 py-2 rounded-lg border border-white/15 bg-[#121722] hover:border-[#FF6B00]/50 text-xs font-semibold text-white transition-colors"
          >
            Test Firebase Connection
          </button>
        </div>
      </div>
    );
  };

  const renderSection = () => {
    if (!data) return null;
    switch (activeKey) {
      case 'overview':
        return renderOverview();
      case 'tournaments':
        return (
          <Section03TournamentManagement
            data={data}
            onEditTournament={openEditModal}
            onJumpToMatches={(tourId) => {
              setSelectedTourId(tourId);
              if (canAccessSection(admin, '07')) selectSection('matches');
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
        return <SectionPaymentsQueue data={data} mode="Pending" onNotify={notifyAction} onError={handleAdminError} />;
      case 'verified_payments':
        return <SectionPaymentsQueue data={data} mode="Verified" onNotify={notifyAction} onError={handleAdminError} />;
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
        return <SectionContactSupportSettings data={data} onNotify={notifyAction} onError={handleAdminError} />;
      case 'upi_settings':
        return <SectionUpiPaymentSettings data={data} onNotify={notifyAction} onError={handleAdminError} />;
      case 'qr_management':
        return <SectionQrCodeManagement data={data} onNotify={notifyAction} onError={handleAdminError} />;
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
              if (canAccessSection(admin, '05')) selectSection('room_security');
            }}
            onTriggerCompletionModal={(t, m) => setCompletionCtx({ tournament: t, match: m })}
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
            onOpenTournaments={() => selectSection('tournaments')}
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
        return <SectionSponsorMatches data={data} onNotify={notifyAction} onError={handleAdminError} />;
      case 'player_tournament_requests':
        return (
          <SectionPlayerTournamentRequests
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
        return <Section09PaymentsTransactions data={data} onNotify={notifyAction} onError={handleAdminError} />;
      case 'players':
        return <Section10PlayerManagement data={data} onNotify={notifyAction} onError={handleAdminError} />;
      case 'comms':
        return <Section11NotificationsAnnouncements data={data} onNotify={notifyAction} onError={handleAdminError} />;
      case 'reports':
        return <Section12ReportsAnalytics data={data} onNotify={notifyAction} onError={handleAdminError} />;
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
        return <Section02AuthorizedAdmins data={data} currentAdmin={admin} onNotify={notifyAction} onError={handleAdminError} />;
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
              if (canAccessSection(admin, '07')) selectSection('matches');
            }}
            onNotify={notifyAction}
            onError={handleAdminError}
          />
        );
      case 'adsense_multigame_health':
        return <SectionAdSenseManagement data={data} currentAdmin={admin} onNotify={notifyAction} onError={handleAdminError} />;
      case 'match_history':
        return <SectionMatchHistoryArchive data={data} onNotify={notifyAction} onError={handleAdminError} />;
      default:
        return renderOverview();
    }
  };

  const [orientationMode, setOrientationMode] = useState<'auto' | 'portrait' | 'landscape'>('auto');

  return (
    <div
      className={`min-h-screen bg-[#06070B] text-slate-100 flex ${
        orientationMode === 'portrait' ? 'flex-col max-w-md mx-auto border-x border-white/10' : ''
      } ${orientationMode === 'landscape' ? 'min-h-[100vw] lg:min-h-screen' : ''}`}
    >
      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden lg:block w-[272px] shrink-0 border-r border-white/[0.08] sticky top-0 h-screen">
        <AdminSidebar
          admin={admin}
          activeKey={activeKey}
          sidebarFilter={sidebarFilter}
          onFilterChange={setSidebarFilter}
          filteredItems={filteredSidebarItems}
          getBadgeCount={getBadgeCount}
          onSelectSection={selectSection}
          onLogout={() => void adminLogout()}
        />
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[95] bg-black/80 backdrop-blur-sm flex"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="w-[280px] max-w-[85vw] h-full border-r border-white/10" onClick={(e) => e.stopPropagation()}>
            <AdminSidebar
              admin={admin}
              activeKey={activeKey}
              sidebarFilter={sidebarFilter}
              onFilterChange={setSidebarFilter}
              filteredItems={filteredSidebarItems}
              getBadgeCount={getBadgeCount}
              onSelectSection={selectSection}
              onCloseMobile={() => setMobileNavOpen(false)}
              onLogout={() => void adminLogout()}
            />
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Breadcrumbs + Orientation Control + Primary Actions) */}
        <header className="sticky top-0 z-30 border-b border-[#D71920]/25 bg-[#0B0B0F]/95 backdrop-blur-md">
          <div className="px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open Navigation"
                className="lg:hidden p-2 rounded-lg border border-[#F59E0B]/35 bg-[#121218] text-white hover:border-[#D71920]"
              >
                <Menu className="h-4 w-4 text-[#F59E0B]" />
              </button>
              <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
                <span className="hidden sm:inline text-slate-500 whitespace-nowrap">BOOYAH Admin</span>
                <span className="hidden sm:inline text-slate-600">/</span>
                <span className="text-slate-200 font-semibold truncate">{activeMeta.title}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 text-xs">
              <AdminPWAInstallButton compact />
              <div className="hidden sm:flex items-center gap-1 bg-[#0C0F16] border border-white/10 rounded-lg px-2 py-1">
                <span className="text-[10px] text-slate-400">Layout:</span>
                <select
                  value={orientationMode}
                  onChange={(e) => setOrientationMode(e.target.value as 'auto' | 'portrait' | 'landscape')}
                  aria-label="Admin Layout Orientation"
                  className="bg-transparent text-white text-[11px] font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="auto" className="bg-[#06070B]">Auto</option>
                  <option value="portrait" className="bg-[#06070B]">Portrait</option>
                  <option value="landscape" className="bg-[#06070B]">Landscape</option>
                </select>
              </div>

              <span className="hidden md:inline font-mono text-slate-400 tabular-nums">
                {sessionRemaining}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReauthError(null);
                  setReauthOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D71920] hover:bg-[#B9141A] border border-[#F59E0B]/40 text-white font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span>Reauth</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1320px] w-full mx-auto space-y-5">
          {/* Header Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                {activeMeta.title}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                <span>{admin.displayName}</span>
                <span aria-hidden="true">·</span>
                <span>{admin.isOwner ? 'Project Owner (Full 01–15 Control)' : 'Authorized Admin / Staff'}</span>
                <span aria-hidden="true">·</span>
                <span className={firebaseStatus.status === 'connected' ? 'text-emerald-400' : 'text-amber-300'}>
                  {firebaseStatus.status === 'connected' ? 'Firestore Sync Active' : firebaseStatus.message}
                </span>
              </p>
            </div>
          </div>

          {/* Emergency / Lockdown Notice */}
          {(data?.settings?.emergencyShutdown || data?.settings?.emergencyLockdown) && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
                data.settings.emergencyShutdown
                  ? 'border-red-500/50 bg-red-950/30 text-red-200'
                  : 'border-amber-500/50 bg-amber-950/25 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span className="font-semibold break-words">
                  {data.settings.emergencyShutdown
                    ? `EMERGENCY SHUTDOWN ACTIVE: ${data.settings.shutdownMessage || 'Public player actions paused.'}`
                    : `SYSTEM LOCKDOWN ACTIVE: ${data.settings.lockdownReason || 'Staff access paused by Owner.'}`}
                </span>
              </div>
              {admin.isOwner && (
                <button
                  type="button"
                  onClick={() => selectSection('security')}
                  className="px-3 py-1.5 rounded-lg border border-white/20 bg-black/40 text-white font-semibold hover:border-[#FF6B00] shrink-0"
                >
                  Open Owner Control Center
                </button>
              )}
            </div>
          )}

          {/* Pending Results Reminder */}
          {unpublishedCompletedItems.length > 0 && (
            <div className="rounded-xl border border-amber-500/45 bg-[#151108] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{unpublishedCompletedItems.length} Completed Match / Tournament Result Pending</span>
                </span>
                <span className="text-[11px] font-mono text-amber-200/80">Action Required</span>
              </div>
              <div className="space-y-1.5">
                {unpublishedCompletedItems.slice(0, 3).map((item) => (
                  <div
                    key={item.key}
                    className="rounded-lg border border-amber-500/20 bg-[#06070B] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-amber-200/75 truncate">{item.subtitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCompletionCtx({ tournament: item.tournament, match: item.match })}
                      className="px-3 py-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#FB923C] text-[#06070B] font-bold text-[11px] shrink-0"
                    >
                      Publish Results
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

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

          {loading || !data ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="h-16 rounded-xl bg-[#0C0F16] border border-white/[0.08] animate-pulse" />
              ))}
            </div>
          ) : (
            renderSection()
          )}
        </main>
      </div>

      {/* Edit Tournament Modal */}
      {editingTour &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4"
            onClick={() => (!savingTour ? setEditingTour(null) : undefined)}
          >
            <div
              className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#FF6B00]/45 bg-[#0C0F16] p-4 sm:p-6 space-y-4"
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
                  <div className="lg:col-span-3 space-y-2 rounded-lg border border-white/[0.08] bg-[#07090E] p-3">
                    <div className="flex items-center justify-between">
                      <label className="text-slate-300 font-semibold">Tournament Banner Image</label>
                      {eBannerUrl && (
                        <button type="button" onClick={() => setEBannerUrl('')} className="text-[11px] text-red-400">
                          Remove banner
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-[#FF6B00]/50 bg-[#FF6B00]/10 hover:bg-[#FF6B00]/20 text-orange-300 text-xs font-medium cursor-pointer transition">
                        <Upload className="w-4 h-4 shrink-0" />
                        <span>{eBannerUploading ? 'Uploading...' : 'Upload Banner File'}</span>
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
                        placeholder="Or Direct Image URL"
                        value={eBannerUrl}
                        onChange={(e) => setEBannerUrl(e.target.value)}
                        onBlur={() => setEBannerUrl((prev) => normalizeBannerUrl(prev))}
                        className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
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
                    <label className="block text-slate-400 mb-1">Winner Prize (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={eWinnerPrize}
                      onChange={(e) => setEWinnerPrize(e.target.value)}
                      className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                    />
                  </div>
                  <div className="lg:col-span-3 rounded-lg border border-white/[0.08] bg-[#07090E] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-white text-xs">Additional Prize Slots (4th+ Places)</p>
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = 4 + eExtraSplits.length;
                          const suffix = nextIdx === 4 ? '4th' : nextIdx === 5 ? '5th' : `${nextIdx}th`;
                          setEExtraSplits((prev) => [...prev, { label: `${suffix} Place Prize`, amount: 0 }]);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#06070B] bg-[#FF6B00] hover:bg-[#FB923C] rounded"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add Prize Slot (#{4 + eExtraSplits.length})</span>
                      </button>
                    </div>
                    {eExtraSplits.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {eExtraSplits.map((split, sIdx) => (
                          <div key={sIdx} className="flex items-center gap-2 rounded border border-white/[0.06] bg-[#0C0F16] p-2">
                            <input
                              type="text"
                              value={split.label}
                              onChange={(e) =>
                                setEExtraSplits((prev) =>
                                  prev.map((item, i) => (i === sIdx ? { ...item, label: e.target.value } : item))
                                )
                              }
                              className="flex-1 rounded border border-white/15 bg-[#06070B] px-2.5 py-1 text-xs text-white"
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
                            />
                            <button
                              type="button"
                              onClick={() => setEExtraSplits((prev) => prev.filter((_, i) => i !== sIdx))}
                              className="p-1 text-slate-400 hover:text-red-400 border border-white/10 rounded"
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
                    <label className="block text-slate-400 mb-1">Start Time</label>
                    <input
                      type="datetime-local"
                      value={eStartTime}
                      onChange={(e) => setEStartTime(e.target.value)}
                      className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Registration Open</label>
                    <input
                      type="datetime-local"
                      value={eRegOpenAt}
                      onChange={(e) => setERegOpenAt(e.target.value)}
                      className="w-full rounded border border-white/15 bg-[#06070B] px-3 py-2 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Registration Close</label>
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
                    className="px-4 py-1.5 rounded font-bold text-[#06070B] bg-[#FF6B00] hover:bg-[#FB923C] disabled:opacity-50"
                  >
                    {savingTour ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Reauthentication Modal */}
      {reauthOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => (!reauthSubmitting && !googleReauthBusy ? setReauthOpen(false) : undefined)}
          >
            <div
              className="w-full max-w-md rounded-xl border border-[#FF6B00]/45 bg-[#0C0F16] p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-[#FF6B00]" />
                <h3 className="font-display text-2xl font-bold text-white">Reauthenticate Administrator</h3>
              </div>
              <p className="text-xs text-slate-400">
                Confirm credentials to unlock sensitive financial, payout, security, or deletion operations.
              </p>
              {reauthError && (
                <div className="rounded border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300 space-y-2">
                  <p>{reauthError}</p>
                  {reauthPopupBlocked &&
                    (isInsideIframe() ? (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '/admin-portal'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block px-3 py-1 rounded bg-[#FF6B00] text-[#06070B] font-bold text-[11px]"
                      >
                        Open Admin Portal in New Tab
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void adminReauthenticateRedirect()}
                        className="px-3 py-1 rounded bg-[#FF6B00] text-[#06070B] font-bold text-[11px]"
                      >
                        Reauthenticate via Google Redirect
                      </button>
                    ))}
                </div>
              )}

              {admin.isOwner && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={reauthSubmitting || googleReauthBusy}
                    onClick={() => void handleGoogleReauth()}
                    className="w-full py-2.5 px-4 text-xs font-bold text-[#06070B] bg-[#FF6B00] hover:bg-[#FB923C] rounded-lg disabled:opacity-60"
                  >
                    {googleReauthBusy
                      ? 'Verifying Owner Google Sign-In...'
                      : 'Reauthenticate via Owner Google Sign-In'}
                  </button>
                </div>
              )}

              <form onSubmit={handleReauthSubmit} className="space-y-3 pt-2 border-t border-white/[0.08]">
                <input
                  type="password"
                  required
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder="Enter your administrator password"
                  className="w-full rounded-lg border border-white/15 bg-[#06070B] px-3 py-2 text-sm text-white"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReauthOpen(false)}
                    className="px-3.5 py-1.5 text-xs text-slate-300 border border-white/15 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reauthSubmitting || googleReauthBusy}
                    className="px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#FF6B00] hover:bg-[#FB923C] rounded-lg disabled:opacity-60"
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
              referrerPolicy="no-referrer"
              className="max-h-[85vh] max-w-full rounded-lg border border-white/20"
            />
          </div>,
          document.body
        )}

      {/* Match Completion Modal */}
      <MatchCompletionModal
        isOpen={Boolean(completionCtx)}
        tournament={completionCtx?.tournament || null}
        match={completionCtx?.match || null}
        allMatches={data?.matches || []}
        registrations={data?.registrations || []}
        existingResults={data?.results || []}
        onClose={() => setCompletionCtx(null)}
        onNotify={notifyAction}
        onError={handleAdminError}
      />
    </div>
  );
}
