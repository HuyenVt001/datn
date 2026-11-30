package com.example.snapget.feature.message.data

/**
 * 1 hoi thoai: chat 1-1 voi ban ([User]) hoac nhom ([Group]) — 2026-11-30.
 * Dung chung cho tim kiem / xem anh / xoa lich su / ghim de ChatScreen va GroupChatScreen
 * goi cung 1 bo ham trong MessageViewModel.
 */
sealed interface ChatTarget {
    val id: String

    /** Kieu gui len server (PinConversationRequest.type / PinnedConversationDto.type). */
    val apiType: String

    data class User(override val id: String) : ChatTarget {
        override val apiType: String get() = TYPE_USER
    }

    data class Group(override val id: String) : ChatTarget {
        override val apiType: String get() = TYPE_GROUP
    }

    companion object {
        const val TYPE_USER = "USER"
        const val TYPE_GROUP = "GROUP"

        /** Tu PinnedConversationDto (type + id) ve ChatTarget; type la -> null. */
        fun from(type: String, id: String): ChatTarget? = when (type) {
            TYPE_USER -> User(id)
            TYPE_GROUP -> Group(id)
            else -> null
        }
    }
}
