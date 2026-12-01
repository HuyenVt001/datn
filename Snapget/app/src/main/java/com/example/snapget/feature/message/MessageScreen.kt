package com.example.snapget.feature.message

import android.net.Uri
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForwardIos
import androidx.compose.material.icons.outlined.GroupAdd
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.NavHostController
import coil3.compose.AsyncImage
import com.example.snapget.core.common.LoadStatus
import com.example.snapget.core.constants.MAX_GROUP_SIZE
import com.example.snapget.core.constants.MAX_PINNED_CONVERSATIONS
import com.example.snapget.core.designsystem.component.circle.Circle
import com.example.snapget.core.designsystem.component.circle.ImageSetting
import com.example.snapget.core.designsystem.component.common.CommonTopBar
import com.example.snapget.core.designsystem.component.feedback.rememberMessenger
import com.example.snapget.core.designsystem.component.state.EmptyState
import com.example.snapget.core.designsystem.component.state.ErrorState
import com.example.snapget.core.designsystem.motion.popOnChange
import com.example.snapget.core.designsystem.motion.pressScale
import com.example.snapget.core.designsystem.motion.staggerEnter
import com.example.snapget.core.designsystem.skin.SkinAlertDialog
import com.example.snapget.core.designsystem.skin.SkinIcon
import com.example.snapget.core.designsystem.skin.SkinIconSize
import com.example.snapget.core.designsystem.skin.SkinTheme
import com.example.snapget.core.fcm.MessagePushEvents
import com.example.snapget.core.model.FriendUi
import com.example.snapget.core.network.dto.ChatGroupDto
import com.example.snapget.core.util.avatarOrDefault
import com.example.snapget.feature.message.data.ChatTarget
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * (2026-12-01) Chu ky lam moi danh sach hoi thoai DU PHONG khi dang o man Messages. Tin moi
 * thuong cap nhat ngay qua push; vong nay chi bat ca push loi / hoi thoai da tat thong bao.
 * De dai vi `GET /messages/conversations` doc toan bo tin cua user.
 */
private const val CONVERSATIONS_REFRESH_MS = 60_000L

/**
 * Danh sach hoi thoai 1-1 — doc tu API /messages/conversations (da migrate
 * khoi Firestore 2026-07-12). Avatar VIEN VANG khi co tin chua doc (DESIGN 7.8).
 */
