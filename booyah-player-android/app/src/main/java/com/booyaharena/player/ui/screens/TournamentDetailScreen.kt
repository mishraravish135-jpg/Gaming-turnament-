package com.booyaharena.player.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.booyaharena.player.data.model.*
import com.booyaharena.player.ui.theme.BooyahColors

@Composable
fun TournamentDetailScreen(
    detail: TournamentDetailResponse,
    user: PlayerUserDto,
    walletBalance: Double,
    teams: List<TeamDto>,
    busy: Boolean,
    onBack: () -> Unit,
    onRegisterSingle: (
        tournamentId: String,
        playerName: String,
        ign: String,
        ffUid: String,
        rank: String,
        level: Int,
        paymentMethod: String,
        utrRef: String?
    ) -> Unit,
    onRegisterTeam: (
        tournamentId: String,
        teamId: String?,
        teamName: String,
        roster: List<RosterPlayerInput>,
        paymentMethod: String,
        utrRef: String?
    ) -> Unit,
    onCancelRegistration: (regId: String, tournamentId: String) -> Unit
) {
    val tour = detail.tournament
    val slots = detail.slotSummary
    var showSingleSheet by remember { mutableStateOf(false) }
    var showTeamSheet by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(BooyahColors.Surface)
                .padding(horizontal = 8.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = BooyahColors.TextPrimary)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(tour.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("${tour.mode} • ${tour.map} • ${tour.status}", style = MaterialTheme.typography.labelMedium)
            }
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 16.dp),
            contentPadding = PaddingValues(top = 14.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                    border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text("PRIZE & ENTRY", style = MaterialTheme.typography.labelMedium)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "Prize Pool: ₹${tour.prizePool.toInt()} • 1st ₹${tour.prizeDistribution.first.toInt()} • 2nd ₹${tour.prizeDistribution.second.toInt()} • MVP ₹${tour.prizeDistribution.mvp.toInt()}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = BooyahColors.TextPrimary
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = if (tour.entryType == "Free" || tour.entryFee <= 0) "Free Entry Tournament" else "Entry Fee: ₹${tour.entryFee.toInt()} (Wallet / UPI UTR)",
                            style = MaterialTheme.typography.bodyMedium,
                            color = BooyahColors.Emerald
                        )
                        Spacer(Modifier.height(10.dp))
                        val maxS = slots?.maxSlots ?: tour.maxSlots
                        val avail = slots?.availableSlots ?: tour.availableSlots
                        val conf = slots?.confirmedCount ?: tour.confirmedCount
                        Text(
                            text = "Slot Availability: $avail open of $maxS ($conf confirmed, ${slots?.pendingCount ?: 0} pending)",
                            style = MaterialTheme.typography.titleMedium,
                            color = if (avail > 0) BooyahColors.Cyan else BooyahColors.Amber
                        )
                    }
                }
            }

            if (detail.myRegistration != null) {
                val reg = detail.myRegistration
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = BooyahColors.SurfaceElevated),
                        border = BorderStroke(1.dp, BooyahColors.Emerald.copy(alpha = 0.5f)),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text("YOUR ACTIVE ENTRY", style = MaterialTheme.typography.labelMedium, color = BooyahColors.Emerald)
                            Spacer(Modifier.height(6.dp))
                            Text("Team / Player: ${reg.teamName}", fontWeight = FontWeight.Bold)
                            Text("Status: ${reg.status} • Payment: ${reg.paymentStatus}", style = MaterialTheme.typography.bodyMedium)
                            reg.slotNumber?.let {
                                Text("Assigned Slot: #$it", style = MaterialTheme.typography.bodyMedium, color = BooyahColors.Cyan)
                            }
                            if (tour.status == "Upcoming") {
                                Spacer(Modifier.height(10.dp))
                                OutlinedButton(
                                    onClick = { onCancelRegistration(reg.id, tour.id) },
                                    enabled = !busy,
                                    colors = ButtonDefaults.outlinedButtonColors(contentColor = BooyahColors.Crimson)
                                ) {
                                    Text("Cancel Registration")
                                }
                            }
                        }
                    }
                }
            } else if (tour.status == "Upcoming" && tour.registrationClosed != true) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                        border = BorderStroke(1.dp, BooyahColors.Cyan.copy(alpha = 0.45f)),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text("TOURNAMENT REGISTRATION", style = MaterialTheme.typography.labelMedium)
                            Spacer(Modifier.height(10.dp))
                            if (tour.mode.equals("Solo", ignoreCase = true)) {
                                Button(
                                    onClick = { showSingleSheet = true },
                                    modifier = Modifier.fillMaxWidth().height(50.dp),
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Text("Single Player Registration", fontWeight = FontWeight.Bold)
                                }
                            } else {
                                Button(
                                    onClick = { showTeamSheet = true },
                                    modifier = Modifier.fillMaxWidth().height(50.dp),
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Text("Team Registration (${tour.mode})", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
            }

            if (tour.rules.isNotEmpty()) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                        border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text("MATCH RULES", style = MaterialTheme.typography.labelMedium)
                            Spacer(Modifier.height(8.dp))
                            tour.rules.forEachIndexed { idx, rule ->
                                Text("${idx + 1}. $rule", style = MaterialTheme.typography.bodyMedium)
                                Spacer(Modifier.height(4.dp))
                            }
                        }
                    }
                }
            }

            if (detail.leaderboard.entries.isNotEmpty()) {
                item {
                    Text("STANDINGS / LEADERBOARD", style = MaterialTheme.typography.labelMedium)
                }
                items(detail.leaderboard.entries.take(12)) { entry ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                        border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp).fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(entry.teamName, fontWeight = FontWeight.SemiBold)
                            Text("${entry.kills} Kills • ${entry.totalPoints.toInt()} PTS", color = BooyahColors.Cyan)
                        }
                    }
                }
            }
        }
    }

    if (showSingleSheet) {
        SinglePlayerRegistrationDialog(
            tour = tour,
            user = user,
            walletBalance = walletBalance,
            paymentSettings = detail.paymentSettings,
            busy = busy,
            onDismiss = { showSingleSheet = false },
            onSubmit = { name, ign, uid, rank, level, payMode, utr ->
                showSingleSheet = false
                onRegisterSingle(tour.id, name, ign, uid, rank, level, payMode, utr)
            }
        )
    }

    if (showTeamSheet) {
        TeamRegistrationDialog(
            tour = tour,
            user = user,
            walletBalance = walletBalance,
            teams = teams.filter { it.mode.equals(tour.mode, ignoreCase = true) },
            paymentSettings = detail.paymentSettings,
            busy = busy,
            onDismiss = { showTeamSheet = false },
            onSubmit = { teamId, teamName, roster, payMode, utr ->
                showTeamSheet = false
                onRegisterTeam(tour.id, teamId, teamName, roster, payMode, utr)
            }
        )
    }
}

