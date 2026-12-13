package com.booyaharena.player.data.model

data class PlayerStatsDto(
    val matchesPlayed: Int = 0,
    val wins: Int = 0,
    val kills: Int = 0,
    val totalPoints: Int = 0,
    val mvpCount: Int = 0
)

data class PlayerUserDto(
    val id: String = "",
    val booyahId: String = "",
    val email: String = "",
    val role: String = "player",
    val status: String = "active",
    val ign: String = "",
    val ffUid: String = "",
    val avatarUrl: String = "",
    val rankLevel: String = "Bronze",
    val pointsBalance: Int = 0,
    val walletBalance: Double = 0.0,
    val walletId: String? = null,
    val firebaseUid: String? = null,
    val bgmiUid: String? = null,
    val codmUid: String? = null,
    val referralCode: String = "",
    val badges: List<String> = emptyList(),
    val stats: PlayerStatsDto = PlayerStatsDto(),
    val needsProfileCompletion: Boolean = false,
    val lastDailyClaimAt: String? = null,
    val createdAt: String = ""
)

data class WalletAccountDto(
    val walletId: String = "",
    val userId: String = "",
    val booyahId: String = "",
    val currency: String = "INR",
    val availableBalance: Double = 0.0,
    val reservedEntryBalance: Double = 0.0,
    val pendingWithdrawalBalance: Double = 0.0,
    val securityHoldAmount: Double = 0.0,
    val totalVerifiedWinning: Double = 0.0,
    val totalAdminFunding: Double = 0.0,
    val totalRefunds: Double = 0.0,
    val totalEntryFees: Double = 0.0,
    val totalCompletedWithdrawals: Double = 0.0,
    val securityStatus: String = "ACTIVE",
    val securityReason: String? = null
)

data class WalletReconciliationDto(
    val availableBalance: Double = 0.0,
    val reservedEntryBalance: Double = 0.0,
    val pendingWithdrawalBalance: Double = 0.0,
    val totalVerifiedWinning: Double = 0.0,
    val remainingUnwithdrawnWinningLiability: Double = 0.0,
    val matchesBalance: Boolean = true
)

data class PrizeDistributionConfigDto(
    val first: Double = 0.0,
    val second: Double = 0.0,
    val third: Double = 0.0,
    val mvp: Double = 0.0
)

data class DeclaredWinnersDto(
    val firstTeam: String = "",
    val secondTeam: String? = null,
    val thirdTeam: String? = null,
    val mvpIgn: String? = null,
    val declaredAt: String = ""
)

data class TournamentDto(
    val id: String = "",
    val title: String = "",
    val gameId: String? = "freefire",
    val gameTitle: String? = "Free Fire MAX",
    val description: String? = null,
    val mode: String = "Solo",
    val gameMode: String? = "Battle Royale",
    val entryType: String = "Free",
    val entryFee: Double = 0.0,
    val prizePool: Double = 0.0,
    val prizeDistribution: PrizeDistributionConfigDto = PrizeDistributionConfigDto(),
    val paymentInstructions: String? = null,
    val maxSlots: Int = 48,
    val confirmedCount: Int = 0,
    val waitlistCount: Int = 0,
    val map: String = "Bermuda",
    val status: String = "Upcoming",
    val published: Boolean? = true,
    val registrationClosed: Boolean? = false,
    val startTime: String = "",
    val registrationDeadline: String = "",
    val killPointValue: Double = 1.0,
    val winningType: String? = "BOOYAH_BASED",
    val rewardPerKill: Double? = 0.0,
    val rules: List<String> = emptyList(),
    val rulesPublished: Boolean? = true,
    val rulesRequireAck: Boolean? = false,
    val featured: Boolean = false,
    val leaderboardPublished: Boolean? = true,
    val declaredWinners: DeclaredWinnersDto? = null,
    val championTeam: String? = null,
    val bannerUrl: String = ""
) {
    val availableSlots: Int
        get() = (maxSlots - confirmedCount).coerceAtLeast(0)

    val fillRatio: Float
        get() = if (maxSlots <= 0) 0f else (confirmedCount.toFloat() / maxSlots.toFloat()).coerceIn(0f, 1f)
}

data class SlotSummaryDto(
    val maxSlots: Int = 0,
    val confirmedCount: Int = 0,
    val pendingCount: Int = 0,
    val waitlistCount: Int = 0,
    val availableSlots: Int = 0
)

data class RosterEntryDto(
    val userId: String? = null,
    val playerName: String? = null,
    val ign: String = "",
    val ffUid: String = "",
    val currentRank: String? = null,
    val playerLevel: Int? = null,
    val verificationStatus: String? = null,
    val role: String? = null
)

data class RoomMatchSummaryDto(
    val matchId: String = "",
    val matchNumber: Int = 1,
    val title: String = "",
    val map: String = "",
    val matchType: String? = null,
    val scheduledAt: String = "",
    val status: String = "",
    val announcement: String = "",
    val roomUnlocked: Boolean = false,
    val lockReason: String? = null,
    val roomId: String? = null,
    val roomPassword: String? = null
)

