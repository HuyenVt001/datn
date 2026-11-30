package com.example.snapget.feature.message

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.example.snapget.core.common.LoadStatus
import com.example.snapget.core.designsystem.skin.SkinAlertDialog
import com.example.snapget.core.designsystem.skin.SkinLoading
import com.example.snapget.core.designsystem.skin.SkinSheetDragHandle
import com.example.snapget.core.designsystem.skin.SkinTheme
import com.example.snapget.core.network.dto.ConversationMediaDto
import com.example.snapget.core.network.dto.MessageSearchHitDto
import com.example.snapget.core.util.timeAgo

/*
 * Thanh phan UI dung chung cho ChatScreen + GroupChatScreen + MessageScreen (2026-11-30):
 * tim kiem trong hoi thoai, luoi anh da gui, menu nhan giu hoi thoai, hop xac nhan,
 * bong bong tin da thu hoi.
 */

/** Top bar o che do tim kiem: o nhap tu focus + nut dong (thay top bar thuong cua man chat). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ChatSearchTopBar(
    query: String,
    onQueryChange: (String) -> Unit,
    onClose: () -> Unit,
) {
    val focusRequester = remember { FocusRequester() }
    LaunchedEffect(Unit) { focusRequester.requestFocus() }
    TopAppBar(
        title = {
            TextField(
                value = query,
                onValueChange = onQueryChange,
                placeholder = { Text("Search in this chat") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                trailingIcon = if (query.isNotEmpty()) {
                    {
                        IconButton(onClick = { onQueryChange("") }) {
                            Icon(imageVector = Icons.Outlined.Close, contentDescription = "Clear search")
                        }
                    }
                } else {
                    null
                },
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = Color.Transparent,
                    unfocusedContainerColor = Color.Transparent,
                    focusedIndicatorColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester),
            )
        },
        navigationIcon = {
            IconButton(onClick = onClose) {
                Icon(imageVector = Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Close search")
            }
        },
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.surface,
            titleContentColor = MaterialTheme.colorScheme.onSurface,
        ),
    )
}

/**
 * Danh sach ket qua tim kiem phu len vung tin nhan. Bam 1 dong -> [onPick] (man chat dong tim
 * kiem, nhay toi tin do). Tu khoa duoc to dam + nen accent mo (khop ca khi go khong dau).
 */
@Composable
internal fun SearchResultsPanel(
    query: String,
    status: LoadStatus,
    results: List<MessageSearchHitDto>,
    senderName: (String) -> String,
    onPick: (MessageSearchHitDto) -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.surface),
    ) {
        when {
            query.isBlank() -> PanelHint("Type a word to find messages in this chat.")
            status is LoadStatus.Loading && results.isEmpty() -> SkinLoading(
                modifier = Modifier.align(Alignment.Center),
                size = 36.dp,
            )
            status is LoadStatus.Error -> PanelHint(status.error)
            status is LoadStatus.Success && results.isEmpty() -> PanelHint("No messages found for \"${query.trim()}\".")
            else -> LazyColumn(contentPadding = PaddingValues(vertical = 8.dp)) {
                items(results, key = { it.message.messageId }) { hit ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onPick(hit) }
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = senderName(hit.message.senderId),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = timeAgo(hit.message.sendTime).orEmpty(),
                                style = MaterialTheme.typography.bodySmall,
                                color = SkinTheme.colors.textSecondary,
                            )
                        }
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = highlighted(hit.message.content, query),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))
                }
            }
        }
    }
}

@Composable
private fun PanelHint(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodyMedium,
        color = SkinTheme.colors.textSecondary,
        modifier = Modifier.padding(24.dp),
    )
}

/** To dam cac doan khop tu khoa (khong phan biet hoa/thuong + dau). */
@Composable
private fun highlighted(text: String, query: String): AnnotatedString {
    val accent = SkinTheme.colors.accent
    return buildAnnotatedString {
        append(text)
        matchRanges(text, query).forEach { range ->
            addStyle(
                SpanStyle(fontWeight = FontWeight.Bold, background = accent.copy(alpha = 0.3f)),
                range.first,
                range.last + 1,
            )
        }
    }
}

