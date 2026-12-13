package com.booyaharena.admin.data.model

/**
 * The 15 official BOOYAH ARENA Operations Departments mapped directly to backend
 * AdminSectionId RBAC permissions ('01'..'15') and Owner-exclusive gates.
 */
enum class AdminDepartment(
    val number: Int,
    val title: String,
    val requiredSections: Set<String>,
    val ownerExclusive: Boolean = false
) {
    ADMIN_OVERVIEW(1, "1. Admin Overview", setOf("01", "02", "12")),
    TOURNAMENT_MANAGEMENT(2, "2. Tournament Management", setOf("03")),
    PLAYER_MANAGEMENT(3, "3. Player Management", setOf("10")),
    TEAM_MANAGEMENT(4, "4. Team Management", setOf("04", "10")),
    PAYMENT_VERIFICATION(5, "5. Payment Verification", setOf("09")),
    WITHDRAWAL_MANAGEMENT(6, "6. Withdrawal Management", setOf("09")),
    WALLET_MONITORING(7, "7. Wallet Monitoring", setOf("09", "10", "12")),
    MATCH_MANAGEMENT(8, "8. Match Management", setOf("07")),
    ROOM_SECURITY(9, "9. Room ID & Password Security", setOf("05")),
    RESULTS_LEADERBOARD(10, "10. Results & Leaderboard", setOf("08")),
    REPORTS_ANALYTICS(11, "11. Reports & Analytics", setOf("12")),
    SYSTEM_MONITORING(12, "12. System Monitoring", setOf("01", "12")),
    DATABASE_BACKUP(13, "13. Database & Backup", setOf("01"), ownerExclusive = true),
    SECURITY_AUDIT_LOGS(14, "14. Security & Audit Logs", setOf("02", "13")),
    AI_MANAGEMENT(15, "15. AI Management", setOf("01", "12", "13"));

    fun isAccessibleBy(admin: AdminAccountDto?): Boolean {
        if (admin == null || !admin.active || admin.role != "admin") return false
        if (admin.isOwner) return true
        if (ownerExclusive) return false
        return requiredSections.any { it in admin.permissions }
    }
}

data class AdminAccountDto(
    val id: String = "",
    val uid: String = "",
    val email: String = "",
    val displayName: String = "",
    val role: String = "admin",
    val isOwner: Boolean = false,
    val active: Boolean = true,
    val permissions: List<String> = emptyList(),
    val grantedBy: String = "",
    val hasPassword: Boolean = false,
    val createdAt: String = ""
)

data class AdminSessionDto(
    val sessionId: String = "",
    val adminId: String = "",
    val email: String = "",
    val displayName: String = "",
    val isOwner: Boolean = false,
    val permissions: List<String> = emptyList(),
    val authMethod: String = "",
    val expiresAt: Long = 0L,
    val reauthenticatedAt: Long = 0L
)

data class AdminLoginRequest(
    val email: String? = null,
    val password: String? = null,
    val firebaseIdToken: String? = null
)

data class AdminReauthRequest(
    val password: String? = null,
    val firebaseIdToken: String? = null
)

data class AdminLoginResponse(
    val token: String = "",
    val admin: AdminAccountDto = AdminAccountDto(),
    val session: AdminSessionDto = AdminSessionDto()
)

data class AdminStatsDto(
    val totalPlayers: Int = 0,
    val suspendedPlayers: Int = 0,
    val totalTournaments: Int = 0,
    val upcomingTournaments: Int = 0,
    val liveTournaments: Int = 0,
    val liveMatches: Int = 0,
    val activeMatches: Int = 0,
    val completedMatches: Int = 0,
    val pendingRegistrations: Int = 0,
    val verifiedRegistrations: Int = 0,
    val availableSlots: Int = 0,
    val pendingResults: Int = 0,
    val pendingPayments: Int = 0,
    val openDisputes: Int = 0,
    val openTickets: Int = 0,
    val verifiedRevenue: Double = 0.0
)

data class AdminPlayerDto(
    val id: String = "",
    val booyahId: String = "",
    val email: String = "",
    val status: String = "active",
    val ign: String = "",
    val ffUid: String = "",
    val rankLevel: String = "Bronze",
    val pointsBalance: Int = 0,
    val walletBalance: Double = 0.0
)

data class AdminTournamentDto(
    val id: String = "",
    val title: String = "",
    val mode: String = "Solo",
    val entryType: String = "Free",
    val entryFee: Double = 0.0,
    val prizePool: Double = 0.0,
    val maxSlots: Int = 48,
    val map: String = "Bermuda",
    val status: String = "Upcoming",
    val startTime: String = "",
    val registrationDeadline: String = ""
)

data class AdminMatchDto(
    val id: String = "",
    val tournamentId: String = "",
    val matchNumber: Int = 1,
    val title: String = "",
    val map: String = "",
    val scheduledAt: String = "",
    val status: String = "",
    val roomId: String = "",
    val roomPassword: String = "",
    val announcement: String = ""
)

data class AdminRegistrationDto(
    val id: String = "",
    val registrationCode: String? = null,
    val tournamentId: String = "",
    val userId: String = "",
    val teamName: String = "",
    val captainName: String? = null,
    val captainUid: String? = null,
    val slotNumber: Int? = null,
    val status: String = "",
    val paymentStatus: String = "",
    val playerVerificationStatus: String? = null,
    val teamApproved: Boolean? = false,
    val transactionRef: String? = null
)

data class AdminTeamDto(
    val id: String = "",
    val name: String = "",
    val tag: String = "",
    val mode: String = "",
    val inviteCode: String? = null,
    val members: List<Map<String, Any?>> = emptyList()
)

