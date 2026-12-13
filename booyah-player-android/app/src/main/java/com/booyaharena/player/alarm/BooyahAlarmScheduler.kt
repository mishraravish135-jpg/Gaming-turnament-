package com.booyaharena.player.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

object BooyahAlarmScheduler {
    private const val TAG = "BooyahAlarmScheduler"
    const val ACTION_TOURNAMENT_ALARM = "com.booyaharena.player.ACTION_TOURNAMENT_ALARM"

    const val EXTRA_ALARM_ID = "extra_alarm_id"
    const val EXTRA_TOURNAMENT_ID = "extra_tournament_id"
    const val EXTRA_TOURNAMENT_TITLE = "extra_tournament_title"
    const val EXTRA_MAP = "extra_map"
    const val EXTRA_MODE = "extra_mode"
    const val EXTRA_START_TIME_EPOCH = "extra_start_time_epoch"
    const val EXTRA_OFFSET_MINUTES = "extra_offset_minutes"
    const val EXTRA_IS_START_TIME_ALARM = "extra_is_start_time_alarm"

    /**
     * Schedules a tournament wake-up alarm using exact scheduling supported by Android.
     * Uses setExactAndAllowWhileIdle so it triggers even when device is in Doze mode,
     * locked, or when the app has been swiped from Recent Apps.
     * Automatically saves to persistent AlarmStorage so it survives device reboots.
     */
    fun scheduleAlarm(
        context: Context,
        alarmId: String,
        tournamentId: String,
        tournamentTitle: String,
        map: String,
        mode: String,
        startTimeEpochMs: Long,
        offsetMinutes: Int = 5,
        isStartTimeAlarm: Boolean = false,
        soundEnabled: Boolean = true,
        vibrationEnabled: Boolean = true
    ): Boolean {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            ?: return false

        // Check if Android 12+ (API 31+) permits exact alarm scheduling
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (!alarmManager.canScheduleExactAlarms()) {
                Log.w(TAG, "Exact alarm scheduling permission not granted by user in Android Settings")
                return false
            }
        }

        val triggerEpochMs = startTimeEpochMs - (offsetMinutes * 60 * 1000L)
        if (triggerEpochMs <= System.currentTimeMillis()) {
            Log.w(TAG, "Target alarm trigger time ($triggerEpochMs) is already in the past")
            return false
        }

        // 1. Save alarm model to persistent local storage so it survives app kill and phone reboot
        val model = ScheduledAlarmModel(
            alarmId = alarmId,
            tournamentId = tournamentId,
            tournamentTitle = tournamentTitle,
            map = map,
            mode = mode,
            startTimeEpochMs = startTimeEpochMs,
            offsetMinutes = offsetMinutes,
            isMatchStartAlarm = isStartTimeAlarm,
            soundEnabled = soundEnabled,
            vibrationEnabled = vibrationEnabled
        )
        AlarmStorage.saveAlarm(context, model)

        // 2. Schedule with Android AlarmManager using RTC_WAKEUP
        val intent = Intent(context, BooyahAlarmReceiver::class.java).apply {
            action = ACTION_TOURNAMENT_ALARM
            putExtra(EXTRA_ALARM_ID, alarmId)
            putExtra(EXTRA_TOURNAMENT_ID, tournamentId)
            putExtra(EXTRA_TOURNAMENT_TITLE, tournamentTitle)
            putExtra(EXTRA_MAP, map)
            putExtra(EXTRA_MODE, mode)
            putExtra(EXTRA_START_TIME_EPOCH, startTimeEpochMs)
            putExtra(EXTRA_OFFSET_MINUTES, offsetMinutes)
            putExtra(EXTRA_IS_START_TIME_ALARM, isStartTimeAlarm)
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            alarmId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return try {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerEpochMs,
                pendingIntent
            )
            Log.i(TAG, "Scheduled native exact alarm for '$tournamentTitle' at $triggerEpochMs (offset: ${offsetMinutes}m)")
            true
        } catch (e: SecurityException) {
            Log.e(TAG, "SecurityException while scheduling exact alarm", e)
            false
        }
    }

    /**
     * Schedules standard dual reminders for a tournament:
     * 1. 5-minute pre-match reminder notification
     * 2. Start-time alarm at match start
     */
    fun scheduleTournamentStandardAlarms(
        context: Context,
        tournamentId: String,
        tournamentTitle: String,
        map: String,
        mode: String,
        startTimeEpochMs: Long
    ) {
        // 5-minute pre-match warning
        scheduleAlarm(
            context = context,
            alarmId = "tour_${tournamentId}_5m",
            tournamentId = tournamentId,
            tournamentTitle = tournamentTitle,
            map = map,
            mode = mode,
            startTimeEpochMs = startTimeEpochMs,
            offsetMinutes = 5,
            isStartTimeAlarm = false
        )

        // Start-time alarm
        scheduleAlarm(
            context = context,
            alarmId = "tour_${tournamentId}_start",
            tournamentId = tournamentId,
            tournamentTitle = tournamentTitle,
            map = map,
            mode = mode,
            startTimeEpochMs = startTimeEpochMs,
            offsetMinutes = 0,
            isStartTimeAlarm = true
        )
    }

    /**
     * Cancels a previously scheduled tournament alarm and removes it from storage
     */
    fun cancelAlarm(context: Context, alarmId: String) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(context, BooyahAlarmReceiver::class.java).apply {
            action = ACTION_TOURNAMENT_ALARM
        }
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            alarmId.hashCode(),
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent)
            pendingIntent.cancel()
        }
        AlarmStorage.removeAlarm(context, alarmId)
        Log.i(TAG, "Cancelled alarm $alarmId")
    }

    /**
     * Re-registers all pending stored alarms (called after phone reboot or permission grant)
     */
    fun rescheduleAllPendingAlarms(context: Context): Int {
        AlarmStorage.clearExpiredAlarms(context)
        val pending = AlarmStorage.getPendingUpcomingAlarms(context)
        var restoredCount = 0

        for (alarm in pending) {
            val success = scheduleAlarm(
                context = context,
                alarmId = alarm.alarmId,
                tournamentId = alarm.tournamentId,
                tournamentTitle = alarm.tournamentTitle,
                map = alarm.map,
                mode = alarm.mode,
                startTimeEpochMs = alarm.startTimeEpochMs,
                offsetMinutes = alarm.offsetMinutes,
                isStartTimeAlarm = alarm.isMatchStartAlarm,
                soundEnabled = alarm.soundEnabled,
                vibrationEnabled = alarm.vibrationEnabled
            )
            if (success) restoredCount++
        }
        Log.i(TAG, "Rescheduled $restoredCount of ${pending.size} pending alarms on boot/restore")
        return restoredCount
    }
}
