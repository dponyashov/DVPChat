import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { type User } from '../generated/prisma/client';
import { HttpAuthGuard } from '../auth/http-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { FilesService } from './files.service';
import { RequestUploadUrlDto } from './dto/files.dto';

@Controller('files')
@UseGuards(HttpAuthGuard)
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post('upload-url')
  getUploadUrl(@CurrentUser() user: User, @Body() dto: RequestUploadUrlDto) {
    return this.filesService.createUploadUrl(user.id, dto);
  }

  @Post('avatar-upload-url')
  getAvatarUploadUrl(
    @CurrentUser() user: User,
    @Body() dto: RequestUploadUrlDto,
  ) {
    return this.filesService.createAvatarUploadUrl(user.id, dto);
  }

  @Get('download-url')
  getDownloadUrl(@Query('key') key: string) {
    return this.filesService.createDownloadUrl(key);
  }
}
