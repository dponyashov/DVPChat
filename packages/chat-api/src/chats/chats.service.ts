import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatType, MemberRole } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddGroupMemberDto,
  CreateGroupChatDto,
  CreatePrivateChatDto,
  UpdateMemberRoleDto,
} from './dto/chats.dto';
import { ChatGateway } from './chat.gateway';

@Injectable()
export class ChatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly chatGateway: ChatGateway,
  ) {}

  // 1. Создание или получение существующего приватного чата
  async getOrCreatePrivateChat(
    currentUserId: string,
    dto: CreatePrivateChatDto,
  ) {
    if (currentUserId === dto.targetUserId) {
      throw new BadRequestException('Cannot create private chat with yourself');
    }

    // Проверяем, существует ли уже приватный чат между этими двумя пользователями
    const existingChat = await this.prisma.chat.findFirst({
      where: {
        type: ChatType.PRIVATE,
        AND: [
          { members: { some: { userId: currentUserId } } },
          { members: { some: { userId: dto.targetUserId } } },
        ],
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                avatarUrl: true,
                publicKey: true,
              },
            },
          },
        },
      },
    });

    if (existingChat) {
      return existingChat;
    }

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
        members: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                avatarUrl: true,
                publicKey: true,
              },
            },
          },
        },
      },
    });

    this.chatGateway.notifyUsersAboutChat([currentUserId, dto.targetUserId], {
      ...created,
      unreadCount: 0,
    });
    return created;
  }

  // 2. Создание группового чата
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
        members: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                avatarUrl: true,
                publicKey: true,
              },
            },
          },
        },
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

  // 3. Список всех чатов текущего пользователя + последнее сообщение
  async getUserChats(userId: string) {
    const chats = await this.prisma.chat.findMany({
      where: {
        members: { some: { userId } },
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                avatarUrl: true,
                publicKey: true,
              },
            },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    // Считаем количество непрочитанных сообщений для каждого чата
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
        };
      }),
    );
  }

  // 4. История сообщений чата (курсорная пагинация)
  async getChatMessages(
    chatId: string,
    userId: string,
    cursor?: string,
    direction: 'older' | 'newer' | 'around_unread' = 'around_unread',
    limit = 10,
  ) {
    const membership = await this.assertMembership(chatId, userId);

    const includeBlock = {
      sender: { select: { id: true, displayName: true, avatarUrl: true } },
      reactions: {
        include: {
          user: { select: { id: true, displayName: true } },
        },
      },
    };

    // 1. Первичное открытие чата: последние 10 прочитанных + первые 10 непрочитанных
    if (direction === 'around_unread' && !cursor) {
      const lastReadAt = membership.lastReadAt;

      // Последние `limit` прочитанных (или своих) сообщений
      const readMessagesDesc = await this.prisma.message.findMany({
        where: {
          chatId,
          OR: [{ createdAt: { lte: lastReadAt } }, { senderId: userId }],
        },
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        include: includeBlock,
      });

      const hasMoreOlder = readMessagesDesc.length > limit;
      const readSlice = readMessagesDesc.slice(0, limit).reverse();

      // Первые `limit` непрочитанных сообщений от собеседников
      const unreadMessagesAsc = await this.prisma.message.findMany({
        where: {
          chatId,
          senderId: { not: userId },
          createdAt: { gt: lastReadAt },
        },
        orderBy: { createdAt: 'asc' },
        take: limit + 1,
        include: includeBlock,
      });

      const hasMoreNewer = unreadMessagesAsc.length > limit;
      const unreadSlice = unreadMessagesAsc.slice(0, limit);
      const firstUnreadId = unreadSlice.length > 0 ? unreadSlice[0].id : null;

      return {
        messages: [...readSlice, ...unreadSlice],
        hasMoreOlder,
        hasMoreNewer,
        firstUnreadId,
      };
    }

    // 2. Подгрузка старых сообщений при прокрутке ВВЕРХ
    if (direction === 'older' && cursor) {
      const olderDesc = await this.prisma.message.findMany({
        where: { chatId },
        skip: 1,
        cursor: { id: cursor },
        orderBy: { createdAt: 'desc' },
        take: limit + 1,
        include: includeBlock,
      });

      const hasMoreOlder = olderDesc.length > limit;
      return {
        messages: olderDesc.slice(0, limit).reverse(),
        hasMoreOlder,
      };
    }

    // 3. Подгрузка следующих непрочитанных сообщений при прокрутке ВНИЗ
    if (direction === 'newer' && cursor) {
      const newerAsc = await this.prisma.message.findMany({
        where: { chatId },
        skip: 1,
        cursor: { id: cursor },
        orderBy: { createdAt: 'asc' },
        take: limit + 1,
        include: includeBlock,
      });

      const hasMoreNewer = newerAsc.length > limit;
      return {
        messages: newerAsc.slice(0, limit),
        hasMoreNewer,
      };
    }

    return {
      messages: [],
      hasMoreOlder: false,
      hasMoreNewer: false,
      firstUnreadId: null,
    };
  }

  // 5. Добавление участника в группу (доступно OWNER и ADMIN)
  async addMember(chatId: string, actorId: string, dto: AddGroupMemberDto) {
    const actor = await this.assertMembership(chatId, actorId);
    if (actor.chat.type !== ChatType.GROUP) {
      throw new BadRequestException('Cannot add members to a private chat');
    }
    if (actor.role !== MemberRole.OWNER && actor.role !== MemberRole.ADMIN) {
      throw new ForbiddenException('Only OWNER or ADMIN can add members');
    }

    const member = await this.prisma.chatMember.create({
      data: {
        chatId,
        userId: dto.userId,
        encryptedGroupKey: dto.encryptedGroupKey,
        role: dto.role || MemberRole.MEMBER,
      },
    });

    const fullChat = await this.prisma.chat.findUnique({
      where: { id: chatId },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                avatarUrl: true,
                publicKey: true,
              },
            },
          },
        },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (fullChat) {
      this.chatGateway.notifyUsersAboutChat([dto.userId], {
        ...fullChat,
        unreadCount: 0,
      });
    }
    return member;
  }

  // 6. Изменение роли участника (доступно только OWNER)
  async updateMemberRole(
    chatId: string,
    actorId: string,
    targetUserId: string,
    dto: UpdateMemberRoleDto,
  ) {
    const actor = await this.assertMembership(chatId, actorId);
    if (actor.role !== MemberRole.OWNER) {
      throw new ForbiddenException('Only OWNER can change member roles');
    }
    if (dto.role === MemberRole.OWNER) {
      throw new BadRequestException('Cannot assign second OWNER directly');
    }

    return this.prisma.chatMember.update({
      where: { chatId_userId: { chatId, userId: targetUserId } },
      data: { role: dto.role },
    });
  }

  // 7. Удаление участника из группы или выход из нее
  async removeMember(chatId: string, actorId: string, targetUserId: string) {
    const actor = await this.assertMembership(chatId, actorId);

    // Пользователь может выйти сам, либо OWNER/ADMIN могут исключить участника
    if (actorId !== targetUserId) {
      if (actor.role !== MemberRole.OWNER && actor.role !== MemberRole.ADMIN) {
        throw new ForbiddenException(
          'Insufficient permissions to remove member',
        );
      }
      const target = await this.assertMembership(chatId, targetUserId);
      if (target.role === MemberRole.OWNER) {
        throw new ForbiddenException('Cannot remove group OWNER');
      }
    }

    return this.prisma.chatMember.delete({
      where: { chatId_userId: { chatId, userId: targetUserId } },
    });
  }

  // Вспомогательная проверка: состоит ли пользователь в чате
  async assertMembership(chatId: string, userId: string) {
    const membership = await this.prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId, userId } },
      include: { chat: true },
    });

    if (!membership) {
      throw new ForbiddenException('You are not a member of this chat');
    }
    return membership;
  }

  // метод обновления группы (название / аватар)
  async updateGroupSettings(
    chatId: string,
    actorId: string,
    data: { title?: string; avatarUrl?: string },
  ) {
    const actor = await this.assertMembership(chatId, actorId);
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

  // Удаление группового чата (только OWNER)
  async deleteGroupChat(chatId: string, actorId: string) {
    const actor = await this.assertMembership(chatId, actorId);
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
