package com.booyaharena.player.data.repo

import android.content.Context
import com.booyaharena.player.data.BooyahConfig
import com.booyaharena.player.data.model.*
import com.booyaharena.player.data.remote.BooyahPlayerApi
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import java.util.UUID

class PlayerArenaRepository(
    context: Context,
    private val api: BooyahPlayerApi
) {
    private val appContext = context.applicationContext

    private val firestore: FirebaseFirestore? = runCatching {
        if (FirebaseApp.getApps(appContext).isNotEmpty()) {
            FirebaseFirestore.getInstance(FirebaseApp.getInstance(), BooyahConfig.FIRESTORE_DATABASE_ID)
        } else {
            null
        }
    }.getOrNull()

    /**
     * Real-time Firestore pulse stream on the shared BOOYAH ARENA database
     * ("ai-studio-booyaharena-4c57ae25-d83f-430f-ac61-50d19217804a") so Web, Player Android,
     * and Admin Android stay synchronized immediately whenever tournaments or system status change.
     */
    fun observeRealtimeSyncTicks(): Flow<Long> = callbackFlow {
        val db = firestore
        if (db == null) {
            close()
            return@callbackFlow
        }
        val listeners = mutableListOf<ListenerRegistration>()
        val regTours = db.collection("tournaments").addSnapshotListener { _, err ->
            if (err == null) trySend(System.currentTimeMillis())
        }
        val regStatus = db.collection("system_status").addSnapshotListener { _, err ->
            if (err == null) trySend(System.currentTimeMillis())
        }
        val regMatches = db.collection("tournament_matches").addSnapshotListener { _, err ->
            if (err == null) trySend(System.currentTimeMillis())
        }
        listeners.add(regTours)
        listeners.add(regStatus)
        listeners.add(regMatches)

        awaitClose {
            listeners.forEach { runCatching { it.remove() } }
        }
    }

    suspend fun fetchPublicOverview(): Result<PublicOverviewResponse> = wrapCall("Failed to load arena overview") {
        api.getPublicOverview()
    }

    suspend fun fetchDashboard(): Result<PlayerDashboardResponse> = wrapCall("Failed to load player dashboard") {
        api.getPlayerDashboard()
    }

    suspend fun fetchTournamentDetail(id: String): Result<TournamentDetailResponse> =
        wrapCall("Failed to load tournament details") {
            api.getTournamentDetail(id)
        }

    suspend fun acknowledgeRules(tournamentId: String): Result<SimpleOkResponse> =
        wrapCall("Failed to acknowledge tournament rules") {
            api.acknowledgeRules(tournamentId)
        }

    suspend fun registerTournament(
        tournamentId: String,
        body: TournamentRegisterRequest
    ): Result<RegistrationMutationResponse> = wrapCall("Registration request failed") {
        api.registerTournament(
            id = tournamentId,
            idempotencyKey = "and_reg_${UUID.randomUUID()}",
            body = body
        )
    }

    suspend fun cancelRegistration(registrationId: String): Result<SimpleOkResponse> =
        wrapCall("Failed to cancel registration") {
            api.cancelRegistration(registrationId)
        }

    suspend fun requestWithdrawal(amount: Double, method: String, destination: String): Result<SimpleOkResponse> =
        wrapCall("Withdrawal request failed") {
            api.requestWithdrawal(
                idempotencyKey = "and_wd_${UUID.randomUUID()}",
                body = WithdrawRequestBody(amount = amount, method = method, upiId = destination)
            )
        }

    suspend fun createTeam(name: String, tag: String, mode: String): Result<SimpleOkResponse> =
        wrapCall("Failed to create team") {
            api.createTeam(CreateTeamRequest(name = name, tag = tag, mode = mode))
        }

    suspend fun joinTeam(inviteCode: String): Result<SimpleOkResponse> =
        wrapCall("Failed to join team") {
            api.joinTeam(JoinTeamRequest(inviteCode = inviteCode))
        }

    suspend fun markNotificationRead(id: String): Result<SimpleOkResponse> =
        wrapCall("Failed to mark notification read") {
            api.markNotificationRead(id)
        }

    suspend fun markAllNotificationsRead(): Result<SimpleOkResponse> =
        wrapCall("Failed to mark notifications read") {
            api.markAllNotificationsRead()
        }

    suspend fun clearNotifications(): Result<SimpleOkResponse> =
        wrapCall("Failed to clear notifications") {
            api.clearNotifications()
        }

    suspend fun createTicket(subject: String, category: String, message: String): Result<SimpleOkResponse> =
        wrapCall("Failed to submit support ticket") {
            api.createTicket(CreateTicketRequest(subject = subject, category = category, message = message))
        }

    suspend fun replyTicket(ticketId: String, message: String): Result<SimpleOkResponse> =
        wrapCall("Failed to send reply") {
            api.replyTicket(ticketId, ReplyTicketRequest(message = message))
        }

    suspend fun claimDailyPoints(): Result<DailyClaimResponse> =
        wrapCall("Failed to claim daily reward") {
            api.claimDailyPoints()
        }

    private inline fun <T> wrapCall(
        defaultErr: String,
        block: () -> retrofit2.Response<T>
    ): Result<T> {
        return try {
            val resp = block()
            val body = resp.body()
            if (resp.isSuccessful && body != null) {
                Result.success(body)
            } else {
                val msg = PlayerAuthRepository.parseErrorMessage(resp.errorBody()?.string(), defaultErr)
                Result.failure(IllegalStateException(msg))
            }
        } catch (ex: Exception) {
            Result.failure(ex)
        }
    }
}
