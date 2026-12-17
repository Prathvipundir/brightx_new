import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

const TTL_MS = 30_000;

/**
 * Role permissions are read on every staff request, so they are cached briefly.
 * Role edits call `invalidate` so changes apply immediately on this instance
 * (other replicas pick them up within the TTL).
 */
@Injectable()
export class RoleCacheService {
  private readonly cache = new Map<string, { permissions: unknown; expires: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async getPermissions(roleId: string): Promise<unknown> {
    const hit = this.cache.get(roleId);
    if (hit && hit.expires > Date.now()) return hit.permissions;
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      select: { permissions: true },
    });
    const permissions = role?.permissions ?? {};
    this.cache.set(roleId, { permissions, expires: Date.now() + TTL_MS });
    return permissions;
  }

  invalidate(roleId?: string): void {
    if (roleId) this.cache.delete(roleId);
    else this.cache.clear();
  }
}
