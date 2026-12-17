import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { ACCESS_RULE } from './auth.decorators.js';
import type { AccessRule, AccessTokenPayload, AuthUser } from './auth.types.js';
import { hasPermission } from './permissions.js';
import { RoleCacheService } from './role-cache.service.js';

type AuthedRequest = Request & { user?: AuthUser };

/**
 * Global guard. Verifies the bearer token and enforces the route's access rule
 * (see auth.decorators.ts). Routes without a rule require any signed-in user.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly roles: RoleCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE, [
      context.getHandler(),
      context.getClass(),
    ]) ?? { type: 'authenticated' };

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token = this.extractToken(request);

    if (rule.type === 'public') {
      return true;
    }

    if (token) {
      request.user = await this.verify(token, rule.type === 'optional');
    }
    if (rule.type === 'optional') return true;
    if (!request.user) throw new UnauthorizedException('Sign in to continue');

    const user = request.user;
    switch (rule.type) {
      case 'authenticated':
        return true;
      case 'customer':
        if (user.kind !== 'CUSTOMER' || !user.customerId) {
          throw new ForbiddenException('Only customer accounts can use this endpoint');
        }
        return true;
      case 'staff': {
        if (user.kind !== 'STAFF' || !user.roleId) {
          throw new ForbiddenException('Staff accounts only');
        }
        if (!rule.permission) return true;
        const permissions = await this.roles.getPermissions(user.roleId);
        if (!hasPermission(permissions, rule.permission.module, rule.permission.action)) {
          throw new ForbiddenException(
            `Your role does not allow "${rule.permission.action}" on ${rule.permission.module}`,
          );
        }
        return true;
      }
    }
  }

  private extractToken(request: Request): string | undefined {
    const header = request.headers.authorization;
    if (!header) return undefined;
    const [scheme, token] = header.split(' ');
    return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
  }

  private async verify(token: string, lenient: boolean): Promise<AuthUser | undefined> {
    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
      return {
        id: payload.sub,
        kind: payload.kind,
        email: payload.email,
        name: payload.name,
        roleId: payload.roleId,
        customerId: payload.customerId,
      };
    } catch {
      if (lenient) return undefined;
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }
  }
}