data class RegistrationDto(
    val id: String = "",
    val registrationCode: String? = null,
    val tournamentId: String = "",
    val userId: String = "",
    val teamId: String? = null,
    val teamName: String = "",
    val captainName: String? = null,
    val captainUid: String? = null,
    val roster: List<RosterEntryDto> = emptyList(),
    val slotNumber: Int? = null,
    val status: String = "",
    val paymentStatus: String = "",
    val playerVerificationStatus: String? = null,
    val rejectionReason: String? = null,
    val transactionRef: String? = null,
    val entryFee: Double? = 0.0,
    val createdAt: String = "",
    val tournament: TournamentDto? = null,
    val roomAccessEligible: Boolean = false,
    val roomAccessReason: String? = null,
    val roomMatches: List<RoomMatchSummaryDto> = emptyList(),
    val isCurrentUser: Boolean = false
)

data class PublicMatchDto(
    val id: String = "",
    val tournamentId: String = "",
    val matchNumber: Int = 1,
    val title: String = "",
    val map: String = "",
    val matchType: String? = null,
    val scheduledAt: String = "",
    val status: String = "",
    val announcement: String = "",
    val hasCredentialsSet: Boolean = false
)

data class MatchResultDto(
    val id: String = "",
    val tournamentId: String = "",
    val matchId: String = "",
    val teamName: String = "",
    val ign: String = "",
    val slotNumber: Int = 0,
    val placement: Int = 0,
    val kills: Int = 0,
    val killPoints: Double = 0.0,
    val positionPoints: Double = 0.0,
    val totalPoints: Double = 0.0,
    val status: String = "",
    val tournamentTitle: String? = null,
    val matchTitle: String? = null,
    val submittedAt: String = ""
)

data class TeamMemberDto(
    val userId: String = "",
    val booyahId: String = "",
    val ign: String = "",
    val ffUid: String = "",
    val role: String = "Player"
)

data class TeamDto(
    val id: String = "",
    val name: String = "",
    val tag: String = "",
    val inviteCode: String? = null,
    val captainId: String = "",
    val mode: String = "Squad",
    val members: List<TeamMemberDto> = emptyList(),
    val createdAt: String = ""
)

data class PaymentDto(
    val id: String = "",
    val userId: String = "",
    val userIgn: String = "",
    val squadName: String? = null,
    val type: String = "",
    val amount: Double = 0.0,
    val tournamentId: String? = null,
    val tournamentTitle: String? = null,
    val transactionRef: String = "",
    val gatewayMethod: String = "",
    val status: String = "",
    val adminNote: String? = null,
    val createdAt: String = ""
)

data class WalletTransactionDto(
    val id: String = "",
    val type: String = "",
    val amount: Double = 0.0,
    val balanceBefore: Double = 0.0,
    val balanceAfter: Double = 0.0,
    val status: String? = "Completed",
    val description: String = "",
    val referenceId: String = "",
    val createdAt: String = ""
)

data class WithdrawalRequestDto(
    val id: String = "",
    val withdrawalCode: String? = null,
    val amount: Double = 0.0,
    val method: String? = "UPI",
    val maskedDestination: String? = null,
    val status: String = "",
    val stage: String? = null,
    val adminNote: String? = null,
    val createdAt: String = ""
)

data class NotificationDto(
    val id: String = "",
    val userId: String = "",
    val title: String = "",
    val message: String = "",
    val type: String = "info",
    val readBy: List<String> = emptyList(),
    val createdAt: String = ""
)

data class SupportTicketReplyDto(
    val id: String = "",
    val senderRole: String = "",
    val senderIgn: String = "",
    val message: String = "",
    val createdAt: String = ""
)

data class SupportTicketDto(
    val id: String = "",
    val subject: String = "",
    val category: String = "",
    val message: String = "",
    val status: String = "Open",
    val adminReply: String? = null,
    val replies: List<SupportTicketReplyDto> = emptyList(),
    val createdAt: String = ""
)

data class AnnouncementDto(
    val id: String = "",
    val title: String = "",
    val message: String = "",
    val category: String = "Tournament",
    val pinned: Boolean = false,
    val createdAt: String = ""
)

data class SupportSettingsDto(
    val supportPhone: String = "",
    val whatsappNumber: String = "",
    val supportEmail: String = "",
    val whatsappEnabled: Boolean = false,
    val supportMessage: String = ""
)

data class PaymentSettingsDto(
    val upiId: String = "",
    val qrCodeUrl: String = "",
    val paymentInstructions: String = "",
    val upiPaymentEnabled: Boolean = true
)

data class SystemStatusBannerDto(
    val maintenanceMode: Boolean = false,
    val emergencyLockdown: Boolean = false,
    val emergencyShutdown: Boolean = false,
    val shutdownMessage: String = "",
    val lockdownReason: String = ""
)

data class PublicCountersDto(
    val totalPlayers: Int = 0,
    val totalTournaments: Int = 0,
    val liveTournaments: Int = 0,
    val totalPrizePool: Double = 0.0
)

