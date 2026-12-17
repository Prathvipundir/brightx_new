import {
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import {
  type Prisma,
  hashPassword,
  passwordNeedsRehash,
  type User,
  verifyPassword,
} from '@brightxstain/database';
import { AuditService } from '../audit/audit.service.js';
import type { AccessTokenPayload, AuthUser } from '../common/auth/auth.types.js';
import { SettingsService } from '../configuration/settings.service.js';
import { LoyaltyService } from '../loyalty/loyalty.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AuthSessionDto,
  ChangePasswordDto,
  LoginDto,
  RegisterDto,
  SessionUserDto,
} from './auth.dto.js';
import { type ClientMeta, TokenService } from './token.service.js';

/** Hash of a random password, used to keep login timing constant for unknown emails. */
const DUMMY_HASH =
  'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

type UserWithRelations = User & {
  customer: { id: string; status: string } | null;
  role: { id: string; name: string; permissions: unknown } | null;
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly settings: SettingsService,
    private readonly loyalty: LoyaltyService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterDto, meta: ClientMeta): Promise<AuthSessionDto> {
    await this.assertPasswordPolicy(dto.password);
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await hashPassword(dto.password);
    const entryTier = await this.prisma.loyaltyTier.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { minSpend: 'asc' },
    });

    const { session, welcomePoints, customerId } = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          kind: 'CUSTOMER',
          email: dto.email,
          name: dto.name,
          phone: dto.phone,
          passwordHash,
          lastLoginAt: new Date(),
        },
      });
      // A customer profile may already exist from reviews/imports; link it instead of duplicating.
      const customer = await tx.customer.upsert({
        where: { email: dto.email },
        update: { userId: user.id, name: dto.name, phone: dto.phone },
        create: {
          userId: user.id,
          email: dto.email,
          name: dto.name,
          phone: dto.phone,
          newsletterOptIn: dto.newsletterOptIn ?? true,
          tierId: entryTier?.id,
        },
      });
      const welcomePoints = await this.loyalty.awardTrigger(tx, customer.id, 'SIGNUP', 'Welcome bonus');
      if (dto.referralCode) await this.applyReferral(tx, customer.id, dto.referralCode);
      const session = await this.tokens.issue(this.payload(user, customer.id), meta, undefined, tx);
      return { session, welcomePoints, customerId: customer.id };
    });

    void this.notifications.send('auth.welcome', {
      audience: 'CUSTOMER',
      recipientId: customerId,
      email: dto.email,
      phone: dto.phone,
      data: { name: dto.name, points: welcomePoints },
    });
    const user = await this.loadUser(dto.email);
    return { ...session, user: this.sessionUser(user!) };
  }

  /** Links a new customer to the friend who referred them and credits the sign-up bonus. */
  private async applyReferral(tx: Prisma.TransactionClient, customerId: string, code: string): Promise<void> {
    const marketing = await this.settings.get('marketing');
    if (!marketing.referralEnabled) return;
    const referrer = await tx.customer.findUnique({ where: { referralCode: code } });
    if (!referrer || referrer.id === customerId) throw new UnprocessableEntityException('That referral code is not valid');
    if (await tx.referral.findUnique({ where: { refereeId: customerId } })) return;
    await tx.referral.create({ data: { referrerId: referrer.id, refereeId: customerId } });
    await tx.customer.update({ where: { id: customerId }, data: { source: 'REFERRAL' } });
    if (marketing.refereePoints > 0) {
      await this.loyalty.post(tx, { customerId, type: 'EARN', points: marketing.refereePoints, reason: `Referred by ${referrer.name}` });
    }
  }

  /** Signs in a customer (`kind = CUSTOMER`) or staff member (`kind = STAFF`). */
  async login(dto: LoginDto, kind: 'STAFF' | 'CUSTOMER', meta: ClientMeta): Promise<AuthSessionDto> {
    const security = await this.settings.get('security');
    const user = await this.loadUser(dto.email);

    if (!user || user.kind !== kind) {
      await verifyPassword(dto.password, DUMMY_HASH); // constant-time-ish for unknown accounts
      throw new UnauthorizedException('Incorrect email or password');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException(
        'Too many failed attempts. Try again in a few minutes or reset your password.',
      );
    }
    if (!(await verifyPassword(dto.password, user.passwordHash))) {
      const failed = user.failedLogins + 1;
      const lock = failed >= security.maxFailedLogins;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: lock ? 0 : failed,
          lockedUntil: lock ? new Date(Date.now() + security.lockoutMinutes * 60_000) : undefined,
        },
      });
      if (kind === 'STAFF') {
        await this.audit.record({
          actor: { id: user.id, name: user.name, kind: 'STAFF' },
          action: lock ? 'login-locked' : 'login-failed',
          resource: 'auth',
          resourceId: user.id,
          label: user.email,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      throw new UnauthorizedException('Incorrect email or password');
    }
    this.assertCanSignIn(user);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLogins: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        status: user.status === 'INVITED' ? 'ACTIVE' : undefined,
        passwordHash: passwordNeedsRehash(user.passwordHash)
          ? await hashPassword(dto.password)
          : undefined,
      },
    });
    if (kind === 'STAFF') {
      await this.audit.record({
        actor: { id: user.id, name: user.name, kind: 'STAFF' },
        action: 'login',
        resource: 'auth',
        resourceId: user.id,
        label: user.email,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
    const session = await this.tokens.issue(this.payload(user, user.customer?.id), meta);
    return { ...session, user: this.sessionUser(user) };
  }

  async refresh(refreshToken: string, meta: ClientMeta): Promise<AuthSessionDto> {
    const { userId, familyId } = await this.tokens.consume(refreshToken);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { customer: true, role: true },
    });
    if (!user) throw new UnauthorizedException('Account not found');
    try {
      this.assertCanSignIn(user);
    } catch (error) {
      await this.tokens.revokeFamily(familyId);
      throw error;
    }
    const session = await this.tokens.issue(this.payload(user, user.customer?.id), meta, familyId);
    return { ...session, user: this.sessionUser(user) };
  }

  logout(refreshToken: string): Promise<void> {
    return this.tokens.revoke(refreshToken);
  }

  async me(principal: AuthUser): Promise<SessionUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: principal.id },
      include: { customer: true, role: true },
    });
    if (!user) throw new UnauthorizedException('Account not found');
    return this.sessionUser(user);
  }

  async changePassword(principal: AuthUser, dto: ChangePasswordDto, meta: ClientMeta): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: principal.id } });
    if (!user || !(await verifyPassword(dto.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Your current password is incorrect');
    }
    await this.assertPasswordPolicy(dto.newPassword);
    const passwordHash = await hashPassword(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      // Sign out every other session.
      await this.tokens.revokeAllForUser(user.id, tx);
    });
    if (user.kind === 'STAFF') {
      await this.audit.record({
        actor: principal,
        action: 'password-change',
        resource: 'auth',
        resourceId: user.id,
        label: user.email,
        ip: meta.ip,
      });
    }
  }

  private async assertPasswordPolicy(password: string): Promise<void> {
    const { passwordMinLength } = await this.settings.get('security');
    if (password.length < passwordMinLength) {
      throw new ConflictException(`Passwords must be at least ${passwordMinLength} characters`);
    }
  }

  private assertCanSignIn(user: UserWithRelations): void {
    if (user.status === 'SUSPENDED') {
      throw new ForbiddenException('This account is suspended. Contact support.');
    }
    if (user.kind === 'CUSTOMER' && (!user.customer || user.customer.status === 'BLOCKED')) {
      throw new ForbiddenException('This account is blocked. Contact support.');
    }
    if (user.kind === 'STAFF' && !user.role) {
      throw new ForbiddenException('This account has no role assigned.');
    }
  }

  private loadUser(email: string): Promise<UserWithRelations | null> {
    return this.prisma.user.findUnique({
      where: { email },
      include: { customer: true, role: true },
    });
  }

  private payload(user: User, customerId?: string): AccessTokenPayload {
    return {
      sub: user.id,
      kind: user.kind,
      email: user.email,
      name: user.name,
      roleId: user.roleId ?? undefined,
      customerId,
    };
  }

  private sessionUser(user: UserWithRelations): SessionUserDto {
    return {
      id: user.id,
      kind: user.kind,
      email: user.email,
      name: user.name,
      customerId: user.customer?.id,
      roleId: user.role?.id,
      roleName: user.role?.name,
      permissions: user.role ? (user.role.permissions as Record<string, string[]>) : undefined,
    };
  }
}
