package com.example.snapget

import android.Manifest
import android.app.ComponentCaller
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.annotation.RequiresApi
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.hilt.navigation.compose.hiltViewModel
import com.example.snapget.core.common.LoadStatus
import com.example.snapget.core.config.statusBarConfig
import com.example.snapget.core.designsystem.component.feedback.AppMessenger
import com.example.snapget.core.designsystem.component.feedback.AppSnackbarHost
import com.example.snapget.core.designsystem.component.feedback.LocalAppMessenger
import com.example.snapget.core.designsystem.component.sheet.AccountSuspendedDialog
import com.example.snapget.core.designsystem.component.sheet.InviteConfirmDialog
import com.example.snapget.core.designsystem.effect.LocalTouchEffectController
import com.example.snapget.core.designsystem.effect.TouchEffectController
import com.example.snapget.core.designsystem.effect.TouchEffectOverlay
import com.example.snapget.core.designsystem.theme.AppTheme
import com.example.snapget.core.fcm.AccountDisabledEvents
import com.example.snapget.core.fcm.CoopPushEvents
import com.example.snapget.core.fcm.FriendPushEvents
import com.example.snapget.core.fcm.MessagePushEvents
import com.example.snapget.core.fcm.SnapgetMessagingService
import com.example.snapget.core.model.auth.AuthState
import com.example.snapget.core.ui.MainViewModel
import com.example.snapget.core.util.edgeToEdgeWithStyle
import com.example.snapget.feature.auth.AuthViewModel
import com.example.snapget.feature.friends.FriendsViewModel
import com.example.snapget.feature.friends.data.FriendsRepository
import com.example.snapget.feature.friends.data.PendingInviteStore
import com.example.snapget.feature.widget.SnapgetWidget
import com.example.snapget.navigation.Navigation
import com.example.snapget.navigation.PendingRouteStore
import com.google.firebase.auth.FirebaseAuth
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    private val requestNotificationPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            Log.d("MainActivity", "POST_NOTIFICATIONS granted: $granted")
        }

    /**
     * VM ket ban scope theo Activity — CUNG instance voi hiltViewModel() o goc
     * SnapgetApp, de deep link (xu ly o day) mo duoc dialog xac nhan trong Compose.
     */
    private val friendsViewModel: FriendsViewModel by viewModels()

    @Inject
    lateinit var firebaseAuth: FirebaseAuth

    @RequiresApi(Build.VERSION_CODES.O)
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()

        super.onCreate(savedInstanceState)

        // App mo bang deep link khi CHUA chay (cold start) -> intent nam o onCreate
        handleInviteDeepLink(intent)
        handleWidgetRoute(intent)

        // Android 13+ needs runtime permission to show FCM notifications
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            requestNotificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        statusBarConfig(window)

        edgeToEdgeWithStyle()

        setContent { SnapgetApp() }
    }

    override fun onNewIntent(intent: Intent, caller: ComponentCaller) {
        super.onNewIntent(intent)

        // App dang chay, bam link moi ket ban -> singleTask nen intent vao day.
        // (Nhanh deep link `auth/success|failure` cu da XOA — manifest khong dang ky
        // intent-filter nao cho host `auth`; quen mat khau di qua email cua Firebase.)
        handleInviteDeepLink(intent)
        handleWidgetRoute(intent)
    }

    /** Tap widget -> luu route cho Navigation dieu huong sau khi da Authenticated. */
    private fun handleWidgetRoute(intent: Intent?) {
        intent?.getStringExtra(SnapgetWidget.EXTRA_WIDGET_ROUTE)?.let { route ->
            PendingRouteStore.set(route)
            return
        }
        // Push co field `notification` khi app o NEN: Android tu hien thong bao, bam vao
        // mo launcher activity kem data FCM thanh extras (onMessageReceived KHONG chay)
        // -> doc `type` de van mo sheet ban be dung nhu khi app dang mo
        val pushType = intent?.getStringExtra("type")
        if (FriendPushEvents.isFriendType(pushType)) {
            PendingRouteStore.set(SnapgetMessagingService.ROUTE_FRIENDS)
        }
        // Bam thong bao loi moi chup chung (app o nen) -> ve Camera, the loi moi hien o do
        if (pushType == CoopPushEvents.TYPE_COOP_INVITE) {
            PendingRouteStore.set(SnapgetMessagingService.ROUTE_COOP_INVITE)
        }
        // Bam thong bao tin nhan (app o nen) -> mo dung cuoc chat
        if (pushType == MessagePushEvents.TYPE_CHAT_MESSAGE) {
            MessagePushEvents.routeFor(intent.getStringExtra("senderId"), intent.getStringExtra("groupId"))
                ?.let { PendingRouteStore.set(it) }
        }
    }

    /**
     * Deep link moi ket ban: https://snapget-d8693.web.app/invite/{code} (App Links)
     * hoac snapget://invite/{code} (scheme du phong tu landing page hosting).
     * Da dang nhap -> mo dialog XAC NHAN (ten + avatar nguoi moi) qua FriendsViewModel;
     * chua dang nhap -> luu ma (PendingInviteStore), login xong tu mo dialog.
     */
    private fun handleInviteDeepLink(intent: Intent?) {
        val data = intent?.data ?: return
        val isInviteLink = (data.scheme == "snapget" && data.host == "invite") ||
            (data.host == "snapget-d8693.web.app" && data.path?.startsWith("/invite/") == true)
        if (!isInviteLink) return
        val code = FriendsRepository.parseInviteCode(data.toString())
        if (code.isEmpty()) return

        if (firebaseAuth.currentUser == null) {
            PendingInviteStore.save(this, code)
            Toast.makeText(this, "Invite saved — log in to connect!", Toast.LENGTH_LONG).show()
            return
        }
        friendsViewModel.startInviteConfirm(code)
    }
}

