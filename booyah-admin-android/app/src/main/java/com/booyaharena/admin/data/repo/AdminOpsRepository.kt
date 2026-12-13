package com.booyaharena.admin.data.repo

import com.booyaharena.admin.data.model.*
import com.booyaharena.admin.data.remote.BooyahAdminApi
import retrofit2.Response

class ReauthRequiredException(message: String) : IllegalStateException(message)

class AdminOpsRepository(private val api: BooyahAdminApi) {

    suspend fun loadOverview(): Result<AdminOverviewResponse> = wrap("Failed to load overview") {
        api.getOverview()
    }

    suspend fun loadProjectHealth(): Result<ProjectHealthResponse> = wrap("Failed to load health") {
        api.getProjectHealth()
    }

    suspend fun loadOwnerSecurityOverview(): Result<OwnerSecurityOverviewResponse> =
        wrap("Failed to load Owner security overview") { api.getOwnerSecurityOverview() }

    suspend fun loadAiDashboard(): Result<AiControlSnapshotResponse> = wrap("Failed to load AI dashboard") {
        api.getAiDashboard()
    }

    suspend fun createTournament(
        title: String,
        mode: String,
        entryType: String,
        entryFee: Double,
        prizePool: Double,
        maxSlots: Int,
        map: String,
        startTimeIso: String,
        deadlineIso: String
    ): Result<AdminSimpleOk> = wrap("Failed to create tournament") {
        api.createTournament(
            mapOf(
                "title" to title,
                "mode" to mode,
                "entryType" to entryType,
                "entryFee" to entryFee,
                "prizePool" to prizePool,
                "maxSlots" to maxSlots,
                "map" to map,
                "startTime" to startTimeIso,
                "registrationDeadline" to deadlineIso
            )
        )
    }

    suspend fun updateTournamentStatus(id: String, status: String): Result<AdminSimpleOk> =
        wrap("Failed to update tournament status") {
            api.updateTournament(id, mapOf("status" to status))
        }

    suspend fun setPlayerStatus(playerId: String, status: String): Result<AdminSimpleOk> =
        wrap("Failed to update player status") {
            api.updatePlayer(playerId, mapOf("status" to status))
        }

    suspend fun approveTeamRegistration(regId: String): Result<AdminSimpleOk> =
        wrap("Failed to approve registration") {
            api.approveTeam(regId, mapOf("note" to "Approved via Admin Android App"))
        }

    suspend fun rejectTeamRegistration(regId: String, reason: String): Result<AdminSimpleOk> =
        wrap("Failed to reject registration") {
            api.rejectTeam(regId, mapOf("reason" to reason))
        }

    suspend fun reviewPayment(paymentId: String, status: String, note: String): Result<AdminSimpleOk> =
        wrap("Failed to verify payment") {
            api.reviewPayment(paymentId, mapOf("status" to status, "adminNote" to note))
        }

    suspend fun processWithdrawal(
        withdrawalId: String,
        action: String,
        note: String,
        txRef: String? = null
    ): Result<AdminSimpleOk> = wrap("Failed to process withdrawal") {
        val body = mutableMapOf<String, Any>("action" to action, "adminNote" to note)
        if (!txRef.isNullOrBlank()) body["transactionRef"] = txRef
        api.processWithdrawal(withdrawalId, body)
    }

    suspend fun fundWallet(userId: String, amount: Double, reason: String): Result<AdminSimpleOk> =
        wrap("Failed to fund wallet") {
            api.fundWallet(
                userId,
                mapOf("amount" to amount, "category" to "Manual Deposit", "reason" to reason)
            )
        }

    suspend fun setWalletSecurityStatus(userId: String, status: String, reason: String): Result<AdminSimpleOk> =
        wrap("Failed to update wallet status") {
            api.setWalletSecurityStatus(userId, mapOf("securityStatus" to status, "reason" to reason))
        }

