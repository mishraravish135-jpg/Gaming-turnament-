package com.booyaharena.admin.data.repo

import android.content.Context
import android.content.SharedPreferences
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.booyaharena.admin.data.AdminConfig
import com.booyaharena.admin.data.model.AdminAccountDto
import com.booyaharena.admin.data.model.AdminLoginRequest
import com.booyaharena.admin.data.model.AdminLoginResponse
import com.booyaharena.admin.data.model.AdminReauthRequest
import com.booyaharena.admin.data.model.AdminSessionDto
import com.booyaharena.admin.data.remote.BooyahAdminApi
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.tasks.await
import org.json.JSONObject

sealed interface AdminAuthResult {
    data class Authenticated(
        val admin: AdminAccountDto,
        val session: AdminSessionDto
    ) : AdminAuthResult

    data object SignedOut : AdminAuthResult
    data class Error(val message: String) : AdminAuthResult
}

class AdminAuthRepository(
    context: Context,
    private val api: BooyahAdminApi
) {
    private val appContext = context.applicationContext
    private val prefs: SharedPreferences =
        appContext.getSharedPreferences(AdminConfig.PREFS_NAME, Context.MODE_PRIVATE)

    private val firebaseAuth: FirebaseAuth? = runCatching {
        if (FirebaseApp.getApps(appContext).isNotEmpty()) FirebaseAuth.getInstance() else null
    }.getOrNull()

    fun getStoredToken(): String? = prefs.getString(KEY_ADMIN_TOKEN, null)

    private fun saveToken(token: String) {
        prefs.edit().putString(KEY_ADMIN_TOKEN, token).apply()
    }

    fun clearSession() {
        prefs.edit().remove(KEY_ADMIN_TOKEN).apply()
        runCatching { firebaseAuth?.signOut() }
    }

    suspend fun restoreSession(): AdminAuthResult {
        val token = getStoredToken()
        if (token.isNullOrBlank()) return AdminAuthResult.SignedOut

        val resp = runCatching { api.getSession() }.getOrNull()
        if (resp != null && resp.isSuccessful && resp.body() != null) {
            val body = resp.body()!!
            return AdminAuthResult.Authenticated(body.admin, body.session)
        }
        clearSession()
        return AdminAuthResult.SignedOut
    }

    suspend fun signInWithEmailPassword(email: String, password: String): AdminAuthResult {
        val cleanEmail = email.trim()
        if (cleanEmail.isBlank() || password.isBlank()) {
            return AdminAuthResult.Error("Administrator Email and Password are required.")
        }
        val resp = runCatching {
            api.login(AdminLoginRequest(email = cleanEmail, password = password))
        }.getOrElse {
            return AdminAuthResult.Error(it.message ?: "Network error connecting to Admin server.")
        }
        return handleLoginResponse(resp)
    }

    suspend fun signInOwnerWithGoogle(activityContext: Context): AdminAuthResult {
        val auth = firebaseAuth
            ?: return AdminAuthResult.Error(
                "Firebase configuration missing. Place google-services.json in app/ after registering SHA-1 in Firebase Console."
            )

        val credentialManager = CredentialManager.create(activityContext)
        return try {
            val googleOption = GetSignInWithGoogleOption.Builder(AdminConfig.GOOGLE_WEB_CLIENT_ID).build()
            val request = GetCredentialRequest.Builder().addCredentialOption(googleOption).build()
            val result = credentialManager.getCredential(activityContext, request)
            val cred = result.credential
            if (cred !is CustomCredential || cred.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                return AdminAuthResult.Error("Google ID credential unavailable.")
            }
            val parsed = GoogleIdTokenCredential.createFrom(cred.data)
            val fbCred = GoogleAuthProvider.getCredential(parsed.idToken, null)
            val fbUser = auth.signInWithCredential(fbCred).await().user
                ?: return AdminAuthResult.Error("Firebase Owner sign-in failed.")

            val fbIdToken = fbUser.getIdToken(false).await()?.token
                ?: return AdminAuthResult.Error("Could not obtain Firebase ID verification token.")

            val resp = api.login(AdminLoginRequest(firebaseIdToken = fbIdToken))
            handleLoginResponse(resp)
        } catch (_: GetCredentialCancellationException) {
            AdminAuthResult.Error("Owner Google sign-in cancelled.")
        } catch (ex: Exception) {
            AdminAuthResult.Error(ex.message ?: "Owner Google authentication failed.")
        }
    }

    suspend fun reauthenticateWithPassword(password: String): Result<Unit> {
        val resp = runCatching { api.reauthenticate(AdminReauthRequest(password = password)) }
            .getOrElse { return Result.failure(it) }
        return if (resp.isSuccessful) {
            Result.success(Unit)
        } else {
            val (msg, _) = parseApiError(resp.errorBody()?.string(), "Reauthentication failed.")
            Result.failure(IllegalStateException(msg))
        }
    }

    suspend fun signOut() {
        runCatching { api.logout() }
        clearSession()
    }

    private fun handleLoginResponse(resp: retrofit2.Response<AdminLoginResponse>): AdminAuthResult {
        val body = resp.body()
        if (resp.isSuccessful && body != null) {
            saveToken(body.token)
            return AdminAuthResult.Authenticated(body.admin, body.session)
        }
        val (msg, _) = parseApiError(resp.errorBody()?.string(), "Admin authentication failed.")
        return AdminAuthResult.Error(msg)
    }

    companion object {
        private const val KEY_ADMIN_TOKEN = "booyah_admin_session_token"

        fun parseApiError(raw: String?, fallback: String): Pair<String, String?> {
            if (raw.isNullOrBlank()) return fallback to null
            return runCatching {
                val json = JSONObject(raw)
                val err = json.optString("error").ifBlank { fallback }
                val code = json.optString("code").ifBlank { null }
                err to code
            }.getOrDefault(fallback to null)
        }
    }
}
