import { Injectable } from '@nestjs/common';
import { FieldValue } from 'firebase-admin/firestore';
import { Collections } from '../common/constants';
import { FirebaseService } from '../firebase/firebase.service';
import { ChatGroup, ChatPrefs, ConversationKey, Message } from './entities/message.entity';

/** Ket qua 1 lan sua nhom trong transaction: cap nhat 1 phan, hoac xoa han nhom. */
export type GroupMutation =
  | { kind: 'update'; data: Partial<Pick<ChatGroup, 'memberIds' | 'mutedBy' | 'createdBy'>> }
  | { kind: 'delete' };

/**
 * NOI DUY NHAT cham Firestore cho messages + chatGroups.
 * Giu nguyen tac 1-filter: thread 1-1 = 2 query equality theo senderId, merge trong bo nho.
 */
@Injectable()
export class MessagesRepository {
  constructor(private readonly firebase: FirebaseService) {}

  private get messages() {
    return this.firebase.firestore().collection(Collections.MESSAGES);
  }

  private get groups() {
    return this.firebase.firestore().collection(Collections.CHAT_GROUPS);
  }

  private get prefs() {
    return this.firebase.firestore().collection(Collections.CHAT_PREFS);
  }

  async createMessage(msg: Omit<Message, 'messageId'>): Promise<Message> {
    // (2026-12-01) updatedAt = moc thay doi cuoi — poll delta doc theo field nay.
    const full = { ...msg, updatedAt: msg.updatedAt ?? msg.sendTime };
    // Firestore khong nhan undefined -> loai field rong truoc khi ghi.
    const data = Object.fromEntries(Object.entries(full).filter(([, v]) => v !== undefined));
    const ref = await this.messages.add(data);
    return { messageId: ref.id, ...full };
  }

  async findById(messageId: string): Promise<Message | null> {
    const snap = await this.messages.doc(messageId).get();
    if (!snap.exists) {
      return null;
    }
    return this.toMessage(snap.id, snap.data() ?? {});
  }

  /**
   * Thread 1-1 giua a va b: (sender=a & receiver=b) + (sender=b & receiver=a).
   * 2 filter equality tren query — Firestore merge duoc single-field index,
   * KHONG can composite index. Truoc day chi filter senderId roi loc receiver
   * trong bo nho -> moi lan poll (5s/lan) doc TOAN BO outbox cua ca 2 user.
   */
  async listBetween(a: string, b: string): Promise<Message[]> {
    const [sentSnap, receivedSnap] = await Promise.all([
      this.messages.where('senderId', '==', a).where('receiverId', '==', b).get(),
      this.messages.where('senderId', '==', b).where('receiverId', '==', a).get(),
    ]);
    return [...sentSnap.docs, ...receivedSnap.docs]
      .map((d) => this.toMessage(d.id, d.data()))
      .sort((x, y) => x.sendTime.localeCompare(y.sendTime));
  }

  /** Moi tin nhan 1-1 lien quan toi uid (gui + nhan) — phuc vu danh sach hoi thoai. */
  async listInvolving(uid: string): Promise<Message[]> {
    const [sentSnap, receivedSnap] = await Promise.all([
      this.messages.where('senderId', '==', uid).get(),
      this.messages.where('receiverId', '==', uid).get(),
    ]);
    return [...sentSnap.docs, ...receivedSnap.docs].map((d) => this.toMessage(d.id, d.data()));
  }

  /**
   * (2026-12-01) Tin 1-1 giua a va b co `updatedAt > since` — poll DELTA: moi lan chi doc
   * vai doc vua doi thay vi ca thread. `orderBy + limit` de 1 lan poll khong bao gio doc
   * qua [max] doc / chieu (service thay du max thi bao app tai lai toan bo).
   *
   * ⚠️ Can composite index (senderId, receiverId, updatedAt). Chua tao -> Firestore nem
   * FAILED_PRECONDITION (code 9); service bat loi do va lui ve [listBetween] (cham nhung dung).
   */
  async listBetweenChangedSince(
    a: string,
    b: string,
    since: string,
    max: number,
  ): Promise<Message[]> {
    const query = (from: string, to: string) =>
      this.messages
        .where('senderId', '==', from)
        .where('receiverId', '==', to)
        .where('updatedAt', '>', since)
        .orderBy('updatedAt')
        .limit(max)
        .get();
    const [sentSnap, receivedSnap] = await Promise.all([query(a, b), query(b, a)]);
    return [...sentSnap.docs, ...receivedSnap.docs].map((d) => this.toMessage(d.id, d.data()));
  }

  /** (2026-12-01) Tin nhom co `updatedAt > since`. Can composite index (groupId, updatedAt). */
  async listGroupChangedSince(groupId: string, since: string, max: number): Promise<Message[]> {
    const snap = await this.messages
      .where('groupId', '==', groupId)
      .where('updatedAt', '>', since)
      .orderBy('updatedAt')
      .limit(max)
      .get();
    return snap.docs.map((d) => this.toMessage(d.id, d.data()));
  }

