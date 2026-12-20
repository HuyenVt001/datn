package com.example.snapget.navigation

import android.annotation.SuppressLint
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.example.snapget.core.designsystem.component.bottombar.AppFooterBar
import com.example.snapget.core.designsystem.motion.rememberReducedMotion
import com.example.snapget.core.designsystem.skin.SkinBackdrop
import com.example.snapget.core.designsystem.skin.SkinTheme
import com.example.snapget.core.fcm.CoopPushEvents
import com.example.snapget.core.fcm.MessagePushEvents
import com.example.snapget.core.fcm.SnapgetMessagingService
import com.example.snapget.core.model.auth.AuthState
import com.example.snapget.core.ui.MainViewModel
import com.example.snapget.feature.appearance.AppearanceScreen
import com.example.snapget.feature.auth.AuthViewModel
import com.example.snapget.feature.auth.LoginScreen
import com.example.snapget.feature.camera.CameraScreen
import com.example.snapget.feature.coop.CoopCaptureScreen
import com.example.snapget.feature.friends.FriendsSheetLauncher
import com.example.snapget.feature.friends.QrScanScreen
import com.example.snapget.feature.message.ChatScreen
import com.example.snapget.feature.message.GroupChatScreen
import com.example.snapget.feature.message.MessageScreen
import com.example.snapget.feature.post.EditMediaScreen
import com.example.snapget.feature.post.PostScreen
import com.example.snapget.feature.post.SubmitPhotoScreen
import com.example.snapget.feature.profile.UserProfile
import com.example.snapget.feature.quest.DailyQuestScreen
import com.example.snapget.feature.settings.LegalDocScreen
import com.example.snapget.feature.settings.SettingScreen
import com.example.snapget.feature.shop.ShopScreen
import com.example.snapget.feature.widget.HowToAddWidgetScreen
import com.example.snapget.feature.widget.WidgetSettingsScreen

sealed class Screen(val route: String) {
    object Login : Screen("login")
    object Message : Screen("message")
    object Chat : Screen("chat/{recipientId}")
    object GroupChat : Screen("group_chat/{groupId}?name={name}")
    object Post : Screen("post")
    object SubmitPhoto : Screen("submit_photo")
    object Profile : Screen("profile")
    object QrScan : Screen("qr_scan")
    object Setting : Screen("setting")
    object Camera : Screen("camera")
    object DailyQuest : Screen("daily_quest")
    object Shop : Screen("shop")
    object EditMedia : Screen("edit_media")
    object CoopCapture : Screen("coop_capture")
    object WidgetSettings : Screen("widget_settings")
    object HowToAddWidget : Screen("how_to_add_widget")

    /** Doi giao dien + hieu ung cham (thay muc "Theme" cu — SKIN_PLAN.md muc 4). */
    object Appearance : Screen("appearance")

    // Man van ban phap ly tinh: docType = "terms" | "privacy"
    object LegalDoc : Screen("legal/{docType}") {
        fun route(docType: String) = "legal/$docType"
    }
}

