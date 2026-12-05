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
  async searchUsers(query: string, currentUser: User) {
    if (!query || query.trim().length < 2) {
      return [];
    }

    return this.prisma.user.findMany({
      where: {
        id: { not: currentUser.id },
        // Ищем только среди пользователей того же провайдера (Keycloak или External),
        // чтобы изолировать автономный режим от встроенного
        provider: currentUser.provider,
        displayName: {
          contains: query.trim(),
          mode: 'insensitive',
        },
      },
      take: 20,
      select: {
        id: true,
        displayName: true,
        avatarUrl: true,
        publicKey: true, // Сразу отдаем публичный ключ для E2EE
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
