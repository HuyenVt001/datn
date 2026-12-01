package com.example.snapget.core.designsystem.component.layout

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import kotlinx.coroutines.delay

/**
 * Column cho man co o nhap (2026-11-30): ban phim mo -> vung noi dung co lai phia tren ban phim
 * (imePadding — app bat edge-to-edge nen adjustResize KHONG tu co man) va cuon duoc. Ban phim
 * dong -> cao toi thieu = ca vung, [verticalArrangement] (vd SpaceEvenly / Center) giu bo cuc cu.
 *
 * Luu y khi dung (sua sau khi test tren may ao):
 * - [contentPadding] nam TRONG vung cuon. De le o [modifier] thi mep cat noi dung nam cach ban
 *   phim dung bang le do (khoang trong vo ich, o nhap bi cat ngang).
 * - Cha da `.padding(paddingValues)` cua Scaffold thi phai them `.consumeWindowInsets(paddingValues)`
 *   — neu khong imePadding tru TRUNG phan thanh dieu huong (ban phim da bao gom vung do).
 * - Ban phim chi tu dua O DANG GO vao tam nhin; muon hien ca khoi (form + nut) thi gan
 *   [bringIntoViewOnKeyboardOpen] cho khoi do.
 */
@Composable
fun KeyboardAwareColumn(
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(),
    verticalArrangement: Arrangement.Vertical = Arrangement.Top,
    horizontalAlignment: Alignment.Horizontal = Alignment.Start,
    content: @Composable ColumnScope.() -> Unit,
) {
    BoxWithConstraints(modifier = modifier.imePadding()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .heightIn(min = maxHeight)
                .padding(contentPadding),
            verticalArrangement = verticalArrangement,
            horizontalAlignment = horizontalAlignment,
            content = content,
        )
    }
}

/**
 * Ban phim vua mo -> cuon vung cuon cha de hien TRON khoi nay (vd ca form dang nhap: email +
 * mat khau + nut Sign In), khong chi o dang go. Cho ban phim truot len xong roi moi cuon.
 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
fun Modifier.bringIntoViewOnKeyboardOpen(): Modifier = composed {
    val requester = remember { BringIntoViewRequester() }
    val imeVisible = WindowInsets.isImeVisible
    LaunchedEffect(imeVisible) {
        if (imeVisible) {
            delay(KEYBOARD_ANIMATION_MS)
            requester.bringIntoView()
        }
    }
    bringIntoViewRequester(requester)
}

/** Thoi gian ban phim truot len (xap xi animation IME cua Android). */
private const val KEYBOARD_ANIMATION_MS = 300L
