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
  role: UserRole;
  status: AccountStatus;
  ign: string;
  ffUid: string;
  avatarUrl: string;
  rankLevel: string;
  pointsBalance: number;
  walletBalance: number;
  walletId?: string;
  uid?: string;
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
  walletHiddenIds?: string[];
  isPrivateMember?: boolean;
  fcmToken?: string | null;
  fcmUpdatedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface TeamMember {
  userId: string;
  booyahId: string;
  ign: string;
  ffUid: string;
  role: 'Captain' | 'Player' | 'Rusher' | 'Sniper' | 'Assaulter' | 'Support' | 'Sub' | string;
}

export interface Team {
  id: string;
  name: string;
  tag: string;
  inviteCode?: string;
  captainId: string;
  mode: 'Solo' | 'Duo' | 'Squad';
  members: TeamMember[];
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface DeclaredWinnerPlacement {
  rank: number;
  label: string;
  registrationId?: string;
  teamName: string;
  captainName?: string;
  captainUid?: string;
  ffUid?: string;
  slotNumber?: number | null;
  prizeAmount?: number;
}

export interface DeclaredWinners {
  firstTeam: string;
  secondTeam?: string;
  thirdTeam?: string;
  mvpIgn?: string;
  mvpUid?: string;
  mvpRegistrationId?: string;
  placements?: DeclaredWinnerPlacement[];
  scoringFormat?: 'BOOYAH_BASED' | 'KILL_BASED' | 'POINTS_BASED' | 'HYBRID';
  notes?: string;
  declaredBy?: string;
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
  confirmedCount?: number;
  waitlistCount?: number;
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
  winningType?: 'BOOYAH_BASED' | 'KILL_BASED' | 'POINTS_BASED' | 'HYBRID';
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

export interface MostRegisteredPlayerEntry {
  rank: number;
  userId: string;
  playerName: string;
  avatarUrl: string;
  ffUid: string;
  totalRegisteredMatches: number;
  totalConfirmedRegistrations: number;
  totalVerifiedWins: number;
  winRate: number;
  registeredTournamentNames?: string[];
  registeredMatchIds?: string[];
  lastRegisteredAt?: string;
}

export interface HistoricalRankingSourceRecord {
  matchId: string;
  matchName: string;
  tournamentId: string;
  tournamentName: string;
  date: string;
  status: string;
  isWin: boolean;
}

export interface HistoricalRankingAuditData {
  totalMatchesScanned: number;
  totalRegistrationsFound: number;
  totalUniquePlayers: number;
  duplicateRecordsExcluded: number;
  invalidRegistrationsExcluded: number;
  historicalRecordsProcessed: number;
  unmatchedRecords: number;
  scannedAt: string;
  top10: MostRegisteredPlayerEntry[];
  allRankings: MostRegisteredPlayerEntry[];
  playerSourceRecords?: Record<
    string,
    {
      userId: string;
      ign: string;
      ffUid: string;
      records: HistoricalRankingSourceRecord[];
    }
  >;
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

export interface PublicMatch {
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
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  updatedAt: string;
  hasCredentialsSet: boolean;
}

export interface AdminMatch extends PublicMatch {
  roomId: string;
  roomPassword: string;
  lifecycleHistory?: Array<{
    timestamp: string;
    fromStatus: MatchStatus;
    toStatus: MatchStatus;
    actor: string;
    note?: string | null;
  }>;
}

export interface SquadPlayerInput {
  userId?: string;
  playerName?: string;
  ign: string;
  ffUid: string;
  currentRank?: string;
  playerLevel?: number;
  verificationStatus?: PlayerVerificationStatus;
  verificationNote?: string;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  role?: 'Captain' | 'Player';
}

export interface DashboardRoomMatch {
  matchId: string;
  matchNumber: number;
  title: string;
  map: string;
  matchType: string;
  scheduledAt: string;
  status: MatchStatus;
  announcement: string;
  roomUnlocked: boolean;
  lockReason: string | null;
  roomId: string | null;
  roomPassword: string | null;
}

export interface DashboardTournamentRoom {
  tournamentId: string;
  roomUnlocked: boolean;
  roomStatus: 'Unpublished' | 'Scheduled' | 'Published';
  roomPublishAt: string | null;
  lockReason: string | null;
  roomId: string | null;
  roomPassword: string | null;
}

export interface Registration {
  id: string;
  registrationCode?: string;
  tournamentId: string;
  userId?: string;
  teamId?: string | null;
  teamName: string;
  captainName?: string;
  captainUid?: string;
  captainContact?: string;
  roster: SquadPlayerInput[];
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
  paymentId?: string | null;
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
  proofData?: string | null;
  createdAt: string;
  updatedAt?: string;
  isPrivateMember?: boolean;
  isCurrentUser?: boolean;
  tournament?: Tournament | null;
  roomAccessEligible?: boolean;
  roomAccessReason?: string;
  tournamentRoom?: DashboardTournamentRoom | null;
  roomMatches?: DashboardRoomMatch[];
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
  tournamentTitle?: string;
  matchTitle?: string;
}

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
  roster?: SquadPlayerInput[];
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

export interface MatchHistoryScreenshotRecord {
  id?: string;
  registrationId?: string | null;
  teamName?: string;
  ign?: string;
  source?: 'result' | 'kill_record' | 'admin';
  status?: string;
  screenshotData: string;
  submittedAt?: string;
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
  publishedBy?: string | null;
  rewardPerKill: number;
  entryType?: 'Free' | 'Paid';
  entryFee?: number;
  totalEntryFeeCollected?: number;
  totalPrizeDistributed?: number;
  totalParticipants: number;
  championTeam?: string | null;
  loserName?: string | null;
  players: MatchHistoryPlayerRecord[];
  participantUserIds?: string[];
  results?: MatchResult[];
  resultScreenshots?: MatchHistoryScreenshotRecord[];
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
  showInPublicHistory?: boolean;
  isPubliclyPublished?: boolean;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  trashId?: string | null;
  createdAt: string;
  updatedAt: string;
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
  matchId?: string | null;
  matchTitle?: string | null;
  slotNumber?: number | null;
  transactionRef: string;
  gatewayMethod: 'UPI' | 'QR Code' | 'Wallet' | 'Card' | 'Bank' | 'System';
  status: 'Pending' | 'Verified' | 'Rejected' | 'Refunded';
  adminNote: string | null;
  proofData?: string | null;
  verificationHistory?: PaymentVerificationHistoryEntry[];
  resubmissionAllowed?: boolean;
  resubmittedFromPaymentId?: string | null;
  archivedFromQueue?: boolean;
  archivedAt?: string | null;
  archivedBy?: string | null;
  createdAt: string;
  updatedAt: string;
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
  gameId?: string;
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
  gameId?: string;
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
  matchName?: string | null;
  tournamentId?: string | null;
  tournamentName?: string | null;
  playerName?: string;
  killRewardAmount?: number;
  winningRewardAmount?: number;
  totalCreditedAmount?: number;
  previousBalance?: number;
  newBalance?: number;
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

export interface LeaderboardEntry {
  registrationId: string;
  userId: string;
  teamName: string;
  ign: string;
  slotNumber: number | null;
  isPrivateMember?: boolean;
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

export interface MatchPairing {
  id: string;
  tournamentId: string;
  matchId?: string;
  roundName: string;
  matchNumber: number;
  teamARegId: string;
  teamAName: string;
  teamASlot: number | null;
  teamBRegId: string | null;
  teamBName: string;
  teamBSlot: number | null;
  scheduledTime: string;
  status: 'Scheduled' | 'Completed';
  winnerTeamName: string | null;
  shuffleDigest: string;
  generatedAt: string;
}

export interface SlotBoardEntry {
  tournamentId: string;
  slotNumber: number;
  teamName: string;
  status: RegistrationStatus;
}

export interface AdminAccountInfo {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: 'admin';
  isOwner: boolean;
  active: boolean;
  status?: 'active' | 'suspended' | 'revoked';
  hasPassword?: boolean;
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

export interface AdminSessionInfo {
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

export interface AdminExtensionFlag {
  key: string;
  label: string;
  enabled: boolean;
  notes: string;
}

export interface AdminSettingsInfo {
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
    departmentId: string;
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

export interface OwnerSecurityOverview {
  incidents: SecurityIncident[];
  totalIncidentCount?: number;
  blocks: SecurityBlock[];
  activeSessions: AdminSessionInfo[];
  auditIntegrity: AuditIntegritySummary;
  vaultHealth: VaultHealthSummary;
  ownerAliasPolicy: OwnerAliasPolicyState;
  fileIntegrity: IntegrityFileStatus[];
  externalConnections: ExternalConnectionEntry[];
  backups: BackupManifestSummary[];
  backupSchedule?: BackupScheduleConfig;
  syncStatus?: FirestoreSyncStatus;
  baselineInitializedAt: string | null;
  baselineHistoryCount?: number;
  guardianBriefing?: GuardianSecurityBriefing;
  settings: AdminSettingsInfo;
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

export interface PairingChangeApprovalInfo {
  id: string;
  tournamentId: string;
  pairingId: string;
  reason: string;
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

export interface MatchDetailsResponse {
  match: PublicMatch;
  tournament: Tournament;
  participatingTeams: {
    registrationId: string;
    teamName: string;
    slotNumber: number | null;
    status: RegistrationStatus;
  }[];
  pairings: MatchPairing[];
  rules: string[];
  rulesRichText: string;
  resultStatus: {
    verifiedCount: number;
    pendingCount: number;
    playerResult: MatchResult | null;
  };
  roomAccess: {
    unlocked: boolean;
    reason: string;
    roomId: string | null;
    roomPassword: string | null;
    slotNumber: number | null;
    registrationStatus: string | null;
    teamName: string | null;
  };
  joinInstructions: string[];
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

export type PlayerTournamentTeamMode = 'Solo' | 'Duo' | 'Squad' | 'Custom Team';
export type PlayerTournamentMatchFormat = '1v1' | '2v2' | '4v4' | 'Custom';
export type PlayerTournamentVisibility = 'Public' | 'Private';
export type PlayerTournamentRequestStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Changes Requested'
  | 'Published'
  | 'Cancelled';
export type PlayerCreatedTournamentStatus =
  | 'Approved'
  | 'Published'
  | 'Live'
  | 'Completed'
  | 'Cancelled';

export interface PlayerTournamentRequest {
  id: string;
  requestType: 'create' | 'update' | 'cancel';
  targetTournamentId?: string | null;
  creatorUserId: string;
  creatorIgn: string;
  creatorFfUid: string;
  creatorBooyahId: string;
  title: string;
  bannerUrl: string;
  gameId: string;
  gameMode: string;
  teamMode: PlayerTournamentTeamMode;
  matchFormat: PlayerTournamentMatchFormat;
  customFormatLabel?: string;
  maxParticipants: number;
  tournamentDate: string;
  startTime: string;
  registrationCloseTime: string;
  entryType: 'Free' | 'Paid';
  entryFee: number;
  prizePool: number;
  firstPrize: number;
  secondPrize: number;
  perKillReward: number;
  description: string;
  rules: string;
  visibility: PlayerTournamentVisibility;
  privateAccessCode?: string;
  privateAccessCodeHash?: string | null;
  invitedIdentifiers?: string[];
  status: PlayerTournamentRequestStatus;
  adminNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  publishedTournamentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerTournamentWinnerSummary {
  firstTeam: string;
  secondTeam: string;
  mvpIgn?: string;
  publishedAt: string;
  notes?: string;
}

export interface PlayerCreatedTournament {
  id: string;
  requestId: string;
  creatorUserId: string;
  creatorIgn: string;
  creatorFfUid: string;
  creatorBooyahId: string;
  title: string;
  bannerUrl: string;
  gameId: string;
  gameMode: string;
  teamMode: PlayerTournamentTeamMode;
  matchFormat: PlayerTournamentMatchFormat;
  customFormatLabel?: string;
  maxParticipants: number;
  confirmedCount: number;
  pendingCount: number;
  tournamentDate: string;
  startTime: string;
  registrationCloseTime: string;
  entryType: 'Free' | 'Paid';
  entryFee: number;
  prizePool: number;
  firstPrize: number;
  secondPrize: number;
  perKillReward: number;
  description: string;
  rules: string;
  visibility: PlayerTournamentVisibility;
  privateAccessCodeHash?: string | null;
  status: PlayerCreatedTournamentStatus;
  published: boolean;
  approvedBy: string;
  approvedAt: string;
  totalEntryCollected: number;
  roomStatus: 'Unpublished' | 'Published';
  hasRoomCredentials?: boolean;
  scheduledMatchTitle?: string;
  scheduledMatchTime?: string | null;
  winnerSummary?: PlayerTournamentWinnerSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerTournamentMemberInput {
  ign: string;
  ffUid: string;
  role: 'Leader' | 'Member' | 'Player';
}

export interface PlayerTournamentRegistration {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  creatorUserId: string;
  userId: string;
  playerIgn: string;
  playerFfUid: string;
  teamName: string;
  isTeamLeader: boolean;
  members: PlayerTournamentMemberInput[];
  slotNumber: number | null;
  entryType: 'Free' | 'Paid';
  entryFee: number;
  paymentStatus: 'Free' | 'Pending' | 'Verified' | 'Failed';
  paymentId?: string | null;
  transactionRef?: string | null;
  status: 'Pending Payment' | 'Confirmed' | 'Cancelled' | 'Rejected';
  accessCodeHashUsed?: string | null;
  invitationId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerTournamentInvitation {
  id: string;
  inviteType: 'tournament' | 'team';
  tournamentId?: string | null;
  tournamentTitle?: string | null;
  teamName?: string | null;
  creatorUserId: string;
  senderUserId: string;
  senderIgn: string;
  inviteeUserId: string;
  inviteeIdentifier: string;
  inviteeIgn: string;
  role: 'Leader' | 'Member' | 'Player';
  status: 'Pending' | 'Accepted' | 'Declined' | 'Cancelled';
  message?: string;
  respondedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerTournamentPayment {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  creatorUserId: string;
  registrationId: string;
  payerUserId: string;
  payerIgn: string;
  teamName: string;
  amount: number;
  officialUpiId: string;
  gatewayMethod: 'UPI' | 'QR Code';
  transactionRef: string;
  status: 'Pending' | 'Verified' | 'Failed';
  adminNote?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerTournamentStandingRow {
  rank: number;
  teamName: string;
  ign: string;
  ffUid: string;
  kills: number;
  points: number;
  prizeAmount: number;
}

export interface PlayerTournamentResult {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  creatorUserId: string;
  firstPlaceTeam: string;
  firstPlaceIgn: string;
  secondPlaceTeam: string;
  secondPlaceIgn: string;
  mvpIgn?: string;
  standings: PlayerTournamentStandingRow[];
  totalPrizeDistributed: number;
  publishedBy: string;
  prizePayoutStatus: 'Pending Admin Payout' | 'Distributed';
  notes?: string;
  isPublic?: boolean;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

