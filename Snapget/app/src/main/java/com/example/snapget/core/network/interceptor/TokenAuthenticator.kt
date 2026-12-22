package com.example.snapget.core.network.interceptor

import android.os.Handler
import android.os.Looper
import android.util.Log
import com.example.snapget.BuildConfig
import com.example.snapget.core.fcm.AccountDisabledEvents
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import javax.inject.Inject
import javax.inject.Singleton
import okhttp3.Authenticator
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route

/**
 * Xu ly response 401 tu server (truoc day app KHONG he xu ly 401).
 *
 * Truoc: token het han giua chung / bi server thu hoi => moi request deu 401,
 * UI chi hien loi chung chung, user ket o man hinh trong ma khong biet phai
 * dang nhap lai. Tai khoan bi admin khoa cung khong bi day ra.
 *
 * Nay, khi gap 401 tu host server:
 *  1. Lan dau  -> ep lam moi ID token (`getIdToken(true)`) roi thu lai request.
 *  2. Van 401  -> ket luan phien khong con hieu luc -> `signOut()`.
 *
 * [AuthViewModel] lang nghe `FirebaseAuth.AuthStateListener` nen khi signOut
 * xay ra o day, UI tu dieu huong ve man hinh dang nhap.
 *
 * OkHttp goi `authenticate()` tren thread nen (background) nen `Tasks.await`
 * la an toan — giong cach [AuthInterceptor] dang lam.
 */
@Singleton
class TokenAuthenticator @Inject constructor(
    private val auth: FirebaseAuth,
) : Authenticator {

    private val serverHost: String? = BuildConfig.SERVER_BASE_URL.toHttpUrlOrNull()?.host

    override fun authenticate(route: Route?, response: Response): Request? {
        // Chi can thiep vao host server cua minh (giong bo loc cua AuthInterceptor).
        if (serverHost == null || response.request.url.host != serverHost) return null

        // Server bao tai khoan bi admin khoa -> KHONG refresh/thu lai, KHONG signOut ngay:
        // bat co de SnapgetApp hien popup vi pham chinh sach ~5s roi moi dang xuat.
        if (isAccountDisabledResponse(response)) {
            Log.w(TAG, "Account disabled by admin -> showing suspension notice")
            AccountDisabledEvents.trigger()
            return null
        }

        // Da thu lai 1 lan ma van 401 => token khong the cuu duoc nua.
        if (priorRetryCount(response) >= 1) {
            forceSignOut("still 401 after refreshing token")
            return null
        }

        val user = auth.currentUser ?: return null

        val freshToken = try {
            Tasks.await(user.getIdToken(true)).token
        } catch (e: Exception) {
            // Refresh bao USER_DISABLED -> cung la bi khoa: hien popup thay vi day ra ngay
            val cause = (e as? java.util.concurrent.ExecutionException)?.cause ?: e
            if ((cause as? FirebaseAuthInvalidUserException)?.errorCode == "ERROR_USER_DISABLED") {
                AccountDisabledEvents.trigger()
                return null
            }
            // Refresh that bai = tai khoan bi xoa, hoac refresh token bi revoke.
            forceSignOut("failed to refresh ID token: ${e.message}")
            return null
        }

        if (freshToken.isNullOrBlank()) {
            forceSignOut("refreshed ID token is empty")
            return null
        }

        // Token moi trung token cu => khong phai loi het han, ma server chu dong
        // tu choi token nay. Thu lai cung vo ich, dang xuat luon.
        val oldToken = response.request.header("Authorization")?.removePrefix("Bearer ")
        if (freshToken == oldToken) {
            forceSignOut("server tu choi token con han")
            return null
        }

        return response.request.newBuilder()
            .header("Authorization", "Bearer $freshToken")
            .build()
    }

    /** 401 cua server mang message `ACCOUNT_DISABLED: ...` (FirebaseAuthGuard). */
    private fun isAccountDisabledResponse(response: Response): Boolean = try {
        response.peekBody(4096).string().contains(AccountDisabledEvents.SERVER_MESSAGE_MARKER)
    } catch (e: Exception) {
        false
    }

    /** So lan request nay da duoc thu lai truoc do (theo chuoi priorResponse). */
    private fun priorRetryCount(response: Response): Int {
        var count = 0
        var prior = response.priorResponse
        while (prior != null) {
            count++
            prior = prior.priorResponse
        }
        return count
    }

    /**
     * signOut() phai chay tren main thread vi AuthStateListener duoc goi lai o do.
     * KHONG log token/email — chi log ly do.
     */
    private fun forceSignOut(reason: String) {
        Log.w(TAG, "Session expired ($reason) -> signing out")
        Handler(Looper.getMainLooper()).post { auth.signOut() }
    }

    private companion object {
        const val TAG = "TokenAuthenticator"
    }
}
