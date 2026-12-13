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
import com.booyaharena.player.data.model.PublicOverviewResponse
import com.booyaharena.player.ui.theme.BooyahColors

@Composable
fun HistoryLeaderboardScreen(
    dashboard: PlayerDashboardResponse?,
    overview: PublicOverviewResponse
) {
    var tab by remember { mutableIntStateOf(0) }
    var filterMode by remember { mutableStateOf("All") }

    val results = dashboard?.results.orEmpty()
    val filteredResults = remember(results, filterMode) {
        when (filterMode) {
            "Wins" -> results.filter { it.placement == 1 }
            "High Kills" -> results.filter { it.kills >= 3 }
            else -> results
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(horizontal = 16.dp)
    ) {
        Spacer(Modifier.height(14.dp))
        Text("MATCH HISTORY & STANDINGS", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(10.dp))

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = tab == 0, onClick = { tab = 0 }, label = { Text("Match History (${results.size})") })
            FilterChip(selected = tab == 1, onClick = { tab = 1 }, label = { Text("Leaderboard") })
        }

        if (tab == 0) {
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("All", "Wins", "High Kills").forEach { mode ->
                    FilterChip(
                        selected = filterMode == mode,
                        onClick = { filterMode = mode },
                        label = { Text(mode) }
                    )
                }
            }
            Spacer(Modifier.height(8.dp))
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 24.dp)
            ) {
                if (filteredResults.isEmpty()) {
                    item {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                            border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("No recorded match results match this filter.", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(16.dp))
                        }
                    }
                } else {
                    items(filteredResults, key = { it.id }) { resItem ->
                        Card(
                            colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                            border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(resItem.tournamentTitle ?: "Tournament Match", fontWeight = FontWeight.Bold)
                                    Text(
                                        text = if (resItem.placement == 1) "BOOYAH #1" else "Rank #${resItem.placement}",
                                        color = if (resItem.placement == 1) BooyahColors.Emerald else BooyahColors.Cyan,
                                        style = MaterialTheme.typography.labelMedium
                                    )
                                }
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = "${resItem.matchTitle ?: "Match"} • Kills: ${resItem.kills} • Total Points: ${resItem.totalPoints.toInt()} • Status: ${resItem.status}",
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            }
                        }
                    }
                }
            }
        } else {
            Spacer(Modifier.height(8.dp))
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 24.dp)
            ) {
                items(overview.topPlayers, key = { it.id }) { p ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                        border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp).fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column {
                                Text(p.ign, fontWeight = FontWeight.Bold)
                                Text("${p.booyahId} • ${p.rankLevel}", style = MaterialTheme.typography.labelMedium)
                            }
                            Text(
                                text = "${p.stats.totalPoints} PTS • ${p.stats.kills}K",
                                color = BooyahColors.Violet,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
                if (overview.featuredWinners.isNotEmpty()) {
                    item {
                        Text("CHAMPION ARCHIVES", style = MaterialTheme.typography.labelMedium, color = BooyahColors.Cyan)
                    }
                    items(overview.featuredWinners, key = { it.tournamentId }) { fw ->
                        Card(
                            colors = CardDefaults.cardColors(containerColor = BooyahColors.SurfaceElevated),
                            border = BorderStroke(1.dp, BooyahColors.Violet.copy(alpha = 0.4f)),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(fw.tournamentTitle, fontWeight = FontWeight.Bold)
                                Text(
                                    text = "1st: ${fw.declaredWinners?.firstTeam ?: fw.topThree.firstOrNull()?.teamName ?: "TBD"} • Prize: ₹${fw.prizePool.toInt()}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = BooyahColors.Emerald
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
