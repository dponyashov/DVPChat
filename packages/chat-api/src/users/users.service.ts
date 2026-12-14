import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SetupKeysDto, UpdateSettingsDto } from './dto/users.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async setupEncryptionKeys(userId: string, dto: SetupKeysDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    // Защита от случайной перезаписи существующих ключей (иначе старые чаты станут нечитаемыми)
    if (user.publicKey && user.encryptedPrivateKey) {
      throw new BadRequestException('Encryption keys are already initialized');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        publicKey: dto.publicKey,
        encryptedPrivateKey: dto.encryptedPrivateKey,
        keySalt: dto.keySalt,
        hasCustomPin: dto.hasCustomPin ?? true,
      },
      select: {
        id: true,
        publicKey: true,
        encryptedPrivateKey: true,
        keySalt: true,
        hasCustomPin: true,
      },
    });
  }

  async updateSettings(userId: string, dto: UpdateSettingsDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.language !== undefined && { language: dto.language }),
        ...(dto.displayName !== undefined && { displayName: dto.displayName }),
        ...(dto.avatarUrl !== undefined && { avatarUrl: dto.avatarUrl }),
      },
    });
  }

  // Поиск пользователей для создания приватного чата или добавления в группу
  // Поиск пользователей (при пустом query возвращает список всех пользователей провайдера)
  async searchUsers(query: string, currentUser: User) {
    const trimmed = (query || '').trim();

    return this.prisma.user.findMany({
      where: {
        id: { not: currentUser.id },
        provider: currentUser.provider,
        ...(trimmed.length > 0 && {
          OR: [
            { displayName: { contains: trimmed, mode: 'insensitive' } },
            { username: { contains: trimmed, mode: 'insensitive' } },
            { oauthSub: { contains: trimmed, mode: 'insensitive' } },
          ],
        }),
      },
      orderBy: { displayName: 'asc' },
      take: 50,
      select: {
        id: true,
        displayName: true,
        username: true,
        avatarUrl: true,
        publicKey: true,
      },
    });
  }

  // Получение публичного ключа конкретного пользователя
  async getPublicKey(targetUserId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, displayName: true, publicKey: true },
    });

    if (!user) throw new NotFoundException('Target user not found');
    return user;
  }

  async registerDevice(userId: string, pushToken: string, platform: string) {
    return this.prisma.userDevice.upsert({
      where: { pushToken },
      update: { userId, platform },
      create: { userId, pushToken, platform },
    });
  }
}
