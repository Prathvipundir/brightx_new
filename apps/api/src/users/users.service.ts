import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hashPassword, type Prisma } from '@brightxstain/database';
import { TokenService } from '../auth/token.service.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { normalisePermissions } from '../common/auth/permissions.js';
import { RoleCacheService } from '../common/auth/role-cache.service.js';
import { paginate, skipTake } from '../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../common/utils/query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateRoleDto,
  CreateStaffUserDto,
  StaffUserQueryDto,
  UpdateRoleDto,
  UpdateStaffUserDto,
} from './users.dto.js';

/** Never select the password hash. */
export const STAFF_SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  status: true,
  department: true,
  twoFactorEnabled: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  roleId: true,
  role: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly roleCache: RoleCacheService,
  ) {}

  async list(query: StaffUserQueryDto) {
    const where: Prisma.UserWhereInput = {
      kind: 'STAFF',
      roleId: query.roleId,
      status: query.status,
      ...searchAny(query.q, ['name', 'email', 'department']),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: STAFF_SELECT,
        orderBy: parseSort(query.sort, ['name', 'email', 'createdAt', 'lastLoginAt', 'status'], 'name'),
        ...skipTake(query),
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async get(id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, kind: 'STAFF' }, select: STAFF_SELECT });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async create(dto: CreateStaffUserDto) {
    await this.assertRole(dto.roleId);
    const temporaryPassword = dto.password ? undefined : `${randomBytes(9).toString('base64url')}7a`;
    const user = await this.prisma.user.create({
      data: {
        kind: 'STAFF',
        email: dto.email,
        name: dto.name,
        phone: dto.phone,
        department: dto.department,
        roleId: dto.roleId,
        status: 'INVITED',
        passwordHash: await hashPassword(dto.password ?? temporaryPassword!),
      },
      select: STAFF_SELECT,
    });
    return { ...user, temporaryPassword };
  }

  async update(id: string, dto: UpdateStaffUserDto, actor: AuthUser) {
    const existing = await this.get(id);
    if (dto.roleId) await this.assertRole(dto.roleId);
    if (id === actor.id && (dto.status === 'SUSPENDED' || (dto.roleId && dto.roleId !== existing.roleId))) {
      throw new ForbiddenException('You cannot suspend yourself or change your own role');
    }
    if (dto.status === 'SUSPENDED' || (dto.roleId && dto.roleId !== existing.roleId)) {
      await this.assertNotLastSuperAdmin(id);
    }
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({ where: { id }, data: dto, select: STAFF_SELECT });
      // Suspension takes effect at the next token refresh (access tokens are short-lived).
      if (dto.status === 'SUSPENDED') await this.tokens.revokeAllForUser(id, tx);
      return user;
    });
  }

  /** Issues a new temporary password and signs the user out everywhere. */
  async resetPassword(id: string) {
    await this.get(id);
    const temporaryPassword = `${randomBytes(9).toString('base64url')}7a`;
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { passwordHash: await hashPassword(temporaryPassword), failedLogins: 0, lockedUntil: null },
      });
      await this.tokens.revokeAllForUser(id, tx);
    });
    return { temporaryPassword };
  }

  async remove(id: string, actor: AuthUser): Promise<void> {
    if (id === actor.id) throw new ForbiddenException('You cannot delete your own account');
    await this.get(id);
    await this.assertNotLastSuperAdmin(id);
    await this.prisma.user.delete({ where: { id } });
  }

  /* -------------------------------- Roles -------------------------------- */

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { users: true } } },
    });
    return roles.map(({ _count, ...role }) => ({ ...role, userCount: _count.users }));
  }

  async getRole(id: string) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    return role;
  }

  createRole(dto: CreateRoleDto) {
    return this.prisma.role.create({
      data: { name: dto.name, description: dto.description ?? '', permissions: this.permissions(dto.permissions) },
    });
  }

  async updateRole(id: string, dto: UpdateRoleDto) {
    const role = await this.getRole(id);
    if (role.isSystem) throw new ForbiddenException('System roles cannot be changed');
    const updated = await this.prisma.role.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        permissions: dto.permissions ? this.permissions(dto.permissions) : undefined,
      },
    });
    this.roleCache.invalidate(id);
    return updated;
  }

  async removeRole(id: string): Promise<void> {
    const role = await this.getRole(id);
    if (role.isSystem) throw new ForbiddenException('System roles cannot be deleted');
    const users = await this.prisma.user.count({ where: { roleId: id } });
    if (users) throw new ConflictException(`${users} users have this role. Reassign them first.`);
    await this.prisma.role.delete({ where: { id } });
    this.roleCache.invalidate(id);
  }

  private permissions(input: Record<string, string[]>) {
    const { permissions, errors } = normalisePermissions(input);
    if (errors.length) throw new BadRequestException(errors);
    return permissions;
  }

  private async assertRole(roleId: string): Promise<void> {
    if (!(await this.prisma.role.findUnique({ where: { id: roleId } }))) {
      throw new BadRequestException('Role not found');
    }
  }

  /** The store must always keep at least one active Super admin. */
  private async assertNotLastSuperAdmin(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { role: true } });
    if (!user?.role?.isSystem) return;
    const others = await this.prisma.user.count({
      where: { roleId: user.roleId, status: 'ACTIVE', id: { not: userId } },
    });
    if (others === 0) throw new ConflictException('This is the last active Super admin');
  }
}
