import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@brightxstain/database';
import type { AccessTokenPayload } from '../common/auth/auth.types.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Access tokens are short-lived JWTs. Refresh tokens are random, stored only as
 * a SHA-256 hash, single-use, and grouped in families: presenting a token that
 * was already rotated revokes the whole family (likely theft).
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async issue(
    payload: AccessTokenPayload,
    meta: ClientMeta,
    familyId: string = randomUUID(),
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<IssuedTokens> {
    const expiresIn = this.config.get('JWT_ACCESS_TTL', { infer: true });
    const accessToken = await this.jwt.signAsync(payload, { expiresIn });
    const refreshToken = randomBytes(48).toString('base64url');
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    await tx.refreshToken.create({
      data: {
        userId: payload.sub,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + days * 86_400_000),
        ip: meta.ip?.slice(0, 64),
        userAgent: meta.userAgent?.slice(0, 400),
      },
    });
    return { accessToken, refreshToken, expiresIn };
  }

  /**
   * Validates and consumes a refresh token. Returns the user id and family for
   * issuing the next pair; throws (and revokes the family on reuse) otherwise.
   */
  async consume(refreshToken: string): Promise<{ userId: string; familyId: string }> {
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (!record) throw new UnauthorizedException('Invalid refresh token');

    if (record.replacedAt || record.revokedAt) {
      if (record.replacedAt) await this.revokeFamily(record.familyId);
      throw new UnauthorizedException('This session has ended. Sign in again.');
    }
    if (record.expiresAt <= new Date()) {
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }
    // Conditional update: two concurrent refreshes with the same token cannot both win.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: record.id, replacedAt: null, revokedAt: null },
      data: { replacedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeFamily(record.familyId);
      throw new UnauthorizedException('This session has ended. Sign in again.');
    }
    return { userId: record.userId, familyId: record.familyId };
  }

  async revoke(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
