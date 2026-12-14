import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ChatType, MemberRole } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatGateway } from '../chat.gateway';
import { AddGroupMemberDto, UpdateMemberRoleDto } from '../dto/chats.dto';

@Injectable()
export class ChatMembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chatGateway: ChatGateway,
  ) {}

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
        pinnedMessage: {
          include: {
            sender: {
              select: { id: true, displayName: true, avatarUrl: true },
            },
          },
        },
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

  async removeMember(chatId: string, actorId: string, targetUserId: string) {
    const actor = await this.assertMembership(chatId, actorId);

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

  async togglePinChat(chatId: string, userId: string) {
    const member = await this.assertMembership(chatId, userId);
    const nextPinnedAt = member.pinnedAt ? null : new Date();

    await this.prisma.chatMember.update({
      where: { chatId_userId: { chatId, userId } },
      data: { pinnedAt: nextPinnedAt },
    });

    const iso = nextPinnedAt ? nextPinnedAt.toISOString() : null;
    this.chatGateway.notifyUserChatPinChanged(userId, chatId, iso);
    return { chatId, pinnedAt: iso };
  }
}