@OptIn(ExperimentalMaterial3Api::class)
@RequiresApi(Build.VERSION_CODES.O)
@Composable
fun MessageScreen(
    navController: NavHostController,
    messageViewModel: MessageViewModel = hiltViewModel(),
) {
    val conversations by messageViewModel.conversations.collectAsState()
    val status by messageViewModel.conversationsStatus.collectAsState()
    val groups by messageViewModel.groups.collectAsState()
    val friendsById by messageViewModel.friendsById.collectAsState()
    val sendError by messageViewModel.sendError.collectAsState()
    // (2026-11-30) Ghim (toi da 4, nguoi + nhom) + tat thong bao
    val pinned by messageViewModel.pinned.collectAsState()
    val mutedUsers by messageViewModel.mutedUsers.collectAsState()
    val myUid = messageViewModel.myUid
    // Hoi thoai dang mo menu nhan giu (kem ten de hien tieu de sheet)
    var actionFor by remember { mutableStateOf<Pair<ChatTarget, String>?>(null) }
    var clearConfirmFor by remember { mutableStateOf<Pair<ChatTarget, String>?>(null) }
    val context = LocalContext.current
    val messenger = rememberMessenger()

    // (2026-12-01) true = nguoi dung vua keo de lam moi; tat khi tai xong
    var userRefreshing by remember { mutableStateOf(false) }
    LaunchedEffect(status) { if (status !is LoadStatus.Loading) userRefreshing = false }

    // Dialog tao nhom chat (chon ban + dat ten)
    var showCreateGroupDialog by remember { mutableStateOf(false) }

    // Refresh moi lan mo man (khong realtime — REST thuan); dung chung Retry + keo-de-refresh
    val reload: () -> Unit = {
        messageViewModel.loadConversations()
        messageViewModel.loadGroups()
        messageViewModel.loadPrefs()
    }
    // (2026-12-01) Truoc day CHI tai 1 lan khi mo man: dang dung o Messages ma co tin moi, hoac
    // quay lai app tu nen, danh sach van dung yen (preview + cham "chua doc" cu). Nay lam moi ngam
    // khi: co push tin nhan · man quay lai foreground · dinh ky du phong (push loi / hoi thoai da
    // tat thong bao). Chi chay khi man o foreground.
    val silentReload: () -> Unit = {
        messageViewModel.loadConversations(silent = true)
        messageViewModel.loadGroups()
    }
    val lifecycleOwner = LocalLifecycleOwner.current
    LaunchedEffect(lifecycleOwner) {
        var firstStart = true
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            if (firstStart) {
                firstStart = false
                reload()
            } else {
                silentReload()
            }
            launch { MessagePushEvents.events.collect { silentReload() } }
            while (true) {
                delay(CONVERSATIONS_REFRESH_MS)
                silentReload()
            }
        }
    }

    // Loi tao nhom / gui tin -> Toast message cua server
    LaunchedEffect(sendError) {
        sendError?.let {
            messenger.show(it)
            messageViewModel.clearSendError()
        }
    }

    Scaffold(
        // Skin v2: nen trong suot -> thay backdrop cua skin (Navigation.kt)
        containerColor = Color.Transparent,
        topBar = {
            CommonTopBar(
                navController = navController,
                title = "Messages",
                // Theo theme: hardcode trang la vo hinh o Light mode
                titleColor = MaterialTheme.colorScheme.onBackground,
                // Nut tao nhom chat (<=20 thanh vien)
                endIcon = Icons.Outlined.GroupAdd,
                onEndIconClick = { showCreateGroupDialog = true },
            )
        },
    ) { paddingValues ->
        if (showCreateGroupDialog) {
            CreateGroupDialog(
                friends = friendsById.values.toList(),
                onCreate = { name, memberIds ->
                    messageViewModel.createGroup(name, memberIds)
                    showCreateGroupDialog = false
                },
                onDismiss = { showCreateGroupDialog = false },
            )
        }

        when {
            // (2026-12-01) An hieu ung load (truoc la SkeletonList): dang tai lan dau thi de trong —
            // KHONG roi xuong nhanh "No chats yet" de tranh loe man trong.
            status is LoadStatus.Loading && conversations.isEmpty() && groups.isEmpty() -> Unit

            // Loi tai -> Error + Retry (2026-11-15: truoc hien duoi chu "No messages yet")
            conversations.isEmpty() && groups.isEmpty() && status is LoadStatus.Error -> {
                Box(Modifier.fillMaxSize().padding(paddingValues), contentAlignment = Alignment.Center) {
                    ErrorState(message = (status as LoadStatus.Error).error, onRetry = reload)
                }
            }

            conversations.isEmpty() && groups.isEmpty() -> {
                Box(Modifier.fillMaxSize().padding(paddingValues), contentAlignment = Alignment.Center) {
                    EmptyState(
                        title = "No chats yet",
                        message = "Add friends from the Camera screen, then say hi here 👋",
                    )
                }
            }

            // Keo xuong de tai lai (2026-11-15)
            else -> PullToRefreshBox(
                // (2026-12-01) Chi hien vong xoay khi nguoi dung TU keo de lam moi — truoc day
                // moi lan mo man (reload dat Loading) deu hien vong xoay tren dau danh sach.
                isRefreshing = userRefreshing && status is LoadStatus.Loading,
                onRefresh = {
                    userRefreshing = true
                    reload()
                },
                modifier = Modifier.fillMaxSize().padding(paddingValues),
            ) {
                // (2026-11-30) Muc ghim tren cung (thu tu ghim) — phan con lai bo cac muc da ghim
                val pinnedKeys = pinned.toSet()
                val pinnedRows = pinned.mapNotNull { target ->
                    when (target) {
                        is ChatTarget.Group -> groups.find { it.groupId == target.id }?.let { PinnedRow.Group(it) }
                        is ChatTarget.User -> conversations.find { it.counterpartId == target.id }?.let { PinnedRow.User(it) }
                    }
                }
                val otherGroups = groups.filter { ChatTarget.Group(it.groupId) !in pinnedKeys }
                val otherConversations = conversations.filter { ChatTarget.User(it.counterpartId) !in pinnedKeys }
                val openGroup: (ChatGroupDto) -> Unit = { group ->
                    navController.navigate("group_chat/${group.groupId}?name=" + Uri.encode(group.groupName))
                }
                val isGroupMuted: (ChatGroupDto) -> Boolean = { group -> myUid != null && myUid in group.mutedBy }

                // Nhom chat truoc, roi den hoi thoai 1-1
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (pinnedRows.isNotEmpty()) {
                        item { SectionTitle("Pinned") }
                        items(pinnedRows, key = { "pin-" + it.key }) { row ->
                            when (row) {
                                is PinnedRow.Group -> GroupItem(
                                    group = row.group,
                                    isPinned = true,
                                    isMuted = isGroupMuted(row.group),
                                    onClick = { openGroup(row.group) },
                                    onLongClick = { actionFor = ChatTarget.Group(row.group.groupId) to row.group.groupName },
                                )
                                is PinnedRow.User -> ConversationItem(
                                    conversation = row.conversation,
                                    isPinned = true,
                                    isMuted = row.conversation.counterpartId in mutedUsers,
                                    onClick = { navController.navigate("chat/${row.conversation.counterpartId}") },
                                    onLongClick = {
                                        actionFor = ChatTarget.User(row.conversation.counterpartId) to row.conversation.name
                                    },
                                )
                            }
                        }
                    }

                    if (otherGroups.isNotEmpty()) {
                        item {
                            Text(
                                text = "Group chats",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 8.dp),
                            )
                        }
                        items(otherGroups, key = { it.groupId }) { group ->
                            GroupItem(
                                group = group,
                                isMuted = isGroupMuted(group),
                                onClick = { openGroup(group) },
                                onLongClick = { actionFor = ChatTarget.Group(group.groupId) to group.groupName },
                            )
                        }
                        item {
                            Text(
                                text = "Messages",
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 8.dp),
                            )
                        }
                    }

                    itemsIndexed(otherConversations, key = { _, c -> c.counterpartId }) { index, conversation ->
                        ConversationItem(
                            conversation = conversation,
                            modifier = Modifier.staggerEnter(index),
                            isMuted = conversation.counterpartId in mutedUsers,
                            onClick = {
                                navController.navigate("chat/${conversation.counterpartId}")
                            },
                            onLongClick = { actionFor = ChatTarget.User(conversation.counterpartId) to conversation.name },
                        )
                    }

                    item {
                        Spacer(modifier = Modifier.height(16.dp))
                    }
                }
            }
        }
    }

    actionFor?.let { (target, title) ->
        val isPinned = target in pinned
        val isMuted = when (target) {
            is ChatTarget.User -> target.id in mutedUsers
            is ChatTarget.Group -> groups.find { it.groupId == target.id }?.let { myUid != null && myUid in it.mutedBy } == true
        }
        ConversationActionsSheet(
            title = title,
            isPinned = isPinned,
            isMuted = isMuted,
            onTogglePin = {
                actionFor = null
                // Da du 4 -> bao ngay, khong goi server (server van chan neu lech)
                if (!isPinned && pinned.size >= MAX_PINNED_CONVERSATIONS) {
                    messenger.show("You can pin up to $MAX_PINNED_CONVERSATIONS chats. Unpin one first.")
                } else {
                    messageViewModel.setPinned(target, !isPinned)
                }
            },
            onToggleMute = {
                actionFor = null
                messageViewModel.setConversationMuted(target, !isMuted)
            },
            onClearHistory = {
                actionFor = null
                clearConfirmFor = target to title
            },
            onDismiss = { actionFor = null },
        )
    }

    clearConfirmFor?.let { (target, title) ->
        ConfirmActionDialog(
            title = "Delete chat history?",
            text = "Messages in \"$title\" will be removed for you only. The other side will still see them.",
            confirmLabel = "Delete",
            onConfirm = {
                clearConfirmFor = null
                messageViewModel.clearHistory(target, inOpenChat = false)
            },
            onDismiss = { clearConfirmFor = null },
        )
    }
}

