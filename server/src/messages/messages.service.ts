import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CHAT_MEDIA_ALLOWED_HOSTS,
  CHAT_STICKER_URL_PREFIX,
  CONVERSATION_MEDIA_MAX_ITEMS,
  MAX_GROUP_SIZE,
  MESSAGE_CHANGES_MAX_ITEMS,
  MESSAGE_CHANGES_OVERLAP_SECONDS,
  MAX_PINNED_CONVERSATIONS,
  MESSAGE_SEARCH_MAX_RESULTS,
  MESSAGE_UNSEND_WINDOW_MINUTES,
} from '../common/constants';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PaginatedResult, PaginationDto } from '../common/dto/pagination.dto';
import { FriendshipsRepository } from '../friendships/friendships.repository';
import { UsersRepository } from '../users/users.repository';
import { UsersService } from '../users/users.service';
import { AddGroupMembersDto } from './dto/add-group-members.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { PinConversationDto } from './dto/pin-conversation.dto';
import {
  ChatGroup,
  ChatGroupDetail,
  ConversationKey,
  ConversationMediaItem,
  ConversationSummary,
  Message,
  MessageSearchHit,
  PinnedConversation,
  ThreadChanges,
} from './entities/message.entity';

/** (2026-12-01) FCM data.type cua tin nhan moi — app khop hang so cung ten (MessagePushEvents). */
export const CHAT_MESSAGE_PUSH_TYPE = 'CHAT_MESSAGE';

/** Doi tuong 1 hoi thoai: chat 1-1 voi ban (USER) hoac nhom (GROUP). */
export interface ConversationTarget {
  type: 'USER' | 'GROUP';
  id: string;
}

/** Bo dau tieng Viet + chu thuong de tim kiem ("Đi ăn" khop "di an"). */
export const normalizeForSearch = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

const keyOf = (target: ConversationTarget): ConversationKey =>
  target.type === 'USER' ? `u:${target.id}` : `g:${target.id}`;
import { MessagesRepository } from './messages.repository';

