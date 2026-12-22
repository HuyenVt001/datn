package com.example.snapget.core.fcm

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Co "tai khoan vua bi admin khoa" cho toan app.
 *
 * Truoc day admin khoa xong, app van chay binh thuong toi khi ID token het han (<= 1h).
 * Nay co 2 nguon bat co (nguon nao den truoc cung duoc, goi lai nhieu lan vo hai):
 *  1. Push FCM data-only `ACCOUNT_DISABLED` server gui ngay luc admin khoa
 *     ([SnapgetMessagingService]) — app dang mo nhan gan nhu tuc thi.
 *  2. API tra 401 `ACCOUNT_DISABLED...` / refresh token bao USER_DISABLED
 *     ([com.example.snapget.core.network.interceptor.TokenAuthenticator]) — du phong khi
 *     push tre/mat (vd app bi kill luc admin khoa, mo lai sau).
 *
 * Co bat -> SnapgetApp phu popup chan moi thao tac ~5s roi dang xuat ve man dang nhap
 * (AuthViewModel.finishAccountDisabled). Dung StateFlow (khong phai SharedFlow) de su kien
 * ban ra luc UI chua kip collect (app o nen) van con khi user quay lai.
 */
object AccountDisabledEvents {
    /** data.type server gui (UsersService.notifyAccountDisabled). */
    const val TYPE_ACCOUNT_DISABLED = "ACCOUNT_DISABLED"

    /** Tien to message 401 cua server (common/account-status.ts ACCOUNT_DISABLED_MESSAGE). */
    const val SERVER_MESSAGE_MARKER = "ACCOUNT_DISABLED"

    private val _disabled = MutableStateFlow(false)
    val disabled: StateFlow<Boolean> = _disabled.asStateFlow()

    /** Goi tu thread bat ky (FCM service, OkHttp). */
    fun trigger() {
        _disabled.value = true
    }

    /** Sau khi da dang xuat xong (hoac co bat nham luc chua dang nhap). */
    fun reset() {
        _disabled.value = false
    }
}
