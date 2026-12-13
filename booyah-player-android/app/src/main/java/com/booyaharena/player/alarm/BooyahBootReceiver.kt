package com.booyaharena.player.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class BooyahBootReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "BooyahBootReceiver"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        Log.i(TAG, "Device reboot or package update broadcast received: $action")

        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            // Restore all pending alarms from persistent storage
            val restoredCount = BooyahAlarmScheduler.rescheduleAllPendingAlarms(context)
            Log.i(TAG, "Successfully recovered and restored $restoredCount pending tournament alarms after reboot.")
        }
    }
}