/** 1 dong trong muc "Pinned": nhom hoac hoi thoai 1-1 (giu thu tu ghim). */
private sealed interface PinnedRow {
    val key: String

    data class Group(val group: ChatGroupDto) : PinnedRow {
        override val key: String get() = "g:" + group.groupId
    }

    data class User(val conversation: ConversationUi) : PinnedRow {
        override val key: String get() = "u:" + conversation.counterpartId
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = 8.dp),
    )
}

/** Icon nho canh ten: 📌 da ghim · 🔕 da tat thong bao. */
@Composable
private fun ConversationBadges(isPinned: Boolean, isMuted: Boolean) {
    if (isMuted) {
        Icon(
            imageVector = Icons.Outlined.NotificationsOff,
            contentDescription = "Muted",
            tint = SkinTheme.colors.textSecondary,
            modifier = Modifier.size(14.dp),
        )
    }
    if (isPinned) {
        Icon(
            imageVector = Icons.Outlined.PushPin,
            contentDescription = "Pinned",
            tint = SkinTheme.colors.textSecondary,
            modifier = Modifier.size(14.dp),
        )
    }
}

/** 1 dong nhom chat: avatar nhom (icon nhom neu chua dat) + ten + so thanh vien. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun GroupItem(
    group: ChatGroupDto,
    onClick: () -> Unit,
    onLongClick: () -> Unit = {},
    isPinned: Boolean = false,
    isMuted: Boolean = false,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            // (2026-11-30) Nhan giu -> menu Ghim / Tat thong bao / Xoa lich su
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(50.dp)
                .clip(RoundedCornerShape(25.dp))
                .background(SkinTheme.colors.pill),
            contentAlignment = Alignment.Center,
        ) {
            if (!group.avatar.isNullOrBlank()) {
                // Avatar nhom da dat (doi trong sheet cai dat nhom)
                AsyncImage(
                    model = group.avatar,
                    contentDescription = "Group",
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                )
            } else {
                Icon(
                    imageVector = Icons.Outlined.Groups,
                    contentDescription = "Group",
                    tint = SkinTheme.colors.accent,
                    modifier = Modifier.size(28.dp),
                )
            }
        }

        Spacer(modifier = Modifier.width(12.dp))

        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = group.groupName,
                    style = MaterialTheme.typography.titleMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f, fill = false),
                )
                ConversationBadges(isPinned = isPinned, isMuted = isMuted)
            }
            Text(
                text = "${group.memberIds.size} members",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        SkinIcon(
            res = SkinTheme.icons.chevronRight,
            fallback = Icons.AutoMirrored.Outlined.ArrowForwardIos,
            contentDescription = "Open group",
            // Cung co + mau voi chevron dong chat 1-1 (truoc: khong size -> icon WebP
            // cua Snow phinh to, nhom to hon 1-1)
            tint = SkinTheme.colors.textSecondary,
            modifier = Modifier.size(SkinIconSize.Inline),
        )
    }
}

/**
 * Dialog tao nhom chat: dat ten + tick chon ban be (<=20 thanh vien
 * — server enforce, nguoi tao tu vao nhom).
 *
 * (2026-11-30) Gioi han chon [MAX_GROUP_SIZE] - 1 ban (nguoi tao chiem 1 cho) giong dialog
 * Invite friends: truoc day chon duoc het 20 ban -> nhom 21 nguoi, bam Create moi bi server
 * bao loi "at most 20 members".
 */
