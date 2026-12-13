package com.booyaharena.player

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Leaderboard
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import com.booyaharena.player.ui.screens.*
import com.booyaharena.player.ui.theme.BooyahColors
import com.booyaharena.player.ui.theme.BooyahPlayerTheme
import com.booyaharena.player.ui.viewmodel.PlayerViewModel

private enum class PlayerTab(val label: String, val icon: ImageVector) {
    Home("Home", Icons.Default.Home),
    Arenas("Arenas", Icons.Default.EmojiEvents),
    History("Standings", Icons.Default.Leaderboard),
    Wallet("Wallet", Icons.Default.AccountBalanceWallet),
    Account("Profile", Icons.Default.Person)
}

class MainActivity : ComponentActivity() {
    private val viewModel: PlayerViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            BooyahPlayerTheme {
                val state by viewModel.state.collectAsState()
                val snackbarHostState = remember { SnackbarHostState() }
                var selectedTab by remember { mutableStateOf(PlayerTab.Home) }
                var showNotifications by remember { mutableStateOf(false) }
                var showAlarmDashboard by remember { mutableStateOf(false) }

                LaunchedEffect(state.snackbarMessage) {
                    state.snackbarMessage?.let { msg ->
                        snackbarHostState.showSnackbar(msg)
                        viewModel.clearMessage()
                    }
                }

                Scaffold(
                    containerColor = BooyahColors.Background,
                    snackbarHost = { SnackbarHost(snackbarHostState) },
                    bottomBar = {
                        if (state.isAuthenticated &&
                            !state.needsProfileCompletion &&
                            state.selectedTournamentDetail == null &&
                            !showNotifications &&
                            !showAlarmDashboard
                        ) {
                            NavigationBar(containerColor = BooyahColors.Surface) {
                                PlayerTab.entries.forEach { tab ->
                                    NavigationBarItem(
                                        selected = selectedTab == tab,
                                        onClick = { selectedTab = tab },
                                        icon = { Icon(tab.icon, contentDescription = tab.label) },
                                        label = { Text(tab.label) }
                                    )
                                }
                            }
                        }
                    }
                ) { innerPadding ->
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(innerPadding)
                            .background(BooyahColors.Background)
                    ) {
                        when {
                            state.initializing -> {
                                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator(color = BooyahColors.Cyan)
                                }
                            }
                            !state.isAuthenticated || state.currentUser == null -> {
                                GoogleLoginScreen(
                                    authLoading = state.authLoading,
                                    authError = state.authError,
                                    onContinueWithGoogle = { act, ref ->
                                        viewModel.signInWithGoogle(act, ref)
                                    }
                                )
                            }
                            state.needsProfileCompletion -> {
                                ProfileCompletionScreen(
                                    defaultIgn = state.currentUser!!.ign,
                                    booyahId = state.currentUser!!.booyahId,
                                    busy = state.busyAction,
                                    onSubmit = { ign, uid, ref ->
                                        viewModel.completeProfile(ign, uid, ref)
                                    },
                                    onSignOut = { viewModel.signOut() }
                                )
                            }
                            state.selectedTournamentDetail != null -> {
                                TournamentDetailScreen(
                                    detail = state.selectedTournamentDetail!!,
                                    user = state.currentUser!!,
                                    walletBalance = state.walletAccount?.availableBalance ?: state.currentUser!!.walletBalance,
                                    teams = state.dashboard?.teams.orEmpty(),
                                    busy = state.busyAction,
                                    onBack = { viewModel.closeTournamentDetail() },
                                    onRegisterSingle = viewModel::registerSinglePlayer,
                                    onRegisterTeam = viewModel::registerTeam,
                                    onCancelRegistration = viewModel::cancelRegistration
                                )
                            }
                            showAlarmDashboard -> {
                                AlarmPermissionDashboardScreen(
                                    onBack = { showAlarmDashboard = false }
                                )
                            }
                            showNotifications -> {
                                Column(Modifier.fillMaxSize()) {
                                    TextButton(onClick = { showNotifications = false }) {
                                        Text("< Back to Dashboard", color = BooyahColors.Cyan)
                                    }
                                    NotificationsScreen(
                                        userId = state.currentUser!!.id,
                                        dashboard = state.dashboard,
                                        onMarkRead = viewModel::markNotificationRead,
                                        onMarkAllRead = viewModel::markAllNotificationsRead,
                                        onClearAll = viewModel::clearNotifications,
                                        onOpenAlarmDashboard = { showAlarmDashboard = true }
                                    )
                                }
                            }
                            else -> {
                                when (selectedTab) {
                                    PlayerTab.Home -> DashboardScreen(
                                        user = state.currentUser!!,
                                        wallet = state.walletAccount,
                                        overview = state.publicOverview,
                                        dashboard = state.dashboard,
                                        busy = state.busyAction,
                                        onClaimDaily = viewModel::claimDailyPoints,
                                        onRefresh = {
                                            viewModel.refreshPublicOverview()
                                            viewModel.refreshDashboard()
                                        },
                                        onOpenTournament = { viewModel.openTournamentDetail(it) },
                                        onOpenWallet = { selectedTab = PlayerTab.Wallet },
                                        onOpenNotifications = { showNotifications = true }
                                    )
                                    PlayerTab.Arenas -> TournamentsScreen(
                                        tournaments = state.publicOverview.tournaments,
                                        onSelectTournament = { viewModel.openTournamentDetail(it) }
                                    )
                                    PlayerTab.History -> HistoryLeaderboardScreen(
                                        dashboard = state.dashboard,
                                        overview = state.publicOverview
                                    )
                                    PlayerTab.Wallet -> WalletScreen(
                                        user = state.currentUser!!,
                                        wallet = state.walletAccount,
                                        dashboard = state.dashboard,
                                        busy = state.busyAction,
                                        onRequestWithdraw = viewModel::requestWithdrawal
                                    )
                                    PlayerTab.Account -> ProfileSupportScreen(
                                        user = state.currentUser!!,
                                        dashboard = state.dashboard,
                                        busy = state.busyAction,
                                        onUpdateProfile = viewModel::updateProfile,
                                        onCreateTeam = viewModel::createTeam,
                                        onJoinTeam = viewModel::joinTeam,
                                        onCreateTicket = viewModel::createTicket,
                                        onSignOut = viewModel::signOut
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
