package com.example.snapget.core.data

import com.example.snapget.core.model.SettingType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Danh sach hien tren man Settings (go nhom Privacy & Safety + About — 2026-11-30). */
class SettingDefaultsTest {

    @Test
    fun `privacy and about sections are gone from the visible list`() {
        val visibleTypes = SettingDefaults.visible.map { it.type }.toSet()
        assertFalse(SettingType.PRIVACY_SAFETY in visibleTypes)
        assertFalse(SettingType.ABOUT in visibleTypes)
        assertFalse(SettingDefaults.isVisible(SettingIds.SHARE_SNAPGET))
        assertFalse(SettingDefaults.isVisible(SettingIds.PRIVACY_POLICY))
        assertFalse(SettingDefaults.isVisible(SettingIds.BLOCKED_ACCOUNTS))
    }

    @Test
    fun `remaining sections keep their order`() {
        val sectionOrder = SettingDefaults.visible.map { it.type }.distinct()
        assertEquals(
            listOf(SettingType.WIDGET, SettingType.CUSTOMIZE, SettingType.GENERAL, SettingType.DANGER_ZONE),
            sectionOrder,
        )
    }

    @Test
    fun `core settings are still visible`() {
        listOf(
            SettingIds.WIDGET_SETTINGS,
            SettingIds.APPEARANCE,
            SettingIds.EDIT_NAME,
            SettingIds.EDIT_BIRTHDAY,
            SettingIds.SIGN_OUT,
        ).forEach { assertTrue(it, SettingDefaults.isVisible(it)) }
    }

    @Test
    fun `previously hidden items stay hidden`() {
        listOf(
            SettingIds.REPORT_A_PROBLEM,
            SettingIds.MAKE_A_SUGGESTION,
            SettingIds.APP_ICON,
            SettingIds.CHANGE_PHONE_NUMBER,
        ).forEach { assertFalse(it, SettingDefaults.isVisible(it)) }
    }
}
