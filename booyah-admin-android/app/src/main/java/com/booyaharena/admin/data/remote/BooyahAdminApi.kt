package com.booyaharena.admin.data.remote

import com.booyaharena.admin.data.AdminConfig
import com.booyaharena.admin.data.model.*
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*
import java.util.concurrent.TimeUnit

interface BooyahAdminApi {

    // Admin Auth
    @POST("api/admin/auth/login")
    suspend fun login(@Body body: AdminLoginRequest): Response<AdminLoginResponse>

    @GET("api/admin/auth/session")
    suspend fun getSession(): Response<AdminLoginResponse>

    @POST("api/admin/auth/reauthenticate")
    suspend fun reauthenticate(@Body body: AdminReauthRequest): Response<AdminSimpleOk>

    @POST("api/admin/auth/logout")
    suspend fun logout(): Response<AdminSimpleOk>

    // Dept 1: Overview
    @GET("api/admin/overview")
    suspend fun getOverview(): Response<AdminOverviewResponse>

    // Dept 2: Tournament Management
    @POST("api/admin/tournaments")
    suspend fun createTournament(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @PATCH("api/admin/tournaments/{id}")
    suspend fun updateTournament(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 3: Player Management
    @PATCH("api/admin/players/{id}")
    suspend fun updatePlayer(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 4: Team Management
    @POST("api/admin/registrations/{id}/approve-team")
    suspend fun approveTeam(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/admin/registrations/{id}/reject-team")
    suspend fun rejectTeam(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 5: Payment Verification
    @PATCH("api/admin/payments/{id}")
    suspend fun reviewPayment(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 6: Withdrawal Management
    @POST("api/admin/withdrawals/{id}/process")
    suspend fun processWithdrawal(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 7: Wallet Monitoring
    @POST("api/admin/wallets/{userId}/fund")
    suspend fun fundWallet(@Path("userId") userId: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/admin/wallets/{userId}/security-status")
    suspend fun setWalletSecurityStatus(@Path("userId") userId: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 8 & 9: Match Management & Room Security
    @POST("api/admin/tournaments/{id}/matches")
    suspend fun createMatch(@Path("id") tournamentId: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @PATCH("api/admin/matches/{matchId}")
    suspend fun updateMatch(@Path("matchId") matchId: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 10: Results & Leaderboard
    @PATCH("api/admin/results/{id}")
    suspend fun reviewResult(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/admin/tournaments/{id}/declare-winners")
    suspend fun declareWinners(@Path("id") tournamentId: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 12: System Monitoring & Emergency Controls
    @GET("api/admin/project-health")
    suspend fun getProjectHealth(): Response<ProjectHealthResponse>

    @PATCH("api/admin/settings")
    suspend fun updateSettings(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/owner/security/lockdown")
    suspend fun setEmergencyLockdown(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/owner/security/shutdown")
    suspend fun setEmergencyShutdown(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    // Dept 13 & 14: Security, Audit Logs, Sub-Admin RBAC & Database Backup
    @GET("api/owner/security/overview")
    suspend fun getOwnerSecurityOverview(): Response<OwnerSecurityOverviewResponse>

    @POST("api/owner/backups/create")
    suspend fun createBackup(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/owner/backups/{id}/verify")
    suspend fun verifyBackup(@Path("id") id: String): Response<AdminSimpleOk>

    @POST("api/owner/backups/{id}/sandbox-restore-test")
    suspend fun sandboxTestBackup(@Path("id") id: String): Response<AdminSimpleOk>

    @POST("api/admin/admins")
    suspend fun createSubAdmin(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @PATCH("api/admin/admins/{id}")
    suspend fun updateSubAdmin(@Path("id") id: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/owner/security/sessions/revoke-all-subadmins")
    suspend fun revokeAllSubAdminSessions(): Response<AdminSimpleOk>

    // Dept 15: AI Management
    @GET("api/admin/ai/dashboard")
    suspend fun getAiDashboard(): Response<AiControlSnapshotResponse>

    @POST("api/owner/ai/global-switch")
    suspend fun setGlobalAiSwitch(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AdminSimpleOk>

    @POST("api/admin/ai/ask")
    suspend fun askMasterAi(@Body body: Map<String, @JvmSuppressWildcards Any>): Response<AiAskResponse>

    @POST("api/admin/ai/errors/{id}/resolve")
    suspend fun resolveAiError(@Path("id") id: String): Response<AdminSimpleOk>
}

object BooyahAdminApiClient {
    fun create(tokenProvider: () -> String?, baseUrl: String = AdminConfig.API_BASE_URL): BooyahAdminApi {
        val logging = HttpLoggingInterceptor().apply {
            level = HttpLoggingInterceptor.Level.BASIC
        }
        val okHttp = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val reqBuilder = chain.request().newBuilder()
                    .header("Accept", "application/json")
                val token = tokenProvider()
                if (!token.isNullOrBlank()) {
                    reqBuilder.header("Authorization", "Bearer $token")
                    reqBuilder.header("x-admin-authorization", "Bearer $token")
                }
                chain.proceed(reqBuilder.build())
            }
            .addInterceptor(logging)
            .build()

        return Retrofit.Builder()
            .baseUrl(if (baseUrl.endsWith("/")) baseUrl else "$baseUrl/")
            .client(okHttp)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(BooyahAdminApi::class.java)
    }
}
