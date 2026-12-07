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

    const created = this.prisma.chat.create({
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

    const created = this.prisma.chat.create({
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

    this.chatGateway.notifyUsersAboutChat(
      dto.members.map((m) => m.userId),
      { ...created, unreadCount: 0 },
    );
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
    limit = 50,
  ) {
    await this.assertMembership(chatId, userId);

    return this.prisma.message.findMany({
      where: { chatId },
      take: limit,
      ...(cursor && {
        skip: 1,
        cursor: { id: cursor },
      }),
      orderBy: { createdAt: 'desc' },
      include: {
        sender: { select: { id: true, displayName: true, avatarUrl: true } },
        reactions: {
          include: {
            user: { select: { id: true, displayName: true } },
          },
        },
      },
    });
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

    const member = this.prisma.chatMember.create({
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
}
