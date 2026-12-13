# BOOYAH ARENA — Admin & Owner Android App (`com.booyaharena.admin`)

Separate native Kotlin + Jetpack Compose operations console strictly for verified Administrators and the Project Owner. Shares the same Firebase project (`bold-atlas-bc62s`, Firestore DB `ai-studio-booyaharena-4c57ae25-d83f-430f-ac61-50d19217804a`) and backend RBAC middleware.

## 1. Security & Access Model
- Independent Admin session (`POST /api/admin/auth/login`) supporting Email/Password credentials and verified Project Owner Google Sign-In.
- Backend enforces `requireAdminAuth`, `requireAdminSection('01'..'15')`, `requireRecentReauth`, and `requireProjectOwner`. Ordinary player tokens are rejected with `403 Forbidden` and logged to immutable `audit_logs`.
- All **15 Operational Departments** included:
  1. Admin Overview
  2. Tournament Management
  3. Player Management
  4. Team Management
  5. Payment Verification
  6. Withdrawal Management
  7. Wallet Monitoring
  8. Match Management
  9. Room ID & Password Security
  10. Results & Leaderboard
  11. Reports & Analytics
  12. System Monitoring
  13. Database & Backup
  14. Security & Audit Logs
  15. AI Management

## 2. Firebase Setup & APK / AAB Builds
1. Register `com.booyaharena.admin` (and `com.booyaharena.admin.debug`) in Firebase Console -> `bold-atlas-bc62s` with debug & release SHA-1 / SHA-256 certificates, and save `google-services.json` under `booyah-admin-android/app/google-services.json`.
2. Build commands:
```bash
./gradlew testDebugUnitTest
./gradlew assembleDebug
./gradlew assembleRelease
./gradlew bundleRelease
```
Release env vars: `BOOYAH_RELEASE_KEYSTORE_PATH`, `BOOYAH_RELEASE_STORE_PASSWORD`, `BOOYAH_ADMIN_KEY_ALIAS`, `BOOYAH_ADMIN_KEY_PASSWORD`.
