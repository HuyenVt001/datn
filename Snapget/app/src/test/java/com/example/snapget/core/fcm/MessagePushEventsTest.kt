package com.example.snapget.core.fcm

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** (2026-12-01) Push tin nhan: mo dung cuoc chat khi bam + khong bao tin cua hoi thoai dang xem. */
class MessagePushEventsTest {

    @After
    fun tearDown() {
        MessagePushEvents.clearActive(MessagePushEvents.keyForUser("friend"))
        MessagePushEvents.clearActive(MessagePushEvents.keyForGroup("g1"))
    }

    @Test
    fun `tap route opens the 1-1 chat or the group chat`() {
        assertEquals("chat/friend", MessagePushEvents.routeFor(senderId = "friend", groupId = null))
        assertEquals("group_chat/g1", MessagePushEvents.routeFor(senderId = "friend", groupId = "g1"))
        assertNull(MessagePushEvents.routeFor(senderId = null, groupId = null))
        assertNull(MessagePushEvents.routeFor(senderId = "", groupId = ""))
    }

    @Test
    fun `chat routes are recognised, other routes are not`() {
        assertTrue(MessagePushEvents.isChatRoute("chat/friend"))
        assertTrue(MessagePushEvents.isChatRoute("group_chat/g1"))
        assertFalse(MessagePushEvents.isChatRoute("friends"))
        assertFalse(MessagePushEvents.isChatRoute("camera"))
    }

    @Test
    fun `no notification only for the conversation on screen`() {
        MessagePushEvents.setActive(MessagePushEvents.keyForUser("friend"))

        assertTrue(MessagePushEvents.isViewing(MessagePushEvents.Event(senderId = "friend", groupId = null)))
        assertFalse(MessagePushEvents.isViewing(MessagePushEvents.Event(senderId = "other", groupId = null)))
        // Cung nguoi gui nhung la tin NHOM -> khac hoi thoai
        assertFalse(MessagePushEvents.isViewing(MessagePushEvents.Event(senderId = "friend", groupId = "g1")))
    }

    @Test
    fun `leaving a chat does not clear a chat opened after it`() {
        MessagePushEvents.setActive(MessagePushEvents.keyForGroup("g1"))
        MessagePushEvents.clearActive(MessagePushEvents.keyForUser("friend"))

        assertEquals(MessagePushEvents.keyForGroup("g1"), MessagePushEvents.activeConversation)
    }
}
