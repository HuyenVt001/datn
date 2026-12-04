import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { STREAK_MILESTONES } from '../common/constants';
import { PaginatedResult, PaginationDto } from '../common/dto/pagination.dto';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { FramesService } from '../frames/frames.service';
import { FriendshipsRepository } from '../friendships/friendships.repository';
import { AiQuestResult } from '../quests/entities/quest.entity';
import { QuestsService } from '../quests/quests.service';
import { UsersRepository } from '../users/users.repository';
import { UsersService } from '../users/users.service';
import { CreateMomentDto } from './dto/create-moment.dto';
import { Moment, Reaction } from './entities/moment.entity';
import { MomentsRepository } from './moments.repository';

/**
 * Response POST /moments: moment vua tao + (tuy chon) ket qua AI xac minh quest AI
 * hom nay (2026-08-15). `aiQuest` CHI co khi server bat AI, moment la PHOTO, hom nay
 * co quest AI va user chua xong — con lai y het Moment (app cu bo qua field la).
 */
/**
 * Ket qua streak cua lan dang bai (2026-11-15 — UI Playful v2 cua app): app dung de
 * hien man an mung "streak +1" / moc streak + khung vua mo. Chi co khi tinh duoc
 * streak (loi cap nhat streak -> khong co field). THEM field = an toan voi app cu.
 */
export interface MomentStreakResult {
  personalStreak: number;
  /** true chi o bai DAU TIEN trong ngay (streak vua doi). */
  increased: boolean;
  /** Moc 3/7/14/30 vua cham (chi khi increased), nguoc lai null. */
  milestone: number | null;
  /** Khung moc streak vua mo khoa (null neu khong cham moc / admin chua tao khung). */
  unlockedFrameId: string | null;
}

export type CreatedMoment = Moment & { aiQuest?: AiQuestResult; streak?: MomentStreakResult };

@Injectable()
export class MomentsService {
  private readonly logger = new Logger(MomentsService.name);

  constructor(
    private readonly repo: MomentsRepository,
    private readonly usersService: UsersService,
    private readonly usersRepo: UsersRepository,
    private readonly friendshipsRepo: FriendshipsRepository,
    private readonly questsService: QuestsService,
    private readonly framesService: FramesService,
  ) {}

