# BOOYAH ARENA — Player Android App (`com.booyaharena.player`)

Dedicated native Kotlin + Jetpack Compose Android client connected directly to the shared BOOYAH ARENA Firebase project (`bold-atlas-bc62s`, Firestore database `ai-studio-booyaharena-4c57ae25-d83f-430f-ac61-50d19217804a`) and backend API.

## 1. Firebase Android App Registration (One-Time Setup)
1. Open **Firebase Console** -> Project **`bold-atlas-bc62s`** -> **Project Settings**.
2. Click **Add app -> Android** and register:
   - Package name: `com.booyaharena.player` (also add `com.booyaharena.player.debug` if running debug builds).
   - Add both **SHA-1** and **SHA-256** fingerprints from your keystore (`./gradlew signingReport` or `keytool -list -v`).
3. Ensure **Google** is enabled under **Authentication -> Sign-in method** and Web Client ID `384080081338-3uu3es5i9gts5g5544fu0c9d1q824si3.apps.googleusercontent.com` is present.
4. Download `google-services.json` from Firebase Console and place it at:
   `booyah-player-android/app/google-services.json` (see `app/google-services.json.template` for structure).

## 2. Build APK & Android App Bundle (AAB)

### Android Studio
1. Open `booyah-player-android/` in **Android Studio Ladybug / Meerkat** with JDK 17.
2. **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** or **Build -> Generate Signed Bundle / APK -> Android App Bundle**.

### Gradle CLI
```bash
# Run unit tests
./gradlew testDebugUnitTest

# Debug APK (for sideloading & QA)
./gradlew assembleDebug

# Signed Release APK (requires keystore env vars below)
./gradlew assembleRelease

# Signed Release AAB (for Google Play Console)
./gradlew bundleRelease
```

### Release Signing Environment Variables
- `BOOYAH_RELEASE_KEYSTORE_PATH`: Path to `.jks` / `.keystore`
- `BOOYAH_RELEASE_STORE_PASSWORD`: Keystore password
- `BOOYAH_PLAYER_KEY_ALIAS`: Key alias (default `booyah_player`)
- `BOOYAH_PLAYER_KEY_PASSWORD`: Key password
