import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpException,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UnprocessableEntityException,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuditAction, AuditResource, CurrentUser, Public, SkipAudit, StaffOnly } from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { mapShiprocketStatus } from './adapters/shiprocket.adapter.js';
import { str } from './adapter.js';
import { IntegrationHooksService } from './hooks.service.js';
import { IntegrationLogQueryDto, IntegrationRunQueryDto, RunOperationDto, UpdateIntegrationDto } from './integrations.dto.js';
import { IntegrationsService } from './integrations.service.js';
import { feedIssues } from './merchant-feed.js';
import { generateVapidKeys } from './webpush.js';

/** Constant-time string comparison. */
export function safeEqual(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

@ApiTags('Integrations')
@AuditResource('integrations')
@Controller('integrations')
export class IntegrationsController {
  constructor(
    private readonly integrations: IntegrationsService,
    private readonly hooks: IntegrationHooksService,
  ) {}

  @Public()
  @Get('public')
  @ApiOperation({ summary: 'Public ids of enabled integrations (GA4, Meta Pixel, Search Console token, VAPID key)' })
  publicConfig() {
    return this.integrations.publicConfig();
  }

  @StaffOnly('integrations', 'view')
  @Get()
  @ApiOperation({ summary: 'All integrations with connection status' })
  list() {
    return this.integrations.list();
  }

  @StaffOnly('integrations', 'view')
  @Get('runs')
  @ApiOperation({ summary: 'Sync history (all integrations or one)' })
  runs(@Query() query: IntegrationRunQueryDto) {
    return this.integrations.runs(query);
  }

  @StaffOnly('integrations', 'view')
  @Get('runs/:id')
  @ApiOperation({ summary: 'One run with its logs' })
  run(@Param('id', ParseUUIDPipe) id: string) {
    return this.integrations.runDetail(id);
  }

  @StaffOnly('integrations', 'edit')
  @Post('runs/:id/retry')
  @HttpCode(HttpStatus.OK)
  @AuditAction('retry')
  @ApiOperation({ summary: 'Retry a failed run now with the same input' })
  retry(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.integrations.retry(id, user.name);
  }

  @StaffOnly('integrations', 'view')
  @Get('logs')
  @ApiOperation({ summary: 'Integration error and activity log' })
  logs(@Query() query: IntegrationLogQueryDto) {
    return this.integrations.logs(query);
  }

  @StaffOnly('integrations', 'view')
  @Get('merchant-center/feed-preview')
  @ApiOperation({ summary: 'Feed items with the attributes Google requires, and what is missing' })
  async feedPreview() {
    const items = await this.hooks.feedItems();
    return { total: items.length, items: items.slice(0, 50), issues: items.map((i) => ({ id: i.sku, problems: feedIssues(i) })).filter((i) => i.problems.length) };
  }

  /* ---------------------------- Webhooks / feeds ---------------------------- */

  @Public()
  @SkipAudit()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('merchant-center/feed.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Google Merchant Center product feed (requires ?token=)' })
  async merchantFeed(@Query('token') token?: string) {
    const resolved = await this.integrations.resolve('merchant-center');
    if (!resolved?.row.enabled) throw new NotFoundException();
    if (!safeEqual(token, resolved.credentials['feedToken'])) throw new ForbiddenException('Invalid feed token');
    return this.hooks.feedXml();
  }

  @Public()
  @SkipThrottle()
  @SkipAudit()
  @Post('shiprocket/webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Shiprocket tracking webhook (x-api-key must equal the configured webhook token)' })
  async shiprocketWebhook(@Body() body: Record<string, unknown>, @Headers('x-api-key') apiKey?: string) {
    const resolved = await this.integrations.resolve('shiprocket');
    if (!resolved?.row.enabled || !safeEqual(apiKey, resolved.credentials['webhookToken'])) {
      throw new UnauthorizedException('Invalid webhook token');
    }
    const awb = str(body['awb']);
    if (!awb) return { received: true };
    const scans = Array.isArray(body['scans']) ? (body['scans'] as Record<string, unknown>[]) : [];
    const latestScan = scans[scans.length - 1];
    const status = str(body['current_status'] ?? body['shipment_status']);
    const event = {
      mapped: mapShiprocketStatus(status),
      location: str(latestScan?.['location']),
      description: str(latestScan?.['activity']) || status,
      at: str(body['current_timestamp'] ?? latestScan?.['date']) || new Date().toISOString(),
    };
    try {
      const moved = await this.hooks.applyTracking(awb, [event]);
      await this.integrations.log('shiprocket', null, 'INFO', `Webhook for AWB ${awb}: ${status}${moved ? '' : ' (no change)'}`);
    } catch (error) {
      await this.integrations.log('shiprocket', null, 'ERROR', `Webhook for AWB ${awb} could not be applied: ${(error as Error).message}`.slice(0, 500));
    }
    return { received: true };
  }

  @Public()
  @SkipAudit()
  @Get('whatsapp/webhook')
  @Header('Content-Type', 'text/plain')
  @ApiExcludeEndpoint()
  async whatsappVerify(@Query('hub.mode') mode?: string, @Query('hub.verify_token') token?: string, @Query('hub.challenge') challenge?: string) {
    const resolved = await this.integrations.resolve('whatsapp');
    if (mode !== 'subscribe' || !safeEqual(token, resolved?.credentials['verifyToken'])) throw new ForbiddenException();
    return String(challenge ?? '').replace(/[^\w-]/g, '').slice(0, 200);
  }

  @Public()
  @SkipThrottle()
  @SkipAudit()
  @Post('whatsapp/webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'WhatsApp Cloud API delivery webhook (X-Hub-Signature-256 verified)' })
  async whatsappWebhook(@Req() req: RawBodyRequest<Request>, @Body() body: Record<string, unknown>, @Headers('x-hub-signature-256') signature?: string) {
    const resolved = await this.integrations.resolve('whatsapp');
    const secret = resolved?.credentials['appSecret'];
    if (!secret || !req.rawBody) throw new UnauthorizedException();
    const expected = `sha256=${createHmac('sha256', secret).update(req.rawBody).digest('hex')}`;
    if (!safeEqual(signature, expected)) throw new UnauthorizedException('Invalid signature');
    const entries = Array.isArray(body['entry']) ? (body['entry'] as { changes?: { value?: { statuses?: Record<string, unknown>[] } }[] }[]) : [];
    for (const status of entries.flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.statuses ?? [])) {
      if (status['status'] === 'failed') {
        const errors = (status['errors'] as { title?: string; code?: number }[] | undefined) ?? [];
        await this.integrations.log('whatsapp', null, 'WARN', `Message ${str(status['id'])} to ${str(status['recipient_id']).slice(-4).padStart(8, '•')} failed: ${errors.map((e) => `${e.code} ${e.title}`).join('; ') || 'unknown error'}`.slice(0, 500));
      }
    }
    return { received: true };
  }

  /* ------------------------------ Per integration ------------------------------ */

  @StaffOnly('integrations', 'view')
  @Get(':key')
  @ApiOperation({ summary: 'Integration settings (secrets masked), status and recent runs' })
  get(@Param('key') key: string) {
    return this.integrations.get(key);
  }

  @StaffOnly('integrations', 'edit')
  @Patch(':key')
  @ApiOperation({ summary: 'Update settings, secrets, mode, or enable/disable' })
  async update(@Param('key') key: string, @Body() dto: UpdateIntegrationDto, @CurrentUser() user: AuthUser) {
    await this.integrations.update(key, dto, user.name);
    return this.integrations.get(key);
  }

  @StaffOnly('integrations', 'edit')
  @Post(':key/test')
  @HttpCode(HttpStatus.OK)
  @AuditAction('test')
  @ApiOperation({ summary: 'Test the connection with the saved settings' })
  test(@Param('key') key: string, @CurrentUser() user: AuthUser) {
    return this.integrations.test(key, user.name);
  }

  @StaffOnly('integrations', 'edit')
  @Post(':key/operations/:operation')
  @HttpCode(HttpStatus.OK)
  @AuditAction('run')
  @ApiOperation({ summary: 'Run an operation now (e.g. sync tracking, pull stock)' })
  async runOperation(@Param('key') key: string, @Param('operation') operation: string, @Body() dto: RunOperationDto, @CurrentUser() user: AuthUser) {
    const adapter = this.integrations.adapter(key);
    const spec = adapter.operations.find((o) => o.key === operation);
    if (!spec?.manual) throw new NotFoundException(`${adapter.name} has no manual operation "${operation}"`);
    try {
      const result = await this.integrations.run(key, operation, dto.input ?? {}, { trigger: 'MANUAL', actorName: user.name });
      return result ?? { run: null, output: {}, message: 'Nothing to do' };
    } catch (error) {
      // Adapter failures are recorded in the run history; report them as 422.
      if (error instanceof HttpException) throw error;
      throw new UnprocessableEntityException((error as Error).message);
    }
  }

  @StaffOnly('integrations', 'edit')
  @Post('push/generate-keys')
  @HttpCode(HttpStatus.OK)
  @AuditAction('generate-keys')
  @ApiOperation({ summary: 'Generate and save a new VAPID key pair (existing browser subscriptions stop working)' })
  async generatePushKeys(@CurrentUser() user: AuthUser) {
    const keys = generateVapidKeys();
    await this.integrations.update('push', { config: { publicKey: keys.publicKey }, secrets: { privateKey: keys.privateKey } }, user.name);
    return this.integrations.get('push');
  }
}
