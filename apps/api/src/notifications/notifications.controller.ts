import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@brightxstain/database';
import { AuditResource, SkipAudit, StaffOnly } from '../common/auth/auth.decorators.js';
import { paginate, skipTake } from '../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../common/utils/query.js';
import { SettingsService } from '../configuration/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CreateTemplateDto,
  InboxQueryDto,
  OutboxQueryDto,
  PreviewTemplateDto,
  TemplateQueryDto,
  UpdateTemplateDto,
} from './notifications.dto.js';
import { renderTemplate } from './notifications.service.js';

@ApiTags('Notifications')
@AuditResource('notification-templates')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /* ----------------------------- Staff inbox ---------------------------- */

  @StaffOnly()
  @Get('inbox')
  @ApiOperation({ summary: 'In-app notifications for the admin dashboard (newest first)' })
  async inbox(@Query() query: InboxQueryDto) {
    const where: Prisma.NotificationWhereInput = {
      audience: 'STAFF',
      channel: 'IN_APP',
      readAt: query.unread ? null : undefined,
    };
    const [data, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(query) }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { audience: 'STAFF', channel: 'IN_APP', readAt: null } }),
    ]);
    return { ...paginate(data, total, query), unread };
  }

  @StaffOnly()
  @SkipAudit()
  @Post('inbox/:id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Mark one in-app notification as read' })
  async markRead(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, audience: 'STAFF', readAt: null },
      data: { readAt: new Date() },
    });
  }

  @StaffOnly()
  @SkipAudit()
  @Post('inbox/read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Mark every in-app notification as read' })
  async markAllRead(): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { audience: 'STAFF', channel: 'IN_APP', readAt: null },
      data: { readAt: new Date() },
    });
  }

  /* ----------------------------- Outbound log --------------------------- */

  @StaffOnly('notifications', 'view')
  @Get('log')
  @ApiOperation({ summary: 'Emails/SMS sent to customers, with delivery status' })
  async log(@Query() query: OutboxQueryDto) {
    const where: Prisma.NotificationWhereInput = {
      channel: query.channel ?? { not: 'IN_APP' },
      status: query.status,
      event: query.event,
      ...searchAny(query.q, ['destination', 'subject']),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: parseSort(query.sort, ['createdAt', 'status', 'channel']),
        ...skipTake(query),
      }),
      this.prisma.notification.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  /* ------------------------------- Templates ---------------------------- */

  @StaffOnly('notifications', 'view')
  @Get('templates')
  @ApiOperation({ summary: 'List message templates', description: 'Sort fields: `name`, `event`, `channel`, `updatedAt`.' })
  async listTemplates(@Query() query: TemplateQueryDto) {
    const where: Prisma.NotificationTemplateWhereInput = {
      event: query.event,
      channel: query.channel,
      status: query.status,
      ...searchAny(query.q, ['name', 'event', 'subject']),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.notificationTemplate.findMany({
        where,
        orderBy: parseSort(query.sort, ['name', 'event', 'channel', 'updatedAt'], 'event'),
        ...skipTake(query),
      }),
      this.prisma.notificationTemplate.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @StaffOnly('notifications', 'view')
  @Get('templates/:id')
  @ApiOperation({ summary: 'Get a template' })
  async getTemplate(@Param('id', ParseUUIDPipe) id: string) {
    const template = await this.prisma.notificationTemplate.findUnique({ where: { id } });
    if (!template) throw new NotFoundException('Template not found');
    return template;
  }

  @StaffOnly('notifications', 'create')
  @Post('templates')
  @ApiOperation({ summary: 'Create a template (one per event + channel + locale)' })
  createTemplate(@Body() dto: CreateTemplateDto) {
    return this.prisma.notificationTemplate.create({ data: dto });
  }

  @StaffOnly('notifications', 'edit')
  @Patch('templates/:id')
  @ApiOperation({ summary: 'Update a template' })
  updateTemplate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTemplateDto) {
    return this.prisma.notificationTemplate.update({ where: { id }, data: dto });
  }

  @StaffOnly('notifications', 'delete')
  @Delete('templates/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a template' })
  async deleteTemplate(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.prisma.notificationTemplate.delete({ where: { id } });
  }

  @StaffOnly('notifications', 'view')
  @SkipAudit()
  @Post('templates/:id/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Render a template with sample data' })
  async preview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PreviewTemplateDto) {
    const template = await this.getTemplate(id);
    const store = await this.settings.get('store');
    const data = { storeName: store.storeName, ...dto.data };
    return { subject: renderTemplate(template.subject, data), body: renderTemplate(template.body, data) };
  }
}
