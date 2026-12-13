package com.booyaharena.player.alarm

import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.os.CountDownTimer
import android.os.Vibrator
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.core.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Alarm
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Gamepad
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booyaharena.player.MainActivity
import com.booyaharena.player.ui.theme.BooyahColors
import com.booyaharena.player.ui.theme.BooyahPlayerTheme

class AlarmWakeupActivity : ComponentActivity() {

    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var autoDismissTimer: CountDownTimer? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // 1. Wake up the screen and show over Android lock-screen
        configureWindowForLockScreen()

        val tournamentTitle = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_TOURNAMENT_TITLE) ?: "Free Fire Tournament"
        val map = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_MAP) ?: "Bermuda"
        val mode = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_MODE) ?: "Battle Royale"
        val startTimeEpoch = intent.getLongExtra(BooyahAlarmScheduler.EXTRA_START_TIME_EPOCH, System.currentTimeMillis() + 300000L)
        val offsetMinutes = intent.getIntExtra(BooyahAlarmScheduler.EXTRA_OFFSET_MINUTES, 5)

        // 2. Play alarm sound loudly on STREAM_ALARM for at least 4 seconds
        startAudibleAlarmSound()

        // 3. Set a safe 45-second auto-dismiss timer so screen is not kept awake indefinitely
        autoDismissTimer = object : CountDownTimer(45000L, 1000L) {
            override fun onTick(millisUntilFinished: Long) {}
            override fun onFinish() {
                dismissAlarm()
            }
        }.start()

        setContent {
            BooyahPlayerTheme {
                AlarmWakeupContent(
                    tournamentTitle = tournamentTitle,
                    map = map,
                    mode = mode,
                    startTimeEpoch = startTimeEpoch,
                    offsetMinutes = offsetMinutes,
                    onAccept = {
                        stopSound()
                        // Launch main app
                        val mainIntent = Intent(this@AlarmWakeupActivity, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                        startActivity(mainIntent)
                        finish()
                    },
                    onDismiss = {
                        dismissAlarm()
                    }
                )
            }
        }
    }

    private fun configureWindowForLockScreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }

        @Suppress("DEPRECATION")
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
        )
    }

    private fun startAudibleAlarmSound() {
        try {
            val alertUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

            mediaPlayer = MediaPlayer().apply {
                setDataSource(applicationContext, alertUri)
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                isLooping = true
                prepare()
                start()
            }

            vibrator = getSystemService(VIBRATOR_SERVICE) as? Vibrator
            @Suppress("DEPRECATION")
            vibrator?.vibrate(longArrayOf(300, 200, 300, 200, 500, 200, 400), 0)
        } catch (e: Exception) {
            // Audio fallback
        }
    }

    private fun stopSound() {
        try {
            mediaPlayer?.stop()
            mediaPlayer?.release()
            mediaPlayer = null
            vibrator?.cancel()
            vibrator = null
        } catch (e: Exception) {
            // ignore
        }
    }

    private fun dismissAlarm() {
        stopSound()
        autoDismissTimer?.cancel()
        autoDismissTimer = null
        finish()
    }

    override fun onDestroy() {
        super.onDestroy()
        stopSound()
        autoDismissTimer?.cancel()
    }
}

@Composable
fun AlarmWakeupContent(
    tournamentTitle: String,
    map: String,
    mode: String,
    startTimeEpoch: Long,
    offsetMinutes: Int,
    onAccept: () -> Unit,
    onDismiss: () -> Unit
) {
    var remainingSeconds by remember {
        mutableStateOf(maxOf(0L, (startTimeEpoch - System.currentTimeMillis()) / 1000L))
    }

    LaunchedEffect(Unit) {
        while (true) {
            kotlinx.coroutines.delay(1000L)
            remainingSeconds = maxOf(0L, (startTimeEpoch - System.currentTimeMillis()) / 1000L)
        }
    }

    val minutesPart = remainingSeconds / 60
    val secondsPart = remainingSeconds % 60

    // Pulsing glowing ring animation
    val infiniteTransition = rememberInfiniteTransition(label = "pulse")
    val pulseScale by infiniteTransition.animateFloat(
        initialValue = 0.95f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(900, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "scale"
    )
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.5f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(900, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "alpha"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color(0xFF0D111A),
                        Color(0xFF06070B),
                        Color(0xFF13091B)
                    )
                )
            )
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
            modifier = Modifier.fillMaxWidth()
        ) {
            // Top Badge
            Surface(
                color = BooyahColors.Cyan.copy(alpha = 0.15f),
                border = BorderStroke(1.dp, BooyahColors.Cyan.copy(alpha = 0.5f)),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier.padding(bottom = 20.dp)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Alarm,
                        contentDescription = null,
                        tint = BooyahColors.Cyan,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = "BOOYAH ARENA MATCH WAKE-UP",
                        color = BooyahColors.Cyan,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }

            // Pulsing Glowing Icon Circle
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(110.dp)
                    .scale(pulseScale)
                    .border(
                        2.dp,
                        BooyahColors.Cyan.copy(alpha = pulseAlpha),
                        CircleShape
                    )
                    .background(Color(0xFF00D4FF).copy(alpha = 0.12f), CircleShape)
            ) {
                Icon(
                    imageVector = Icons.Default.Gamepad,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(54.dp)
                )
            }

            Spacer(Modifier.height(24.dp))

            // Main Alert Headline
            Text(
                text = "MATCH STARTS IN $offsetMinutes MINS!",
                color = Color.White,
                fontSize = 24.sp,
                fontWeight = FontWeight.Black,
                textAlign = TextAlign.Center
            )

            Spacer(Modifier.height(8.dp))

            // Live Countdown Clock
            Surface(
                color = Color.Black.copy(alpha = 0.6f),
                border = BorderStroke(1.dp, Color(0xFF00D4FF).copy(alpha = 0.4f)),
                shape = RoundedCornerShape(12.dp)
            ) {
                Text(
                    text = String.format("%02d:%02d REMAINING", minutesPart, secondsPart),
                    color = BooyahColors.Cyan,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp)
                )
            }

            Spacer(Modifier.height(20.dp))

            // Tournament Info Card
            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = tournamentTitle,
                        color = Color.White,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Map: $map",
                            color = Color(0xFF94A3B8),
                            fontSize = 13.sp
                        )
                        Text(
                            text = "Mode: $mode",
                            color = BooyahColors.Emerald,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Text(
                        text = "Room credentials and slot details are unlocked in your lobby.",
                        color = Color(0xFFCBD5E1),
                        fontSize = 12.sp,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }
            }

            Spacer(Modifier.height(28.dp))

            // Action Buttons
            Button(
                onClick = onAccept,
                colors = ButtonDefaults.buttonColors(containerColor = BooyahColors.Cyan),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                Icon(Icons.Default.Check, contentDescription = null, tint = Color.Black)
                Spacer(Modifier.width(8.dp))
                Text(
                    text = "I'M READY · ENTER MATCH LOBBY",
                    color = Color.Black,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
            }

            Spacer(Modifier.height(12.dp))

            OutlinedButton(
                onClick = onDismiss,
                border = BorderStroke(1.dp, Color(0xFF475569)),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
            ) {
                Icon(Icons.Default.Close, contentDescription = null, tint = Color(0xFF94A3B8))
                Spacer(Modifier.width(8.dp))
                Text(
                    text = "Dismiss Alarm (45s Auto-Off)",
                    color = Color(0xFF94A3B8),
                    fontSize = 13.sp
                )
            }
        }
    }
}
