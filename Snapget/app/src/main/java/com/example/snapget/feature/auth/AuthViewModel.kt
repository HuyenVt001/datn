package com.example.snapget.feature.auth

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.snapget.core.data.SessionCleaner
import com.example.snapget.core.fcm.AccountDisabledEvents
import com.example.snapget.core.model.auth.AuthState
import com.example.snapget.feature.auth.data.AuthRepository
import com.example.snapget.feature.widget.WidgetRefresher
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * ViewModel for managing authentication state and operations
 */
@HiltViewModel
class AuthViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    @ApplicationContext private val context: Context,
    private val widgetRefresher: WidgetRefresher,
    private val sessionCleaner: SessionCleaner,
) : ViewModel() {

    private val _authState = MutableStateFlow<AuthState>(AuthState.Loading)
    val authState: StateFlow<AuthState> = _authState.asStateFlow()

    private val _isLoading = MutableStateFlow(false)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()

    init {
        checkAuthStatus()
        observeForcedSignOut()
    }

    /**
     * Phien bi thu hoi tu ben ngoai (admin khoa tai khoan, doi mat khau o may khac,
     * hoac [com.example.snapget.core.network.interceptor.TokenAuthenticator] dang xuat
     * sau khi gap 401 lien tiep) -> day user ve man dang nhap + don du lieu cuc bo.
     *
     * Chi phan ung khi dang o trang thai Authenticated: luc chua dang nhap,
     * AuthStateListener cung ban su kien ngay khi dang ky, khong duoc coi la
     * "bi dang xuat".
     */
    private fun observeForcedSignOut() {
        viewModelScope.launch {
            authRepository.signedOutEvents().collect {
                // Dang hien popup "tai khoan bi khoa": SDK Firebase co the tu signOut khi
                // refresh bao USER_DISABLED — de popup chay het ~5s, finishAccountDisabled() lo tiep
                if (AccountDisabledEvents.disabled.value) return@collect
                if (_authState.value is AuthState.Authenticated) {
                    clearLocalSessionData()
                    _authState.value = AuthState.Unauthenticated
                }
            }
        }
    }

    /**
     * Popup "tai khoan bi khoa" da hien du ~5s -> dang xuat CUC BO (khong goi API go FCM
     * token: server da tu go + dang tra 401) va ve man dang nhap.
     */
    fun finishAccountDisabled() {
        viewModelScope.launch {
            authRepository.signOutLocal()
            _authState.value = AuthState.Unauthenticated
            clearLocalSessionData()
            AccountDisabledEvents.reset()
        }
    }

    /** Xoa cache anh/user/ma moi + dua widget ve trang thai chua dang nhap. */
    private suspend fun clearLocalSessionData() {
        sessionCleaner.clear()
        widgetRefresher.markSignedOut()
    }

    /**
     * Check current authentication status
     */
    private fun checkAuthStatus() {
        viewModelScope.launch {
            try {
                _authState.value = AuthState.Loading
                val user = authRepository.getCurrentUser()
                _authState.value = if (user != null) {
                    // Dang ky lai FCM token moi lan mo app: lan dang ky
                    // luc login co the fail ma phien van giu -> khong nhan push mai mai
                    launch { authRepository.ensureFcmTokenRegistered() }
                    AuthState.Authenticated(user)
                } else {
                    AuthState.Unauthenticated
                }
            } catch (e: Exception) {
                _authState.value = AuthState.Unauthenticated
            }
        }
    }

    /**
     * Initiate Google Sign-In (Credential Manager + Firebase Auth)
     */
    fun loginWithGoogle(activity: androidx.activity.ComponentActivity) {
        viewModelScope.launch {
            try {
                _isLoading.value = true
                _authState.value = AuthState.Loading
                val user = authRepository.signInWithGoogle(activity)
                _authState.value = if (user != null) {
                    AuthState.Authenticated(user)
                } else {
                    AuthState.Error(genericMessage(AuthAction.GOOGLE))
                }
            } catch (e: Exception) {
                // Cau than thien thay cho e.message tho cua Firebase/Credential Manager
                _authState.value = AuthState.Error(authErrorMessage(e, AuthAction.GOOGLE))
            } finally {
                _isLoading.value = false
            }
        }
    }

    /**
     * Logout current user
     */
    fun logout() {
        viewModelScope.launch {
            try {
                _isLoading.value = true
                val success = authRepository.logout()
                if (success) {
                    _authState.value = AuthState.Unauthenticated
                    // Xoa cache anh (512MB anh rieng tu), cache user, ma moi dang cho
                    // + dua widget ve trang thai "Sign in"
                    clearLocalSessionData()
                } else {
                    _authState.value = AuthState.Error("Failed to logout")
                }
            } catch (e: Exception) {
                _authState.value = AuthState.Error("Logout failed: ${e.message}")
            } finally {
                _isLoading.value = false
            }
        }
    }

    /**
     * Logout from all devices
     */
    fun logoutFromAllDevices() {
        viewModelScope.launch {
            try {
                _isLoading.value = true
                val success = authRepository.logoutFromAllDevices()
                if (success) {
                    _authState.value = AuthState.Unauthenticated
                    // Don du lieu cuc bo GIONG logout(): truoc day thieu buoc nay ->
                    // cache anh rieng tu / cache user / widget con nguyen sau khi dang xuat
                    clearLocalSessionData()
                } else {
                    _authState.value = AuthState.Error("Failed to logout from all devices")
                }
            } catch (e: Exception) {
                _authState.value = AuthState.Error("Logout failed: ${e.message}")
            } finally {
                _isLoading.value = false
            }
        }
    }

    /**
     * Refresh authentication state
     */
    fun refreshAuth() {
        checkAuthStatus()
    }

    /**
     * Clear error state
     */
    fun clearError() {
        if (_authState.value is AuthState.Error) {
            _authState.value = AuthState.Unauthenticated
        }
    }

    /**
     * Register a new user with email and password
     */
    fun register(email: String, password: String, name: String) {
        viewModelScope.launch {
            try {
                _isLoading.value = true
                _authState.value = AuthState.Loading
                val user = authRepository.register(email, password, name)
                if (user != null) {
                    _authState.value = AuthState.Authenticated(user)
                } else {
                    _authState.value = AuthState.Error(genericMessage(AuthAction.REGISTER))
                }
            } catch (e: Exception) {
                _authState.value = AuthState.Error(authErrorMessage(e, AuthAction.REGISTER))
            } finally {
                _isLoading.value = false
            }
        }
    }

    /**
     * Login with email and password
     */
    fun login(email: String, password: String) {
        viewModelScope.launch {
            try {
                _isLoading.value = true
                _authState.value = AuthState.Loading
                val user = authRepository.login(email, password)
                if (user != null) {
                    _authState.value = AuthState.Authenticated(user)
                } else {
                    _authState.value = AuthState.Error(genericMessage(AuthAction.LOGIN))
                }
            } catch (e: Exception) {
                // Truoc: "Login failed: The supplied auth credential is incorrect,
                // malformed or has expired." -> gio: "Incorrect email or password."
                _authState.value = AuthState.Error(authErrorMessage(e, AuthAction.LOGIN))
            } finally {
                _isLoading.value = false
            }
        }
    }

    /**
     * Request password reset
     */
    fun resetPassword(email: String) {
        viewModelScope.launch {
            try {
                _isLoading.value = true
                authRepository.resetPassword(email)
                _authState.value = AuthState.PasswordResetSent
            } catch (e: Exception) {
                // Repository gio nem exception -> bao dung nguyen nhan
                // (mat mang / qua nhieu lan / email sai...) thay vi 1 cau chung chung
                _authState.value = AuthState.Error(authErrorMessage(e, AuthAction.RESET_PASSWORD))
            } finally {
                _isLoading.value = false
            }
        }
    }
}