  /**
   * Dang moment: tao doc -> tang personal streak + quest -> tra response NGAY;
   * 2 hook nang (dem bai mo khung POST_COUNT + FCM ca danh sach ban) chay SAU
   * response. mediaUrl da qua POST /upload (Cloudinary da enforce gioi han).
   */
  async create(
    authUser: AuthUser,
    dto: CreateMomentDto,
    coopUserId?: string,
  ): Promise<CreatedMoment> {
    // Chong dang TRUNG: client timeout roi bam dang lai — request dau da tao bai
    // thanh cong nhung response khong ve kip. Cung clientRequestId -> tra bai cu.
    if (dto.clientRequestId) {
      const existing = await this.repo.findByClientRequestId(authUser.uid, dto.clientRequestId);
      if (existing) {
        return existing;
      }
    }

    const moment = await this.repo.create({
      userId: authUser.uid,
      contentType: dto.contentType,
      mediaUrl: dto.mediaUrl,
      frameId: dto.frameId,
      caption: dto.caption,
      coopUserId, // co-op capture: moment chung cua 2 nguoi
      postTime: new Date().toISOString(),
      clientRequestId: dto.clientRequestId,
    });

    // Business rule: mo app + upload >= 1 moment/ngay -> tang personal streak.
    let personalStreak = 0;
    let streakIncreased = false;
    let streakKnown = false;
    try {
      const result = await this.usersService.registerActivityForStreakDetailed(authUser.uid);
      personalStreak = result.personalStreak;
      streakIncreased = result.increased;
      streakKnown = true;
    } catch (e) {
      this.logger.warn(`Failed to update personal streak: ${(e as Error).message}`);
    }

    // Quest: dang bai = hoan thanh POST_MOMENT; dong thoi xet thuong khung theo moc streak.
    const unlockedFrameId = await this.questsService
      .registerMomentPosted(authUser.uid, personalStreak)
      .catch((e: Error) => {
        this.logger.warn(`Failed to update quest: ${e.message}`);
        return undefined;
      });

    const streak: MomentStreakResult | undefined = streakKnown
      ? {
          personalStreak,
          increased: streakIncreased,
          // Moc chuan 3/7/14/30 HOAC vua mo khung streak tuy chinh cua admin -> app bat confetti
          milestone:
            streakIncreased && (STREAK_MILESTONES.includes(personalStreak) || unlockedFrameId)
              ? personalStreak
              : null,
          unlockedFrameId: (streakIncreased && unlockedFrameId) || null,
        }
      : undefined;

    // Quest AI (2026-08-15): anh vua dang co chua vat the cua quest AI hom nay khong?
    // Await vi user can thay ket qua ngay trong response (toast) — QuestsService tu
    // gioi han timeout 3s + tra SKIPPED, va chi goi AI service khi user CHUA xong quest AI.
    // Loi o day KHONG BAO GIO lam fail dang bai.
    const aiQuest = await this.questsService.verifyAiQuest(authUser.uid, moment).catch((e) => {
      this.logger.warn(`Failed to verify AI quest: ${(e as Error).message}`);
      return undefined;
    });

    // 2 hook NANG chay fire-and-forget SAU response (fix 2026-08-03): dem tong bai
    // + FCM ca danh sach ban truoc day duoc await lam POST /moments cham nhieu giay
    // tren Render free (2 user coop cung dang 1 luc la client timeout du bai DA len).
    // Ket qua 2 hook nay user khong can thay ngay trong response.
    void this.unlockPostCountFrames(authUser.uid).catch((e) => {
      this.logger.warn(`Failed to unlock post-count frames: ${(e as Error).message}`);
    });
    void this.notifyFriends(authUser).catch((e) => {
      this.logger.warn(`Failed to send FCM: ${(e as Error).message}`);
    });

    return {
      ...moment,
      ...(aiQuest ? { aiQuest } : {}),
      ...(streak ? { streak } : {}),
    };
  }

  /**
   * Feed = moment cua minh + ban be, sort postTime desc, paginate trong bo nho.
   * Gom ca moment CHUP CHUNG ma minh/ban be la NGUOI NHAN (coopUserId) —
   * moment co-op luu userId = nguoi moi nen thieu buoc nay la "moment cua ca 2"
   * chi hien voi 1 nguoi.
   */
  async getFeed(uid: string, pagination: PaginationDto): Promise<PaginatedResult<Moment>> {
    const friendships = await this.friendshipsRepo.listAccepted(uid);
    const friendIds = friendships.map((f) => f.userIds.find((id) => id !== uid) ?? '');
    const ids = [uid, ...friendIds];
    const [own, coop] = await Promise.all([
      this.repo.listByUserIds(ids),
      this.repo.listByCoopUserIds(ids),
    ]);
    return this.paginate(this.mergeMoments(own, coop), pagination);
  }

  /** Moment cua chinh minh (profile: calendar + dem tong so bai) — gom ca moment chup chung. */
  async listMine(uid: string, pagination: PaginationDto): Promise<PaginatedResult<Moment>> {
    const [own, coop] = await Promise.all([
      this.repo.listByUserIds([uid]),
      this.repo.listByCoopUserIds([uid]),
    ]);
    return this.paginate(this.mergeMoments(own, coop), pagination);
  }

  /** Moment cua 1 user khac — CHI ban be (hoac chinh minh) xem duoc; gom ca moment chup chung. */
  async listOfUser(
    currentUid: string,
    targetUid: string,
    pagination: PaginationDto,
  ): Promise<PaginatedResult<Moment>> {
    if (targetUid !== currentUid) {
      const pair = await this.friendshipsRepo.findPair(currentUid, targetUid);
      if (!pair || pair.status !== 'ACCEPTED') {
        throw new ForbiddenException("You can only view friends' moments.");
      }
    }
    const [own, coop] = await Promise.all([
      this.repo.listByUserIds([targetUid]),
      this.repo.listByCoopUserIds([targetUid]),
    ]);
    return this.paginate(this.mergeMoments(own, coop), pagination);
  }

