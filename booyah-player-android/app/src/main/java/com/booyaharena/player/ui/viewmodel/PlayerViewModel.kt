package com.booyaharena.player.ui.viewmodel

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.booyaharena.player.data.model.*
import com.booyaharena.player.data.remote.BooyahPlayerApiClient
import com.booyaharena.player.data.repo.AuthResult
import com.booyaharena.player.data.repo.PlayerArenaRepository
import com.booyaharena.player.data.repo.PlayerAuthRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class PlayerUiState(
    val initializing: Boolean = true,
    val authLoading: Boolean = false,
    val isAuthenticated: Boolean = false,
    val needsProfileCompletion: Boolean = false,
    val currentUser: PlayerUserDto? = null,
    val walletAccount: WalletAccountDto? = null,
    val walletReconciliation: WalletReconciliationDto? = null,
    val publicOverview: PublicOverviewResponse = PublicOverviewResponse(),
    val dashboard: PlayerDashboardResponse? = null,
    val selectedTournamentDetail: TournamentDetailResponse? = null,
    val detailLoading: Boolean = false,
    val busyAction: Boolean = false,
    val snackbarMessage: String? = null,
    val authError: String? = null
)

class PlayerViewModel(application: Application) : AndroidViewModel(application) {
    private var authRepoRef: PlayerAuthRepository? = null
    private val api = BooyahPlayerApiClient.create(tokenProvider = { authRepoRef?.getStoredToken() })
    private val authRepo = PlayerAuthRepository(application, api).also { authRepoRef = it }
    private val arenaRepo = PlayerArenaRepository(application, api)

