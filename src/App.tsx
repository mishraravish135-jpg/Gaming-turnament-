import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Gamepad2,
  History,
  Home,
  LayoutDashboard,
  LifeBuoy,
  Shuffle,
  Star,
  Ticket,
  Trophy,
  UserCircle,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiFetch, formatDateTime, formatINR } from './lib/api';
import { subscribePublicOverview } from './lib/firestoreStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar, type PageView } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { ProfileModal } from './components/ProfileModal';
import { HomeView, type OverviewData } from './components/HomeView';
import { TournamentsView } from './components/TournamentsView';
import { SponsorMatchesView } from './components/SponsorMatchesView';
import { LeaderboardsView } from './components/LeaderboardsView';
import { TournamentDetailView } from './components/TournamentDetailView';
import { PlayerDashboardView } from './components/PlayerDashboardView';
import { ContactSupportView } from './components/ContactSupportView';
import { SquadRegistrationModal } from './components/SquadRegistrationModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import type { Team, Tournament } from './types';

function resolveInitialPathState(): { initialView: PageView; tid: string | null } {
  const params = new URLSearchParams(window.location.search);
  const tid = params.get('t');
  if (tid) return { initialView: 'tournament_detail', tid };
  return { initialView: 'home', tid: null };
}

function ArenaShell() {
  const { user, authModalOpen, openAuthModal } = useAuth();
  const initialRoute = resolveInitialPathState();
  const [view, setView] = useState<PageView>(initialRoute.initialView);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(initialRoute.tid);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<'matches' | 'pairings' | 'leaderboard' | 'slots' | 'rules'>('matches');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickModal, setQuickModal] = useState<'rules' | 'history' | null>(null);
  const [quickSquadTarget, setQuickSquadTarget] = useState<{
    tournament: Tournament;
    slotNumber?: number;
  } | null>(null);
  const [pendingJoinTarget, setPendingJoinTarget] = useState<{
    tournament: Tournament;
    slotNumber?: number;
  } | null>(null);
  const [savedTeams, setSavedTeams] = useState<Team[]>([]);

  const loadOverview = useCallback(() => {
    // Public overview state stays synchronized via subscribePublicOverview real-time listeners.
  }, []);

  useEffect(() => {
    const unsubPublic = subscribePublicOverview(
      (liveData) => {
        setOverview(liveData);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    const handlePopState = () => {
      const next = resolveInitialPathState();
      setSelectedTournamentId(next.tid);
      setView(next.initialView);
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      unsubPublic();
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen && !quickModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (quickModal) setQuickModal(null);
        else if (menuOpen) setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, quickModal]);

  useEffect(() => {
    if (!authModalOpen && !user && pendingJoinTarget) {
      setPendingJoinTarget(null);
    }
  }, [authModalOpen, user, pendingJoinTarget]);

  useEffect(() => {
    if (!user || !pendingJoinTarget) return;
    const target = pendingJoinTarget;
    setPendingJoinTarget(null);
    let active = true;
    apiFetch<{ teams: Team[] }>('/api/teams')
      .then((res) => {
        if (active) setSavedTeams(res.teams || []);
      })
      .catch(() => {
        if (active) setSavedTeams([]);
      })
      .finally(() => {
        if (active) setQuickSquadTarget(target);
      });
    return () => {
      active = false;
    };
  }, [user, pendingJoinTarget]);

  const handleJoinTournament = async (tournament: Tournament, slotNumber?: number) => {
    if (tournament.status !== 'Upcoming') {
      handleSelectTournament(tournament.id, slotNumber);
      return;
    }
    if (!user) {
      setPendingJoinTarget({ tournament, slotNumber });
      openAuthModal('login');
      return;
    }
    try {
      const res = await apiFetch<{ teams: Team[] }>('/api/teams');
      setSavedTeams(res.teams || []);
    } catch {
      setSavedTeams([]);
    }
    setQuickSquadTarget({ tournament, slotNumber });
  };

  const handleSelectTournament = (
    id: string,
    slotNumber?: number,
    tab: 'matches' | 'pairings' | 'leaderboard' | 'slots' | 'rules' = 'matches'
  ) => {
    setSelectedTournamentId(id);
    setSelectedSlot(slotNumber ?? null);
    setDetailTab(slotNumber ? 'slots' : tab);
    setView('tournament_detail');
    window.history.pushState(null, '', `/?t=${encodeURIComponent(id)}`);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (nextView: PageView) => {
    if (window.location.pathname !== '/' || window.location.search) {
      window.history.pushState(null, '', '/');
    }
    setView(nextView);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const primaryTour =
    overview?.tournaments.find((t) => t.status === 'Live') ||
    overview?.tournaments.find((t) => t.status === 'Upcoming') ||
    overview?.tournaments[0];

  const isEmergencyShutdown = Boolean(overview?.systemStatus?.emergencyShutdown);

  if (isEmergencyShutdown) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#06070B] text-slate-100 px-4 py-10">
        <div className="w-full max-w-lg rounded-xl border border-red-500/35 bg-[#0D1017] p-6 sm:p-8 text-center space-y-5">
          <div className="mx-auto h-12 w-12 rounded-lg border border-red-500/35 bg-red-500/10 flex items-center justify-center text-red-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              ARENA TEMPORARILY PAUSED
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed break-words">
              {overview?.systemStatus?.shutdownMessage ||
                'BOOYAH ARENA operations are temporarily paused. Public access and registrations will resume shortly.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#06070B] text-slate-100 overflow-x-clip">
      <Navbar
        activeView={view}
        onNavigate={handleNavigate}
        onOpenMenu={() => setMenuOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />

      {(overview?.systemStatus?.emergencyLockdown || overview?.systemStatus?.maintenanceMode) && (
        <div className="border-b border-amber-500/40 bg-amber-950/35 text-amber-200 px-4 py-2.5 text-xs">
          <div className="mx-auto max-w-[1360px] flex items-center justify-center gap-2 text-center">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="font-medium break-words">
              {overview?.systemStatus?.emergencyLockdown
                ? overview?.systemStatus?.lockdownReason ||
                  'Emergency System Lockdown is active. New registrations and player updates are temporarily paused.'
                : 'Scheduled Maintenance is active. Public registrations and room unlocks are temporarily paused.'}
            </span>
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${view}-${selectedTournamentId || ''}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {view === 'home' && (
              <HomeView
                overview={overview}
                loading={loading}
                onSelectTournament={(id, slotNum) => handleSelectTournament(id, slotNum)}
                onJoinTournament={(tour, slotNum) => void handleJoinTournament(tour, slotNum)}
                onBrowseTournaments={() => handleNavigate('tournaments')}
                onOpenLeaderboards={() => handleNavigate('leaderboards')}
                onOpenSponsorMatches={() => handleNavigate('sponsor_matches')}
              />
            )}

            {view === 'tournaments' && (
              <TournamentsView
                tournaments={overview?.tournaments || []}
                gameModules={overview?.gameModules || []}
                adsenseSettings={overview?.adsenseSettings}
                onSelectTournament={(id) => handleSelectTournament(id)}
                onJoinTournament={(tour) => void handleJoinTournament(tour)}
              />
            )}

            {view === 'sponsor_matches' && (
              <SponsorMatchesView
                sponsorMatches={overview?.sponsorMatches || []}
                onSelectTournament={(id) => handleSelectTournament(id)}
                onBack={() => handleNavigate('home')}
              />
            )}

            {view === 'leaderboards' && (
              <LeaderboardsView
                tournaments={overview?.tournaments || []}
                topPlayers={overview?.topPlayers || []}
                matchHistory={overview?.matchHistory || []}
                allRegistrations={overview?.allRegistrations || []}
                historicalRankings={overview?.historicalRankings}
                onSelectTournament={(id) => handleSelectTournament(id)}
              />
            )}

            {view === 'tournament_detail' && selectedTournamentId && (
              <TournamentDetailView
                tournamentId={selectedTournamentId}
                initialSlot={selectedSlot}
                initialTab={detailTab}
                onBack={() => handleNavigate('tournaments')}
                onRefreshGlobal={loadOverview}
              />
            )}

            {view === 'dashboard' && (
              <PlayerDashboardView onSelectTournament={(id) => handleSelectTournament(id)} />
            )}

            {view === 'contact_support' && (
              <ContactSupportView
                supportSettings={overview?.supportSettings}
                onOpenDashboardSupport={() => {
                  if (user) {
                    handleNavigate('dashboard');
                  } else {
                    openAuthModal('login');
                  }
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-white/[0.08] bg-[#06070B] py-5 pb-20 lg:pb-6">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <span className="font-display text-sm font-bold text-white">BOOYAH ARENA</span>
            <span aria-hidden="true">·</span>
            <span>Free Fire Competitive Tournament Operations</span>
          </div>
          <p className="text-[11px] text-slate-500">
            © {new Date().getFullYear()} BOOYAH ARENA. All rights reserved.
          </p>
        </div>
      </footer>

      {/* Mobile-Adaptive Compact Bottom Navigation Bar (Hidden on PC lg:+) */}
      {!menuOpen && !quickModal && !profileOpen && !authModalOpen && !quickSquadTarget && (
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#06070B]/95 backdrop-blur-md px-1 py-1.5"
        >
          <div className="mx-auto max-w-md grid grid-cols-5 gap-1">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                view === 'home' ? 'text-[#00D4FF] bg-[#00D4FF]/10' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Home className="h-4 w-4" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('tournaments')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                view === 'tournaments' || view === 'tournament_detail'
                  ? 'text-[#00D4FF] bg-[#00D4FF]/10'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Gamepad2 className="h-4 w-4" />
              <span>Matches</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('leaderboards')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                view === 'leaderboards' ? 'text-[#00D4FF] bg-[#00D4FF]/10' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Award className="h-4 w-4" />
              <span>Ranks</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (user) handleNavigate('dashboard');
                else openAuthModal('login');
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                view === 'dashboard' ? 'text-[#00D4FF] bg-[#00D4FF]/10' : 'text-slate-400 hover:text-white'
              }`}
            >
              {user ? (
                <LayoutDashboard className="h-4 w-4" />
              ) : (
                <UserCircle className="h-4 w-4" />
              )}
              <span>{user ? 'Dashboard' : 'Sign In'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('contact_support')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                view === 'contact_support' ? 'text-[#00D4FF] bg-[#00D4FF]/10' : 'text-slate-400 hover:text-white'
              }`}
            >
              <LifeBuoy className="h-4 w-4" />
              <span>Support</span>
            </button>
          </div>
        </nav>
      )}

      {/* ONE UNIFIED MENU SYSTEM: ALL PAGES OPEN FROM HERE */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex justify-end"
          onClick={() => setMenuOpen(false)}
        >
          <aside
            className="w-80 max-w-full h-full bg-[#090B12] border-l border-white/10 p-6 flex flex-col justify-between shadow-2xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-white/[0.08] mb-5">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-[#00D4FF]/15 border border-[#00D4FF]/35 flex items-center justify-center text-[#00D4FF]">
                    <Gamepad2 className="h-4 w-4" />
                  </div>
                  <span className="font-display text-lg font-bold text-white uppercase tracking-wide">
                    BOOYAH MENU
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close Menu"
                  className="p-1.5 rounded-md border border-white/10 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleNavigate('home')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-bold uppercase tracking-wider transition-colors ${
                    view === 'home'
                      ? 'border-[#00D4FF] bg-[#00D4FF]/10 text-white'
                      : 'border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/50 text-slate-200'
                  }`}
                >
                  <Home className="h-4 w-4 text-[#00D4FF]" />
                  <span>Home</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('tournaments')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-bold uppercase tracking-wider transition-colors ${
                    view === 'tournaments'
                      ? 'border-[#00D4FF] bg-[#00D4FF]/10 text-white'
                      : 'border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/50 text-slate-200'
                  }`}
                >
                  <Gamepad2 className="h-4 w-4 text-[#00D4FF]" />
                  <span>All Tournaments</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('sponsor_matches')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-bold uppercase tracking-wider transition-colors ${
                    view === 'sponsor_matches'
                      ? 'border-[#00D4FF] bg-[#00D4FF]/10 text-white'
                      : 'border-white/[0.08] bg-[#0D1017] hover:border-[#A855F7]/50 text-slate-200'
                  }`}
                >
                  <Star className="h-4 w-4 text-[#A855F7]" />
                  <span>Sponsor Matches</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('leaderboards')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-bold uppercase tracking-wider transition-colors ${
                    view === 'leaderboards'
                      ? 'border-[#00D4FF] bg-[#00D4FF]/10 text-white'
                      : 'border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/50 text-slate-200'
                  }`}
                >
                  <Award className="h-4 w-4 text-[#A855F7]" />
                  <span>Leaderboards & MVP</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (primaryTour) handleSelectTournament(primaryTour.id, undefined, 'slots');
                    else handleNavigate('tournaments');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/50 text-left text-xs font-bold uppercase tracking-wider text-slate-200 transition-colors"
                >
                  <Ticket className="h-4 w-4 text-[#00D4FF]" />
                  <span>Book Slot Status</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (primaryTour) handleSelectTournament(primaryTour.id, undefined, 'pairings');
                    else handleNavigate('tournaments');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-[#0D1017] hover:border-[#A855F7]/50 text-left text-xs font-bold uppercase tracking-wider text-slate-200 transition-colors"
                >
                  <Shuffle className="h-4 w-4 text-amber-400" />
                  <span>Auto Match Pairings</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (primaryTour) handleSelectTournament(primaryTour.id, undefined, 'pairings');
                    else handleNavigate('tournaments');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-[#0D1017] hover:border-emerald-400/50 text-left text-xs font-bold uppercase tracking-wider text-slate-200 transition-colors"
                >
                  <Trophy className="h-4 w-4 text-emerald-400" />
                  <span>Knockout Bracket</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setQuickModal('history');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-[#0D1017] hover:border-[#A855F7]/50 text-left text-xs font-bold uppercase tracking-wider text-slate-200 transition-colors"
                >
                  <History className="h-4 w-4 text-[#A855F7]" />
                  <span>Match History</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setQuickModal('rules');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-[#0D1017] hover:border-amber-400/50 text-left text-xs font-bold uppercase tracking-wider text-slate-200 transition-colors"
                >
                  <BookOpen className="h-4 w-4 text-amber-400" />
                  <span>Rules & Regulations</span>
                </button>

                {user && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('dashboard')}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-bold uppercase tracking-wider transition-colors ${
                      view === 'dashboard'
                        ? 'border-[#00D4FF] bg-[#00D4FF]/10 text-white'
                        : 'border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/50 text-slate-200'
                    }`}
                  >
                    <LayoutDashboard className="h-4 w-4 text-[#00D4FF]" />
                    <span>Player Dashboard</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    if (user) setProfileOpen(true);
                    else openAuthModal('login');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-[#0D1017] hover:border-[#A855F7]/50 text-left text-xs font-bold uppercase tracking-wider text-slate-200 transition-colors"
                >
                  <UserCircle className="h-4 w-4 text-[#A855F7]" />
                  <span>{user ? 'My Profile Account' : 'Player Sign In'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('contact_support')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-xs font-bold uppercase tracking-wider transition-colors ${
                    view === 'contact_support'
                      ? 'border-[#00D4FF] bg-[#00D4FF]/10 text-white'
                      : 'border-white/[0.08] bg-[#0D1017] hover:border-[#00D4FF]/50 text-slate-200'
                  }`}
                >
                  <LifeBuoy className="h-4 w-4 text-[#00D4FF]" />
                  <span>Contact Support</span>
                </button>

                <PWAInstallButton
                  variant="menu"
                  onActionComplete={() => setMenuOpen(false)}
                />
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-white/[0.08] text-center">
              <p className="text-[11px] font-mono uppercase tracking-widest text-slate-500">
                Booyah Arena · Anti-Rigging System
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Quick Rules / Match History Modals from Menu */}
      {quickModal === 'rules' && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setQuickModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-amber-500/40 bg-[#0B0D14] p-6 relative space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setQuickModal(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="font-display text-2xl font-bold text-white uppercase">
              Rules & Fair-Play Regulations
            </h3>
            <div className="space-y-2.5 text-xs text-slate-300">
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                01. Mobile devices only. Emulators, scripts, or third-party triggers result in instant permanent suspension.
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                02. All registered players must enter with their exact registered Free Fire UID matching their Booyah ID.
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                03. Match pairings are randomized automatically using blind cryptographic shuffling — neither Admin nor players can select opponents.
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3">
                04. End-of-match scoreboard screenshot is mandatory for kill & placement point verification.
              </div>
            </div>
          </div>
        </div>
      )}

      {quickModal === 'history' && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setQuickModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#A855F7]/40 bg-[#0B0D14] p-6 relative space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setQuickModal(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="font-display text-2xl font-bold text-white uppercase">
              Completed Match Archives
            </h3>
            {overview?.featuredWinners?.length ? (
              <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                {overview.featuredWinners.map((fw) => (
                  <div
                    key={fw.tournamentId}
                    className="rounded-lg border border-white/[0.08] bg-[#06070B] p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-base font-bold text-white truncate">
                        {fw.tournamentTitle}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Match Completed: <span className="text-slate-300 font-mono">{formatDateTime(fw.completedAt)}</span>
                      </p>
                      <p className="text-xs text-slate-300 mt-1">
                        Champion / Winner:{' '}
                        <span className="text-[#00D4FF] font-semibold">
                          {fw.topThree[0]?.teamName || 'Official Winner'}
                        </span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickModal(null);
                          handleSelectTournament(fw.tournamentId);
                        }}
                        className="px-3 py-1.5 rounded text-xs font-semibold text-white bg-[#A855F7]/20 border border-[#A855F7]/40 hover:bg-[#A855F7]/30 transition-colors"
                      >
                        Inspect Standings
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No completed tournament archives yet.</p>
            )}
          </div>
        </div>
      )}

      <AuthModal />
      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        onOpenDashboard={() => handleNavigate('dashboard')}
      />
      {quickSquadTarget && (
        <SquadRegistrationModal
          open={true}
          tournament={quickSquadTarget.tournament}
          paymentSettings={overview?.paymentSettings}
          availableSlots={(() => {
            const taken = new Set(
              (overview?.slotBoard || [])
                .filter(
                  (s) =>
                    s.tournamentId === quickSquadTarget.tournament.id &&
                    s.status !== 'Cancelled' &&
                    s.status !== 'Waitlisted'
                )
                .map((s) => s.slotNumber)
            );
            return Array.from(
              { length: quickSquadTarget.tournament.maxSlots },
              (_, i) => i + 1
            ).filter((n) => !taken.has(n));
          })()}
          initialPreferredSlot={quickSquadTarget.slotNumber ?? null}
          savedTeams={savedTeams}
          onClose={() => setQuickSquadTarget(null)}
          onRegistered={() => {
            void loadOverview();
          }}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ArenaShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
