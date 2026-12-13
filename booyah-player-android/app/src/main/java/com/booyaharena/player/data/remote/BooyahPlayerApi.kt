package com.booyaharena.player.data.remote

import com.booyaharena.player.data.BooyahConfig
import com.booyaharena.player.data.model.*
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*
import java.util.concurrent.TimeUnit

interface BooyahPlayerApi {

    @POST("api/auth/google")
    suspend fun signInWithGoogle(@Body body: GoogleAuthRequest): Response<GoogleAuthResponse>

    @GET("api/auth/me")
    suspend fun getMe(): Response<AuthProfileResponse>

    @POST("api/auth/complete-profile")
    suspend fun completeProfile(@Body body: CompleteProfileRequest): Response<AuthProfileResponse>

    @PATCH("api/profile")
    suspend fun updateProfile(@Body body: UpdateProfileRequest): Response<AuthProfileResponse>

    @POST("api/rewards/daily-claim")
    suspend fun claimDailyPoints(): Response<DailyClaimResponse>

    @GET("api/public/overview")
    suspend fun getPublicOverview(): Response<PublicOverviewResponse>

    @GET("api/player/dashboard")
    suspend fun getPlayerDashboard(): Response<PlayerDashboardResponse>

    @GET("api/tournaments/{id}")
    suspend fun getTournamentDetail(@Path("id") id: String): Response<TournamentDetailResponse>

    @POST("api/tournaments/{id}/rules/acknowledge")
    suspend fun acknowledgeRules(@Path("id") id: String): Response<SimpleOkResponse>

    @POST("api/tournaments/{id}/register")
    suspend fun registerTournament(
        @Path("id") id: String,
        @Header("Idempotency-Key") idempotencyKey: String,
        @Body body: TournamentRegisterRequest
    ): Response<RegistrationMutationResponse>

    @POST("api/registrations/{id}/cancel")
    suspend fun cancelRegistration(@Path("id") registrationId: String): Response<SimpleOkResponse>

    @POST("api/wallet/withdraw")
    suspend fun requestWithdrawal(
        @Header("Idempotency-Key") idempotencyKey: String,
        @Body body: WithdrawRequestBody
    ): Response<SimpleOkResponse>

    @POST("api/teams")
    suspend fun createTeam(@Body body: CreateTeamRequest): Response<SimpleOkResponse>

    @POST("api/teams/join")
    suspend fun joinTeam(@Body body: JoinTeamRequest): Response<SimpleOkResponse>

    @POST("api/notifications/{id}/read")
    suspend fun markNotificationRead(@Path("id") id: String): Response<SimpleOkResponse>

    @POST("api/notifications/read-all")
    suspend fun markAllNotificationsRead(): Response<SimpleOkResponse>

    @POST("api/notifications/clear")
    suspend fun clearNotifications(): Response<SimpleOkResponse>

    @POST("api/tickets")
    suspend fun createTicket(@Body body: CreateTicketRequest): Response<SimpleOkResponse>

    @POST("api/tickets/{id}/reply")
    suspend fun replyTicket(@Path("id") id: String, @Body body: ReplyTicketRequest): Response<SimpleOkResponse>
}

object BooyahPlayerApiClient {
    fun create(tokenProvider: () -> String?, baseUrl: String = BooyahConfig.API_BASE_URL): BooyahPlayerApi {
        val logging = HttpLoggingInterceptor().apply {
            level = HttpLoggingInterceptor.Level.BASIC
        }
        val okHttp = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val reqBuilder = chain.request().newBuilder()
                    .header("Accept", "application/json")
                val token = tokenProvider()
                if (!token.isNullOrBlank()) {
                    reqBuilder.header("Authorization", "Bearer $token")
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
            .create(BooyahPlayerApi::class.java)
    }
}
