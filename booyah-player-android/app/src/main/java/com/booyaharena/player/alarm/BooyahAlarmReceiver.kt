package com.booyaharena.player.alarm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import com.booyaharena.player.MainActivity
import com.booyaharena.player.R

class BooyahAlarmReceiver : BroadcastReceiver() {
    companion object {
        private const val TAG = "BooyahAlarmReceiver"
        const val CHANNEL_ID_ALARM = "booyah_tournament_alarms"
        const val NOTIFICATION_ID_BASE = 88000
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        Log.i(TAG, "Alarm received with action: $action")

        val alarmId = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_ALARM_ID) ?: "default_alarm"
        val tournamentId = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_TOURNAMENT_ID) ?: ""
        val tournamentTitle = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_TOURNAMENT_TITLE) ?: "Free Fire Tournament"
        val map = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_MAP) ?: "Bermuda"
        val mode = intent.getStringExtra(BooyahAlarmScheduler.EXTRA_MODE) ?: "Battle Royale"
        val startTimeEpoch = intent.getLongExtra(BooyahAlarmScheduler.EXTRA_START_TIME_EPOCH, 0L)
        val offsetMinutes = intent.getIntExtra(BooyahAlarmScheduler.EXTRA_OFFSET_MINUTES, 5)
        val isStartTimeAlarm = intent.getBooleanExtra(BooyahAlarmScheduler.EXTRA_IS_START_TIME_ALARM, false)

        // 1. Acquire PowerManager WakeLock with ACQUIRE_CAUSES_WAKEUP to wake up the screen
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
            "booyah:tournament_wakeup_lock"
        )
        // Auto-release after 45 seconds to prevent permanent battery drain
        wakeLock?.acquire(45000L)

        // 2. Start Foreground Alarm Service for reliable loud audio in background / recent apps cleared
        try {
            BooyahAlarmService.startAlarm(context, intent)
        } catch (e: Exception) {
            Log.e(TAG, "Could not start BooyahAlarmService directly, falling back to receiver notification", e)
        }

        // 3. Prepare high-priority notification channel with Alarm audio attributes
        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val alarmSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val audioAttributes = AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_ALARM)
                .build()

            val channel = NotificationChannel(
                CHANNEL_ID_ALARM,
                "BOOYAH Tournament Alerts & Alarms",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "High-priority wake-up alerts for scheduled Free Fire tournament matches"
                enableVibration(true)
                vibrationPattern = longArrayOf(300, 150, 300, 150, 400, 200, 500, 200, 400)
                setSound(alarmSoundUri, audioAttributes)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
                setBypassDnd(true)
            }
            notificationManager.createNotificationChannel(channel)
        }

        // 4. PendingIntent to open app lobby directly
        val mainIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            putExtra("tournament_id", tournamentId)
        }
        val mainPendingIntent = PendingIntent.getActivity(
            context,
            alarmId.hashCode() + 10,
            mainIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // 5. Full-screen intent for AlarmWakeupActivity to display immediately over lock screen
        val fullScreenIntent = Intent(context, AlarmWakeupActivity::class.java).apply {
            putExtra(BooyahAlarmScheduler.EXTRA_ALARM_ID, alarmId)
            putExtra(BooyahAlarmScheduler.EXTRA_TOURNAMENT_ID, tournamentId)
            putExtra(BooyahAlarmScheduler.EXTRA_TOURNAMENT_TITLE, tournamentTitle)
            putExtra(BooyahAlarmScheduler.EXTRA_MAP, map)
            putExtra(BooyahAlarmScheduler.EXTRA_MODE, mode)
            putExtra(BooyahAlarmScheduler.EXTRA_START_TIME_EPOCH, startTimeEpoch)
            putExtra(BooyahAlarmScheduler.EXTRA_OFFSET_MINUTES, offsetMinutes)
            putExtra(BooyahAlarmScheduler.EXTRA_IS_START_TIME_ALARM, isStartTimeAlarm)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_NO_USER_ACTION or
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        }

        val fullScreenPendingIntent = PendingIntent.getActivity(
            context,
            alarmId.hashCode(),
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (isStartTimeAlarm) {
            "⚡ BOOYAH ARENA – MATCH STARTING NOW!"
        } else {
            "🔔 BOOYAH ARENA – MATCH ALERT ($offsetMinutes MINS)!"
        }

        val body = if (isStartTimeAlarm) {
            "Tournament: $tournamentTitle is starting now! Join room lobby immediately."
        } else {
            "Your match for '$tournamentTitle' starts in $offsetMinutes minutes! Map: $map | Mode: $mode"
        }

        // 6. Build high-priority lock-screen notification
        val notification = NotificationCompat.Builder(context, CHANNEL_ID_ALARM)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(
                NotificationCompat.BigTextStyle().bigText(
                    "$title\n" +
                            "Tournament: $tournamentTitle\n" +
                            "Map: $map | Mode: $mode\n" +
                            "Get ready and enter your lobby now!"
                )
            )
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setSound(alarmSoundUri)
            .setVibrate(longArrayOf(300, 150, 300, 150, 400, 200, 500, 200, 400))
            .setFullScreenIntent(fullScreenPendingIntent, true)
            .setContentIntent(mainPendingIntent)
            .addAction(R.mipmap.ic_launcher, "JOIN TOURNAMENT", mainPendingIntent)
            .build()

        notificationManager.notify(NOTIFICATION_ID_BASE + (alarmId.hashCode() % 1000), notification)
    }
}
