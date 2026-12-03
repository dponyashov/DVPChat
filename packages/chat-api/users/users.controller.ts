import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { HttpAuthGuard } from '../src/auth/http-auth.guard';
import { PrismaService } from '../src/prisma/prisma.service';

@Controller('users')
@UseGuards(HttpAuthGuard)
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  getProfile(@Req() req) {
    // Возвращает профиль, включая language и encryptedPrivateKey (если уже создан)
    return req.user;
  }

  @Patch('me/keys')
  async setupEncryptionKeys(
    @Req() req,
    @Body()
    body: { publicKey: string; encryptedPrivateKey: string; keySalt: string },
  ) {
    return this.prisma.user.update({
      where: { id: req.user.id },
      data: {
        publicKey: body.publicKey,
        encryptedPrivateKey: body.encryptedPrivateKey,
        keySalt: body.keySalt,
      },
    });
  }

  @Patch('me/settings')
  async updateSettings(
    @Req() req,
    @Body() body: { language?: string; displayName?: string },
  ) {
    return this.prisma.user.update({
      where: { id: req.user.id },
      data: {
        ...(body.language && { language: body.language }),
        ...(body.displayName && { displayName: body.displayName }),
      },
    });
  }
}
