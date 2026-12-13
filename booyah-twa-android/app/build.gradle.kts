plugins {
    id("com.android.application")
}

val twaHost = "booyah-arena-2.ai.studio"
val twaDefaultUrl = "https://booyah-arena-2.ai.studio/"

android {
    namespace = "com.booyaharena.twa"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.booyaharena.twa"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        manifestPlaceholders["hostName"] = twaHost
        manifestPlaceholders["defaultUrl"] = twaDefaultUrl
        manifestPlaceholders["launcherName"] = "BOOYAH"
        manifestPlaceholders["fallbackStrategy"] = "customtabs"
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("BOOYAH_TWA_KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("BOOYAH_TWA_STORE_PASSWORD") ?: ""
                keyAlias = System.getenv("BOOYAH_TWA_KEY_ALIAS") ?: "booyah_twa_release"
                keyPassword = System.getenv("BOOYAH_TWA_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            val keystorePath = System.getenv("BOOYAH_TWA_KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0")
    implementation("androidx.browser:browser:1.8.0")
}