    suspend fun publishRoomCredentials(
        matchId: String,
        roomId: String,
        roomPassword: String,
        announcement: String
    ): Result<AdminSimpleOk> = wrap("Failed to publish Room credentials") {
        api.updateMatch(
            matchId,
            mapOf(
                "status" to "Room Details Published",
                "roomId" to roomId,
                "roomPassword" to roomPassword,
                "announcement" to announcement
            )
        )
    }

    suspend fun updateMatchStatus(matchId: String, status: String): Result<AdminSimpleOk> =
        wrap("Failed to update match status") {
            api.updateMatch(matchId, mapOf("status" to status))
        }

    suspend fun verifyResult(resultId: String, status: String, reason: String? = null): Result<AdminSimpleOk> =
        wrap("Failed to verify result") {
            val body = mutableMapOf<String, Any>("status" to status)
            if (!reason.isNullOrBlank()) body["rejectionReason"] = reason
            api.reviewResult(resultId, body)
        }

    suspend fun declareTournamentWinners(tournamentId: String, firstTeam: String, mvpIgn: String?): Result<AdminSimpleOk> =
        wrap("Failed to declare winners") {
            val body = mutableMapOf<String, Any>("firstTeam" to firstTeam)
            if (!mvpIgn.isNullOrBlank()) body["mvpIgn"] = mvpIgn
            api.declareWinners(tournamentId, body)
        }

    suspend fun toggleMaintenanceMode(enabled: Boolean): Result<AdminSimpleOk> =
        wrap("Failed to update maintenance mode") {
            api.updateSettings(mapOf("maintenanceMode" to enabled))
        }

    suspend fun setEmergencyLockdown(enabled: Boolean, reason: String): Result<AdminSimpleOk> =
        wrap("Failed to toggle Emergency Lockdown") {
            api.setEmergencyLockdown(mapOf("enabled" to enabled, "reason" to reason))
        }

    suspend fun createBackup(label: String): Result<AdminSimpleOk> =
        wrap("Failed to create encrypted backup") {
            api.createBackup(mapOf("label" to label))
        }

    suspend fun sandboxTestBackup(id: String): Result<AdminSimpleOk> =
        wrap("Sandbox restore test failed") {
            api.sandboxTestBackup(id)
        }

    suspend fun createSubAdmin(
        email: String,
        password: String,
        displayName: String,
        permissions: List<String>
    ): Result<AdminSimpleOk> = wrap("Failed to create Sub-Admin") {
        api.createSubAdmin(
            mapOf(
                "email" to email,
                "password" to password,
                "displayName" to displayName,
                "permissions" to permissions
            )
        )
    }

    suspend fun updateSubAdminPermissions(adminId: String, permissions: List<String>, active: Boolean): Result<AdminSimpleOk> =
        wrap("Failed to update Sub-Admin") {
            api.updateSubAdmin(adminId, mapOf("permissions" to permissions, "active" to active))
        }

    suspend fun revokeAllSubAdmins(): Result<AdminSimpleOk> =
        wrap("Failed to revoke sessions") { api.revokeAllSubAdminSessions() }

    suspend fun setGlobalAiSwitch(enabled: Boolean): Result<AdminSimpleOk> =
        wrap("Failed to update AI global switch") { api.setGlobalAiSwitch(mapOf("enabled" to enabled)) }

    suspend fun askMasterAi(question: String): Result<AiAskResponse> =
        wrap("Failed to query Master AI") { api.askMasterAi(mapOf("question" to question)) }

    suspend fun resolveAiError(id: String): Result<AdminSimpleOk> =
        wrap("Failed to mark error resolved") { api.resolveAiError(id) }

    private inline fun <T> wrap(defaultErr: String, block: () -> Response<T>): Result<T> {
        return try {
            val resp = block()
            val body = resp.body()
            if (resp.isSuccessful && body != null) {
                Result.success(body)
            } else {
                val (msg, code) = AdminAuthRepository.parseApiError(resp.errorBody()?.string(), defaultErr)
                if (code == "REAUTH_REQUIRED") {
                    Result.failure(ReauthRequiredException(msg))
                } else {
                    Result.failure(IllegalStateException(msg))
                }
            }
        } catch (ex: Exception) {
            Result.failure(ex)
        }
    }
}
