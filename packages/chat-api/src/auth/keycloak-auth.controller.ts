import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Controller('auth')
export class KeycloakAuthController {
  private readonly kcUrl: string;
  private readonly realm: string;
  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor(private readonly config: ConfigService) {
    this.kcUrl =
      this.config.get<string>('KEYCLOAK_INTERNAL_URL') ||
      'http://keycloak:8080/auth';
    this.realm = this.config.get<string>('KEYCLOAK_REALM') || 'chat';
    this.clientId =
      this.config.get<string>('KEYCLOAK_BACKEND_CLIENT_ID') ||
      'chat-backend-client';
    this.clientSecret =
      this.config.get<string>('KEYCLOAK_BACKEND_CLIENT_SECRET') || '';
  }

  private async getServiceToken(): Promise<string> {
    const params = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });

    const res = await fetch(
      `${this.kcUrl}/realms/${this.realm}/protocol/openid-connect/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params,
      },
    );

    if (!res.ok) {
      throw new UnauthorizedException('Keycloak service account auth failed');
    }
    const data = await res.json();
    return data.access_token;
  }

  @Post('login')
  async login(@Body() body: { email: string; password: string }) {
    const email = (body.email || '').trim().toLowerCase();
    if (!email || !body.password) {
      throw new BadRequestException('Email and password are required');
    }

    const params = new URLSearchParams({
      grant_type: 'password',
      client_id: this.clientId,
      client_secret: this.clientSecret,
      username: email,
      password: body.password,
      scope: 'openid profile email',
    });

    const res = await fetch(
      `${this.kcUrl}/realms/${this.realm}/protocol/openid-connect/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params,
      },
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new UnauthorizedException(
        data.error_description || 'Invalid email or password',
      );
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
    };
  }

  @Post('register')
  async register(
    @Body() body: { email: string; password: string; displayName?: string },
  ) {
    const email = (body.email || '').trim().toLowerCase();
    const displayName = (body.displayName || '').trim() || email.split('@')[0];

    if (!email || !email.includes('@')) {
      throw new BadRequestException('Invalid email');
    }
    if (!body.password || body.password.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters');
    }

    const adminToken = await this.getServiceToken();

    const rawName = (body.displayName || '').trim() || email.split('@')[0];
    const [firstName, ...restParts] = rawName.split(/\s+/);
    // Если пользователь ввёл только одно слово, подставляем его же в lastName, чтобы Keycloak 24 не считал профиль неполным
    const lastName = restParts.length > 0 ? restParts.join(' ') : firstName;

    const createRes = await fetch(
      `${this.kcUrl}/admin/realms/${this.realm}/users`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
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
              value: body.password,
              temporary: false,
            },
          ],
        }),
      },
    );

    if (createRes.status === 409) {
      throw new ConflictException('User with this email already exists');
    }
    if (!createRes.ok) {
      const err = await createRes.json().catch(() => ({}));
      throw new BadRequestException(
        err.errorMessage || 'Failed to register user in Keycloak',
      );
    }

    // Сразу логиним пользователя после регистрации и возвращаем токены
    return this.login({ email, password: body.password });
  }

  @Post('refresh')
  async refresh(@Body() body: { refreshToken: string }) {
    if (!body.refreshToken) {
      throw new BadRequestException('Refresh token is required');
    }

    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: body.refreshToken,
    });

    const res = await fetch(
      `${this.kcUrl}/realms/${this.realm}/protocol/openid-connect/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params,
      },
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new UnauthorizedException('Session expired');
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
    };
  }
}
