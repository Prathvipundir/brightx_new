import { randomBytes } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiPropertyOptional, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import type { ContactStatus, Prisma } from '@brightxstain/database';
import { AuditResource, CurrentUser, OptionalAuth, Public, SkipAudit, StaffOnly } from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { paginate, PaginationQueryDto, skipTake } from '../common/dto/pagination.dto.js';
import { searchAny } from '../common/utils/query.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toCsv } from '../reports/csv.js';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/* --------------------------------- DTOs --------------------------------- */

export class SubscribeDto {
  @ApiProperty()
  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ example: 'footer' })
  @IsOptional()
  @Matches(/^[a-z0-9-]{2,40}$/)
  source?: string;
}

export class UnsubscribeDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{20,64}$/)
  token!: string;
}

export const CONTACT_TOPICS = ['order', 'returns', 'product', 'styling', 'partnership', 'other'] as const;

export class ContactDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty()
  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[+\d][\d\s-]{6,18}$/)
  phone?: string;

  @ApiProperty({ enum: CONTACT_TOPICS })
  @IsIn(CONTACT_TOPICS)
  topic!: (typeof CONTACT_TOPICS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() || undefined : value))
  @Matches(/^[A-Z]{2,5}-\d{4,10}$/)
  orderNumber?: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  message!: string;

  /** Honeypot: real visitors never fill it. */
  @ApiPropertyOptional({ description: 'Leave empty' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

export class SubscriberQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['SUBSCRIBED', 'UNSUBSCRIBED'] })
  @IsOptional()
  @IsIn(['SUBSCRIBED', 'UNSUBSCRIBED'])
  status?: 'SUBSCRIBED' | 'UNSUBSCRIBED';

  @ApiPropertyOptional({ enum: ['json', 'csv'] })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: 'json' | 'csv';
}

const CONTACT_STATUSES = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'SPAM'] as const;

export class ContactQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CONTACT_STATUSES })
  @IsOptional()
  @IsIn(CONTACT_STATUSES)
  status?: ContactStatus;
}

export class UpdateContactDto {
  @ApiProperty({ enum: CONTACT_STATUSES })
  @IsIn(CONTACT_STATUSES)
  status!: ContactStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

/* ------------------------------- Service -------------------------------- */

@Injectable()
export class EngagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Idempotent: re-subscribing an address reactivates it. Mirrors consent onto a matching customer. */
  async subscribe(dto: SubscribeDto, ip: string | undefined) {
    const existing = await this.prisma.newsletterSubscriber.findUnique({ where: { email: dto.email } });
    if (existing?.status === 'SUBSCRIBED') return { subscribed: true, alreadySubscribed: true };
    await this.prisma.$transaction(async (tx) => {
      await tx.newsletterSubscriber.upsert({
        where: { email: dto.email },
        update: { status: 'SUBSCRIBED', subscribedAt: new Date(), unsubscribedAt: null, consentIp: ip?.slice(0, 64), source: dto.source ?? 'footer' },
        create: { email: dto.email, source: dto.source ?? 'footer', consentIp: ip?.slice(0, 64), unsubscribeToken: randomBytes(24).toString('base64url') },
      });
      await tx.customer.updateMany({ where: { email: dto.email }, data: { newsletterOptIn: true } });
    });
    return { subscribed: true, alreadySubscribed: false };
  }

  async unsubscribe(token: string) {
    const row = await this.prisma.newsletterSubscriber.findUnique({ where: { unsubscribeToken: token } });
    if (!row) throw new NotFoundException('This unsubscribe link is not valid');
    await this.prisma.$transaction([
      this.prisma.newsletterSubscriber.update({ where: { id: row.id }, data: { status: 'UNSUBSCRIBED', unsubscribedAt: new Date() } }),
      this.prisma.customer.updateMany({ where: { email: row.email }, data: { newsletterOptIn: false } }),
    ]);
    return { unsubscribed: true, email: row.email.replace(/^(.{2}).*(@.*)$/, '$1•••$2') };
  }

