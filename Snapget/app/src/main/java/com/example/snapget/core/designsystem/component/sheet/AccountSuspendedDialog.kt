package com.example.snapget.core.designsystem.component.sheet

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.example.snapget.core.designsystem.skin.SkinTheme
import com.example.snapget.core.designsystem.skin.skinPopupOrnament
import kotlinx.coroutines.delay

/** So giay popup "tai khoan bi khoa" hien truoc khi tu dang xuat. */
const val ACCOUNT_SUSPENDED_NOTICE_SECONDS = 5

/**
 * Popup "tai khoan vi pham chinh sach" khi admin khoa tai khoan (xem AccountDisabledEvents).
 *
 * - Dialog modal, KHONG tat duoc (back / cham ngoai deu bi bo qua) -> chan moi thao tac
 *   voi man hinh ben duoi.
 * - Dem nguoc [ACCOUNT_SUSPENDED_NOTICE_SECONDS] giay roi goi [onFinished] (dang xuat ->
 *   man dang nhap). Chi dem khi app dang hien (STARTED): bi khoa luc app o nen thi user
 *   quay lai van thay du thong bao, khong bi day ra ma khong hieu vi sao.
 */
@Composable
fun AccountSuspendedDialog(onFinished: () -> Unit) {
    var secondsLeft by remember { mutableIntStateOf(ACCOUNT_SUSPENDED_NOTICE_SECONDS) }
    val latestOnFinished by rememberUpdatedState(onFinished)
    val lifecycle = LocalLifecycleOwner.current.lifecycle

    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (secondsLeft > 0) {
                delay(1_000)
                secondsLeft--
            }
            latestOnFinished()
        }
    }

    Dialog(
        onDismissRequest = { /* khong cho tat — phai doi dang xuat */ },
        properties = DialogProperties(dismissOnBackPress = false, dismissOnClickOutside = false),
    ) {
        Surface(
            shape = SkinTheme.shapes.image,
            color = SkinTheme.colors.surface,
            modifier = Modifier.skinPopupOrnament(SkinTheme.colors.surface, SkinTheme.shapes.image),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(text = "⛔", style = MaterialTheme.typography.displaySmall)
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "Account suspended",
                    color = SkinTheme.colors.textPrimary,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "Your account has been suspended for violating our community policies. " +
                        "You can no longer use Snapget with this account.",
                    color = SkinTheme.colors.onSurfaceVariant,
                    style = MaterialTheme.typography.bodyMedium,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(20.dp))
                Text(
                    text = "Signing you out in ${secondsLeft}s…",
                    color = SkinTheme.colors.textPrimary,
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        }
    }
}
