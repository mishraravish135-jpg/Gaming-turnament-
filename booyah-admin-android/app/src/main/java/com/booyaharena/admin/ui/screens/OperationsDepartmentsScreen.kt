package com.booyaharena.admin.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booyaharena.admin.data.model.*
import com.booyaharena.admin.ui.theme.AdminColors
import com.booyaharena.admin.ui.viewmodel.AdminUiState
import com.booyaharena.admin.ui.viewmodel.AdminViewModel

@Composable
fun OperationsDepartmentsView(
    dept: AdminDepartment,
    state: AdminUiState,
    vm: AdminViewModel
) {
    val ov = state.overview
    when (dept) {
        AdminDepartment.ADMIN_OVERVIEW -> {
            val s = ov.stats
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        KpiTile("PLAYERS", "${s.totalPlayers} (${s.suspendedPlayers} susp.)", AdminColors.Cyan, Modifier.weight(1f))
                        KpiTile("REVENUE", "₹${s.verifiedRevenue.toInt()}", AdminColors.Emerald, Modifier.weight(1f))
                    }
                }
                item {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        KpiTile("LIVE MATCHES", "${s.liveMatches} / ${s.activeMatches}", AdminColors.Amber, Modifier.weight(1f))
                        KpiTile("PENDING QUEUE", "${s.pendingPayments} Pay • ${s.pendingRegistrations} Reg", AdminColors.Violet, Modifier.weight(1f))
                    }
                }
                item {
                    KpiTile("OPEN SUPPORT / DISPUTES", "${s.openTickets} Tickets • ${s.openDisputes} Disputes", AdminColors.Crimson, Modifier.fillMaxWidth())
                }
                item {
                    Text("ACTIVE ROLE ACCESS", style = MaterialTheme.typography.labelMedium)
                    Text(
                        text = if (state.admin?.isOwner == true) {
                            "Project Owner (${state.admin.email}) — Full 15/15 Department Authority"
                        } else {
                            "Department Admin (${state.admin?.email}) — Sections: ${state.admin?.permissions?.joinToString(", ")}"
                        },
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        }

        AdminDepartment.TOURNAMENT_MANAGEMENT -> {
            var showCreate by remember { mutableStateOf(false) }
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Button(onClick = { showCreate = true }, modifier = Modifier.fillMaxWidth()) {
                        Text("+ Create New Tournament")
                    }
                }
                items(ov.tournaments, key = { it.id }) { t ->
                    AdminCard {
                        Text(t.title, fontWeight = FontWeight.Bold)
                        Text("${t.mode} • ${t.map} • Fee ₹${t.entryFee.toInt()} • Pool ₹${t.prizePool.toInt()} • Slots ${t.maxSlots}", style = MaterialTheme.typography.bodyMedium)
                        Text("Status: ${t.status}", color = AdminColors.Cyan, style = MaterialTheme.typography.labelMedium)
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("Upcoming", "Live", "Completed").forEach { st ->
                                OutlinedButton(onClick = { vm.updateTournamentStatus(t.id, st) }, enabled = !state.busy) {
                                    Text(st)
                                }
                            }
                        }
                    }
                }
            }
            if (showCreate) {
                CreateTournamentDialog(
                    onDismiss = { showCreate = false },
                    onCreate = { title, mode, fee, pool, slots, map ->
                        showCreate = false
                        vm.createTournament(title, mode, fee, pool, slots, map)
                    }
                )
            }
        }

        AdminDepartment.PLAYER_MANAGEMENT -> {
            var query by remember { mutableStateOf("") }
            val filtered = ov.players.filter {
                query.isBlank() || it.ign.contains(query, true) || it.booyahId.contains(query, true) || it.ffUid.contains(query, true)
            }
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    OutlinedTextField(value = query, onValueChange = { query = it }, label = { Text("Search Player IGN, BYH UID, FF UID") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                }
                items(filtered, key = { it.id }) { p ->
                    AdminCard {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Column(Modifier.weight(1f)) {
                                Text("${p.ign} (${p.booyahId})", fontWeight = FontWeight.Bold)
                                Text("FF UID: ${p.ffUid.ifBlank { "-" }} • Wallet ₹${p.walletBalance.toInt()} • ${p.pointsBalance} PTS", style = MaterialTheme.typography.bodyMedium)
                            }
                            Text(p.status.uppercase(), color = if (p.status == "active") AdminColors.Emerald else AdminColors.Crimson, style = MaterialTheme.typography.labelMedium)
                        }
                        Spacer(Modifier.height(6.dp))
                        OutlinedButton(onClick = { vm.togglePlayerSuspension(p) }, enabled = !state.busy) {
                            Text(if (p.status == "suspended") "Restore Player" else "Suspend Player")
                        }
                    }
                }
            }
        }

        AdminDepartment.TEAM_MANAGEMENT -> {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item { Text("TEAM REGISTRATIONS (${ov.registrations.size})", style = MaterialTheme.typography.labelMedium) }
                items(ov.registrations.take(40), key = { it.id }) { reg ->
                    AdminCard {
                        Text("${reg.teamName} (Slot #${reg.slotNumber ?: "-"})", fontWeight = FontWeight.Bold)
                        Text("Status: ${reg.status} • Payment: ${reg.paymentStatus} • Captain UID: ${reg.captainUid ?: "-"}", style = MaterialTheme.typography.bodyMedium)
                        if (reg.status != "Confirmed" && reg.status != "Cancelled") {
                            Spacer(Modifier.height(6.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { vm.approveTeam(reg.id) }, enabled = !state.busy) { Text("Approve Team") }
                                OutlinedButton(onClick = { vm.rejectTeam(reg.id) }, enabled = !state.busy) { Text("Reject", color = AdminColors.Crimson) }
                            }
                        }
                    }
                }
                item { Text("SAVED TEAMS (${ov.teams.size})", style = MaterialTheme.typography.labelMedium) }
                items(ov.teams, key = { it.id }) { tm ->
                    AdminCard {
                        Text("${tm.name} [${tm.tag}] • ${tm.mode} (${tm.members.size} members)", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }

        AdminDepartment.PAYMENT_VERIFICATION -> {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(ov.payments, key = { it.id }) { pay ->
                    AdminCard {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${pay.userIgn} • ₹${pay.amount.toInt()}", fontWeight = FontWeight.Bold)
                            Text(pay.status, color = if (pay.status == "Verified") AdminColors.Emerald else AdminColors.Amber)
                        }
                        Text("${pay.tournamentTitle ?: pay.type} • ${pay.gatewayMethod} • UTR: ${pay.transactionRef}", style = MaterialTheme.typography.bodyMedium)
                        if (pay.status == "Pending") {
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { vm.reviewPayment(pay.id, "Verified") }, enabled = !state.busy) { Text("Verify UTR") }
                                OutlinedButton(onClick = { vm.reviewPayment(pay.id, "Rejected") }, enabled = !state.busy) { Text("Reject", color = AdminColors.Crimson) }
                            }
                        }
                    }
                }
            }
        }

        AdminDepartment.WITHDRAWAL_MANAGEMENT -> {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(ov.withdrawalRequests, key = { it.id }) { wd ->
                    AdminCard {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${wd.userIgn} • ₹${"%.2f".format(wd.amount)}", fontWeight = FontWeight.Bold)
                            Text(wd.stage ?: wd.status, color = AdminColors.Cyan)
                        }
                        Text("Dest: ${wd.maskedDestination ?: "-"} (${wd.method ?: "UPI"})", style = MaterialTheme.typography.bodyMedium)
                        if (wd.status == "Pending" || wd.status == "Approved" || wd.status == "Under Review") {
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { vm.processWithdrawal(wd.id, "mark_paid") }, enabled = !state.busy) { Text("Mark Paid") }
                                OutlinedButton(onClick = { vm.processWithdrawal(wd.id, "reject") }, enabled = !state.busy) { Text("Reject & Refund", color = AdminColors.Crimson) }
                            }
                        }
                    }
                }
            }
        }

        AdminDepartment.WALLET_MONITORING -> {
            var targetUserId by remember { mutableStateOf("") }
            var fundAmount by remember { mutableStateOf("") }
            var fundReason by remember { mutableStateOf("Owner Manual Credit") }
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    AdminCard {
                        Text("MANUAL WALLET CREDIT", style = MaterialTheme.typography.labelMedium)
                        Spacer(Modifier.height(6.dp))
                        OutlinedTextField(value = targetUserId, onValueChange = { targetUserId = it }, label = { Text("User ID (usr_...)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = fundAmount, onValueChange = { fundAmount = it.filter { c -> c.isDigit() || c == '.' } }, label = { Text("Amount (INR)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = fundReason, onValueChange = { fundReason = it }, label = { Text("Audit Reason") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(8.dp))
                        Button(
                            onClick = {
                                val amt = fundAmount.toDoubleOrNull() ?: 0.0
                                if (targetUserId.isNotBlank() && amt > 0.0) {
                                    vm.fundWallet(targetUserId.trim(), amt, fundReason.trim())
                                }
                            },
                            enabled = !state.busy && targetUserId.isNotBlank() && (fundAmount.toDoubleOrNull() ?: 0.0) > 0.0
                        ) { Text("Credit Player Wallet") }
                    }
                }
                if (ov.walletFraudAlerts.isNotEmpty()) {
                    item { Text("FRAUD ALERTS (${ov.walletFraudAlerts.size})", style = MaterialTheme.typography.labelMedium, color = AdminColors.Crimson) }
                    items(ov.walletFraudAlerts.take(15), key = { it.id }) { alert ->
                        AdminCard {
                            Text("${alert.title} [${alert.severity.uppercase()}]", color = AdminColors.Amber, fontWeight = FontWeight.Bold)
                            Text("${alert.playerIgn} (${alert.booyahId}): ${alert.detail}", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
                item { Text("PLAYER WALLETS (${ov.wallets.size})", style = MaterialTheme.typography.labelMedium) }
                items(ov.wallets.take(25), key = { it.walletId }) { w ->
                    AdminCard {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${w.booyahId} (${w.walletId})", fontWeight = FontWeight.Bold)
                            Text("₹${"%.2f".format(w.availableBalance)}", color = AdminColors.Emerald)
                        }
                        Text("User: ${w.userId} • Security: ${w.securityStatus}", style = MaterialTheme.typography.bodyMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { targetUserId = w.userId }) { Text("Select for Credit") }
                            OutlinedButton(onClick = {
                                val next = if (w.securityStatus == "HOLD") "ACTIVE" else "HOLD"
                                vm.setWalletSecurityStatus(w.userId, next, "Admin App security review")
                            }) { Text(if (w.securityStatus == "HOLD") "Release Hold" else "Hold Wallet") }
                        }
                    }
                }
            }
        }

        AdminDepartment.MATCH_MANAGEMENT -> {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(ov.matches, key = { it.id }) { m ->
                    AdminCard {
                        Text("${m.title} • Match #${m.matchNumber}", fontWeight = FontWeight.Bold)
                        Text("Map: ${m.map} • Status: ${m.status}", style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("Live", "In Progress", "Completed").forEach { st ->
                                OutlinedButton(onClick = { vm.updateMatchStatus(m.id, st) }, enabled = !state.busy) {
                                    Text(st)
                                }
                            }
                        }
                    }
                }
            }
        }

        AdminDepartment.ROOM_SECURITY -> {
            var editingMatch by remember { mutableStateOf<AdminMatchDto?>(null) }
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(ov.matches, key = { it.id }) { m ->
                    AdminCard {
                        Text(m.title, fontWeight = FontWeight.Bold)
                        Text("Room ID: ${m.roomId.ifBlank { "Not Set" }} • Password: ${m.roomPassword.ifBlank { "Not Set" }}", color = AdminColors.Cyan, style = MaterialTheme.typography.labelMedium)
                        Text(m.announcement.ifBlank { "No lobby note" }, style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.height(6.dp))
                        Button(onClick = { editingMatch = m }) { Text("Set & Publish Room ID / Password") }
                    }
                }
            }
            editingMatch?.let { m ->
                var roomId by remember(m.id) { mutableStateOf(m.roomId) }
                var roomPass by remember(m.id) { mutableStateOf(m.roomPassword) }
                var note by remember(m.id) { mutableStateOf(m.announcement) }
                AlertDialog(
                    onDismissRequest = { editingMatch = null },
                    containerColor = AdminColors.Surface,
                    title = { Text("Room Credentials — ${m.title}", color = AdminColors.Cyan) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(value = roomId, onValueChange = { roomId = it }, label = { Text("Room ID") }, singleLine = true)
                            OutlinedTextField(value = roomPass, onValueChange = { roomPass = it }, label = { Text("Room Password") }, singleLine = true)
                            OutlinedTextField(value = note, onValueChange = { note = it }, label = { Text("Lobby Announcement") })
                        }
                    },
                    confirmButton = {
                        Button(onClick = {
                            editingMatch = null
                            vm.publishRoomCredentials(m.id, roomId, roomPass, note)
                        }) { Text("Publish Room") }
                    },
                    dismissButton = {
                        TextButton(onClick = { editingMatch = null }) { Text("Cancel") }
                    }
                )
            }
        }

        AdminDepartment.RESULTS_LEADERBOARD -> {
            var declareTourId by remember { mutableStateOf("") }
            var firstTeam by remember { mutableStateOf("") }
            var mvpIgn by remember { mutableStateOf("") }
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    AdminCard {
                        Text("DECLARE TOURNAMENT WINNERS", style = MaterialTheme.typography.labelMedium)
                        OutlinedTextField(value = declareTourId, onValueChange = { declareTourId = it }, label = { Text("Tournament ID") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = firstTeam, onValueChange = { firstTeam = it }, label = { Text("1st Place Team / Player") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = mvpIgn, onValueChange = { mvpIgn = it }, label = { Text("MVP IGN (Optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(6.dp))
                        Button(
                            onClick = { vm.declareWinner(declareTourId.trim(), firstTeam.trim(), mvpIgn.trim().ifBlank { null }) },
                            enabled = !state.busy && declareTourId.isNotBlank() && firstTeam.isNotBlank()
                        ) { Text("Declare & Publish Winners") }
                    }
                }
                items(ov.results, key = { it.id }) { r ->
                    AdminCard {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${r.teamName} (${r.ign})", fontWeight = FontWeight.Bold)
                            Text(r.status, color = if (r.status == "Verified") AdminColors.Emerald else AdminColors.Amber)
                        }
                        Text("Placement #${r.placement} • ${r.kills} Kills • ${r.totalPoints.toInt()} PTS", style = MaterialTheme.typography.bodyMedium)
                        if (r.status == "Pending") {
                            Spacer(Modifier.height(6.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { vm.verifyResult(r.id, "Verified") }) { Text("Verify") }
                                OutlinedButton(onClick = { vm.verifyResult(r.id, "Rejected") }) { Text("Reject", color = AdminColors.Crimson) }
                            }
                        }
                    }
                }
            }
        }

        else -> Unit
    }
}

