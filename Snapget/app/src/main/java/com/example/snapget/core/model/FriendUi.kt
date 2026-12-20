package com.example.snapget.core.model

/**
 * Model hien thi 1 nguoi ban trong sheet ban be (map tu FriendSummaryDto cua API).
 * Friend streak DA BO — chi giu streak ca nhan.
 */
data class FriendUi(
    val id: String,
    val name: String,
    val avatar: String = "",
    // Chi co o loi moi ket ban (FriendRequestDto.requestedAt, ISO) -> hien "2h ago"
    val requestedAt: String? = null,
)
