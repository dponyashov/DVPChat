import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ChatType, MemberRole } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatGateway } from '../chat.gateway';
import { ChatMembershipService } from './chat-membership.service';

export type MessagePageDirection =
  'older' | 'newer' | 'around_unread' | 'around_message' | 'latest';

@Injectable()
export class ChatMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chatGateway: ChatGateway,
    private readonly membershipService: ChatMembershipService,
  ) {}

  private readonly messageInclude = {
    sender: { select: { id: true, displayName: true, avatarUrl: true } },
    reactions: {
      include: {
        user: { select: { id: true, displayName: true } },
      },
    },
  };

  async getChatMessages(
    chatId: string,
    userId: string,
    cursor?: string,
    direction: MessagePageDirection = 'around_unread',
    limit = 10,
  ) {
    const membership = await this.membershipService.assertMembership(
      chatId,
      userId,
    );

    if (direction === 'around_unread' && !cursor) {
      const lastReadAt = membership.lastReadAt;

      const readMessagesDesc = await this.prisma.message.findMany({
        where: {
          chatId,
          OR: [{ createdAt: { lte: lastReadAt } }, { senderId: userId }],
        },
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        include: this.messageInclude,
      });

      const unreadMessagesAsc = await this.prisma.message.findMany({
        where: {
          chatId,
          senderId: { not: userId },
          createdAt: { gt: lastReadAt },
        },
        orderBy: { createdAt: 'asc' },
        take: limit + 1,
        include: this.messageInclude,
      });

      const readSlice = readMessagesDesc.slice(0, limit).reverse();
      const unreadSlice = unreadMessagesAsc.slice(0, limit);

      return {
        messages: [...readSlice, ...unreadSlice],
        hasMoreOlder: readMessagesDesc.length > limit,
        hasMoreNewer: unreadMessagesAsc.length > limit,
        firstUnreadId: unreadSlice.length > 0 ? unreadSlice[0].id : null,
      };
    }

    if (direction === 'around_message' && cursor) {
      const target = await this.prisma.message.findUnique({
        where: { id: cursor },
        include: this.messageInclude,
      });
      if (!target || target.chatId !== chatId) {
        return { messages: [], hasMoreOlder: false, hasMoreNewer: false };
      }

      const olderDesc = await this.prisma.message.findMany({
        where: { chatId, createdAt: { lt: target.createdAt } },
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        include: this.messageInclude,
      });

      const newerAsc = await this.prisma.message.findMany({
        where: { chatId, createdAt: { gt: target.createdAt } },
        orderBy: { createdAt: 'asc' },
        take: limit + 1,
        include: this.messageInclude,
      });

      return {
        messages: [
          ...olderDesc.slice(0, limit).reverse(),
          target,
          ...newerAsc.slice(0, limit),
        ],
        hasMoreOlder: olderDesc.length > limit,
        hasMoreNewer: newerAsc.length > limit,
      };
    }

    if (direction === 'older' && cursor) {
      const olderDesc = await this.prisma.message.findMany({
        where: { chatId },
        skip: 1,
        cursor: { id: cursor },
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        include: this.messageInclude,
      });

      return {
        messages: olderDesc.slice(0, limit).reverse(),
        hasMoreOlder: olderDesc.length > limit,
      };
    }

    if (direction === 'newer' && cursor) {
      const newerAsc = await this.prisma.message.findMany({
        where: { chatId },
        skip: 1,
        cursor: { id: cursor },
        orderBy: { createdAt: 'asc' },
        take: limit + 1,
        include: this.messageInclude,
      });

      return {
        messages: newerAsc.slice(0, limit),
        hasMoreNewer: newerAsc.length > limit,
      };
    }

    if (direction === 'latest') {
      const latestDesc = await this.prisma.message.findMany({
        where: { chatId },
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        include: this.messageInclude,
      });

      return {
        messages: latestDesc.slice(0, limit).reverse(),
        hasMoreOlder: latestDesc.length > limit,
        hasMoreNewer: false,
        firstUnreadId: null,
      };
    }

    return {
      messages: [],
      hasMoreOlder: false,
      hasMoreNewer: false,
      firstUnreadId: null,
    };
  }

  async pinChatMessage(
    chatId: string,
    userId: string,
    messageId: string | null,
  ) {
    const actor = await this.membershipService.assertMembership(chatId, userId);

    if (
      actor.chat.type === ChatType.GROUP &&
      actor.role !== MemberRole.OWNER &&
      actor.role !== MemberRole.ADMIN
    ) {
      throw new ForbiddenException(
        'Only OWNER or ADMIN can pin messages in a group',
      );
    }

    if (messageId) {
      const msg = await this.prisma.message.findUnique({
        where: { id: messageId },
      });
      if (!msg || msg.chatId !== chatId || msg.isDeleted) {
        throw new BadRequestException('Invalid message to pin');
      }
    }

    const updatedChat = await this.prisma.chat.update({
      where: { id: chatId },
      data: { pinnedMessageId: messageId },
      include: {
        pinnedMessage: {
          include: {
            sender: {
              select: { id: true, displayName: true, avatarUrl: true },
            },
          },
        },
      },
    });

    this.chatGateway.notifyChatPinnedMessage(chatId, updatedChat.pinnedMessage);
    return { chatId, pinnedMessage: updatedChat.pinnedMessage };
  }
}