@Composable
private fun CreateTournamentDialog(
    onDismiss: () -> Unit,
    onCreate: (title: String, mode: String, entryFee: Double, prizePool: Double, maxSlots: Int, map: String) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var mode by remember { mutableStateOf("Squad") }
    var fee by remember { mutableStateOf("50") }
    var pool by remember { mutableStateOf("1000") }
    var slots by remember { mutableStateOf("12") }
    var map by remember { mutableStateOf("Bermuda") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = AdminColors.Surface,
        title = { Text("Create Tournament", color = AdminColors.Cyan) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Title") }, singleLine = true)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Solo", "Duo", "Squad").forEach { m ->
                        FilterChip(selected = mode == m, onClick = { mode = m }, label = { Text(m) })
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = fee, onValueChange = { fee = it.filter(Char::isDigit) }, label = { Text("Fee ₹") }, modifier = Modifier.weight(1f), singleLine = true)
                    OutlinedTextField(value = pool, onValueChange = { pool = it.filter(Char::isDigit) }, label = { Text("Prize ₹") }, modifier = Modifier.weight(1f), singleLine = true)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = slots, onValueChange = { slots = it.filter(Char::isDigit) }, label = { Text("Slots") }, modifier = Modifier.weight(1f), singleLine = true)
                    OutlinedTextField(value = map, onValueChange = { map = it }, label = { Text("Map") }, modifier = Modifier.weight(1f), singleLine = true)
                }
            }
        },
        confirmButton = {
            Button(
                enabled = title.trim().length >= 3,
                onClick = {
                    onCreate(
                        title.trim(),
                        mode,
                        fee.toDoubleOrNull() ?: 0.0,
                        pool.toDoubleOrNull() ?: 500.0,
                        slots.toIntOrNull()?.coerceIn(2, 100) ?: 12,
                        map.trim().ifBlank { "Bermuda" }
                    )
                }
            ) { Text("Publish") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
internal fun AdminCard(content: @Composable ColumnScope.() -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = AdminColors.Surface),
        border = BorderStroke(1.dp, AdminColors.Border),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp), content = content)
    }
}

@Composable
internal fun KpiTile(label: String, value: String, accent: androidx.compose.ui.graphics.Color, modifier: Modifier = Modifier) {
    Card(
        colors = CardDefaults.cardColors(containerColor = AdminColors.Surface),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.4f)),
        shape = RoundedCornerShape(14.dp),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = AdminColors.TextSecondary)
            Spacer(Modifier.height(4.dp))
            Text(value, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, color = accent)
        }
    }
}
