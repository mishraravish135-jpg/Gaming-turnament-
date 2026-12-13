package com.booyaharena.player.data.repo

import android.content.Context
import android.content.SharedPreferences
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.booyaharena.player.data.BooyahConfig
import com.booyaharena.player.data.model.AuthProfileResponse
import com.booyaharena.player.data.model.CompleteProfileRequest
import com.booyaharena.player.data.model.GoogleAuthRequest
import com.booyaharena.player.data.model.GoogleAuthResponse
import com.booyaharena.player.data.model.PlayerUserDto
import com.booyaharena.player.data.model.UpdateProfileRequest
import com.booyaharena.player.data.model.WalletAccountDto
import com.booyaharena.player.data.remote.BooyahPlayerApi
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.tasks.await
import org.json.JSONObject

sealed interface AuthResult {
    data class Authenticated(
        val user: PlayerUserDto,
        val wallet: WalletAccountDto?,
        val needsProfileCompletion: Boolean,
        val isNewAccount: Boolean = false
    ) : AuthResult

    data object SignedOut : AuthResult
    data class Error(val message: String) : AuthResult
}

class PlayerAuthRepository(
    context: Context,
    private val api: BooyahPlayerApi
) {
    private val appContext = context.applicationContext
    private val prefs: SharedPreferences =
        appContext.getSharedPreferences(BooyahConfig.PREFS_NAME, Context.MODE_PRIVATE)

    private val firebaseAuth: FirebaseAuth? = runCatching {
        if (FirebaseApp.getApps(appContext).isNotEmpty()) FirebaseAuth.getInstance() else null
    }.getOrNull()

    fun getStoredToken(): String? = prefs.getString(KEY_BACKEND_TOKEN, null)

    private fun saveToken(token: String) {
        prefs.edit().putString(KEY_BACKEND_TOKEN, token).apply()
    }

    fun clearSession() {
        prefs.edit().remove(KEY_BACKEND_TOKEN).apply()
        runCatching { firebaseAuth?.signOut() }
    }

    suspend fun restorePersistentSession(): AuthResult {
        val currentFirebaseUser = firebaseAuth?.currentUser
        val savedToken = getStoredToken()

        if (currentFirebaseUser == null && savedToken.isNullOrBlank()) {
            return AuthResult.SignedOut
        }

        // First try restoring using verified backend session token
        if (!savedToken.isNullOrBlank()) {
            val meResp = runCatching { api.getMe() }.getOrNull()
            if (meResp != null && meResp.isSuccessful && meResp.body() != null) {
                val body = meResp.body()!!
                return AuthResult.Authenticated(
                    user = body.user,
                    wallet = body.walletAccount,
                    needsProfileCompletion = body.needsProfileCompletion
                )
            }
        }

        // Fallback: refresh Firebase Google ID token cleanly & re-exchange via /api/auth/google
        if (currentFirebaseUser != null) {
            val idToken = runCatching { currentFirebaseUser.getIdToken(true).await()?.token }.getOrNull()
            if (!idToken.isNullOrBlank()) {
                return exchangeFirebaseTokenWithBackend(idToken)
            }
        }

        clearSession()
        return AuthResult.SignedOut
    }

    suspend fun signInWithGoogleOneTap(activityContext: Context, referralCode: String? = null): AuthResult {
        val auth = firebaseAuth
            ?: return AuthResult.Error(
                "Firebase configuration missing. Place google-services.json in app/ after registering SHA-1 in Firebase Console."
            )

        val credentialManager = CredentialManager.create(activityContext)

        return try {
            val googleIdToken = requestGoogleIdToken(activityContext, credentialManager)
                ?: return AuthResult.Error("Google account did not provide a valid sign-in token.")

            val credential = GoogleAuthProvider.getCredential(googleIdToken, null)
            val firebaseResult = auth.signInWithCredential(credential).await()
            val firebaseUser = firebaseResult.user
                ?: return AuthResult.Error("Firebase Google sign-in completed without an active user.")

            val firebaseIdToken = firebaseUser.getIdToken(false).await()?.token
                ?: return AuthResult.Error("Could not retrieve Firebase verification token.")

            exchangeFirebaseTokenWithBackend(firebaseIdToken, referralCode)
        } catch (_: GetCredentialCancellationException) {
            AuthResult.Error("Google sign-in was cancelled.")
        } catch (ex: Exception) {
            AuthResult.Error(ex.message ?: "Google sign-in failed. Please try again.")
        }
    }

    private suspend fun requestGoogleIdToken(
        activityContext: Context,
        credentialManager: CredentialManager
    ): String? {
        // 1. Try One-Tap silent / fast account selector first
        val oneTapOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(BooyahConfig.GOOGLE_WEB_CLIENT_ID)
            .setAutoSelectEnabled(true)
            .build()

        val oneTapReq = GetCredentialRequest.Builder()
            .addCredentialOption(oneTapOption)
            .build()

        val result = try {
            credentialManager.getCredential(activityContext, oneTapReq)
        } catch (_: NoCredentialException) {
            // 2. Fall back to explicit Sign-In With Google picker sheet
            val explicitOption = GetSignInWithGoogleOption.Builder(BooyahConfig.GOOGLE_WEB_CLIENT_ID)
                .build()
            val explicitReq = GetCredentialRequest.Builder()
                .addCredentialOption(explicitOption)
                .build()
            credentialManager.getCredential(activityContext, explicitReq)
        }

        val credential = result.credential
        if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            val parsed = GoogleIdTokenCredential.createFrom(credential.data)
            return parsed.idToken
        }
        return null
    }

    private suspend fun exchangeFirebaseTokenWithBackend(
        firebaseIdToken: String,
        referralCode: String? = null
    ): AuthResult {
        val resp = runCatching {
            api.signInWithGoogle(GoogleAuthRequest(firebaseIdToken = firebaseIdToken, referralCode = referralCode))
        }.getOrElse {
            return AuthResult.Error(it.message ?: "Network error connecting to BOOYAH ARENA backend.")
        }

        if (!resp.isSuccessful || resp.body() == null) {
            val errMsg = parseErrorMessage(resp.errorBody()?.string(), "Google sign-in rejected by server.")
            if (resp.code() == 403 || resp.code() == 401) {
                clearSession()
            }
            return AuthResult.Error(errMsg)
        }

        val body: GoogleAuthResponse = resp.body()!!
        saveToken(body.token)
        return AuthResult.Authenticated(
            user = body.user,
            wallet = body.walletAccount,
            needsProfileCompletion = body.needsProfileCompletion,
            isNewAccount = body.isNewAccount
        )
    }

    suspend fun completeProfile(ign: String, ffUid: String, referralCode: String? = null): Result<AuthProfileResponse> {
        val resp = runCatching {
            api.completeProfile(CompleteProfileRequest(ign = ign.trim(), ffUid = ffUid.trim(), referralCode = referralCode?.trim()?.ifBlank { null }))
        }.getOrElse { return Result.failure(it) }
        return if (resp.isSuccessful && resp.body() != null) {
            Result.success(resp.body()!!)
        } else {
            Result.failure(IllegalStateException(parseErrorMessage(resp.errorBody()?.string(), "Failed to complete profile.")))
        }
    }

    suspend fun updateProfile(req: UpdateProfileRequest): Result<AuthProfileResponse> {
        val resp = runCatching { api.updateProfile(req) }.getOrElse { return Result.failure(it) }
        return if (resp.isSuccessful && resp.body() != null) {
            Result.success(resp.body()!!)
        } else {
            Result.failure(IllegalStateException(parseErrorMessage(resp.errorBody()?.string(), "Failed to update profile.")))
        }
    }

    companion object {
        private const val KEY_BACKEND_TOKEN = "booyah_player_token"

        fun parseErrorMessage(rawBody: String?, fallback: String): String {
            if (rawBody.isNullOrBlank()) return fallback
            return runCatching {
                JSONObject(rawBody).optString("error").ifBlank { fallback }
            }.getOrDefault(fallback)
        }
    }
}