    private val _state = MutableStateFlow(PlayerUiState())
    val state: StateFlow<PlayerUiState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            refreshPublicOverview()
            when (val res = authRepo.restorePersistentSession()) {
                is AuthResult.Authenticated -> {
                    _state.update {
                        it.copy(
                            initializing = false,
                            isAuthenticated = true,
                            needsProfileCompletion = res.needsProfileCompletion,
                            currentUser = res.user,
                            walletAccount = res.wallet
                        )
                    }
                    refreshDashboard()
                }
                is AuthResult.SignedOut -> {
                    _state.update { it.copy(initializing = false, isAuthenticated = false) }
                }
                is AuthResult.Error -> {
                    _state.update { it.copy(initializing = false, isAuthenticated = false, authError = res.message) }
                }
            }
        }

        // Subscribe to real-time Firestore sync ticks so tournaments/slots stay live across platforms
        viewModelScope.launch {
            arenaRepo.observeRealtimeSyncTicks().collectLatest {
                refreshPublicOverview()
                if (_state.value.isAuthenticated) {
                    refreshDashboard()
                    _state.value.selectedTournamentDetail?.tournament?.id?.let { openTournamentDetail(it, silent = true) }
                }
            }
        }
    }

    fun clearMessage() {
        _state.update { it.copy(snackbarMessage = null, authError = null) }
    }

    fun signInWithGoogle(activityContext: Context, referralCode: String? = null) {
        viewModelScope.launch {
            _state.update { it.copy(authLoading = true, authError = null) }
            when (val res = authRepo.signInWithGoogleOneTap(activityContext, referralCode)) {
                is AuthResult.Authenticated -> {
                    _state.update {
                        it.copy(
                            authLoading = false,
                            isAuthenticated = true,
                            needsProfileCompletion = res.needsProfileCompletion,
                            currentUser = res.user,
                            walletAccount = res.wallet,
                            snackbarMessage = if (res.isNewAccount) {
                                "Welcome to BOOYAH ARENA! Account created (${res.user.booyahId})."
                            } else {
                                "Signed in as ${res.user.ign} (${res.user.booyahId})."
                            }
                        )
                    }
                    refreshPublicOverview()
                    refreshDashboard()
                }
                is AuthResult.Error -> {
                    _state.update { it.copy(authLoading = false, authError = res.message) }
                }
                AuthResult.SignedOut -> {
                    _state.update { it.copy(authLoading = false) }
                }
            }
        }
    }

    fun signOut() {
        authRepo.clearSession()
        _state.update {
            it.copy(
                isAuthenticated = false,
                needsProfileCompletion = false,
                currentUser = null,
                walletAccount = null,
                dashboard = null,
                snackbarMessage = "Signed out securely."
            )
        }
    }

    fun refreshPublicOverview() {
        viewModelScope.launch {
            arenaRepo.fetchPublicOverview().onSuccess { overview ->
                _state.update { it.copy(publicOverview = overview) }
            }
        }
    }

    fun refreshDashboard() {
        viewModelScope.launch {
            arenaRepo.fetchDashboard().onSuccess { dash ->
                _state.update {
                    it.copy(
                        currentUser = dash.user,
                        walletAccount = dash.walletAccount ?: it.walletAccount,
                        walletReconciliation = dash.walletReconciliation,
                        dashboard = dash
                    )
                }
            }
        }
    }

    fun openTournamentDetail(id: String, silent: Boolean = false) {
        viewModelScope.launch {
            if (!silent) {
                _state.update { it.copy(detailLoading = true) }
            }
            arenaRepo.fetchTournamentDetail(id)
                .onSuccess { detail ->
                    _state.update { it.copy(detailLoading = false, selectedTournamentDetail = detail) }
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(detailLoading = false, snackbarMessage = err.message ?: "Failed to load tournament.")
                    }
                }
        }
    }

    fun closeTournamentDetail() {
        _state.update { it.copy(selectedTournamentDetail = null) }
    }

    fun completeProfile(ign: String, ffUid: String, referralCode: String? = null) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            authRepo.completeProfile(ign, ffUid, referralCode)
                .onSuccess { res ->
                    _state.update {
                        it.copy(
                            busyAction = false,
                            currentUser = res.user,
                            walletAccount = res.walletAccount ?: it.walletAccount,
                            needsProfileCompletion = res.needsProfileCompletion,
                            snackbarMessage = "Player profile linked (${res.user.booyahId})."
                        )
                    }
                    refreshDashboard()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun updateProfile(ign: String?, ffUid: String?, bgmiUid: String?, codmUid: String?) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            authRepo.updateProfile(
                UpdateProfileRequest(
                    ign = ign?.trim()?.ifBlank { null },
                    ffUid = ffUid?.trim()?.ifBlank { null },
                    bgmiUid = bgmiUid?.trim()?.ifBlank { null },
                    codmUid = codmUid?.trim()?.ifBlank { null }
                )
            ).onSuccess { res ->
                _state.update {
                    it.copy(
                        busyAction = false,
                        currentUser = res.user,
                        walletAccount = res.walletAccount ?: it.walletAccount,
                        snackbarMessage = "Profile updated."
                    )
                }
                refreshDashboard()
            }.onFailure { err ->
                _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
            }
        }
    }

    fun claimDailyPoints() {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            arenaRepo.claimDailyPoints()
                .onSuccess { res ->
                    _state.update {
                        it.copy(
                            busyAction = false,
                            currentUser = res.user ?: it.currentUser,
                            snackbarMessage = res.message
                        )
                    }
                    refreshDashboard()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun registerSinglePlayer(
        tournamentId: String,
        playerName: String,
        ign: String,
        ffUid: String,
        rank: String,
        level: Int,
        paymentMethod: String,
        utrRef: String?
    ) {
        val cleanName = playerName.trim()
        val cleanIgn = ign.trim()
        val cleanUid = ffUid.trim()
        if (cleanName.length < 2 || cleanIgn.length < 2 || !cleanUid.matches(Regex("^\\d{8,12}$"))) {
            _state.update { it.copy(snackbarMessage = "Enter valid Player Name, IGN (2-24 chars), and 8-12 digit Free Fire UID.") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            val req = TournamentRegisterRequest(
                teamName = cleanIgn,
                captainName = cleanName,
                captainUid = cleanUid,
                roster = listOf(
                    RosterPlayerInput(
                        playerName = cleanName,
                        ign = cleanIgn,
                        ffUid = cleanUid,
                        currentRank = rank,
                        playerLevel = level
                    )
                ),
                paymentMethod = paymentMethod,
                transactionRef = utrRef?.trim()?.ifBlank { null }
            )
            arenaRepo.registerTournament(tournamentId, req)
                .onSuccess {
                    _state.update { it.copy(busyAction = false, snackbarMessage = "Single Player registration submitted!") }
                    openTournamentDetail(tournamentId, silent = true)
                    refreshDashboard()
                    refreshPublicOverview()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun registerTeam(
        tournamentId: String,
        teamId: String?,
        teamName: String,
        roster: List<RosterPlayerInput>,
        paymentMethod: String,
        utrRef: String?
    ) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            val req = TournamentRegisterRequest(
                teamId = teamId,
                teamName = teamName.trim(),
                captainName = roster.firstOrNull()?.playerName,
                captainUid = roster.firstOrNull()?.ffUid,
                roster = if (teamId == null) roster else null,
                paymentMethod = paymentMethod,
                transactionRef = utrRef?.trim()?.ifBlank { null }
            )
            arenaRepo.registerTournament(tournamentId, req)
                .onSuccess {
                    _state.update { it.copy(busyAction = false, snackbarMessage = "Team registration submitted!") }
                    openTournamentDetail(tournamentId, silent = true)
                    refreshDashboard()
                    refreshPublicOverview()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun cancelRegistration(registrationId: String, tournamentId: String) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            arenaRepo.cancelRegistration(registrationId)
                .onSuccess {
                    _state.update { it.copy(busyAction = false, snackbarMessage = "Registration cancelled.") }
                    openTournamentDetail(tournamentId, silent = true)
                    refreshDashboard()
                    refreshPublicOverview()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun createTeam(name: String, tag: String, mode: String) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            arenaRepo.createTeam(name.trim(), tag.trim(), mode)
                .onSuccess {
                    _state.update { it.copy(busyAction = false, snackbarMessage = "Team created and saved!") }
                    refreshDashboard()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun joinTeam(inviteCode: String) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            arenaRepo.joinTeam(inviteCode.trim())
                .onSuccess {
                    _state.update { it.copy(busyAction = false, snackbarMessage = "Joined team successfully!") }
                    refreshDashboard()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun requestWithdrawal(amount: Double, method: String, destination: String) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            arenaRepo.requestWithdrawal(amount, method, destination.trim())
                .onSuccess {
                    _state.update { it.copy(busyAction = false, snackbarMessage = "Withdrawal request submitted for verification.") }
                    refreshDashboard()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }

    fun markNotificationRead(id: String) {
        viewModelScope.launch {
            arenaRepo.markNotificationRead(id).onSuccess { refreshDashboard() }
        }
    }

    fun markAllNotificationsRead() {
        viewModelScope.launch {
            arenaRepo.markAllNotificationsRead().onSuccess { refreshDashboard() }
        }
    }

    fun clearNotifications() {
        viewModelScope.launch {
            arenaRepo.clearNotifications().onSuccess { refreshDashboard() }
        }
    }

    fun createTicket(subject: String, category: String, message: String) {
        viewModelScope.launch {
            _state.update { it.copy(busyAction = true) }
            arenaRepo.createTicket(subject.trim(), category, message.trim())
                .onSuccess {
                    _state.update { it.copy(busyAction = false, snackbarMessage = "Support ticket opened.") }
                    refreshDashboard()
                }
                .onFailure { err ->
                    _state.update { it.copy(busyAction = false, snackbarMessage = err.message) }
                }
        }
    }
}
