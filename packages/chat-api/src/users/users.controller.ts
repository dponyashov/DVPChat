import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { HttpAuthGuard } from '../auth/http-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from './users.service';
import { SetupKeysDto, UpdateSettingsDto } from './dto/users.dto';
import { type User } from '../generated/prisma/client';

@Controller('users')
@UseGuards(HttpAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getMe(@CurrentUser() user: User) {
    return user;
  }

  @Patch('me/keys')
  setupKeys(@CurrentUser() user: User, @Body() dto: SetupKeysDto) {
    return this.usersService.setupEncryptionKeys(user.id, dto);
  }

  @Patch('me/settings')
  updateSettings(@CurrentUser() user: User, @Body() dto: UpdateSettingsDto) {
    return this.usersService.updateSettings(user.id, dto);
  }

  @Get('search')
  search(@Query('q') query: string, @CurrentUser() user: User) {
    return this.usersService.searchUsers(query, user);
  }

  @Get(':id/public-key')
  getPublicKey(@Param('id') id: string) {
    return this.usersService.getPublicKey(id);
  }

  @Post('me/devices')
  registerDevice(
    @CurrentUser() user: User,
    @Body() body: { pushToken: string; platform: 'ios' | 'android' | 'web' },
  ) {
    return this.usersService.registerDevice(
      user.id,
      body.pushToken,
      body.platform,
    );
  }
}
