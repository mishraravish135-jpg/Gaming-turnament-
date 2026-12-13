package com.booyaharena.admin.ui.viewmodel

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.booyaharena.admin.data.model.*
import com.booyaharena.admin.data.remote.BooyahAdminApiClient
import com.booyaharena.admin.data.repo.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AdminUiState(
    val initializing: Boolean = true,
    val authLoading: Boolean = false,
    val isAuthenticated: Boolean = false,
    val admin: AdminAccountDto? = null,
    val session: AdminSessionDto? = null,
    val accessibleDepartments: List<AdminDepartment> = emptyList(),
    val selectedDepartment: AdminDepartment = AdminDepartment.ADMIN_OVERVIEW,
    val overview: AdminOverviewResponse = AdminOverviewResponse(),
    val ownerSecurity: OwnerSecurityOverviewResponse? = null,
    val projectHealth: ProjectHealthResponse? = null,
    val aiDashboard: AiControlSnapshotResponse? = null,
    val lastAiAnswer: String? = null,
    val busy: Boolean = false,
    val reauthPromptNeeded: Boolean = false,
    val snackbarMessage: String? = null,
    val authError: String? = null
)

class AdminViewModel(application: Application) : AndroidViewModel(application) {
    private var authRepoRef: AdminAuthRepository? = null
    private val api = BooyahAdminApiClient.create(tokenProvider = { authRepoRef?.getStoredToken() })
    private val authRepo = AdminAuthRepository(application, api).also { authRepoRef = it }
    private val opsRepo = AdminOpsRepository(api)

