package com.booyaharena.player.ui.screens

import android.app.ActivityManager
import android.app.AlarmManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.NotificationManagerCompat
import com.booyaharena.player.alarm.AlarmStorage
import com.booyaharena.player.alarm.BooyahAlarmScheduler
import com.booyaharena.player.alarm.BooyahBootReceiver
import com.booyaharena.player.ui.theme.BooyahColors

data class PermissionItemState(
    val title: String,
    val description: String,
    val icon: ImageVector,
    val isGranted: Boolean,
    val statusLabel: String,
    val actionButtonText: String?,
    val onFixAction: () -> Unit
)

@Composable
fun AlarmPermissionDashboardScreen(
    onBack: () -> Unit
) {
    val context = LocalContext.current
    var refreshKey by remember { mutableStateOf(0) }

    // Read real-time system permission states
    val notificationsEnabled = remember(refreshKey) {
        NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    val exactAlarmEnabled = remember(refreshKey) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            am?.canScheduleExactAlarms() ?: true
        } else {
            true
        }
    }

    val batteryOptimizationIgnored = remember(refreshKey) {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false
    }

    val isBackgroundRestricted = remember(refreshKey) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            am?.isBackgroundRestricted ?: false
        } else {
            false
        }
    }

    val bootReceiverActive = remember(refreshKey) {
        val component = ComponentName(context, BooyahBootReceiver::class.java)
        val state = context.packageManager.getComponentEnabledSetting(component)
        state != PackageManager.COMPONENT_ENABLED_STATE_DISABLED
    }

    val pendingAlarms = remember(refreshKey) {
        AlarmStorage.getPendingUpcomingAlarms(context)
    }

    var testFeedbackMessage by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(16.dp)
    ) {
        // Top Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                IconButton(onClick = onBack) {
                    Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White)
                }
                Text(
                    text = "BACKGROUND ALARM STATUS",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
            }

            IconButton(onClick = { refreshKey++ }) {
                Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = BooyahColors.Cyan)
            }
        }

        Spacer(Modifier.height(8.dp))

        // Live test feedback banner
        testFeedbackMessage?.let { msg ->
            Surface(
                color = BooyahColors.Emerald.copy(alpha = 0.15f),
                border = BorderStroke(1.dp, BooyahColors.Emerald),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp)
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(msg, color = BooyahColors.Emerald, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    IconButton(onClick = { testFeedbackMessage = null }, modifier = Modifier.size(20.dp)) {
                        Icon(Icons.Default.Close, contentDescription = "Dismiss", tint = Color.White)
                    }
                }
            }
        }

        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(bottom = 32.dp)
        ) {
            // Summary Card
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                    border = BorderStroke(1.dp, BooyahColors.Cyan.copy(alpha = 0.4f)),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Default.Shield, contentDescription = null, tint = BooyahColors.Cyan)
                            Text("Official Android Background Engine", fontWeight = FontWeight.Bold, color = Color.White)
                        }
                        Text(
                            text = "Alarms trigger on time when phone is locked, screen is off, or app is swiped from Recent Apps using AlarmManager.RTC_WAKEUP.",
                            color = Color(0xFF94A3B8),
                            fontSize = 12.sp,
                            lineHeight = 16.sp
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("Stored Pending Matches:", color = Color.White, fontSize = 12.sp)
                            Text(
                                "${pendingAlarms.size} match alarm(s)",
                                color = BooyahColors.Cyan,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }

            // 1. Notification Permission Card
            item {
                PermissionCard(
                    title = "POST_NOTIFICATIONS",
                    description = "Required to display match room alert heads-up notifications.",
                    icon = Icons.Default.Notifications,
                    isGranted = notificationsEnabled,
                    statusLabel = if (notificationsEnabled) "GRANTED" else "DENIED",
                    actionButtonText = if (!notificationsEnabled) "Enable in Settings" else null,
                    onFixAction = {
                        try {
                            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                            }
                            context.startActivity(intent)
                        } catch (e: Exception) {
                            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
                            context.startActivity(intent)
                        }
                    }
                )
            }

            // 2. Exact Alarm Permission Card
            item {
                PermissionCard(
                    title = "SCHEDULE_EXACT_ALARM",
                    description = "Required for microsecond precision so match reminder sounds exactly 5 minutes before lobby.",
                    icon = Icons.Default.Alarm,
                    isGranted = exactAlarmEnabled,
                    statusLabel = if (exactAlarmEnabled) "ENABLED" else "DISABLED",
                    actionButtonText = if (!exactAlarmEnabled) "Allow Exact Alarms" else null,
                    onFixAction = {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            try {
                                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}"))
                                context.startActivity(intent)
                            } catch (e: Exception) {
                                val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
                                context.startActivity(intent)
                            }
                        }
                    }
                )
            }

            // 3. Battery Optimization Exemption Card
            item {
                PermissionCard(
                    title = "Battery Optimization",
                    description = "Exempting BOOYAH ARENA prevents OEM aggressive Doze mode from deferring alarms.",
                    icon = Icons.Default.BatteryChargingFull,
                    isGranted = batteryOptimizationIgnored,
                    statusLabel = if (batteryOptimizationIgnored) "UNRESTRICTED (EXEMPT)" else "OPTIMIZED (RESTRICTED)",
                    actionButtonText = if (!batteryOptimizationIgnored) "Request Exemption" else null,
                    onFixAction = {
                        try {
                            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))
                            context.startActivity(intent)
                        } catch (e: Exception) {
                            try {
                                val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                                context.startActivity(intent)
                            } catch (e2: Exception) {
                                val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
                                context.startActivity(intent)
                            }
                        }
                    }
                )
            }

            // 4. Background Restrictions Card
            item {
                PermissionCard(
                    title = "Background Execution",
                    description = "Verifies background execution isn't restricted by Android system battery manager.",
                    icon = Icons.Default.Memory,
                    isGranted = !isBackgroundRestricted,
                    statusLabel = if (!isBackgroundRestricted) "ALLOWED" else "RESTRICTED",
                    actionButtonText = if (isBackgroundRestricted) "App Details" else null,
                    onFixAction = {
                        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
                        context.startActivity(intent)
                    }
                )
            }

            // 5. Phone Restart Recovery Card
            item {
                PermissionCard(
                    title = "RECEIVE_BOOT_COMPLETED",
                    description = "Restores all pending tournament alarms automatically after device restart.",
                    icon = Icons.Default.RestartAlt,
                    isGranted = bootReceiverActive,
                    statusLabel = if (bootReceiverActive) "ACTIVE (AUTO-RESTORE)" else "INACTIVE",
                    actionButtonText = null,
                    onFixAction = {}
                )
            }

            // Interactive Test Controls
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = BooyahColors.SurfaceElevated),
                    border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("MANDATORY TEST CONTROLS", fontWeight = FontWeight.Bold, color = Color.White, fontSize = 13.sp)
                        Text(
                            "Test local background alarm execution without waiting for an official tournament:",
                            color = Color(0xFF94A3B8),
                            fontSize = 12.sp
                        )

                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    val triggerEpoch = System.currentTimeMillis() + 10000L
                                    val ok = BooyahAlarmScheduler.scheduleAlarm(
                                        context = context,
                                        alarmId = "test_quick_alarm_${System.currentTimeMillis()}",
                                        tournamentId = "TEST_MATCH_01",
                                        tournamentTitle = "TEST TOURNAMENT (10s)",
                                        map = "Bermuda",
                                        mode = "Battle Royale",
                                        startTimeEpochMs = triggerEpoch + 300000L,
                                        offsetMinutes = 5
                                    )
                                    if (ok) {
                                        testFeedbackMessage = "✅ Test alarm scheduled for 10 seconds from now! Lock phone or swipe app away to verify background trigger."
                                    } else {
                                        testFeedbackMessage = "⚠️ Exact alarm permission required. Please enable exact alarms above."
                                    }
                                    refreshKey++
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = BooyahColors.Cyan),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Test Alarm (10s)", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }

                            OutlinedButton(
                                onClick = {
                                    val count = BooyahAlarmScheduler.rescheduleAllPendingAlarms(context)
                                    testFeedbackMessage = "🔄 Restored $count pending tournament alarms from storage."
                                    refreshKey++
                                },
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Reschedule All", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun PermissionCard(
    title: String,
    description: String,
    icon: ImageVector,
    isGranted: Boolean,
    statusLabel: String,
    actionButtonText: String?,
    onFixAction: () -> Unit
) {
    Card(
        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
        border = BorderStroke(1.dp, if (isGranted) BooyahColors.SurfaceBorder else BooyahColors.Crimson.copy(alpha = 0.5f)),
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(
                        icon,
                        contentDescription = null,
                        tint = if (isGranted) BooyahColors.Cyan else BooyahColors.Crimson,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(title, fontWeight = FontWeight.Bold, color = Color.White, fontSize = 14.sp)
                }

                Surface(
                    color = if (isGranted) BooyahColors.Emerald.copy(alpha = 0.15f) else BooyahColors.Crimson.copy(alpha = 0.15f),
                    border = BorderStroke(1.dp, if (isGranted) BooyahColors.Emerald.copy(alpha = 0.5f) else BooyahColors.Crimson.copy(alpha = 0.5f)),
                    shape = RoundedCornerShape(6.dp)
                ) {
                    Text(
                        text = statusLabel,
                        color = if (isGranted) BooyahColors.Emerald else BooyahColors.Crimson,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                    )
                }
            }

            Text(description, color = Color(0xFF94A3B8), fontSize = 12.sp, lineHeight = 16.sp)

            actionButtonText?.let { btnText ->
                Button(
                    onClick = onFixAction,
                    colors = ButtonDefaults.buttonColors(containerColor = if (isGranted) BooyahColors.Cyan else BooyahColors.Crimson),
                    shape = RoundedCornerShape(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(btnText, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            }
        }
    }
}
