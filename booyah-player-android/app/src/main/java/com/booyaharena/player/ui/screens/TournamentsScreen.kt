package com.booyaharena.player.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.booyaharena.player.data.model.TournamentDto
import com.booyaharena.player.ui.theme.BooyahColors

@Composable
fun TournamentsScreen(
    tournaments: List<TournamentDto>,
    onSelectTournament: (String) -> Unit
) {
    var selectedMode by remember { mutableStateOf("All") }
    var searchQuery by remember { mutableStateOf("") }

    val modes = listOf("All", "Solo", "Duo", "Squad")
    val filtered = remember(tournaments, selectedMode, searchQuery) {
        tournaments.filter { t ->
            val modeMatch = selectedMode == "All" || t.mode.equals(selectedMode, ignoreCase = true)
            val queryMatch = searchQuery.isBlank() ||
                t.title.contains(searchQuery, ignoreCase = true) ||
                t.map.contains(searchQuery, ignoreCase = true)
            modeMatch && queryMatch
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(horizontal = 16.dp)
    ) {
        Spacer(Modifier.height(14.dp))
        Text("TOURNAMENT ARENAS", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(10.dp))

        OutlinedTextField(
            value = searchQuery,
            onValueChange = { searchQuery = it },
            placeholder = { Text("Search Free Fire map or tournament...") },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(Modifier.height(10.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(modes) { mode ->
                FilterChip(
                    selected = selectedMode == mode,
                    onClick = { selectedMode = mode },
                    label = { Text(mode) }
                )
            }
        }

        Spacer(Modifier.height(10.dp))
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(bottom = 24.dp)
        ) {
            items(filtered, key = { it.id }) { tour ->
                TournamentCard(tour = tour, onClick = { onSelectTournament(tour.id) })
            }
        }
    }
}

@Composable
private fun TournamentCard(tour: TournamentDto, onClick: () -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
        border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "${tour.mode.uppercase()} • ${tour.map.uppercase()}",
                    style = MaterialTheme.typography.labelMedium,
                    color = BooyahColors.Cyan
                )
                Text(
                    text = tour.status.uppercase(),
                    style = MaterialTheme.typography.labelMedium,
                    color = when (tour.status) {
                        "Live" -> BooyahColors.Emerald
                        "Upcoming" -> BooyahColors.Amber
                        else -> BooyahColors.TextSecondary
                    }
                )
            }
            Spacer(Modifier.height(6.dp))
            Text(tour.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = if (tour.entryType == "Free" || tour.entryFee <= 0.0) "Entry: FREE" else "Entry: ₹${tour.entryFee.toInt()}",
                    color = if (tour.entryType == "Free") BooyahColors.Emerald else BooyahColors.TextPrimary,
                    style = MaterialTheme.typography.bodyMedium
                )
                Text(
                    text = "Prize Pool: ₹${tour.prizePool.toInt()}",
                    color = BooyahColors.Violet,
                    fontWeight = FontWeight.Bold,
                    style = MaterialTheme.typography.bodyMedium
                )
            }
            Spacer(Modifier.height(10.dp))
            LinearProgressIndicator(
                progress = { tour.fillRatio },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp),
                color = if (tour.availableSlots > 0) BooyahColors.Cyan else BooyahColors.Crimson,
                trackColor = BooyahColors.SurfaceElevated
            )
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "${tour.confirmedCount}/${tour.maxSlots} Confirmed",
                    style = MaterialTheme.typography.bodyMedium
                )
                Text(
                    text = if (tour.availableSlots > 0) "${tour.availableSlots} Slots Available" else "Waitlist (${tour.waitlistCount})",
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (tour.availableSlots > 0) BooyahColors.Emerald else BooyahColors.Amber
                )
            }
        }
    }
}
