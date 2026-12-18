package com.example.snapget.feature.message

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.snapget.core.common.LoadStatus
import com.example.snapget.core.model.FriendUi
import com.example.snapget.core.network.dto.ChatGroupDetailDto
import com.example.snapget.core.network.dto.ChatGroupDto
import com.example.snapget.core.network.dto.ConversationMediaDto
import com.example.snapget.core.network.dto.MessageDto
import com.example.snapget.core.network.dto.MessageSearchHitDto
import com.example.snapget.core.network.serverMessage
import com.example.snapget.feature.friends.data.FriendsRepository
import com.example.snapget.feature.message.data.ChatTarget
import com.example.snapget.feature.message.data.MessageRepository
import com.example.snapget.feature.profile.data.ProfileRepository
import com.google.firebase.auth.FirebaseAuth
import dagger.hilt.android.lifecycle.HiltViewModel
import java.io.File
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import retrofit2.HttpException

/** 1 dong hoi thoai da resolve ten/avatar (ban be, hoac ho so cong khai neu da huy ket ban). */
data class ConversationUi(
    val counterpartId: String,
    val name: String,
    val avatar: String,
    val preview: String,
    val sendTime: String,
    val unread: Boolean,
)

/**
 * (2026-12-15) Nguoi dang chat 1-1. [isFriend] = false (da huy ket ban) -> hoi thoai CHI XEM:
 * van hien ten/avatar + tin cu, an o nhap / reply / reaction / thu hoi.
 */
data class ChatPeer(
    val name: String,
    val avatar: String,
    val isFriend: Boolean,
)

/**
 * ViewModel cua feature message — thay phan message trong MainViewModel (god-VM).
 * Nguon du lieu: API /messages. Tin moi: mo man tai trang 1 ([refreshThread]), sau do
 * POLL DELTA ([pollThread] ~10s/lan + ngay khi co push FCM) — chi lay tin moi / vua sua
 * tu cursor, khong tai lai ca trang (2026-12-01).
 */
