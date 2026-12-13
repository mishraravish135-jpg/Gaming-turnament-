import type {
  AdSenseSettings,
  AdminAccountInfo,
  AdminFundingRecord,
  AdminMatch,
  AdminSectionId,
  AdminSettingsInfo,
  Announcement,
  AuditLog,
  BracketMatch,
  Dispute,
  FinancialDispute,
  FinancialReconciliationSummary,
  GameModuleConfig,
  HistoricalRankingAuditData,
  MatchHistoryEntry,
  MatchPairing,
  MatchResult,
  MatchWinningAllocation,
  Payment,
  PaymentSettings,
  PlayerCreatedTournament,
  PlayerIdentity,
  PlayerTournamentInvitation,
  PlayerTournamentPayment,
  PlayerTournamentRegistration,
  PlayerTournamentRequest,
  PlayerTournamentResult,
  RefundRequest,
  Registration,
  RegistrationTrendEntry,
  SponsorMatch,
  SupportSettings,
  SupportTicket,
  SystemStatusBanner,
  Team,
  Tournament,
  TrashRecord,
  User,
  WalletAccount,
  WalletFraudAlert,
  WalletIdentityHistoryEntry,
  WalletTransaction,
  WithdrawalRequest,
} from '../../types';

export interface DuplicateUtrGroup {
  transactionRef: string;
  count: number;
  paymentIds: string[];
  totalAmount: number;
}

export interface UnpaidWinningReportItem {
  matchId: string;
  matchCode: string;
  matchTitle: string;
  tournamentId: string;
  tournamentTitle: string;
  userId: string;
  booyahId: string;
  playerIgn: string;
  awardedAmount: number;
  allocatedToWithdrawalAmount: number;
  externallyPaidAmount: number;
  remainingUnwithdrawnAmount: number;
  creditStatus: string;
  confirmedAt: string;
}

export interface UnpaidWinningReportSummary {
  totalMatchesWithUnpaidWinnings: number;
  totalUnwithdrawnAmount: number;
  items: UnpaidWinningReportItem[];
}

export interface AdminOverviewData {
  stats: {
    totalPlayers: number;
    suspendedPlayers: number;
    totalTournaments: number;
    upcomingTournaments: number;
    liveTournaments: number;
    liveMatches: number;
    completedMatches: number;
    pendingRegistrations: number;
    verifiedRegistrations: number;
    confirmedSquads?: number;
    availableSlots?: number;
    totalRegistrations?: number;
    totalSponsorMatches?: number;
    liveSponsorMatches?: number;
    pendingResults: number;
    pendingPayments: number;
    openDisputes: number;
    openTickets: number;
    verifiedRevenue: number;
  };
  players: User[];
  playerIdentities?: PlayerIdentity[];
  wallets?: WalletAccount[];
  adminFundings?: AdminFundingRecord[];
  matchWinningAllocations?: MatchWinningAllocation[];
  financialDisputes?: FinancialDispute[];
  walletFraudAlerts?: WalletFraudAlert[];
  walletIdentityHistory?: WalletIdentityHistoryEntry[];
  unpaidWinningReport?: UnpaidWinningReportSummary;
  tournaments: Tournament[];
  allTournaments?: Tournament[];
  matches: AdminMatch[];
  allMatches?: AdminMatch[];
  registrations: Registration[];
  allRegistrations?: Registration[];
  results: MatchResult[];
  unresolvedCompletedMatches?: AdminMatch[];
  matchHistory?: MatchHistoryEntry[];
  trashRecords?: TrashRecord[];
  payments: Payment[];
  refundRequests?: RefundRequest[];
  withdrawalRequests?: WithdrawalRequest[];
  walletTransactions?: WalletTransaction[];
  financialReconciliation?: FinancialReconciliationSummary;
  duplicateUtrGroups?: DuplicateUtrGroup[];
  disputes: Dispute[];
  tickets: SupportTicket[];
  teams: Team[];
  announcements: Announcement[];
  matchPairings?: MatchPairing[];
  bracketMatches?: BracketMatch[];
  sponsorMatches?: SponsorMatch[];
  playerTournamentRequests?: PlayerTournamentRequest[];
  playerCreatedTournaments?: PlayerCreatedTournament[];
  playerTournamentRegistrations?: PlayerTournamentRegistration[];
  playerTournamentInvitations?: PlayerTournamentInvitation[];
  playerTournamentPayments?: PlayerTournamentPayment[];
  playerTournamentResults?: PlayerTournamentResult[];
  registrationTrends?: RegistrationTrendEntry[];
  auditLogs: AuditLog[];
  settings?: AdminSettingsInfo;
  supportSettings?: SupportSettings;
  paymentSettings?: PaymentSettings;
  adsenseSettings?: AdSenseSettings;
  gameModules?: GameModuleConfig[];
  admins?: AdminAccountInfo[];
  systemStatus?: SystemStatusBanner;
  historicalRankingAudit?: HistoricalRankingAuditData;
  tournamentRoomCredentials?: Record<
    string,
    {
      tournamentId: string;
      roomId: string;
      roomPassword: string;
      roomStatus: 'Unpublished' | 'Scheduled' | 'Published';
      roomPublishAt: string | null;
      hasCredentialsSet: boolean;
      updatedAt?: string;
      publishedBy?: string;
    }
  >;
}

