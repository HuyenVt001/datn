package com.example.snapget.feature.message

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.DragInteraction
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput

/*
 * (2026-12-01) Bo chon tin nhan (hang icon 😊|↩|↶ sau khi nhan giu) khi nguoi dung cham ra ngoai.
 * Truoc day chi cham lai CHINH bubble do moi an hang icon — cham vung trong / keo danh sach
 * thi hang icon van nam do.
 */

/**
 * Cham vao vung KHONG co phan tu nao xu ly (khoang trong giua cac tin, le man hinh) -> [onDismiss].
 *
 * Nghe o pass Final va bo qua neu co con da "an" su kien: cham bubble khac (bubble tu xu ly
 * onSelect), bam nut tren hang icon (giu hang icon den khi nut chay xong), keo de cuon
 * (LazyColumn an su kien) -> deu KHONG goi [onDismiss] o day.
 */
internal fun Modifier.dismissOnOutsideTap(enabled: Boolean, onDismiss: () -> Unit): Modifier = if (!enabled) {
    this
} else {
    pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false)
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Final)
                if (event.changes.any { it.isConsumed }) return@awaitEachGesture
                if (event.changes.all { !it.pressed }) {
                    onDismiss()
                    return@awaitEachGesture
                }
            }
        }
    }
}

/**
 * Nguoi dung bat dau KEO danh sach tin -> [onDismiss]. Chi tinh thao tac keo cua nguoi dung
 * (DragInteraction), khong tinh cuon tu dong khi co tin moi.
 */
@Composable
internal fun DismissSelectionOnDrag(listState: LazyListState, onDismiss: () -> Unit) {
    val currentOnDismiss by rememberUpdatedState(onDismiss)
    LaunchedEffect(listState) {
        listState.interactionSource.interactions.collect { interaction ->
            if (interaction is DragInteraction.Start) currentOnDismiss()
        }
    }
}
