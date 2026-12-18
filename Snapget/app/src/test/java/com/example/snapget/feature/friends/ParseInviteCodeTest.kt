package com.example.snapget.feature.friends

import com.example.snapget.feature.friends.data.FriendsRepository.Companion.parseInviteCode
import org.junit.Assert.assertEquals
import org.junit.Test

/** Boc ma moi tu QR / deep link / o nhap tay (ma server sinh = hex chu thuong). */
class ParseInviteCodeTest {
    private val code = "04cebf8cdd0c"

    @Test
    fun `ma go tay bo khoang trang va chu hoa`() {
        assertEquals(code, parseInviteCode(" 04CEBF 8cdd0c \n"))
    }

    @Test
    fun `link va scheme du phong`() {
        assertEquals(code, parseInviteCode("https://snapget-d8693.web.app/invite/$code"))
        assertEquals(code, parseInviteCode("https://snapget-d8693.web.app/invite/$code/?utm=1"))
        assertEquals(code, parseInviteCode("snapget://invite/$code"))
    }

    @Test
    fun `dan ca tin nhan chia se`() {
        assertEquals(code, parseInviteCode("Add me on Snapget! https://snapget-d8693.web.app/invite/$code see you"))
    }

    @Test
    fun `chuoi trong`() {
        assertEquals("", parseInviteCode("   "))
    }
}
