package com.example.snapget.core.designsystem.skin.skins

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.example.snapget.R
import com.example.snapget.core.designsystem.skin.AppSkin
import com.example.snapget.core.designsystem.skin.ParticleMotion
import com.example.snapget.core.designsystem.skin.SkinAtmosphere
import com.example.snapget.core.designsystem.skin.SkinColors
import com.example.snapget.core.designsystem.skin.SkinDecor
import com.example.snapget.core.designsystem.skin.SkinIcons
import com.example.snapget.core.designsystem.skin.SkinImages
import com.example.snapget.core.designsystem.skin.SkinShapes

/**
 * Skin 3 — **Love** (hong dem · hong phan · trang kem) — them 2026-12-04.
 *
 * Asset trong `app/src/main/res-skins/skin3_love/`:
 * - **Cua user**: `skin3_bg` (nen hong pastel tim mo + lap lanh), `skin3_particle`
 *   (trai tim mau nuoc). PNG goc cat o `Sources/skin-assets/skin3_love/`.
 * - **Sinh bang script** (2026-12-04): 12 icon vector `drawable/skin3_ic_*.xml` (glyph
 *   hong + tim 2 tong, hinh hoc giong bo Forest — SVG goc cung thu muc Sources),
 *   `skin3_ornament` (ru-bang ren hong + tim treo, dung tim cua user),
 *   `skin3_btn_capture` (vong hong + tim), `skin3_thumb` (cat giua bg ve 9:16).
 *
 * ⚠️ Nen cua user la anh SANG (app dark-first): phu lop berry `background` dam
 * (`imageScrim` 0.84, glow 6%, kinh 3%) -> thanh "hong dem". Do tren diem anh SANG NHAT
 * (p99) + kinh bac High: chu phu 5.7, accent lam chu 4.8, icon 3.8 (2026-12-04).
 * Tim BAY LEN ([ParticleMotion.RISE]) thay vi roi.
 */
val LoveSkin = AppSkin(
    id = 3,
    displayName = "Love",
    thumbnail = R.drawable.skin3_thumb,
    images = SkinImages(
        captureButton = R.drawable.skin3_btn_capture,
        screenBackground = R.drawable.skin3_bg,
    ),
    icons = SkinIcons(
        camera = R.drawable.skin3_ic_camera,
        send = R.drawable.skin3_ic_send,
        gallery = R.drawable.skin3_ic_gallery,
        flipCamera = R.drawable.skin3_ic_flip_camera,
        close = R.drawable.skin3_ic_close,
        captions = R.drawable.skin3_ic_captions,
        grid = R.drawable.skin3_ic_grid,
        more = R.drawable.skin3_ic_more,
        chat = R.drawable.skin3_ic_chat,
        chevronDown = R.drawable.skin3_ic_chevron_down,
        chevronRight = R.drawable.skin3_ic_chevron_right,
        back = R.drawable.skin3_ic_back,
    ),
    // Card bo tron "mem" hon (28dp) cho hop chu de
    shapes = SkinShapes(card = RoundedCornerShape(28.dp)),
    atmosphere = SkinAtmosphere(
        gradient = listOf(Color(0xFF4A1530), Color(0xFF2A0D1C)),
        glow = Color(0xFFFF7AA8).copy(alpha = 0.06f),
        glowCenterX = 0.5f,
        glassTint = Color(0xFFFFC2D6),
        glassAlpha = 0.03f,
        glassBorderAlpha = 0.16f,
        imageScrim = 0.84f, // do tren diem anh sang nhat (p99) + kinh High: chu phu >= 4.5 (2026-12-04)
    ),
    decor = SkinDecor(
        particle = R.drawable.skin3_particle,
        particleMotion = ParticleMotion.RISE,
        particleCount = 10,
        particleMinDp = 12f,
        particleMaxDp = 22f,
        ornament = R.drawable.skin3_ornament,
        ornamentAlpha = 0.95f,
        patternAlpha = 0.12f,
    ),
    colors = SkinColors(
        background = Color(0xFF2A0D1C),
        surface = Color(0xFF3A1428),
        surfaceVariant = Color(0xFF5A1F3D),
        onBackground = Color(0xFFFFEFF5),
        onSurface = Color(0xFFFFE4EE),
        onSurfaceVariant = Color(0xFFFFC9DC),
        accent = Color(0xFFFFB0CD),
        accentGold = Color(0xFFFFD6E4),
        pill = Color(0xFF5A1F3D),
        pillTranslucent = Color(0xFF5A1F3D).copy(alpha = 0.5f),
        overlay = Color.Black.copy(alpha = 0.5f),
        textPrimary = Color(0xFFFFEFF5),
        textSecondary = Color(0xFFFFC9DC),
        error = Color(0xFFFF8A80),
        onAccent = Color(0xFF3A0A1E),
        navBarActive = Color(0xFFFFB0CD),
        navBarInactive = Color(0xFFD894B0),
        centerButton = Color(0xFF5A1F3D),
    ),
)
