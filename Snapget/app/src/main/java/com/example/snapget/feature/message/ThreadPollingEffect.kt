package com.example.snapget.feature.message

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.example.snapget.core.fcm.MessagePushEvents
import com.example.snapget.feature.message.data.ChatTarget
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch

/**
 * Chu ky poll delta khi DA co push FCM kich hoat: tin moi thuong den ngay qua push, vong nay
 * chi bat thay doi KHONG co push (seen / reaction / thu hoi cua doi phuong) va push bi lo.
 * Truoc 2026-12-01 la 5s va tai lai ca trang moi lan.
 */
internal const val THREAD_POLL_INTERVAL_MS = 10_000L

/**
 * (2026-12-01) Vong cap nhat thread cua man chat dang mo — dung chung ChatScreen/GroupChatScreen:
 *
 * 1. **Chi chay khi man hinh o foreground** (`repeatOnLifecycle(STARTED)`): app xuong nen thi
 *    dung han (truoc day `while (true)` trong LaunchedEffect van poll khi app o nen); quay lai
 *    thi poll ngay lap tuc.
 * 2. **Push FCM tin nhan cua dung hoi thoai nay** -> [onPoll] ngay, khong doi het chu ky.
 * 3. Danh dau hoi thoai dang xem ([MessagePushEvents.setActive]) de khong hien thong bao he
 *    thong cho tin dang hien tren man hinh.
 *
 * [onPoll] goi `MessageViewModel.pollThread` — ham do bo qua khi lan tai dau chua xong.
 */
@Composable
internal fun ThreadPollingEffect(target: ChatTarget, onPoll: () -> Unit) {
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentOnPoll by rememberUpdatedState(onPoll)
    val key = when (target) {
        is ChatTarget.User -> MessagePushEvents.keyForUser(target.id)
        is ChatTarget.Group -> MessagePushEvents.keyForGroup(target.id)
    }

    LaunchedEffect(key, lifecycleOwner) {
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            MessagePushEvents.setActive(key)
            try {
                launch {
                    MessagePushEvents.events
                        .filter { it.conversationKey == key }
                        .collect { currentOnPoll() }
                }
                while (true) {
                    currentOnPoll()
                    delay(THREAD_POLL_INTERVAL_MS)
                }
            } finally {
                MessagePushEvents.clearActive(key)
            }
        }
    }
}