    private val _state = MutableStateFlow(AdminUiState())
    val state: StateFlow<AdminUiState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            when (val res = authRepo.restoreSession()) {
                is AdminAuthResult.Authenticated -> onAuthenticated(res.admin, res.session)
                else -> _state.update { it.copy(initializing = false, isAuthenticated = false) }
            }
        }
    }

    fun clearMessage() {
        _state.update { it.copy(snackbarMessage = null, authError = null) }
    }

    fun selectDepartment(dept: AdminDepartment) {
        if (dept.isAccessibleBy(_state.value.admin)) {
            _state.update { it.copy(selectedDepartment = dept) }
        }
    }

    fun signInWithEmail(email: String, password: String) {
        viewModelScope.launch {
            _state.update { it.copy(authLoading = true, authError = null) }
            when (val res = authRepo.signInWithEmailPassword(email, password)) {
                is AdminAuthResult.Authenticated -> onAuthenticated(res.admin, res.session)
                is AdminAuthResult.Error -> _state.update { it.copy(authLoading = false, authError = res.message) }
                AdminAuthResult.SignedOut -> _state.update { it.copy(authLoading = false) }
            }
        }
    }

    fun signInOwnerWithGoogle(activityContext: Context) {
        viewModelScope.launch {
            _state.update { it.copy(authLoading = true, authError = null) }
            when (val res = authRepo.signInOwnerWithGoogle(activityContext)) {
                is AdminAuthResult.Authenticated -> onAuthenticated(res.admin, res.session)
                is AdminAuthResult.Error -> _state.update { it.copy(authLoading = false, authError = res.message) }
                AdminAuthResult.SignedOut -> _state.update { it.copy(authLoading = false) }
            }
        }
    }

    private fun onAuthenticated(admin: AdminAccountDto, session: AdminSessionDto) {
        val allowed = AdminDepartment.entries.filter { it.isAccessibleBy(admin) }
        _state.update {
            it.copy(
                initializing = false,
                authLoading = false,
                isAuthenticated = true,
                admin = admin,
                session = session,
                accessibleDepartments = allowed,
                selectedDepartment = allowed.firstOrNull() ?: AdminDepartment.ADMIN_OVERVIEW
            )
        }
        refreshAllData()
    }

    fun refreshAllData() {
        viewModelScope.launch {
            opsRepo.loadOverview().onSuccess { ov ->
                _state.update { it.copy(overview = ov) }
            }
            val currentAdmin = _state.value.admin ?: return@launch
            if (AdminDepartment.SYSTEM_MONITORING.isAccessibleBy(currentAdmin)) {
                opsRepo.loadProjectHealth().onSuccess { h -> _state.update { it.copy(projectHealth = h) } }
            }
            if (currentAdmin.isOwner) {
                opsRepo.loadOwnerSecurityOverview().onSuccess { sec ->
                    _state.update { it.copy(ownerSecurity = sec) }
                }
            }
            if (AdminDepartment.AI_MANAGEMENT.isAccessibleBy(currentAdmin)) {
                opsRepo.loadAiDashboard().onSuccess { ai -> _state.update { it.copy(aiDashboard = ai) } }
            }
        }
    }

    fun dismissReauthDialog() {
        _state.update { it.copy(reauthPromptNeeded = false) }
    }

    fun openReauthDialog() {
        _state.update { it.copy(reauthPromptNeeded = true) }
    }

    fun submitReauth(password: String) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true) }
            authRepo.reauthenticateWithPassword(password)
                .onSuccess {
                    _state.update {
                        it.copy(busy = false, reauthPromptNeeded = false, snackbarMessage = "Reauthentication verified for sensitive actions.")
                    }
                }
                .onFailure { err ->
                    _state.update { it.copy(busy = false, snackbarMessage = err.message) }
                }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            authRepo.signOut()
            _state.update {
                AdminUiState(initializing = false, isAuthenticated = false, snackbarMessage = "Signed out from Admin Console.")
            }
        }
    }

    private fun runMutation(successMsg: String, action: suspend () -> Result<AdminSimpleOk>) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true) }
            action()
                .onSuccess {
                    _state.update { it.copy(busy = false, snackbarMessage = successMsg) }
                    refreshAllData()
                }
                .onFailure { err ->
                    val needReauth = err is ReauthRequiredException
                    _state.update {
                        it.copy(
                            busy = false,
                            reauthPromptNeeded = needReauth,
                            snackbarMessage = err.message ?: "Operation failed."
                        )
                    }
                }
        }
    }

    fun createTournament(title: String, mode: String, entryFee: Double, prizePool: Double, maxSlots: Int, map: String) {
        val nowPlus1d = java.time.Instant.now().plusSeconds(86400).toString()
        val deadline = java.time.Instant.now().plusSeconds(72000).toString()
        runMutation("Tournament created.") {
            opsRepo.createTournament(
                title = title,
                mode = mode,
                entryType = if (entryFee > 0) "Paid" else "Free",
                entryFee = entryFee,
                prizePool = prizePool,
                maxSlots = maxSlots,
                map = map,
                startTimeIso = nowPlus1d,
                deadlineIso = deadline
            )
        }
    }

    fun updateTournamentStatus(id: String, status: String) =
        runMutation("Tournament status -> $status") { opsRepo.updateTournamentStatus(id, status) }

    fun togglePlayerSuspension(player: AdminPlayerDto) {
        val next = if (player.status == "suspended") "active" else "suspended"
        runMutation("Player ${player.ign} -> $next") { opsRepo.setPlayerStatus(player.id, next) }
    }

    fun approveTeam(regId: String) =
        runMutation("Team registration approved.") { opsRepo.approveTeamRegistration(regId) }

    fun rejectTeam(regId: String) =
        runMutation("Team registration rejected.") { opsRepo.rejectTeamRegistration(regId, "Rejected by Admin") }

    fun reviewPayment(paymentId: String, status: String) =
        runMutation("Payment marked $status.") { opsRepo.reviewPayment(paymentId, status, "$status via Admin App") }

    fun processWithdrawal(id: String, action: String) =
        runMutation("Withdrawal $action.") { opsRepo.processWithdrawal(id, action, "$action via Admin App") }

    fun fundWallet(userId: String, amount: Double, reason: String) =
        runMutation("Credited ₹$amount to wallet.") { opsRepo.fundWallet(userId, amount, reason) }

    fun setWalletSecurityStatus(userId: String, status: String, reason: String) =
        runMutation("Wallet status -> $status.") { opsRepo.setWalletSecurityStatus(userId, status, reason) }

    fun updateMatchStatus(matchId: String, status: String) =
        runMutation("Match status -> $status") { opsRepo.updateMatchStatus(matchId, status) }

    fun publishRoomCredentials(matchId: String, roomId: String, password: String, note: String) =
        runMutation("Room ID & Password published.") { opsRepo.publishRoomCredentials(matchId, roomId, password, note) }

    fun verifyResult(resultId: String, status: String) =
        runMutation("Result marked $status.") { opsRepo.verifyResult(resultId, status) }

    fun declareWinner(tournamentId: String, firstTeam: String, mvpIgn: String?) =
        runMutation("Winners declared.") { opsRepo.declareTournamentWinners(tournamentId, firstTeam, mvpIgn) }

    fun toggleMaintenance(enabled: Boolean) =
        runMutation("Maintenance mode ${if (enabled) "ON" else "OFF"}.") { opsRepo.toggleMaintenanceMode(enabled) }

    fun toggleLockdown(enabled: Boolean) =
        runMutation("Emergency Lockdown ${if (enabled) "ENABLED" else "LIFTED"}.") {
            opsRepo.setEmergencyLockdown(enabled, if (enabled) "Owner Emergency Lockdown" else "")
        }

    fun createBackup(label: String) =
        runMutation("Encrypted snapshot created.") { opsRepo.createBackup(label) }

    fun sandboxTestBackup(id: String) =
        runMutation("Sandbox restore verification passed.") { opsRepo.sandboxTestBackup(id) }

    fun updateSubAdmin(id: String, perms: List<String>, active: Boolean) =
        runMutation("Sub-Admin permissions updated.") { opsRepo.updateSubAdminPermissions(id, perms, active) }

    fun revokeAllSubAdmins() =
        runMutation("All Sub-Admin sessions revoked.") { opsRepo.revokeAllSubAdmins() }

    fun toggleGlobalAi(enabled: Boolean) =
        runMutation("Global Autonomous AI -> ${if (enabled) "ON" else "OFF"}.") { opsRepo.setGlobalAiSwitch(enabled) }

    fun resolveAiError(id: String) =
        runMutation("Runtime error marked resolved.") { opsRepo.resolveAiError(id) }

    fun askMasterAi(question: String) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true) }
            opsRepo.askMasterAi(question)
                .onSuccess { res ->
                    _state.update { it.copy(busy = false, lastAiAnswer = res.answer) }
                }
                .onFailure { err ->
                    _state.update { it.copy(busy = false, snackbarMessage = err.message) }
                }
        }
    }
}