@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name);

  /** Chi canh bao thieu index 1 lan / loai hoi thoai / instance (poll goi rat day). */
  private readonly missingIndexWarned = new Set<ConversationTarget['type']>();

  constructor(
    private readonly repo: MessagesRepository,
    private readonly usersRepo: UsersRepository,
    private readonly usersService: UsersService,
    private readonly friendshipsRepo: FriendshipsRepository,
  ) {}

  /**
   * Gui tin nhan: receiverId (1-1, phai la ban be) HOAC groupId (phai la thanh vien).
   * 1-1: wire friend streak + FCM nguoi nhan. Nhom: FCM cac thanh vien khac.
   */
  async send(authUser: AuthUser, dto: SendMessageDto): Promise<Message> {
    const hasReceiver = !!dto.receiverId;
    const hasGroup = !!dto.groupId;
    if (hasReceiver === hasGroup) {
      throw new BadRequestException('Provide exactly one of: receiverId (1-1) or groupId (group).');
    }
    this.assertMessageUrls(dto);

    if (hasReceiver) {
      return this.sendDirect(authUser, dto);
    }
    return this.sendToGroup(authUser, dto);
  }

  private async sendDirect(authUser: AuthUser, dto: SendMessageDto): Promise<Message> {
    const receiverId = dto.receiverId as string;
    if (receiverId === authUser.uid) {
      throw new BadRequestException("You can't message yourself.");
    }
    const pair = await this.friendshipsRepo.findPair(authUser.uid, receiverId);
    if (!pair || pair.status !== 'ACCEPTED') {
      throw new ForbiddenException('You can only message friends.');
    }

    const replyFields = await this.resolveReply(dto.replyToId, (original) => {
      const between = [original.senderId, original.receiverId];
      return !original.groupId && between.includes(authUser.uid) && between.includes(receiverId);
    });

    const message = await this.repo.createMessage({
      senderId: authUser.uid,
      receiverId,
      messageType: dto.messageType,
      content: dto.content,
      sendTime: new Date().toISOString(),
      isSeen: false,
      attachmentUrl: dto.attachmentUrl,
      attachmentType: dto.attachmentType,
      ...replyFields,
    });

    // (2026-11-30) Nguoi nhan da tat thong bao chat voi minh -> khong push (tin van luu binh thuong)
    const receiverPrefs = await this.repo.getChatPrefs(receiverId).catch(() => null);
    if (!receiverPrefs?.mutedUsers.includes(authUser.uid)) {
      await this.pushTo([receiverId], authUser.uid, dto).catch((e) => {
        this.logger.warn(`Failed to send FCM: ${e.message}`);
      });
    }

    return message;
  }

  private async sendToGroup(authUser: AuthUser, dto: SendMessageDto): Promise<Message> {
    const groupId = dto.groupId as string;
    const group = await this.requireMembership(groupId, authUser.uid);

    const replyFields = await this.resolveReply(
      dto.replyToId,
      (original) => original.groupId === groupId,
    );

    const message = await this.repo.createMessage({
      senderId: authUser.uid,
      groupId,
      messageType: dto.messageType,
      content: dto.content,
      sendTime: new Date().toISOString(),
      isSeen: false,
      attachmentUrl: dto.attachmentUrl,
      attachmentType: dto.attachmentType,
      ...replyFields,
    });

    // Bo qua thanh vien da tat thong bao nhom (mutedBy) khi gui FCM.
    const muted = new Set(group.mutedBy ?? []);
    const others = group.memberIds.filter((id) => id !== authUser.uid && !muted.has(id));
    await this.pushTo(others, authUser.uid, dto).catch((e) => {
      this.logger.warn(`Failed to send group FCM: ${e.message}`);
    });

    return message;
  }

  /** Thread 1-1 voi 1 nguoi ban (cu -> moi, phan trang tu cuoi). */
  async getThread(
    uid: string,
    friendUid: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResult<Message>> {
    const visible = await this.visibleThread(uid, { type: 'USER', id: friendUid });
    return this.paginateLatest(visible, pagination);
  }

  /** Thread nhom (phai la thanh vien). */
  async getGroupThread(
    uid: string,
    groupId: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResult<Message>> {
    const visible = await this.visibleThread(uid, { type: 'GROUP', id: groupId });
    return this.paginateLatest(visible, pagination);
  }

  /**
   * (2026-12-01) Poll DELTA: tin moi + tin vua bi sua (seen / reaction / thu hoi) tu [since].
   * Thay cho viec poll lai ca trang thread moi 5s — truoc moi lan poll doc TOAN BO hoi thoai
   * (500 tin x 12 lan/phut = 6.000 luot doc/phut), gio chi doc vai doc vua doi.
   *
   * Cung rao chan voi thread: nhom phai la thanh vien; bo tin truoc moc "xoa lich su" cua uid.
   */
  async getThreadChanges(
    uid: string,
    target: ConversationTarget,
    since: string,
  ): Promise<ThreadChanges> {
    // Chot cursor TRUOC khi doc, lui OVERLAP giay (xem MESSAGE_CHANGES_OVERLAP_SECONDS).
    const cursor = new Date(Date.now() - MESSAGE_CHANGES_OVERLAP_SECONDS * 1000).toISOString();
    // Chuan hoa ve dang toISOString de so sanh chuoi khop voi updatedAt da luu.
    const sinceIso = new Date(since).toISOString();

    if (target.type === 'GROUP') {
      await this.requireMembership(target.id, uid);
    }
    const [changed, prefs] = await Promise.all([
      this.changedSince(uid, target, sinceIso),
      this.repo.getChatPrefs(uid),
    ]);
    const clearedAt = prefs.clearedAt[keyOf(target)];
    const items = (clearedAt ? changed.filter((m) => m.sendTime > clearedAt) : changed).sort(
      (x, y) => x.sendTime.localeCompare(y.sendTime),
    );
    return { items, cursor, truncated: changed.length >= MESSAGE_CHANGES_MAX_ITEMS };
  }

  /**
   * Query delta theo `updatedAt` (can composite index). Index chua tao -> Firestore nem
   * FAILED_PRECONDITION (code 9, message kem link tao index): log 1 lan roi lui ve doc ca
   * thread + loc trong bo nho — cham nhu cach cu nhung KHONG hong tinh nang.
   */
  private async changedSince(
    uid: string,
    target: ConversationTarget,
    since: string,
  ): Promise<Message[]> {
    try {
      return target.type === 'USER'
        ? await this.repo.listBetweenChangedSince(uid, target.id, since, MESSAGE_CHANGES_MAX_ITEMS)
        : await this.repo.listGroupChangedSince(target.id, since, MESSAGE_CHANGES_MAX_ITEMS);
    } catch (e) {
      if ((e as { code?: number }).code !== 9) {
        throw e;
      }
      if (!this.missingIndexWarned.has(target.type)) {
        this.missingIndexWarned.add(target.type);
        this.logger.warn(
          `Missing Firestore index for message delta polling (${target.type}) — falling back to ` +
            `full thread scan. Create it from: ${(e as Error).message}`,
        );
      }
      const all =
        target.type === 'USER'
          ? await this.repo.listBetween(uid, target.id)
          : await this.repo.listByGroup(target.id);
      return all.filter((m) => (m.updatedAt ?? m.sendTime) > since);
    }
  }

  /**
   * Thread ma [uid] duoc thay (cu -> moi): nhom thi phai la thanh vien; bo tin co sendTime <=
   * moc "xoa lich su" cua RIENG uid (2026-11-30). Dung chung cho thread / tim kiem / xem anh de
   * vi tri indexFromEnd khop dung voi phan trang cua thread.
   */
  private async visibleThread(uid: string, target: ConversationTarget): Promise<Message[]> {
    const [all, prefs] = await Promise.all([
      target.type === 'USER'
        ? this.repo.listBetween(uid, target.id)
        : this.requireMembership(target.id, uid).then(() => this.repo.listByGroup(target.id)),
      this.repo.getChatPrefs(uid),
    ]);
    const clearedAt = prefs.clearedAt[keyOf(target)];
    return clearedAt ? all.filter((m) => m.sendTime > clearedAt) : all;
  }

  /**
   * Tim kiem trong 1 hoi thoai (2026-11-30): tin TEXT/EMOJI chua bi thu hoi, khop khong phan
   * biet hoa/thuong + dau tieng Viet. Moi nhat truoc, toi da MESSAGE_SEARCH_MAX_RESULTS.
   * indexFromEnd (0 = tin moi nhat) de app tai du trang thread roi cuon toi dung tin.
   */
  async searchConversation(
    uid: string,
    target: ConversationTarget,
    query: string,
  ): Promise<MessageSearchHit[]> {
    const needle = normalizeForSearch(query);
    const visible = await this.visibleThread(uid, target);
    const hits: MessageSearchHit[] = [];
    for (let i = visible.length - 1; i >= 0 && hits.length < MESSAGE_SEARCH_MAX_RESULTS; i--) {
      const m = visible[i];
      const searchable = (m.messageType === 'TEXT' || m.messageType === 'EMOJI') && !m.unsent;
      if (searchable && normalizeForSearch(m.content).includes(needle)) {
        hits.push({ message: m, indexFromEnd: visible.length - 1 - i });
      }
    }
    return hits;
  }

  /**
   * Anh/video trong 1 hoi thoai (2026-11-30): tin PHOTO + media dinh kem (reply bai dang),
   * bo tin da thu hoi. Moi nhat truoc, toi da CONVERSATION_MEDIA_MAX_ITEMS.
   */
  async listConversationMedia(
    uid: string,
    target: ConversationTarget,
  ): Promise<ConversationMediaItem[]> {
    const visible = await this.visibleThread(uid, target);
    const items: ConversationMediaItem[] = [];
    for (let i = visible.length - 1; i >= 0 && items.length < CONVERSATION_MEDIA_MAX_ITEMS; i--) {
      const m = visible[i];
      if (m.unsent) continue;
      const base = { messageId: m.messageId, senderId: m.senderId, sendTime: m.sendTime };
      const indexFromEnd = visible.length - 1 - i;
      if (m.messageType === 'PHOTO' && m.content) {
        items.push({ ...base, url: m.content, isVideo: false, indexFromEnd });
      } else if (m.attachmentUrl) {
        items.push({
          ...base,
          url: m.attachmentUrl,
          isVideo: m.attachmentType === 'VIDEO',
          indexFromEnd,
        });
      }
    }
    return items;
  }

  /**
   * Xoa lich su hoi thoai PHIA MINH (2026-11-30, user chot): dat moc clearedAt = bay gio —
   * tin cu an voi rieng uid, nguoi kia / thanh vien nhom khac van thay du. Tin moi sau moc
   * hien binh thuong. Nhom phai la thanh vien.
   */
  async clearHistory(uid: string, target: ConversationTarget): Promise<{ clearedAt: string }> {
    if (target.type === 'GROUP') {
      await this.requireMembership(target.id, uid);
    } else if (target.id === uid) {
      throw new BadRequestException("You can't clear a chat with yourself.");
    }
    const clearedAt = new Date().toISOString();
    await this.repo.setClearedAt(uid, keyOf(target), clearedAt);
    return { clearedAt };
  }

  /**
   * Thu hoi tin da gui (2026-11-30, user chot): chi NGUOI GUI, trong MESSAGE_UNSEND_WINDOW_MINUTES
   * phut. Tin bien thanh "Message unsent" voi MOI nguoi (giu vi tri trong thread), xoa noi dung,
   * media, reaction va doan trich dan o cac tin reply no. Thu hoi lai lan 2 -> loi.
   */
  async unsend(uid: string, messageId: string): Promise<Message> {
    const message = await this.repo.findById(messageId);
    if (!message) {
      throw new NotFoundException('Message not found.');
    }
    if (message.senderId !== uid) {
      throw new ForbiddenException('You can only unsend your own messages.');
    }
    if (message.unsent) {
      throw new BadRequestException('This message was already unsent.');
    }
    const ageMs = Date.now() - Date.parse(message.sendTime);
    if (!(ageMs <= MESSAGE_UNSEND_WINDOW_MINUTES * 60_000)) {
      throw new BadRequestException(
        `You can only unsend a message within ${MESSAGE_UNSEND_WINDOW_MINUTES} minutes of sending it.`,
      );
    }
    await this.repo.unsendMessage(messageId, new Date().toISOString());
    return {
      ...message,
      unsent: true,
      content: '',
      attachmentUrl: undefined,
      attachmentType: undefined,
      reactions: {},
    };
  }

  /** Cai dat hoi thoai cua minh cho man Messages: hoi thoai ghim (con hieu luc) + nguoi da tat thong bao. */
  async getPrefs(uid: string): Promise<{ pinned: PinnedConversation[]; mutedUsers: string[] }> {
    const prefs = await this.repo.getChatPrefs(uid);
    const pinned = await this.activePins(uid, prefs.pinned);
    return { pinned: pinned.map(this.toPinned), mutedUsers: prefs.mutedUsers };
  }

  /**
   * Ghim / bo ghim hoi thoai (2026-11-30): toi da MAX_PINNED_CONVERSATIONS (nguoi + nhom).
   * USER phai la ban be, GROUP phai la thanh vien. Muc ghim het hieu luc (huy ket ban, roi /
   * bi xoa khoi nhom, nhom bi xoa) duoc loc bo truoc khi dem — khong chiem cho.
   */
  async setPinned(uid: string, dto: PinConversationDto): Promise<{ pinned: PinnedConversation[] }> {
    const key = keyOf(dto);
    const prefs = await this.repo.getChatPrefs(uid);
    let pinned = await this.activePins(uid, prefs.pinned);
    if (dto.pinned) {
      if (!pinned.includes(key)) {
        if (dto.type === 'GROUP') {
          await this.requireMembership(dto.id, uid);
        } else {
          const pair = await this.friendshipsRepo.findPair(uid, dto.id);
          if (!pair || pair.status !== 'ACCEPTED') {
            throw new ForbiddenException('You can only pin chats with friends.');
          }
        }
        if (pinned.length >= MAX_PINNED_CONVERSATIONS) {
          throw new BadRequestException(
            `You can pin up to ${MAX_PINNED_CONVERSATIONS} chats. Unpin one first.`,
          );
        }
        pinned = [...pinned, key];
      }
    } else {
      pinned = pinned.filter((k) => k !== key);
    }
    await this.repo.setPinned(uid, pinned);
    return { pinned: pinned.map(this.toPinned) };
  }

  /** Bat/tat thong bao chat 1-1 voi 1 nguoi cho RIENG minh (nhom: PATCH groups/:id/mute). */
  async setUserMuted(
    uid: string,
    friendUid: string,
    muted: boolean,
  ): Promise<{ friendUid: string; muted: boolean }> {
    if (friendUid === uid) {
      throw new BadRequestException("You can't mute yourself.");
    }
    await this.repo.setUserMuted(uid, friendUid, muted);
    return { friendUid, muted };
  }

  /**
   * Xoa nhom (2026-11-30): CHI nguoi lap nhom (createdBy). Xoa nhom trong transaction roi don
   * toan bo tin nhan cua nhom (best-effort nhu khi nguoi cuoi roi nhom).
   */
  async deleteGroup(uid: string, groupId: string): Promise<void> {
    await this.repo.mutateGroupInTransaction(groupId, async (fresh) => {
      const group = this.assertMember(fresh, uid);
      if (group.createdBy !== uid) {
        throw new ForbiddenException('Only the group creator can delete the group.');
      }
      return { mutation: { kind: 'delete' }, result: undefined };
    });
    await this.repo
      .deleteGroupMessages(groupId)
      .catch((e) =>
        this.logger.warn(`Failed to delete messages of group ${groupId}: ${(e as Error).message}`),
      );
  }

  /** Loc muc ghim con hieu luc: USER con la ban be, GROUP con la thanh vien (nhom con ton tai). */
  private async activePins(uid: string, pinned: ConversationKey[]): Promise<ConversationKey[]> {
    if (pinned.length === 0) return [];
    const [friendships, groups] = await Promise.all([
      this.friendshipsRepo.listAccepted(uid),
      this.repo.listGroupsByMember(uid),
    ]);
    const friendIds = new Set(friendships.map((f) => f.userIds.find((id) => id !== uid) ?? ''));
    const groupIds = new Set(groups.map((g) => g.groupId));
    return pinned.filter((key) =>
      key.startsWith('u:') ? friendIds.has(key.slice(2)) : groupIds.has(key.slice(2)),
    );
  }

  private toPinned = (key: ConversationKey): PinnedConversation => ({
    type: key.startsWith('u:') ? 'USER' : 'GROUP',
    id: key.slice(2),
  });

  /** Danh sach hoi thoai 1-1: tin nhan moi nhat voi tung nguoi. */
  async getConversations(uid: string): Promise<ConversationSummary[]> {
    const [all, prefs] = await Promise.all([
      this.repo.listInvolving(uid),
      this.repo.getChatPrefs(uid),
    ]);
    const byCounterpart = new Map<string, Message>();
    for (const msg of all) {
      if (msg.groupId) {
        continue;
      }
      const counterpart = msg.senderId === uid ? (msg.receiverId ?? '') : msg.senderId;
      if (!counterpart) {
        continue;
      }
      // (2026-11-30) Tin truoc moc "xoa lich su" khong tinh — hoi thoai da xoa het thi bien mat
      const clearedAt = prefs.clearedAt[`u:${counterpart}`];
      if (clearedAt && msg.sendTime <= clearedAt) {
        continue;
      }
      const current = byCounterpart.get(counterpart);
      if (!current || msg.sendTime > current.sendTime) {
        byCounterpart.set(counterpart, msg);
      }
    }
    return [...byCounterpart.entries()]
      .map(([counterpartId, lastMessage]) => ({ counterpartId, lastMessage }))
      .sort((a, b) => b.lastMessage.sendTime.localeCompare(a.lastMessage.sendTime));
  }

  /**
   * Xu ly reply (kieu Messenger): [replyToId] rong -> khong reply; co -> tin goc
   * phai ton tai va thoa [belongsToConversation] (cung hoi thoai 1-1 / cung nhom).
   * Tra ve snapshot type/content/senderId cua tin goc de luu vao tin moi
   * (app ve khoi trich dan khong can lookup lai).
   */
  private async resolveReply(
    replyToId: string | undefined,
    belongsToConversation: (original: Message) => boolean,
  ): Promise<Partial<Message>> {
    if (!replyToId) {
      return {};
    }
    const original = await this.repo.findById(replyToId);
    if (!original || !belongsToConversation(original)) {
      throw new BadRequestException('The replied message is not in this conversation.');
    }
    if (original.unsent) {
      throw new BadRequestException("You can't reply to an unsent message.");
    }
    return {
      replyToId,
      replyToType: original.messageType,
      replyToContent: original.content,
      replyToSenderId: original.senderId,
    };
  }

  /**
   * Tha reaction len tin nhan — chi nguoi TRONG hoi thoai (1-1: sender/receiver;
   * va con la ban be; nhom: thanh vien). Moi nguoi 1 reaction; bam lai cung emoji = go (toggle).
   * Tra ve tin nhan da cap nhat de app thay reactions ngay khong cho poll.
   */
  async react(uid: string, messageId: string, emoji: string): Promise<Message> {
    const message = await this.repo.findById(messageId);
    if (!message) {
      throw new NotFoundException('Message not found.');
    }
    if (message.unsent) {
      throw new BadRequestException("You can't react to an unsent message.");
    }

    if (message.groupId) {
      const group = await this.repo.findGroup(message.groupId);
      if (!group || !group.memberIds.includes(uid)) {
        throw new ForbiddenException("You're not a member of this group.");
      }
    } else if (message.senderId !== uid && message.receiverId !== uid) {
      throw new ForbiddenException('Only conversation members can react.');
    } else {
      // (2026-12-15) Da huy ket ban -> hoi thoai chi con xem lai, khong tha/go reaction (giong send)
      const other = message.senderId === uid ? (message.receiverId ?? '') : message.senderId;
      const pair = await this.friendshipsRepo.findPair(uid, other);
      if (!pair || pair.status !== 'ACCEPTED') {
        throw new ForbiddenException('You can only react to messages from friends.');
      }
    }

    const current = message.reactions?.[uid];
    const next = current === emoji ? null : emoji;
    await this.repo.setReaction(messageId, uid, next);

    const reactions = { ...(message.reactions ?? {}) };
    if (next === null) {
      delete reactions[uid];
    } else {
      reactions[uid] = next;
    }
    return { ...message, reactions };
  }

  /** Danh dau da xem — chi nguoi nhan lam duoc. */
  async markSeen(uid: string, messageId: string): Promise<void> {
    const message = await this.repo.findById(messageId);
    if (!message) {
      throw new NotFoundException('Message not found.');
    }
    if (message.receiverId !== uid) {
      throw new ForbiddenException('Only the recipient can mark this as seen.');
    }
    await this.repo.markSeen(messageId);
  }

  /**
   * Tao nhom chat: nguoi tao tu dong vao nhom; tong thanh vien <= 20.
   * Fix 2026-07-26: moi thanh vien PHAI la ban be cua nguoi tao — khong co check
   * nay thi biet uid nguoi la la tao duoc nhom 2 nguoi, lach luat "chi nhan tin
   * voi ban be" cua tin 1-1.
   */
  async createGroup(uid: string, dto: CreateGroupDto): Promise<ChatGroup> {
    const memberIds = [...new Set([uid, ...dto.memberIds])];
    if (memberIds.length > MAX_GROUP_SIZE) {
      throw new BadRequestException(`A group chat can have at most ${MAX_GROUP_SIZE} members.`);
    }
    await this.assertAllFriendsOf(uid, memberIds);

    return this.repo.createGroup({
      groupName: dto.groupName,
      memberIds,
      createdBy: uid,
      createdAt: new Date().toISOString(),
    });
  }

  async listMyGroups(uid: string): Promise<ChatGroup[]> {
    return this.repo.listGroupsByMember(uid);
  }

  /** Chi tiet nhom + ho so cong khai tung thanh vien (phai la thanh vien moi xem duoc). */
  async getGroupDetail(uid: string, groupId: string): Promise<ChatGroupDetail> {
    const group = await this.requireMembership(groupId, uid);
    const members = await Promise.all(
      group.memberIds.map(async (memberUid) => {
        const profile = await this.usersService.getPublicProfile(memberUid).catch(() => null);
        return {
          uid: memberUid,
          fullName: profile?.fullName ?? 'User',
          avatar: profile?.avatar,
        };
      }),
    );
    return { ...group, members };
  }

  /** Doi ten / anh dai dien nhom — moi thanh vien deu doi duoc (kieu Messenger). */
  async updateGroup(uid: string, groupId: string, dto: UpdateGroupDto): Promise<ChatGroup> {
    const group = await this.requireMembership(groupId, uid);
    if (dto.groupName === undefined && dto.avatar === undefined) {
      throw new BadRequestException('At least one field is required: groupName or avatar.');
    }
    await this.repo.updateGroup(groupId, { groupName: dto.groupName, avatar: dto.avatar });
    return {
      ...group,
      groupName: dto.groupName ?? group.groupName,
      avatar: dto.avatar ?? group.avatar,
    };
  }

  /**
   * Them thanh vien: moi thanh vien nhom deu moi duoc, nhung nguoi duoc moi PHAI
   * la ban be cua NGUOI MOI (giu nguyen rao chan "chi ban be" nhu createGroup —
   * khong co check nay la lach duoc luat nhan tin voi nguoi la).
   * (2026-11-30) Chay trong transaction: gioi han 20 + danh sach moi tinh tren ban MOI NHAT.
   */
  async addMembers(uid: string, groupId: string, dto: AddGroupMembersDto): Promise<ChatGroup> {
    return this.repo.mutateGroupInTransaction(groupId, async (fresh) => {
      const group = this.assertMember(fresh, uid);
      const newcomers = [...new Set(dto.memberIds)].filter((id) => !group.memberIds.includes(id));
      if (newcomers.length === 0) {
        throw new BadRequestException('These people are already in the group.');
      }
      const memberIds = [...group.memberIds, ...newcomers];
      if (memberIds.length > MAX_GROUP_SIZE) {
        throw new BadRequestException(`A group chat can have at most ${MAX_GROUP_SIZE} members.`);
      }
      await this.assertAllFriendsOf(uid, newcomers);
      return {
        mutation: { kind: 'update', data: { memberIds } },
        result: { ...group, memberIds },
      };
    });
  }

  /**
   * Xoa thanh vien khoi nhom — CHI nguoi tao nhom (createdBy) lam duoc.
   * (2026-11-30) Transaction: quyen createdBy va memberIds doc tu ban MOI NHAT.
   */
  async removeMember(uid: string, groupId: string, memberUid: string): Promise<ChatGroup> {
    return this.repo.mutateGroupInTransaction(groupId, async (fresh) => {
      const group = this.assertMember(fresh, uid);
      if (group.createdBy !== uid) {
        throw new ForbiddenException('Only the group creator can remove members.');
      }
      if (memberUid === uid) {
        throw new BadRequestException('To leave the group, use Leave group.');
      }
      if (!group.memberIds.includes(memberUid)) {
        throw new NotFoundException('This person is not in the group.');
      }
      const memberIds = group.memberIds.filter((id) => id !== memberUid);
      const mutedBy = (group.mutedBy ?? []).filter((id) => id !== memberUid);
      return {
        mutation: { kind: 'update', data: { memberIds, mutedBy } },
        result: { ...group, memberIds, mutedBy },
      };
    });
  }

  /**
   * Roi nhom: thanh vien cuoi cung roi -> xoa nhom; nguoi tao roi -> chuyen
   * quyen createdBy cho thanh vien con lai dau tien (nhom luon co nguoi quan ly).
   * (2026-11-30) Transaction + xoa nhom thi DON LUON tin nhan cua nhom (best-effort:
   * nhom da bien mat nguyen tu trong transaction; don tin loi chi log, khong bao loi user).
   */
  async leaveGroup(uid: string, groupId: string): Promise<void> {
    const deleted = await this.repo.mutateGroupInTransaction(groupId, async (fresh) => {
      const group = this.assertMember(fresh, uid);
      const memberIds = group.memberIds.filter((id) => id !== uid);
      if (memberIds.length === 0) {
        return { mutation: { kind: 'delete' }, result: true };
      }
      const mutedBy = (group.mutedBy ?? []).filter((id) => id !== uid);
      const createdBy = group.createdBy === uid ? memberIds[0] : group.createdBy;
      return {
        mutation: { kind: 'update', data: { memberIds, mutedBy, createdBy } },
        result: false,
      };
    });
    if (deleted) {
      await this.repo
        .deleteGroupMessages(groupId)
        .catch((e) =>
          this.logger.warn(
            `Failed to delete messages of group ${groupId}: ${(e as Error).message}`,
          ),
        );
    }
  }

  /**
   * Bat/tat thong bao nhom cho rieng minh (mutedBy) — khong dung toi thanh vien khac.
   * (2026-11-30) arrayUnion/arrayRemove thay vi ghi de ca mang mutedBy.
   */
  async setGroupMuted(uid: string, groupId: string, muted: boolean): Promise<ChatGroup> {
    const group = await this.requireMembership(groupId, uid);
    await this.repo.setMemberMuted(groupId, uid, muted);
    const current = new Set(group.mutedBy ?? []);
    if (muted) {
      current.add(uid);
    } else {
      current.delete(uid);
    }
    return { ...group, mutedBy: [...current] };
  }

  /** Nhom phai ton tai va uid phai la thanh vien — tra ve nhom de dung tiep. */
  private async requireMembership(groupId: string, uid: string): Promise<ChatGroup> {
    return this.assertMember(await this.repo.findGroup(groupId), uid);
  }

  /** Ban dong bo cua requireMembership — dung cho nhom doc trong transaction. */
  private assertMember(group: ChatGroup | null, uid: string): ChatGroup {
    if (!group) {
      throw new NotFoundException('Group chat not found.');
    }
    if (!group.memberIds.includes(uid)) {
      throw new ForbiddenException("You're not a member of this group.");
    }
    return group;
  }

  /**
   * (2026-11-30) URL trong tin nhan phai do Snapget tao ra — truoc day nhan chuoi bat ky,
   * goi API truc tiep gui duoc link anh tu trang la (anh theo doi IP nguoi xem, lua dao):
   * - PHOTO / VOICE: file upload qua /upload -> https://res.cloudinary.com
   * - STICKER: bo sticker co dinh Twemoji cua app (CHAT_STICKER_URL_PREFIX)
   * - attachmentUrl (reply bai dang): media cua moment -> Cloudinary; attachmentType di kem.
   */
  private assertMessageUrls(dto: SendMessageDto): void {
    const isCloudinary = (url: string) => this.isHttpsOnHosts(url, CHAT_MEDIA_ALLOWED_HOSTS);
    if (
      (dto.messageType === 'PHOTO' || dto.messageType === 'VOICE') &&
      !isCloudinary(dto.content)
    ) {
      throw new BadRequestException('Media must be uploaded through Snapget.');
    }
    if (
      dto.messageType === 'STICKER' &&
      !this.isAppSticker(dto.content) &&
      !isCloudinary(dto.content)
    ) {
      throw new BadRequestException('Unknown sticker.');
    }
    if (!!dto.attachmentUrl !== !!dto.attachmentType) {
      throw new BadRequestException('attachmentUrl and attachmentType must be sent together.');
    }
    if (dto.attachmentUrl && !isCloudinary(dto.attachmentUrl)) {
      throw new BadRequestException('Attachment must be uploaded through Snapget.');
    }
  }

  /**
   * Sticker Twemoji cua app. So tren URL DA CHUAN HOA va bat URL goc phai trung ban chuan hoa:
   * chi so prefix chuoi thi ".../twemoji@14.0.2/../../evil/repo/x.png" van lot, ma app (OkHttp)
   * se chuan hoa "../" va tai anh tu repo GitHub khac.
   */
  private isAppSticker(url: string): boolean {
    try {
      const { href } = new URL(url);
      return href === url && href.startsWith(CHAT_STICKER_URL_PREFIX);
    } catch {
      return false;
    }
  }

  private isHttpsOnHosts(url: string, hosts: readonly string[]): boolean {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && hosts.includes(parsed.hostname);
    } catch {
      return false;
    }
  }

  /**
   * Moi uid trong [candidateIds] (tru chinh minh) phai la ban be ACCEPTED cua [uid].
   * Fix 2026-07-26 (createGroup) — ap dung cho ca addMembers de khong mo lai lo hong.
   */
  private async assertAllFriendsOf(uid: string, candidateIds: string[]): Promise<void> {
    const friendships = await this.friendshipsRepo.listAccepted(uid);
    const friendIds = new Set(friendships.map((f) => f.userIds.find((id) => id !== uid) ?? ''));
    const strangers = candidateIds.filter((id) => id !== uid && !friendIds.has(id));
    if (strangers.length > 0) {
      throw new ForbiddenException('You can only add friends to a group chat.');
    }
  }

  /** Trang cuoi = tin moi nhat: tra ve doan cuoi cua thread theo page/limit. */
  private paginateLatest(all: Message[], { page, limit }: PaginationDto): PaginatedResult<Message> {
    const start = Math.max(0, all.length - page * limit);
    const end = all.length - (page - 1) * limit;
    return {
      items: end > 0 ? all.slice(start, end) : [],
      page,
      limit,
      total: all.length,
    };
  }

  /** Bao tin nhan moi cho danh sach uid (helper push chung o UsersService). */
  private async pushTo(uids: string[], senderUid: string, dto: SendMessageDto): Promise<void> {
    if (uids.length === 0) {
      return;
    }
    const sender = await this.usersRepo.findByUid(senderUid);
    const preview = dto.messageType === 'TEXT' ? dto.content.slice(0, 80) : this.previewOf(dto);
    // (2026-12-01) data.type de app DANG MO hoi thoai do tai delta ngay (khong doi chu ky poll)
    // va khong hien thong bao cho chinh hoi thoai dang xem. Chi id — khong them noi dung.
    const data: Record<string, string> = { type: CHAT_MESSAGE_PUSH_TYPE, senderId: senderUid };
    if (dto.groupId) {
      data.groupId = dto.groupId;
    }
    await this.usersService.pushToUids(uids, sender?.fullName ?? 'New message', preview, data);
  }

  private previewOf(dto: SendMessageDto): string {
    switch (dto.messageType) {
      case 'VOICE':
        return '🎤 Voice message';
      case 'STICKER':
        return 'Sent a sticker';
      case 'PHOTO':
        return '📷 Photo';
      default:
        return dto.content.slice(0, 80);
    }
  }
}