@RequiresApi(Build.VERSION_CODES.O)
@Composable
fun SnapgetApp(
    mainViewModel: MainViewModel = hiltViewModel(),
    authViewModel: AuthViewModel = hiltViewModel(),
    // Cung instance voi MainActivity.friendsViewModel (deu scope theo Activity)
    friendsViewModel: FriendsViewModel = hiltViewModel(),
) {
    val authState by authViewModel.authState.collectAsState()
    val currentUser by mainViewModel.currentUser.collectAsState()
    val skin by mainViewModel.skin.collectAsState()
    val touchEffect by mainViewModel.touchEffect.collectAsState()
    val inviteConfirm by friendsViewModel.inviteConfirm.collectAsState()
    val inviteConnectStatus by friendsViewModel.connectStatus.collectAsState()
    val accountDisabled by AccountDisabledEvents.disabled.collectAsState()
    val context = LocalContext.current

    LaunchedEffect(authState) {
        when (authState) {
            is AuthState.Authenticated -> {
                Log.d("UserDebug", "Auth State: Authenticated")
                mainViewModel.fetchCurrentUser()
                // Bam link moi luc CHUA dang nhap -> ma da duoc luu; gio login xong
                // thi tu mo dialog xac nhan, khong bat bam lai link
                PendingInviteStore.consume(context)?.let { code ->
                    friendsViewModel.startInviteConfirm(code)
                }
            }

            else -> Log.d("UserDebug", "Auth State: ${authState::class.simpleName}")
        }
    }

    // Co "bi khoa" bat luc CHUA dang nhap (push/401 tre den sau khi da dang xuat) -> bo qua
    LaunchedEffect(accountDisabled, authState) {
        if (accountDisabled && authState is AuthState.Unauthenticated) AccountDisabledEvents.reset()
    }

    // Bao ket qua gui loi moi tu deep link (dialog xac nhan cap Activity — man QR co observer rieng)
    LaunchedEffect(inviteConnectStatus) {
        when (val status = inviteConnectStatus) {
            is LoadStatus.Success -> {
                // "Da gui loi moi — cho X xac nhan" (PENDING) / "Ket ban thanh cong" (mutual)
                Toast.makeText(context, friendsViewModel.lastConnectMessage, Toast.LENGTH_LONG).show()
                friendsViewModel.resetConnectStatus()
            }

            is LoadStatus.Error -> {
                Toast.makeText(context, status.error, Toast.LENGTH_LONG).show()
                friendsViewModel.resetConnectStatus()
            }

            else -> Unit
        }
    }

    LaunchedEffect(currentUser) {
        currentUser?.let { user ->
            Log.d("UserDebug", "User Details: data=$user")
        }
    }

    // Cung cap TUONG MINH thay vi dua vao gia tri mac dinh cua CompositionLocal:
    // man camera set co `suppressed` trong luc quay GIF va overlay doc co do —
    // hai ben BAT BUOC phai thay cung mot doi tuong.
    val touchEffectController = remember { TouchEffectController() }

    // Snackbar dung chung toan app (P5 — thay Toast): man nao cung goi rememberMessenger()
    val snackbarHostState = remember { SnackbarHostState() }
    val messengerScope = rememberCoroutineScope()
    val appMessenger = remember { AppMessenger(snackbarHostState, messengerScope) }

    AppTheme(skin = skin) {
        CompositionLocalProvider(
            LocalTouchEffectController provides touchEffectController,
            LocalAppMessenger provides appMessenger,
        ) {
            // Overlay hieu ung cham BOC NGOAI Navigation -> viet 1 lan, moi man deu co.
            // Chi "nghe lom" su kien cham (khong consume) nen nut/pager/giu-quay-GIF
            // ben duoi van chay y nhu cu — xem ghi chu trong TouchEffectOverlay.
            TouchEffectOverlay(effect = touchEffect, modifier = Modifier.fillMaxSize()) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    Navigation(mainViewModel, authViewModel)
                }
            }

            // Host Snackbar: day man, NOI TREN footer 64dp (+ thanh dieu huong he thong)
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
                AppSnackbarHost(
                    hostState = snackbarHostState,
                    modifier = Modifier
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(bottom = 76.dp),
                )
            }

            // Dialog xac nhan ket ban tu deep link — de len tren moi man hinh
            inviteConfirm?.let { confirm ->
                InviteConfirmDialog(
                    info = confirm.info,
                    error = confirm.error,
                    onConfirm = { friendsViewModel.confirmInvite() },
                    onDismiss = { friendsViewModel.dismissInviteConfirm() },
                )
            }

            // Admin khoa tai khoan: popup chan moi thao tac ~5s roi dang xuat ve man dang nhap.
            // Dat CUOI de de len moi dialog khac.
            if (accountDisabled && authState is AuthState.Authenticated) {
                AccountSuspendedDialog(onFinished = { authViewModel.finishAccountDisabled() })
            }
        }
    }
}
