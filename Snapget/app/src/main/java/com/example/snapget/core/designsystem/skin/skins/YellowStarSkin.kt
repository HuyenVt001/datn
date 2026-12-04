package com.example.snapget.core.designsystem.skin.skins

import androidx.compose.ui.graphics.Color
import com.example.snapget.R
import com.example.snapget.core.designsystem.skin.AppSkin
import com.example.snapget.core.designsystem.skin.ParticleMotion
import com.example.snapget.core.designsystem.skin.SkinAtmosphere
import com.example.snapget.core.designsystem.skin.SkinColors
import com.example.snapget.core.designsystem.skin.SkinDecor
import com.example.snapget.core.designsystem.skin.SkinIcons
import com.example.snapget.core.designsystem.skin.SkinImages

/**
 * Skin 4 — **Yellow Star** (ho phach dem · vang sao · kem) — them 2026-12-04.
 *
 * Asset trong `app/src/main/res-skins/skin4_yellowstar/`:
 * - **Cua user**: `skin4_bg` (nen kem + sao pastel), `skin4_particle` (ngoi sao
 *   vang). PNG goc cat o `Sources/skin-assets/skin4_yellowstar/`.
 * - **Sinh bang script** (2026-12-04): 12 icon vector `drawable/skin4_ic_*.xml` (glyph
 *   vang + sao cam, hinh hoc giong bo Forest), `skin4_ornament` (may kem + day sao
 *   treo, dung sao cua user), `skin4_btn_capture` (vong vang + sao), `skin4_thumb`
 *   (cat giua bg ve 9:16).
 *
 * ⚠️ Nen cua user la anh SANG: phu lop ho phach `background` dam (`imageScrim` 0.84,
 * glow 6%, kinh 3%) — do tren diem anh sang nhat (p99): chu phu 5.3, accent 5.0 (2026-12-04)
 * -> "troi sao dem am".
 */
val YellowStarSkin = AppSkin(
    id = 4,
    displayName = "Yellow Star",
    thumbnail = R.drawable.skin4_thumb,
    images = SkinImages(
        captureButton = R.drawable.skin4_btn_capture,
        screenBackground = R.drawable.skin4_bg,
    ),
    icons = SkinIcons(
        camera = R.drawable.skin4_ic_camera,
        send = R.drawable.skin4_ic_send,
        gallery = R.drawable.skin4_ic_gallery,
        flipCamera = R.drawable.skin4_ic_flip_camera,
        close = R.drawable.skin4_ic_close,
        captions = R.drawable.skin4_ic_captions,
        grid = R.drawable.skin4_ic_grid,
        more = R.drawable.skin4_ic_more,
        chat = R.drawable.skin4_ic_chat,
        chevronDown = R.drawable.skin4_ic_chevron_down,
        chevronRight = R.drawable.skin4_ic_chevron_right,
        back = R.drawable.skin4_ic_back,
    ),
    atmosphere = SkinAtmosphere(
        gradient = listOf(Color(0xFF4A2C04), Color(0xFF2E1A00)),
        glow = Color(0xFFFFD23F).copy(alpha = 0.06f),
        glowCenterX = 0.8f,
        glassTint = Color(0xFFFFE58A),
        glassAlpha = 0.03f,
        glassBorderAlpha = 0.16f,
        imageScrim = 0.84f, // do tren diem anh sang nhat (p99) + kinh High: chu phu >= 4.5 (2026-12-04)
    ),
    decor = SkinDecor(
        particle = R.drawable.skin4_particle,
        particleMotion = ParticleMotion.FALL,
        particleCount = 11,
        particleMinDp = 10f,
        particleMaxDp = 20f,
        ornament = R.drawable.skin4_ornament,
        ornamentAlpha = 0.95f,
        patternAlpha = 0.12f,
    ),
    colors = SkinColors(
        // Ho phach AM: nau trung tinh phu len nen kem ra mau o-liu xin (do 2026-12-04)
        background = Color(0xFF2E1A00),
        surface = Color(0xFF3F2606),
        surfaceVariant = Color(0xFF5A3A0E),
        onBackground = Color(0xFFFFF8E6),
        onSurface = Color(0xFFFFF3D6),
        onSurfaceVariant = Color(0xFFF2E2B4),
        accent = Color(0xFFFFDA55),
        accentGold = Color(0xFFFFE58A),
        pill = Color(0xFF5A3A0E),
        pillTranslucent = Color(0xFF5A3A0E).copy(alpha = 0.5f),
        overlay = Color.Black.copy(alpha = 0.5f),
        textPrimary = Color(0xFFFFF8E6),
        textSecondary = Color(0xFFF2E2B4),
        error = Color(0xFFFF9E96),
        onAccent = Color(0xFF2B1F00),
        navBarActive = Color(0xFFFFDA55),
        navBarInactive = Color(0xFFCDB77A),
        centerButton = Color(0xFF5A3A0E),
    ),
)
