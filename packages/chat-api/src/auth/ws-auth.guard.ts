import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { MultiOAuthService } from './multi-oauth.service';

@Injectable()
export class WsAuthGuard implements CanActivate {
  constructor(private readonly authService: MultiOAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client: Socket = context.switchToWs().getClient();

    // Если пользователь уже прошел проверку при подключении
    if (client.data.user) {
      return true;
    }

    const token =
      client.handshake.auth?.token ||
      client.handshake.headers?.authorization?.split(' ')[1];

    if (!token) {
      throw new WsException('Unauthorized: No token provided');
    }

    try {
      client.data.user = await this.authService.validateTokenAndGetUser(token);
      return true;
    } catch (e) {
      throw new WsException('Unauthorized: Invalid token');
    }
  }
}
