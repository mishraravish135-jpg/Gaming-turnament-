export type UserRole = 'player' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type TournamentMode = 'Solo' | 'Duo' | 'Squad';
export type EntryType = 'Free' | 'Paid';
export type TournamentStatus = 'Upcoming' | 'Live' | 'Paused' | 'Completed' | 'Cancelled';
export type MatchStatus =
  | 'Upcoming'
  | 'Room Details Published'
  | 'Live'
  | 'Completed'
  | 'Cancelled'
  | 'Scheduled'
  | 'Room Open'
  | 'In Progress'
  | 'Verifying'
  | 'Ready'
  | 'Running'
  | 'Result Pending'
  | 'Draw'
  | 'Disputed';
export type RegistrationStatus =
  | 'Pending Payment'
  | 'Pending Verification'
  | 'Confirmed'
  | 'Waitlisted'
  | 'Rejected'
  | 'Cancelled';
export type PaymentStatus = 'Free' | 'Pending' | 'Verified' | 'Rejected' | 'Refunded';
export type PlayerVerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';
export type VerificationTimerStatus = 'ACTIVE' | 'EXPIRED' | 'VERIFIED' | 'REJECTED';
export type ResultStatus = 'Pending' | 'Verified' | 'Rejected';
export type TieBreakerRule = 'wins' | 'kills' | 'bestPlacement' | 'earliestReg';

export type AdminSectionId =
  | '01'
  | '02'
  | '03'
  | '04'
  | '05'
  | '06'
  | '07'
  | '08'
  | '09'
  | '10'
  | '11'
  | '12'
  | '13'
  | '14'
  | '15';

export const ALL_ADMIN_SECTIONS: AdminSectionId[] = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
];

export type H2HMatchCategory = 'STANDARD' | 'HEAD_TO_HEAD';
export type H2HFormat = '1v1' | '2v2' | '3v3' | '4v4' | '5v5' | '6v6' | '7v7' | '8v8';

export interface H2HPlayerSlot {
  slotIndex: number;
  userId: string;
  booyahId?: string;
  ign: string;
  ffUid: string;
  registrationId?: string | null;
  teamName?: string | null;
  customShare?: number;
}

export interface H2HSideData {
  side: 'A' | 'B';
  teamName: string;
  captainUserId: string;
  registrationId?: string | null;
  players: H2HPlayerSlot[];
}

export interface H2HPayoutRecipient {
  userId: string;
  ign: string;
  ffUid: string;
  booyahId?: string;
  amount: number;
  walletTransactionId: string;
  creditedAt: string;
}

export const DEFAULT_SUB_ADMIN_SECTIONS: AdminSectionId[] = [
  '03',
  '04',
  '05',
  '07',
  '08',
  '11',
  '12',
];

export interface ExtraRewardSplit {
  label: string;
  amount: number;
}

export interface PlayerStats {
  matchesPlayed: number;
  wins: number;
  kills: number;
  totalPoints: number;
  mvpCount: number;
}