data class LeaderboardEntryDto(
    val teamName: String = "",
    val totalPoints: Double = 0.0,
    val kills: Int = 0,
    val wins: Int = 0,
    val matchesPlayed: Int = 0,
    val ign: String? = null
)

data class TournamentLeaderboardDto(
    val entries: List<LeaderboardEntryDto> = emptyList(),
    val mvp: LeaderboardEntryDto? = null,
    val topThree: List<LeaderboardEntryDto> = emptyList()
)

data class FeaturedWinnerDto(
    val tournamentId: String = "",
    val tournamentTitle: String = "",
    val mode: String = "",
    val prizePool: Double = 0.0,
    val completedAt: String = "",
    val topThree: List<LeaderboardEntryDto> = emptyList(),
    val declaredWinners: DeclaredWinnersDto? = null
)

// API Response Envelopes
data class GoogleAuthRequest(
    val firebaseIdToken: String,
    val referralCode: String? = null
)

data class GoogleAuthResponse(
    val token: String = "",
    val user: PlayerUserDto = PlayerUserDto(),
    val walletAccount: WalletAccountDto? = null,
    val isNewAccount: Boolean = false,
    val needsProfileCompletion: Boolean = false
)

data class CompleteProfileRequest(
    val ign: String,
    val ffUid: String,
    val referralCode: String? = null
)

data class UpdateProfileRequest(
    val ign: String? = null,
    val ffUid: String? = null,
    val bgmiUid: String? = null,
    val codmUid: String? = null
)

data class AuthProfileResponse(
    val user: PlayerUserDto = PlayerUserDto(),
    val walletAccount: WalletAccountDto? = null,
    val needsProfileCompletion: Boolean = false
)

data class PublicOverviewResponse(
    val counters: PublicCountersDto = PublicCountersDto(),
    val tournaments: List<TournamentDto> = emptyList(),
    val topPlayers: List<PlayerUserDto> = emptyList(),
    val featuredWinners: List<FeaturedWinnerDto> = emptyList(),
    val announcements: List<AnnouncementDto> = emptyList(),
    val publicMatches: List<PublicMatchDto> = emptyList(),
    val supportSettings: SupportSettingsDto = SupportSettingsDto(),
    val paymentSettings: PaymentSettingsDto = PaymentSettingsDto(),
    val systemStatus: SystemStatusBannerDto = SystemStatusBannerDto()
)

data class PlayerDashboardResponse(
    val user: PlayerUserDto = PlayerUserDto(),
    val walletAccount: WalletAccountDto? = null,
    val walletReconciliation: WalletReconciliationDto? = null,
    val registrations: List<RegistrationDto> = emptyList(),
    val results: List<MatchResultDto> = emptyList(),
    val teams: List<TeamDto> = emptyList(),
    val notifications: List<NotificationDto> = emptyList(),
    val payments: List<PaymentDto> = emptyList(),
    val tickets: List<SupportTicketDto> = emptyList(),
    val walletTransactions: List<WalletTransactionDto> = emptyList(),
    val withdrawalRequests: List<WithdrawalRequestDto> = emptyList(),
    val publicMatches: List<PublicMatchDto> = emptyList(),
    val supportSettings: SupportSettingsDto = SupportSettingsDto(),
    val paymentSettings: PaymentSettingsDto = PaymentSettingsDto()
)

data class TournamentDetailResponse(
    val tournament: TournamentDto = TournamentDto(),
    val slotSummary: SlotSummaryDto? = null,
    val registrations: List<RegistrationDto> = emptyList(),
    val matches: List<PublicMatchDto> = emptyList(),
    val leaderboard: TournamentLeaderboardDto = TournamentLeaderboardDto(),
    val myRegistration: RegistrationDto? = null,
    val paymentSettings: PaymentSettingsDto = PaymentSettingsDto()
)

data class RosterPlayerInput(
    val playerName: String,
    val ign: String,
    val ffUid: String,
    val currentRank: String = "Heroic",
    val playerLevel: Int = 50
)

data class TournamentRegisterRequest(
    val teamId: String? = null,
    val teamName: String? = null,
    val captainName: String? = null,
    val captainUid: String? = null,
    val captainContact: String? = null,
    val roster: List<RosterPlayerInput>? = null,
    val paymentMethod: String = "UPI",
    val transactionRef: String? = null
)

data class RegistrationMutationResponse(
    val registration: RegistrationDto? = null,
    val payment: PaymentDto? = null,
    val user: PlayerUserDto? = null,
    val error: String? = null
)

data class WithdrawRequestBody(
    val amount: Double,
    val method: String = "UPI",
    val upiId: String = ""
)

data class CreateTeamRequest(
    val name: String,
    val tag: String,
    val mode: String = "Squad"
)

data class JoinTeamRequest(
    val inviteCode: String
)

data class CreateTicketRequest(
    val subject: String,
    val category: String,
    val message: String
)

data class ReplyTicketRequest(
    val message: String
)

data class DailyClaimResponse(
    val message: String = "",
    val pointsBalance: Int = 0,
    val user: PlayerUserDto? = null
)

data class SimpleOkResponse(
    val ok: Boolean = true,
    val message: String? = null
)