@Composable
private fun CreateGroupDialog(
    friends: List<FriendUi>,
    onCreate: (String, List<String>) -> Unit,
    onDismiss: () -> Unit,
) {
    var groupName by remember { mutableStateOf("") }
    val selected = remember { mutableStateListOf<String>() }
    val maxPick = MAX_GROUP_SIZE - 1

    SkinAlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SkinTheme.colors.surfaceVariant,
        title = {
            Text(text = "Create group chat", color = SkinTheme.colors.textPrimary, style = MaterialTheme.typography.titleLarge)
        },
        text = {
            Column {
                OutlinedTextField(
                    value = groupName,
                    onValueChange = { groupName = it.take(100) },
                    label = { Text("Group name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    // +1 = chinh minh (nguoi tao tu vao nhom)
                    text = "Pick members (${selected.size + 1}/$MAX_GROUP_SIZE including you)",
                    color = SkinTheme.colors.textSecondary,
                    style = MaterialTheme.typography.labelMedium,
                )
                if (friends.isEmpty()) {
                    Text(
                        text = "No friends yet — add a friend first!",
                        color = SkinTheme.colors.textSecondary,
                        modifier = Modifier.padding(vertical = 8.dp),
                    )
                }
                LazyColumn(modifier = Modifier.heightIn(max = 240.dp)) {
                    items(friends) { friend ->
                        val checked = selected.contains(friend.id)
                        val canSelectMore = selected.size < maxPick
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = checked || canSelectMore) {
                                    if (checked) selected.remove(friend.id) else selected.add(friend.id)
                                }
                                .padding(vertical = 4.dp),
                        ) {
                            Checkbox(
                                checked = checked,
                                enabled = checked || canSelectMore,
                                onCheckedChange = { isChecked ->
                                    if (isChecked) selected.add(friend.id) else selected.remove(friend.id)
                                },
                            )
                            Text(
                                text = friend.name,
                                color = SkinTheme.colors.textPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onCreate(groupName.trim(), selected.toList()) },
                enabled = groupName.isNotBlank() && selected.isNotEmpty(),
            ) {
                Text(text = "Create", color = SkinTheme.colors.accent, style = MaterialTheme.typography.labelLarge)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(text = "Cancel", color = SkinTheme.colors.textPrimary)
            }
        },
    )
}

@RequiresApi(Build.VERSION_CODES.O)
@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun ConversationItem(
    conversation: ConversationUi,
    modifier: Modifier = Modifier,
    onClick: () -> Unit = {},
    // (2026-11-30) Nhan giu -> menu Ghim / Tat thong bao / Xoa lich su
    onLongClick: () -> Unit = {},
    isPinned: Boolean = false,
    isMuted: Boolean = false,
) {
    val interaction = remember { MutableInteractionSource() }
    Card(
        modifier = modifier
            .fillMaxWidth()
            .pressScale(interaction, pressedScale = 0.98f)
            .clip(SkinTheme.shapes.input)
            .combinedClickable(
                interactionSource = interaction,
                indication = LocalIndication.current,
                onClick = onClick,
                onLongClick = onLongClick,
            ),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
        colors = CardDefaults.cardColors(containerColor = Color.Transparent),
        shape = SkinTheme.shapes.input,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Avatar — vien VANG khi co tin chua doc (DESIGN 7.8)
            Circle(
                imageSetting = ImageSetting(
                    imageUrl = avatarOrDefault(conversation.avatar, conversation.name),
                    contentDescription = "Profile picture",
                ),
                gap = if (conversation.unread) 3.dp else 0.dp,
                outerSize = 50.dp,
                backgroundColor = SkinTheme.colors.pill,
                borderColor = if (conversation.unread) SkinTheme.colors.accent else SkinTheme.colors.pill,
                onClick = onClick,
            )

            Spacer(modifier = Modifier.width(12.dp))

            // Message content
            Column(
                modifier = Modifier.weight(1f),
            ) {
                // Sender name and time
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = conversation.name,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    ConversationBadges(isPinned = isPinned, isMuted = isMuted)

                    Spacer(Modifier.weight(1f))

                    // Ban moi ket chua co tin nhan (sendTime rong) -> khong hien gio
                    // (formatTime se fallback "Now" gay hieu nham la co tin moi)
                    if (conversation.sendTime.isNotBlank()) {
                        Text(
                            text = formatTime(conversation.sendTime),
                            style = MaterialTheme.typography.bodySmall,
                            color = if (conversation.unread) SkinTheme.colors.badge else SkinTheme.colors.textSecondary,
                        )
                    }
                }

                Spacer(modifier = Modifier.height(4.dp))

                // Message preview
                Text(
                    text = conversation.preview,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (conversation.unread) {
                        MaterialTheme.colorScheme.onBackground
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    fontWeight = if (conversation.unread) FontWeight.SemiBold else FontWeight.Normal,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Spacer(modifier = Modifier.width(8.dp))

            // Chua doc = cham vang (badge) thay chevron; da doc = chevron chim.
            // Chevron trang tri -> contentDescription null (Card da co onClick).
            if (conversation.unread) {
                Box(
                    modifier = Modifier
                        .size(12.dp)
                        .popOnChange(conversation.unread)
                        .background(SkinTheme.colors.badge, CircleShape)
                        .semantics { contentDescription = "Unread" },
                )
            } else {
                SkinIcon(
                    res = SkinTheme.icons.chevronRight,
                    fallback = Icons.AutoMirrored.Outlined.ArrowForwardIos,
                    contentDescription = null,
                    tint = SkinTheme.colors.textSecondary,
                    modifier = Modifier.size(SkinIconSize.Inline),
                )
            }
        }
    }
}

/**
 * Parse thoi gian server (ISO UTC dang ...Z) ve gio may; fallback
 * LocalDateTime thuan cho du lieu cu.
 */
@RequiresApi(Build.VERSION_CODES.O)
internal fun parseServerTime(iso: String): LocalDateTime? = try {
    Instant.parse(iso).atZone(ZoneId.systemDefault()).toLocalDateTime()
} catch (_: Exception) {
    try {
        LocalDateTime.parse(iso)
    } catch (_: Exception) {
        null
    }
}

@RequiresApi(Build.VERSION_CODES.O)
fun formatTime(timeString: String): String {
    val time = parseServerTime(timeString) ?: return "Now"
    val now = LocalDateTime.now()

    return when {
        time.toLocalDate() == now.toLocalDate() -> {
            time.format(DateTimeFormatter.ofPattern("HH:mm"))
        }

        time.toLocalDate() == now.toLocalDate().minusDays(1) -> {
            "Yesterday"
        }

        time.year == now.year -> {
            time.format(DateTimeFormatter.ofPattern("MMM d"))
        }

        else -> {
            time.format(DateTimeFormatter.ofPattern("yyyy MMM d"))
        }
    }
}