/**
 * Sheet "Photos & videos" (xem lai anh da gui/nhan trong hoi thoai — 2026-11-30): luoi 3 cot,
 * moi nhat truoc; video hien poster + nut ▶. Bam 1 o -> [onOpen] (man chat mo trinh xem full).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun MediaGallerySheet(
    status: LoadStatus,
    items: List<ConversationMediaDto>,
    onOpen: (ConversationMediaDto) -> Unit,
    onDismiss: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.surface,
        dragHandle = { SkinSheetDragHandle(sheetColor = MaterialTheme.colorScheme.surface) },
    ) {
        Column(modifier = Modifier.padding(horizontal = 16.dp)) {
            Text(
                text = "Photos & videos",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Spacer(modifier = Modifier.height(12.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 160.dp, max = 560.dp),
            ) {
                when {
                    status is LoadStatus.Loading && items.isEmpty() -> SkinLoading(
                        modifier = Modifier.align(Alignment.Center),
                        size = 36.dp,
                    )
                    status is LoadStatus.Error -> PanelHint(status.error)
                    items.isEmpty() -> PanelHint("No photos or videos in this chat yet.")
                    else -> LazyVerticalGrid(
                        columns = GridCells.Fixed(3),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        items(items, key = { it.messageId }) { item ->
                            Box(
                                modifier = Modifier
                                    .aspectRatio(1f)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(SkinTheme.colors.pill)
                                    .clickable { onOpen(item) },
                            ) {
                                AsyncImage(
                                    // Video Cloudinary: doi duoi .jpg lay poster frame (nhu bubble)
                                    model = if (item.isVideo) item.url.substringBeforeLast('.') + ".jpg" else item.url,
                                    contentDescription = if (item.isVideo) "Video" else "Photo",
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize(),
                                )
                                if (item.isVideo) {
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.Center)
                                            .size(32.dp)
                                            .clip(CircleShape)
                                            .background(Color.Black.copy(alpha = 0.6f)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.PlayArrow,
                                            contentDescription = null,
                                            tint = Color.White,
                                            modifier = Modifier.size(20.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

/**
 * Menu nhan giu 1 hoi thoai o man Messages (2026-11-30): Ghim/Bo ghim · Tat/Bat thong bao ·
 * Xoa lich su (phia minh). Kieu sheet hanh dong cua Messenger.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ConversationActionsSheet(
    title: String,
    isPinned: Boolean,
    isMuted: Boolean,
    onTogglePin: () -> Unit,
    onToggleMute: () -> Unit,
    onClearHistory: () -> Unit,
    onDismiss: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        dragHandle = { SkinSheetDragHandle(sheetColor = MaterialTheme.colorScheme.surface) },
    ) {
        Column(modifier = Modifier.padding(bottom = 24.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
            )
            SheetActionRow(
                icon = Icons.Outlined.PushPin,
                label = if (isPinned) "Unpin chat" else "Pin to top",
                onClick = onTogglePin,
            )
            SheetActionRow(
                icon = if (isMuted) Icons.Outlined.Notifications else Icons.Outlined.NotificationsOff,
                label = if (isMuted) "Unmute notifications" else "Mute notifications",
                onClick = onToggleMute,
            )
            SheetActionRow(
                icon = Icons.Outlined.DeleteOutline,
                label = "Delete chat history",
                color = MaterialTheme.colorScheme.error,
                onClick = onClearHistory,
            )
        }
    }
}

@Composable
internal fun SheetActionRow(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    color: Color = MaterialTheme.colorScheme.onSurface,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp),
    ) {
        Icon(imageVector = icon, contentDescription = null, tint = color, modifier = Modifier.size(22.dp))
        Spacer(modifier = Modifier.width(16.dp))
        Text(text = label, style = MaterialTheme.typography.bodyLarge, color = color)
    }
}

/** Hop xac nhan hanh dong (xoa lich su / thu hoi / xoa nhom) — style giong dialog "Leave group". */
@Composable
internal fun ConfirmActionDialog(
    title: String,
    text: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    destructive: Boolean = true,
) {
    SkinAlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SkinTheme.colors.surfaceVariant,
        title = {
            Text(text = title, color = SkinTheme.colors.textPrimary, style = MaterialTheme.typography.titleLarge)
        },
        text = { Text(text = text, color = SkinTheme.colors.textSecondary) },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text(
                    text = confirmLabel,
                    color = if (destructive) MaterialTheme.colorScheme.error else SkinTheme.colors.accent,
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(text = "Cancel", color = SkinTheme.colors.textPrimary)
            }
        },
    )
}

/** Bong bong tin DA THU HOI: vien mo + chu nghieng, khong nen, khong nhan giu duoc. */
@Composable
internal fun UnsentBubble(isFromCurrentUser: Boolean, shape: Shape) {
    Box(
        modifier = Modifier
            .border(1.dp, SkinTheme.colors.textSecondary.copy(alpha = 0.5f), shape)
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Text(
            text = if (isFromCurrentUser) "You unsent a message" else "Message unsent",
            style = MaterialTheme.typography.bodyMedium,
            fontStyle = FontStyle.Italic,
            color = SkinTheme.colors.textSecondary,
        )
    }
}
