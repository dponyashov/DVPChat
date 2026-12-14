import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthProvider } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Controller('auth')
export class KeycloakAuthController {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private getKeycloakConfig() {
    const baseUrl = (
      this.config.get<string>('KEYCLOAK_INTERNAL_URL') ||
      'http://keycloak:8080/auth'
    ).replace(/\/$/, '');
    const realm = this.config.get<string>('KEYCLOAK_REALM') || 'chat';
    const clientId =
      this.config.get<string>('KEYCLOAK_BACKEND_CLIENT_ID') ||
      'chat-backend-client';
    const clientSecret = this.config.get<string>(
      'KEYCLOAK_BACKEND_CLIENT_SECRET',
    );
    const frontendClientId =
      this.config.get<string>('KEYCLOAK_FRONTEND_CLIENT_ID') || 'chat-web';

    return { baseUrl, realm, clientId, clientSecret, frontendClientId };
  }

  private async getAdminToken(): Promise<string> {
    const { baseUrl, realm, clientId, clientSecret } = this.getKeycloakConfig();
    const params = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      ...(clientSecret ? { client_secret: clientSecret } : {}),
    });

    const res = await fetch(
      `${baseUrl}/realms/${realm}/protocol/openid-connect/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      },
    );

    if (!res.ok) {
      throw new UnauthorizedException('Failed to obtain Keycloak admin token');
    }

    const data = (await res.json()) as { access_token: string };
    return data.access_token;
  }

  private async exchangePasswordForTokens(email: string, password: string) {
    const { baseUrl, realm, frontendClientId } = this.getKeycloakConfig();
    const params = new URLSearchParams({
      grant_type: 'password',
      client_id: frontendClientId,
      username: email,
      password,
    });

    const res = await fetch(
      `${baseUrl}/realms/${realm}/protocol/openid-connect/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      },
    );

    if (!res.ok) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const data = (await res.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
    };
  }

  @Post('register')
  async register(
    @Body()
    body: {
      email?: string;
      password?: string;
      displayName?: string;
    },
  ) {
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const displayName = (body.displayName || '').trim();

    if (!email || !password || displayName.length < 2) {
      throw new BadRequestException(
        'Email, password and displayName (min 2 chars) are required',
      );
    }

    const adminToken = await this.getAdminToken();
    const { baseUrl, realm } = this.getKeycloakConfig();

    const parts = displayName.split(/\s+/);
    const firstName = parts[0] || displayName;
    const lastName = parts.slice(1).join(' ') || '-';

    const createRes = await fetch(`${baseUrl}/admin/realms/${realm}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        username: email,
        email,
        firstName,
        lastName,
        enabled: true,
        emailVerified: true,
        requiredActions: [],
        credentials: [
          {
            type: 'password',
            value: password,
            temporary: false,
          },
        ],
      }),
    });

    if (createRes.status === 409) {
      throw new ConflictException('User with this email already exists');
    }

    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new BadRequestException(
        `Keycloak user creation failed: ${errText}`,
      );
    }

    // Получаем ID созданного пользователя из заголовка Location и фиксируем запись в БД
    const location = createRes.headers.get('location') || '';
    const oauthSub = location.split('/').pop();

    if (oauthSub) {
      await this.prisma.user.upsert({
        where: {
          provider_oauthSub: {
            provider: AuthProvider.KEYCLOAK,
            oauthSub,
          },
        },
        update: {
          username: `${displayName} (${email})`,
        },
        create: {
          provider: AuthProvider.KEYCLOAK,
          oauthSub,
          username: `${displayName} (${email})`,
          displayName,
        },
      });
    }

    return this.exchangePasswordForTokens(email, password);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: { email?: string; password?: string }) {
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!email || !password) {
      throw new BadRequestException('Email and password are required');
    }

    return this.exchangePasswordForTokens(email, password);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() body: { refreshToken?: string }) {
    if (!body.refreshToken) {
      throw new BadRequestException('refreshToken is required');
    }

    const { baseUrl, realm, frontendClientId } = this.getKeycloakConfig();
    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: frontendClientId,
      refresh_token: body.refreshToken,
    });

    const res = await fetch(
      `${baseUrl}/realms/${realm}/protocol/openid-connect/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      },
    );

    if (!res.ok) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const data = (await res.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
    };
  }
}
