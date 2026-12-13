package com.booyaharena.admin

import android.app.Application
import com.google.firebase.FirebaseApp

class BooyahAdminApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (FirebaseApp.getApps(this).isEmpty()) {
            runCatching { FirebaseApp.initializeApp(this) }
        }
    }
}
