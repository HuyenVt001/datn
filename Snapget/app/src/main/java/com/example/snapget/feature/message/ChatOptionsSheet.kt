package com.example.snapget.feature.message

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.example.snapget.core.designsystem.skin.SkinSheetDragHandle
import com.example.snapget.core.designsystem.skin.SkinTheme
import com.example.snapget.core.util.avatarOrDefault

/*
 * (2026-12-01) Sheet "⋮" cua chat 1-1 — cung kieu sheet cai dat nhom (GroupSettingsSheet).
 * Tim kiem + Anh & video chuyen tu icon tren top bar vao day (top bar chi con 1 nut ⋮).
 * Cac hang dung chung voi GroupSettingsSheet: SheetCard / CardActionRow / SheetMuteRow.
 */

/** Mau vach chia giua cac hang trong card (khop GroupSettingsSheet). */
internal val SheetDividerColor = Color(0xFF3A3A3A)

/** Card bo goc nen surfaceVariant chua cac hang cua sheet. */
@Composable
internal fun SheetCard(content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(SkinTheme.shapes.image)
            .background(SkinTheme.colors.surfaceVariant),
        content = content,
    )
}

/** 1 hang hanh dong (icon + nhan). [danger] = mau do (roi nhom, xoa...). */
@Composable
internal fun CardActionRow(icon: ImageVector, label: String, onClick: () -> Unit, danger: Boolean = false) {
    val color = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
    ) {
        Icon(imageVector = icon, contentDescription = null, tint = color, modifier = Modifier.size(22.dp))
        Spacer(modifier = Modifier.width(12.dp))
        Text(text = label, style = MaterialTheme.typography.bodyLarge, color = color)
    }
}

/** Hang "Mute notifications" + cong tac (trung tinh trang/xam nhu sheet nhom). */
@Composable
internal fun SheetMuteRow(muted: Boolean, enabled: Boolean, onMuteChange: (Boolean) -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        Icon(
            imageVector = Icons.Outlined.NotificationsOff,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.size(22.dp),
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = "Mute notifications",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.weight(1f),
        )
        Switch(
            checked = muted,
            onCheckedChange = { if (enabled) onMuteChange(it) },
            colors = SwitchDefaults.colors(
                checkedThumbColor = SkinTheme.colors.textPrimary,
                checkedTrackColor = Color(0xFF6E6E6E),
                uncheckedThumbColor = SkinTheme.colors.textSecondary,
                uncheckedTrackColor = Color(0xFF3A3A3A),
            ),
        )
    }
}

/** Card "Search in chat" + "Photos and videos" — dung chung sheet 1-1 va sheet nhom. */
@Composable
internal fun ConversationToolsCard(onSearch: () -> Unit, onGallery: () -> Unit) {
    SheetCard {
        CardActionRow(icon = Icons.Outlined.Search, label = "Search in chat", onClick = onSearch)
        HorizontalDivider(color = SheetDividerColor)
        CardActionRow(icon = Icons.Outlined.PhotoLibrary, label = "Photos and videos", onClick = onGallery)
    }
}

/**
 * Sheet ⋮ cua chat 1-1: avatar + ten nguoi chat, Tim kiem / Anh & video, Tat thong bao,
 * Xoa lich su (man chat tu hien dialog xac nhan).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatOptionsSheet(
    name: String,
    avatar: String,
    muted: Boolean,
    onSearch: () -> Unit,
    onGallery: () -> Unit,
    onMuteChange: (Boolean) -> Unit,
    onClearHistory: () -> Unit,
    onDismiss: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.surface,
        dragHandle = { SkinSheetDragHandle(sheetColor = MaterialTheme.colorScheme.surface) },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Top,
        ) {
            Box(
                modifier = Modifier
                    .size(96.dp)
                    .clip(CircleShape)
                    .background(SkinTheme.colors.pill),
            ) {
                AsyncImage(
                    model = avatarOrDefault(avatar, name),
                    contentDescription = "User avatar",
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            Text(
                text = name,
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
                textAlign = TextAlign.Center,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )

            Spacer(modifier = Modifier.height(20.dp))

            ConversationToolsCard(onSearch = onSearch, onGallery = onGallery)

            Spacer(modifier = Modifier.height(16.dp))

            SheetCard {
                SheetMuteRow(muted = muted, enabled = true, onMuteChange = onMuteChange)
                HorizontalDivider(color = SheetDividerColor)
                CardActionRow(
                    icon = Icons.Outlined.DeleteSweep,
                    label = "Delete chat history",
                    onClick = onClearHistory,
                    danger = true,
                )
            }
        }
    }
}