export type AdminIconKey =
  | 'security'
  | 'admins'
  | 'tournaments'
  | 'slots'
  | 'room'
  | 'pricing'
  | 'matches'
  | 'head_to_head'
  | 'bracket'
  | 'sponsor'
  | 'results'
  | 'payments'
  | 'wallet_withdrawal_mgmt'
  | 'players'
  | 'comms'
  | 'reports'
  | 'ai'
  | 'audit'
  | 'other'
  | 'rules'
  | 'player_verification'
  | 'pending_payments'
  | 'verified_payments'
  | 'slot_management'
  | 'contact_support'
  | 'upi_settings'
  | 'qr_management'
  | 'confirmed_teams'
  | 'adsense_multigame_health'
  | 'registration_records'
  | 'trash_records';

export interface AdminSectionMeta {
  id: AdminSectionId;
  title: string;
  iconKey: AdminIconKey;
}

export const ADMIN_SECTIONS: AdminSectionMeta[] = [
  { id: '01', title: 'Security & Access Control', iconKey: 'security' },
  { id: '02', title: 'Authorized Administrators', iconKey: 'admins' },
  { id: '03', title: 'Tournament Management', iconKey: 'tournaments' },
  { id: '04', title: 'Slot Booking & Registration', iconKey: 'slots' },
  { id: '05', title: 'Room ID & Password Security', iconKey: 'room' },
  { id: '06', title: 'Prize Pool & Pricing Control', iconKey: 'pricing' },
  { id: '07', title: 'Match Management', iconKey: 'matches' },
  { id: '08', title: 'Results & Leaderboard', iconKey: 'results' },
  { id: '09', title: 'Payments & Transactions', iconKey: 'payments' },
  { id: '10', title: 'Player Management', iconKey: 'players' },
  { id: '11', title: 'Notifications & Announcements', iconKey: 'comms' },
  { id: '12', title: 'Reports & Analytics', iconKey: 'reports' },
  { id: '13', title: 'Admin Audit Log', iconKey: 'audit' },
  { id: '14', title: 'Other Access & Additional Controls', iconKey: 'other' },
  { id: '15', title: 'Tournament Rules Management', iconKey: 'rules' },
];

export interface AdminAccordionItemMeta {
  displayId: string;
  key: string;
  rbacSection: AdminSectionId;
  title: string;
  iconKey: AdminIconKey;
}

