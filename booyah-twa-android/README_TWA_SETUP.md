# BOOYAH ARENA — Trusted Web Activity (TWA) Setup (`com.booyaharena.twa`)

This directory contains the standalone Bubblewrap-compatible Trusted Web Activity (TWA) Android project for **BOOYAH ARENA**.

- **Package Name:** `com.booyaharena.twa`
- **Live Origin:** `https://booyah-arena-2.ai.studio/`
- **Web Manifest:** `https://booyah-arena-2.ai.studio/manifest.webmanifest`
- **Fallback Strategy:** `customtabs` (Chrome Custom Tabs only — **no Android WebView**)
- **Existing Native Project Preserved:** `booyah-player-android/` (`com.booyaharena.player`) is untouched.

---

## Step 1: Generate Your Release Signing Keystore (Locally Only)

Never commit `.jks` / `.keystore` files or passwords to source control. Run on your local machine with JDK 17+ installed:

```bash
mkdir -p booyah-twa-android/keystore

keytool -genkeypair \
  -v \
  -keystore booyah-twa-android/keystore/booyah-twa-release.jks \
  -alias booyah_twa_release \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

Save your keystore password and key password in a secure password manager.

---

## Step 2: Extract Your Real SHA-256 Certificate Fingerprint

Run `keytool` against your generated keystore:

```bash
keytool -list -v \
  -keystore booyah-twa-android/keystore/booyah-twa-release.jks \
  -alias booyah_twa_release
```

Copy the **SHA256** line (format: `AA:BB:CC:...:ZZ` — 32 colon-separated hex pairs).

> **Google Play App Signing Note:** If you later upload an `.aab` to Google Play Console with Play App Signing enabled, Google re-signs installs with an App Signing Key. Copy the **App signing key certificate SHA-256** from **Play Console → Setup → App integrity** and include **both** fingerprints (local release + Play App Signing) as comma-separated values.

---

## Step 3: Add the Real SHA-256 Fingerprint to `assetlinks.json`

The BOOYAH ARENA Express server (`server.ts`) already serves `https://booyah-arena-2.ai.studio/.well-known/assetlinks.json` with `Content-Type: application/json`.

Choose **one** of these two ways to publish your real fingerprint:

### Option A — Environment Variable (Recommended, No Code Changes Needed)
Set in your production runtime environment:

```env
TWA_ANDROID_PACKAGE_NAME="com.booyaharena.twa"
TWA_SHA256_FINGERPRINTS="<YOUR_REAL_SHA256_FINGERPRINT>"
```
*(Multiple fingerprints may be comma-separated.)*

### Option B — Static `public/.well-known/assetlinks.json`
Create `public/.well-known/assetlinks.json` with your real SHA-256 fingerprint:

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.booyaharena.twa",
      "sha256_cert_fingerprints": [
        "<YOUR_REAL_SHA256_FINGERPRINT>"
      ]
    }
  }
]
```

Also record the same fingerprint inside `booyah-twa-android/twa-manifest.json` under `"fingerprints"` if syncing with Bubblewrap CLI.

---

## Step 4: Verify Digital Asset Links & Firebase Before Building APK

1. Confirm `https://booyah-arena-2.ai.studio/.well-known/assetlinks.json` returns **HTTP 200** with `Content-Type: application/json` and shows `com.booyaharena.twa` + your exact SHA-256 fingerprint.
2. Test with Google's Digital Asset Links verifier API:
   `https://digitalassetlinks.googleapis.com/v1/assetlinks:check?source.web.site=https://booyah-arena-2.ai.studio&relation=delegate_permission/common.handle_all_urls&target.android_app.package_name=com.booyaharena.twa&target.android_app.certificate.sha256_fingerprint=<YOUR_REAL_SHA256_FINGERPRINT>`
   Confirm `"linked": true`.
3. Confirm `booyah-arena-2.ai.studio` is listed in **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works seamlessly inside the TWA Chrome Custom Tab.

---

## Step 5: Build Signed APK / AAB (Phase 3 — After Verification)

### Option 1 — Bubblewrap CLI
```bash
cd booyah-twa-android
npx @bubblewrap/cli update
npx @bubblewrap/cli build
```

### Option 2 — Gradle CLI (JDK 17 + Android SDK 35)
```bash
export BOOYAH_TWA_KEYSTORE_PATH="$(pwd)/booyah-twa-android/keystore/booyah-twa-release.jks"
export BOOYAH_TWA_STORE_PASSWORD="<YOUR_STORE_PASSWORD>"
export BOOYAH_TWA_KEY_ALIAS="booyah_twa_release"
export BOOYAH_TWA_KEY_PASSWORD="<YOUR_KEY_PASSWORD>"

cd booyah-twa-android
./gradlew assembleRelease   # Signed Release APK
./gradlew bundleRelease     # Signed Play Store AAB
```
