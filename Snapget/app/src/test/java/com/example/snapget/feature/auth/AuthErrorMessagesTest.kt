package com.example.snapget.feature.auth

import androidx.credentials.exceptions.GetCredentialCancellationException
import com.example.snapget.core.common.AppException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

/** Map loi Firebase Auth -> cau than thien (fix 2026-11-30, thay e.message tho). */
class AuthErrorMessagesTest {

    @Test
    fun `wrong credentials on login show one generic message`() {
        listOf(
            "ERROR_INVALID_CREDENTIAL",
            "ERROR_INVALID_LOGIN_CREDENTIALS",
            "ERROR_WRONG_PASSWORD",
            "ERROR_USER_NOT_FOUND",
        ).forEach { code ->
            assertEquals(code, "Incorrect email or password.", messageForAuthCode(code, AuthAction.LOGIN))
        }
    }

    @Test
    fun `reset password does not reveal whether the email has an account`() {
        val msg = messageForAuthCode("ERROR_USER_NOT_FOUND", AuthAction.RESET_PASSWORD)
        assertEquals("We couldn't send a reset link to this email. Check the address and try again.", msg)
        assertFalse(msg.contains("no account", ignoreCase = true))
    }

    @Test
    fun `specific firebase codes`() {
        assertEquals("Invalid email address.", messageForAuthCode("ERROR_INVALID_EMAIL", AuthAction.LOGIN))
        assertEquals("This account has been disabled.", messageForAuthCode("ERROR_USER_DISABLED", AuthAction.LOGIN))
        assertEquals(
            "An account with this email already exists. Try signing in instead.",
            messageForAuthCode("ERROR_EMAIL_ALREADY_IN_USE", AuthAction.REGISTER),
        )
        assertEquals(
            "Password is too weak. Use at least 8 characters.",
            messageForAuthCode("ERROR_WEAK_PASSWORD", AuthAction.REGISTER),
        )
        assertEquals(MSG_TOO_MANY, messageForAuthCode("ERROR_TOO_MANY_REQUESTS", AuthAction.RESET_PASSWORD))
        assertEquals(MSG_NETWORK, messageForAuthCode("ERROR_NETWORK_REQUEST_FAILED", AuthAction.LOGIN))
    }

    @Test
    fun `unknown or missing code falls back to a generic message per action`() {
        assertEquals("Sign-in failed. Please try again.", messageForAuthCode("ERROR_SOMETHING_NEW", AuthAction.LOGIN))
        assertEquals("Registration failed. Please try again.", messageForAuthCode(null, AuthAction.REGISTER))
        assertEquals(
            "Couldn't send the reset email. Please try again.",
            messageForAuthCode(null, AuthAction.RESET_PASSWORD),
        )
        assertEquals("Google sign-in failed. Please try again.", messageForAuthCode(null, AuthAction.GOOGLE))
    }

    @Test
    fun `app-authored messages pass through unchanged`() {
        val e = AppException.UnexpectedException("No Google account on this device. Add one in Settings, then try again.")
        assertEquals(e.message, authErrorMessage(e, AuthAction.GOOGLE))
    }

    @Test
    fun `cancelled google sign-in`() {
        assertEquals(
            "Google sign-in was cancelled.",
            authErrorMessage(GetCredentialCancellationException("user cancelled"), AuthAction.GOOGLE),
        )
    }

    @Test
    fun `unexpected exceptions never leak their raw message`() {
        val raw = IllegalStateException("java.io.IOException: internal stack detail")
        assertEquals("Sign-in failed. Please try again.", authErrorMessage(raw, AuthAction.LOGIN))
    }
}
