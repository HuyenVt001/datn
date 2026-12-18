import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MAX_GROUP_SIZE } from '../common/constants';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { FriendshipsRepository } from '../friendships/friendships.repository';
import { UsersRepository } from '../users/users.repository';
import { UsersService } from '../users/users.service';
import { SendMessageDto } from './dto/send-message.dto';
import { GroupMutation, MessagesRepository } from './messages.repository';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  let service: MessagesService;
  let repo: jest.Mocked<MessagesRepository>;
  let usersRepo: jest.Mocked<UsersRepository>;
  let usersService: jest.Mocked<UsersService>;
  let friendshipsRepo: jest.Mocked<FriendshipsRepository>;
  /** Cac mutation ma service ghi qua mutateGroupInTransaction (thay cho updateGroup/deleteGroup cu). */
  let applied: GroupMutation[];

  const me: AuthUser = { uid: 'me' };
  const textDto = (extra: Partial<SendMessageDto>): SendMessageDto =>
    ({ messageType: 'TEXT', content: 'hi', ...extra }) as SendMessageDto;

  beforeEach(() => {
    applied = [];
    repo = {
      createMessage: jest.fn().mockResolvedValue({ messageId: 'msg1' }),
      findById: jest.fn(),
      listBetween: jest.fn(),
      listInvolving: jest.fn(),
      listByGroup: jest.fn(),
      markSeen: jest.fn(),
      setReaction: jest.fn().mockResolvedValue(undefined),
      createGroup: jest.fn(),
      findGroup: jest.fn(),
      listGroupsByMember: jest.fn(),
      updateGroup: jest.fn().mockResolvedValue(undefined),
      // Gia lap transaction: doc nhom qua findGroup (= ban MOI NHAT), chay decide, ghi lai mutation
      mutateGroupInTransaction: jest.fn(
        async (
          groupId: string,
          decide: (g: unknown) => Promise<{ mutation: GroupMutation; result: unknown }>,
        ) => {
          const { mutation, result } = await decide(await repo.findGroup(groupId));
          applied.push(mutation);
          return result;
        },
      ),
      setMemberMuted: jest.fn().mockResolvedValue(undefined),
      deleteGroupMessages: jest.fn().mockResolvedValue(0),
      getChatPrefs: jest.fn().mockResolvedValue({ pinned: [], mutedUsers: [], clearedAt: {} }),
      setPinned: jest.fn().mockResolvedValue(undefined),
      setUserMuted: jest.fn().mockResolvedValue(undefined),
      setClearedAt: jest.fn().mockResolvedValue(undefined),
      unsendMessage: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<MessagesRepository>;
    usersRepo = {
      findByUid: jest.fn().mockResolvedValue(null),
    } as unknown as jest.Mocked<UsersRepository>;
    friendshipsRepo = {
      findPair: jest.fn(),
      listAccepted: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<FriendshipsRepository>;

    usersService = {
      pushToUids: jest.fn().mockResolvedValue(0),
      getPublicProfile: jest.fn().mockResolvedValue({ uid: 'x', fullName: 'X' }),
    } as unknown as jest.Mocked<UsersService>;

    service = new MessagesService(repo, usersRepo, usersService, friendshipsRepo);
  });

  describe('send', () => {
    it('error when both receiverId and groupId are set (or neither)', async () => {
      await expect(service.send(me, textDto({}))).rejects.toThrow(BadRequestException);
      await expect(service.send(me, textDto({ receiverId: 'a', groupId: 'g' }))).rejects.toThrow(
        BadRequestException,
      );
    });

    it('blocks 1-1 messages when not friends', async () => {
      friendshipsRepo.findPair.mockResolvedValue(null);
      await expect(service.send(me, textDto({ receiverId: 'stranger' }))).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('1-1 send succeeds (friends only)', async () => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);

      const result = await service.send(me, textDto({ receiverId: 'friend' }));

      expect(repo.createMessage).toHaveBeenCalledWith(
        expect.objectContaining({ senderId: 'me', receiverId: 'friend', isSeen: false }),
      );
      expect(result.messageId).toBe('msg1');
    });

    it("blocks sending to a group you're not in", async () => {
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['a', 'b'] } as never);
      await expect(service.send(me, textDto({ groupId: 'g' }))).rejects.toThrow(ForbiddenException);
    });

    it('reply 1-1: snapshots type/content/sender of the original into the new message', async () => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
      repo.findById.mockResolvedValue({
        messageId: 'orig',
        senderId: 'friend',
        receiverId: 'me',
        messageType: 'PHOTO',
        content: 'https://img.example/a.jpg',
      } as never);

      await service.send(me, textDto({ receiverId: 'friend', replyToId: 'orig' }));

      expect(repo.createMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          replyToId: 'orig',
          replyToType: 'PHOTO',
          replyToContent: 'https://img.example/a.jpg',
          replyToSenderId: 'friend',
        }),
      );
    });

    it('blocks replying to a message NOT in the conversation (another pair / a group)', async () => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
      repo.findById.mockResolvedValue({
        messageId: 'orig',
        senderId: 'x',
        receiverId: 'y',
      } as never);

      await expect(
        service.send(me, textDto({ receiverId: 'friend', replyToId: 'orig' })),
      ).rejects.toThrow(BadRequestException);
      expect(repo.createMessage).not.toHaveBeenCalled();
    });

    it('reply in group: the original must belong to the SAME group', async () => {
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['me', 'a'] } as never);
      repo.findById.mockResolvedValue({
        messageId: 'orig',
        senderId: 'a',
        groupId: 'OTHER_GROUP',
      } as never);

      await expect(service.send(me, textDto({ groupId: 'g', replyToId: 'orig' }))).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('createGroup', () => {
    it(`blocks groups over ${MAX_GROUP_SIZE} members`, async () => {
      const tooMany = Array.from({ length: MAX_GROUP_SIZE }, (_, i) => `u${i}`);
      await expect(
        service.createGroup('me', { groupName: 'g', memberIds: tooMany }),
      ).rejects.toThrow(BadRequestException);
    });

    it('creator joins automatically + duplicates removed', async () => {
      repo.createGroup.mockResolvedValue({ groupId: 'g1' } as never);
      friendshipsRepo.listAccepted.mockResolvedValue([
        { userIds: ['me', 'a'], status: 'ACCEPTED' },
      ] as never);

      await service.createGroup('me', { groupName: 'g', memberIds: ['a', 'a', 'me'] });

      expect(repo.createGroup).toHaveBeenCalledWith(
        expect.objectContaining({ memberIds: ['me', 'a'], createdBy: 'me' }),
      );
    });

    it('blocks adding STRANGERS to a group (friends only)', async () => {
      friendshipsRepo.listAccepted.mockResolvedValue([
        { userIds: ['me', 'a'], status: 'ACCEPTED' },
      ] as never);

      await expect(
        service.createGroup('me', { groupName: 'g', memberIds: ['a', 'stranger'] }),
      ).rejects.toThrow(ForbiddenException);
      expect(repo.createGroup).not.toHaveBeenCalled();
    });
  });

  describe('group management', () => {
    const group = () => ({
      groupId: 'g',
      groupName: 'Squad',
      memberIds: ['creator', 'me', 'other'],
      createdBy: 'creator',
      createdAt: '2026-01-01',
      mutedBy: [] as string[],
    });

    beforeEach(() => {
      repo.findGroup.mockResolvedValue(group() as never);
    });

    it('getGroupDetail: blocks non-members', async () => {
      await expect(service.getGroupDetail('outsider', 'g')).rejects.toThrow(ForbiddenException);
    });

    it("getGroupDetail: returns group + each member's public profile", async () => {
      usersService.getPublicProfile.mockImplementation(
        async (uid: string) => ({ uid, fullName: `name-${uid}` }) as never,
      );

      const result = await service.getGroupDetail('me', 'g');

      expect(result.members).toHaveLength(3);
      expect(result.members[1]).toEqual({ uid: 'me', fullName: 'name-me', avatar: undefined });
    });

    it('updateGroup: renames/changes avatar, errors on empty body', async () => {
      const updated = await service.updateGroup('me', 'g', { groupName: 'New name' });

      expect(repo.updateGroup).toHaveBeenCalledWith('g', {
        groupName: 'New name',
        avatar: undefined,
      });
      expect(updated.groupName).toBe('New name');
      await expect(service.updateGroup('me', 'g', {})).rejects.toThrow(BadRequestException);
    });

    it("addMembers: can only add the inviter's FRIENDS", async () => {
      friendshipsRepo.listAccepted.mockResolvedValue([
        { userIds: ['me', 'friend'], status: 'ACCEPTED' },
      ] as never);

      await expect(service.addMembers('me', 'g', { memberIds: ['stranger'] })).rejects.toThrow(
        ForbiddenException,
      );
      expect(applied).toEqual([]);
    });

    it('addMembers: adds friends, skips people already in the group', async () => {
      friendshipsRepo.listAccepted.mockResolvedValue([
        { userIds: ['me', 'friend'], status: 'ACCEPTED' },
      ] as never);

      const updated = await service.addMembers('me', 'g', { memberIds: ['friend', 'other'] });

      expect(updated.memberIds).toEqual(['creator', 'me', 'other', 'friend']);
      expect(applied).toEqual([
        { kind: 'update', data: { memberIds: ['creator', 'me', 'other', 'friend'] } },
      ]);
      await expect(service.addMembers('me', 'g', { memberIds: ['other'] })).rejects.toThrow(
        BadRequestException,
      );
    });

    it(`addMembers: blocks groups exceeding ${MAX_GROUP_SIZE} members`, async () => {
      const full = group();
      full.memberIds = Array.from({ length: MAX_GROUP_SIZE }, (_, i) => (i === 0 ? 'me' : `u${i}`));
      repo.findGroup.mockResolvedValue(full as never);

      await expect(service.addMembers('me', 'g', { memberIds: ['one-more'] })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('removeMember: only the group CREATOR can remove members', async () => {
      await expect(service.removeMember('me', 'g', 'other')).rejects.toThrow(ForbiddenException);

      const updated = await service.removeMember('creator', 'g', 'other');
      expect(updated.memberIds).toEqual(['creator', 'me']);
    });

    it('removeMember: creator cannot remove themselves (must leave the group)', async () => {
      await expect(service.removeMember('creator', 'g', 'creator')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('leaveGroup: a regular member leaves', async () => {
      await service.leaveGroup('me', 'g');
      expect(applied).toEqual([
        {
          kind: 'update',
          data: { memberIds: ['creator', 'other'], mutedBy: [], createdBy: 'creator' },
        },
      ]);
      expect(repo.deleteGroupMessages).not.toHaveBeenCalled();
    });

    it('leaveGroup: creator leaves -> ownership passes to the first remaining member', async () => {
      await service.leaveGroup('creator', 'g');
      expect(applied[0]).toEqual({
        kind: 'update',
        data: expect.objectContaining({ createdBy: 'me' }),
      });
    });

    it('leaveGroup: last member leaves -> group deleted AND its messages cleaned up', async () => {
      const solo = group();
      solo.memberIds = ['me'];
      repo.findGroup.mockResolvedValue(solo as never);

      await service.leaveGroup('me', 'g');

      expect(applied).toEqual([{ kind: 'delete' }]);
      expect(repo.deleteGroupMessages).toHaveBeenCalledWith('g');
    });

    it('leaveGroup: message cleanup failing does NOT fail the leave (group already gone)', async () => {
      const solo = group();
      solo.memberIds = ['me'];
      repo.findGroup.mockResolvedValue(solo as never);
      repo.deleteGroupMessages.mockRejectedValue(new Error('firestore down'));

      await expect(service.leaveGroup('me', 'g')).resolves.toBeUndefined();
      expect(applied).toEqual([{ kind: 'delete' }]);
    });

    it('addMembers: the 20-member cap is checked against the LATEST group read in the transaction', async () => {
      friendshipsRepo.listAccepted.mockResolvedValue([
        { userIds: ['me', 'friend'], status: 'ACCEPTED' },
      ] as never);
      // Lan doc trong transaction thay nhom DA DAY (vd vua co nguoi khac them) -> phai chan
      const full = group();
      full.memberIds = Array.from({ length: MAX_GROUP_SIZE }, (_, i) => (i === 0 ? 'me' : `u${i}`));
      repo.findGroup.mockResolvedValue(full as never);

      await expect(service.addMembers('me', 'g', { memberIds: ['friend'] })).rejects.toThrow(
        BadRequestException,
      );
      expect(applied).toEqual([]);
    });

    it('removeMember: writes members + mutedBy without the removed person', async () => {
      const g = group();
      g.mutedBy = ['other', 'me'];
      repo.findGroup.mockResolvedValue(g as never);

      await service.removeMember('creator', 'g', 'other');

      expect(applied).toEqual([
        { kind: 'update', data: { memberIds: ['creator', 'me'], mutedBy: ['me'] } },
      ]);
    });

    it('setGroupMuted: mute/unmute for yourself only', async () => {
      const muted = await service.setGroupMuted('me', 'g', true);
      expect(muted.mutedBy).toEqual(['me']);
      expect(repo.setMemberMuted).toHaveBeenCalledWith('g', 'me', true);

      const already = group();
      already.mutedBy = ['me', 'other'];
      repo.findGroup.mockResolvedValue(already as never);
      const unmuted = await service.setGroupMuted('me', 'g', false);
      expect(unmuted.mutedBy).toEqual(['other']);
      expect(repo.setMemberMuted).toHaveBeenLastCalledWith('g', 'me', false);
      expect(repo.updateGroup).not.toHaveBeenCalled();
    });

    it('group send: NO FCM push to muted members', async () => {
      const withMuted = group();
      withMuted.memberIds = ['me', 'a', 'b'];
      withMuted.mutedBy = ['b'];
      repo.findGroup.mockResolvedValue(withMuted as never);

      await service.send(me, textDto({ groupId: 'g' }));

      expect(usersService.pushToUids).toHaveBeenCalledWith(['a'], expect.any(String), 'hi', {
        type: 'CHAT_MESSAGE',
        senderId: 'me',
        groupId: 'g',
      });
    });
  });

  describe('media URLs in messages (2026-11-30)', () => {
    const CLOUD = 'https://res.cloudinary.com/demo/image/upload/v1/chat/a.jpg';
    const STICKER = 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/1f60d.png';
    const dto = (extra: Partial<SendMessageDto>): SendMessageDto =>
      ({ receiverId: 'friend', messageType: 'TEXT', content: 'hi', ...extra }) as SendMessageDto;

    beforeEach(() => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
    });

    it.each([
      ['PHOTO', CLOUD],
      ['VOICE', 'https://res.cloudinary.com/demo/video/upload/v1/chat/v.m4a'],
      ['STICKER', STICKER],
      ['STICKER', CLOUD],
    ] as const)('accepts %s with an app URL', async (messageType, content) => {
      await expect(service.send(me, dto({ messageType, content }))).resolves.toBeDefined();
    });

    it.each([
      ['PHOTO', 'https://evil.example.com/track.gif'],
      ['PHOTO', 'http://res.cloudinary.com/a.jpg'],
      ['PHOTO', 'not a url'],
      ['VOICE', 'https://res.cloudinary.com.evil.com/a.m4a'],
      ['STICKER', 'https://cdn.jsdelivr.net/gh/someone/evil@1/x.png'],
      ['STICKER', 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/../../evil/repo@1/x.png'],
    ] as const)('rejects %s with %s', async (messageType, content) => {
      await expect(service.send(me, dto({ messageType, content }))).rejects.toThrow(
        BadRequestException,
      );
      expect(repo.createMessage).not.toHaveBeenCalled();
    });

    it('TEXT / EMOJI content is never treated as a URL', async () => {
      await expect(
        service.send(me, dto({ content: 'https://evil.example.com is a cool site' })),
      ).resolves.toBeDefined();
    });

    it('post-reply attachment must be on Cloudinary and come with its type', async () => {
      await expect(
        service.send(me, dto({ attachmentUrl: CLOUD, attachmentType: 'VIDEO' })),
      ).resolves.toBeDefined();
      await expect(
        service.send(
          me,
          dto({ attachmentUrl: 'https://evil.example.com/a.jpg', attachmentType: 'PHOTO' }),
        ),
      ).rejects.toThrow('Attachment must be uploaded through Snapget.');
      await expect(service.send(me, dto({ attachmentUrl: CLOUD }))).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.send(me, dto({ attachmentType: 'PHOTO' }))).rejects.toThrow(
        BadRequestException,
      );
    });

    it('group messages are checked too', async () => {
      repo.findGroup.mockResolvedValue({
        groupId: 'g',
        memberIds: ['me', 'a'],
        mutedBy: [],
      } as never);
      await expect(
        service.send(me, {
          groupId: 'g',
          messageType: 'PHOTO',
          content: 'https://evil.example.com/a.jpg',
        } as SendMessageDto),
      ).rejects.toThrow('Media must be uploaded through Snapget.');
    });
  });

  describe('markSeen', () => {
    it('only the recipient can mark as seen', async () => {
      repo.findById.mockResolvedValue({ messageId: 'm', receiverId: 'someone-else' } as never);
      await expect(service.markSeen('me', 'm')).rejects.toThrow(ForbiddenException);
    });

    it('recipient marks as seen successfully', async () => {
      repo.findById.mockResolvedValue({ messageId: 'm', receiverId: 'me' } as never);
      await service.markSeen('me', 'm');
      expect(repo.markSeen).toHaveBeenCalledWith('m');
    });
  });

  describe('react', () => {
    it('blocks outsiders from reacting in a 1-1 conversation', async () => {
      repo.findById.mockResolvedValue({ messageId: 'm', senderId: 'a', receiverId: 'b' } as never);
      await expect(service.react('me', 'm', '💛')).rejects.toThrow(ForbiddenException);
    });

    it('1-1: blocked after unfriending (old chat is read-only)', async () => {
      repo.findById.mockResolvedValue({
        messageId: 'm',
        senderId: 'ex',
        receiverId: 'me',
      } as never);

      for (const pair of [null, { status: 'PENDING' }]) {
        friendshipsRepo.findPair.mockResolvedValue(pair as never);
        await expect(service.react('me', 'm', '💛')).rejects.toThrow(ForbiddenException);
      }
      expect(friendshipsRepo.findPair).toHaveBeenCalledWith('me', 'ex');
      expect(repo.setReaction).not.toHaveBeenCalled();
    });

    it('conversation member reacts successfully', async () => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
      repo.findById.mockResolvedValue({
        messageId: 'm',
        senderId: 'friend',
        receiverId: 'me',
        reactions: {},
      } as never);

      const result = await service.react('me', 'm', '💛');

      expect(repo.setReaction).toHaveBeenCalledWith('m', 'me', '💛');
      expect(result.reactions).toEqual({ me: '💛' });
    });

    it('same emoji again = remove reaction (toggle)', async () => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
      repo.findById.mockResolvedValue({
        messageId: 'm',
        senderId: 'friend',
        receiverId: 'me',
        reactions: { me: '💛' },
      } as never);

      const result = await service.react('me', 'm', '💛');

      expect(repo.setReaction).toHaveBeenCalledWith('m', 'me', null);
      expect(result.reactions).toEqual({});
    });

    it('group message: only group members can react', async () => {
      repo.findById.mockResolvedValue({ messageId: 'm', senderId: 'a', groupId: 'g' } as never);
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['a', 'b'] } as never);
      await expect(service.react('me', 'm', '💛')).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getConversations', () => {
    it('gets the latest message with each person, skips group messages', async () => {
      repo.listInvolving.mockResolvedValue([
        {
          messageId: '1',
          senderId: 'me',
          receiverId: 'a',
          sendTime: '2026-01-01',
          groupId: undefined,
        },
        {
          messageId: '2',
          senderId: 'a',
          receiverId: 'me',
          sendTime: '2026-01-02',
          groupId: undefined,
        },
        { messageId: '3', senderId: 'me', groupId: 'g', sendTime: '2026-01-03' },
      ] as never);

      const result = await service.getConversations('me');

      expect(result).toHaveLength(1);
      expect(result[0].counterpartId).toBe('a');
      expect(result[0].lastMessage.messageId).toBe('2');
    });
  });
  // ==== Tinh nang nhan tin 2026-11-30 ====

  const msg = (id: string, minutesAgo: number, extra: Record<string, unknown> = {}) => ({
    messageId: id,
    senderId: 'me',
    receiverId: 'friend',
    messageType: 'TEXT',
    content: `text ${id}`,
    sendTime: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    isSeen: false,
    reactions: {},
    ...extra,
  });

  describe('unsend', () => {
    it('sender unsends within 5 minutes -> content/media/reactions wiped for everyone', async () => {
      repo.findById.mockResolvedValue(
        msg('m', 4, {
          attachmentUrl: 'https://res.cloudinary.com/a.jpg',
          attachmentType: 'PHOTO',
          reactions: { friend: '😂' },
        }) as never,
      );

      const result = await service.unsend('me', 'm');

      expect(repo.unsendMessage).toHaveBeenCalledWith('m', expect.any(String));
      expect(result).toEqual(
        expect.objectContaining({
          unsent: true,
          content: '',
          attachmentUrl: undefined,
          reactions: {},
        }),
      );
    });

    it('blocked after 5 minutes', async () => {
      repo.findById.mockResolvedValue(msg('m', 6) as never);
      await expect(service.unsend('me', 'm')).rejects.toThrow(
        'You can only unsend a message within 5 minutes of sending it.',
      );
      expect(repo.unsendMessage).not.toHaveBeenCalled();
    });

    it("blocked for someone else's message, already-unsent and missing messages", async () => {
      repo.findById.mockResolvedValue(
        msg('m', 1, { senderId: 'friend', receiverId: 'me' }) as never,
      );
      await expect(service.unsend('me', 'm')).rejects.toThrow(ForbiddenException);

      repo.findById.mockResolvedValue(msg('m', 1, { unsent: true }) as never);
      await expect(service.unsend('me', 'm')).rejects.toThrow(BadRequestException);

      repo.findById.mockResolvedValue(null);
      await expect(service.unsend('me', 'm')).rejects.toThrow('Message not found.');
      expect(repo.unsendMessage).not.toHaveBeenCalled();
    });

    it("can't react to or reply to an unsent message", async () => {
      repo.findById.mockResolvedValue(msg('m', 1, { unsent: true }) as never);
      await expect(service.react('friend', 'm', '😂')).rejects.toThrow(BadRequestException);

      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
      await expect(
        service.send(me, textDto({ receiverId: 'friend', replyToId: 'm' })),
      ).rejects.toThrow("You can't reply to an unsent message.");
    });
  });

  describe('clear history (for me only)', () => {
    it('sets my clearedAt for the 1-1 chat; thread then hides older messages', async () => {
      const { clearedAt } = await service.clearHistory('me', { type: 'USER', id: 'friend' });
      expect(repo.setClearedAt).toHaveBeenCalledWith('me', 'u:friend', clearedAt);

      const cut = new Date(Date.now() - 10 * 60_000).toISOString();
      repo.getChatPrefs.mockResolvedValue({
        pinned: [],
        mutedUsers: [],
        clearedAt: { 'u:friend': cut },
      });
      repo.listBetween.mockResolvedValue([msg('old', 20), msg('new', 5)] as never);

      const page = await service.getThread('me', 'friend', { page: 1, limit: 50 });
      expect(page.items.map((m) => m.messageId)).toEqual(['new']);
      expect(page.total).toBe(1);
    });

    it('group: must be a member, key is g:<id>', async () => {
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['a'] } as never);
      await expect(service.clearHistory('me', { type: 'GROUP', id: 'g' })).rejects.toThrow(
        ForbiddenException,
      );
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['me'] } as never);
      await service.clearHistory('me', { type: 'GROUP', id: 'g' });
      expect(repo.setClearedAt).toHaveBeenCalledWith('me', 'g:g', expect.any(String));
    });

    it('conversation list skips messages before my clearedAt (fully cleared chat disappears)', async () => {
      const cut = new Date(Date.now() - 10 * 60_000).toISOString();
      repo.getChatPrefs.mockResolvedValue({
        pinned: [],
        mutedUsers: [],
        clearedAt: { 'u:friend': cut },
      });
      repo.listInvolving.mockResolvedValue([
        msg('old-with-friend', 30),
        msg('with-other', 30, { receiverId: 'other' }),
      ] as never);

      const result = await service.getConversations('me');
      expect(result.map((c) => c.counterpartId)).toEqual(['other']);
    });
  });

  describe('search in a conversation', () => {
    it('case- and accent-insensitive, newest first, with indexFromEnd; skips unsent and non-text', async () => {
      repo.listBetween.mockResolvedValue([
        msg('1', 50, { content: 'Đi ăn trưa không?' }),
        msg('2', 40, { content: 'đi ĂN tối nhé', unsent: true }),
        msg('3', 30, { messageType: 'PHOTO', content: 'https://res.cloudinary.com/di-an.jpg' }),
        msg('4', 20, { content: 'ok' }),
        msg('5', 10, { content: 'mai di an lau' }),
      ] as never);

      const hits = await service.searchConversation('me', { type: 'USER', id: 'friend' }, 'di an');

      expect(hits.map((h) => [h.message.messageId, h.indexFromEnd])).toEqual([
        ['5', 0],
        ['1', 4],
      ]);
    });

    it('group search requires membership', async () => {
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['a'] } as never);
      await expect(
        service.searchConversation('me', { type: 'GROUP', id: 'g' }, 'hi'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('conversation media', () => {
    it('photos + post-reply attachments, newest first; unsent skipped', async () => {
      repo.listBetween.mockResolvedValue([
        msg('p1', 30, { messageType: 'PHOTO', content: 'https://res.cloudinary.com/1.jpg' }),
        msg('t', 25),
        msg('p2', 20, {
          messageType: 'PHOTO',
          content: 'https://res.cloudinary.com/2.jpg',
          unsent: true,
        }),
        msg('v', 10, {
          attachmentUrl: 'https://res.cloudinary.com/v.mp4',
          attachmentType: 'VIDEO',
        }),
      ] as never);

      const items = await service.listConversationMedia('me', { type: 'USER', id: 'friend' });

      expect(items.map((i) => [i.messageId, i.isVideo, i.indexFromEnd])).toEqual([
        ['v', true, 0],
        ['p1', false, 3],
      ]);
    });
  });

  describe('delete group', () => {
    const g = { groupId: 'g', memberIds: ['creator', 'me'], createdBy: 'creator', mutedBy: [] };

    it('creator deletes -> group removed in the transaction + messages cleaned up', async () => {
      repo.findGroup.mockResolvedValue(g as never);
      await service.deleteGroup('creator', 'g');
      expect(applied).toEqual([{ kind: 'delete' }]);
      expect(repo.deleteGroupMessages).toHaveBeenCalledWith('g');
    });

    it('a regular member cannot delete the group', async () => {
      repo.findGroup.mockResolvedValue(g as never);
      await expect(service.deleteGroup('me', 'g')).rejects.toThrow(
        'Only the group creator can delete the group.',
      );
      expect(applied).toEqual([]);
      expect(repo.deleteGroupMessages).not.toHaveBeenCalled();
    });
  });

  describe('pin conversations', () => {
    const friendsWith = (...ids: string[]) =>
      friendshipsRepo.listAccepted.mockResolvedValue(
        ids.map((id) => ({ userIds: ['me', id], status: 'ACCEPTED' })) as never,
      );

    it('pins a friend chat (appended in pin order)', async () => {
      friendsWith('a', 'b');
      repo.listGroupsByMember.mockResolvedValue([{ groupId: 'g1' }] as never);
      repo.getChatPrefs.mockResolvedValue({ pinned: ['g:g1'], mutedUsers: [], clearedAt: {} });
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);

      const result = await service.setPinned('me', { type: 'USER', id: 'a', pinned: true });

      expect(repo.setPinned).toHaveBeenCalledWith('me', ['g:g1', 'u:a']);
      expect(result.pinned).toEqual([
        { type: 'GROUP', id: 'g1' },
        { type: 'USER', id: 'a' },
      ]);
    });

    it('max 4 pins (people + groups)', async () => {
      friendsWith('a', 'b', 'c', 'd');
      repo.listGroupsByMember.mockResolvedValue([] as never);
      repo.getChatPrefs.mockResolvedValue({
        pinned: ['u:a', 'u:b', 'u:c', 'u:d'],
        mutedUsers: [],
        clearedAt: {},
      });
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['me'] } as never);

      await expect(
        service.setPinned('me', { type: 'GROUP', id: 'g', pinned: true }),
      ).rejects.toThrow('You can pin up to 4 chats. Unpin one first.');
      expect(repo.setPinned).not.toHaveBeenCalled();
    });

    it('stale pins (unfriended / left group) do not count toward the limit and are dropped', async () => {
      friendsWith('a');
      repo.listGroupsByMember.mockResolvedValue([] as never);
      repo.getChatPrefs.mockResolvedValue({
        pinned: ['u:a', 'u:gone1', 'g:left', 'u:gone2'],
        mutedUsers: [],
        clearedAt: {},
      });
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);

      await service.setPinned('me', { type: 'USER', id: 'b', pinned: true });
      expect(repo.setPinned).toHaveBeenCalledWith('me', ['u:a', 'u:b']);

      const prefs = await service.getPrefs('me');
      expect(prefs.pinned).toEqual([{ type: 'USER', id: 'a' }]);
    });

    it('cannot pin a non-friend or a group you are not in; unpin works', async () => {
      friendsWith();
      repo.listGroupsByMember.mockResolvedValue([] as never);
      friendshipsRepo.findPair.mockResolvedValue(null);
      await expect(
        service.setPinned('me', { type: 'USER', id: 'stranger', pinned: true }),
      ).rejects.toThrow(ForbiddenException);

      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['a'] } as never);
      await expect(
        service.setPinned('me', { type: 'GROUP', id: 'g', pinned: true }),
      ).rejects.toThrow(ForbiddenException);

      friendsWith('a');
      repo.getChatPrefs.mockResolvedValue({ pinned: ['u:a'], mutedUsers: [], clearedAt: {} });
      await service.setPinned('me', { type: 'USER', id: 'a', pinned: false });
      expect(repo.setPinned).toHaveBeenLastCalledWith('me', []);
    });
  });

  describe('mute 1-1 chat', () => {
    it('stores the mute for myself only', async () => {
      await expect(service.setUserMuted('me', 'friend', true)).resolves.toEqual({
        friendUid: 'friend',
        muted: true,
      });
      expect(repo.setUserMuted).toHaveBeenCalledWith('me', 'friend', true);
      await expect(service.setUserMuted('me', 'me', true)).rejects.toThrow(BadRequestException);
    });

    it('no FCM push to a receiver who muted the sender; message is still saved', async () => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
      repo.getChatPrefs.mockImplementation(async (uid: string) =>
        uid === 'friend'
          ? { pinned: [], mutedUsers: ['me'], clearedAt: {} }
          : { pinned: [], mutedUsers: [], clearedAt: {} },
      );

      await service.send(me, textDto({ receiverId: 'friend' }));

      expect(repo.createMessage).toHaveBeenCalled();
      expect(usersService.pushToUids).not.toHaveBeenCalled();
    });

    it('receiver who did not mute still gets the push', async () => {
      friendshipsRepo.findPair.mockResolvedValue({ status: 'ACCEPTED' } as never);
      await service.send(me, textDto({ receiverId: 'friend' }));
      expect(usersService.pushToUids).toHaveBeenCalledWith(['friend'], expect.any(String), 'hi', {
        type: 'CHAT_MESSAGE',
        senderId: 'me',
      });
    });
  });

  // (2026-12-01) Poll delta: chi doc tin moi / vua sua, khong doc lai ca thread
  describe('thread changes (delta polling)', () => {
    const msg = (id: string, sendTime: string, extra: Record<string, unknown> = {}) =>
      ({
        messageId: id,
        senderId: 'friend',
        receiverId: 'me',
        sendTime,
        updatedAt: sendTime,
        ...extra,
      }) as never;
    const SINCE = '2026-12-01T10:00:00.000Z';

    beforeEach(() => {
      repo.listBetweenChangedSince = jest.fn().mockResolvedValue([]);
      repo.listGroupChangedSince = jest.fn().mockResolvedValue([]);
    });

    it('1-1: uses the indexed delta query — never scans the whole thread', async () => {
      repo.listBetweenChangedSince.mockResolvedValue([
        msg('m2', '2026-12-01T10:00:05.000Z'),
        msg('m1', '2026-12-01T09:00:00.000Z', { updatedAt: '2026-12-01T10:00:03.000Z' }),
      ]);

      const res = await service.getThreadChanges('me', { type: 'USER', id: 'friend' }, SINCE);

      expect(repo.listBetweenChangedSince).toHaveBeenCalledWith('me', 'friend', SINCE, 200);
      expect(repo.listBetween).not.toHaveBeenCalled();
      // Tin cu vua bi sua (reaction/seen) cung tra ve, sap theo sendTime
      expect(res.items.map((m) => m.messageId)).toEqual(['m1', 'm2']);
      expect(res.truncated).toBe(false);
    });

    it('cursor is server time minus the overlap window (slow commits are not missed)', async () => {
      const before = Date.now();
      const res = await service.getThreadChanges('me', { type: 'USER', id: 'friend' }, SINCE);
      const cursorMs = Date.parse(res.cursor);

      expect(cursorMs).toBeLessThanOrEqual(Date.now() - 10_000);
      expect(cursorMs).toBeGreaterThanOrEqual(before - 10_000 - 50);
    });

    it('normalizes since to toISOString format before querying', async () => {
      await service.getThreadChanges('me', { type: 'USER', id: 'friend' }, '2026-12-01T10:00:00Z');

      expect(repo.listBetweenChangedSince).toHaveBeenCalledWith(
        'me',
        'friend',
        '2026-12-01T10:00:00.000Z',
        200,
      );
    });

    it('respects my "clear history" mark', async () => {
      repo.getChatPrefs.mockResolvedValue({
        pinned: [],
        mutedUsers: [],
        clearedAt: { 'u:friend': '2026-12-01T09:30:00.000Z' },
      } as never);
      repo.listBetweenChangedSince.mockResolvedValue([
        msg('old', '2026-12-01T09:00:00.000Z', { updatedAt: '2026-12-01T10:00:03.000Z' }),
        msg('new', '2026-12-01T10:00:05.000Z'),
      ]);

      const res = await service.getThreadChanges('me', { type: 'USER', id: 'friend' }, SINCE);

      expect(res.items.map((m) => m.messageId)).toEqual(['new']);
    });

    it('too many changes -> truncated (app reloads page 1)', async () => {
      repo.listBetweenChangedSince.mockResolvedValue(
        Array.from({ length: 200 }, (_, i) => msg(`m${i}`, SINCE)),
      );

      const res = await service.getThreadChanges('me', { type: 'USER', id: 'friend' }, SINCE);

      expect(res.truncated).toBe(true);
    });

    it('group: members only', async () => {
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['a', 'b'] } as never);

      await expect(
        service.getThreadChanges('me', { type: 'GROUP', id: 'g' }, SINCE),
      ).rejects.toThrow(ForbiddenException);
      expect(repo.listGroupChangedSince).not.toHaveBeenCalled();
    });

    it('group member: uses the group delta query', async () => {
      repo.findGroup.mockResolvedValue({ groupId: 'g', memberIds: ['me', 'a'] } as never);
      repo.listGroupChangedSince.mockResolvedValue([msg('g1', '2026-12-01T10:00:05.000Z')]);

      const res = await service.getThreadChanges('me', { type: 'GROUP', id: 'g' }, SINCE);

      expect(repo.listGroupChangedSince).toHaveBeenCalledWith('g', SINCE, 200);
      expect(res.items).toHaveLength(1);
    });

    it('missing Firestore index (code 9) -> falls back to full scan filtered by updatedAt', async () => {
      repo.listBetweenChangedSince.mockRejectedValue(
        Object.assign(new Error('The query requires an index. https://console...'), { code: 9 }),
      );
      repo.listBetween.mockResolvedValue([
        msg('stale', '2026-12-01T09:00:00.000Z'),
        msg('fresh', '2026-12-01T10:00:05.000Z'),
      ]);

      const res = await service.getThreadChanges('me', { type: 'USER', id: 'friend' }, SINCE);

      expect(res.items.map((m) => m.messageId)).toEqual(['fresh']);
    });

    it('other Firestore errors are NOT swallowed', async () => {
      repo.listBetweenChangedSince.mockRejectedValue(
        Object.assign(new Error('boom'), { code: 14 }),
      );

      await expect(
        service.getThreadChanges('me', { type: 'USER', id: 'friend' }, SINCE),
      ).rejects.toThrow('boom');
    });
  });
});
