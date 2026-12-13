# BOOYAH ARENA ADMIN — Isolated TWA Android Project (`com.booyaharena.admin.twa`)

This standalone Android project packages the **BOOYAH ARENA ADMIN** PWA as an independent Android Trusted Web Activity app completely separate from the Player apps (`com.booyaharena.twa`, `com.booyaharena.player`) and native admin client (`com.booyaharena.admin`).

- **Application ID / Package Name:** `com.booyaharena.admin.twa`
- **Launcher Name:** `BOOYAH ADMIN` (`appName`: `BOOYAH ARENA ADMIN`)
- **Admin Entry URL:** `https://booyah-arena-2.ai.studio/admin-portal/`
- **Admin Web Manifest:** `https://booyah-arena-2.ai.studio/admin-portal/manifest.webmanifest`
- **URL Scope & App Links:** `android:pathPrefix="/admin-portal"` (never intercepts Player `/` URLs)
- **Fallback Strategy:** `customtabs` (Chrome Custom Tabs — no WebView, zero embedded secrets)
- **Expected APK Output Path:**
  - Release: `booyah-admin-twa-android/app/build/outputs/apk/release/app-release.apk`
  - Debug: `booyah-admin-twa-android/app/build/outputs/apk/debug/app-debug.apk`

---

## Step 1: Generate Separate Admin Release Signing Keystore (Recommended)

Use a dedicated release keystore for Admin so Player and Admin maintain independent signing and update identities:

```bash
mkdir -p booyah-admin-twa-android/keystore

keytool -genkeypair \
  -v \
  -keystore booyah-admin-twa-android/keystore/booyah-admin-twa-release.jks \
  -alias booyah_admin_twa_release \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

Extract the SHA-256 certificate fingerprint:

```bash
keytool -list -v \
  -keystore booyah-admin-twa-android/keystore/booyah-admin-twa-release.jks \
  -alias booyah_admin_twa_release
```

## Step 2: Configure Digital Asset Links (`/.well-known/assetlinks.json`)

The backend Express server supports both the Player TWA (`com.booyaharena.twa`) and Admin TWA (`com.booyaharena.admin.twa`) simultaneously via environment variables:

```env
TWA_ANDROID_PACKAGE_NAME="com.booyaharena.twa"
TWA_SHA256_FINGERPRINTS="<PLAYER_RELEASE_SHA256>"
TWA_ADMIN_ANDROID_PACKAGE_NAME="com.booyaharena.admin.twa"
TWA_ADMIN_SHA256_FINGERPRINTS="<ADMIN_RELEASE_SHA256>"
```

Verify both entries are returned at `https://booyah-arena-2.ai.studio/.well-known/assetlinks.json`.

## Step 3: Build Admin APK / AAB (JDK 17 + Android SDK 35)

```bash
export BOOYAH_ADMIN_TWA_KEYSTORE_PATH="$(pwd)/booyah-admin-twa-android/keystore/booyah-admin-twa-release.jks"
export BOOYAH_ADMIN_TWA_STORE_PASSWORD="<YOUR_STORE_PASSWORD>"
export BOOYAH_ADMIN_TWA_KEY_ALIAS="booyah_admin_twa_release"
export BOOYAH_ADMIN_TWA_KEY_PASSWORD="<YOUR_KEY_PASSWORD>"

cd booyah-admin-twa-android
./gradlew assembleRelease
# Output: booyah-admin-twa-android/app/build/outputs/apk/release/app-release.apk
```