export interface User {
  id: string;
  booyahId: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: AccountStatus;
  ign: string;
  ffUid: string;
  avatarUrl: string;
  rankLevel: string;
  pointsBalance: number;
  walletBalance: number;
  walletId?: string;
  firebaseUid?: string | null;
  bgmiUid?: string;
  codmUid?: string;
  gameProfiles?: Record<string, { playerUid: string; ign: string; rankLevel?: string; level?: number }>;
  referralCode: string;
  referredBy: string | null;
  badges: string[];
  stats: PlayerStats;
  needsProfileCompletion?: boolean;
  profileVerification?: 'Pending' | 'Verified' | 'Rejected';
  profileVerificationNote?: string | null;
  lastDailyClaimAt: string | null;
  fcmToken?: string | null;
  fcmUpdatedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export interface TeamMember {
  userId: string;
  booyahId: string;
  ign: string;
  ffUid: string;
  role: 'Captain' | 'Player';
}

export interface Team {
  id: string;
  name: string;
  tag: string;
  inviteCode?: string;
  captainId: string;
  mode: 'Duo' | 'Squad';
  members: TeamMember[];
  createdAt: string;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
}

export interface DeclaredWinners {
  firstTeam: string;
  secondTeam?: string;
  thirdTeam?: string;
  mvpIgn?: string;
  placements?: Array<{
    rank?: number;
    label?: string;
    teamName?: string;
    prizeAmount?: number;
  }>;
  notes?: string;
  declaredAt: string;
}

export type TournamentRuleBlockKind = 'heading' | 'numbered' | 'bullet' | 'notice';

export interface TournamentRuleBlock {
  id: string;
  kind: TournamentRuleBlockKind;
  text: string;
  updatedAt?: string;
}

export interface TournamentRuleVersionEntry {
  version: number;
  action: 'created' | 'edited' | 'deleted_rule' | 'published' | 'unpublished' | 'saved';
  updatedBy: string;
  updatedById: string;
  updatedAt: string;
  published: boolean;
  requireAck: boolean;
  ruleBlocksSnapshot: TournamentRuleBlock[];
  richTextSnapshot: string;
  deletedRuleText?: string;
}

export interface RuleAcknowledgementRecord {
  id: string;
  tournamentId: string;
  userId: string;
  version: number;
  acceptedAt: string;
}

export interface Tournament {
  id: string;
  title: string;
  gameId?: string;
  gameTitle?: string;
  description?: string;
  mode: TournamentMode;
  gameMode?: 'Battle Royale' | 'Clash Squad' | 'Lone Wolf';
  entryType: EntryType;
  entryFee: number;
  prizePool: number;
  firstPrize?: number;
  secondPrize?: number;
  winnerPrize?: number;
  prizeDistribution: {
    first: number;
    second: number;
    third: number;
    mvp: number;
    winnerPrize?: number;
    extra?: ExtraRewardSplit[];
  };
  paymentInstructions?: string;
  maxSlots: number;
  map: 'Bermuda' | 'Purgatory' | 'Kalahari' | 'Alpine' | 'NeXTerra';
  status: TournamentStatus;
  published?: boolean;
  registrationClosed?: boolean;
  registrationOpenAt?: string;
  startTime: string;
  registrationDeadline: string;
  roomPublishAt?: string | null;
  roomUnlockAtMs?: number | null;
  roomId?: string;
  roomPassword?: string;
  roomStatus?: 'Unpublished' | 'Scheduled' | 'Published';
  hasCredentialsSet?: boolean;
  roomRevealMinutesBefore: number;
  killPointValue: number;
  winningType?: 'BOOYAH_BASED' | 'KILL_BASED';
  rewardPerKill?: number;
  specificMatchRules?: string;
  positionPoints: Record<string, number>;
  tieBreakers: TieBreakerRule[];
  rules: string[];
  rulesPublished?: boolean;
  rulesVersion?: number;
  rulesRequireAck?: boolean;
  rulesRichText?: string;
  ruleBlocks?: TournamentRuleBlock[];
  rulesUpdatedAt?: string;
  rulesUpdatedBy?: string;
  rulesHistory?: TournamentRuleVersionEntry[];
  featured: boolean;
  leaderboardPublished?: boolean;
  resultsPublished?: boolean;
  resultsPublishedAt?: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  declaredWinners?: DeclaredWinners | null;
  championTeam?: string | null;
  statusHistory?: Array<{
    timestamp: string;
    fromStatus: TournamentStatus;
    toStatus: TournamentStatus;
    actor: string;
    note?: string | null;
  }>;
  bannerUrl: string;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type BracketRound = 'Quarterfinals' | 'Semifinals' | 'Final' | 'ThirdPlace';

export interface BracketMatch {
  id: string;
  tournamentId: string;
  round: BracketRound;
  roundOrder: number;
  matchNumber: number;
  label: string;
  nextMatchId: string | null;
  nextSlot: 'A' | 'B' | null;
  teamARegId: string | null;
  teamAName: string;
  teamASeed: number | null;
  teamBRegId: string | null;
  teamBName: string;
  teamBSeed: number | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerRegId: string | null;
  winnerName: string | null;
  status: 'Pending' | 'Scheduled' | 'Live' | 'Completed';
  scheduledAt: string | null;
  updatedAt: string;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
}

export type SponsorType = 'Guild' | 'YouTuber' | 'Brand';

export interface SponsorMatch {
  id: string;
  title: string;
  sponsorName: string;
  sponsorType: SponsorType;
  sponsorHandle: string;
  sponsorDescription: string;
  sponsorLogoUrl: string;
  bannerLabel: string;
  instagramUrl: string;
  youtubeUrl: string;
  youtubeLiveUrl: string;
  isLive: boolean;
  attachedTournamentId: string | null;
  attachedTournamentTitle: string | null;
  scheduledAt: string;
  prizeInfo: string;
  published: boolean;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationTrendEntry {
  tournamentId: string;
  title: string;
  status: TournamentStatus;
  maxSlots: number;
  confirmedSquads: number;
  pendingSquads: number;
  availableSlots: number;
  fillPercent: number;
}

export interface MatchWinnerAnnouncement {
  tournamentName: string;
  matchId: string;
  matchCode: string;
  mode: TournamentMode;
  status: string;
  winnerName: string;
  winnerPlayerUid: string;
  winnerUserId: string;
  teamName: string;
  captainUid: string;
  winningAmount: number;
  beneficiaryMode: WinningBeneficiaryMode;
  confirmedAt: string;
  confirmedBy: string;
  winningCreditStatus: WinningAllocationStatus;
  allocationIds: string[];
  drawReason?: string | null;
  notes?: string | null;
}

export interface TournamentMatch {
  id: string;
  matchCode?: string;
  tournamentId: string;
  matchNumber: number;
  title: string;
  map: string;
  matchType?: string;
  scheduledAt: string;
  roomPublishAt?: string | null;
  status: MatchStatus;
  roomId: string;
  roomPassword: string;
  announcement: string;
  startedAt?: string | null;
  endedAt?: string | null;
  winnerAnnouncement?: MatchWinnerAnnouncement | null;
  finishedAt?: string | null;
  killResultsPublished?: boolean;
  killResultsPublishedAt?: string | null;
  killPublishDelayed?: boolean;
  resultsPublished?: boolean;
  resultsPublishedAt?: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  matchCategory?: H2HMatchCategory;
  h2hFormat?: H2HFormat | null;
  sideA?: H2HSideData | null;
  sideB?: H2HSideData | null;
  winnerPrize?: number;
  prizeDistributionRule?: WinningBeneficiaryMode;
  winningSide?: 'A' | 'B' | null;
  winnerDeclared?: boolean;
  winnerDeclaredAt?: string | null;
  winnerDeclaredBy?: string | null;
  payoutDistributed?: boolean;
  payoutDistributedAt?: string | null;
  payoutRecipients?: H2HPayoutRecipient[];
  rewardLockKey?: string | null;
  resultPublicationStatus?: 'PENDING' | 'PUBLISHED' | 'DRAW';
  lifecycleHistory?: Array<{
    timestamp: string;
    fromStatus: MatchStatus;
    toStatus: MatchStatus;
    actor: string;
    note?: string | null;
  }>;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  updatedAt: string;
}

export type AdminMatch = TournamentMatch;

export interface MatchHistoryPlayerRecord {
  userId: string;
  registrationId?: string;
  playerName: string;
  teamName: string;
  playerUid: string;
  slotNumber?: number | null;
  placement: number;
  kills: number;
  rewardPerKill: number;
  killRewardAmount: number;
  winningRewardAmount: number;
  totalAmountEarned: number;
  resultStatus?: ResultStatus;
  walletCredited?: boolean;
  walletTransactionId?: string | null;
  roster?: RosterEntry[];
  paymentStatus?: string;
  paymentId?: string | null;
  transactionRef?: string | null;
  verificationHistory?: Array<{
    timestamp: string;
    status: string;
    actor: string;
    note?: string | null;
  }>;
}

export interface MatchHistoryEntry {
  id: string;
  matchId: string;
  matchName: string;
  matchCode?: string;
  tournamentId: string;
  tournamentName: string;
  gameMode: string;
  map: string;
  scheduledAt: string;
  completedAt: string;
  publishedAt: string;
  rewardPerKill: number;
  totalParticipants: number;
  championTeam?: string | null;
  players: MatchHistoryPlayerRecord[];
  participantUserIds?: string[];
  results?: MatchResult[];
  registrations?: Registration[];
  declaredWinners?: DeclaredWinners | null;
  unresolvedStatus?: 'PENDING_RESULT_VERIFICATION' | 'ARCHIVED_PUBLISHED';
  matchCategory?: H2HMatchCategory;
  matchFormat?: H2HFormat | string | null;
  sideATeamName?: string | null;
  sideBTeamName?: string | null;
  sideAPlayers?: H2HPlayerSlot[];
  sideBPlayers?: H2HPlayerSlot[];
  winningSide?: 'A' | 'B' | null;
  winnerName?: string | null;
  winnerPrize?: number;
  prizeDistributionRule?: WinningBeneficiaryMode;
  resultPublicationStatus?: 'PENDING' | 'PUBLISHED' | 'DRAW';
  isArchived?: boolean;
  archivedAt?: string | null;
  resultsPublished?: boolean;
  resultsPublishedAt?: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RosterEntry {
  userId?: string;
  playerName?: string;
  ign: string;
  ffUid: string;
  currentRank?: string;
  playerLevel?: number;
  verificationStatus?: PlayerVerificationStatus;
  verificationNote?: string;
  role?: 'Captain' | 'Player';
}

export interface Registration {
  id: string;
  registrationCode?: string;
  tournamentId: string;
  userId: string;
  teamId: string | null;
  teamName: string;
  captainName?: string;
  captainUid?: string;
  captainContact?: string;
  roster: RosterEntry[];
  slotNumber: number | null;
  status: RegistrationStatus;
  paymentStatus: PaymentStatus;
  playerVerificationStatus?: PlayerVerificationStatus;
  verificationStartedAt?: string | null;
  verificationDeadlineAt?: string | null;
  verificationExpiredAt?: string | null;
  verificationTimerStatus?: VerificationTimerStatus;
  verificationStatusReason?: string | null;
  verificationHistory?: Array<{
    timestamp: string;
    status: string;
    actor: string;
    note?: string | null;
    deadlineAt?: string | null;
  }>;
  teamApproved?: boolean;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  resubmissionAllowed?: boolean;
  paymentId: string | null;
  paymentReference?: string | null;
  transactionRef?: string | null;
  entryFee?: number;
  archived?: boolean;
  archivedFromQueue?: boolean;
  archivedAt?: string | null;
  archivedBy?: string | null;
  rejectedAt?: string | null;
  rejectedBy?: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface MatchResult {
  id: string;
  tournamentId: string;
  matchId: string;
  registrationId: string;
  userId: string;
  teamName: string;
  ign: string;
  slotNumber: number;
  placement: number;
  kills: number;
  killPoints: number;
  positionPoints: number;
  totalPoints: number;
  screenshotData: string | null;
  status: ResultStatus;
  verifiedBy: string | null;
  rejectionReason: string | null;
  rejectedAt?: string | null;
  rejectedBy?: string | null;
  submittedAt: string;
  verifiedAt: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
}

export interface PaymentVerificationHistoryEntry {
  timestamp: string;
  status: string;
  actor: string;
  note?: string | null;
}

export interface Payment {
  id: string;
  userId: string;
  userIgn: string;
  squadName?: string | null;
  type: 'Entry Fee' | 'Wallet Top-up' | 'Prize Payout' | 'Refund';
  amount: number;
  tournamentId: string | null;
  tournamentTitle: string | null;
  transactionRef: string;
  gatewayMethod: 'UPI' | 'QR Code' | 'Wallet' | 'Card' | 'Bank' | 'System';
  status: 'Pending' | 'Verified' | 'Rejected' | 'Refunded';
  adminNote: string | null;
  proofData?: string | null;
  verificationHistory?: PaymentVerificationHistoryEntry[];
  resubmissionAllowed?: boolean;
  resubmittedFromPaymentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentIntentRecord {
  id: string;
  orderId: string;
  tournamentId: string;
  userId: string;
  squadName: string;
  amount: number;
  gatewayMethod: 'UPI' | 'QR Code' | 'Card' | 'Bank';
  transactionRef: string;
  upiUri: string;
  challengeHash: string;
  challengeCode: string;
  signature: string;
  status: 'Created' | 'Verified' | 'Expired';
  expiresAt: number;
  createdAt: string;
}

export interface Dispute {
  id: string;
  tournamentId: string;
  matchId: string;
  resultId: string | null;
  reportedByUserId: string;
  reportedByIgn: string;
  reportedPlayerIgn: string | null;
  type: 'Score Dispute' | 'Fair Play / Cheat Report' | 'Room Issue';
  reason: string;
  evidenceData: string | null;
  status: 'Open' | 'Under Review' | 'Resolved' | 'Dismissed';
  resolutionNote: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  category: 'Tournament' | 'System' | 'Winners' | 'Rule Update';
  pinned: boolean;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdBy: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'room' | 'result' | 'payment' | 'warning';
  readBy: string[];
  dismissedBy?: string[];
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
}

export interface TicketReply {
  id: string;
  senderRole: 'player' | 'admin';
  senderIgn: string;
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userIgn: string;
  subject: string;
  category: 'Account' | 'Tournament' | 'Payment' | 'Bug Report';
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  assignedAdmin?: string | null;
  resolvedAt?: string | null;
  message: string;
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  adminReply: string | null;
  replies?: TicketReply[];
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WalletSecurityStatus = 'ACTIVE' | 'UNDER_REVIEW' | 'HOLD' | 'SUSPENDED';

export interface PlayerIdentity {
  userId: string;
  booyahId: string;
  walletId: string;
  firebaseUid: string | null;
  email: string;
  ign: string;
  ffUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface WalletAccount {
  walletId: string;
  userId: string;
  booyahId: string;
  currency: 'INR';
  availableBalance: number;
  reservedEntryBalance: number;
  pendingWithdrawalBalance: number;
  securityHoldAmount: number;
  totalVerifiedWinning: number;
  totalAdminFunding: number;
  adminFundingCount: number;
  totalRefunds: number;
  totalEntryFees: number;
  totalCompletedWithdrawals: number;
  openingBalance: number;
  securityStatus: WalletSecurityStatus;
  securityReason: string | null;
  securityUpdatedBy: string | null;
  securityUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CanonicalWalletTransactionType =
  | 'ADMIN_CREDIT'
  | 'MATCH_WINNING_CREDIT'
  | 'KILL_REWARD'
  | 'MATCH_KILL_REWARD'
  | 'ENTRY_FEE_DEBIT'
  | 'WITHDRAWAL_RESERVATION'
  | 'WITHDRAWAL_PAID'
  | 'WITHDRAWAL_REFUND'
  | 'ENTRY_FEE_REFUND'
  | 'PAYMENT_CORRECTION'
  | 'OWNER_ADJUSTMENT'
  | 'REVERSAL'
  | 'SECURITY_HOLD'
  | 'SECURITY_RELEASE';

export type KillScreenshotStatus =
  | 'Not Submitted'
  | 'Submitted'
  | 'Pending Verification'
  | 'Approved'
  | 'Rejected'
  | 'Resubmission Required';

export type KillVerificationStatus =
  | 'Pending Verification'
  | 'Verified'
  | 'Rejected'
  | 'Disputed';

export interface MatchKillRecord {
  id: string;
  tournamentId: string;
  matchId: string;
  registrationId: string;
  userId: string;
  playerName: string;
  playerIgn: string;
  playerUid: string;
  booyahId: string;
  gameMode: string;
  teamName?: string;
  slotNumber?: number | null;
  registrationStatus: RegistrationStatus;
  submittedKills: number | null;
  verifiedKills: number;
  screenshotData: string | null;
  screenshotSubmittedAt: string | null;
  screenshotStatus: KillScreenshotStatus;
  verificationStatus: KillVerificationStatus;
  verificationFeedback: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  rewardPerKill: number;
  totalReward: number;
  walletStatus: 'Wallet Pending' | 'Wallet Credited' | 'N/A';
  walletCreditedAt: string | null;
  walletTransactionId: string | null;
  auditHistory: Array<{
    timestamp: string;
    actor: string;
    action: string;
    previousKills?: number;
    newKills?: number;
    note?: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export type WalletTransactionType =
  | CanonicalWalletTransactionType
  | 'topup'
  | 'entry_fee'
  | 'refund'
  | 'prize_credit'
  | 'withdrawal'
  | 'admin_adjustment';

export interface WalletTransaction {
  id: string;
  userId: string;
  playerUid?: string;
  walletId?: string;
  userIgn?: string;
  type: WalletTransactionType;
  amount: number;
  grossAmount?: number;
  currency?: 'INR';
  balanceBefore: number;
  balanceAfter: number;
  status?: 'Completed' | 'Reserved' | 'Pending' | 'Failed' | 'Reversed';
  source?: string;
  matchId?: string | null;
  matchCode?: string | null;
  tournamentId?: string | null;
  adminId?: string | null;
  verificationStatus?: string | null;
  referenceId: string;
  referenceType: string;
  auditRecordId?: string | null;
  description: string;
  actor: string;
  createdAt: string;
}

export type AdminFundingCategory =
  | 'Manual Deposit'
  | 'Promotional Bonus'
  | 'Tournament Compensation'
  | 'Correction Credit'
  | 'Other';

export interface AdminFundingRecord {
  id: string;
  userId: string;
  booyahId: string;
  walletId: string;
  playerIgn: string;
  adminId: string;
  adminEmail: string;
  amount: number;
  category: AdminFundingCategory;
  reason: string;
  referenceId: string;
  idempotencyKey?: string | null;
  walletTransactionId: string;
  auditRecordId?: string | null;
  createdAt: string;
}

export type WinningAllocationStatus =
  | 'Result Confirmed'
  | 'Winning Credit Pending'
  | 'Credited to Wallet'
  | 'Partially Allocated to Withdrawal'
  | 'Fully Withdrawn'
  | 'Under Review'
  | 'Disputed';

export type WinningBeneficiaryMode = 'CAPTAIN_FULL' | 'EQUAL_SPLIT' | 'CUSTOM_SPLIT';

export interface MatchWinningAllocation {
  id: string;
  allocationKey: string;
  matchId: string;
  matchCode: string;
  matchTitle: string;
  tournamentId: string;
  tournamentTitle: string;
  mode: TournamentMode;
  placementLabel: string;
  beneficiaryMode: WinningBeneficiaryMode;
  teamName: string;
  captainUid: string;
  userId: string;
  booyahId: string;
  walletId: string;
  playerIgn: string;
  awardedAmount: number;
  walletCreditedAmount: number;
  allocatedToWithdrawalAmount: number;
  externallyPaidAmount: number;
  remainingUnwithdrawnAmount: number;
  creditStatus: WinningAllocationStatus;
  walletTransactionId: string | null;
  linkedWithdrawals: Array<{
    withdrawalId: string;
    withdrawalCode: string;
    amount: number;
    stage: string;
    allocatedAt: string;
  }>;
  confirmedBy: string;
  confirmedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RefundRequest {
  id: string;
  userId: string;
  userIgn: string;
  registrationId: string;
  tournamentId: string;
  tournamentTitle: string;
  paymentId: string | null;
  amount: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  walletTransactionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WithdrawalMethod = 'UPI' | 'Bank';

export type WithdrawalStage =
  | 'Requested'
  | 'Reserved'
  | 'Under Review'
  | 'Approved'
  | 'Payout Processing'
  | 'Paid'
  | 'Rejected'
  | 'Returned';

export interface WithdrawalBankDetails {
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
}

export interface WithdrawalStageHistoryEntry {
  timestamp: string;
  stage: WithdrawalStage;
  actor: string;
  note?: string | null;
}

export interface WithdrawalRequest {
  id: string;
  withdrawalCode?: string;
  userId: string;
  booyahId?: string;
  walletId?: string;
  userIgn: string;
  amount: number;
  method?: WithdrawalMethod;
  upiId: string;
  bankDetails?: WithdrawalBankDetails | null;
  maskedDestination?: string;
  status: 'Pending' | 'Approved' | 'Paid' | 'Rejected' | 'Under Review';
  stage?: WithdrawalStage;
  stageHistory?: WithdrawalStageHistoryEntry[];
  linkedMatchAllocations?: Array<{
    allocationId: string;
    matchId: string;
    matchCode: string;
    tournamentTitle: string;
    allocatedAmount: number;
  }>;
  transactionRef?: string | null;
  payoutProofData?: string | null;
  payoutProofNote?: string | null;
  adminNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  paidBy?: string | null;
  paidAt?: string | null;
  walletTransactionId?: string | null;
  settlementTransactionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialDispute {
  id: string;
  userId: string;
  booyahId: string;
  walletId: string;
  playerIgn: string;
  category:
    | 'Wallet Credit Dispute'
    | 'Withdrawal Dispute'
    | 'Prize Winning Dispute'
    | 'Entry Fee Dispute';
  referenceId: string;
  matchId?: string | null;
  withdrawalId?: string | null;
  amount: number;
  reason: string;
  evidenceData?: string | null;
  status: 'Open' | 'Under Review' | 'Resolved' | 'Rejected';
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WalletFraudAlertSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface WalletFraudAlert {
  id: string;
  dedupeKey: string;
  userId: string;
  booyahId: string;
  walletId: string;
  playerIgn: string;
  severity: WalletFraudAlertSeverity;
  category:
    | 'RAPID_WITHDRAW_NO_PLAY'
    | 'SHARED_PAYOUT_DESTINATION'
    | 'REPEATED_ADMIN_FUNDING'
    | 'HIGH_VELOCITY_WITHDRAWALS'
    | 'LEDGER_DISCREPANCY'
    | 'SECURITY_HOLD_ACTIVE'
    | 'DUPLICATE_UTR_RISK';
  title: string;
  detail: string;
  recommendedAction: 'HOLD_WALLET' | 'REVIEW_WITHDRAWAL' | 'VERIFY_UTR' | 'AUDIT_LEDGER';
  status: 'Open' | 'Acknowledged' | 'Resolved' | 'Dismissed';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface WalletIdentityHistoryEntry {
  id: string;
  userId: string | null;
  booyahId: string | null;
  walletId: string | null;
  playerIgn: string | null;
  actionType: 'search' | 'inspect' | 'security_status' | 'identity_note';
  query?: string | null;
  summary: string;
  actor: string;
  createdAt: string;
}

export interface IdempotencyRecord {
  key: string;
  userId: string;
  endpoint: string;
  statusCode: number;
  body: Record<string, unknown>;
  createdAt: number;
  expiresAt: number;
}

export interface FinancialReconciliationSummary {
  checkedAt: string;
  totalEntryFeesVerified: number;
  pendingPaymentsCount: number;
  pendingPaymentsAmount: number;
  pendingOver12hCount: number;
  pendingOver24hCount: number;
  duplicateUtrCount: number;
  totalRefundsRequested: number;
  pendingRefundsCount: number;
  pendingRefundsAmount: number;
  totalRefundsApprovedAmount: number;
  totalPrizesDistributed: number;
  totalWalletTopupsVerified: number;
  totalAdminFundingAmount?: number;
  totalMatchWinningCredited?: number;
  totalUnwithdrawnWinningLiability?: number;
  totalReservedEntryBalance?: number;
  totalPendingWithdrawalBalance?: number;
  totalSecurityHoldBalance?: number;
  totalWithdrawalsPaid: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsAmount: number;
  totalPlayerWalletLiability: number;
  ledgerNetWalletBalance: number;
  walletDiscrepancyAmount: number;
  reconciliationHealthy: boolean;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminIgn: string;
  action: string;
  targetType: string;
  targetId: string;
  oldValue?: string | null;
  newValue?: string | null;
  details: string;
  createdAt: string;
  seq?: number;
  prevHash?: string;
  entryHash?: string;
  keyId?: string;
}

export interface MatchPairing {
  id: string;
  tournamentId: string;
  roundName: string;
  matchNumber: number;
  teamARegId: string;
  teamAName: string;
  teamASlot: number | null;
  teamBRegId: string | null;
  teamBName: string;
  teamBSlot: number | null;
  scheduledTime: string;
  status: 'Scheduled' | 'In Progress' | 'Completed';
  winnerTeamName: string | null;
  shuffleDigest: string;
  generatedAt: string;
}

export interface ReplacementRequest {
  id: string;
  registrationId: string;
  tournamentId: string;
  tournamentTitle: string;
  teamName: string;
  userId: string;
  slotNumber: number | null;
  outFfUid: string;
  outIgn: string;
  inPlayerName: string;
  inIgn: string;
  inFfUid: string;
  inRank: string;
  inLevel: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  adminNote: string | null;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PairingChangeApproval {
  id: string;
  tournamentId: string;
  pairingId: string;
  reason: string;
  oneTimeTokenHash: string;
  approvedByUid: string;
  approvedByEmail: string;
  expiresAt: number;
  usedAt: number | null;
  usedByAdminId: string | null;
  status: 'Active' | 'Consumed' | 'Expired' | 'Revoked';
  createdAt: string;
}

export interface PrizeDistributionRecord {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  userId: string | null;
  recipientTeam: string;
  recipientIgn: string;
  placementLabel: string;
  amount: number;
  payoutMethod: 'Wallet Credit' | 'UPI Payout' | 'Manual Record';
  transactionRef: string;
  status: 'Pending' | 'Distributed' | 'Cancelled';
  note: string | null;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAccount {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  passwordHash: string;
  role: 'admin';
  isOwner: boolean;
  active: boolean;
  status?: 'active' | 'suspended' | 'revoked';
  permissions?: AdminSectionId[];
  grantedBy: string;
  suspendedAt?: string | null;
  suspendedBy?: string | null;
  revokedAt?: string | null;
  revokedBy?: string | null;
  restoredAt?: string | null;
  restoredBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicAdminAccount = Omit<AdminAccount, 'passwordHash'> & {
  hasPassword?: boolean;
};

export interface AdminExtensionFlag {
  key: string;
  label: string;
  enabled: boolean;
  notes: string;
}

export interface AdminSettings {
  sessionTimeoutMinutes: number;
  reauthWindowMinutes: number;
  requireVerifiedEmail: boolean;
  maintenanceMode: boolean;
  autoCloseFullTournaments: boolean;
  customExtensions?: AdminExtensionFlag[];
  emergencyLockdown?: boolean;
  emergencyShutdown?: boolean;
  shutdownMessage?: string;
  lockdownReason?: string;
  emergencyUpdatedBy?: string;
  emergencyUpdatedAt?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface AdminSessionRecord {
  sessionId: string;
  adminId: string;
  uid: string;
  email: string;
  displayName: string;
  isOwner: boolean;
  permissions?: AdminSectionId[];
  authMethod: 'firebase_email' | 'firebase_owner_google' | 'owner_configured_password';
  customClaimsVerified: boolean;
  createdAt: number;
  expiresAt: number;
  reauthenticatedAt: number;
  revoked: boolean;
}

export interface SupportSettings {
  supportPhone: string;
  whatsappNumber: string;
  supportEmail: string;
  whatsappEnabled: boolean;
  supportMessage: string;
  updatedAt: string;
  updatedBy: string;
}

export interface PaymentSettings {
  upiId: string;
  qrCodeUrl: string;
  paymentInstructions: string;
  upiPaymentEnabled: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface AdSenseUnitConfig {
  unitId: string;
  name: string;
  slotId: string;
  format: 'auto' | 'rectangle' | 'horizontal' | 'vertical';
  responsive: boolean;
  enabled: boolean;
  placement: 'homepage_banner' | 'tournament_listing_header' | 'tournament_listing_footer' | 'content_page';
  deviceTarget: 'all' | 'desktop_only' | 'mobile_only';
}

export interface AdSenseSettings {
  enabled: boolean;
  sandboxMode: boolean;
  publisherId: string;
  autoAdsEnabled: boolean;
  adUnits: AdSenseUnitConfig[];
  verificationStatus: 'Unconfigured' | 'Pending Verification' | 'Verified Active' | 'Suspended';
  policyCompliant: boolean;
  disallowOnSensitiveViews: boolean;
  lastVerifiedAt: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface GameModuleConfig {
  id: string;
  name: string;
  shortName: string;
  genre: string;
  status: 'active' | 'coming_soon' | 'maintenance';
  publisher: string;
  gameIdFieldName: string;
  gameIdRegex: string;
  gameIgnFieldName: string;
  supportedModes: ('Solo' | 'Duo' | 'Squad')[];
  defaultMaps: string[];
  bannerPresetUrl: string;
  financialIsolationKey: string;
}

export type AiLegacyModuleId =
  | 'assistant'
  | 'tournament_ai'
  | 'registration_ai'
  | 'match_ai'
  | 'security_ai'
  | 'bug_ai'
  | 'firebase_ai'
  | 'performance_ai'
  | 'improvement_ai'
  | 'repair_engineer'
  | 'system_guardian';

export type AiDepartmentId =
  | 'guardian'
  | 'security'
  | 'bug_detection'
  | 'auto_repair'
  | 'system_monitoring'
  | 'database'
  | 'research'
  | 'analysis'
  | 'development'
  | 'testing'
  | 'tournament_mgmt'
  | 'player_reg'
  | 'emergency_response'
  | 'learning';

export type AiModuleId = AiLegacyModuleId | AiDepartmentId | 'master_ai';

export type AiPermissionLevel =
  | 'READ_ONLY'
  | 'RECOMMENDATION'
  | 'OWNER_APPROVED_ACTION'
  | 'RESTRICTED_OPERATION';

export type AiAutomationKey =
  | 'autoRecovery'
  | 'autoBackupRestore'
  | 'autoRepair'
  | 'autoConfigRestore'
  | 'autoTournamentGen'
  | 'autoTournamentRefresh'
  | 'backgroundAiTasks'
  | 'scheduledAiExecution'
  | 'autoDbSync'
  | 'autoMaintenance'
  | 'aiTriggeredRestart';

export interface AiAutomationMetaItem {
  key: AiAutomationKey;
  label: string;
  description: string;
  risk: 'low' | 'medium' | 'high' | 'critical';
  category: 'recovery' | 'operations';
  riskLevel: 'normal' | 'high' | 'restricted';
}

export type AiDepartmentStatus =
  | 'ACTIVE'
  | 'DISABLED'
  | 'PAUSED'
  | 'BLOCKED'
  | 'ERROR'
  | 'WAITING FOR APPROVAL';

export type AiLogEventType =
  | 'request'
  | 'response'
  | 'error'
  | 'repair_proposal'
  | 'guardian_review'
  | 'admin_approval'
  | 'admin_rejection'
  | 'test_run'
  | 'repair_applied'
  | 'repair_rolled_back'
  | 'failed_attempt'
  | 'alert'
  | 'control_change'
  | 'execution_blocked'
  | 'execution_permitted'
  | 'relay_dispatch'
  | 'master_mission'
  | 'research_run'
  | 'learning_cycle'
  | 'self_improve';

export interface AiSystemLogEntry {
  id: string;
  timestamp: string;
  module: AiModuleId;
  eventType: AiLogEventType;
  actor: string;
  summary: string;
  details: string;
  modelUsed: string | null;
  durationMs?: number;
  status: 'ok' | 'warning' | 'error';
}

export type AiErrorFeature =
  | 'admin_login'
  | 'registration_popup'
  | 'firebase_owner'
  | 'navigation'
  | 'database'
  | 'payments'
  | 'api'
  | 'ui'
  | 'other';

export interface AiCapturedError {
  id: string;
  timestamp: string;
  source: 'frontend' | 'backend' | 'firebase' | 'api';
  feature: AiErrorFeature;
  message: string;
  stack: string | null;
  url: string | null;
  statusCode: number | null;
  occurrences: number;
  lastSeenAt: string;
  resolved: boolean;
}

export interface AiRepairPatchHunk {
  filePath: string;
  findText: string;
  replaceText: string;
  rationale: string;
}

export interface AiIsolationCheckItem {
  name: string;
  passed: boolean;
  output: string;
}

export interface AiIsolationTestResult {
  ranAt: string;
  passed: boolean;
  checkType: string;
  checks: AiIsolationCheckItem[];
  summary: string;
}

export interface AiGuardianReview {
  reviewedAt: string;
  verdict: 'Approved' | 'Rejected' | 'Review Required';
  modelUsed: string | null;
  aiVerified: boolean;
  securityRisks: string[];
  sideEffects: string[];
  testEvaluation: string;
  conflictingFindings: string[];
  explanation: string;
  independentAnalysis: string;
}

export type AiRepairApprovalStatus =
  | 'Awaiting Guardian'
  | 'Guardian Rejected'
  | 'Awaiting Admin Approval'
  | 'Approved & Applied'
  | 'Admin Rejected'
  | 'Apply Failed & Rolled Back'
  | 'Rolled Back';

export interface AiRepairProposal {
  id: string;
  createdAt: string;
  updatedAt: string;
  createdByAdminId: string;
  createdByAdminEmail: string;
  title: string;
  affectedFeature: AiErrorFeature;
  errorId: string | null;
  errorSignature: string;
  sourceFiles: string[];
  rootCause: string;
  explanation: string;
  testingPlan: string;
  codePatch: AiRepairPatchHunk[];
  checkpointId: string | null;
  isolationTestResult: AiIsolationTestResult | null;
  guardianReview: AiGuardianReview | null;
  approvalStatus: AiRepairApprovalStatus;
  failureCount: number;
  manualReviewedBy?: string | null;
  manualReviewedAt?: string | null;
  adminDecisionBy?: string | null;
  adminDecisionAt?: string | null;
  adminDecisionNote?: string | null;
  appliedAt?: string | null;
  rolledBackAt?: string | null;
  finalTestResult?: {
    ranAt: string;
    passed: boolean;
    output: string;
  } | null;
}

export interface AiAlertItem {
  id: string;
  dedupeKey: string;
  severity: 'critical' | 'warning' | 'info';
  category: string;
  title: string;
  message: string;
  createdAt: string;
  acknowledged: boolean;
  acknowledgedBy?: string | null;
  acknowledgedAt?: string | null;
}

export interface BooyahDatabase {
  users: User[];
  admin_accounts: AdminAccount[];
  admin_settings: AdminSettings;
  support_settings?: SupportSettings;
  payment_settings?: PaymentSettings;
  adsense_settings?: AdSenseSettings;
  game_modules?: GameModuleConfig[];
  admin_sessions: AdminSessionRecord[];
  teams: Team[];
  tournaments: Tournament[];
  tournament_matches: TournamentMatch[];
  registrations: Registration[];
  results: MatchResult[];
  match_history?: MatchHistoryEntry[];
  payments: Payment[];
  payment_intents?: PaymentIntentRecord[];
  disputes: Dispute[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  support_tickets: SupportTicket[];
  audit_logs: AuditLog[];
  match_pairings: MatchPairing[];
  bracket_matches?: BracketMatch[];
  sponsor_matches?: SponsorMatch[];
  replacement_requests?: ReplacementRequest[];
  pairing_change_approvals?: PairingChangeApproval[];
  prize_distributions?: PrizeDistributionRecord[];
  rule_acknowledgements?: RuleAcknowledgementRecord[];
  ai_system_logs?: AiSystemLogEntry[];
  ai_error_events?: AiCapturedError[];
  ai_repair_proposals?: AiRepairProposal[];
  ai_alerts?: AiAlertItem[];
  security_incidents?: SecurityIncident[];
  security_blocks?: SecurityBlock[];
  wallet_transactions?: WalletTransaction[];
  refund_requests?: RefundRequest[];
  withdrawal_requests?: WithdrawalRequest[];
  player_identities?: PlayerIdentity[];
  wallets?: WalletAccount[];
  admin_fundings?: AdminFundingRecord[];
  match_winning_allocations?: MatchWinningAllocation[];
  financial_disputes?: FinancialDispute[];
  wallet_fraud_alerts?: WalletFraudAlert[];
  wallet_identity_history?: WalletIdentityHistoryEntry[];
  wallet_identity_history_cleared_before?: string | null;
  wallet_identity_player_cleared_before?: Record<string, string>;
  idempotency_records?: IdempotencyRecord[];
  match_kill_records?: MatchKillRecord[];
  admin_trash?: TrashRecord[];
  backup_schedule?: BackupScheduleConfig;
  seed_applied?: boolean;
  seed_initialized_at?: string;
  deleted_tournament_ids?: string[];
  tombstones?: Tombstone[];
}

export type TrashRecordType =
  | 'registration'
  | 'match_result'
  | 'tournament'
  | 'match'
  | 'team'
  | 'sponsor_match'
  | 'announcement'
  | 'notification'
  | 'bracket_match'
  | 'support_ticket'
  | 'dispute'
  | 'match_history';

export interface TrashRecord {
  id: string;
  recordType: TrashRecordType;
  originalCollection: string;
  originalId: string;
  recordName: string;
  tournamentId?: string | null;
  tournamentName?: string | null;
  matchId?: string | null;
  matchTitle?: string | null;
  playerOrTeamName?: string | null;
  userId?: string | null;
  statusBeforeDelete?: string | null;
  snapshot: Record<string, unknown>;
  deletedBy: string;
  deletedByUid?: string | null;
  deletedAt: string;
  reason?: string | null;
  restoredAt?: string | null;
  restoredBy?: string | null;
}

export interface Tombstone {
  id: string;
  type: string;
  deletedAt: string;
  deletedBy?: string;
}

export interface DurableEmergencyState {
  emergencyShutdown: boolean;
  shutdownMessage: string;
  emergencyLockdown: boolean;
  lockdownReason: string;
  maintenanceMode: boolean;
  emergencyUpdatedBy: string;
  emergencyUpdatedAt: string;
}

export type SecurityIncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

export type SecurityIncidentStatus = 'New' | 'Investigating' | 'Resolved' | 'Dismissed';

export interface SecurityIncidentInvestigationEntry {
  timestamp: string;
  actor: string;
  action: 'recorded' | 'investigating' | 'resolved' | 'dismissed_duplicate' | 'note_added';
  note: string;
}

export interface SecurityIncident {
  id: string;
  type: string;
  severity: SecurityIncidentSeverity;
  status?: SecurityIncidentStatus;
  ip: string;
  actorEmail: string | null;
  actorId: string | null;
  route: string;
  detail: string;
  resolved: boolean;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  dismissedDuplicate?: boolean;
  dismissedBy?: string | null;
  dismissedAt?: string | null;
  dismissReason?: string | null;
  origin?: string;
  investigationHistory?: SecurityIncidentInvestigationEntry[];
}

export interface SecurityBlock {
  id: string;
  key: string;
  scope: 'ip' | 'account' | 'ip_account';
  reason: string;
  failureCount: number;
  active: boolean;
  expiresAt: number;
  createdAt: string;
  liftedBy?: string | null;
  liftedAt?: string | null;
}

export interface SystemStatusBanner {
  maintenanceMode: boolean;
  emergencyLockdown: boolean;
  emergencyShutdown: boolean;
  shutdownMessage: string;
  lockdownReason: string;
}

export interface IntegrityFileStatus {
  filePath: string;
  status: 'verified' | 'modified' | 'missing' | 'untracked';
  currentHash: string | null;
  baselineHash: string | null;
  checkedAt: string;
}

export interface ExternalConnectionEntry {
  name: string;
  category: string;
  configured: boolean;
  status: 'Active' | 'Restricted' | 'Not Configured' | 'Warning';
  detail: string;
}

export interface BackupSandboxTestResult {
  testedAt: string;
  testedBy: string;
  passed: boolean;
  summary: string;
  checks: { name: string; passed: boolean; detail: string }[];
  restoredCounts: {
    users: number;
    tournaments: number;
    registrations: number;
    payments: number;
    auditLogs: number;
    securityIncidents: number;
  };
}

export interface BackupManifestSummary {
  id: string;
  createdAt: string;
  createdBy: string;
  label: string;
  sizeBytes: number;
  sha256: string;
  signatureHmac: string;
  format?: 'aes-256-gcm-v1' | 'signed-json-v1';
  encrypted?: boolean;
  retentionExpiresAt?: string | null;
  locked?: boolean;
  verified?: boolean;
  includesCollections: string[];
  excludedSecrets?: string[];
  securityConfigIncluded?: boolean;
  lastSandboxTestAt?: string | null;
  lastSandboxTestPassed?: boolean | null;
  lastSandboxSummary?: string | null;
}

export interface BackupScheduleConfig {
  enabled: boolean;
  intervalHours: number;
  retentionDays: number;
  maxSnapshots: number;
  lastRunAt: string | null;
  lastRunStatus: 'idle' | 'success' | 'failed';
  lastRunBackupId: string | null;
  lastError: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface FirestoreSyncStatus {
  mode: 'local_atomic_primary_with_browser_client_sync';
  authoritativeStore: 'data/booyah_arena_db.json';
  serverSdkWritesEnabled: false;
  lastServerSyncAttemptAt: string | null;
  note: string;
}

export interface VaultHealthSummary {
  status: 'healthy' | 'initialized' | 'corrupted' | 'replaced' | 'missing';
  activeKeyId: string;
  keyFingerprint: string;
  createdAt: string;
  retiredAuditKeyCount: number;
  requiresOwnerRecovery: boolean;
  silentRegenerationBlocked: boolean;
  quarantineFiles: string[];
  lastVerifiedAt: string;
  detail: string;
}

export interface OwnerAliasEntry {
  email: string;
  roleLabel: 'primary' | 'legacy_alias';
  active: boolean;
  inFirestoreRules: boolean;
  confirmedByOwner: boolean;
  confirmedAt: string | null;
  confirmedBy: string | null;
  notes: string;
}

export interface OwnerAliasPolicyState {
  updatedAt: string;
  updatedBy: string;
  requiresOwnerConfirmation: boolean;
  aliases: OwnerAliasEntry[];
  firestoreRulesNote: string;
}

export interface GuardianSecurityBriefing {
  checkedAt: string;
  overallPosture: 'Healthy' | 'Attention Required' | 'Critical Alert';
  autonomousMutationsAllowed: false;
  vaultStatus: VaultHealthSummary['status'];
  auditChainStatus: 'VERIFIED' | 'ACTIVE_VERIFIED_LEGACY_UNVERIFIABLE' | 'TAMPER_DETECTED';
  integrityDriftCount: number;
  untrackedIntegrityFiles: number;
  duplicateAlertsCount: number;
  ownerAuthAnomaly: boolean;
  ownerAuthSummary: string;
  departmentSignals: {
    departmentId: AiDepartmentId;
    status: string;
    severity: 'info' | 'warning' | 'critical';
    summary: string;
  }[];
  escalationsToOwner: string[];
}

export interface AuditIntegritySummary {
  totalLogs: number;
  chainedLogs: number;
  valid: boolean;
  activeChainValid: boolean;
  verifiedCount: number;
  unverifiableCount: number;
  unverifiableLogIds: string[];
  brokenLogIds: string[];
  sequenceBroken: boolean;
  lastVerifiedSeq: number;
  activeKeyId: string;
  statusLabel: 'VERIFIED' | 'ACTIVE_VERIFIED_LEGACY_UNVERIFIABLE' | 'TAMPER_DETECTED';
  detail: string;
}

export interface LeaderboardEntry {
  registrationId: string;
  userId: string;
  teamName: string;
  ign: string;
  slotNumber: number | null;
  matchesPlayed: number;
  wins: number;
  totalKills: number;
  killPoints: number;
  positionPoints: number;
  totalPoints: number;
  bestPlacement: number;
  registeredAt: string;
  matchBreakdown: {
    matchId: string;
    matchNumber: number;
    placement: number;
    kills: number;
    killPoints: number;
    positionPoints: number;
    totalPoints: number;
  }[];
}

export interface AiDepartmentPerformanceMetrics {
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  successRatePct: number;
  avgDurationMs: number;
  verifiedFindingsTotal: number;
  testsPassedCount: number;
  testsFailedCount: number;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  measuredAt: string | null;
}

export interface AiDepartmentState {
  id: AiDepartmentId;
  name: string;
  role: string;
  systemInstructions?: string;
  taskPlannerTemplate?: string[];
  allowedTools?: string[];
  specializationFocus?: string;
  enabled: boolean;
  permissionLevel: AiPermissionLevel;
  executionMode: 'Read-Only' | 'Recommendation' | 'Owner-Approved' | 'Restricted';
  status: AiDepartmentStatus;
  healthStatus: 'healthy' | 'degraded' | 'offline' | 'error';
  lastExecutionAt: string | null;
  lastResult: string | null;
  lastDurationMs: number | null;
  currentTaskId: string | null;
  pendingTaskCount: number;
  pendingTasks: number;
  errorCount: number;
  errorsCount: number;
  executionsCount: number;
  performanceMetrics?: AiDepartmentPerformanceMetrics;
  dependencies: AiDepartmentId[];
  capabilities: string[];
  autonomousCapabilities: string[];
  restrictedOperations: string[];
  legacyModuleIds: AiLegacyModuleId[];
}

export interface AiControlAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: 'owner' | 'admin' | 'system' | 'ai';
  moduleId: string;
  previousState: string;
  newState: string;
  action: string;
  taskId: string | null;
  approvalStatus: 'approved' | 'rejected' | 'not_required' | 'waiting_approval';
  decision: 'PERMITTED' | 'BLOCKED' | 'WAITING_APPROVAL' | 'CONFIG_UPDATED';
  executionResult: string;
  failureReason: string | null;
}

export interface AiConfigSnapshot {
  version: number;
  createdAt: string;
  actor: string;
  reason: string;
  globalAutonomousAi: boolean;
  automations: Record<AiAutomationKey, boolean>;
  departmentEnabledMap: Record<AiDepartmentId, boolean>;
  modelEngineProvider: 'local-deterministic' | 'external-adapter';
  isOwnerApprovedLocked?: boolean;
  approvedBy?: string | null;
  approvedAt?: string | null;
  configHash?: string;
  rejectedModificationsCount?: number;
  isManualHumanEdit?: boolean;
}

export interface AiControlState {
  version: number;
  updatedAt: string;
  updatedBy: string;
  globalAutonomousAi: boolean;
  automations: Record<AiAutomationKey, boolean>;
  departments: Record<AiDepartmentId, AiDepartmentState>;
  configHistory: AiConfigSnapshot[];
  auditLogs: AiControlAuditEntry[];
}

export type AiTaskPriority = 'critical' | 'high' | 'normal' | 'low';
export type AiTaskStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'blocked'
  | 'waiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AiTaskQueueItem {
  id: string;
  missionId: string | null;
  departmentId: AiDepartmentId;
  title: string;
  actionType: string;
  executionKind: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' | 'recovery' | 'owner_approved';
  automationKey: AiAutomationKey | null;
  permissionLevel: AiPermissionLevel;
  priority: AiTaskPriority;
  status: AiTaskStatus;
  requiresReauthorization: boolean;
  ownerApproved: boolean;
  approvedBy: string | null;
  createdAt: string;
  createdBy: string;
  scheduledFor: string | null;
  startedAt: string | null;
  completedAt: string | null;
  retryCount: number;
  maxRetries: number;
  payload: Record<string, unknown>;
  resultSummary: string | null;
  decisionReason: string | null;
  approvalStatus: 'not_required' | 'waiting_approval' | 'approved' | 'rejected';
}

export type AiMemoryLayerName =
  | 'working'
  | 'episodic'
  | 'knowledge'
  | 'procedural'
  | 'feedback';

export interface AiMemoryEntry {
  id: string;
  key: string;
  summary: string;
  data: Record<string, unknown>;
  recordedAt: string;
  accuracyTag: 'verified' | 'advisory' | 'anomaly';
  layer?: AiMemoryLayerName;
  sourceRef?: string;
  version?: number;
  confidence?: number;
  writtenBy?: string;
}

export interface AiMemoryLayerSnapshot {
  layer: AiMemoryLayerName;
  entryCount: number;
  maxEntries: number;
  sizeBytes: number;
  integrityHash: string;
  updatedAt: string;
  entries: AiMemoryEntry[];
}

export interface AiDepartmentMemory {
  departmentId: AiDepartmentId;
  schemaVersion?: number;
  updatedAt: string;
  entryCount: number;
  sizeBytes: number;
  integrityHash: string;
  entries: AiMemoryEntry[];
  layers?: Record<AiMemoryLayerName, AiMemoryLayerSnapshot>;
}

export interface AiRelayMessage {
  messageId: string;
  taskId?: string;
  senderAi: AiDepartmentId | 'master_ai';
  receiverAi: AiDepartmentId | 'master_ai';
  timestamp: string;
  missionId: string;
  priority: AiTaskPriority;
  category: 'diagnostic' | 'verification' | 'alert' | 'coordination' | 'repair' | 'recovery' | 'research' | 'learning';
  messageType?: string;
  evidence: string;
  evidenceRefs?: string[];
  payloadSummary: string;
  verificationStatus: 'Verified' | 'Rejected';
  permissionStatus: 'Permitted' | 'Blocked';
  deliveryStatus: 'Delivered' | 'Dropped' | 'Paused' | 'Timed Out' | 'Failed';
  responseStatus: 'Responded' | 'Pending' | 'Rejected' | 'Timed Out';
  executionStatus?: 'Completed' | 'Failed' | 'Blocked' | 'Timed Out' | 'Pending';
  resultSummary?: string | null;
  failureReason?: string | null;
  retryCount?: number;
  maxRetries?: number;
  timeoutAt?: string | null;
  timedOut?: boolean;
  loopHops: number;
  loopDetected: boolean;
  duplicateBlocked: boolean;
  conflictDetected: boolean;
  reason: string;
}

export type AiMasterMissionStage =
  | 'Suggested'
  | 'Approved'
  | 'Executing'
  | 'Completed'
  | 'Failed'
  | 'Blocked';

export interface AiMasterPlanStep {
  stepNumber: number;
  title: string;
  departmentId: AiDepartmentId;
  priority: AiTaskPriority;
  dependsOnSteps: number[];
  purpose: string;
  status: 'planned' | 'running' | 'completed' | 'failed' | 'blocked' | 'skipped';
  outputSummary: string | null;
  durationMs: number | null;
  relayMessageId?: string | null;
}

export interface AiMasterSelfEvaluation {
  evaluatedAt: string;
  missionId: string;
  departmentsTargeted: number;
  departmentsSucceeded: number;
  departmentsFailed: number;
  departmentsDisabled: number;
  conflictsDetected: number;
  relayVerifiedCount: number;
  relayBlockedOrFailedCount: number;
  confidencePct: number;
  errorAnalysis: string[];
  nextRecommendedAction: string;
}

export interface AiMasterMission {
  id: string;
  title: string;
  objective: string;
  requestedBy: string;
  createdAt: string;
  updatedAt: string;
  stage: AiMasterMissionStage;
  targetDepartments: AiDepartmentId[];
  planSteps?: AiMasterPlanStep[];
  selfEvaluation?: AiMasterSelfEvaluation | null;
  suggestions: string[];
  approvedActions: string[];
  executedActions: string[];
  conflictFindings: string[];
  departmentReports: {
    departmentId: AiDepartmentId;
    summary: string;
    findingsCount: number;
    criticalCount: number;
    status: string;
  }[];
  decisionNotes: string;
}

export interface AiResearchPlan {
  objective: string;
  normalizedTopic: string;
  subQuestions: string[];
  missingInformation: string[];
  searchQueries: string[];
  sourceTypes: string[];
}

export interface AiResearchSource {
  id: string;
  title: string;
  url: string;
  host: string;
  provider:
    | 'duckduckgo'
    | 'wikipedia'
    | 'liquipedia'
    | 'bing_news'
    | 'wikidata'
    | 'stackexchange'
    | 'openalex'
    | 'direct_fetch'
    | 'custom_api';
  publicationDate: string | null;
  retrievedAt: string;
  fetchOk: boolean;
  httpStatus: number | null;
  excerpt: string;
  extractedFacts: string[];
  errorMessage: string | null;
}

export interface AiResearchFinding {
  claim: string;
  verificationStatus: 'Confirmed Multi-Source' | 'Single Source' | 'Conflicting' | 'Assumption / Unverified';
  confidencePct: number;
  supportingSourceIds: string[];
  evidenceSummary: string;
}

export interface AiResearchRecommendedSolution {
  id: string;
  title: string;
  summary: string;
  benefits: string[];
  risks: string[];
  requiredChanges: string[];
  requiresOwnerApproval: boolean;
}

export interface AiResearchCollectedItem {
  sourceId: string;
  title: string;
  url: string;
  host: string;
  retrievedAt: string;
  summary: string;
  factCount: number;
}

export interface AiResearchUnverifiedItem {
  claim: string;
  reason: 'Duplicate Claim' | 'Single Source Uncorroborated' | 'Conflicting Claim' | 'Unverified Assumption' | 'Low Signal';
  sourceIds: string[];
}

export interface AiResearchReport {
  id: string;
  topic: string;
  requestedBy: string;
  createdAt: string;
  startedAt?: string;
  completedAt: string;
  durationMs: number;
  status: 'Completed' | 'Failed' | 'Blocked' | 'Partial';
  providerUsed: string;
  topicCategory?: string;
  plan: AiResearchPlan;
  sources: AiResearchSource[];
  collectedDataItems?: AiResearchCollectedItem[];
  findings: AiResearchFinding[];
  verifiedFindings?: string[];
  unverifiedOrDuplicateFindings?: AiResearchUnverifiedItem[];
  supportingEvidence: string[];
  conflictingInformation: string[];
  confidenceLevel: 'High' | 'Medium' | 'Low' | 'Unverified';
  confidenceScorePct: number;
  unknowns: string[];
  automaticAnalysis?: string;
  importantDiscoveries?: string[];
  identifiedProblems?: string[];
  opportunities?: string[];
  recommendedSolutions?: AiResearchRecommendedSolution[];
  recommendations: string[];
  errorMessage: string | null;
  relayMessageId: string | null;
  masterRelayDelivery?: {
    relayMessageId: string | null;
    deliveredAt: string;
    status: 'Delivered' | 'Rejected' | 'Blocked' | 'Not Available';
    receiverAi: 'master_ai';
  };
  memoryRecordId: string | null;
  promptInjectionFilteredCount?: number;
}

export interface AiTopicKnowledgeEntry {
  topicKey: string;
  title: string;
  summary: string;
  confirmedFacts: string[];
  sourceUrls: string[];
  confidenceScorePct: number;
  lastUpdatedAt: string;
  reportIds: string[];
  revisionCount: number;
}

export type AiSelfImproveStage =
  | 'Observe'
  | 'Analyze'
  | 'Plan'
  | 'Execute'
  | 'Test'
  | 'Evaluate'
  | 'Report';

export interface AiSelfImprovementCycle {
  id: string;
  createdAt: string;
  updatedAt: string;
  initiatedBy: string;
  departmentId: AiDepartmentId;
  targetArea: string;
  currentStage: AiSelfImproveStage;
  status: 'Sandbox Passed · Awaiting Owner Approval' | 'Sandbox Failed' | 'Blocked Policy Violation' | 'Owner Approved';
  blockedReason: string | null;
  protectedBoundaryVerified: boolean;
  observations: string[];
  analysis: string;
  planSummary: string;
  sandboxTestPassed: boolean;
  sandboxTestOutput: string;
  beforeMetrics: Record<string, number | string>;
  afterMetrics: Record<string, number | string>;
  evaluationSummary: string;
  ownerApprovedBy: string | null;
  ownerApprovedAt: string | null;
}

export interface AiModelEngineState {
  activeEngine: 'local-deterministic' | 'external-adapter';
  externalProviderName: string;
  externalEndpointUrl: string;
  externalModelName: string;
  externalConfigured: boolean;
  hasCredentials: boolean;
  apiKeyPreview: string;
  connectionVerified: boolean;
  externalStatus:
    | 'Unconfigured'
    | 'Credentials Required'
    | 'Configured · Untested'
    | 'Configured'
    | 'Verified Active'
    | 'Connection Failed'
    | 'Rate Limited'
    | 'Failed';
  rateLimitPerMinute: number;
  callsLastMinute: number;
  totalCalls: number;
  totalTokensEstimated: number;
  estimatedCostUsd: number;
  totalFailures: number;
  lastCallAt: string | null;
  lastTestedAt: string | null;
  lastTestResult: string | null;
  lastError: string | null;
}

export interface AiMemoryBackupManifest {
  id: string;
  createdAt: string;
  createdBy: string;
  label: string;
  sizeBytes: number;
  sha256: string;
}

export interface AiInfrastructureState {
  taskQueue: AiTaskQueueItem[];
  schedulerRunning: boolean;
  schedulerIntervalSeconds: number;
  lastSchedulerTickAt: string | null;
  lastSchedulerOutcome: string | null;
  departmentMemories: Record<AiDepartmentId, AiDepartmentMemory>;
  relayMessages: AiRelayMessage[];
  missions: AiMasterMission[];
  modelEngine: AiModelEngineState;
  memoryBackups: AiMemoryBackupManifest[];
}

export interface AiExecutionGateRequest {
  departmentId: AiDepartmentId | AiModuleId;
  actionType: string;
  capability: string;
  executionKind: 'manual_readonly' | 'autonomous' | 'scheduled' | 'background' | 'recovery' | 'owner_approved';
  automationKey?: AiAutomationKey | null;
  permissionLevel?: AiPermissionLevel;
  actor: string;
  actorRole: 'owner' | 'admin' | 'system' | 'ai';
  isOwnerActor?: boolean;
  ownerApproved?: boolean;
  taskId?: string | null;
}

export interface AiExecutionGateResult {
  allowed: boolean;
  status: 'PERMITTED' | 'BLOCKED' | 'WAITING_APPROVAL';
  departmentId: AiDepartmentId;
  reason: string;
  auditEntry: AiControlAuditEntry;
}

// ---------- MASTER AI INTELLIGENCE UPGRADE TYPES ----------

export type AiOperationalLiveStatus =
  | 'Working'
  | 'Idle'
  | 'Researching'
  | 'Analyzing'
  | 'Waiting for Approval'
  | 'Completed'
  | 'Failed'
  | 'Offline';

export interface AiCollectedDataRecord {
  id: string;
  aiId: AiDepartmentId | 'master_ai';
  source: string;
  sourceType: 'database' | 'web_url' | 'api_endpoint' | 'system_log' | 'relay_message' | 'memory' | 'user_input';
  summary: string;
  recordedAt: string;
}

export interface AiCodeChangeLedgerItem {
  id: string;
  timestamp: string;
  aiId: string;
  actor: string;
  changeType: 'repair_patch' | 'config_version' | 'manual_human_edit' | 'self_improve_cycle';
  title: string;
  modifiedFiles: string[];
  beforeSnapshot: string;
  afterSnapshot: string;
  approvalStatus: string;
  lockedImmutable: boolean;
}

export interface AiAgentWindowMetrics {
  windowLabel: string;
  tasksTotal: number;
  completedTasks: number;
  pendingTasks: number;
  failedTasks: number;
  taskSummaries: string[];
  codeChangesCount: number;
  modifiedFiles: string[];
  configChangesCount: number;
  collectedDataCount: number;
  collectedDataSources: string[];
  collectedDataSummaries: string[];
  researchRecordsCount: number;
  memoryRecordsSaved: number;
  decisionsMadeCount: number;
  problemsFoundCount: number;
  reportsToOtherAisCount: number;
  reportsToMasterAiCount: number;
}

export interface AiAgentFullActivityReport {
  aiId: AiDepartmentId | 'master_ai';
  aiName: string;
  department: string;
  enabled: boolean;
  liveStatus: AiOperationalLiveStatus;
  bootOnTime: string | null;
  lastActiveTime: string | null;
  recentWindow: AiAgentWindowMetrics;
  historical: AiAgentWindowMetrics;
  memoryItemsPreview: string[];
  decisionsPreview: string[];
  problemsFoundPreview: string[];
}

export interface AiProblemSolutionOption {
  id: string;
  title: string;
  approachSummary: string;
  rootCause: string;
  benefits: string[];
  risks: string[];
  requiredChanges: string[];
  protectedAreaTouched: boolean;
  requiresOwnerApproval: true;
}

export interface AiProblemTicket {
  id: string;
  problemSignature: string;
  sourceEventId: string | null;
  detectedByAi: AiDepartmentId | 'master_ai' | 'guardian' | 'owner';
  sourceCategory: 'runtime_error' | 'security_incident' | 'critical_finding' | 'manual_trigger';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  affectedModules: string[];
  status:
    | 'Queued'
    | 'Researching'
    | 'Solution Relayed'
    | 'Waiting for Approval'
    | 'Approved'
    | 'Rejected'
    | 'Resolved'
    | 'Failed';
  detectedAt: string;
  updatedAt: string;
  internalQueueTaskId: string;
  relayToResearchMessageId: string | null;
  relayToMasterMessageId: string | null;
  linkedResearchReportId: string | null;
  rootCauseAnalysis: string | null;
  solutions: AiProblemSolutionOption[];
  masterRecommendation: string | null;
  masterDecisionId: string | null;
  approvalStatus: 'Pending' | 'Waiting for Approval' | 'Approved' | 'Rejected';
  ownerDecisionBy: string | null;
  ownerDecisionAt: string | null;
  ownerDecisionNote: string | null;
  failureReason: string | null;
}

export interface AiMasterDecisionRecord {
  id: string;
  timestamp: string;
  summary: string;
  decisionType:
    | 'problem_recommendation'
    | 'mission_evaluation'
    | 'owner_approval_request'
    | 'security_guard'
    | 'owner_chat_action';
  status: 'Waiting for Approval' | 'Approved' | 'Rejected' | 'Advisory';
  relatedProblemId?: string | null;
  relatedResearchId?: string | null;
  rationale: string;
  actor: string;
}

export interface AiOwnerInstructionRecord {
  id: string;
  createdAt: string;
  author: string;
  title: string;
  instruction: string;
  targetScope: string;
  active: boolean;
}

export interface AiMasterChatAttachment {
  type: 'research_report' | 'problem_ticket' | 'solution' | 'department_report' | 'activity_window';
  id: string;
  title: string;
  subtitle: string;
  status: string;
}

export interface AiMasterChatMessage {
  id: string;
  role: 'owner' | 'master_ai';
  actor: string;
  message: string;
  timestamp: string;
  modelUsed: string;
  externalModelStatus: 'Connected' | 'Not Connected';
  attachments: AiMasterChatAttachment[];
  actionDispatched?: string | null;
  requiresOwnerApproval?: boolean;
  redactedSecretsCount: number;
}

export interface AiCrossReadPermissionResult {
  allowed: boolean;
  requesterAi: string;
  targetAi: string;
  reason: string;
  timestamp: string;
  entriesCount: number;
}

export interface AiKnowledgeCenterSnapshot {
  sharedKnowledge: {
    id: string;
    key: string;
    title: string;
    summary: string;
    source: string;
    aiId: string;
    timestamp: string;
    confidencePct?: number;
  }[];
  researchHistory: AiResearchReport[];
  problemHistory: AiProblemTicket[];
  solutionHistory: (AiProblemSolutionOption & { problemId: string; problemTitle: string; createdAt: string })[];
  masterDecisions: AiMasterDecisionRecord[];
  ownerInstructions: AiOwnerInstructionRecord[];
  communicationHistory: AiRelayMessage[];
  duplicateGroups: { normalizedKey: string; count: number; aiIds: string[]; sampleSummary: string }[];
  crossReadAudit: AiCrossReadPermissionResult[];
}

export interface AiPerformanceAnalyticsEntry {
  aiId: AiDepartmentId | 'master_ai';
  aiName: string;
  enabled: boolean;
  liveStatus: AiOperationalLiveStatus;
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  successRatePct: number;
  avgDurationMs: number;
  reliabilityStatus: 'Healthy' | 'Degraded' | 'Offline' | 'Not Available';
  lastActiveTime: string | null;
}

export interface AiIntelligenceHubOverview {
  generatedAt: string;
  serverBootTime: string;
  windowMinutes: number;
  cutoffTimestamp: string;
  externalAiStatus: 'Connected' | 'Not Connected';
  searchApiStatus: 'Configured' | 'Not Connected (Public Search Fallback)';
  activityReports: AiAgentFullActivityReport[];
  collectedDataRecords: AiCollectedDataRecord[];
  codeChangeHistory: AiCodeChangeLedgerItem[];
  problemTickets: AiProblemTicket[];
  internalResearchQueue: AiProblemTicket[];
  knowledgeCenter: AiKnowledgeCenterSnapshot;
  performanceAnalytics: AiPerformanceAnalyticsEntry[];
  chatHistory: AiMasterChatMessage[];
}