@SuppressLint("UnusedMaterial3ScaffoldPaddingParameter")
@RequiresApi(Build.VERSION_CODES.O)
@Composable
fun Navigation(
    mainViewModel: MainViewModel = hiltViewModel(),
    authViewModel: AuthViewModel = hiltViewModel(),
) {
    val navController = rememberNavController()
    val authState by authViewModel.authState.collectAsState()

    // Dang xuat (hoac mat phien) o bat ky man nao -> ve Login, xoa sach back stack.
    // NavHost KHONG tu doi startDestination sau khi da compose nen phai navigate tay.
    LaunchedEffect(authState) {
        if (authState is AuthState.Unauthenticated &&
            navController.currentDestination?.route != Screen.Login.route
        ) {
            navController.navigate(Screen.Login.route) { popUpTo(0) { inclusive = true } }
        }
    }

    // Mo app tu widget: observe PendingRouteStore (tap widget khi
    // app DANG chay cung dieu huong duoc, khong chi luc cold start / doi authState).
    // Chua dang nhap thi route nam cho, dang nhap xong se duoc consume.
    val pendingWidgetRoute by PendingRouteStore.pending.collectAsState()
    LaunchedEffect(authState, pendingWidgetRoute) {
        if (authState is AuthState.Authenticated && pendingWidgetRoute != null) {
            PendingRouteStore.consume()?.let { route ->
                if (route == "friends") {
                    // Bam thong bao ket ban -> ve Camera (man chinh) + mo sheet ban be
                    FriendsSheetLauncher.request()
                    navController.navigate(Screen.Camera.route) { launchSingleTop = true }
                    return@let
                }
                if (route == SnapgetMessagingService.ROUTE_COOP_INVITE) {
                    // Bam thong bao loi moi chup chung -> ve Camera (the Accept/Decline
                    // nam o do) + bao the tai lai ngay (Camera co the dang mo san)
                    navController.navigate(Screen.Camera.route) { launchSingleTop = true }
                    CoopPushEvents.emit(CoopPushEvents.TYPE_COOP_INVITE, null)
                    return@let
                }
                if (MessagePushEvents.isChatRoute(route)) {
                    // Bam thong bao tin nhan -> mo dung cuoc chat (1-1 / nhom)
                    navController.navigate(route) { launchSingleTop = true }
                    return@let
                }
                val target = if (route == "camera") Screen.Camera.route else Screen.Post.route
                navController.navigate(target)
            }
        }
    }

    val navBackStackEntry = navController.currentBackStackEntryAsState()
    val currentRoute = navBackStackEntry.value?.destination?.route
    val currentProfileUserId = navBackStackEntry.value?.arguments?.getString("userId")

    // Hien thi Footer 5 tab tren: Camera (Home), Post (Feed + Grid), Message (Chat), DailyQuest, Shop, va Profile ca nhan
    val showBottomBar = when (currentRoute) {
        Screen.Camera.route,
        Screen.Post.route,
        Screen.Message.route,
        Screen.DailyQuest.route,
        Screen.Shop.route,
        -> true
        "profile?userId={userId}" -> currentProfileUserId == null
        else -> false
    }

    // Determine start destination based on auth state
    // Da dang nhap -> vao THANG camera (BeReal-style); vuot len tren camera de xem feed
    val startDestination = when (authState) {
        is AuthState.Initial -> Screen.Login.route
        is AuthState.Authenticated -> Screen.Camera.route
        is AuthState.Unauthenticated -> Screen.Login.route
        is AuthState.Loading -> Screen.Login.route
        is AuthState.Error -> Screen.Login.route
        // Da gui mail dat lai mat khau -> quay ve man Login cho user dang nhap lai
        AuthState.PasswordResetSent -> Screen.Login.route
    }

    // Skin v2 "Atmosphere": nen chung ve 1 lan SAU moi man. Man nen trong suot thi
    // thay backdrop; man noi dung (camera, feed, sua anh…) giu nen dac va tu che no.
    // Hat bay chi chay khi backdrop dang lo ra + nguoi dung bat + khong reduced motion.
    val ambientEnabled by mainViewModel.ambientEffectsEnabled.collectAsState()
    val reducedMotion = rememberReducedMotion()
    val backdropCovered = currentRoute == null ||
        currentRoute.substringBefore('?') in routesCoveringBackdrop

    Box(Modifier.fillMaxSize()) {
        SkinBackdrop(animateParticles = ambientEnabled && !reducedMotion && !backdropCovered)

        Scaffold(
            modifier = Modifier.fillMaxSize(),
            containerColor = Color.Transparent,
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            bottomBar = {
                if (showBottomBar) {
                    AppFooterBar(
                        currentRoute = currentRoute,
                        onTabSelected = { targetRoute ->
                            if (targetRoute == Screen.Camera.route) {
                                if (!navController.popBackStack(Screen.Camera.route, inclusive = false)) {
                                    navController.navigate(Screen.Camera.route) {
                                        launchSingleTop = true
                                    }
                                }
                            } else {
                                navController.navigate(targetRoute) {
                                    popUpTo(Screen.Camera.route) {
                                        saveState = true
                                    }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            }
                        },
                    )
                }
            },
        ) { innerPadding ->
            // Chuyen man (P5 Playful v2): mac dinh Navigation 2.7 fade 700ms -> cham, "lo
            // mo". Doi sang fade + phong nhe 0.97 -> 1 (220ms) cho man vao, fade nhanh
            // 150ms cho man ra (exit nhanh hon enter — DESIGN.md 0.2). Reduced motion: tat.
            NavHost(
                navController = navController,
                startDestination = startDestination,
                modifier = Modifier
                    .padding(innerPadding)
                    .consumeWindowInsets(innerPadding),
                enterTransition = {
                    if (reducedMotion) {
                        EnterTransition.None
                    } else {
                        fadeIn(tween(220)) + scaleIn(tween(220), initialScale = 0.97f)
                    }
                },
                exitTransition = {
                    if (reducedMotion) ExitTransition.None else fadeOut(tween(150))
                },
                popEnterTransition = {
                    if (reducedMotion) EnterTransition.None else fadeIn(tween(220))
                },
                popExitTransition = {
                    if (reducedMotion) {
                        ExitTransition.None
                    } else {
                        fadeOut(tween(150)) + scaleOut(tween(150), targetScale = 0.97f)
                    }
                },
            ) {
                composable(Screen.Login.route) {
                    LoginScreen(
                        onLoginSuccess = {
                            navController.navigate(Screen.Camera.route) {
                                popUpTo(Screen.Login.route) { inclusive = true }
                            }
                        },
                        // PHAI dung chung AuthViewModel scope Navigation:
                        // de mac dinh hiltViewModel() thi LoginScreen tao instance RIENG
                        // (scope theo back stack entry "login") -> dang nhap trong phien chi
                        // doi state instance rieng do, instance chung van Unauthenticated.
                        // Lan Sign Out sau, logout() set Unauthenticated vao gia tri Y HET
                        // (StateFlow khong emit) -> LaunchedEffect khong chay, KHONG ve man
                        // Login du Firebase da signOut -> moi API deu 401 "Thieu token".
                        viewModel = authViewModel,
                        // Link Terms/Privacy cuoi man Login — LegalDoc khong can dang nhap
                        onOpenLegal = { docType -> navController.navigate(Screen.LegalDoc.route(docType)) },
                    )
                }

                composable(Screen.Message.route) {
                    MessageScreen(navController)
                }

                composable(
                    route = Screen.Chat.route,
                    arguments = listOf(
                        navArgument("recipientId") { type = NavType.StringType },
                    ),
                ) { backStackEntry ->
                    val recipientId = backStackEntry.arguments?.getString("recipientId") ?: ""
                    ChatScreen(
                        navController = navController,
                        recipientId = recipientId,
                    )
                }

                composable(
                    route = Screen.GroupChat.route,
                    arguments = listOf(
                        navArgument("groupId") { type = NavType.StringType },
                        navArgument("name") {
                            type = NavType.StringType
                            defaultValue = "Group chat"
                        },
                    ),
                ) { backStackEntry ->
                    GroupChatScreen(
                        navController = navController,
                        groupId = backStackEntry.arguments?.getString("groupId") ?: "",
                        groupName = backStackEntry.arguments?.getString("name") ?: "Group chat",
                    )
                }

                composable(Screen.Post.route) {
                    PostScreen(navController)
                }

                composable(
                    route = "profile?userId={userId}",
                    arguments = listOf(navArgument("userId") { nullable = true }),
                ) { backStackEntry ->
                    val userId = backStackEntry.arguments?.getString("userId")
                    UserProfile(navController = navController, userId = userId)
                }

                composable(Screen.QrScan.route) {
                    Box(Modifier.fillMaxSize().background(SkinTheme.colors.background)) {
                        QrScanScreen(navController = navController)
                    }
                }

                composable(Screen.Setting.route) {
                    // PHAI truyen authViewModel scope Navigation de logout doi dung
                    // authState ma LaunchedEffect o tren dang quan sat
                    SettingScreen(navController = navController, authViewModel = authViewModel)
                }

                composable(Screen.Camera.route) {
                    CameraScreen(navController = navController)
                }

                composable(
                    route = Screen.EditMedia.route + "?mediaPath={mediaPath}&isVideo={isVideo}",
                    arguments = listOf(
                        navArgument("mediaPath") { type = NavType.StringType },
                        navArgument("isVideo") {
                            type = NavType.BoolType
                            defaultValue = false
                        },
                    ),
                ) { backStackEntry ->
                    EditMediaScreen(
                        navController = navController,
                        mediaPath = backStackEntry.arguments?.getString("mediaPath") ?: "",
                        isVideo = backStackEntry.arguments?.getBoolean("isVideo") ?: false,
                    )
                }

                composable(
                    route = Screen.SubmitPhoto.route +
                        "?photoPath={photoPath}&isVideo={isVideo}&frameId={frameId}&frameUrl={frameUrl}",
                    arguments = listOf(
                        navArgument("photoPath") {
                            type = NavType.StringType
                            nullable = true
                            defaultValue = null
                        },
                        navArgument("isVideo") {
                            type = NavType.BoolType
                            defaultValue = false
                        },
                        navArgument("frameId") {
                            type = NavType.StringType
                            nullable = true
                            defaultValue = null
                        },
                        navArgument("frameUrl") {
                            type = NavType.StringType
                            nullable = true
                            defaultValue = null
                        },
                    ),
                ) { backStackEntry ->
                    SubmitPhotoScreen(
                        navController = navController,
                        photoPath = backStackEntry.arguments?.getString("photoPath"),
                        isVideo = backStackEntry.arguments?.getBoolean("isVideo") ?: false,
                        frameId = backStackEntry.arguments?.getString("frameId"),
                        frameUrl = backStackEntry.arguments?.getString("frameUrl"),
                    )
                }

                composable(Screen.DailyQuest.route) {
                    DailyQuestScreen(
                        onOpenCamera = {
                            if (!navController.popBackStack(Screen.Camera.route, inclusive = false)) {
                                navController.navigate(Screen.Camera.route) { launchSingleTop = true }
                            }
                        },
                    )
                }

                composable(Screen.Shop.route) {
                    ShopScreen()
                }

                composable(
                    route = Screen.LegalDoc.route,
                    arguments = listOf(navArgument("docType") { type = NavType.StringType }),
                ) { backStackEntry ->
                    LegalDocScreen(
                        navController = navController,
                        docType = backStackEntry.arguments?.getString("docType") ?: "terms",
                    )
                }

                composable(Screen.WidgetSettings.route) {
                    WidgetSettingsScreen(navController = navController)
                }

                composable(Screen.HowToAddWidget.route) {
                    HowToAddWidgetScreen(navController = navController)
                }

                composable(Screen.Appearance.route) {
                    AppearanceScreen(navController = navController)
                }

                composable(
                    route = Screen.CoopCapture.route + "?inviteId={inviteId}&name={name}",
                    arguments = listOf(
                        navArgument("inviteId") { type = NavType.StringType },
                        navArgument("name") {
                            type = NavType.StringType
                            defaultValue = "friend"
                        },
                    ),
                ) { backStackEntry ->
                    CoopCaptureScreen(
                        navController = navController,
                        inviteId = backStackEntry.arguments?.getString("inviteId") ?: "",
                        partnerName = backStackEntry.arguments?.getString("name") ?: "friend",
                    )
                }
            }
        }
    }
}

/**
 * Route KHONG chay hat bay (so sanh phan truoc '?'):
 * nen DAC che kin backdrop (Login, QR, sua/dang anh, coop) -> ve hat la phi.
 * Camera + Feed: lo backdrop VA chay hat bay; tat duoc qua
 * Settings › Ambient effects hoac reduced motion.
 */
private val routesCoveringBackdrop = setOf(
    Screen.Login.route,
    Screen.QrScan.route,
    Screen.EditMedia.route,
    Screen.SubmitPhoto.route,
    Screen.CoopCapture.route,
)
