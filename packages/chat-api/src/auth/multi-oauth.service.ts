import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import jwksRsa from 'jwks-rsa';
import { AuthProvider, User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface ProviderConfig {
  provider: AuthProvider;
  issuer: string;
  alg: 'RS256' | 'HS256';
  jwksClient?: jwksRsa.JwksClient;
  secret?: string;
}

@Injectable()
export class MultiOAuthService {
  private providers: Map<string, ProviderConfig> = new Map();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    // 1. Настройка Keycloak (автономный режим)
    const kcIssuer = this.config.get<string>('KEYCLOAK_ISSUER');
    const kcJwks = this.config.get<string>('KEYCLOAK_JWKS_URI');
    if (kcIssuer && kcJwks) {
      this.providers.set(kcIssuer, {
        provider: AuthProvider.KEYCLOAK,
        issuer: kcIssuer,
        alg: 'RS256',
        jwksClient: jwksRsa({
          jwksUri: kcJwks,
          cache: true,
          cacheMaxAge: 600_000,
          rateLimit: true,
        }),
      });
    }

    // 2. Настройка самописного OAuth2 (встроенный режим)
    const extEnabled = this.config.get<boolean>('EXTERNAL_OAUTH_ENABLED');
    const extIssuer = this.config.get<string>('EXTERNAL_OAUTH_ISSUER');
    if (extEnabled && extIssuer) {
      const alg =
        this.config.get<'RS256' | 'HS256'>('EXTERNAL_OAUTH_ALG') || 'RS256';
      this.providers.set(extIssuer, {
        provider: AuthProvider.EXTERNAL,
        issuer: extIssuer,
        alg,
        ...(alg === 'RS256'
          ? {
              jwksClient: jwksRsa({
                jwksUri: this.config.get<string>('EXTERNAL_OAUTH_JWKS_URI')!,
                cache: true,
                cacheMaxAge: 600_000,
                rateLimit: true,
              }),
            }
          : {
              secret: this.config.get<string>('EXTERNAL_OAUTH_SECRET'),
            }),
      });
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
    if (!issuer) {
      throw new UnauthorizedException('Token missing iss claim');
    }

    const providerConfig = this.providers.get(issuer);
    if (!providerConfig) {
      throw new UnauthorizedException(`Untrusted token issuer: ${issuer}`);
    }

    let verificationKey: string;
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
        issuer: providerConfig.issuer,
        algorithms: [providerConfig.alg],
      }) as jwt.JwtPayload;
    } catch {
      throw new UnauthorizedException('Token verification failed or expired');
    }

    if (!verifiedPayload.sub) {
      throw new UnauthorizedException('Token missing sub claim');
    }

    const displayName =
      verifiedPayload.name ||
      verifiedPayload.preferred_username ||
      verifiedPayload.email ||
      `User_${verifiedPayload.sub.slice(0, 6)}`;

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
