package com.booyaharena.player.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.CountDownTimer
import android.os.IBinder
import android.os.PowerManager
import android.os.Vibrator
import android.util.Log
import androidx.core.app.NotificationCompat
import com.booyaharena.player.MainActivity
import com.booyaharena.player.R

class BooyahAlarmService : Service() {

    companion object {
        private const val TAG = "BooyahAlarmService"
        const val CHANNEL_ID = "booyah_alarm_foreground_channel"
        const val NOTIFICATION_ID = 99101

        const val ACTION_START_ALARM = "com.booyaharena.player.ACTION_START_ALARM"
        const val ACTION_DISMISS_ALARM = "com.booyaharena.player.ACTION_DISMISS_ALARM"

        fun startAlarm(context: Context, intentWithExtras: Intent) {
            val serviceIntent = Intent(context, BooyahAlarmService::class.java).apply {
                action = ACTION_START_ALARM
                putExtras(intentWithExtras)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
        }

        fun stopAlarm(context: Context) {
            val serviceIntent = Intent(context, BooyahAlarmService::class.java).apply {
                action = ACTION_DISMISS_ALARM
            }
            context.startService(serviceIntent)
        }
    }

    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var autoDismissTimer: CountDownTimer? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        Log.i(TAG, "onStartCommand action: $action")

        if (action == ACTION_DISMISS_ALARM) {
            stopPlaybackAndSelf()
            return START_NOT_STICKY
        }

        val alarmId = intent?.getStringExtra(BooyahAlarmScheduler.EXTRA_ALARM_ID) ?: "default_alarm"
        val tournamentTitle = intent?.getStringExtra(BooyahAlarmScheduler.EXTRA_TOURNAMENT_TITLE) ?: "Free Fire Tournament"
        val map = intent?.getStringExtra(BooyahAlarmScheduler.EXTRA_MAP) ?: "Bermuda"
        val mode = intent?.getStringExtra(BooyahAlarmScheduler.EXTRA_MODE) ?: "Battle Royale"
        val isStartTimeAlarm = intent?.getBooleanExtra(BooyahAlarmScheduler.EXTRA_IS_START_TIME_ALARM, false) ?: false
        val offsetMinutes = intent?.getIntExtra(BooyahAlarmScheduler.EXTRA_OFFSET_MINUTES, 5) ?: 5

        // 1. Acquire partial wake lock to guarantee continuous audio execution
        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
            "booyah:alarm_service_wakelock"
        )
        wakeLock?.acquire(45000L)

        // 2. Build foreground notification
        createNotificationChannel()
        val notification = buildForegroundNotification(alarmId, tournamentTitle, map, mode, isStartTimeAlarm, offsetMinutes)
        startForeground(NOTIFICATION_ID, notification)

        // 3. Play loud alarm sound on USAGE_ALARM stream
        playAlarmAudio()

        // 4. Set 45-second auto-stop timer to avoid permanently keeping resources or battery awake
        autoDismissTimer?.cancel()
        autoDismissTimer = object : CountDownTimer(45000L, 1000L) {
            override fun onTick(millisUntilFinished: Long) {}
            override fun onFinish() {
                Log.i(TAG, "Auto-dismiss timer finished (45s). Stopping alarm service.")
                stopPlaybackAndSelf()
            }
        }.start()

        return START_NOT_STICKY
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val audioAttributes = AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_ALARM)
                .build()

            val channel = NotificationChannel(
                CHANNEL_ID,
                "BOOYAH Ongoing Alarm Alert",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Foreground alerts for active Free Fire tournament reminders"
                setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), audioAttributes)
                enableVibration(true)
                vibrationPattern = longArrayOf(300, 150, 300, 150, 400, 200, 500, 200, 400)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setBypassDnd(true)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildForegroundNotification(
        alarmId: String,
        tournamentTitle: String,
        map: String,
        mode: String,
        isStartTimeAlarm: Boolean,
        offsetMinutes: Int
    ): Notification {
        // PendingIntent to launch main app
        val mainIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        }
        val mainPendingIntent = PendingIntent.getActivity(
            this,
            alarmId.hashCode() + 1,
            mainIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // PendingIntent to dismiss alarm service
        val dismissIntent = Intent(this, BooyahAlarmService::class.java).apply {
            action = ACTION_DISMISS_ALARM
        }
        val dismissPendingIntent = PendingIntent.getService(
            this,
            alarmId.hashCode() + 2,
            dismissIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Fullscreen Intent to AlarmWakeupActivity
        val wakeupIntent = Intent(this, AlarmWakeupActivity::class.java).apply {
            putExtra(BooyahAlarmScheduler.EXTRA_ALARM_ID, alarmId)
            putExtra(BooyahAlarmScheduler.EXTRA_TOURNAMENT_TITLE, tournamentTitle)
            putExtra(BooyahAlarmScheduler.EXTRA_MAP, map)
            putExtra(BooyahAlarmScheduler.EXTRA_MODE, mode)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION
        }
        val wakeupPendingIntent = PendingIntent.getActivity(
            this,
            alarmId.hashCode() + 3,
            wakeupIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val headline = if (isStartTimeAlarm) {
            "⚡ MATCH IS STARTING NOW: $tournamentTitle"
        } else {
            "🔔 MATCH IN $offsetMinutes MINS: $tournamentTitle"
        }

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(headline)
            .setContentText("Map: $map | Mode: $mode · Tap to join lobby")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(mainPendingIntent)
            .setFullScreenIntent(wakeupPendingIntent, true)
            .addAction(R.mipmap.ic_launcher, "JOIN MATCH", mainPendingIntent)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "DISMISS", dismissPendingIntent)
            .build()
    }

    private fun playAlarmAudio() {
        try {
            val alertUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

            mediaPlayer?.release()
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

            vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            @Suppress("DEPRECATION")
            vibrator?.vibrate(longArrayOf(300, 200, 300, 200, 500, 200, 400), 0)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start alarm audio in service", e)
        }
    }

    private fun stopPlaybackAndSelf() {
        try {
            mediaPlayer?.stop()
            mediaPlayer?.release()
            mediaPlayer = null
        } catch (e: Exception) {
            // ignore
        }
        try {
            vibrator?.cancel()
            vibrator = null
        } catch (e: Exception) {
            // ignore
        }
        try {
            wakeLock?.let {
                if (it.isHeld) it.release()
            }
            wakeLock = null
        } catch (e: Exception) {
            // ignore
        }
        autoDismissTimer?.cancel()
        autoDismissTimer = null

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        super.onDestroy()
        stopPlaybackAndSelf()
    }
}
