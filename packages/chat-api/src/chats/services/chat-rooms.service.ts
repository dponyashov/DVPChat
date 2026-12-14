import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatType, MemberRole } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatGateway } from '../chat.gateway';
import { CreateGroupChatDto, CreatePrivateChatDto } from '../dto/chats.dto';
import { ChatMembershipService } from './chat-membership.service';

@Injectable()
export class ChatRoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly chatGateway: ChatGateway,
    private readonly membershipService: ChatMembershipService,
  ) {}

  private readonly memberUserSelect = {
    id: true,
    displayName: true,
    avatarUrl: true,
    publicKey: true,
  };

  async getOrCreatePrivateChat(
    currentUserId: string,
    dto: CreatePrivateChatDto,
  ) {
    if (currentUserId === dto.targetUserId) {
      throw new BadRequestException('Cannot create private chat with yourself');
    }

    const existingChat = await this.prisma.chat.findFirst({
      where: {
        type: ChatType.PRIVATE,
        AND: [
          { members: { some: { userId: currentUserId } } },
          { members: { some: { userId: dto.targetUserId } } },
        ],
      },
      include: {
        members: { include: { user: { select: this.memberUserSelect } } },
        pinnedMessage: {
          include: {
            sender: {
              select: { id: true, displayName: true, avatarUrl: true },
            },
          },
        },
      },
    });

    if (existingChat) return existingChat;

    const created = await this.prisma.chat.create({
      data: {
        type: ChatType.PRIVATE,
        members: {
          create: [
            { userId: currentUserId, role: MemberRole.MEMBER },
            { userId: dto.targetUserId, role: MemberRole.MEMBER },
          ],
        },
      },
      include: {
        members: { include: { user: { select: this.memberUserSelect } } },
        pinnedMessage: true,
      },
    });

    this.chatGateway.notifyUsersAboutChat([dto.targetUserId], {
      ...created,
      unreadCount: 0,
    });
    return created;
  }

  async createGroupChat(creatorId: string, dto: CreateGroupChatDto) {
    const maxMembers = this.config.get<number>('MAX_GROUP_MEMBERS') || 200;
    if (dto.members.length > maxMembers) {
      throw new BadRequestException(`Maximum group size is ${maxMembers}`);
    }

    const creatorEntry = dto.members.find((m) => m.userId === creatorId);
    if (!creatorEntry) {
      throw new BadRequestException(
        'Creator must be included in members with encryptedGroupKey',
      );
    }

    const created = await this.prisma.chat.create({
      data: {
        type: ChatType.GROUP,
        title: dto.title,
        members: {
          create: dto.members.map((m) => ({
            userId: m.userId,
            encryptedGroupKey: m.encryptedGroupKey,
            role: m.userId === creatorId ? MemberRole.OWNER : MemberRole.MEMBER,
          })),
        },
      },
      include: {
        members: { include: { user: { select: this.memberUserSelect } } },
        pinnedMessage: true,
      },
    });

    const otherMemberIds = dto.members
      .map((m) => m.userId)
      .filter((id) => id !== creatorId);

    this.chatGateway.notifyUsersAboutChat(otherMemberIds, {
      ...created,
      unreadCount: 0,
    });
    return created;
  }

  async getUserChats(userId: string) {
    const chats = await this.prisma.chat.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: { include: { user: { select: this.memberUserSelect } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        pinnedMessage: {
          include: {
            sender: {
              select: { id: true, displayName: true, avatarUrl: true },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return Promise.all(
      chats.map(async (chat) => {
        const myMember = chat.members.find((m) => m.userId === userId);
        const unreadCount = myMember
          ? await this.prisma.message.count({
              where: {
                chatId: chat.id,
                senderId: { not: userId },
                createdAt: { gt: myMember.lastReadAt },
              },
            })
          : 0;

        return {
          ...chat,
          unreadCount,
          pinnedAt: myMember?.pinnedAt ? myMember.pinnedAt.toISOString() : null,
        };
      }),
    );
  }

  async updateGroupSettings(
    chatId: string,
    actorId: string,
    data: { title?: string; avatarUrl?: string },
  ) {
    const actor = await this.membershipService.assertMembership(
      chatId,
      actorId,
    );
    if (actor.chat.type !== ChatType.GROUP) {
      throw new BadRequestException('Only group chats can be updated');
    }
    if (actor.role !== MemberRole.OWNER && actor.role !== MemberRole.ADMIN) {
      throw new ForbiddenException(
        'Only OWNER or ADMIN can update group settings',
      );
    }

    return this.prisma.chat.update({
      where: { id: chatId },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
      },
    });
  }

  async deleteGroupChat(chatId: string, actorId: string) {
    const actor = await this.membershipService.assertMembership(
      chatId,
      actorId,
    );
    if (actor.chat.type !== ChatType.GROUP) {
      throw new BadRequestException('Only group chats can be deleted');
    }
    if (actor.role !== MemberRole.OWNER) {
      throw new ForbiddenException('Only OWNER can delete group');
    }

    const members = await this.prisma.chatMember.findMany({
      where: { chatId },
      select: { userId: true },
    });

    await this.prisma.chat.delete({ where: { id: chatId } });

    this.chatGateway.notifyUsersChatDeleted(
      members.map((m) => m.userId),
      chatId,
    );

    return { status: 'deleted', chatId };
  }
}
