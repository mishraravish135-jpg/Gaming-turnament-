package com.booyaharena.player.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.booyaharena.player.data.model.PlayerDashboardResponse
import com.booyaharena.player.data.model.PlayerUserDto
import com.booyaharena.player.ui.theme.BooyahColors

@Composable
fun NotificationsScreen(
    userId: String,
    dashboard: PlayerDashboardResponse?,
    onMarkRead: (String) -> Unit,
    onMarkAllRead: () -> Unit,
    onClearAll: () -> Unit,
    onOpenAlarmDashboard: () -> Unit = {}
) {
    val notes = dashboard?.notifications.orEmpty()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(horizontal = 16.dp)
    ) {
        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = androidx.compose.ui.Alignment.CenterVertically
        ) {
            Text("NOTIFICATIONS", style = MaterialTheme.typography.headlineSmall)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = onMarkAllRead) { Text("Read All") }
                TextButton(onClick = onClearAll) { Text("Clear", color = BooyahColors.Crimson) }
            }
        }
        Spacer(Modifier.height(8.dp))

        // Background Alarm & Permission Status Dashboard Button
        OutlinedButton(
            onClick = onOpenAlarmDashboard,
            colors = ButtonDefaults.outlinedButtonColors(contentColor = BooyahColors.Cyan),
            border = BorderStroke(1.dp, BooyahColors.Cyan.copy(alpha = 0.5f)),
            shape = RoundedCornerShape(10.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("⚙️ Background Alarm & Permission Status", fontWeight = FontWeight.Bold, fontSize = 12.sp)
        }
        Spacer(Modifier.height(10.dp))

        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(bottom = 24.dp)
        ) {
            if (notes.isEmpty()) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                        border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("You're all caught up.", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(16.dp))
                    }
                }
            } else {
                items(notes, key = { it.id }) { n ->
                    val unread = !n.readBy.contains(userId)
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = if (unread) BooyahColors.SurfaceElevated else BooyahColors.Surface
                        ),
                        border = BorderStroke(1.dp, if (unread) BooyahColors.Cyan else BooyahColors.SurfaceBorder),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(n.title, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                if (unread) {
                                    TextButton(onClick = { onMarkRead(n.id) }) { Text("Mark Read") }
                                }
                            }
                            Text(n.message, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileSupportScreen(
    user: PlayerUserDto,
    dashboard: PlayerDashboardResponse?,
    busy: Boolean,
    onUpdateProfile: (ign: String?, ffUid: String?, bgmiUid: String?, codmUid: String?) -> Unit,
    onCreateTeam: (name: String, tag: String, mode: String) -> Unit,
    onJoinTeam: (inviteCode: String) -> Unit,
    onCreateTicket: (subject: String, category: String, message: String) -> Unit,
    onSignOut: () -> Unit
) {
    var ign by remember(user.ign) { mutableStateOf(user.ign) }
    var ffUid by remember(user.ffUid) { mutableStateOf(user.ffUid) }
    var teamName by remember { mutableStateOf("") }
    var teamTag by remember { mutableStateOf("") }
    var inviteCode by remember { mutableStateOf("") }
    var ticketSubject by remember { mutableStateOf("") }
    var ticketCategory by remember { mutableStateOf("Tournament") }
    var ticketMsg by remember { mutableStateOf("") }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(horizontal = 16.dp),
        contentPadding = PaddingValues(top = 16.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                border = BorderStroke(1.dp, BooyahColors.Cyan.copy(alpha = 0.4f)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("PLAYER IDENTITY", style = MaterialTheme.typography.labelMedium)
                    Text("Email: ${user.email}", style = MaterialTheme.typography.bodyMedium)
                    Text("Permanent Player UID: ${user.booyahId}", color = BooyahColors.Emerald, fontWeight = FontWeight.Bold)
                    Text("Referral Code: ${user.referralCode}", style = MaterialTheme.typography.labelMedium)
                    OutlinedTextField(value = ign, onValueChange = { ign = it.take(24) }, label = { Text("In-Game Name (IGN)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = ffUid, onValueChange = { ffUid = it.filter(Char::isDigit).take(12) }, label = { Text("Free Fire UID") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = { onUpdateProfile(ign, ffUid, null, null) },
                            enabled = !busy,
                            modifier = Modifier.weight(1f)
                        ) { Text("Save Profile") }
                        OutlinedButton(
                            onClick = onSignOut,
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = BooyahColors.Crimson),
                            modifier = Modifier.weight(1f)
                        ) { Text("Sign Out") }
                    }
                }
            }
        }

        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("MY SQUADS / TEAMS (${dashboard?.teams?.size ?: 0})", style = MaterialTheme.typography.labelMedium)
                    dashboard?.teams?.forEach { tm ->
                        Text("${tm.name} [${tm.tag}] • ${tm.mode} • Invite: ${tm.inviteCode ?: "-"} (${tm.members.size} members)", style = MaterialTheme.typography.bodyMedium)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = teamName, onValueChange = { teamName = it }, label = { Text("Team Name") }, singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = teamTag, onValueChange = { teamTag = it.uppercase().take(5) }, label = { Text("TAG") }, singleLine = true, modifier = Modifier.width(96.dp))
                    }
                    Button(
                        onClick = { onCreateTeam(teamName, teamTag, "Squad") },
                        enabled = !busy && teamName.trim().length >= 3 && teamTag.trim().length >= 2,
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Create Squad Team") }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = inviteCode, onValueChange = { inviteCode = it.uppercase() }, label = { Text("Invite Code") }, singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedButton(
                            onClick = { onJoinTeam(inviteCode) },
                            enabled = !busy && inviteCode.isNotBlank()
                        ) { Text("Join") }
                    }
                }
            }
        }

        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("SUPPORT DESK", style = MaterialTheme.typography.labelMedium)
                    dashboard?.supportSettings?.let { sup ->
                        if (sup.supportEmail.isNotBlank() || sup.whatsappNumber.isNotBlank()) {
                            Text("Official Support: ${sup.supportEmail} ${if (sup.whatsappEnabled) "• WhatsApp: ${sup.whatsappNumber}" else ""}", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("Tournament", "Payment", "Account").forEach { cat ->
                            FilterChip(selected = ticketCategory == cat, onClick = { ticketCategory = cat }, label = { Text(cat) })
                        }
                    }
                    OutlinedTextField(value = ticketSubject, onValueChange = { ticketSubject = it }, label = { Text("Subject") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = ticketMsg, onValueChange = { ticketMsg = it }, label = { Text("Describe issue...") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                    Button(
                        onClick = {
                            onCreateTicket(ticketSubject, ticketCategory, ticketMsg)
                            ticketSubject = ""
                            ticketMsg = ""
                        },
                        enabled = !busy && ticketSubject.trim().length >= 3 && ticketMsg.trim().length >= 6,
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Submit Support Ticket") }
                }
            }
        }

        val tickets = dashboard?.tickets.orEmpty()
        items(tickets, key = { it.id }) { tk ->
            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.SurfaceElevated),
                border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(tk.subject, fontWeight = FontWeight.Bold)
                        Text(tk.status, color = BooyahColors.Cyan, style = MaterialTheme.typography.labelMedium)
                    }
                    Text(tk.message, style = MaterialTheme.typography.bodyMedium)
                    tk.adminReply?.let {
                        Spacer(Modifier.height(6.dp))
                        Text("Admin Reply: $it", color = BooyahColors.Emerald, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}