@Composable
private fun SinglePlayerRegistrationDialog(
    tour: TournamentDto,
    user: PlayerUserDto,
    walletBalance: Double,
    paymentSettings: PaymentSettingsDto,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSubmit: (String, String, String, String, Int, String, String?) -> Unit
) {
    var playerName by remember { mutableStateOf(user.ign) }
    var ign by remember { mutableStateOf(user.ign) }
    var ffUid by remember { mutableStateOf(user.ffUid) }
    var rank by remember { mutableStateOf(user.rankLevel) }
    var levelText by remember { mutableStateOf("50") }
    val isPaid = tour.entryType == "Paid" && tour.entryFee > 0.0
    var payMethod by remember { mutableStateOf(if (walletBalance >= tour.entryFee) "Wallet" else "UPI") }
    var utrRef by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = BooyahColors.Surface,
        title = { Text("Single Player Registration", color = BooyahColors.Cyan) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = playerName, onValueChange = { playerName = it }, label = { Text("Player Name") }, singleLine = true)
                OutlinedTextField(value = ign, onValueChange = { ign = it }, label = { Text("Free Fire IGN") }, singleLine = true)
                OutlinedTextField(value = ffUid, onValueChange = { ffUid = it.filter(Char::isDigit).take(12) }, label = { Text("Free Fire UID") }, singleLine = true)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = rank, onValueChange = { rank = it }, label = { Text("Rank") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = levelText, onValueChange = { levelText = it.filter(Char::isDigit).take(3) }, label = { Text("Level") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                if (isPaid) {
                    Text("Entry Fee: ₹${tour.entryFee.toInt()} • Wallet: ₹${walletBalance.toInt()}", style = MaterialTheme.typography.labelMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(selected = payMethod == "Wallet", onClick = { payMethod = "Wallet" }, label = { Text("Wallet") })
                        FilterChip(selected = payMethod == "UPI", onClick = { payMethod = "UPI" }, label = { Text("UPI UTR") })
                    }
                    if (payMethod == "UPI") {
                        Text("Pay UPI: ${paymentSettings.upiId}", style = MaterialTheme.typography.bodyMedium, color = BooyahColors.Emerald)
                        OutlinedTextField(value = utrRef, onValueChange = { utrRef = it }, label = { Text("UPI UTR Reference ID") }, singleLine = true)
                    }
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !busy,
                onClick = {
                    val lvl = levelText.toIntOrNull()?.coerceIn(1, 100) ?: 50
                    onSubmit(playerName, ign, ffUid, rank, lvl, payMethod, utrRef.ifBlank { null })
                }
            ) { Text("Confirm Entry") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun TeamRegistrationDialog(
    tour: TournamentDto,
    user: PlayerUserDto,
    walletBalance: Double,
    teams: List<TeamDto>,
    paymentSettings: PaymentSettingsDto,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSubmit: (teamId: String?, teamName: String, roster: List<RosterPlayerInput>, payMethod: String, utr: String?) -> Unit
) {
    val size = if (tour.mode.equals("Duo", ignoreCase = true)) 2 else 4
    var selectedTeamId by remember { mutableStateOf<String?>(null) }
    var teamName by remember { mutableStateOf("${user.ign}'s ${tour.mode}") }
    var playerIgns by remember { mutableStateOf(List(size) { if (it == 0) user.ign else "" }) }
    var playerUids by remember { mutableStateOf(List(size) { if (it == 0) user.ffUid else "" }) }
    val isPaid = tour.entryType == "Paid" && tour.entryFee > 0.0
    var payMethod by remember { mutableStateOf(if (walletBalance >= tour.entryFee) "Wallet" else "UPI") }
    var utrRef by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = BooyahColors.Surface,
        title = { Text("Team Registration (${tour.mode})", color = BooyahColors.Cyan) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (teams.isNotEmpty()) {
                    Text("Saved Teams:", style = MaterialTheme.typography.labelMedium)
                    teams.take(3).forEach { tm ->
                        FilterChip(
                            selected = selectedTeamId == tm.id,
                            onClick = {
                                selectedTeamId = if (selectedTeamId == tm.id) null else tm.id
                                teamName = tm.name
                            },
                            label = { Text("${tm.name} [${tm.tag}] (${tm.members.size})") }
                        )
                    }
                }
                OutlinedTextField(value = teamName, onValueChange = { teamName = it }, label = { Text("Team / Squad Name") }, singleLine = true)
                if (selectedTeamId == null) {
                    repeat(size) { idx ->
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = playerIgns[idx],
                                onValueChange = { v -> playerIgns = playerIgns.toMutableList().also { it[idx] = v } },
                                label = { Text("P${idx + 1} IGN") },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = playerUids[idx],
                                onValueChange = { v -> playerUids = playerUids.toMutableList().also { it[idx] = v.filter(Char::isDigit).take(12) } },
                                label = { Text("UID") },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
                if (isPaid) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(selected = payMethod == "Wallet", onClick = { payMethod = "Wallet" }, label = { Text("Wallet") })
                        FilterChip(selected = payMethod == "UPI", onClick = { payMethod = "UPI" }, label = { Text("UPI UTR") })
                    }
                    if (payMethod == "UPI") {
                        Text("UPI: ${paymentSettings.upiId}", color = BooyahColors.Emerald, style = MaterialTheme.typography.bodyMedium)
                        OutlinedTextField(value = utrRef, onValueChange = { utrRef = it }, label = { Text("UPI UTR Reference ID") }, singleLine = true)
                    }
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !busy,
                onClick = {
                    val roster = List(size) { idx ->
                        RosterPlayerInput(
                            playerName = playerIgns[idx].trim(),
                            ign = playerIgns[idx].trim(),
                            ffUid = playerUids[idx].trim()
                        )
                    }
                    onSubmit(selectedTeamId, teamName, roster, payMethod, utrRef.ifBlank { null })
                }
            ) { Text("Register Team") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
