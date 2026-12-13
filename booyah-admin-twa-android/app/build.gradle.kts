plugins {
    id("com.android.application")
}

val twaHost = (project.findProperty("BOOYAH_ADMIN_TWA_HOST") as? String)
    ?: "booyah-arena-2.ai.studio"
val twaDefaultUrl = (project.findProperty("BOOYAH_ADMIN_TWA_URL") as? String)
    ?: "https://booyah-arena-2.ai.studio/admin-portal/"

android {
    namespace = "com.booyaharena.admin.twa"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.booyaharena.admin.twa"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        manifestPlaceholders["hostName"] = twaHost
        manifestPlaceholders["defaultUrl"] = twaDefaultUrl
        manifestPlaceholders["pathPrefix"] = "/admin-portal"
        manifestPlaceholders["launcherName"] = "BOOYAH ADMIN"
        manifestPlaceholders["fallbackStrategy"] = "customtabs"
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("BOOYAH_ADMIN_TWA_KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("BOOYAH_ADMIN_TWA_STORE_PASSWORD") ?: ""
                keyAlias = System.getenv("BOOYAH_ADMIN_TWA_KEY_ALIAS") ?: "booyah_admin_twa_release"
                keyPassword = System.getenv("BOOYAH_ADMIN_TWA_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            val keystorePath = System.getenv("BOOYAH_ADMIN_TWA_KEYSTORE_PATH")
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
