import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { MultiOAuthService } from './multi-oauth.service';

@Injectable()
export class HttpAuthGuard implements CanActivate {
  constructor(private readonly authService: MultiOAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer token');
    }

    const token = authHeader.split(' ')[1];
    // Прикрепляем объект User из Prisma к объекту запроса
    request.user = await this.authService.validateTokenAndGetUser(token);
    return true;
  }
}
