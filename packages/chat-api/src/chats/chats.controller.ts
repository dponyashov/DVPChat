// src/chats/chats.controller.ts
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
// import { type User } from '../generated/prisma/client';
import { HttpAuthGuard } from '../auth/http-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ChatsService } from './chats.service';
import {
  AddGroupMemberDto,
  CreateGroupChatDto,
  CreatePrivateChatDto,
  UpdateMemberRoleDto,
} from './dto/chats.dto';
import { type User } from '../generated/prisma/client';

@Controller('chats')
@UseGuards(HttpAuthGuard)
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Get()
  getMyChats(@CurrentUser() user: User) {
    return this.chatsService.getUserChats(user.id);
  }

  @Post('private')
  createPrivate(@CurrentUser() user: User, @Body() dto: CreatePrivateChatDto) {
    return this.chatsService.getOrCreatePrivateChat(user.id, dto);
  }

  @Post('group')
  createGroup(@CurrentUser() user: User, @Body() dto: CreateGroupChatDto) {
    return this.chatsService.createGroupChat(user.id, dto);
  }

  @Get(':chatId/messages')
  getMessages(
    @Param('chatId') chatId: string,
    @CurrentUser() user: User,
    @Query('cursor') cursor?: string,
    @Query('direction')
    direction?:
      'older' | 'newer' | 'around_unread' | 'around_message' | 'latest',
    @Query('limit') limit?: string,
  ) {
    return this.chatsService.getChatMessages(
      chatId,
      user.id,
      cursor,
      direction || 'around_unread',
      limit ? Number(limit) : 10,
    );
  }

  @Post(':chatId/members')
  addMember(
    @Param('chatId') chatId: string,
    @CurrentUser() user: User,
    @Body() dto: AddGroupMemberDto,
  ) {
    return this.chatsService.addMember(chatId, user.id, dto);
  }

  @Patch(':chatId')
  updateGroup(
    @Param('chatId') chatId: string,
    @CurrentUser() user: User,
    @Body() body: { title?: string; avatarUrl?: string },
  ) {
    return this.chatsService.updateGroupSettings(chatId, user.id, body);
  }

  @Patch(':chatId/members/:targetUserId/role')
  updateRole(
    @Param('chatId') chatId: string,
    @Param('targetUserId') targetUserId: string,
    @CurrentUser() user: User,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.chatsService.updateMemberRole(
      chatId,
      user.id,
      targetUserId,
      dto,
    );
  }

  @Delete(':chatId/members/:targetUserId')
  removeMember(
    @Param('chatId') chatId: string,
    @Param('targetUserId') targetUserId: string,
    @CurrentUser() user: User,
  ) {
    return this.chatsService.removeMember(chatId, user.id, targetUserId);
  }

  @Delete(':chatId')
  deleteGroup(@Param('chatId') chatId: string, @CurrentUser() user: User) {
    return this.chatsService.deleteGroupChat(chatId, user.id);
  }

  @Patch(':chatId/pin')
  togglePin(@Param('chatId') chatId: string, @CurrentUser() user: User) {
    return this.chatsService.togglePinChat(chatId, user.id);
  }

  @Patch(':chatId/pinned-message')
  pinMessage(
    @Param('chatId') chatId: string,
    @CurrentUser() user: User,
    @Body() body: { messageId: string | null },
  ) {
    return this.chatsService.pinChatMessage(
      chatId,
      user.id,
      body.messageId ?? null,
    );
  }
}
