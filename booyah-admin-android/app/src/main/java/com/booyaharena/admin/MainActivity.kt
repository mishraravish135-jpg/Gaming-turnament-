package com.booyaharena.admin

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Security
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.booyaharena.admin.data.model.AdminDepartment
import com.booyaharena.admin.ui.screens.*
import com.booyaharena.admin.ui.theme.AdminColors
import com.booyaharena.admin.ui.theme.BooyahAdminTheme
import com.booyaharena.admin.ui.viewmodel.AdminViewModel
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val viewModel: AdminViewModel by viewModels()

    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            BooyahAdminTheme {
                val state by viewModel.state.collectAsState()
                val snackbarHostState = remember { SnackbarHostState() }
                val drawerState = rememberDrawerState(DrawerValue.Closed)
                val scope = rememberCoroutineScope()

                LaunchedEffect(state.snackbarMessage) {
                    state.snackbarMessage?.let { msg ->
                        snackbarHostState.showSnackbar(msg)
                        viewModel.clearMessage()
                    }
                }

                when {
                    state.initializing -> {
                        Box(Modifier.fillMaxSize().background(AdminColors.Background), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = AdminColors.Violet)
                        }
                    }
                    !state.isAuthenticated || state.admin == null -> {
                        AdminLoginScreen(
                            authLoading = state.authLoading,
                            authError = state.authError,
                            onLoginWithEmail = viewModel::signInWithEmail,
                            onLoginOwnerGoogle = viewModel::signInOwnerWithGoogle
                        )
                    }
                    else -> {
                        ModalNavigationDrawer(
                            drawerState = drawerState,
                            drawerContent = {
                                ModalDrawerSheet(
                                    drawerContainerColor = AdminColors.Surface,
                                    modifier = Modifier.width(300.dp)
                                ) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxHeight()
                                            .verticalScroll(rememberScrollState())
                                            .padding(12.dp)
                                    ) {
                                        Text(
                                            text = if (state.admin!!.isOwner) "OWNER COMMAND" else "ADMIN CONSOLE",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = AdminColors.Violet
                                        )
                                        Text(state.admin!!.displayName, fontWeight = FontWeight.Bold)
                                        Text(state.admin!!.email, style = MaterialTheme.typography.bodyMedium)
                                        HorizontalDivider(Modifier.padding(vertical = 10.dp), color = AdminColors.Border)

                                        state.accessibleDepartments.forEach { dept ->
                                            NavigationDrawerItem(
                                                label = { Text(dept.title) },
                                                selected = state.selectedDepartment == dept,
                                                onClick = {
                                                    viewModel.selectDepartment(dept)
                                                    scope.launch { drawerState.close() }
                                                }
                                            )
                                        }

                                        HorizontalDivider(Modifier.padding(vertical = 10.dp), color = AdminColors.Border)
                                        TextButton(onClick = {
                                            scope.launch { drawerState.close() }
                                            viewModel.signOut()
                                        }) {
                                            Text("Sign Out", color = AdminColors.Crimson)
                                        }
                                    }
                                }
                            }
                        ) {
                            Scaffold(
                                containerColor = AdminColors.Background,
                                snackbarHost = { SnackbarHost(snackbarHostState) },
                                topBar = {
                                    TopAppBar(
                                        colors = TopAppBarDefaults.topAppBarColors(containerColor = AdminColors.Surface),
                                        navigationIcon = {
                                            IconButton(onClick = { scope.launch { drawerState.open() } }) {
                                                Icon(Icons.Default.Menu, contentDescription = "Departments")
                                            }
                                        },
                                        title = {
                                            Column {
                                                Text(state.selectedDepartment.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                                Text(
                                                    text = if (state.admin!!.isOwner) "OWNER • FULL RBAC" else "SUB-ADMIN • SCOPED",
                                                    style = MaterialTheme.typography.labelMedium
                                                )
                                            }
                                        },
                                        actions = {
                                            IconButton(onClick = { viewModel.openReauthDialog() }) {
                                                Icon(Icons.Default.Security, contentDescription = "Verify Reauth", tint = AdminColors.Amber)
                                            }
                                            IconButton(onClick = { viewModel.refreshAllData() }) {
                                                Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = AdminColors.Cyan)
                                            }
                                        }
                                    )
                                }
                            ) { innerPadding ->
                                Box(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .padding(innerPadding)
                                        .background(AdminColors.Background)
                                ) {
                                    if (state.selectedDepartment.number <= 10) {
                                        OperationsDepartmentsView(
                                            dept = state.selectedDepartment,
                                            state = state,
                                            vm = viewModel
                                        )
                                    } else {
                                        GovernanceAiDepartmentsView(
                                            dept = state.selectedDepartment,
                                            state = state,
                                            vm = viewModel
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                if (state.reauthPromptNeeded) {
                    var reauthPassword by remember { mutableStateOf("") }
                    AlertDialog(
                        onDismissRequest = { viewModel.dismissReauthDialog() },
                        containerColor = AdminColors.Surface,
                        title = { Text("Administrator Reauthentication Required", color = AdminColors.Amber) },
                        text = {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Confirm your Administrator password to authorize sensitive financial, player, or security actions.", style = MaterialTheme.typography.bodyMedium)
                                OutlinedTextField(
                                    value = reauthPassword,
                                    onValueChange = { reauthPassword = it },
                                    label = { Text("Admin Password") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true
                                )
                            }
                        },
                        confirmButton = {
                            Button(onClick = { viewModel.submitReauth(reauthPassword) }, enabled = !state.busy && reauthPassword.isNotBlank()) {
                                Text("Verify")
                            }
                        },
                        dismissButton = {
                            TextButton(onClick = { viewModel.dismissReauthDialog() }) { Text("Cancel") }
                        }
                    )
                }
            }
        }
    }
}
