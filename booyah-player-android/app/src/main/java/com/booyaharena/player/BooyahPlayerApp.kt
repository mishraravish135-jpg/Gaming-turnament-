package com.booyaharena.player

import android.app.Application
import com.google.firebase.FirebaseApp

class BooyahPlayerApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (FirebaseApp.getApps(this).isEmpty()) {
            runCatching { FirebaseApp.initializeApp(this) }
        }
    }
}
