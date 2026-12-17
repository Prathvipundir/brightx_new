import { Module } from '@nestjs/common';
import { CommerceModule } from '../commerce/commerce.module.js';
import { LoyaltyModule } from '../loyalty/loyalty.module.js';
import { EngagementAdminController, EngagementController, EngagementService } from './engagement.js';
import { CustomerMarketingController, MarketingController } from './marketing.controller.js';
import { MarketingService } from './marketing.service.js';

/** Campaigns, abandoned-cart recovery, referrals, web push, newsletter and contact messages. */
@Module({
  imports: [CommerceModule, LoyaltyModule],
  controllers: [MarketingController, CustomerMarketingController, EngagementController, EngagementAdminController],
  providers: [MarketingService, EngagementService],
})
export class MarketingModule {}
