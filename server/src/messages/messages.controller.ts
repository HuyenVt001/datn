import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { FirebaseAuthGuard } from '../common/guards/firebase-auth.guard';
import { AddGroupMembersDto } from './dto/add-group-members.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { MuteGroupDto } from './dto/mute-group.dto';
import { PinConversationDto } from './dto/pin-conversation.dto';
import { ReactMessageDto } from './dto/react-message.dto';
import { SearchMessagesDto } from './dto/search-messages.dto';
import { ThreadChangesDto } from './dto/thread-changes.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { MessagesService } from './messages.service';

@ApiTags('messages')
@ApiBearerAuth('firebase')
@UseGuards(FirebaseAuthGuard)
@Controller('messages')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post()
  @ApiOperation({
    summary: 'Send a 1-1 (receiverId) or group (groupId) message. 1-1 updates the friend streak',
  })
  send(@CurrentUser() user: AuthUser, @Body() dto: SendMessageDto) {
    return this.messagesService.send(user, dto);
  }

  @Get('conversations')
  @ApiOperation({ summary: '1-1 conversation list (latest message with each person)' })
  getConversations(@CurrentUser() user: AuthUser) {
    return this.messagesService.getConversations(user.uid);
  }

  @Get('with/:friendUid')
  @ApiOperation({ summary: '1-1 thread with a person (page 1 = newest messages)' })
  getThread(
    @CurrentUser() user: AuthUser,
    @Param('friendUid') friendUid: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.messagesService.getThread(user.uid, friendUid, pagination);
  }

  @Get('with/:friendUid/changes')
  @ApiOperation({
    summary: '1-1 thread changes since a cursor (new + edited messages)',
    description:
      'Delta polling: returns only messages created or changed (seen / reaction / unsent) after ' +
      '`since`, plus the next `cursor`. `truncated` = too many changes, reload page 1 instead.',
  })
  getThreadChanges(
    @CurrentUser() user: AuthUser,
    @Param('friendUid') friendUid: string,
    @Query() query: ThreadChangesDto,
  ) {
    return this.messagesService.getThreadChanges(
      user.uid,
      { type: 'USER', id: friendUid },
      query.since,
    );
  }

  @Post(':id/reactions')
  @ApiOperation({
    summary: 'React to a message (conversation members; same emoji again = remove)',
  })
  react(
    @CurrentUser() user: AuthUser,
    @Param('id') messageId: string,
    @Body() dto: ReactMessageDto,
  ) {
    return this.messagesService.react(user.uid, messageId, dto.emoji);
  }

  @Post(':id/unsend')
  @ApiOperation({
    summary: 'Unsend your own message within 5 minutes (everyone sees "Message unsent")',
  })
  async unsend(@CurrentUser() user: AuthUser, @Param('id') messageId: string) {
    const message = await this.messagesService.unsend(user.uid, messageId);
    return { message: 'Message unsent.', data: message };
  }

  // ==== Cai dat hoi thoai rieng (ghim / tat thong bao 1-1) — 2026-11-30 ====

  @Get('prefs')
  @ApiOperation({ summary: 'Your pinned chats (max 4) + 1-1 chats you muted' })
  getPrefs(@CurrentUser() user: AuthUser) {
    return this.messagesService.getPrefs(user.uid);
  }

  @Post('prefs/pins')
  @ApiOperation({ summary: 'Pin / unpin a 1-1 or group chat at the top (max 4)' })
  async setPinned(@CurrentUser() user: AuthUser, @Body() dto: PinConversationDto) {
    const result = await this.messagesService.setPinned(user.uid, dto);
    return { message: dto.pinned ? 'Chat pinned.' : 'Chat unpinned.', data: result };
  }

  // ==== Thao tac tren hoi thoai 1-1 (2026-11-30) ====

  @Get('with/:friendUid/search')
  @ApiOperation({ summary: 'Search text messages in a 1-1 chat (case/accent-insensitive)' })
  searchThread(
    @CurrentUser() user: AuthUser,
    @Param('friendUid') friendUid: string,
    @Query() query: SearchMessagesDto,
  ) {
    return this.messagesService.searchConversation(
      user.uid,
      { type: 'USER', id: friendUid },
      query.q,
    );
  }

  @Get('with/:friendUid/media')
  @ApiOperation({ summary: 'Photos/videos in a 1-1 chat (newest first)' })
  threadMedia(@CurrentUser() user: AuthUser, @Param('friendUid') friendUid: string) {
    return this.messagesService.listConversationMedia(user.uid, { type: 'USER', id: friendUid });
  }

  @Post('with/:friendUid/clear')
  @ApiOperation({ summary: 'Delete chat history for yourself only (the other person keeps it)' })
  async clearThread(@CurrentUser() user: AuthUser, @Param('friendUid') friendUid: string) {
    const result = await this.messagesService.clearHistory(user.uid, {
      type: 'USER',
      id: friendUid,
    });
    return { message: 'Chat history deleted.', data: result };
  }

  @Patch('with/:friendUid/mute')
  @ApiOperation({ summary: 'Mute/unmute notifications of a 1-1 chat for yourself' })
  async muteThread(
    @CurrentUser() user: AuthUser,
    @Param('friendUid') friendUid: string,
    @Body() dto: MuteGroupDto,
  ) {
    const result = await this.messagesService.setUserMuted(user.uid, friendUid, dto.muted);
    return {
      message: dto.muted ? 'Notifications muted.' : 'Notifications unmuted.',
      data: result,
    };
  }

  @Patch(':id/seen')
  @ApiOperation({ summary: 'Mark a message as seen (recipient only)' })
  async markSeen(@CurrentUser() user: AuthUser, @Param('id') messageId: string) {
    await this.messagesService.markSeen(user.uid, messageId);
    return { message: 'Marked as seen.', data: { messageId } };
  }

  @Post('groups')
  @ApiOperation({ summary: 'Create a group chat (max 20 members, creator joins automatically)' })
  async createGroup(@CurrentUser() user: AuthUser, @Body() dto: CreateGroupDto) {
    const group = await this.messagesService.createGroup(user.uid, dto);
    return { message: 'Group created.', data: group };
  }

  @Get('groups')
  @ApiOperation({ summary: 'Your group chats' })
  listMyGroups(@CurrentUser() user: AuthUser) {
    return this.messagesService.listMyGroups(user.uid);
  }

  @Get('groups/:groupId')
  @ApiOperation({ summary: 'Group thread (members only)' })
  getGroupThread(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.messagesService.getGroupThread(user.uid, groupId, pagination);
  }

  @Get('groups/:groupId/changes')
  @ApiOperation({
    summary: 'Group thread changes since a cursor (members only)',
    description: 'Delta polling for group chats — same contract as `with/:friendUid/changes`.',
  })
  getGroupThreadChanges(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Query() query: ThreadChangesDto,
  ) {
    return this.messagesService.getThreadChanges(
      user.uid,
      { type: 'GROUP', id: groupId },
      query.since,
    );
  }

  @Get('groups/:groupId/search')
  @ApiOperation({ summary: 'Search text messages in a group chat (members only)' })
  searchGroup(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Query() query: SearchMessagesDto,
  ) {
    return this.messagesService.searchConversation(
      user.uid,
      { type: 'GROUP', id: groupId },
      query.q,
    );
  }

  @Get('groups/:groupId/media')
  @ApiOperation({ summary: 'Photos/videos in a group chat (members only, newest first)' })
  groupMedia(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string) {
    return this.messagesService.listConversationMedia(user.uid, { type: 'GROUP', id: groupId });
  }

  @Post('groups/:groupId/clear')
  @ApiOperation({ summary: 'Delete group chat history for yourself only' })
  async clearGroup(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string) {
    const result = await this.messagesService.clearHistory(user.uid, {
      type: 'GROUP',
      id: groupId,
    });
    return { message: 'Chat history deleted.', data: result };
  }

  @Delete('groups/:groupId')
  @ApiOperation({ summary: 'Delete a group chat and all its messages (group creator only)' })
  async deleteGroup(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string) {
    await this.messagesService.deleteGroup(user.uid, groupId);
    return { message: 'Group deleted.', data: { groupId } };
  }

  @Get('groups/:groupId/detail')
  @ApiOperation({ summary: 'Group details + member profiles (members only)' })
  getGroupDetail(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string) {
    return this.messagesService.getGroupDetail(user.uid, groupId);
  }

  @Patch('groups/:groupId')
  @ApiOperation({ summary: 'Rename / change group avatar (any member can)' })
  async updateGroup(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body() dto: UpdateGroupDto,
  ) {
    const group = await this.messagesService.updateGroup(user.uid, groupId, dto);
    return { message: 'Group updated.', data: group };
  }

  @Post('groups/:groupId/members')
  @ApiOperation({ summary: 'Add members to a group (only your friends)' })
  async addMembers(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body() dto: AddGroupMembersDto,
  ) {
    const group = await this.messagesService.addMembers(user.uid, groupId, dto);
    return { message: 'Members added to the group.', data: group };
  }

  @Delete('groups/:groupId/members/:memberUid')
  @ApiOperation({ summary: 'Remove a member from a group (group creator only)' })
  async removeMember(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Param('memberUid') memberUid: string,
  ) {
    const group = await this.messagesService.removeMember(user.uid, groupId, memberUid);
    return { message: 'Member removed from the group.', data: group };
  }

  @Post('groups/:groupId/leave')
  @ApiOperation({ summary: 'Leave a group (last member leaving -> group deleted)' })
  async leaveGroup(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string) {
    await this.messagesService.leaveGroup(user.uid, groupId);
    return { message: 'You left the group.', data: { groupId } };
  }

  @Patch('groups/:groupId/mute')
  @ApiOperation({ summary: 'Mute/unmute group notifications for yourself' })
  async muteGroup(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body() dto: MuteGroupDto,
  ) {
    const group = await this.messagesService.setGroupMuted(user.uid, groupId, dto.muted);
    return {
      message: dto.muted ? 'Group notifications muted.' : 'Group notifications unmuted.',
      data: group,
    };
  }
}
