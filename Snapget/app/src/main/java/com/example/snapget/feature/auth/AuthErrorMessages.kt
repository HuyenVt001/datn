package com.example.snapget.feature.auth

import androidx.credentials.exceptions.GetCredentialCancellationException
import com.example.snapget.core.common.AppException
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
import com.google.firebase.auth.FirebaseAuthException

/** Thao tac xac thuc dang thuc hien — cung 1 ma loi co the can cau khac nhau tuy thao tac. */
internal enum class AuthAction { LOGIN, REGISTER, RESET_PASSWORD, GOOGLE }

internal const val MSG_NETWORK = "No internet connection. Check your network and try again."
internal const val MSG_TOO_MANY = "Too many attempts. Please wait a moment and try again."

/**
 * Doi exception cua Firebase Auth / Credential Manager thanh cau than thien.
 *
 * Truoc day UI hien NGUYEN VAN `e.message` cua Firebase, vd sai mat khau ra
 * "Login failed: The supplied auth credential is incorrect, malformed or has expired." —
 * kho hieu va lo chi tiet ky thuat. Thong diep goc van duoc AuthRepository log (Logcat).
 */
internal fun authErrorMessage(e: Throwable, action: AuthAction): String = when (e) {
    // Thong diep do app tu soan (vd "No Google account on this device...") — da than thien
    is AppException -> e.message?.takeIf { it.isNotBlank() } ?: genericMessage(action)
    is GetCredentialCancellationException -> "Google sign-in was cancelled."
    is FirebaseNetworkException -> MSG_NETWORK
    is FirebaseTooManyRequestsException -> MSG_TOO_MANY
    is FirebaseAuthException -> messageForAuthCode(e.errorCode, action)
    else -> genericMessage(action)
}

/**
 * Ma loi Firebase Auth (`FirebaseAuthException.errorCode`) -> cau hien cho user.
 * Tach rieng (chi nhan String) de unit test duoc ma khong can dung exception cua Firebase.
 */
internal fun messageForAuthCode(code: String?, action: AuthAction): String = when (code) {
    // Firebase moi gop sai email/sai mat khau thanh INVALID_CREDENTIAL (chong do email ton tai)
    "ERROR_INVALID_CREDENTIAL",
    "ERROR_INVALID_LOGIN_CREDENTIALS",
    "ERROR_WRONG_PASSWORD",
    "ERROR_USER_NOT_FOUND",
    -> if (action == AuthAction.RESET_PASSWORD) {
        // Khong xac nhan "email nay co/khong co tai khoan" (chong do tai khoan)
        "We couldn't send a reset link to this email. Check the address and try again."
    } else {
        "Incorrect email or password."
    }
    "ERROR_INVALID_EMAIL" -> "Invalid email address."
    "ERROR_USER_DISABLED" -> "This account has been suspended for violating our policies."
    "ERROR_EMAIL_ALREADY_IN_USE" -> "An account with this email already exists. Try signing in instead."
    "ERROR_WEAK_PASSWORD" -> "Password is too weak. Use at least 8 characters."
    "ERROR_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL" ->
        "This email is already registered with a different sign-in method."
    "ERROR_TOO_MANY_REQUESTS" -> MSG_TOO_MANY
    "ERROR_NETWORK_REQUEST_FAILED" -> MSG_NETWORK
    "ERROR_OPERATION_NOT_ALLOWED" -> "This sign-in method is not enabled."
    else -> genericMessage(action)
}

internal fun genericMessage(action: AuthAction): String = when (action) {
    AuthAction.LOGIN -> "Sign-in failed. Please try again."
    AuthAction.REGISTER -> "Registration failed. Please try again."
    AuthAction.RESET_PASSWORD -> "Couldn't send the reset email. Please try again."
    AuthAction.GOOGLE -> "Google sign-in failed. Please try again."
}
