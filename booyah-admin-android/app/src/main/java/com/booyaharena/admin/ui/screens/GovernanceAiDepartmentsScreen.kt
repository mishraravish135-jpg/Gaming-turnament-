package com.booyaharena.admin.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.booyaharena.admin.data.model.AdminDepartment
import com.booyaharena.admin.ui.theme.AdminColors
import com.booyaharena.admin.ui.viewmodel.AdminUiState
import com.booyaharena.admin.ui.viewmodel.AdminViewModel

@Composable
fun GovernanceAiDepartmentsView(
    dept: AdminDepartment,
    state: AdminUiState,
    vm: AdminViewModel
) {
    val ov = state.overview
    when (dept) {
        AdminDepartment.REPORTS_ANALYTICS -> {
            val rec = ov.financialReconciliation
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (rec != null) {
                    item {
                        AdminCard {
                            Text("FINANCIAL RECONCILIATION", style = MaterialTheme.typography.labelMedium)
                            Spacer(Modifier.height(6.dp))
                            Text("Verified Entry Fees: ₹${"%.2f".format(rec.totalEntryFeesVerified)}", color = AdminColors.Emerald)
                            Text("Total Withdrawals Paid: ₹${"%.2f".format(rec.totalWithdrawalsPaid)}")
                            Text("Player Wallet Liability: ₹${"%.2f".format(rec.totalPlayerWalletLiability)}")
                            Text(
                                text = "Ledger Discrepancy: ₹${"%.2f".format(rec.walletDiscrepancyAmount)} (${if (rec.reconciliationHealthy) "HEALTHY" else "ALERT"})",
                                color = if (rec.reconciliationHealthy) AdminColors.Emerald else AdminColors.Crimson,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
                item { Text("SLOT FILL & REGISTRATION TRENDS", style = MaterialTheme.typography.labelMedium) }
                items(ov.registrationTrends, key = { it.tournamentId }) { tr ->
                    AdminCard {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(tr.title, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            Text("${tr.fillPercent.toInt()}% Fill", color = AdminColors.Cyan)
                        }
                        Text("${tr.confirmedSquads}/${tr.maxSlots} Confirmed • ${tr.availableSlots} Open • ${tr.status}", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }

        AdminDepartment.SYSTEM_MONITORING -> {
            val isOwner = state.admin?.isOwner == true
            val settings = ov.settings
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    AdminCard {
                        Text("SHARED BACKEND & PLATFORM HEALTH", style = MaterialTheme.typography.labelMedium)
                        Spacer(Modifier.height(6.dp))
                        val h = state.projectHealth
                        Text("Status: ${h?.status?.uppercase() ?: "HEALTHY"}", color = AdminColors.Emerald, fontWeight = FontWeight.Bold)
                        Text("Session Timeout: ${settings.sessionTimeoutMinutes}m • Reauth Window: ${settings.reauthWindowMinutes}m", style = MaterialTheme.typography.bodyMedium)
                        Text("Maintenance Mode: ${if (settings.maintenanceMode) "ACTIVE" else "OFF"}", style = MaterialTheme.typography.bodyMedium)
                        Text("Emergency Lockdown: ${if (settings.emergencyLockdown) "LOCKED" else "OFF"}", color = if (settings.emergencyLockdown) AdminColors.Crimson else AdminColors.Emerald)
                        if (isOwner) {
                            Spacer(Modifier.height(10.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(onClick = { vm.toggleMaintenance(!settings.maintenanceMode) }, enabled = !state.busy) {
                                    Text(if (settings.maintenanceMode) "Disable Maintenance" else "Enable Maintenance")
                                }
                                Button(
                                    onClick = { vm.toggleLockdown(!settings.emergencyLockdown) },
                                    enabled = !state.busy,
                                    colors = ButtonDefaults.buttonColors(containerColor = if (settings.emergencyLockdown) AdminColors.Emerald else AdminColors.Crimson)
                                ) {
                                    Text(if (settings.emergencyLockdown) "Lift Lockdown" else "Emergency Lockdown")
                                }
                            }
                        }
                    }
                }
            }
        }

        AdminDepartment.DATABASE_BACKUP -> {
            var label by remember { mutableStateOf("Admin Android Snapshot") }
            val backups = state.ownerSecurity?.backups.orEmpty()
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    AdminCard {
                        Text("ENCRYPTED DATABASE SNAPSHOTS (OWNER ONLY)", style = MaterialTheme.typography.labelMedium)
                        Spacer(Modifier.height(6.dp))
                        OutlinedTextField(value = label, onValueChange = { label = it }, label = { Text("Backup Snapshot Label") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(8.dp))
                        Button(onClick = { vm.createBackup(label.trim()) }, enabled = !state.busy) {
                            Text("Create AES-256-GCM Backup")
                        }
                    }
                }
                items(backups, key = { it.id }) { b ->
                    AdminCard {
                        Text("${b.label} (${b.id})", fontWeight = FontWeight.Bold)
                        Text("${b.sizeBytes} bytes • SHA256: ${b.sha256.take(16)}...", style = MaterialTheme.typography.bodyMedium)
                        Text("Sandbox Restore: ${b.lastSandboxTestPassed?.let { if (it) "PASSED" else "FAILED" } ?: "Not Run"}", color = AdminColors.Cyan)
                        Spacer(Modifier.height(6.dp))
                        OutlinedButton(onClick = { vm.sandboxTestBackup(b.id) }, enabled = !state.busy) {
                            Text("Run Sandbox Restore Test")
                        }
                    }
                }
            }
        }

        AdminDepartment.SECURITY_AUDIT_LOGS -> {
            val isOwner = state.admin?.isOwner == true
            val incidents = state.ownerSecurity?.incidents.orEmpty()
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (isOwner) {
                    item {
                        AdminCard {
                            Text("OWNER RBAC & SESSION CONTROLS", style = MaterialTheme.typography.labelMedium)
                            Spacer(Modifier.height(6.dp))
                            Text("Manage Sub-Admins (${ov.admins.size}) & active tokens.", style = MaterialTheme.typography.bodyMedium)
                            Spacer(Modifier.height(6.dp))
                            OutlinedButton(
                                onClick = { vm.revokeAllSubAdmins() },
                                enabled = !state.busy,
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = AdminColors.Crimson)
                            ) {
                                Text("Revoke All Sub-Admin Sessions")
                            }
                        }
                    }
                    items(ov.admins, key = { it.id }) { adm ->
                        AdminCard {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("${adm.displayName} (${adm.email})", fontWeight = FontWeight.Bold)
                                Text(if (adm.isOwner) "OWNER" else if (adm.active) "SUB-ADMIN" else "REVOKED", color = if (adm.isOwner) AdminColors.Violet else AdminColors.Cyan)
                            }
                            Text("Sections: ${adm.permissions.joinToString(", ")}", style = MaterialTheme.typography.bodyMedium)
                            if (!adm.isOwner) {
                                Spacer(Modifier.height(6.dp))
                                OutlinedButton(onClick = { vm.updateSubAdmin(adm.id, adm.permissions, !adm.active) }, enabled = !state.busy) {
                                    Text(if (adm.active) "Disable Sub-Admin" else "Enable Sub-Admin")
                                }
                            }
                        }
                    }
                    if (incidents.isNotEmpty()) {
                        item { Text("SECURITY INCIDENTS & PROBES (${incidents.size})", style = MaterialTheme.typography.labelMedium, color = AdminColors.Crimson) }
                        items(incidents.take(20), key = { it.id }) { inc ->
                            AdminCard {
                                Text("${inc.type} [${inc.severity.uppercase()}]", fontWeight = FontWeight.Bold, color = AdminColors.Amber)
                                Text("${inc.detail} (${inc.actorEmail ?: inc.ip})", style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }

                item { Text("IMMUTABLE AUDIT LOGS (${ov.auditLogs.size})", style = MaterialTheme.typography.labelMedium) }
                items(ov.auditLogs.take(40), key = { it.id }) { log ->
                    AdminCard {
                        Text("${log.action} • ${log.adminIgn}", fontWeight = FontWeight.Bold, color = AdminColors.Cyan)
                        Text(log.details, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }

        AdminDepartment.AI_MANAGEMENT -> {
            val isOwner = state.admin?.isOwner == true
            val ai = state.aiDashboard
            var question by remember { mutableStateOf("") }
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    AdminCard {
                        Text("AI GOVERNANCE & ENGINE CONTROL", style = MaterialTheme.typography.labelMedium)
                        Spacer(Modifier.height(6.dp))
                        Text("Autonomous AI Switch: ${if (ai?.globalAutonomousAiEnabled == true) "ACTIVE" else "OFF"}", color = AdminColors.Cyan, fontWeight = FontWeight.Bold)
                        Text(ai?.aiStatusMessage ?: "Ready", style = MaterialTheme.typography.bodyMedium)
                        if (isOwner && ai != null) {
                            Spacer(Modifier.height(8.dp))
                            Button(
                                onClick = { vm.toggleGlobalAi(!ai.globalAutonomousAiEnabled) },
                                enabled = !state.busy
                            ) {
                                Text(if (ai.globalAutonomousAiEnabled) "Disable Global AI" else "Enable Global AI")
                            }
                        }
                    }
                }
                item {
                    AdminCard {
                        Text("MASTER AI OPERATIONAL QUERY", style = MaterialTheme.typography.labelMedium)
                        Spacer(Modifier.height(6.dp))
                        OutlinedTextField(value = question, onValueChange = { question = it }, label = { Text("Ask Master AI about platform telemetry...") }, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(6.dp))
                        Button(
                            onClick = { vm.askMasterAi(question.trim()) },
                            enabled = !state.busy && question.trim().length >= 3
                        ) { Text("Ask Master AI") }
                        state.lastAiAnswer?.let { ans ->
                            Spacer(Modifier.height(8.dp))
                            Text(ans, style = MaterialTheme.typography.bodyMedium, color = AdminColors.TextPrimary)
                        }
                    }
                }
                val errs = ai?.capturedErrors.orEmpty()
                if (errs.isNotEmpty()) {
                    item { Text("CAPTURED RUNTIME ERRORS (${errs.size})", style = MaterialTheme.typography.labelMedium) }
                    items(errs.take(15), key = { it.id }) { er ->
                        AdminCard {
                            Text("${er.feature} (${er.source}) • ${er.occurrences}x", fontWeight = FontWeight.Bold, color = AdminColors.Amber)
                            Text(er.message, style = MaterialTheme.typography.bodyMedium)
                            if (!er.resolved) {
                                Spacer(Modifier.height(6.dp))
                                OutlinedButton(onClick = { vm.resolveAiError(er.id) }) { Text("Mark Resolved") }
                            }
                        }
                    }
                }
            }
        }

        else -> Unit
    }
}
