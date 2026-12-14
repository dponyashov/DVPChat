import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import jwksRsa = require('jwks-rsa');
import { AuthProvider, type User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface ProviderConfig {
  provider: AuthProvider;
  issuer?: string;
  alg: 'RS256' | 'HS256';
  jwksClient?: jwksRsa.JwksClient;
  secret?: string | Buffer;
}

@Injectable()
export class MultiOAuthService {
  private providersByIssuer: Map<string, ProviderConfig> = new Map();
  private defaultExternalProvider: ProviderConfig | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    // 1. Keycloak (для автономного режима, всегда содержит iss)
    const kcIssuer = this.config.get<string>('KEYCLOAK_ISSUER');
    const kcJwks = this.config.get<string>('KEYCLOAK_JWKS_URI');
    if (kcIssuer && kcJwks) {
      const kcConfig: ProviderConfig = {
        provider: AuthProvider.KEYCLOAK,
        issuer: kcIssuer,
        alg: 'RS256',
        jwksClient: jwksRsa({
          jwksUri: kcJwks,
          cache: true,
          cacheMaxAge: 600_000,
          rateLimit: true,
        }),
      };

      this.providersByIssuer.set(kcIssuer, kcConfig);

      // Добавляем внутренний issuer (когда токен получен через chat-api -> http://keycloak:8080/auth)
      const kcInternalBase = this.config.get<string>('KEYCLOAK_INTERNAL_URL');
      const kcRealm = this.config.get<string>('KEYCLOAK_REALM') || 'chat';
      if (kcInternalBase) {
        const internalIssuer = `${kcInternalBase}/realms/${kcRealm}`;
        this.providersByIssuer.set(internalIssuer, {
          ...kcConfig,
          issuer: internalIssuer,
        });
      }
    }

    // 2. Самописный OAuth2 основного приложения (HS256, без iss)
    const extEnabled = this.config.get<boolean>('EXTERNAL_OAUTH_ENABLED');
    if (extEnabled) {
      const alg =
        this.config.get<'RS256' | 'HS256'>('EXTERNAL_OAUTH_ALG') || 'HS256';
      const rawSecret = this.config.get<string>('EXTERNAL_OAUTH_SECRET') || '';
      const isBase64 = Boolean(this.config.get('EXTERNAL_OAUTH_SECRET_BASE64'));
      const extConfig: ProviderConfig = {
        provider: AuthProvider.EXTERNAL,
        issuer: this.config.get<string>('EXTERNAL_OAUTH_ISSUER') || undefined,
        alg,
        secret: isBase64 ? Buffer.from(rawSecret, 'base64') : rawSecret,
      };

      if (extConfig.issuer) {
        this.providersByIssuer.set(extConfig.issuer, extConfig);
      }
      // Используем как провайдер по умолчанию для токенов без поля iss
      this.defaultExternalProvider = extConfig;
    }
  }

  async validateTokenAndGetUser(token: string): Promise<User> {
    const decoded = jwt.decode(token, { complete: true });
    if (
      !decoded ||
      typeof decoded === 'string' ||
      typeof decoded.payload === 'string'
    ) {
      throw new UnauthorizedException('Invalid JWT format');
    }

    const issuer = decoded.payload.iss;

    // Если iss есть — берем по нему (Keycloak), если нет — берем внешний провайдер
    const providerConfig = issuer
      ? this.providersByIssuer.get(issuer)
      : this.defaultExternalProvider;

    if (!providerConfig) {
      throw new UnauthorizedException(
        `Untrusted token issuer: ${issuer || 'none'}`,
      );
    }

    let verificationKey: string | Buffer;
    if (providerConfig.alg === 'RS256') {
      if (!providerConfig.jwksClient) {
        throw new UnauthorizedException('JWKS client not configured');
      }
      verificationKey = await this.getSigningKey(
        providerConfig.jwksClient,
        decoded.header.kid,
      );
    } else {
      if (!providerConfig.secret) {
        throw new UnauthorizedException('JWT secret not configured');
      }
      verificationKey = providerConfig.secret;
    }

    let verifiedPayload: jwt.JwtPayload;
    try {
      verifiedPayload = jwt.verify(token, verificationKey, {
        ...(providerConfig.issuer && issuer
          ? { issuer: providerConfig.issuer }
          : {}),
        algorithms: [providerConfig.alg],
      }) as jwt.JwtPayload;
    } catch (err: any) {
      throw new UnauthorizedException(`JWT error: ${err.message}`);
    }

    if (!verifiedPayload.sub) {
      throw new UnauthorizedException('Token missing sub claim');
    }

    // Если в sub передан email (например, d.ponyashov@...), формируем читаемое имя
    const fallbackName = verifiedPayload.sub.includes('@')
      ? verifiedPayload.sub.split('@')[0]
      : verifiedPayload.sub;

    const displayName =
      verifiedPayload.name ||
      verifiedPayload.preferred_username ||
      fallbackName;

    return this.prisma.user.upsert({
      where: {
        provider_oauthSub: {
          provider: providerConfig.provider,
          oauthSub: verifiedPayload.sub,
        },
      },
      update: {},
      create: {
        provider: providerConfig.provider,
        oauthSub: verifiedPayload.sub,
        displayName,
        avatarUrl: verifiedPayload.picture || null,
        language: this.config.get<string>('DEFAULT_LANGUAGE') || 'ru',
        username:
          verifiedPayload.preferred_username ||
          verifiedPayload.email ||
          displayName,
      },
    });
  }

  private async getSigningKey(
    client: jwksRsa.JwksClient,
    kid?: string,
  ): Promise<string> {
    try {
      const key = await client.getSigningKey(kid);
      return key.getPublicKey();
    } catch {
      throw new UnauthorizedException('Unable to retrieve signing key');
    }
  }
}
