package com.example.snapget.core.designsystem.component.sheet

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CaptionItemForTest {
    @Test
    fun `caption trung chip co san lay dung kieu chip`() {
        assertEquals(decorativeCaptions.first(), captionItemFor("Party Time!"))
        assertEquals("Weather", captionItemFor(" Weather ")?.title)
    }

    @Test
    fun `chuoi gio dung chip thoi gian va giu nguyen gio`() {
        assertEquals("5:37 PM", captionItemFor("5:37 PM")?.title)
        assertEquals("5:37 CH", captionItemFor("5:37 CH")?.title)
    }

    @Test
    fun `caption tu go khong co kieu`() {
        listOf("", "123", "Text", "Party Time! yay", "5:37 dinner").forEach {
            assertNull(it, captionItemFor(it))
        }
    }
}
