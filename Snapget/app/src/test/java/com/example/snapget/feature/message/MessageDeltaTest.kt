package com.example.snapget.feature.message

import com.example.snapget.core.network.dto.MessageDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** Poll delta (2026-12-01): gop thay doi vao thread + chon cursor dau tien. */
class MessageDeltaTest {

    private fun msg(
        id: String,
        sendTime: String,
        updatedAt: String? = sendTime,
        isSeen: Boolean = false,
        reactions: Map<String, String>? = null,
        unsent: Boolean = false,
    ) = MessageDto(
        messageId = id,
        senderId = "me",
        receiverId = "friend",
        groupId = null,
        messageType = "TEXT",
        content = if (unsent) "" else "hi $id",
        sendTime = sendTime,
        isSeen = isSeen,
        reactions = reactions,
        unsent = unsent,
        updatedAt = updatedAt,
    )

    private val t1 = "2026-12-01T10:00:01.000Z"
    private val t2 = "2026-12-01T10:00:02.000Z"
    private val t3 = "2026-12-01T10:00:03.000Z"

    @Test
    fun `new messages are appended in sendTime order`() {
        val thread = listOf(msg("a", t1))

        val result = applyChanges(thread, listOf(msg("c", t3), msg("b", t2)))

        assertEquals(listOf("a", "b", "c"), result.map { it.messageId })
    }

    @Test
    fun `edited message replaces the old copy in place (seen, reaction, unsent)`() {
        val thread = listOf(msg("a", t1), msg("b", t2))

        val result = applyChanges(
            thread,
            listOf(
                msg("a", t1, updatedAt = t3, isSeen = true, reactions = mapOf("friend" to "❤️")),
                msg("b", t2, updatedAt = t3, unsent = true),
            ),
        )

        assertEquals(2, result.size)
        assertTrue(result[0].isSeen)
        assertEquals("❤️", result[0].reactions?.get("friend"))
        assertTrue(result[1].unsent)
        assertEquals("", result[1].content)
    }

    @Test
    fun `duplicates from the server overlap window do not duplicate rows`() {
        val thread = listOf(msg("a", t1), msg("b", t2))

        val result = applyChanges(thread, listOf(msg("b", t2), msg("b", t2)))

        assertEquals(listOf("a", "b"), result.map { it.messageId })
    }

    @Test
    fun `older messages loaded by jump-to-search are kept`() {
        val older = msg("old", "2026-11-01T00:00:00.000Z")
        val thread = listOf(older, msg("a", t1))

        val result = applyChanges(thread, listOf(msg("b", t2)))

        assertEquals(listOf("old", "a", "b"), result.map { it.messageId })
    }

    @Test
    fun `no changes returns the same list (no recomposition)`() {
        val thread = listOf(msg("a", t1))

        assertSame(thread, applyChanges(thread, emptyList()))
    }

    @Test
    fun `first cursor is the newest change, falling back to sendTime for old server data`() {
        val thread = listOf(
            msg("a", t1, updatedAt = t3), // tin cu vua co reaction
            msg("b", t2, updatedAt = null), // server cu chua tra updatedAt
        )

        assertEquals(t3, newestChangeStamp(thread))
        assertEquals(t2, newestChangeStamp(listOf(msg("b", t2, updatedAt = null))))
    }

    @Test
    fun `empty thread has no cursor`() {
        assertNull(newestChangeStamp(emptyList()))
    }
}
