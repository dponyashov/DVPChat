import { Global, Module } from '@nestjs/common';
import { MultiOAuthService } from './multi-oauth.service';
import { HttpAuthGuard } from './http-auth.guard';
import { WsAuthGuard } from './ws-auth.guard';

@Global()
@Module({
  providers: [MultiOAuthService, HttpAuthGuard, WsAuthGuard],
  exports: [MultiOAuthService, HttpAuthGuard, WsAuthGuard],
})
export class AuthModule {}