data class AdminPaymentDto(
    val id: String = "",
    val userId: String = "",
    val userIgn: String = "",
    val squadName: String? = null,
    val type: String = "",
    val amount: Double = 0.0,
    val tournamentTitle: String? = null,
    val transactionRef: String = "",
    val gatewayMethod: String = "",
    val status: String = "",
    val adminNote: String? = null,
    val createdAt: String = ""
)

data class AdminWithdrawalDto(
    val id: String = "",
    val withdrawalCode: String? = null,
    val userId: String = "",
    val userIgn: String = "",
    val amount: Double = 0.0,
    val method: String? = "UPI",
    val maskedDestination: String? = null,
    val status: String = "",
    val stage: String? = null,
    val adminNote: String? = null,
    val createdAt: String = ""
)

data class AdminWalletAccountDto(
    val walletId: String = "",
    val userId: String = "",
    val booyahId: String = "",
    val availableBalance: Double = 0.0,
    val pendingWithdrawalBalance: Double = 0.0,
    val securityStatus: String = "ACTIVE",
    val securityReason: String? = null
)

data class AdminWalletFraudAlertDto(
    val id: String = "",
    val booyahId: String = "",
    val playerIgn: String = "",
    val severity: String = "medium",
    val title: String = "",
    val detail: String = "",
    val status: String = "Open"
)

data class AdminResultDto(
    val id: String = "",
    val tournamentId: String = "",
    val matchId: String = "",
    val teamName: String = "",
    val ign: String = "",
    val placement: Int = 0,
    val kills: Int = 0,
    val totalPoints: Double = 0.0,
    val status: String = "Pending"
)

data class AdminReconciliationDto(
    val totalEntryFeesVerified: Double = 0.0,
    val pendingPaymentsCount: Int = 0,
    val totalWithdrawalsPaid: Double = 0.0,
    val pendingWithdrawalsCount: Int = 0,
    val totalPlayerWalletLiability: Double = 0.0,
    val walletDiscrepancyAmount: Double = 0.0,
    val reconciliationHealthy: Boolean = true
)

data class AdminRegistrationTrendDto(
    val tournamentId: String = "",
    val title: String = "",
    val status: String = "",
    val maxSlots: Int = 0,
    val confirmedSquads: Int = 0,
    val availableSlots: Int = 0,
    val fillPercent: Double = 0.0
)

data class AdminAuditLogDto(
    val id: String = "",
    val adminIgn: String = "",
    val action: String = "",
    val targetType: String = "",
    val targetId: String = "",
    val details: String = "",
    val createdAt: String = ""
)

data class AdminSettingsDto(
    val sessionTimeoutMinutes: Int = 30,
    val reauthWindowMinutes: Int = 10,
    val maintenanceMode: Boolean = false,
    val autoCloseFullTournaments: Boolean = true,
    val emergencyLockdown: Boolean = false,
    val emergencyShutdown: Boolean = false,
    val shutdownMessage: String = "",
    val lockdownReason: String = ""
)

data class AdminOverviewResponse(
    val stats: AdminStatsDto = AdminStatsDto(),
    val registrationTrends: List<AdminRegistrationTrendDto> = emptyList(),
    val players: List<AdminPlayerDto> = emptyList(),
    val tournaments: List<AdminTournamentDto> = emptyList(),
    val matches: List<AdminMatchDto> = emptyList(),
    val registrations: List<AdminRegistrationDto> = emptyList(),
    val results: List<AdminResultDto> = emptyList(),
    val payments: List<AdminPaymentDto> = emptyList(),
    val teams: List<AdminTeamDto> = emptyList(),
    val auditLogs: List<AdminAuditLogDto> = emptyList(),
    val withdrawalRequests: List<AdminWithdrawalDto> = emptyList(),
    val wallets: List<AdminWalletAccountDto> = emptyList(),
    val walletFraudAlerts: List<AdminWalletFraudAlertDto> = emptyList(),
    val financialReconciliation: AdminReconciliationDto? = null,
    val settings: AdminSettingsDto = AdminSettingsDto(),
    val admins: List<AdminAccountDto> = emptyList()
)

data class OwnerSecurityIncidentDto(
    val id: String = "",
    val type: String = "",
    val severity: String = "medium",
    val status: String? = "New",
    val ip: String = "",
    val actorEmail: String? = null,
    val detail: String = "",
    val resolved: Boolean = false,
    val createdAt: String = ""
)

data class BackupManifestDto(
    val id: String = "",
    val createdAt: String = "",
    val label: String = "",
    val sizeBytes: Long = 0L,
    val sha256: String = "",
    val verified: Boolean? = true,
    val lastSandboxTestPassed: Boolean? = null
)

data class OwnerSecurityOverviewResponse(
    val incidents: List<OwnerSecurityIncidentDto> = emptyList(),
    val activeSessions: List<AdminSessionDto> = emptyList(),
    val backups: List<BackupManifestDto> = emptyList()
)

data class ProjectHealthResponse(
    val status: String = "healthy",
    val uptimeSeconds: Long = 0L,
    val totalUsers: Int = 0,
    val totalTournaments: Int = 0
)

data class AiErrorEventDto(
    val id: String = "",
    val source: String = "",
    val feature: String = "",
    val message: String = "",
    val occurrences: Int = 1,
    val resolved: Boolean = false
)

data class AiControlSnapshotResponse(
    val globalAutonomousAiEnabled: Boolean = false,
    val aiStatusMessage: String = "",
    val capturedErrors: List<AiErrorEventDto> = emptyList()
)

data class AiAskResponse(
    val answer: String = "",
    val modelUsed: String? = null,
    val aiStatusMessage: String = ""
)

data class AdminSimpleOk(
    val ok: Boolean = true,
    val message: String? = null
)