  async listByGroup(groupId: string): Promise<Message[]> {
    const snap = await this.messages.where('groupId', '==', groupId).get();
    return snap.docs
      .map((d) => this.toMessage(d.id, d.data()))
      .sort((x, y) => x.sendTime.localeCompare(y.sendTime));
  }

  async markSeen(messageId: string): Promise<void> {
    await this.messages.doc(messageId).update({ isSeen: true, updatedAt: nowIso() });
  }

  /**
   * Thu hoi tin (2026-11-30): giu doc (de thread hien "Message unsent" dung vi tri) nhung XOA
   * noi dung, media dinh kem va reaction. Cac tin dang REPLY tin nay cung bi xoa doan trich
   * dan (replyToContent la snapshot — khong xoa thi noi dung thu hoi van lo qua trich dan).
   */
  async unsendMessage(messageId: string, unsentAt: string): Promise<void> {
    const db = this.firebase.firestore();
    const replies = await this.messages.where('replyToId', '==', messageId).get();
    const batch = db.batch();
    batch.update(this.messages.doc(messageId), {
      unsent: true,
      unsentAt,
      content: '',
      attachmentUrl: FieldValue.delete(),
      attachmentType: FieldValue.delete(),
      reactions: {},
      updatedAt: unsentAt,
    });
    // Mot tin hiem khi co >400 reply; van chia lo cho an toan gioi han 500 thao tac/batch
    const replyDocs = replies.docs;
    replyDocs
      .slice(0, 400)
      .forEach((d) =>
        batch.update(d.ref, { replyToContent: '', replyToUnsent: true, updatedAt: unsentAt }),
      );
    await batch.commit();
    for (let i = 400; i < replyDocs.length; i += 450) {
      const more = db.batch();
      replyDocs
        .slice(i, i + 450)
        .forEach((d) =>
          more.update(d.ref, { replyToContent: '', replyToUnsent: true, updatedAt: unsentAt }),
        );
      await more.commit();
    }
  }

  // ==== Cai dat hoi thoai rieng cua user (chatPrefs/{uid}) — 2026-11-30 ====

  async getChatPrefs(uid: string): Promise<ChatPrefs> {
    const snap = await this.prefs.doc(uid).get();
    const data = snap.data() ?? {};
    return {
      pinned: (data.pinned ?? []) as ConversationKey[],
      mutedUsers: data.mutedUsers ?? [],
      clearedAt: data.clearedAt ?? {},
    };
  }

  /** Ghi de danh sach ghim (service da loc muc het hieu luc + kiem gioi han 4). */
  async setPinned(uid: string, pinned: ConversationKey[]): Promise<void> {
    await this.prefs.doc(uid).set({ pinned }, { merge: true });
  }

  /** Bat/tat thong bao chat 1-1 voi [friendUid] — arrayUnion/arrayRemove nguyen tu. */
  async setUserMuted(uid: string, friendUid: string, muted: boolean): Promise<void> {
    await this.prefs.doc(uid).set(
      {
        mutedUsers: muted ? FieldValue.arrayUnion(friendUid) : FieldValue.arrayRemove(friendUid),
      },
      { merge: true },
    );
  }

  /** Dat moc xoa lich su cho 1 hoi thoai (chi anh huong [uid]). */
  async setClearedAt(uid: string, key: ConversationKey, at: string): Promise<void> {
    await this.prefs.doc(uid).set({ clearedAt: { [key]: at } }, { merge: true });
  }

  /** Dat/go reaction cua 1 user tren tin nhan: emoji = null -> xoa khoi map. */
  async setReaction(messageId: string, uid: string, emoji: string | null): Promise<void> {
    await this.messages.doc(messageId).update({
      [`reactions.${uid}`]: emoji === null ? FieldValue.delete() : emoji,
      updatedAt: nowIso(),
    });
  }

  // ==== Nhom chat ====

  async createGroup(group: Omit<ChatGroup, 'groupId'>): Promise<ChatGroup> {
    const ref = await this.groups.add(group);
    return { groupId: ref.id, ...group };
  }

  async findGroup(groupId: string): Promise<ChatGroup | null> {
    const snap = await this.groups.doc(groupId).get();
    if (!snap.exists) {
      return null;
    }
    return this.toGroup(snap.id, snap.data() ?? {});
  }

  async listGroupsByMember(uid: string): Promise<ChatGroup[]> {
    const snap = await this.groups.where('memberIds', 'array-contains', uid).get();
    return snap.docs.map((d) => this.toGroup(d.id, d.data()));
  }