export const ADMIN_ACCORDION_ITEMS: AdminAccordionItemMeta[] = [
  { displayId: '01', key: 'tournaments', rbacSection: '03', title: 'Tournament Management', iconKey: 'tournaments' },
  { displayId: '02', key: 'registrations', rbacSection: '04', title: 'Squad Registrations', iconKey: 'slots' },
  { displayId: '03', key: 'player_verification', rbacSection: '04', title: 'Player Verification', iconKey: 'player_verification' },
  { displayId: '04', key: 'pending_payments', rbacSection: '09', title: 'Pending Payments', iconKey: 'pending_payments' },
  { displayId: '05', key: 'verified_payments', rbacSection: '09', title: 'Verified Payments', iconKey: 'verified_payments' },
  { displayId: '06', key: 'slot_management', rbacSection: '04', title: 'Slot Management', iconKey: 'slot_management' },
  { displayId: '07', key: 'contact_support', rbacSection: '14', title: 'Contact Support Settings', iconKey: 'contact_support' },
  { displayId: '08', key: 'upi_settings', rbacSection: '06', title: 'UPI Payment Settings', iconKey: 'upi_settings' },
  { displayId: '09', key: 'qr_management', rbacSection: '09', title: 'QR Code Management', iconKey: 'qr_management' },
  { displayId: '10', key: 'confirmed_teams', rbacSection: '04', title: 'Confirmed Teams', iconKey: 'confirmed_teams' },
  { displayId: '11', key: 'room_security', rbacSection: '05', title: 'Room ID & Password Security', iconKey: 'room' },
  { displayId: '12', key: 'pricing', rbacSection: '06', title: 'Prize Pool & Pricing Control', iconKey: 'pricing' },
  { displayId: '13', key: 'matches', rbacSection: '07', title: 'Match Management', iconKey: 'matches' },
  { displayId: '14', key: 'brackets', rbacSection: '07', title: 'Tournament Bracket Management', iconKey: 'bracket' },
  { displayId: '15', key: 'sponsor_matches', rbacSection: '03', title: 'Sponsor & Promotion Matches', iconKey: 'sponsor' },
  { displayId: '16', key: 'results', rbacSection: '08', title: 'Results & Leaderboard', iconKey: 'results' },
  { displayId: '17', key: 'payments_ledger', rbacSection: '09', title: 'All Payments & Refund Ledger', iconKey: 'payments' },
  { displayId: '18', key: 'players', rbacSection: '10', title: 'Player Management', iconKey: 'players' },
  { displayId: '19', key: 'comms', rbacSection: '11', title: 'Notifications & Announcements', iconKey: 'comms' },
  { displayId: '20', key: 'reports', rbacSection: '12', title: 'Reports & Analytics', iconKey: 'reports' },
  { displayId: '21', key: 'ai_intelligence', rbacSection: '12', title: 'BOOYAH ARENA AI Ecosystem & Guardian', iconKey: 'ai' },
  { displayId: '22', key: 'rules', rbacSection: '15', title: 'Tournament Rules Management', iconKey: 'rules' },
  { displayId: '23', key: 'audit', rbacSection: '13', title: 'Admin Audit Log', iconKey: 'audit' },
  { displayId: '24', key: 'security', rbacSection: '01', title: 'Security & Access Control', iconKey: 'security' },
  { displayId: '25', key: 'admins', rbacSection: '02', title: 'Authorized Administrators', iconKey: 'admins' },
  { displayId: '26', key: 'other', rbacSection: '14', title: 'Support Tickets, Disputes & Extensions', iconKey: 'other' },
  { displayId: '27', key: 'wallet_withdrawal_mgmt', rbacSection: '09', title: 'Wallet Management — Player Wallet & Payouts', iconKey: 'wallet_withdrawal_mgmt' },
  { displayId: '28', key: 'adsense_multigame_health', rbacSection: '01', title: 'Google AdSense, Multi-Game & Project Health', iconKey: 'adsense_multigame_health' },
  { displayId: '29', key: 'match_history', rbacSection: '07', title: 'Match History — Completed Matches, Squads, Payments & Verification', iconKey: 'audit' },
  { displayId: '30', key: 'registration_records', rbacSection: '04', title: 'Player & Team Registration Records', iconKey: 'registration_records' },
  { displayId: '31', key: 'trash_records', rbacSection: '01', title: 'Trash & Deleted Records', iconKey: 'trash_records' },
  { displayId: '32', key: 'head_to_head', rbacSection: '07', title: 'Head-to-Head Match / Direct Winner Declaration', iconKey: 'head_to_head' },
  { displayId: '33', key: 'player_tournament_requests', rbacSection: '03', title: 'Player Created Tournament Requests', iconKey: 'tournaments' },
];

export const BANNER_PRESETS = [
  { label: 'Bermuda Tactical', url: '/src/assets/images/map_bermuda_tactical_1795014633740.jpg' },
  { label: 'Esports Arena Stage', url: '/src/assets/images/hero_esports_arena_1795014632070.jpg' },
  { label: 'Championship Trophy', url: '/src/assets/images/trophy_booyah_championship_1795014633810.jpg' },
];

export function canAccessSection(admin: AdminAccountInfo | null, sectionId: AdminSectionId): boolean {
  if (!admin || !admin.active || admin.status === 'suspended' || admin.status === 'revoked') {
    return false;
  }
  if (admin.isOwner) return true;
  if (!Array.isArray(admin.permissions)) {
    // Legacy Sub-Admin records without explicit permissions fallback cleanly to default non-owner operational sections
    return ['03', '04', '05', '07', '08', '11', '12'].includes(sectionId);
  }
  return admin.permissions.includes(sectionId);
}

export function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}