@HiltViewModel
class MessageViewModel @Inject constructor(
    private val messageRepository: MessageRepository,
    private val friendsRepository: FriendsRepository,
    private val profileRepository: ProfileRepository,
    private val auth: FirebaseAuth,
) : ViewModel() {

    val myUid: String? get() = auth.currentUser?.uid

    /** Ban be (uid -> ten/avatar) de resolve nguoi trong hoi thoai. */
    private val _friendsById = MutableStateFlow<Map<String, FriendUi>>(emptyMap())
    val friendsById: StateFlow<Map<String, FriendUi>> = _friendsById.asStateFlow()

    /** Nguoi dang chat 1-1 (null = chua tai xong). */
    private val _chatPeer = MutableStateFlow<ChatPeer?>(null)
    val chatPeer: StateFlow<ChatPeer?> = _chatPeer.asStateFlow()
    private var chatPeerJob: Job? = null

    /** Ho so nguoi KHONG con la ban be (uid -> ten/avatar) — tranh goi lai moi lan lam moi ngam. */
    private val formerFriends = mutableMapOf<String, FriendUi>()

    private val _conversations = MutableStateFlow<List<ConversationUi>>(emptyList())
    val conversations: StateFlow<List<ConversationUi>> = _conversations.asStateFlow()

    private val _conversationsStatus = MutableStateFlow<LoadStatus>(LoadStatus.Init())
    val conversationsStatus: StateFlow<LoadStatus> = _conversationsStatus.asStateFlow()

    /** Thread 1-1 dang mo (cu -> moi). */
    private val _thread = MutableStateFlow<List<MessageDto>>(emptyList())
    val thread: StateFlow<List<MessageDto>> = _thread.asStateFlow()

    private val _threadStatus = MutableStateFlow<LoadStatus>(LoadStatus.Init())
    val threadStatus: StateFlow<LoadStatus> = _threadStatus.asStateFlow()

    /** Loi gui tin gan nhat (UI hien Toast roi goi clearSendError). */
    private val _sendError = MutableStateFlow<String?>(null)
    val sendError: StateFlow<String?> = _sendError.asStateFlow()

    /** Nhom chat cua minh (section "Nhom" tren man Messages). */
    private val _groups = MutableStateFlow<List<ChatGroupDto>>(emptyList())
    val groups: StateFlow<List<ChatGroupDto>> = _groups.asStateFlow()

    /** Dang upload media (anh/voice) — UI hien spinner tren thanh nhap. */
    private val _sendingMedia = MutableStateFlow(false)
    val sendingMedia: StateFlow<Boolean> = _sendingMedia.asStateFlow()

    /** Chi tiet nhom dang mo (ten/avatar/thanh vien) — cho sheet cai dat nhom. */
    private val _groupDetail = MutableStateFlow<ChatGroupDetailDto?>(null)
    val groupDetail: StateFlow<ChatGroupDetailDto?> = _groupDetail.asStateFlow()

    // ==== (2026-11-30) Ghim / tat thong bao / tim kiem / xem anh ====

    /** Hoi thoai ghim (nguoi + nhom) theo thu tu ghim — toi da 4 (server enforce). */
    private val _pinned = MutableStateFlow<List<ChatTarget>>(emptyList())
    val pinned: StateFlow<List<ChatTarget>> = _pinned.asStateFlow()

    /** uid ban be da tat thong bao chat 1-1 (nhom: ChatGroupDto.mutedBy). */
    private val _mutedUsers = MutableStateFlow<Set<String>>(emptySet())
    val mutedUsers: StateFlow<Set<String>> = _mutedUsers.asStateFlow()

    /** Ket qua tim kiem trong hoi thoai dang mo (moi nhat truoc). */
    private val _searchResults = MutableStateFlow<List<MessageSearchHitDto>>(emptyList())
    val searchResults: StateFlow<List<MessageSearchHitDto>> = _searchResults.asStateFlow()

    private val _searchStatus = MutableStateFlow<LoadStatus>(LoadStatus.Init())
    val searchStatus: StateFlow<LoadStatus> = _searchStatus.asStateFlow()
    private var searchJob: Job? = null

    /** Anh/video cua hoi thoai dang mo (luoi "Photos & videos"). */
    private val _media = MutableStateFlow<List<ConversationMediaDto>>(emptyList())
    val media: StateFlow<List<ConversationMediaDto>> = _media.asStateFlow()

    private val _mediaStatus = MutableStateFlow<LoadStatus>(LoadStatus.Init())
    val mediaStatus: StateFlow<LoadStatus> = _mediaStatus.asStateFlow()

    /** messageId man chat can CUON TOI + lam noi bat (sau khi bam ket qua tim kiem). */
    private val _jumpTo = MutableStateFlow<String?>(null)
    val jumpTo: StateFlow<String?> = _jumpTo.asStateFlow()

    /** Dang tai them tin cu de nhay toi ket qua tim kiem. */
    private val _jumping = MutableStateFlow(false)
    val jumping: StateFlow<Boolean> = _jumping.asStateFlow()

    /** Dang goi API sua nhom (doi ten/avatar/thanh vien/mute) — sheet khoa nut + spinner. */
    private val _groupBusy = MutableStateFlow(false)
    val groupBusy: StateFlow<Boolean> = _groupBusy.asStateFlow()

    /** true sau khi ROI NHOM thanh cong — GroupChatScreen quan sat de thoat man chat. */
    private val _leftGroup = MutableStateFlow(false)
    val leftGroup: StateFlow<Boolean> = _leftGroup.asStateFlow()

    /**
     * Tai danh sach hoi thoai + ban be (goi khi mo man Messages).
     * (2026-12-01) [silent] = lam moi ngam (co push tin moi / quay lai app / dinh ky): khong bat
     * spinner keo-de-refresh, loi thi giu danh sach cu.
     */
    fun loadConversations(silent: Boolean = false) {
        viewModelScope.launch {
            if (!silent) _conversationsStatus.value = LoadStatus.Loading()
            try {
                // Ban be truoc de co ten/avatar (nhan tin chi voi ban be)
                val friends = fetchFriends()

                val uid = myUid
                val summaries = messageRepository.getConversations()
                // (2026-12-15) Da huy ket ban -> khong co trong danh sach ban be: lay ten/avatar tu
                // ho so cong khai (truoc day hien "Snapget user" + avatar trong)
                if (!silent) formerFriends.clear()
                val others = coroutineScope {
                    summaries.map { it.counterpartId }
                        .filter { it !in friends }
                        .map { id -> async { id to fetchFormerFriend(id) } }
                        .awaitAll()
                        .toMap()
                }
                val withMessages = summaries.map { convo ->
                    val friend = friends[convo.counterpartId] ?: others[convo.counterpartId]
                    val last = convo.lastMessage
                    ConversationUi(
                        counterpartId = convo.counterpartId,
                        name = friend?.name ?: "Snapget user",
                        avatar = friend?.avatar.orEmpty(),
                        preview = previewOf(last),
                        sendTime = last.sendTime,
                        // Chua doc = tin cuoi gui DEN minh va chua seen
                        unread = last.receiverId == uid && !last.isSeen,
                    )
                }

                // Ban be CHUA co hoi thoai van phai co khung chat (fix 2026-08-03):
                // truoc day man Messages chi hien /messages/conversations (can >=1 tin)
                // -> vua ket ban xong khong co loi vao nao de nhan tin nguoi moi.
                // Them ho vao cuoi danh sach voi moi "Say hi", bam vao mo chat nhu thuong.
                val talkedTo = withMessages.mapTo(mutableSetOf()) { it.counterpartId }
                val newFriends = friends.values
                    .filter { it.id !in talkedTo }
                    .sortedBy { it.name.lowercase() }
                    .map { friend ->
                        ConversationUi(
                            counterpartId = friend.id,
                            name = friend.name,
                            avatar = friend.avatar,
                            preview = "Say hi to your new friend! 👋",
                            sendTime = "", // chua co tin nhan -> UI an gio
                            unread = false,
                        )
                    }
                _conversations.value = withMessages + newFriends
                _conversationsStatus.value = LoadStatus.Success()
            } catch (e: Exception) {
                // Lam moi ngam ma loi (mat mang thoang qua) -> giu danh sach dang hien, khong bao
                if (!silent || _conversations.value.isEmpty()) {
                    _conversationsStatus.value = LoadStatus.Error(e.serverMessage("Couldn't load conversations."))
                }
            }
        }
    }

    /**
     * Tai/lam moi thread voi 1 nguoi. [showLoading] = true chi o lan dau
     * (cac lan polling sau im lang de UI khong nhay spinner).
     */
    fun refreshThread(friendUid: String, showLoading: Boolean = false) {
        viewModelScope.launch {
            pollMutex.withLock {
                if (showLoading) _threadStatus.value = LoadStatus.Loading()
                try {
                    loadFirstPage(ChatTarget.User(friendUid))
                    _threadStatus.value = LoadStatus.Success()
                } catch (e: Exception) {
                    if (showLoading) {
                        _threadStatus.value = LoadStatus.Error(e.serverMessage("Couldn't load messages."))
                    }
                    // Polling loi (mat mang thoang qua) -> giu thread cu, khong bao
                }
            }
        }
    }

    // ==== Poll delta (2026-12-01) ====

    /**
     * Hoi thoai + cursor cua lan poll delta ke tiep. Doi hoi thoai / tai lai trang 1 -> dat lai.
     * Chi doc/ghi trong [pollMutex] nen khong can dong bo them.
     */
    private var deltaTarget: ChatTarget? = null
    private var deltaCursor: String? = null

    /**
     * Xep hang cac lan tai thread: vong poll 10s, push FCM va tai trang 1 co the trung nhau —
     * chay song song thi 2 lan cung doc cursor cu va ghi de thread cua nhau.
     */
    private val pollMutex = Mutex()

    /**
     * Poll DELTA hoi thoai dang mo: chi lay tin moi + tin vua bi sua (seen / reaction / thu hoi)
     * tu cursor roi upsert theo messageId. Goi tu vong poll cua man chat va khi co push FCM.
     *
     * Chua tai trang 1 cho hoi thoai nay (hoac lan truoc loi) -> tai trang 1. Server bao
     * truncated (qua nhieu thay doi) -> cung tai lai trang 1.
     */
    fun pollThread(target: ChatTarget) {
        viewModelScope.launch {
            pollMutex.withLock {
                // Lan tai dau chua chay / dang chay (spinner) -> de refreshThread lo, tranh tai 2 lan
                val status = _threadStatus.value
                if (status is LoadStatus.Init || status is LoadStatus.Loading) return@withLock
                try {
                    val cursor = deltaCursor
                    if (deltaTarget != target || cursor == null || _threadStatus.value is LoadStatus.Error) {
                        loadFirstPage(target)
                        _threadStatus.value = LoadStatus.Success()
                        return@withLock
                    }
                    val changes = messageRepository.getChanges(target, cursor)
                    if (changes.truncated) {
                        loadFirstPage(target)
                        return@withLock
                    }
                    _thread.value = applyChanges(_thread.value, changes.items)
                    deltaCursor = changes.cursor
                    if (target is ChatTarget.User) markUnseenAsSeen(changes.items)
                } catch (e: Exception) {
                    if (target is ChatTarget.Group) handleGroupGone(e)
                    // Loi mang thoang qua -> giu thread + cursor, lan poll sau thu lai
                }
            }
        }
    }

    /** Tai trang 1 (50 tin moi nhat), gop voi thread hien tai, dat cursor delta. Nem loi. */
    private suspend fun loadFirstPage(target: ChatTarget) {
        val messages = when (target) {
            is ChatTarget.User -> messageRepository.getThread(target.id)
            is ChatTarget.Group -> messageRepository.getGroupThread(target.id)
        }
        _thread.value = mergeThread(messages)
        deltaTarget = target
        // Moc thay doi moi nhat da thay; hoi thoai trong -> tu dau (delta cung chi tra vai tin)
        deltaCursor = newestChangeStamp(_thread.value) ?: EPOCH_ISO
        if (target is ChatTarget.User) markUnseenAsSeen(messages)
    }

    /**
     * (2026-11-30) 404 = nhom da bi xoa, 403 = minh bi xoa khoi nhom -> thoat man chat.
     * Tra ve true neu da xu ly.
     */
    private fun handleGroupGone(e: Exception): Boolean {
        if (e is HttpException && (e.code() == 404 || e.code() == 403)) {
            if (!_leftGroup.value) {
                _sendError.value = "This group is no longer available."
                _leftGroup.value = true
                loadGroups()
            }
            return true
        }
        return false
    }

    /**
     * Gop ket qua poll voi thread hien tai: GIU LAI tin local chua co trong response
     * (tin vua gui xong nhung snapshot cua poll chup TRUOC do — thieu buoc nay thi
     * tin vua gui "bien mat" ~5s roi hien lai, user tuong gui loi va gui lai).
     *
     * CHI giu tin local MOI HON tin moi nhat cua server: thread >50 tin thi tin cu
     * rot khoi trang 1 cua server — khong loc theo sendTime thi tin CU nhat bi
     * append nguoc xuong CUOI thread (sai thu tu + auto-scroll nhay ve tin cu).
     */
    private fun mergeThread(server: List<MessageDto>): List<MessageDto> {
        val serverIds = server.mapTo(mutableSetOf()) { it.messageId }
        val newestServerTime = server.lastOrNull()?.sendTime ?: "" // server tra cu -> moi
        val oldestServerTime = server.firstOrNull()?.sendTime ?: ""
        val localOnly = _thread.value.filter {
            it.messageId !in serverIds && it.sendTime > newestServerTime
        }
        // (2026-11-30) Tin CU HON trang 1 da tai them (nhay toi ket qua tim kiem): giu lai,
        // neu khong poll 5s ke tiep chi tra 50 tin moi nhat -> doan cu bien mat, list nhay
        val olderLoaded = if (server.isEmpty()) {
            emptyList()
        } else {
            _thread.value.filter { it.messageId !in serverIds && it.sendTime < oldestServerTime }
        }
        return olderLoaded + server + localOnly
    }

    /**
     * Gui TEXT/EMOJI; thanh cong -> append ngay vao thread (polling se dong bo lai).
     * [replyToId]: id tin duoc reply (kieu Messenger) — null = tin thuong.
     */
    fun sendMessage(
        friendUid: String,
        content: String,
        messageType: String = "TEXT",
        replyToId: String? = null,
        // Gui loi -> UI tra lai chu da go (2026-11-15)
        onFailed: () -> Unit = {},
    ) {
        val trimmed = content.trim()
        if (trimmed.isEmpty()) return
        viewModelScope.launch {
            try {
                val sent = messageRepository.send(friendUid, trimmed, messageType, replyToId = replyToId)
                _thread.value = _thread.value + sent
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to send message.")
                recheckPeerIfForbidden(e)
                onFailed()
            }
        }
    }

    /** Tai danh sach nhom cua minh (im lang khi loi — section tu an). */
    fun loadGroups() {
        viewModelScope.launch {
            try {
                _groups.value = messageRepository.listGroups()
            } catch (_: Exception) {
                // Giu danh sach cu
            }
        }
    }

    /** Tao nhom chat roi refresh danh sach (loi hien qua sendError). */
    fun createGroup(groupName: String, memberIds: List<String>) {
        viewModelScope.launch {
            try {
                messageRepository.createGroup(groupName, memberIds)
                loadGroups()
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to create group.")
            }
        }
    }

    /** Tai/lam moi thread NHOM (dung chung state thread voi chat 1-1). */
    fun refreshGroupThread(groupId: String, showLoading: Boolean = false) {
        viewModelScope.launch {
            pollMutex.withLock {
                if (showLoading) _threadStatus.value = LoadStatus.Loading()
                try {
                    loadFirstPage(ChatTarget.Group(groupId))
                    _threadStatus.value = LoadStatus.Success()
                } catch (e: Exception) {
                    if (handleGroupGone(e)) return@withLock
                    if (showLoading) {
                        _threadStatus.value = LoadStatus.Error(e.serverMessage("Couldn't load messages."))
                    }
                }
            }
        }
    }

    /** Gui TEXT/EMOJI/STICKER vao nhom. [replyToId]: id tin duoc reply (null = tin thuong). */
    fun sendGroupMessage(
        groupId: String,
        content: String,
        messageType: String = "TEXT",
        replyToId: String? = null,
        // Gui loi -> UI tra lai chu da go (2026-11-30, giong sendMessage cua chat 1-1)
        onFailed: () -> Unit = {},
    ) {
        val trimmed = content.trim()
        if (trimmed.isEmpty()) return
        viewModelScope.launch {
            try {
                val sent = messageRepository.sendToGroup(groupId, trimmed, messageType, replyToId)
                _thread.value = _thread.value + sent
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to send message.")
                onFailed()
            }
        }
    }

    /**
     * Gui tin media (PHOTO/VOICE): upload file -> gui URL lam content.
     * Dich la 1-1 (receiverId) HOAC nhom (groupId) — truyen dung 1 trong 2.
     */
    fun sendMedia(
        receiverId: String?,
        groupId: String?,
        file: File,
        mimeType: String,
        messageType: String,
    ) {
        if (_sendingMedia.value) return
        viewModelScope.launch {
            _sendingMedia.value = true
            try {
                val url = messageRepository.uploadMedia(file, mimeType)
                val sent = when {
                    groupId != null -> messageRepository.sendToGroup(groupId, url, messageType)
                    receiverId != null -> messageRepository.send(receiverId, url, messageType)
                    else -> return@launch
                }
                _thread.value = _thread.value + sent
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to send message.")
                recheckPeerIfForbidden(e)
            } finally {
                _sendingMedia.value = false
            }
        }
    }

    fun clearSendError() {
        _sendError.value = null
    }

    /**
     * Tha/go reaction len 1 tin nhan (long-press bubble). Server toggle: tha lai
     * cung emoji = go. Thanh cong -> thay tin nhan trong thread bang ban co
     * reactions moi (khong doi poll 5s).
     */
    fun reactToMessage(messageId: String, emoji: String) {
        viewModelScope.launch {
            try {
                val updated = messageRepository.react(messageId, emoji)
                _thread.value = _thread.value.map { message ->
                    if (message.messageId == updated.messageId) updated else message
                }
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to react.")
                recheckPeerIfForbidden(e)
            }
        }
    }

    /**
     * Thu hoi tin cua minh (2026-11-30): server chan neu qua 5 phut / khong phai tin minh.
     * Thanh cong -> thay tin trong thread bang ban "unsent" ngay (khong doi poll), va xoa
     * doan trich dan o cac tin dang reply no (server cung lam vay).
     */
    fun unsendMessage(messageId: String) {
        viewModelScope.launch {
            try {
                val updated = messageRepository.unsend(messageId)
                _thread.value = _thread.value.map { message ->
                    when {
                        message.messageId == updated.messageId -> updated
                        message.replyToId == messageId -> message.copy(replyToContent = "", replyToUnsent = true)
                        else -> message
                    }
                }
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Couldn't unsend this message.")
            }
        }
    }

    /**
     * Xoa lich su hoi thoai PHIA MINH (2026-11-30). [inOpenChat] = goi tu man chat dang mo ->
     * xoa trang thread ngay. Luon tai lai danh sach hoi thoai (hoi thoai 1-1 da xoa het se tro
     * ve dong "Say hi" cua ban be).
     */
    fun clearHistory(target: ChatTarget, inOpenChat: Boolean) {
        viewModelScope.launch {
            try {
                messageRepository.clearHistory(target)
                if (inOpenChat) _thread.value = emptyList()
                _sendError.value = "Chat history deleted."
                loadConversations()
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Couldn't delete chat history.")
            }
        }
    }

    /**
     * Tim kiem trong hoi thoai (2026-11-30): debounce 350ms theo tung lan go; chuoi rong -> xoa
     * ket qua. Server khop khong phan biet hoa/thuong + dau tieng Viet.
     */
    fun search(target: ChatTarget, query: String) {
        searchJob?.cancel()
        val trimmed = query.trim()
        if (trimmed.isEmpty()) {
            _searchResults.value = emptyList()
            _searchStatus.value = LoadStatus.Init()
            return
        }
        searchJob = viewModelScope.launch {
            delay(SEARCH_DEBOUNCE_MS)
            _searchStatus.value = LoadStatus.Loading()
            try {
                _searchResults.value = messageRepository.search(target, trimmed)
                _searchStatus.value = LoadStatus.Success()
            } catch (e: Exception) {
                _searchStatus.value = LoadStatus.Error(e.serverMessage("Search failed."))
            }
        }
    }

    fun clearSearch() {
        searchJob?.cancel()
        _searchResults.value = emptyList()
        _searchStatus.value = LoadStatus.Init()
    }

    /**
     * Nhay toi 1 tin (ket qua tim kiem / anh trong luoi): tin da co trong thread -> cuon toi ngay;
     * chua co (cu hon cac tin dang tai) -> tai them cac trang 100 tin tu cuoi den khi phu
     * [indexFromEnd], gop vao thread roi moi cuon.
     */
    fun jumpToMessage(target: ChatTarget, messageId: String, indexFromEnd: Int) {
        if (_thread.value.any { it.messageId == messageId }) {
            _jumpTo.value = messageId
            return
        }
        if (_jumping.value) return
        viewModelScope.launch {
            _jumping.value = true
            try {
                val pages = indexFromEnd / JUMP_PAGE_SIZE + 1
                val loaded = (pages downTo 1).flatMap { page ->
                    when (target) {
                        is ChatTarget.User -> messageRepository.getThread(target.id, page, JUMP_PAGE_SIZE)
                        is ChatTarget.Group -> messageRepository.getGroupThread(target.id, page, JUMP_PAGE_SIZE)
                    }
                }
                _thread.value = mergeThread(loaded)
                if (_thread.value.any { it.messageId == messageId }) {
                    _jumpTo.value = messageId
                } else {
                    _sendError.value = "Couldn't find that message — it may have been deleted."
                }
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Couldn't load older messages.")
            } finally {
                _jumping.value = false
            }
        }
    }

    /** Man chat da cuon toi tin can nhay -> xoa yeu cau. */
    fun consumeJump() {
        _jumpTo.value = null
    }

    /** Tai luoi anh/video cua hoi thoai (mo sheet "Photos & videos"). */
    fun loadMedia(target: ChatTarget) {
        viewModelScope.launch {
            _mediaStatus.value = LoadStatus.Loading()
            try {
                _media.value = messageRepository.media(target)
                _mediaStatus.value = LoadStatus.Success()
            } catch (e: Exception) {
                _mediaStatus.value = LoadStatus.Error(e.serverMessage("Couldn't load photos."))
            }
        }
    }

    /** Tai hoi thoai ghim + nguoi da tat thong bao (man Messages). Loi -> giu gia tri cu. */
    fun loadPrefs() {
        viewModelScope.launch {
            try {
                val prefs = messageRepository.getPrefs()
                _pinned.value = prefs.pinned.mapNotNull { ChatTarget.from(it.type, it.id) }
                _mutedUsers.value = prefs.mutedUsers.toSet()
            } catch (_: Exception) {
                // Khong chan man Messages — chi mat phan ghim/icon tat thong bao
            }
        }
    }

    /** Ghim / bo ghim (toi da 4 — server tra cau loi than thien khi vuot, hien qua Toast). */
    fun setPinned(target: ChatTarget, pinned: Boolean) {
        viewModelScope.launch {
            try {
                _pinned.value = messageRepository.setPinned(target, pinned)
                    .mapNotNull { ChatTarget.from(it.type, it.id) }
            } catch (e: Exception) {
                _sendError.value = e.serverMessage(if (pinned) "Couldn't pin this chat." else "Couldn't unpin this chat.")
            }
        }
    }

    /**
     * Tat / bat thong bao 1 hoi thoai (nhan giu o man Messages — 2026-11-30). 1-1 luu o chatPrefs,
     * nhom dung lai PATCH groups/:id/mute (cung switch trong cai dat nhom).
     */
    fun setConversationMuted(target: ChatTarget, muted: Boolean) {
        viewModelScope.launch {
            try {
                when (target) {
                    is ChatTarget.User -> {
                        messageRepository.setUserMuted(target.id, muted)
                        _mutedUsers.value = if (muted) _mutedUsers.value + target.id else _mutedUsers.value - target.id
                    }
                    is ChatTarget.Group -> {
                        val updated = messageRepository.setGroupMuted(target.id, muted)
                        _groups.value = _groups.value.map { if (it.groupId == updated.groupId) updated else it }
                    }
                }
                _sendError.value = if (muted) "Notifications muted." else "Notifications unmuted."
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to update notifications.")
            }
        }
    }

    /** Xoa nhom (chi nguoi lap nhom — 2026-11-30). Thanh cong -> man chat nhom tu thoat. */
    fun deleteGroup(groupId: String) {
        if (_groupBusy.value) return
        viewModelScope.launch {
            _groupBusy.value = true
            try {
                messageRepository.deleteGroup(groupId)
                _sendError.value = "Group deleted."
                _leftGroup.value = true
                loadGroups()
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to delete group.")
            } finally {
                _groupBusy.value = false
            }
        }
    }

    /** Reset thread khi roi man chat (tranh loe tin cu khi mo nguoi khac). */
    fun clearThread() {
        _thread.value = emptyList()
        _threadStatus.value = LoadStatus.Init()
        // Mo lai (cung hoac khac nguoi) -> tai trang 1 truoc khi poll delta
        deltaTarget = null
        deltaCursor = null
    }

    // ==== Quan ly nhom chat (sheet cai dat nhom — 2026-08-02) ====

    /** Tai chi tiet nhom (ten/avatar/thanh vien/mute) — goi khi mo GroupChatScreen. */
    fun loadGroupDetail(groupId: String) {
        viewModelScope.launch {
            try {
                _groupDetail.value = messageRepository.getGroupDetail(groupId)
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Couldn't load group info.")
            }
        }
    }

    /** Doi ten nhom. */
    fun renameGroup(groupId: String, newName: String) {
        val trimmed = newName.trim()
        if (trimmed.isEmpty()) return
        mutateGroup(groupId, "Failed to rename group.") {
            messageRepository.updateGroup(groupId, groupName = trimmed)
        }
    }

    /** Doi anh dai dien nhom: upload file -> PATCH URL (nhu doi avatar profile). */
    fun changeGroupAvatar(groupId: String, file: File) {
        mutateGroup(groupId, "Failed to change group photo.") {
            val url = messageRepository.uploadMedia(file, "image/jpeg")
            messageRepository.updateGroup(groupId, avatar = url)
        }
    }

    /** Them thanh vien (chi them duoc ban be cua minh — server enforce). */
    fun addGroupMembers(groupId: String, memberIds: List<String>) {
        if (memberIds.isEmpty()) return
        mutateGroup(groupId, "Failed to add members.") {
            messageRepository.addGroupMembers(groupId, memberIds)
        }
    }

    /** Xoa thanh vien khoi nhom (chi nguoi tao nhom). */
    fun removeGroupMember(groupId: String, memberUid: String) {
        mutateGroup(groupId, "Failed to remove member.") {
            messageRepository.removeGroupMember(groupId, memberUid)
        }
    }

    /** Bat/tat thong bao nhom cho rieng minh. */
    fun setGroupMuted(groupId: String, muted: Boolean) {
        mutateGroup(groupId, "Failed to update notifications.") {
            messageRepository.setGroupMuted(groupId, muted)
        }
    }

    /** Roi nhom — thanh cong thi bao man chat thoat (khong fetch lai detail: da mat quyen). */
    fun leaveGroup(groupId: String) {
        if (_groupBusy.value) return
        viewModelScope.launch {
            _groupBusy.value = true
            try {
                messageRepository.leaveGroup(groupId)
                _leftGroup.value = true
                loadGroups()
            } catch (e: Exception) {
                _sendError.value = e.serverMessage("Failed to leave group.")
            } finally {
                _groupBusy.value = false
            }
        }
    }

    /** Reset state nhom khi roi GroupChatScreen (tranh loe detail nhom cu). */
    fun clearGroupState() {
        _groupDetail.value = null
        _leftGroup.value = false
    }

    /**
     * Chay 1 thao tac sua nhom roi dong bo lai: fetch detail (nguon chuan tu server —
     * addMembers can ho so thanh vien moi) + refresh danh sach nhom o man Messages.
     */
    private fun mutateGroup(groupId: String, errorFallback: String, block: suspend () -> Unit) {
        if (_groupBusy.value) return
        viewModelScope.launch {
            _groupBusy.value = true
            try {
                block()
                _groupDetail.value = messageRepository.getGroupDetail(groupId)
                loadGroups()
            } catch (e: Exception) {
                _sendError.value = e.serverMessage(errorFallback)
            } finally {
                _groupBusy.value = false
            }
        }
    }

    /** Cac messageId da gui markSeen trong phien — tranh PATCH lap lai moi lan poll 5s. */
    private val seenSent = mutableSetOf<String>()

    /** Danh dau da xem cac tin gui den minh (fire-and-forget, loi bo qua). */
    private fun markUnseenAsSeen(messages: List<MessageDto>) {
        val uid = myUid ?: return
        messages
            .filter { it.receiverId == uid && !it.isSeen && seenSent.add(it.messageId) }
            .forEach { message ->
                viewModelScope.launch {
                    try {
                        messageRepository.markSeen(message.messageId)
                    } catch (_: Exception) {
                        seenSent.remove(message.messageId) // loi thi cho poll sau thu lai
                    }
                }
            }
    }

    /**
     * Chi tai danh sach ban be (ten/avatar) neu CHUA co — cho GroupChatScreen (chat 1-1 dung
     * [loadChatPeer]). Truoc day man chat goi loadConversations() moi lan mo chi de lay ten nguoi chat,
     * keo theo ca GET /messages/conversations (nang) hoan toan thua.
     */
    fun loadFriendsIfNeeded() {
        if (_friendsById.value.isNotEmpty()) return
        viewModelScope.launch {
            try {
                fetchFriends()
            } catch (_: Exception) {
                // Ten fallback "Snapget user" — khong chan man chat
            }
        }
    }

    /**
     * (2026-12-15) Tai ten/avatar + trang thai ban be cua nguoi dang chat 1-1. Goi khi mo man,
     * quay lai app, co push chap nhan ket ban, va khi server tu choi gui tin (403).
     */
    fun loadChatPeer(uid: String) {
        chatPeerJob?.cancel()
        chatPeerJob = viewModelScope.launch {
            try {
                val friend = fetchFriends()[uid]
                val profile = friend ?: fetchFormerFriend(uid)
                _chatPeer.value = ChatPeer(
                    // Khong tai duoc ho so -> giu ten/avatar dang hien (neu co)
                    name = profile?.name ?: _chatPeer.value?.name ?: "Snapget user",
                    avatar = profile?.avatar ?: _chatPeer.value?.avatar.orEmpty(),
                    isFriend = friend != null,
                )
            } catch (_: Exception) {
                // Loi mang -> giu trang thai cu; server van chan gui tin neu khong phai ban be
            }
        }
    }

    /** Server tra 403 khi dang chat 1-1 = doi phuong vua huy ket ban -> cap nhat de khoa o nhap. */
    private fun recheckPeerIfForbidden(e: Exception) {
        if (e is HttpException && e.code() == 403) {
            (deltaTarget as? ChatTarget.User)?.let { loadChatPeer(it.id) }
        }
    }

    /** Tai danh sach ban be + cap nhat [friendsById]. Nem loi. */
    private suspend fun fetchFriends(): Map<String, FriendUi> {
        val friends = friendsRepository.listFriends().associate { dto ->
            dto.uid to FriendUi(
                id = dto.uid,
                name = dto.fullName ?: "Snapget user",
                avatar = dto.avatar.orEmpty(),
            )
        }
        _friendsById.value = friends
        return friends
    }

    /** Ho so cong khai cua nguoi khong con la ban be; null neu loi / tai khoan da xoa. */
    private suspend fun fetchFormerFriend(uid: String): FriendUi? {
        formerFriends[uid]?.let { return it }
        return try {
            val profile = profileRepository.getPublicProfile(uid)
            FriendUi(
                id = uid,
                name = profile.fullName ?: "Snapget user",
                avatar = profile.avatar.orEmpty(),
            ).also { formerFriends[uid] = it }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
    }

    private companion object {
        const val SEARCH_DEBOUNCE_MS = 350L

        /** Trang toi da server cho phep (PaginationDto max 100) — dung khi nhay toi tin cu. */
        const val JUMP_PAGE_SIZE = 100

        /** Cursor cho hoi thoai chua co tin nao — moi thay doi deu "sau" moc nay. */
        const val EPOCH_ISO = "1970-01-01T00:00:00.000Z"
    }

    private fun previewOf(message: MessageDto): String = when {
        message.unsent -> if (message.senderId == myUid) "You unsent a message" else "Message unsent"
        // Tin reply bai dang (co media dinh kem) -> preview kem icon anh
        message.attachmentUrl != null -> "📷 ${message.content}"
        message.messageType == "PHOTO" -> "📷 Photo"
        message.messageType == "VOICE" -> "🎤 Voice message"
        message.messageType == "STICKER" -> "Sticker"
        else -> message.content
    }
}
