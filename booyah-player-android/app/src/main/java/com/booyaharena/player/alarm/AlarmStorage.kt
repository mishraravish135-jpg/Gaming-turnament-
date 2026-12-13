package com.booyaharena.player.alarm

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken

data class ScheduledAlarmModel(
    val alarmId: String,
    val tournamentId: String,
    val tournamentTitle: String,
    val map: String = "Bermuda",
    val mode: String = "Battle Royale",
    val startTimeEpochMs: Long,
    val offsetMinutes: Int = 5,
    val isMatchStartAlarm: Boolean = false,
    val soundEnabled: Boolean = true,
    val vibrationEnabled: Boolean = true,
    val createdAtEpochMs: Long = System.currentTimeMillis()
) {
    val triggerEpochMs: Long
        get() = startTimeEpochMs - (offsetMinutes * 60 * 1000L)

    val isPending: Boolean
        get() = triggerEpochMs > System.currentTimeMillis()
}

object AlarmStorage {
    private const val TAG = "AlarmStorage"
    private const val PREFS_NAME = "booyah_native_alarms_prefs"
    private const val KEY_ALARMS_JSON = "key_scheduled_alarms_json"

    private val gson = Gson()

    private fun getPrefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    @Synchronized
    fun saveAlarm(context: Context, alarm: ScheduledAlarmModel) {
        val list = getAllAlarms(context).toMutableList()
        val index = list.indexOfFirst { it.alarmId == alarm.alarmId }
        if (index >= 0) {
            list[index] = alarm
        } else {
            list.add(alarm)
        }
        persistList(context, list)
        Log.i(TAG, "Saved alarm to persistent storage: ${alarm.alarmId} (${alarm.tournamentTitle})")
    }

    @Synchronized
    fun removeAlarm(context: Context, alarmId: String) {
        val list = getAllAlarms(context).toMutableList()
        val removed = list.removeAll { it.alarmId == alarmId }
        if (removed) {
            persistList(context, list)
            Log.i(TAG, "Removed alarm from storage: $alarmId")
        }
    }

    @Synchronized
    fun getAllAlarms(context: Context): List<ScheduledAlarmModel> {
        val raw = getPrefs(context).getString(KEY_ALARMS_JSON, null) ?: return emptyList()
        return try {
            val type = object : TypeToken<List<ScheduledAlarmModel>>() {}.type
            gson.fromJson<List<ScheduledAlarmModel>>(raw, type) ?: emptyList()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse stored alarms JSON", e)
            emptyList()
        }
    }

    @Synchronized
    fun getPendingUpcomingAlarms(context: Context): List<ScheduledAlarmModel> {
        val now = System.currentTimeMillis()
        return getAllAlarms(context).filter { it.triggerEpochMs > now }
    }

    @Synchronized
    fun clearExpiredAlarms(context: Context) {
        val now = System.currentTimeMillis()
        val pending = getAllAlarms(context).filter { it.triggerEpochMs > now }
        persistList(context, pending)
        Log.i(TAG, "Cleared expired alarms, remaining pending count: ${pending.size}")
    }

    @Synchronized
    fun hasAlarm(context: Context, alarmId: String): Boolean {
        return getAllAlarms(context).any { it.alarmId == alarmId }
    }

    private fun persistList(context: Context, list: List<ScheduledAlarmModel>) {
        val json = gson.toJson(list)
        getPrefs(context).edit().putString(KEY_ALARMS_JSON, json).apply()
    }
}