  async subscribers(query: SubscriberQueryDto) {
    const where: Prisma.NewsletterSubscriberWhereInput = { status: query.status, ...searchAny(query.q, ['email']) };
    if (query.format === 'csv') {
      const rows = await this.prisma.newsletterSubscriber.findMany({ where, orderBy: { subscribedAt: 'desc' }, take: 50_000 });
      return toCsv(rows.map((r) => ({ email: r.email, status: r.status, source: r.source, subscribedAt: r.subscribedAt, unsubscribedAt: r.unsubscribedAt })));
    }
    const [rows, total] = await Promise.all([
      this.prisma.newsletterSubscriber.findMany({ where, orderBy: { subscribedAt: 'desc' }, ...skipTake(query), omit: { unsubscribeToken: true, consentIp: true } }),
      this.prisma.newsletterSubscriber.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  /** Stores the message and alerts staff. Honeypot submissions are accepted silently and marked as spam. */
  async contact(dto: ContactDto, user: AuthUser | undefined) {
    const spam = Boolean(dto.website?.trim());
    const message = await this.prisma.contactMessage.create({
      data: {
        name: dto.name,
        email: dto.email,
        phone: dto.phone ?? null,
        topic: dto.topic,
        orderNumber: dto.orderNumber ?? null,
        message: dto.message,
        status: spam ? 'SPAM' : 'NEW',
        customerId: user?.customerId ?? null,
      },
    });
    if (!spam) {
      await this.notifications.notifyStaff({
        event: 'contact.received',
        title: `New message: ${dto.topic}`,
        body: `${dto.name} <${dto.email}>${dto.orderNumber ? ` · ${dto.orderNumber}` : ''}`,
        href: `/support/${message.id}`,
      });
    }
    return { received: true, reference: message.id.slice(-8).toUpperCase() };
  }

  async messages(query: ContactQueryDto) {
    const where: Prisma.ContactMessageWhereInput = { status: query.status, ...searchAny(query.q, ['name', 'email', 'orderNumber', 'message']) };
    const [rows, total] = await Promise.all([
      this.prisma.contactMessage.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(query) }),
      this.prisma.contactMessage.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async message(id: string) {
    const row = await this.prisma.contactMessage.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Message not found');
    return row;
  }

  async updateMessage(id: string, dto: UpdateContactDto, actorName: string) {
    await this.message(id);
    return this.prisma.contactMessage.update({ where: { id }, data: { status: dto.status, note: dto.note, handledBy: actorName } });
  }
}

/* ----------------------------- Controllers ------------------------------ */

@ApiTags('Newsletter & contact')
@Controller()
export class EngagementController {
  constructor(private readonly engagement: EngagementService) {}

  @Public()
  @SkipAudit()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('newsletter/subscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Subscribe an email address to the newsletter' })
  subscribe(@Body() dto: SubscribeDto, @Req() req: Request) {
    return this.engagement.subscribe(dto, req.ip);
  }

  @Public()
  @SkipAudit()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('newsletter/unsubscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'One-click unsubscribe with the token from the email footer' })
  unsubscribe(@Body() dto: UnsubscribeDto) {
    return this.engagement.unsubscribe(dto.token);
  }

  @OptionalAuth()
  @SkipAudit()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('contact')
  @ApiOperation({ summary: 'Send a message to customer care' })
  contact(@Body() dto: ContactDto, @CurrentUser() user: AuthUser | undefined) {
    return this.engagement.contact(dto, user);
  }
}

@ApiTags('Newsletter & contact')
@AuditResource('support')
@Controller()
export class EngagementAdminController {
  constructor(private readonly engagement: EngagementService) {}

  @StaffOnly('marketing', 'view')
  @Get('marketing/subscribers')
  @ApiOperation({ summary: 'Newsletter subscribers (format=csv to export)' })
  async subscribers(@Query() query: SubscriberQueryDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.engagement.subscribers(query);
    if (typeof result === 'string') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="subscribers-${new Date().toISOString().slice(0, 10)}.csv"`);
    }
    return result;
  }

  @StaffOnly('customers', 'view')
  @Get('support/messages')
  @ApiOperation({ summary: 'Contact form messages' })
  messages(@Query() query: ContactQueryDto) {
    return this.engagement.messages(query);
  }

  @StaffOnly('customers', 'view')
  @Get('support/messages/:id')
  @ApiOperation({ summary: 'One contact message' })
  message(@Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.message(id);
  }

  @StaffOnly('customers', 'edit')
  @Patch('support/messages/:id')
  @ApiOperation({ summary: 'Update status / internal note' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateContactDto, @CurrentUser() user: AuthUser) {
    return this.engagement.updateMessage(id, dto, user.name);
  }
}