  /** Cap nhat 1 phan nhom (ten/avatar/memberIds/mutedBy/createdBy) — loai field undefined. */
  async updateGroup(
    groupId: string,
    data: Partial<Pick<ChatGroup, 'groupName' | 'avatar' | 'memberIds' | 'mutedBy' | 'createdBy'>>,
  ): Promise<void> {
    const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
    await this.groups.doc(groupId).update(clean);
  }

  /**
   * Doi thanh vien nhom AN TOAN khi nhieu nguoi sua cung luc (2026-11-30): doc nhom TRONG
   * transaction, goi [decide] voi ban MOI NHAT roi ghi ket qua. Truoc day service doc nhom ->
   * tinh memberIds moi -> ghi de ca mang: 2 thanh vien them nguoi cung luc thi 1 thay doi bi
   * mat, them + xoa cung luc thi nguoi vua bi xoa "song lai".
   * Firestore tu chay lai [decide] neu doc nhom bi sua giua chung -> [decide] phai khong co
   * tac dung phu ngoai viec doc. Loi HttpException nem trong [decide] duoc nem nguyen ra ngoai.
   */
  async mutateGroupInTransaction<T>(
    groupId: string,
    decide: (group: ChatGroup | null) => Promise<{ mutation: GroupMutation; result: T }>,
  ): Promise<T> {
    const ref = this.groups.doc(groupId);
    return this.firebase.firestore().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const group = snap.exists ? this.toGroup(snap.id, snap.data() ?? {}) : null;
      const { mutation, result } = await decide(group);
      if (mutation.kind === 'delete') {
        tx.delete(ref);
      } else {
        const clean = Object.fromEntries(
          Object.entries(mutation.data).filter(([, v]) => v !== undefined),
        );
        tx.update(ref, clean);
      }
      return result;
    });
  }

  /** Bat/tat thong bao nhom cho 1 nguoi — arrayUnion/arrayRemove nguyen tu, khong ghi de mang. */
  async setMemberMuted(groupId: string, uid: string, muted: boolean): Promise<void> {
    await this.groups
      .doc(groupId)
      .update({ mutedBy: muted ? FieldValue.arrayUnion(uid) : FieldValue.arrayRemove(uid) });
  }

  /**
   * Xoa toan bo tin nhan cua 1 nhom (2026-11-30 — goi sau khi nhom bi xoa). Truoc day tin
   * nhan nhom bi bo lai trong collection `messages` vinh vien, khong ai truy cap duoc.
   * Batch toi da 500 thao tac -> chia khoi 450. Tin nhan khong co subcollection.
   * File media tren Cloudinary KHONG xoa (giong xoa moment).
   */
  async deleteGroupMessages(groupId: string): Promise<number> {
    const snap = await this.messages.where('groupId', '==', groupId).get();
    const db = this.firebase.firestore();
    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = db.batch();
      snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    return snap.size;
  }

  private toGroup(groupId: string, data: FirebaseFirestore.DocumentData): ChatGroup {
    return {
      groupId,
      groupName: data.groupName ?? '',
      avatar: data.avatar,
      memberIds: data.memberIds ?? [],
      createdBy: data.createdBy ?? '',
      createdAt: data.createdAt ?? '',
      mutedBy: data.mutedBy ?? [],
    };
  }

  private toMessage(messageId: string, data: FirebaseFirestore.DocumentData): Message {
    return {
      messageId,
      senderId: data.senderId ?? '',
      // Fallback recipientId CHI cho doc prototype cu; LUU Y: listBetween/listInvolving
      // query theo field receiverId nen doc cu KHONG hien trong thread/hoi thoai
      // (chap nhan — data prototype, xoa collection messages cu khi test that)
      receiverId: data.receiverId ?? data.recipientId,
      groupId: data.groupId,
      messageType: data.messageType ?? 'TEXT',
      content: data.content ?? '',
      sendTime: data.sendTime ?? data.createdAt ?? '',
      isSeen: data.isSeen ?? data.isRead ?? false,
      attachmentUrl: data.attachmentUrl,
      attachmentType: data.attachmentType,
      reactions: data.reactions ?? {},
      replyToId: data.replyToId,
      replyToType: data.replyToType,
      replyToContent: data.replyToContent,
      replyToSenderId: data.replyToSenderId,
      unsent: data.unsent === true ? true : undefined,
      replyToUnsent: data.replyToUnsent === true ? true : undefined,
      // Doc truoc 2026-12-01 khong co updatedAt -> coi nhu thay doi luc gui
      updatedAt: data.updatedAt ?? data.sendTime ?? data.createdAt ?? '',
    };
  }
}

/**
 * Moc `updatedAt` cho moi lan SUA tin (seen / reaction) — ISO de so sanh chuoi duoc voi
 * `since` ma app gui len (cung dinh dang voi `sendTime`).
 */
function nowIso(): string {
  return new Date().toISOString();
}
