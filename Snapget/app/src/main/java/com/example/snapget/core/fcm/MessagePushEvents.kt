package com.example.snapget.core.fcm

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * (2026-12-01) Bus su kien push TIN NHAN MOI (FCM data.type = CHAT_MESSAGE) cho man chat DANG MO.
 *
 * - Man chat dang mo dung hoi thoai do -> poll delta NGAY (tin den gan nhu tuc thi, khong doi
 *   chu ky poll 10s) va KHONG hien thong bao he thong (dang nhin thay tin roi).
 * - Man chat khac / app o man khac -> van hien thong bao nhu cu.
 *
 * Chi hoat dong khi app o FOREGROUND: push co field `notification` nen app o nen thi Android tu
 * hien thong bao, onMessageReceived khong chay — dung y do.
 */
object MessagePushEvents {
    /** data.type server gui (MessagesService.pushTo — CHAT_MESSAGE_PUSH_TYPE). */
    const val TYPE_CHAT_MESSAGE = "CHAT_MESSAGE"

    /** 1 tin moi: 1-1 thi [groupId] = null, nhom thi co [groupId]. */
    data class Event(val senderId: String?, val groupId: String?) {
        /** Khoa hoi thoai cua tin nay — cung dinh dang voi [keyForUser]/[keyForGroup]. */
        val conversationKey: String?
            get() = when {
                groupId != null -> keyForGroup(groupId)
                senderId != null -> keyForUser(senderId)
                else -> null
            }
    }

    private val _events = MutableSharedFlow<Event>(extraBufferCapacity = 8)
    val events: SharedFlow<Event> = _events.asSharedFlow()

    /** Hoi thoai dang hien tren man hinh (null = khong o man chat nao). */
    @Volatile
    var activeConversation: String? = null
        private set

    fun keyForUser(uid: String): String = "u:$uid"

    fun keyForGroup(groupId: String): String = "g:$groupId"

    /** Goi tu FirebaseMessagingService (thread bat ky) — tryEmit khong treo. */
    fun emit(event: Event) {
        _events.tryEmit(event)
    }

    /** Man chat vao foreground. */
    fun setActive(key: String) {
        activeConversation = key
    }

    /** Man chat roi foreground — chi xoa neu van la chinh no (tranh xoa nham man moi mo). */
    fun clearActive(key: String) {
        if (activeConversation == key) activeConversation = null
    }

    /**
     * Route Navigation mo dung hoi thoai khi BAM thong bao (khop `Screen.Chat` / `Screen.GroupChat`).
     * Thieu ca 2 id (server cu) -> null = chi mo app nhu truoc.
     */
    fun routeFor(senderId: String?, groupId: String?): String? = when {
        !groupId.isNullOrBlank() -> "group_chat/$groupId"
        !senderId.isNullOrBlank() -> "chat/$senderId"
        else -> null
    }

    /** true = route la mot man chat (Navigation dieu huong thang toi route do). */
    fun isChatRoute(route: String): Boolean = route.startsWith("chat/") || route.startsWith("group_chat/")

    /** true = tin thuoc hoi thoai dang xem -> khong can thong bao he thong. */
    fun isViewing(event: Event): Boolean = event.conversationKey != null && event.conversationKey == activeConversation
}
