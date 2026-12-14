import { Injectable } from '@nestjs/common';
import {
  AddGroupMemberDto,
  CreateGroupChatDto,
  CreatePrivateChatDto,
  UpdateMemberRoleDto,
} from './dto/chats.dto';
import { ChatMembershipService } from './services/chat-membership.service';
import {
  ChatMessagesService,
  type MessagePageDirection,
} from './services/chat-messages.service';
import { ChatRoomsService } from './services/chat-rooms.service';

@Injectable()
export class ChatsService {
  constructor(
    private readonly rooms: ChatRoomsService,
    private readonly membership: ChatMembershipService,
    private readonly messages: ChatMessagesService,
  ) {}

  getOrCreatePrivateChat(currentUserId: string, dto: CreatePrivateChatDto) {
    return this.rooms.getOrCreatePrivateChat(currentUserId, dto);
  }

  createGroupChat(creatorId: string, dto: CreateGroupChatDto) {
    return this.rooms.createGroupChat(creatorId, dto);
  }

  getUserChats(userId: string) {
    return this.rooms.getUserChats(userId);
  }

  updateGroupSettings(
    chatId: string,
    actorId: string,
    data: { title?: string; avatarUrl?: string },
  ) {
    return this.rooms.updateGroupSettings(chatId, actorId, data);
  }

  deleteGroupChat(chatId: string, actorId: string) {
    return this.rooms.deleteGroupChat(chatId, actorId);
  }

  getChatMessages(
    chatId: string,
    userId: string,
    cursor?: string,
    direction: MessagePageDirection = 'around_unread',
    limit = 10,
  ) {
    return this.messages.getChatMessages(
      chatId,
      userId,
      cursor,
      direction,
      limit,
    );
  }

  pinChatMessage(chatId: string, userId: string, messageId: string | null) {
    return this.messages.pinChatMessage(chatId, userId, messageId);
  }

  addMember(chatId: string, actorId: string, dto: AddGroupMemberDto) {
    return this.membership.addMember(chatId, actorId, dto);
  }

  updateMemberRole(
    chatId: string,
    actorId: string,
    targetUserId: string,
    dto: UpdateMemberRoleDto,
  ) {
    return this.membership.updateMemberRole(chatId, actorId, targetUserId, dto);
  }

  removeMember(chatId: string, actorId: string, targetUserId: string) {
    return this.membership.removeMember(chatId, actorId, targetUserId);
  }

  togglePinChat(chatId: string, userId: string) {
    return this.membership.togglePinChat(chatId, userId);
  }

  assertMembership(chatId: string, userId: string) {
    return this.membership.assertMembership(chatId, userId);
  }
}
