package com.booyaharena.player.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CardGiftcard
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booyaharena.player.data.model.PlayerDashboardResponse
import com.booyaharena.player.data.model.PlayerUserDto
import com.booyaharena.player.data.model.PublicOverviewResponse
import com.booyaharena.player.data.model.WalletAccountDto
import com.booyaharena.player.ui.theme.BooyahColors

@Composable
fun DashboardScreen(
    user: PlayerUserDto,
    wallet: WalletAccountDto?,
    overview: PublicOverviewResponse,
    dashboard: PlayerDashboardResponse?,
    busy: Boolean,
    onClaimDaily: () -> Unit,
    onRefresh: () -> Unit,
    onOpenTournament: (String) -> Unit,
    onOpenWallet: () -> Unit,
    onOpenNotifications: () -> Unit
) {
    val unreadCount = dashboard?.notifications?.count { !it.readBy.contains(user.id) } ?: 0
    val availableCash = wallet?.availableBalance ?: user.walletBalance

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(horizontal = 16.dp),
        contentPadding = PaddingValues(top = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        if (overview.systemStatus.emergencyShutdown || overview.systemStatus.maintenanceMode) {
            item {
                Surface(
                    color = BooyahColors.Crimson.copy(alpha = 0.16f),
                    border = BorderStroke(1.dp, BooyahColors.Crimson),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = overview.systemStatus.shutdownMessage.ifBlank {
                            "Platform maintenance is currently active. Room & registrations are paused."
                        },
                        color = Color(0xFFFCA5A5),
                        modifier = Modifier.padding(12.dp),
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = user.ign.ifBlank { "Player" },
                        style = MaterialTheme.typography.headlineSmall,
                        color = BooyahColors.TextPrimary
                    )
                    Text(
                        text = "UID: ${user.booyahId} • FF: ${user.ffUid.ifBlank { "Unbound" }} • ${user.rankLevel}",
                        style = MaterialTheme.typography.labelMedium,
                        color = BooyahColors.Cyan
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    IconButton(onClick = onOpenNotifications) {
                        BadgedBox(
                            badge = {
                                if (unreadCount > 0) {
                                    Badge(containerColor = BooyahColors.Crimson) {
                                        Text(unreadCount.toString(), color = Color.White)
                                    }
                                }
                            }
                        ) {
                            Icon(Icons.Default.Notifications, contentDescription = "Notifications", tint = BooyahColors.TextPrimary)
                        }
                    }
                    IconButton(onClick = onRefresh) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = BooyahColors.Cyan)
                    }
                }
            }
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                StatTile(
                    label = "WALLET CASH",
                    value = "₹${"%.2f".format(availableCash)}",
                    accent = BooyahColors.Emerald,
                    modifier = Modifier
                        .weight(1f)
                        .clickable { onOpenWallet() }
                )
                StatTile(
                    label = "BONUS PTS",
                    value = "${user.pointsBalance} PTS",
                    accent = BooyahColors.Violet,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                StatTile(
                    label = "MATCHES",
                    value = "${user.stats.matchesPlayed}",
                    accent = BooyahColors.Cyan,
                    modifier = Modifier.weight(1f)
                )
                StatTile(
                    label = "WINS / KILLS",
                    value = "${user.stats.wins}W / ${user.stats.kills}K",
                    accent = BooyahColors.Amber,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.SurfaceElevated),
                border = BorderStroke(1.dp, BooyahColors.Violet.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.CardGiftcard, contentDescription = null, tint = BooyahColors.Violet)
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text("Daily Arena Points", style = MaterialTheme.typography.titleMedium)
                            Text("Claim +50 non-cash points daily", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    Button(
                        onClick = onClaimDaily,
                        enabled = !busy,
                        colors = ButtonDefaults.buttonColors(containerColor = BooyahColors.Violet)
                    ) {
                        Text("Claim")
                    }
                }
            }
        }

        val activeRegs = dashboard?.registrations?.filter { it.status != "Cancelled" }.orEmpty()
        item {
            Text(
                text = "MY TOURNAMENT ENTRIES & ROOM ACCESS (${activeRegs.size})",
                style = MaterialTheme.typography.labelMedium,
                color = BooyahColors.TextSecondary
            )
        }

        if (activeRegs.isEmpty()) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                    border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "No active registrations yet. Open Arenas to register Solo or Squad.",
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            }
        } else {
            items(activeRegs.take(6), key = { it.id }) { reg ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                    border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onOpenTournament(reg.tournamentId) }
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = reg.tournament?.title ?: reg.teamName,
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.weight(1f)
                            )
                            Text(
                                text = reg.status,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (reg.status == "Confirmed") BooyahColors.Emerald else BooyahColors.Amber
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Squad: ${reg.teamName} • Payment: ${reg.paymentStatus}" +
                                (reg.slotNumber?.let { " • Slot #$it" } ?: ""),
                            style = MaterialTheme.typography.bodyMedium
                        )
                        reg.roomMatches.firstOrNull()?.let { room ->
                            Spacer(Modifier.height(8.dp))
                            Surface(
                                color = if (room.roomUnlocked) BooyahColors.Emerald.copy(alpha = 0.14f) else BooyahColors.SurfaceElevated,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(
                                        Icons.Default.LockOpen,
                                        contentDescription = null,
                                        tint = if (room.roomUnlocked) BooyahColors.Emerald else BooyahColors.TextSecondary,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = if (room.roomUnlocked) {
                                            "Room ID: ${room.roomId} | Pass: ${room.roomPassword}"
                                        } else {
                                            room.lockReason ?: "Room locked until release time"
                                        },
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = if (room.roomUnlocked) BooyahColors.Emerald else BooyahColors.TextSecondary
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        if (overview.announcements.isNotEmpty()) {
            item {
                Text(
                    text = "ARENA ANNOUNCEMENTS",
                    style = MaterialTheme.typography.labelMedium,
                    color = BooyahColors.TextSecondary
                )
            }
            items(overview.announcements.take(3), key = { it.id }) { ann ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                    border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(ann.title, style = MaterialTheme.typography.titleMedium, color = BooyahColors.Cyan)
                        Spacer(Modifier.height(4.dp))
                        Text(ann.message, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}

@Composable
private fun StatTile(
    label: String,
    value: String,
    accent: Color,
    modifier: Modifier = Modifier
) {
    Card(
        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.35f)),
        shape = RoundedCornerShape(14.dp),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = BooyahColors.TextSecondary)
            Spacer(Modifier.height(6.dp))
            Text(value, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, color = accent)
        }
    }
}
