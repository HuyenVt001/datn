package com.example.snapget.feature.message

import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavController
import com.example.snapget.core.common.LoadStatus
import com.example.snapget.core.designsystem.component.feedback.rememberMessenger
import com.example.snapget.core.designsystem.skin.SkinLoading
import com.example.snapget.core.designsystem.skin.skinChatWallpaper
import com.example.snapget.core.network.dto.MessageDto
import com.example.snapget.core.util.copyUriToCacheFile
import com.example.snapget.feature.message.data.ChatTarget
import kotlinx.coroutines.delay

/**
 * Chat NHOM (<=20 thanh vien) — dung chung MessageBubble/ChatInputPill voi chat 1-1.
 * Ten nguoi gui resolve tu danh sach ban be (khong phai ban -> "Snapget user").
 * Tin moi: poll DELTA nhu chat 1-1 (ThreadPollingEffect, 2026-12-01).
 */
@RequiresApi(Build.VERSION_CODES.O)
@Composable
fun GroupChatScreen(
    navController: NavController,
    groupId: String,
    groupName: String,
    messageViewModel: MessageViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val messenger = rememberMessenger()
    val thread by messageViewModel.thread.collectAsState()
    val threadStatus by messageViewModel.threadStatus.collectAsState()
    val friendsById by messageViewModel.friendsById.collectAsState()
    val sendError by messageViewModel.sendError.collectAsState()
    val sendingMedia by messageViewModel.sendingMedia.collectAsState()
    val groupDetail by messageViewModel.groupDetail.collectAsState()
    val groupBusy by messageViewModel.groupBusy.collectAsState()
    val leftGroup by messageViewModel.leftGroup.collectAsState()
    val myUid = messageViewModel.myUid

    val listState = rememberLazyListState()
    // rememberSaveable: xoay man / app bi kill khong mat chu dang go (2026-11-15)
    var messageText by rememberSaveable { mutableStateOf("") }

    // Sheet cai dat nhom (mo tu nut ⋯ tren header)
    var showGroupSettings by remember { mutableStateOf(false) }

    // Xem media full-screen (bam anh trong chat) — Pair(url, isVideo)
    var viewerMedia by remember { mutableStateOf<Pair<String, Boolean>?>(null) }

    // Tin nhan dang duoc long-press -> menu reaction + Reply
    var actionTarget by remember { mutableStateOf<MessageDto?>(null) }

    // Tin dang CHON sau khi nhan giu -> icon ↩ hien ben canh bubble (cham tin de bo chon)
    var selectedMessageId by remember { mutableStateOf<String?>(null) }

    // Tin nhan dang duoc TRICH DAN de reply (thanh "Replying to" tren o nhap)
    var replyTarget by remember { mutableStateOf<MessageDto?>(null) }

    // ==== (2026-11-30) Tim kiem / xem anh / thu hoi (xoa lich su + xoa nhom nam trong sheet cai dat) ====
    val target = remember(groupId) { ChatTarget.Group(groupId) }
    var searchMode by rememberSaveable { mutableStateOf(false) }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    val searchResults by messageViewModel.searchResults.collectAsState()
    val searchStatus by messageViewModel.searchStatus.collectAsState()
    val jumpTo by messageViewModel.jumpTo.collectAsState()
    val jumping by messageViewModel.jumping.collectAsState()
    var highlightedId by remember { mutableStateOf<String?>(null) }
    var showGallery by remember { mutableStateOf(false) }
    val media by messageViewModel.media.collectAsState()
    val mediaStatus by messageViewModel.mediaStatus.collectAsState()
    var unsendTarget by remember { mutableStateOf<MessageDto?>(null) }
    val closeSearch: () -> Unit = {
        searchMode = false
        searchQuery = ""
        messageViewModel.clearSearch()
    }
    val senderNameOf: (String) -> String = { uid ->
        if (uid == myUid) "You" else friendsById[uid]?.name ?: "Snapget user"
    }

    // Chon anh tu thu vien -> upload -> gui tin PHOTO vao nhom
    val photoPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent(),
    ) { uri ->
        uri?.let { copyUriToCacheFile(context, it, "chat") }?.let { file ->
            messageViewModel.sendMedia(null, groupId, file, "image/jpeg", "PHOTO")
        }
    }

    // Ghi am -> upload -> gui tin VOICE vao nhom
    val voiceRecorder = rememberVoiceRecorder { file ->
        messageViewModel.sendMedia(null, groupId, file, "audio/mp4", "VOICE")
    }

    // Chon anh tu thu vien -> upload -> PATCH lam avatar NHOM (tu sheet cai dat)
    val groupAvatarPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent(),
    ) { uri ->
        uri?.let { copyUriToCacheFile(context, it, "group_avatar") }?.let { file ->
            messageViewModel.changeGroupAvatar(groupId, file)
        }
    }

    // Lan dau: tai ban be (resolve ten — chi khi chua co) + detail nhom (ten/avatar/
    // thanh vien cho sheet cai dat) + trang 1 cua thread nhom
    LaunchedEffect(groupId) {
        messageViewModel.loadFriendsIfNeeded()
        messageViewModel.loadGroupDetail(groupId)
        messageViewModel.refreshGroupThread(groupId, showLoading = true)
    }
    // (2026-12-01) Sau do poll DELTA: 10s/lan khi o foreground + ngay khi co push tin nhan nhom
    ThreadPollingEffect(ChatTarget.Group(groupId)) {
        messageViewModel.pollThread(ChatTarget.Group(groupId))
    }

    // Roi nhom thanh cong -> thoat man chat (MessageScreen tu refresh khi quay lai)
    LaunchedEffect(leftGroup) {
        if (leftGroup) {
            navController.navigateUp()
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            messageViewModel.clearThread()
            messageViewModel.clearGroupState()
        }
    }

    LaunchedEffect(sendError) {
        sendError?.let {
            messenger.show(it)
            messageViewModel.clearSendError()
        }
    }

    val listPositioned = AutoScrollToBottom(
        listState = listState,
        itemCount = thread.size,
        newestKey = thread.lastOrNull()?.messageId,
        // (2026-12-01) Gui tin xong -> luon cuon toi tin vua gui
        newestIsMine = thread.lastOrNull()?.senderId == myUid,
    )
    // (2026-12-01) Keo danh sach -> an hang icon cua tin dang chon
    DismissSelectionOnDrag(listState) { selectedMessageId = null }
    // (2026-11-30) Ban phim mo khi dang o cuoi hoi thoai -> giu tin moi nhat tren ban phim
    ScrollToBottomWhenKeyboardOpens(listState = listState, itemCount = thread.size)

    BackHandler(enabled = searchMode, onBack = closeSearch)

    LaunchedEffect(jumpTo) {
        val id = jumpTo ?: return@LaunchedEffect
        val index = messageViewModel.thread.value.indexOfFirst { it.messageId == id }
        if (index >= 0) {
            listState.animateScrollToItem(index)
            highlightedId = id
        }
        messageViewModel.consumeJump()
    }
    LaunchedEffect(highlightedId) {
        if (highlightedId != null) {
            delay(2000)
            highlightedId = null
        }
    }

    Scaffold(
        // Skin v2: nen trong suot -> thay backdrop cua skin (Navigation.kt)
        containerColor = Color.Transparent,
        // imePadding: ban phim mo -> thanh nhap noi len tren ban phim
        // Skin v2: hoa van particle + lop diu nen, ve TRUOC imePadding de phu ca man
        modifier = Modifier.skinChatWallpaper().imePadding(),
        topBar = {
            if (searchMode) {
                ChatSearchTopBar(
                    query = searchQuery,
                    onQueryChange = {
                        searchQuery = it
                        messageViewModel.search(target, it)
                    },
                    onClose = closeSearch,
                )
            } else {
                GroupChatTopBar(
                    navController = navController,
                    // Ten tu detail (cap nhat ngay sau khi doi ten); nav arg lam fallback
                    groupName = groupDetail?.groupName ?: groupName,
                    groupAvatar = groupDetail?.avatar,
                    memberCount = groupDetail?.memberIds?.size,
                    onSettingsClick = {
                        // Refresh detail truoc khi mo sheet (thanh vien co the vua doi)
                        messageViewModel.loadGroupDetail(groupId)
                        showGroupSettings = true
                    },
                )
            }
        },
        bottomBar = {
            if (!searchMode) {
                ChatInputPill(
                    messageText = messageText,
                    onTextChange = { messageText = it },
                    onSend = {
                        val draft = messageText
                        val draftReply = replyTarget
                        messageViewModel.sendGroupMessage(
                            groupId,
                            messageText,
                            replyToId = replyTarget?.messageId,
                            // (2026-11-30) Gui loi -> tra lai chu + reply nhu chat 1-1 (neu chua go gi moi).
                            // Truoc day o nhap bi xoa ngay, gui loi la mat chu.
                            onFailed = {
                                if (messageText.isEmpty()) {
                                    messageText = draft
                                    replyTarget = draftReply
                                }
                            },
                        )
                        messageText = ""
                        replyTarget = null
                    },
                    modifier = Modifier.padding(bottom = 15.dp),
                    onPhotoClick = { photoPicker.launch("image/*") },
                    onStickerSend = { url ->
                        messageViewModel.sendGroupMessage(groupId, url, messageType = "STICKER")
                    },
                    voiceRecorder = voiceRecorder,
                    isSendingMedia = sendingMedia,
                    replyingTo = replyTarget,
                    replyingToName = when {
                        replyTarget?.senderId == myUid -> "yourself"
                        else -> replyTarget?.let { friendsById[it.senderId]?.name } ?: "Snapget user"
                    },
                    onCancelReply = { replyTarget = null },
                )
            }
        },
    ) { paddingValues ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                // (2026-12-01) Cham ra ngoai (vung trong, khong trung bubble/nut) -> an hang icon
                .dismissOnOutsideTap(enabled = selectedMessageId != null) { selectedMessageId = null },
        ) {
            when {
                threadStatus is LoadStatus.Loading && thread.isEmpty() -> {
                    SkinLoading(
                        modifier = Modifier.align(Alignment.Center),
                        fallbackColor = MaterialTheme.colorScheme.onBackground,
                    )
                }

                thread.isEmpty() -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text(
                            text = "No messages yet",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = if (threadStatus is LoadStatus.Error) {
                                (threadStatus as LoadStatus.Error).error
                            } else {
                                "Send the first message to the group!"
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                else -> {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxSize()
                            // (2026-12-01) An toi khi da dat o tin moi nhat — mo chat la thay ngay cuoi hoi thoai
                            .alpha(if (listPositioned) 1f else 0f)
                            .padding(horizontal = 16.dp),
                        state = listState,
                        contentPadding = PaddingValues(vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        itemsIndexed(thread) { index, message ->
                            val isFromCurrentUser = message.senderId == myUid
                            val previousMessage = if (index > 0) thread[index - 1] else null
                            val nextMessage = if (index < thread.size - 1) thread[index + 1] else null

                            val sender = friendsById[message.senderId]
                            val showAvatar = shouldShowAvatar(
                                currentMessage = message,
                                nextMessage = nextMessage,
                                isFromCurrentUser = isFromCurrentUser,
                            )
                            val isNewSenderGroup = isNewSenderGroup(message, previousMessage)

                            Column {
                                if (isNewSenderGroup) {
                                    Spacer(modifier = Modifier.height(16.dp))
                                }

                                MessageBubble(
                                    message = message,
                                    isFromCurrentUser = isFromCurrentUser,
                                    senderName = if (isFromCurrentUser) {
                                        "You"
                                    } else {
                                        sender?.name ?: "Snapget user"
                                    },
                                    senderAvatar = sender?.avatar.orEmpty(),
                                    showAvatar = showAvatar,
                                    isFirstInGroup = isNewSenderGroup,
                                    onMediaClick = { url, isVideo -> viewerMedia = url to isVideo },
                                    // Nhan giu -> hien hang icon 😊|↩ ben canh tin
                                    onLongPress = { selectedMessageId = message.messageId },
                                    isSelected = selectedMessageId == message.messageId,
                                    onSelect = { selectedMessageId = null },
                                    onReactClick = { actionTarget = message },
                                    onReplyClick = {
                                        replyTarget = message
                                        selectedMessageId = null
                                    },
                                    onUnsendClick = if (canUnsend(message, myUid, System.currentTimeMillis())) {
                                        {
                                            unsendTarget = message
                                            selectedMessageId = null
                                        }
                                    } else {
                                        null
                                    },
                                    isHighlighted = highlightedId == message.messageId,
                                )
                            }
                        }
                    }
                }
            }

            if (jumping) {
                SkinLoading(modifier = Modifier.align(Alignment.Center), size = 36.dp)
            }

            if (searchMode) {
                SearchResultsPanel(
                    query = searchQuery,
                    status = searchStatus,
                    results = searchResults,
                    senderName = senderNameOf,
                    onPick = { hit ->
                        closeSearch()
                        messageViewModel.jumpToMessage(target, hit.message.messageId, hit.indexFromEnd)
                    },
                )
            }
        }
    }

    if (showGallery) {
        MediaGallerySheet(
            status = mediaStatus,
            items = media,
            onOpen = { item ->
                showGallery = false
                viewerMedia = item.url to item.isVideo
            },
            onDismiss = { showGallery = false },
        )
    }

    unsendTarget?.let { message ->
        ConfirmActionDialog(
            title = "Unsend message?",
            text = "This message will be removed for everyone in the group.",
            confirmLabel = "Unsend",
            onConfirm = {
                unsendTarget = null
                messageViewModel.unsendMessage(message.messageId)
            },
            onDismiss = { unsendTarget = null },
        )
    }

    // Xem anh/video full-screen (khong bi crop vuong nhu trong bubble)
    viewerMedia?.let { (url, isVideo) ->
        MediaViewerDialog(url = url, isVideo = isVideo, onDismiss = { viewerMedia = null })
    }

    // Bam 😊 tren hang icon -> bang emoji tha reaction (tha lai cung emoji = go)
    actionTarget?.let { message ->
        ReactionPickerDialog(
            onPick = { emoji ->
                messageViewModel.reactToMessage(message.messageId, emoji)
                actionTarget = null
                selectedMessageId = null
            },
            onDismiss = { actionTarget = null },
        )
    }

    // Sheet cai dat nhom (⋯): doi avatar/ten, moi/xoa thanh vien, mute, roi nhom
    if (showGroupSettings) {
        groupDetail?.let { detail ->
            GroupSettingsSheet(
                detail = detail,
                myUid = myUid,
                friends = friendsById.values.toList(),
                busy = groupBusy,
                onRename = { newName -> messageViewModel.renameGroup(groupId, newName) },
                onPickAvatar = { groupAvatarPicker.launch("image/*") },
                onInvite = { memberIds -> messageViewModel.addGroupMembers(groupId, memberIds) },
                onRemoveMember = { member ->
                    messageViewModel.removeGroupMember(groupId, member.uid)
                },
                onMuteChange = { muted -> messageViewModel.setGroupMuted(groupId, muted) },
                onLeave = { messageViewModel.leaveGroup(groupId) },
                onClearHistory = {
                    showGroupSettings = false
                    messageViewModel.clearHistory(target, inOpenChat = true)
                },
                onDeleteGroup = { messageViewModel.deleteGroup(groupId) },
                // (2026-12-01) Tim kiem + anh & video chuyen tu top bar vao sheet
                onSearch = {
                    showGroupSettings = false
                    searchMode = true
                },
                onGallery = {
                    showGroupSettings = false
                    showGallery = true
                    messageViewModel.loadMedia(target)
                },
                onDismiss = { showGroupSettings = false },
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun GroupChatTopBar(
    navController: NavController,
    groupName: String,
    groupAvatar: String? = null,
    memberCount: Int? = null,
    onSettingsClick: () -> Unit = {},
) {
    TopAppBar(
        title = {
            // Avatar nhom + ten sat nut back (2026-11-16 — giong topbar chat 1-1)
            Row(verticalAlignment = Alignment.CenterVertically) {
                GroupAvatarCircle(avatar = groupAvatar, size = 40.dp, iconSize = 22.dp)
                Spacer(modifier = Modifier.width(12.dp))
                Column {
                    Text(
                        text = groupName,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = memberCount?.let { "$it members" } ?: "Group chat",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        },
        navigationIcon = {
            IconButton(onClick = { navController.navigateUp() }) {
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                    contentDescription = "Back",
                )
            }
        },
        actions = {
            // ⋯ mo sheet cai dat nhom (doi ten/avatar, thanh vien, mute, roi nhom)
            IconButton(onClick = onSettingsClick) {
                Icon(
                    imageVector = Icons.Outlined.MoreVert,
                    contentDescription = "Group settings",
                )
            }
        },
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.surface,
            titleContentColor = MaterialTheme.colorScheme.onSurface,
        ),
    )
}
