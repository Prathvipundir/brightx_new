import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditAction, AuditResource, CurrentUser, CustomerOnly, OptionalAuth, StaffOnly } from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import {
  CampaignDto,
  CampaignQueryDto,
  PushSubscriptionDto,
  ReferralQueryDto,
  ScheduleCampaignDto,
  TestCampaignDto,
  UnsubscribePushDto,
  UpdateCampaignDto,
} from './marketing.dto.js';
import { MarketingService } from './marketing.service.js';

@ApiTags('Marketing')
@AuditResource('campaigns')
@Controller('marketing')
export class MarketingController {
  constructor(private readonly marketing: MarketingService) {}

  @StaffOnly('marketing', 'view')
  @Get('campaigns')
  @ApiOperation({ summary: 'List campaigns' })
  list(@Query() query: CampaignQueryDto) {
    return this.marketing.list(query);
  }

  @StaffOnly('marketing', 'view')
  @Get('campaigns/:id')
  @ApiOperation({ summary: 'Campaign with delivery stats and recent failures' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.marketing.get(id);
  }

  @StaffOnly('marketing', 'create')
  @Post('campaigns')
  @ApiOperation({ summary: 'Create a draft campaign (email, SMS, WhatsApp or push)' })
  create(@Body() dto: CampaignDto, @CurrentUser() user: AuthUser) {
    return this.marketing.create(dto, user.name);
  }

  @StaffOnly('marketing', 'edit')
  @Patch('campaigns/:id')
  @ApiOperation({ summary: 'Edit a draft or scheduled campaign' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCampaignDto) {
    return this.marketing.update(id, dto);
  }

  @StaffOnly('marketing', 'delete')
  @Delete('campaigns/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a campaign' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.marketing.remove(id);
  }

  @StaffOnly('marketing', 'view')
  @Get('campaigns/:id/preview')
  @ApiOperation({ summary: 'Audience size (consent applied), sample recipients and rendered message' })
  preview(@Param('id', ParseUUIDPipe) id: string) {
    return this.marketing.preview(id);
  }

  @StaffOnly('marketing', 'edit')
  @AuditAction('schedule')
  @Post('campaigns/:id/schedule')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Schedule or send now (needs the channel integration connected)' })
  schedule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ScheduleCampaignDto) {
    return this.marketing.schedule(id, dto.scheduledAt);
  }

  @StaffOnly('marketing', 'edit')
  @AuditAction('cancel')
  @Post('campaigns/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a scheduled or sending campaign' })
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.marketing.cancel(id);
  }

  @StaffOnly('marketing', 'edit')
  @Post('campaigns/:id/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a test message through the real provider' })
  test(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TestCampaignDto) {
    return this.marketing.sendTest(id, dto.to);
  }

  @StaffOnly('reports', 'view')
  @Get('abandoned-carts')
  @ApiOperation({ summary: 'Abandoned-cart reminders and recovered revenue (last N days)' })
  abandoned(@Query('days') days?: string) {
    return this.marketing.abandonedCartStats(Math.min(365, Math.max(1, Number(days) || 30)));
  }

  @StaffOnly('loyalty', 'view')
  @Get('referrals')
  @ApiOperation({ summary: 'Referrals (referrer, friend, status)' })
  referrals(@Query() query: ReferralQueryDto) {
    return this.marketing.referrals(query);
  }
}

@ApiTags('Marketing')
@Controller('me')
export class CustomerMarketingController {
  constructor(private readonly marketing: MarketingService) {}

  @CustomerOnly()
  @Get('referral')
  @ApiOperation({ summary: 'My referral code, share link and referred friends' })
  referral(@CurrentUser() user: AuthUser) {
    return this.marketing.myReferral(user.customerId!);
  }

  @OptionalAuth()
  @Post('push-subscriptions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Register this browser for push notifications' })
  subscribe(@CurrentUser() user: AuthUser | undefined, @Body() dto: PushSubscriptionDto, @Headers('user-agent') ua?: string) {
    return this.marketing.subscribePush(user?.customerId ?? null, dto, ua ?? '');
  }

  @OptionalAuth()
  @Post('push-subscriptions/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unregister this browser from push notifications' })
  unsubscribe(@Body() dto: UnsubscribePushDto) {
    return this.marketing.unsubscribePush(dto.endpoint);
  }
}
