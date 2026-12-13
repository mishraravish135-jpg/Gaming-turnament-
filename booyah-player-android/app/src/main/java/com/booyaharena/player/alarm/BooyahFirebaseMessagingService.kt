package com.booyaharena.player.alarm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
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
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class BooyahFirebaseMessagingService : FirebaseMessagingService() {

    companion object {
        private const val TAG = "BooyahFCMService"
        const val FCM_CHANNEL_ID = "booyah_push_alerts_channel"
        const val PREFS_FCM = "booyah_fcm_prefs"
        const val KEY_FCM_TOKEN = "key_fcm_registration_token"
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        Log.i(TAG, "New FCM Registration Token received: $token")
        val prefs = getSharedPreferences(PREFS_FCM, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_FCM_TOKEN, token).apply()
        // Synchronize token to Firestore if user is authenticated
        syncTokenToServer(token)
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        Log.i(TAG, "FCM Message received from: ${remoteMessage.from}")

        val data = remoteMessage.data
        val notificationPayload = remoteMessage.notification

        val tournamentId = data["tournament_id"] ?: ""
        val tournamentTitle = data["tournament_title"] ?: notificationPayload?.title ?: "Free Fire Tournament"
        val map = data["map"] ?: "Bermuda"
        val mode = data["mode"] ?: "Battle Royale"
        val startTimeEpoch = data["start_time_epoch"]?.toLongOrNull() ?: 0L
        val alertType = data["alert_type"] ?: "5M_WARNING"

        // 1. If remote payload asks to schedule a native local alarm schedule
        if (alertType == "SCHEDULE_LOCAL" && startTimeEpoch > System.currentTimeMillis()) {
            BooyahAlarmScheduler.scheduleAlarm(
                context = applicationContext,
                alarmId = "fcm_tour_${tournamentId}_5m",
                tournamentId = tournamentId,
                tournamentTitle = tournamentTitle,
                map = map,
                mode = mode,
                startTimeEpochMs = startTimeEpoch,
                offsetMinutes = 5
            )
            return
        }

        // 2. Wake up screen temporarily for incoming match push notification
        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
            "booyah:fcm_wakeup_lock"
        )
        wakeLock?.acquire(15000L)

        // 3. Post high-priority alert notification
        showPushNotification(tournamentId, tournamentTitle, map, mode, alertType, notificationPayload?.body)
    }

    private fun showPushNotification(
        tournamentId: String,
        tournamentTitle: String,
        map: String,
        mode: String,
        alertType: String,
        customBody: String?
    ) {
        val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val audioAttr = AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .build()

            val channel = NotificationChannel(
                FCM_CHANNEL_ID,
                "BOOYAH Server Match Reminders",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Remote push alerts for tournament match room credentials and starts"
                enableVibration(true)
                vibrationPattern = longArrayOf(200, 100, 200, 100, 300)
                setSound(soundUri, audioAttr)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            }
            notificationManager.createNotificationChannel(channel)
        }

        val mainIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            putExtra("tournament_id", tournamentId)
        }
        val mainPendingIntent = PendingIntent.getActivity(
            this,
            tournamentId.hashCode() + 50,
            mainIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (alertType == "START_NOW") {
            "⚡ BOOYAH ARENA – MATCH STARTING!"
        } else {
            "🔔 BOOYAH ARENA – 5-MINUTE MATCH ALERT!"
        }

        val body = customBody ?: "Your match for '$tournamentTitle' ($map - $mode) is starting soon! Tap to enter lobby."

        val notification = NotificationCompat.Builder(this, FCM_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setSound(soundUri)
            .setContentIntent(mainPendingIntent)
            .addAction(R.mipmap.ic_launcher, "ENTER LOBBY", mainPendingIntent)
            .build()

        notificationManager.notify(77000 + (tournamentId.hashCode() % 1000), notification)
    }

    private fun syncTokenToServer(token: String) {
        // Local preference is already saved; sync happens when PlayerViewModel initializes or user authenticates
        Log.i(TAG, "Token saved locally for sync: ${token.take(12)}...")
    }
}
