import {
  LayoutDashboard,
  LogOut,
  Menu,
  UserCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

export type PageView =
  | 'home'
  | 'tournaments'
  | 'sponsor_matches'
  | 'leaderboards'
  | 'dashboard'
  | 'contact_support'
  | 'tournament_detail';

interface NavbarProps {
  activeView: PageView;
  onNavigate: (view: PageView) => void;
  onOpenMenu: () => void;
  onOpenProfile?: () => void;
}

const PC_NAV_LINKS: { id: PageView; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'sponsor_matches', label: 'Sponsors' },
  { id: 'leaderboards', label: 'Leaderboards' },
  { id: 'contact_support', label: 'Support' },
];

export function Navbar({ activeView, onNavigate, onOpenMenu, onOpenProfile }: NavbarProps) {
  const { user, logout, openAuthModal } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#06070B]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-2.5">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="group flex items-center gap-2 text-left whitespace-nowrap shrink-0 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D4FF] rounded"
        >
          <motion.svg
            width="24"
            height="24"
            viewBox="0 0 32 32"
            fill="none"
            className="shrink-0"
            initial={{ rotate: -6, opacity: 0.9 }}
            animate={{ rotate: 0, opacity: 1 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            <path
              d="M16 2L28 8.5V23.5L16 30L4 23.5V8.5L16 2Z"
              stroke="#00D4FF"
              strokeWidth="1.75"
              className="group-hover:stroke-[#A855F7] transition-colors duration-200"
            />
            <motion.path
              d="M16 7.5L22.5 16L16 24.5L9.5 16L16 7.5Z"
              fill="#00D4FF"
              fillOpacity="0.22"
              stroke="#A855F7"
              strokeWidth="1.5"
              animate={{ scale: [1, 1.06, 1] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              style={{ transformOrigin: '16px 16px' }}
            />
            <path d="M16 12L18.5 16L16 20L13.5 16L16 12Z" fill="#00D4FF" />
          </motion.svg>
          <span className="font-display text-base sm:text-xl font-extrabold tracking-tight text-white">
            BOOYAH <span className="text-[#00D4FF]">ARENA</span>
          </span>
        </button>

        {/* Zone 2 (PC Desktop Only): Direct Top Navigation Links */}
        <nav
          aria-label="Desktop primary navigation"
          className="hidden lg:flex items-center gap-1 min-w-0"
        >
          {PC_NAV_LINKS.map((item) => {
            const isActive =
              activeView === item.id ||
              (item.id === 'tournaments' && activeView === 'tournament_detail');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/35'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Player Actions Only */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'dashboard'
                    ? 'border-[#00D4FF] bg-[#00D4FF] text-[#06070B]'
                    : 'border-[#00D4FF]/45 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 text-[#00D4FF]'
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Dashboard</span>
              </button>

              {onOpenProfile && (
                <button
                  type="button"
                  onClick={onOpenProfile}
                  title="Account Profile"
                  className="hidden lg:inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 bg-[#0D1017] hover:border-[#A855F7] text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap shrink-0 max-w-[150px]"
                >
                  <UserCircle className="h-3.5 w-3.5 text-[#A855F7] shrink-0" />
                  <span className="truncate">{user.ign}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  logout();
                  if (activeView === 'dashboard') onNavigate('home');
                }}
                aria-label="Player Sign Out"
                title="Sign Out"
                className="hidden lg:inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-300 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="inline-flex items-center justify-center px-3 py-1.5 text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}

          <PWAInstallButton variant="compact" />

          <button
            type="button"
            aria-label="Open Menu"
            onClick={onOpenMenu}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white border border-white/15 bg-[#0D1017] hover:border-[#00D4FF] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Menu className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#00D4FF]" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>
    </header>
  );
}
