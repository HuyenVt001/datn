package com.example.snapget.feature.message

import com.example.snapget.core.network.dto.MessageDto

/*
 * (2026-12-01) Logic thuan cua poll DELTA — tach khoi ViewModel de unit test khong can mock.
 */

/**
 * Gop ket qua delta vao thread: tin DA CO (cung messageId) -> thay bang ban moi (seen /
 * reaction / thu hoi); tin CHUA CO -> them vao. Ket qua sap cu -> moi theo sendTime.
 *
 * Doc trung (cua so chong lap 10s cua server tra lai tin cu) khong sao: thay bang chinh no.
 * Tin cu hon trang 1 da tai (nhay toi ket qua tim kiem) duoc giu nguyen — delta chi upsert.
 */
internal fun applyChanges(thread: List<MessageDto>, changes: List<MessageDto>): List<MessageDto> {
    if (changes.isEmpty()) return thread
    val byId = LinkedHashMap<String, MessageDto>(thread.size + changes.size)
    thread.forEach { byId[it.messageId] = it }
    changes.forEach { byId[it.messageId] = it }
    return byId.values.sortedBy { it.sendTime }
}

/**
 * Moc thay doi moi nhat trong thread — cursor cho lan poll delta dau tien sau khi tai trang 1.
 * Tin tu server cu chua co updatedAt -> dung sendTime. Thread rong -> null.
 */
internal fun newestChangeStamp(thread: List<MessageDto>): String? = thread.maxOfOrNull { it.updatedAt ?: it.sendTime }
