import React from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Coins,
  Database,
  GitBranch,
  Globe,
  Grid2x2,
  History,
  KeyRound,
  Landmark,
  Lock,
  Megaphone,
  PhoneCall,
  QrCode,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Star,
  Swords,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { AdminAccordionItemMeta, AdminIconKey } from './adminTypes';

const SECTION_ICONS: Record<AdminIconKey, React.ComponentType<{ className?: string }>> = {
  security: ShieldCheck,
  admins: UserCheck,
  tournaments: Trophy,
  slots: ClipboardList,
  room: KeyRound,
  pricing: Coins,
  matches: Swords,
  head_to_head: Swords,
  bracket: GitBranch,
  sponsor: Star,
  results: Award,
  payments: Wallet,
  wallet_withdrawal_mgmt: Landmark,
  players: Users,
  comms: Megaphone,
  reports: BarChart3,
  ai: Sparkles,
  audit: History,
  other: SlidersHorizontal,
  rules: ScrollText,
  player_verification: UserCheck,
  pending_payments: Clock,
  verified_payments: CheckCircle2,
  slot_management: Grid2x2,
  contact_support: PhoneCall,
  upi_settings: Smartphone,
  qr_management: QrCode,
  confirmed_teams: ShieldCheck,
  adsense_multigame_health: Globe,
  registration_records: Database,
  trash_records: Trash2,
};

interface AccordionSectionProps {
  meta: AdminAccordionItemMeta;
  isOpen: boolean;
  hasAccess: boolean;
  badgeText?: string;
  onToggle: (key: string) => void;
  children: React.ReactNode;
}

export function AccordionSection({
  meta,
  isOpen,
  hasAccess,
  badgeText,
  onToggle,
  children,
}: AccordionSectionProps) {
  const Icon = SECTION_ICONS[meta.iconKey];

  return (
    <section
      aria-labelledby={`admin-acc-header-${meta.key}`}
      className={`rounded-xl border transition-colors ${
        isOpen
          ? 'border-[#00D4FF]/45 bg-[#0D1017]'
          : 'border-white/[0.08] bg-[#0D1017] hover:border-white/20'
      } ${!hasAccess ? 'opacity-65' : ''}`}
    >
      <button
        id={`admin-acc-header-${meta.key}`}
        type="button"
        aria-expanded={isOpen}
        aria-controls={`admin-acc-panel-${meta.key}`}
        onClick={() => onToggle(meta.key)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00D4FF]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`font-mono text-xs sm:text-sm font-bold tabular-nums shrink-0 ${
              isOpen ? 'text-[#00D4FF]' : 'text-[#A855F7]'
            }`}
          >
            {meta.displayId}.
          </span>
          <Icon
            className={`h-4 w-4 shrink-0 ${
              !hasAccess ? 'text-slate-500' : isOpen ? 'text-[#00D4FF]' : 'text-slate-300'
            }`}
          />
          <span className="font-display text-lg sm:text-xl font-bold tracking-wide text-white truncate">
            {meta.title}
          </span>
          {badgeText && hasAccess && (
            <span className="hidden sm:inline-block font-mono text-[11px] font-semibold text-[#00D4FF] bg-[#00D4FF]/10 border border-[#00D4FF]/25 rounded px-2 py-0.5 shrink-0">
              {badgeText}
            </span>
          )}
        </div>

        <span className="shrink-0 text-slate-400">
          {!hasAccess ? (
            <Lock className="h-4 w-4 text-red-400" aria-label="Locked" />
          ) : isOpen ? (
            <ChevronDown className="h-4 w-4 text-[#00D4FF]" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </span>
      </button>

      {isOpen && hasAccess && (
        <div
          id={`admin-acc-panel-${meta.key}`}
          className="border-t border-white/[0.08] bg-[#090B10]/50 px-4 py-5 sm:px-6 sm:py-6"
        >
          {children}
        </div>
      )}
    </section>
  );
}
