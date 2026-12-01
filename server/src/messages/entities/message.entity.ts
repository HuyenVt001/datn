export type MessageType = 'TEXT' | 'VOICE' | 'EMOJI' | 'STICKER' | 'PHOTO';

/** Loai media dinh kem theo tin nhan (reply bai dang gui kem anh/video cua bai). */
export type AttachmentType = 'PHOTO' | 'VIDEO';

/**
 * Thuc the Message. 1-1 -> co receiverId; nhom -> co groupId (mot trong hai null).
 * content = van ban (TEXT/EMOJI) hoac URL file (VOICE/STICKER/PHOTO — upload qua /upload).
 * attachmentUrl/attachmentType: media dinh kem (tin reply bai dang mang anh/video cua bai).
 * reactions: map uid -> emoji (moi nguoi toi da 1 reaction, bam lai emoji cu = bo).
 * replyToId + replyTo*: tin nay REPLY 1 tin khac trong cung hoi thoai (kieu Messenger) —
 * server snapshot type/content/senderId cua tin goc de app ve khoi trich dan
 * khong can lookup (tin goc co the nam ngoai trang thread dang tai).
 */
export interface Message {
  messageId: string;
  senderId: string;
  receiverId?: string;
  groupId?: string;
  messageType: MessageType;
  content: string;
  sendTime: string; // ISO string
  isSeen: boolean;
  attachmentUrl?: string;
  attachmentType?: AttachmentType;
  reactions?: Record<string, string>;
  replyToId?: string;
  replyToType?: MessageType;
  replyToContent?: string;
  replyToSenderId?: string;
  /** (2026-11-30) Tin da bi nguoi gui THU HOI: content rong, khong con media/reaction — app hien "Message unsent". */
  unsent?: boolean;
  /** (2026-11-30) Tin GOC ma tin nay reply da bi thu hoi — replyToContent da bi xoa. */
  replyToUnsent?: boolean;
  /**
   * (2026-12-01) Moc thay doi cuoi (gui / seen / reaction / thu hoi) — poll DELTA doc theo field
   * nay (`GET .../changes?since=`). Doc cu khong co field -> repo tra ve `sendTime`.
   */
  updatedAt?: string;
}

/** (2026-12-01) Ket qua poll delta 1 hoi thoai. */
export interface ThreadChanges {
  /** Tin MOI hoac vua BI SUA tu `since` (cu -> moi theo sendTime) — app upsert theo messageId. */
  items: Message[];
  /** Gui lai o lan poll sau lam `since`. */
  cursor: string;
  /** true = qua nhieu thay doi trong 1 lan -> app tai lai trang 1 thay vi upsert. */
  truncated: boolean;
}

/**
 * Nhom chat (Chat_Group + Group_Member gop thanh memberIds[]).
 * avatar: URL Cloudinary (doi qua PATCH /messages/groups/:id, upload truoc qua /upload).
 * mutedBy: uid da tat thong bao nhom — sendToGroup bo qua khi gui FCM.
 */
export interface ChatGroup {
  groupId: string;
  groupName: string;
  avatar?: string;
  memberIds: string[]; // <= MAX_GROUP_SIZE
  createdBy: string;
  createdAt: string;
  mutedBy?: string[];
}

/** Thong tin cong khai 1 thanh vien nhom (phuc vu man cai dat nhom o app). */
export interface GroupMemberSummary {
  uid: string;
  fullName: string;
  avatar?: string;
}

/** Chi tiet nhom = nhom + ho so cong khai tung thanh vien. */
export interface ChatGroupDetail extends ChatGroup {
  members: GroupMemberSummary[];
}

/** Khoa 1 hoi thoai trong chatPrefs: "u:<uid ban be>" (1-1) | "g:<groupId>" (nhom). */
export type ConversationKey = `u:${string}` | `g:${string}`;

/** Cai dat hoi thoai RIENG cua 1 user (collection chatPrefs, doc id = uid). */
export interface ChatPrefs {
  /** Hoi thoai ghim, theo thu tu ghim (cu -> moi), toi da MAX_PINNED_CONVERSATIONS. */
  pinned: ConversationKey[];
  /** uid ban be da tat thong bao chat 1-1 (nhom van dung chatGroups.mutedBy). */
  mutedUsers: string[];
  /** Moc "xoa lich su" theo hoi thoai: tin co sendTime <= moc nay bi an voi RIENG user nay. */
  clearedAt: Record<string, string>;
}

/** 1 hoi thoai ghim tra ve cho app. */
export interface PinnedConversation {
  type: 'USER' | 'GROUP';
  id: string;
}

/** 1 ket qua tim kiem: tin khop + vi tri tinh tu CUOI thread (0 = tin moi nhat) de app nhay toi. */
export interface MessageSearchHit {
  message: Message;
  indexFromEnd: number;
}

/** 1 anh/video trong hoi thoai (tin PHOTO hoac media dinh kem tin reply bai dang). */
export interface ConversationMediaItem {
  messageId: string;
  url: string;
  isVideo: boolean;
  senderId: string;
  sendTime: string;
  indexFromEnd: number;
}

/** 1 dong trong danh sach hoi thoai (tin nhan moi nhat voi tung nguoi). */
export interface ConversationSummary {
  counterpartId: string;
  lastMessage: Message;
}