  /** Khung dieu kien POST_COUNT: dem tong bai cua user roi mo cac khung dat nguong. */
  private async unlockPostCountFrames(uid: string): Promise<void> {
    const count = await this.repo.countByUserId(uid);
    await this.framesService.unlockByThreshold(uid, 'POST_COUNT', count);
  }

  /** Gop 2 danh sach moment, khu trung theo momentId, sort postTime desc. */
  private mergeMoments(own: Moment[], coop: Moment[]): Moment[] {
    const seen = new Set(own.map((m) => m.momentId));
    const merged = [...own, ...coop.filter((m) => !seen.has(m.momentId))];
    return merged.sort((a, b) => b.postTime.localeCompare(a.postTime));
  }

  /** Phan trang trong bo nho (list da sort postTime desc tu repository). */
  private paginate(moments: Moment[], { page, limit }: PaginationDto): PaginatedResult<Moment> {
    const start = (page - 1) * limit;
    return {
      items: moments.slice(start, start + limit),
      page,
      limit,
      total: moments.length,
    };
  }

  /** Xoa moment — CHI chu bai xoa duoc (nguoi duoc tag co-op cung khong). */
  async delete(momentId: string, uid: string): Promise<void> {
    const moment = await this.repo.findById(momentId);
    if (!moment) {
      throw new NotFoundException('Post not found.');
    }
    if (moment.userId !== uid) {
      throw new ForbiddenException('Only the owner can delete this post.');
    }
    await this.repo.delete(momentId);
  }

  /** He thong tu danh dau da xem khi user luot qua moment tren feed. */
  async markSeen(momentId: string, viewerId: string): Promise<void> {
    const moment = await this.getMomentForInteraction(momentId, viewerId);
    await this.repo.markSeen(moment.momentId, viewerId);
  }

  /** Tha emoji (reaction bay). (Friend streak khi tha reaction da bo 2026-11-15.) */
  async react(momentId: string, reactorId: string, emojiType: string): Promise<Reaction> {
    await this.getMomentForInteraction(momentId, reactorId);
    return this.repo.addReaction(momentId, reactorId, emojiType);
  }

  async listReactions(momentId: string, viewerId: string): Promise<Reaction[]> {
    await this.getMomentForInteraction(momentId, viewerId);
    return this.repo.listReactions(momentId);
  }

  /**
   * Lay moment de TUONG TAC (seen/reaction) — chi nguoi thay duoc moment tren
   * feed moi duoc tuong tac (fix 2026-07-26: truoc day ai cam momentId cung
   * seen/react duoc, ke ca nguoi la): chinh chu bai / nguoi chup chung /
   * ban be cua MOT TRONG HAI nguoi tren anh.
   */
  private async getMomentForInteraction(momentId: string, uid: string): Promise<Moment> {
    const moment = await this.repo.findById(momentId);
    if (!moment) {
      throw new NotFoundException('Post not found.');
    }
    if (moment.userId === uid || moment.coopUserId === uid) {
      return moment;
    }
    const authorPair = await this.friendshipsRepo.findPair(uid, moment.userId);
    if (authorPair?.status === 'ACCEPTED') {
      return moment;
    }
    if (moment.coopUserId) {
      const coopPair = await this.friendshipsRepo.findPair(uid, moment.coopUserId);
      if (coopPair?.status === 'ACCEPTED') {
        return moment;
      }
    }
    throw new ForbiddenException("You can only interact with friends' posts.");
  }

  /** Bao ban be "X da dang khoanh khac moi" (helper push chung o UsersService). */
  private async notifyFriends(authUser: AuthUser): Promise<void> {
    const friendships = await this.friendshipsRepo.listAccepted(authUser.uid);
    const friendIds = friendships.map((f) => f.userIds.find((id) => id !== authUser.uid) ?? '');
    if (friendIds.length === 0) {
      return;
    }
    const me = await this.usersRepo.findByUid(authUser.uid);
    const senderName = me?.fullName ?? 'Your friend';
    await this.usersService.pushToUids(
      friendIds,
      'Snapget',
      `${senderName} just posted a new moment!`,
    );
  }
}
