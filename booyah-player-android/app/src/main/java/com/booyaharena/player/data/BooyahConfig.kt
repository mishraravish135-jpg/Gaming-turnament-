package com.booyaharena.player.data

import com.booyaharena.player.BuildConfig

object BooyahConfig {
    const val API_BASE_URL: String = BuildConfig.API_BASE_URL
    const val FIREBASE_PROJECT_ID: String = BuildConfig.FIREBASE_PROJECT_ID
    const val FIRESTORE_DATABASE_ID: String = BuildConfig.FIRESTORE_DATABASE_ID
    const val GOOGLE_WEB_CLIENT_ID: String = BuildConfig.GOOGLE_WEB_CLIENT_ID
    const val PREFS_NAME: String = "booyah_player_session"
}
