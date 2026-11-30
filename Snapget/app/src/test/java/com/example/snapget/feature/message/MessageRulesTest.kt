package com.example.snapget.feature.message

import com.example.snapget.core.network.dto.MessageDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Logic thuan cua man chat (2026-11-30): cua so thu hoi 5 phut + khop tu khoa khong dau. */
class MessageRulesTest {

    private val sent = "2026-11-30T10:00:00.000Z"
    private val sentMs = isoToEpochMillis(sent)!!
    private val minute = 60_000L

    private fun message(senderId: String = "me", unsent: Boolean = false) = MessageDto(
        messageId = "m1",
        senderId = senderId,
        receiverId = "friend",
        groupId = null,
        messageType = "TEXT",
        content = "hi",
        sendTime = sent,
        isSeen = false,
        unsent = unsent,
    )

    @Test
    fun `iso parsing`() {
        assertEquals(1_796_032_800_000L, sentMs)
        assertNull(isoToEpochMillis("not a date"))
        assertNull(isoToEpochMillis(null))
    }

    @Test
    fun `unsend window is 5 minutes inclusive`() {
        assertTrue(isWithinUnsendWindow(sent, sentMs + 4 * minute))
        assertTrue(isWithinUnsendWindow(sent, sentMs + 5 * minute))
        assertFalse(isWithinUnsendWindow(sent, sentMs + 5 * minute + 1))
        assertFalse(isWithinUnsendWindow("garbage", sentMs))
    }

    @Test
    fun `only my own, not-yet-unsent messages inside the window can be unsent`() {
        val now = sentMs + minute
        assertTrue(canUnsend(message(), "me", now))
        assertFalse(canUnsend(message(senderId = "friend"), "me", now))
        assertFalse(canUnsend(message(unsent = true), "me", now))
        assertFalse(canUnsend(message(), null, now))
        assertFalse(canUnsend(message(), "me", sentMs + 6 * minute))
    }

    @Test
    fun `normalization keeps length so match positions map back to the original text`() {
        val text = "Đi ăn trưa không?"
        val normalized = normalizeForMatch(text)
        assertEquals("di an trua khong?", normalized)
        assertEquals(text.length, normalized.length)
    }

    @Test
    fun `match ranges are case- and accent-insensitive and find every occurrence`() {
        val text = "Đi ăn nhé, mai lại ĐI ĂN"
        val ranges = matchRanges(text, "di an")
        assertEquals(listOf(0..4, 19..23), ranges)
        assertEquals("Đi ăn", text.substring(ranges[0]))
        assertEquals("ĐI ĂN", text.substring(ranges[1]))
    }

    @Test
    fun `blank query or no match gives no ranges`() {
        assertEquals(emptyList<IntRange>(), matchRanges("hello", "   "))
        assertEquals(emptyList<IntRange>(), matchRanges("hello", "bye"))
    }
}
